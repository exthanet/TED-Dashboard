// เว็บไซต์: reads every connected website (websiteCollect.ts) and keeps it in Firestore.
//
//   syncSecrets/websites          which sites to read (GA4 property numbers; no browser can read it)
//   websiteStats/daily            every site's numbers per day (small: the overview card reads this)
//   websiteStats/site-{id}        that site's lists for each preset range
//   websiteStats/keywords-{id}-{range}  every Google keyword by program (read when that range is shown)
//
// The bodies are JSON text: one field, so Firestore does not index thousands of list entries.
// A site that fails keeps what it had. Relative imports only: scripts run this file with Node.
import { collectDaily, collectRange, type WebsiteConfig, type WebsiteDay, type WebsiteRange } from "./websiteCollect.ts";
import { decodeFields, encodeFields, type Firestore } from "./firestoreRest.ts";

export type WebsiteRanges = Record<string, { cur: WebsiteRange; prev: WebsiteRange }>;
/** Program → its keywords as [keyword, clicks, impressions, position], most clicks first. */
export type WebsiteKeywords = Record<string, [string, number, number, number][]>;
export interface WebsiteSite {
  id: string;
  name: string;
  /** Last full day in the numbers (Bangkok). */
  last: string;
  generatedAt: string;
  daily: WebsiteDay[];
  ranges: WebsiteRanges;
  /** By preset range. */
  keywords: Record<string, WebsiteKeywords>;
}
export type WebsiteTokens = { ga?: string; gsc?: string };

const add = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const len = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;

/** The page's preset ranges, ending on the last full day. */
export function presetRanges(last: string): Record<string, [string, string]> {
  return {
    "7": [add(last, -6), last],
    "28": [add(last, -27), last],
    month: [`${last.slice(0, 7)}-01`, last],
    year: [`${last.slice(0, 4)}-01-01`, last],
  };
}

/** The Actions log is public and the sync status is read by everyone: no property numbers in messages. */
export const safeMessage = (e: unknown) => String((e as Error)?.message || e).replace(/\d{6,}/g, "…").slice(0, 160);

/** The range before is only compared by its totals: leave its lists out (a document holds 1 MB at most). */
const totalsOnly = (r: WebsiteRange): WebsiteRange => ({
  from: r.from,
  to: r.to,
  ...(r.ga ? { ga: { ...r.ga, channels: [], types: [], topPages: [], aiSources: [], articles: [] } } : {}),
  ...(r.gsc ? { gsc: { clicks: r.gsc.clicks, impressions: r.gsc.impressions, ctr: r.gsc.ctr, position: r.gsc.position, topQueries: [], topPages: [] } } : {}),
});

/** Every keyword by program; if they do not fit a document (1 MB), the least clicked and shown are dropped. */
export function keywordsByProgram(rows: NonNullable<NonNullable<WebsiteRange["gsc"]>["programQueries"]>, maxBytes = 900_000): WebsiteKeywords {
  const out: WebsiteKeywords = {};
  let bytes = 0;
  for (const x of rows) {
    const row: [string, number, number, number] = [x.query, x.clicks, x.impressions, Math.round(x.position * 100) / 100];
    bytes += new TextEncoder().encode(JSON.stringify(row)).length + 1;
    if (bytes > maxBytes) break;
    (out[x.program] ||= []).push(row);
  }
  return out;
}

const timed: typeof fetch = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });

/** One site: every preset range with the range before it, and each day. `today` = Bangkok day. */
export async function collectSite(site: WebsiteConfig, today: string, tokens: WebsiteTokens, fetcher: typeof fetch = timed): Promise<WebsiteSite> {
  const last = add(today, -1);
  const presets = presetRanges(last);
  const ranges: WebsiteRanges = {};
  const keywords: WebsiteSite["keywords"] = {};
  for (const [key, [from, to]] of Object.entries(presets)) {
    const n = len(from, to);
    const [cur, prev] = await Promise.all([
      collectRange(site, from, to, tokens, fetcher),
      collectRange(site, add(from, -n), add(from, -1), tokens, fetcher),
    ]);
    keywords[key] = keywordsByProgram(cur.gsc?.programQueries || []);
    if (cur.gsc) delete cur.gsc.programQueries;
    ranges[key] = { cur, prev: totalsOnly(prev) };
  }
  const daily = await collectDaily(site, add(presets.year[0], -366), last, tokens, fetcher);
  // An empty answer is a broken connection, not a website without visitors: keep the old numbers.
  if (site.ga4Property && !ranges["28"].cur.ga?.rawViews) throw new Error("GA4 ไม่มีข้อมูล 28 วันล่าสุด");
  if (!site.ga4Property && site.gscSite && !ranges["year"].cur.gsc?.impressions) throw new Error("Search Console ไม่มีข้อมูล");
  return { id: site.id, name: site.name, last, generatedAt: new Date().toISOString(), daily, ranges, keywords };
}

/** The sites to read, from syncSecrets/websites. */
export async function loadWebsiteConfig(db: Firestore): Promise<WebsiteConfig[]> {
  const doc = await db.get("syncSecrets/websites");
  const sites = doc ? (decodeFields(doc.fields).sites as WebsiteConfig[] | undefined) : undefined;
  return (sites || []).filter((s) => s && /^[a-z0-9-]+$/.test(String(s.id)) && s.name);
}

/** Write sites: their lists first, then the shared daily document, keeping the sites not in `sites`. */
export async function saveSites(db: Firestore, sites: WebsiteSite[], keep: string[]): Promise<void> {
  if (!sites.length) return;
  for (const s of sites) {
    for (const [key, k] of Object.entries(s.keywords)) await db.set(`websiteStats/keywords-${s.id}-${key}`, encodeFields({ last: s.last, json: JSON.stringify(k) }));
    await db.set(`websiteStats/site-${s.id}`, encodeFields({ id: s.id, last: s.last, generatedAt: s.generatedAt, json: JSON.stringify(s.ranges) }));
  }
  const old = await db.get("websiteStats/daily");
  const before = old ? ((decodeFields(old.fields).sites as { id: string }[] | undefined) || []) : [];
  const fresh = sites.map((s) => ({ id: s.id, name: s.name, last: s.last, generatedAt: s.generatedAt, json: JSON.stringify(s.daily) }));
  const byId = new Map<string, unknown>([...before, ...fresh].map((s) => [s.id, s]));
  const list = keep.map((id) => byId.get(id)).filter(Boolean);
  await db.set("websiteStats/daily", encodeFields({ sites: list, updatedAt: new Date().toISOString() }));
}

/** The sync's step: read every configured site and save the ones that answered. */
export async function syncWebsites(db: Firestore, today: string, tokens: WebsiteTokens, fetcher: typeof fetch = timed): Promise<{ sites: number; updated: number; problems: string[] }> {
  const config = await loadWebsiteConfig(db);
  const done: WebsiteSite[] = [];
  const problems: string[] = [];
  for (const site of config) {
    try {
      done.push(await collectSite(site, today, tokens, fetcher));
    } catch (e) {
      problems.push(`${site.name}: ${safeMessage(e)}`);
    }
  }
  await saveSites(db, done, config.map((s) => s.id));
  return { sites: config.length, updated: done.length, problems };
}
