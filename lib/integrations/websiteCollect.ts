// เว็บไซต์: one website's numbers from GA4 (Data API) and Search Console (Search Analytics API),
// read with the sync's service account (Viewer in GA4, Restricted in Search Console).
// Read-only; the caller decides where the result goes (a local file now, Firestore later).
//
// Relative imports only: scripts run this file directly with Node.

export interface WebsiteConfig {
  id: string;
  name: string;
  /** GA4 property number, e.g. "123456789". */
  ga4Property?: string;
  /** Search Console property: "https://example.com/" or "sc-domain:example.com". */
  gscSite?: string;
}

type Fetcher = typeof fetch;

/** One range of a report: totals, and the lists shown under the cards. */
export interface WebsiteRange {
  from: string;
  to: string;
  ga?: {
    views: number;
    sessions: number;
    users: number;
    newUsers: number;
    engagementRate: number;
    aiSessions: number;
    channels: { name: string; sessions: number }[];
    types: { name: string; views: number }[];
    topPages: { path: string; title: string; views: number; users: number; avgSeconds: number; source: string }[];
    aiSources: { source: string; sessions: number }[];
  };
  gsc?: {
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
    topQueries: { query: string; clicks: number; impressions: number; ctr: number; position: number }[];
    topPages: { page: string; clicks: number; impressions: number; ctr: number; position: number }[];
    /** Keywords by the program whose page they lead to (see websiteProgram). */
    programQueries?: { program: string; query: string; clicks: number; impressions: number; position: number }[];
    /** Per program: how many keywords, clicks and impressions in all (the list above keeps the top 50 each). */
    programTotals?: { program: string; keywords: number; clicks: number; impressions: number }[];
  };
}

export interface WebsiteDay {
  date: string;
  views?: number;
  sessions?: number;
  aiSessions?: number;
  clicks?: number;
  impressions?: number;
}

/** Visits that came from an AI assistant (GA4 session source). */
export const AI_SOURCE = /chatgpt|openai|perplexity|gemini|bard|copilot|claude|anthropic|deepseek|meta\.ai|you\.com/i;

/** "/news/xyz" → "news"; "/" → "หน้าแรก". The first path segment stands for the content type. */
export function contentType(path: string): string {
  const seg = decodeURIComponent(String(path || "/").split("?")[0]).split("/").filter(Boolean)[0];
  return seg ? seg.toLowerCase() : "หน้าแรก";
}

/** Website sections that belong to a dashboard program; names match the รายการ filter. */
export const WEBSITE_PROGRAMS: { program: string; path: RegExp; query: RegExp }[] = [
  { program: "ถกไม่เถียง", path: /^\/thediscussion(\/|$)/i, query: /ถก\s*ไม่\s*เถียง|the\s*discussion/i },
  { program: "เงินทองของจริง", path: /^\/money-?guru(\/|$)/i, query: /เงิน\s*ทอง\s*ของ\s*จริง|money\s*guru/i },
  { program: "Kidsfun", path: /^\/kids-?fun(\/|$)/i, query: /kids\s*fun|คิด\s*ฝัน/i },
];
/** Not a program: the company's own pages and name. */
export const WEBSITE_BRAND = "TERO Digital (แบรนด์)";
const BRAND_QUERY = /tero|เทโร/i;

/** The program a keyword belongs to: by the page it leads to, else by its words; brand; or "". */
export function websiteProgram(page: string, query = ""): string {
  let path = page;
  try {
    path = decodeURIComponent(new URL(page).pathname);
  } catch {
    /* already a path */
  }
  const byPage = WEBSITE_PROGRAMS.find((p) => p.path.test(path));
  if (byPage) return byPage.program;
  const byWords = WEBSITE_PROGRAMS.find((p) => p.query.test(query));
  if (byWords) return byWords.program;
  return BRAND_QUERY.test(query) || path === "/" ? WEBSITE_BRAND : "";
}

