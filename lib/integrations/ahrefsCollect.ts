// เว็บไซต์ → Site health, SEO and AEO from Ahrefs (API v3), kept in websiteStats/ahrefs-{site id}.
// Read once a week: Site Audit crawls weekly, and every read costs API units (about 300 per site) from
// a quota shared with other projects. Numbers are Ahrefs' own; nothing is scored here.
// Relative imports only: scripts run this file with Node.
import { decodeFields, encodeFields, type Firestore } from "./firestoreRest.ts";
import { loadWebsiteConfig, safeMessage } from "./websiteStore.ts";
import type { WebsiteConfig } from "./websiteCollect.ts";

export type Importance = "Error" | "Warning" | "Notice";
export interface AhrefsIssue {
  name: string;
  importance: Importance;
  category: string;
  /** URLs with the issue in the latest crawl, and the change from the crawl before (null = not compared). */
  urls: number;
  change: number | null;
  /** false = the same issue on pages kept out of Google. */
  indexable: boolean;
}
/** One reading, kept so the next one can show what changed. */
export interface AhrefsPoint {
  date: string;
  health: number | null;
  dr: number;
  keywords: number;
  ai: number;
}
export interface AhrefsData {
  /** Bangkok day the numbers were read. */
  date: string;
  audit: { crawledAt: string; health: number; urls: number; errors: number; warnings: number; notices: number } | null;
  issues: AhrefsIssue[];
  dr: number;
  keywords: number;
  keywordsTop3: number;
  /** Ahrefs' estimate of visits a month from Google. */
  traffic: number;
  ai: { total: number; pages: number; platforms: { name: string; responses: number }[] };
  history: AhrefsPoint[];
}

const DAYS_BETWEEN = 7;
const API = "https://api.ahrefs.com/v3";
type Json = Record<string, unknown>;
export interface AhrefsRaw {
  projects: { healthscores?: Json[] };
  issues: { issues?: Json[] } | null;
  rating: { domain_rating?: { domain_rating?: number } };
  metrics: { metrics?: Json };
  ai: { ai_responses_count?: Record<string, { citations?: number; pages?: number } | null> };
}

// Google's two products are read from two sources each (saved prompts and keywords): together they are one line.
const PLATFORMS: [string, string[]][] = [
  ["Google AI Overviews", ["google_ai_overviews", "google_ai_overviews_keywords"]],
  ["Perplexity", ["perplexity"]],
  ["Copilot", ["copilot"]],
  ["Google AI Mode", ["google_ai_mode", "google_ai_mode_keywords"]],
  ["ChatGPT", ["chatgpt"]],
  ["Gemini", ["gemini"]],
  ["Grok", ["grok"]],
];
const n = (v: unknown) => Number(v) || 0;

/** A site can have several Site Audit projects: the one crawled last. */
export function latestProject(raw: AhrefsRaw["projects"]): Json | null {
  const done = (raw.healthscores || []).filter((p) => p.date && p.health_score !== null && p.health_score !== undefined);
  return done.sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
}

const RANK: Record<string, number> = { Error: 0, Warning: 1, Notice: 2 };
export function readAhrefs(raw: AhrefsRaw, date: string, before: AhrefsPoint[] = []): AhrefsData {
  const p = latestProject(raw.projects);
  const counts = raw.ai.ai_responses_count || {};
  const m = raw.metrics.metrics || {};
  const dr = raw.rating.domain_rating?.domain_rating;
  // An empty answer is a broken connection, not a site at zero: keep the old numbers.
  if (dr === undefined || dr === null || !raw.metrics.metrics || !counts.all_platforms) throw new Error("Ahrefs ไม่มีข้อมูลของเว็บนี้");
  const data: AhrefsData = {
    date,
    audit: p && { crawledAt: String(p.date), health: n(p.health_score), urls: n(p.total), errors: n(p.urls_with_errors), warnings: n(p.urls_with_warnings), notices: n(p.urls_with_notices) },
    issues: (raw.issues?.issues || [])
      .filter((i) => n(i.crawled) > 0)
      .map((i) => ({
        name: String(i.name),
        importance: String(i.importance) as Importance,
        category: String(i.category),
        urls: n(i.crawled),
        change: i.change === null || i.change === undefined ? null : n(i.change),
        indexable: i.is_indexable !== false,
      }))
      .sort((a, b) => RANK[a.importance] - RANK[b.importance] || b.urls - a.urls),
    dr: n(dr),
    keywords: n(m.org_keywords),
    keywordsTop3: n(m.org_keywords_1_3),
    traffic: n(m.org_traffic),
    ai: {
      total: n(counts.all_platforms.citations),
      pages: n(counts.all_platforms.pages),
      platforms: PLATFORMS.map(([name, keys]) => ({ name, responses: keys.reduce((a, k) => a + n(counts[k]?.citations), 0) })).sort((a, b) => b.responses - a.responses),
    },
    history: [],
  };
  const point: AhrefsPoint = { date, health: data.audit?.health ?? null, dr: data.dr, keywords: data.keywords, ai: data.ai.total };
  data.history = [...before.filter((h) => h.date !== date), point].sort((a, b) => a.date.localeCompare(b.date)).slice(-104);
  return data;
}

const timed: typeof fetch = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });

export async function collectAhrefs(site: WebsiteConfig, today: string, key: string, before: AhrefsPoint[] = [], fetcher: typeof fetch = timed): Promise<AhrefsData> {
  const target = site.gscSite?.startsWith("http") ? new URL(site.gscSite).hostname : (site.gscSite || site.name).replace(/^sc-domain:/, "");
  const get = async (path: string, params: Record<string, string>) => {
    const res = await fetcher(`${API}/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" } });
    if (!res.ok) throw new Error(`Ahrefs ${res.status} (${path})`);
    return res.json();
  };
  const date = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const projects = (await get("site-audit/projects", { project_url: target })) as AhrefsRaw["projects"];
  const project = latestProject(projects);
  const [issues, rating, metrics, ai] = await Promise.all([
    project ? get("site-audit/issues", { project_id: String(project.project_id) }) : null,
    get("site-explorer/domain-rating", { target, date }),
    get("site-explorer/metrics", { target, date, mode: "subdomains" }),
    get("site-explorer/ai-responses-count", { target, mode: "subdomains", select: ["all_platforms", ...PLATFORMS.flatMap(([, k]) => k)].join(",") }),
  ]);
  return readAhrefs({ projects, issues, rating, metrics, ai } as AhrefsRaw, today, before);
}

/** The sync's step: sites whose numbers are a week old. A site that fails keeps what it had. */
export async function syncAhrefs(db: Firestore, today: string, key: string, fetcher: typeof fetch = timed): Promise<{ sites: number; updated: number; problems: string[] }> {
  const config = await loadWebsiteConfig(db);
  const problems: string[] = [];
  let updated = 0;
  for (const site of config) {
    try {
      const doc = await db.get(`websiteStats/ahrefs-${site.id}`);
      const old = doc ? (JSON.parse(String(decodeFields(doc.fields).json)) as AhrefsData) : null;
      if (old && Date.parse(today) - Date.parse(old.date) < DAYS_BETWEEN * 86400000) continue;
      const data = await collectAhrefs(site, today, key, old?.history, fetcher);
      await db.set(`websiteStats/ahrefs-${site.id}`, encodeFields({ date: data.date, json: JSON.stringify(data) }));
      updated += 1;
    } catch (e) {
      problems.push(`${site.name}: ${safeMessage(e)}`);
    }
  }
  return { sites: config.length, updated, problems };
}
