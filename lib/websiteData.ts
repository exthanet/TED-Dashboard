// เว็บไซต์ data: websiteStats/daily (every site per day) and websiteStats/site-{id} (its lists),
// written by the daily sync (lib/integrations/websiteStore.ts).
// On this PC (npm run dev), until Firestore has them: the git-ignored output/website-local.json
// from scripts/website-stats.mjs. A build never reads that file.
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { WebsiteDay } from "@/lib/integrations/websiteCollect";
import type { WebsiteKeywords, WebsiteRanges, WebsiteSite } from "@/lib/integrations/websiteStore";

export type WebsiteDaily = Omit<WebsiteSite, "ranges" | "keywords">;

async function localSites(): Promise<WebsiteSite[]> {
  if (!(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) return [];
  // This module is served as /@fs/<project>/lib/websiteData.ts, the file as /@fs/<project>/output/website-local.json.
  const file = import.meta.url.replace(/lib\/websiteData\.ts.*$/, "output/website-local.json");
  const res = await fetch(file).catch(() => null);
  const body = res?.ok ? await res.json().catch(() => null) : null;
  return body?.sites || [];
}

/** Every connected site's numbers per day; [] = none yet. */
export async function loadWebsiteDaily(): Promise<WebsiteDaily[]> {
  let failed: unknown = null;
  try {
    const snap = await getDoc(doc(db, "websiteStats", "daily"));
    const sites = (snap.data()?.sites || []) as { id: string; name: string; last: string; generatedAt: string; json: string }[];
    if (sites.length) return sites.map(({ json, ...s }) => ({ ...s, daily: JSON.parse(json) as WebsiteDay[] }));
  } catch (e) {
    failed = e;
  }
  const local = await localSites();
  if (!local.length && failed) throw failed;
  return local;
}

/** One site's lists for the preset ranges; null = none. */
export async function loadWebsiteRanges(id: string): Promise<WebsiteRanges | null> {
  try {
    const snap = await getDoc(doc(db, "websiteStats", `site-${id}`));
    if (snap.exists()) return JSON.parse(String(snap.data().json)) as WebsiteRanges;
  } catch {
    /* fall through to the local file */
  }
  return (await localSites()).find((s) => s.id === id)?.ranges || null;
}

/** Every Google keyword of a site for one preset range; {} = none. */
export async function loadWebsiteKeywords(id: string, range: string): Promise<WebsiteKeywords> {
  try {
    const snap = await getDoc(doc(db, "websiteStats", `keywords-${id}-${range}`));
    if (snap.exists()) return JSON.parse(String(snap.data().json)) as WebsiteKeywords;
  } catch {
    /* fall through to the local file */
  }
  return (await localSites()).find((s) => s.id === id)?.keywords?.[range] || {};
}