const num = (v: unknown) => Number(v) || 0;
const day = (v: string) => (/^\d{8}$/.test(v) ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` : v);

async function gaReport(fetcher: Fetcher, token: string, property: string, body: Record<string, unknown>) {
  const res = await fetcher(`https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = (await res.json()) as { rows?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(`GA4 ${res.status}: ${String(j.error?.message || "").slice(0, 160)}`);
  return (j.rows || []).map((r) => ({ d: (r.dimensionValues || []).map((x) => x.value), m: (r.metricValues || []).map((x) => num(x.value)) }));
}

async function gscQuery(fetcher: Fetcher, token: string, site: string, body: Record<string, unknown>) {
  const res = await fetcher(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = (await res.json()) as { rows?: { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(`Search Console ${res.status}: ${String(j.error?.message || "").slice(0, 160)}`);
  return j.rows || [];
}

/** Totals and lists of one date range. */
export async function collectRange(site: WebsiteConfig, from: string, to: string, tokens: { ga?: string; gsc?: string }, fetcher: Fetcher = fetch, top = 20): Promise<WebsiteRange> {
  const out: WebsiteRange = { from, to };
  const dateRanges = [{ startDate: from, endDate: to }];
  if (site.ga4Property && tokens.ga) {
    const p = site.ga4Property;
    const [tot, ch, pages, src] = await Promise.all([
      gaReport(fetcher, tokens.ga, p, { dateRanges, metrics: [{ name: "screenPageViews" }, { name: "sessions" }, { name: "totalUsers" }, { name: "newUsers" }, { name: "engagementRate" }] }),
      gaReport(fetcher, tokens.ga, p, { dateRanges, dimensions: [{ name: "sessionDefaultChannelGroup" }], metrics: [{ name: "sessions" }], orderBys: [{ metric: { metricName: "sessions" }, desc: true }], limit: 12 }),
      gaReport(fetcher, tokens.ga, p, {
        dateRanges,
        dimensions: [{ name: "pagePath" }, { name: "pageTitle" }],
        metrics: [{ name: "screenPageViews" }, { name: "totalUsers" }, { name: "userEngagementDuration" }],
        orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
        limit: 500,
      }),
      gaReport(fetcher, tokens.ga, p, { dateRanges, dimensions: [{ name: "sessionSource" }], metrics: [{ name: "sessions" }], orderBys: [{ metric: { metricName: "sessions" }, desc: true }], limit: 1000 }),
    ]);
    const t = tot[0]?.m || [];
    const types = new Map<string, number>();
    for (const r of pages) types.set(contentType(r.d[0]), (types.get(contentType(r.d[0])) || 0) + r.m[0]);
    const ai = src.filter((r) => AI_SOURCE.test(r.d[0]));
    out.ga = {
      views: num(t[0]),
      sessions: num(t[1]),
      users: num(t[2]),
      newUsers: num(t[3]),
      engagementRate: num(t[4]),
      aiSessions: ai.reduce((a, r) => a + r.m[0], 0),
      channels: ch.map((r) => ({ name: r.d[0], sessions: r.m[0] })),
      types: [...types].map(([name, views]) => ({ name, views })).sort((a, b) => b.views - a.views).slice(0, 8),
      topPages: pages.slice(0, top).map((r) => ({ path: r.d[0], title: r.d[1], views: r.m[0], users: r.m[1], avgSeconds: r.m[1] ? r.m[2] / r.m[1] : 0, source: "" })),
      aiSources: ai.map((r) => ({ source: r.d[0], sessions: r.m[0] })).slice(0, 8),
    };
  }
  if (site.gscSite && tokens.gsc) {
    const base = { startDate: from, endDate: to };
    const [tot, q, pg, qp] = await Promise.all([
      gscQuery(fetcher, tokens.gsc, site.gscSite, { ...base, rowLimit: 1 }),
      gscQuery(fetcher, tokens.gsc, site.gscSite, { ...base, dimensions: ["query"], rowLimit: top }),
      gscQuery(fetcher, tokens.gsc, site.gscSite, { ...base, dimensions: ["page"], rowLimit: top }),
      gscQuery(fetcher, tokens.gsc, site.gscSite, { ...base, dimensions: ["query", "page"], rowLimit: 5000 }),
    ]);
    // One keyword can lead to several pages: add up per (program, keyword); position weighted by impressions.
    const byKey = new Map<string, { program: string; query: string; clicks: number; impressions: number; posSum: number }>();
    for (const r of qp) {
      const query = r.keys?.[0] || "";
      const program = websiteProgram(r.keys?.[1] || "", query);
      if (!program) continue;
      const k = `${program}\u0000${query}`;
      const x = byKey.get(k) || { program, query, clicks: 0, impressions: 0, posSum: 0 };
      x.clicks += r.clicks;
      x.impressions += r.impressions;
      x.posSum += r.position * r.impressions;
      byKey.set(k, x);
    }
    const allProgramQueries = [...byKey.values()]
      .map((x) => ({ program: x.program, query: x.query, clicks: x.clicks, impressions: x.impressions, position: x.impressions ? x.posSum / x.impressions : 0 }))
      .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
    const totals = new Map<string, { program: string; keywords: number; clicks: number; impressions: number }>();
    for (const x of allProgramQueries) {
      const t = totals.get(x.program) || { program: x.program, keywords: 0, clicks: 0, impressions: 0 };
      t.keywords += 1;
      t.clicks += x.clicks;
      t.impressions += x.impressions;
      totals.set(x.program, t);
    }
    const kept = new Map<string, number>();
    const programQueries = allProgramQueries.filter((x) => (kept.set(x.program, (kept.get(x.program) || 0) + 1), kept.get(x.program)! <= 50));
    const t = tot[0];
    out.gsc = {
      clicks: t?.clicks || 0,
      impressions: t?.impressions || 0,
      ctr: t?.ctr || 0,
      position: t?.position || 0,
      topQueries: q.map((r) => ({ query: r.keys?.[0] || "", clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position })),
      topPages: pg.map((r) => ({ page: r.keys?.[0] || "", clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position })),
      programQueries,
      programTotals: [...totals.values()].sort((a, b) => b.clicks - a.clicks),
    };
  }
  return out;
}

/** Every day from `from` to `to`: views, sessions, AI sessions (GA4); clicks, impressions (Search Console). */
export async function collectDaily(site: WebsiteConfig, from: string, to: string, tokens: { ga?: string; gsc?: string }, fetcher: Fetcher = fetch): Promise<WebsiteDay[]> {
  const days = new Map<string, WebsiteDay>();
  const at = (d: string) => days.get(d) || (days.set(d, { date: d }), days.get(d)!);
  if (site.ga4Property && tokens.ga) {
    const dateRanges = [{ startDate: from, endDate: to }];
    const [rows, src] = await Promise.all([
      gaReport(fetcher, tokens.ga, site.ga4Property, { dateRanges, dimensions: [{ name: "date" }], metrics: [{ name: "screenPageViews" }, { name: "sessions" }], limit: 1000 }),
      gaReport(fetcher, tokens.ga, site.ga4Property, { dateRanges, dimensions: [{ name: "date" }, { name: "sessionSource" }], metrics: [{ name: "sessions" }], limit: 100000 }),
    ]);
    for (const r of rows) Object.assign(at(day(r.d[0])), { views: r.m[0], sessions: r.m[1] });
    for (const r of src) if (AI_SOURCE.test(r.d[1])) at(day(r.d[0])).aiSessions = (at(day(r.d[0])).aiSessions || 0) + r.m[0];
  }
  if (site.gscSite && tokens.gsc) {
    const rows = await gscQuery(fetcher, tokens.gsc, site.gscSite, { startDate: from, endDate: to, dimensions: ["date"], rowLimit: 1000 });
    for (const r of rows) Object.assign(at(r.keys?.[0] || ""), { clicks: r.clicks, impressions: r.impressions });
  }
  return [...days.values()].filter((d) => d.date).sort((a, b) => a.date.localeCompare(b.date));
}
