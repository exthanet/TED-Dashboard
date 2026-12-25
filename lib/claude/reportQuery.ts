// Questions Claude asks about the dashboard's data (scripts/claude-connector.mjs).
//
// Claude picks the filters, the grouping and the numbers; everything is counted here,
// from the same normalized rows the dashboard uses, so Claude never adds up rows itself.
// Read only, and no revenue: the figures of money are never read or returned.
//
// Relative imports only: Node runs this file directly.
import type { RecordRow } from "../dashboard/types.ts";

export const PLATFORMS = ["YouTube", "TikTok", "Facebook", "Instagram"];
export const GROUPS = ["program", "platform", "channel", "topicType", "vdoType", "month", "week", "day", "weekday", "hour"] as const;
export const METRICS = ["posts", "views", "engagement", "likes", "comments", "shares"] as const;
export const CLIP_SORTS = ["views", "engagement", "engagementRate", "likes", "comments", "shares", "date"] as const;
export type Group = (typeof GROUPS)[number];
export type ClipSort = (typeof CLIP_SORTS)[number];

export interface Filters {
  startDate?: string;
  endDate?: string;
  programs?: string[];
  platforms?: string[];
  channels?: string[];
  topicTypes?: string[];
  vdoTypes?: string[];
  /** Every word must be in the title or hashtags. */
  search?: string;
}

/** A question that can't be answered as asked: the message goes back to Claude. */
export class QueryError extends Error {}

/** What each number means and what is missing: sent with every answer that needs it. */
export const NOTES = {
  views: "Views = ยอดที่แต่ละแพลตฟอร์มนับเอง (Facebook โพสต์ = Meta Views, Reels = จำนวนครั้งที่เล่น) วิธีนับต่างกัน เทียบข้ามแพลตฟอร์มด้วยความระวัง",
  lifetime: "ตัวเลขคือยอดสะสมของคลิปที่ลงในช่วงวันที่เลือก นับถึงวันของข้อมูล ไม่ใช่ยอดที่เกิดขึ้นในช่วงนั้น",
  engagement: "Engagement = Likes + Comments + Shares",
  clips: "นับ 1 โพสต์ต่อ 1 แพลตฟอร์ม คลิปเดียวกันที่ลง 4 แพลตฟอร์มนับเป็น 4",
  reels: "Facebook Reels ไม่มียอดแชร์ (ระบบบันทึกเป็น 0) engagement ของ Facebook จึงอาจต่ำกว่าจริง",
  impressions: "ไม่มี impression แยก: มีเฉพาะโพสต์ Facebook ที่ไม่ใช่ Reels และเป็นตัวเลขเดียวกับ Views ห้ามใช้ Views แทน impression",
  old: "การ sync รายวันอัปเดตโพสต์ย้อนหลังราว 90 วัน ยอดของโพสต์ที่เก่ากว่านั้นอาจต่ำกว่าปัจจุบัน",
  tv: "เรตติ้ง TV แยกจากยอดออนไลน์ อย่านำมาบวกกัน เทปที่ยังไม่มีเรตติ้งไม่นับในค่าเฉลี่ย",
  revenue: "ตัวเชื่อมนี้ไม่มีข้อมูลรายได้",
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const low = (v: string) => v.toLowerCase().trim();
const online = (r: RecordRow) => r.platform !== "TV";

function checkDay(v: string | undefined, name: string) {
  if (v === undefined || v === "") return;
  const d = new Date(`${v}T00:00:00Z`);
  if (!DAY.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new QueryError(`${name} ต้องเป็นวันที่จริงแบบ YYYY-MM-DD (ค.ศ.) ได้รับ "${v}"`);
}

const values = (rows: RecordRow[], key: "program" | "platform" | "channel" | "topicType" | "vdoType") => {
  const count = new Map<string, number>();
  for (const r of rows) if (r[key]) count.set(r[key], (count.get(r[key]) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]);
};

/** The exact names behind what was asked (letter case ignored); an unknown name is refused, never read as "no data". */
function known(rows: RecordRow[], key: Parameters<typeof values>[1], asked: string[] | undefined): Set<string> | null {
  if (!asked?.length) return null;
  const all = values(rows, key).map(([v]) => v);
  const out = new Set<string>();
  for (const a of asked) {
    const hits = all.filter((v) => low(v) === low(a));
    if (!hits.length) {
      const near = all.filter((v) => low(v).includes(low(a)) || low(a).includes(low(v))).slice(0, 8);
      throw new QueryError(`ไม่พบ ${key} "${a}"${near.length ? ` ใกล้เคียง: ${near.join(", ")}` : " ดูชื่อที่มีจาก describe_data"}`);
    }
    hits.forEach((h) => out.add(h));
  }
  return out;
}

/** Online posts (never TV) that match. */
export function filterRows(all: RecordRow[], f: Filters): RecordRow[] {
  checkDay(f.startDate, "startDate");
  checkDay(f.endDate, "endDate");
  if (f.startDate && f.endDate && f.startDate > f.endDate) throw new QueryError("startDate อยู่หลัง endDate");
  const rows = all.filter(online);
  const program = known(rows, "program", f.programs);
  const platform = known(rows, "platform", f.platforms);
  const channel = known(rows, "channel", f.channels);
  const topic = known(rows, "topicType", f.topicTypes);
  const vdo = known(rows, "vdoType", f.vdoTypes);
  const words = low(f.search || "").split(/\s+/).filter(Boolean);
  return rows.filter(
    (r) =>
      (!f.startDate || r.date >= f.startDate) &&
      (!f.endDate || r.date <= f.endDate) &&
      (!program || program.has(r.program)) &&
      (!platform || platform.has(r.platform)) &&
      (!channel || channel.has(r.channel)) &&
      (!topic || topic.has(r.topicType)) &&
      (!vdo || vdo.has(r.vdoType)) &&
      (!words.length || words.every((w) => low(`${r.topic} ${r.hashtags}`).includes(w))),
  );
}

const WEEKDAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
/** Monday of the week. */
const weekOf = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

export function groupValue(r: RecordRow, g: Group): string {
  if (g === "month") return r.date.slice(0, 7);
  if (g === "week") return weekOf(r.date);
  if (g === "day") return r.date;
  if (g === "weekday") return `${(weekday(r.date) + 6) % 7 + 1} ${WEEKDAYS[weekday(r.date)]}`;
  if (g === "hour") return /^\d{2}:/.test(r.publishTime) ? r.publishTime.slice(0, 2) : "ไม่ทราบเวลา";
  return r[g] || "ไม่ระบุ";
}

const median = (list: number[]) => {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface Totals {
  posts: number;
  views: number;
  engagement: number;
  likes: number;
  comments: number;
  shares: number;
  /** Engagement of the posts that have views ÷ views, percent (as on the dashboard); null without views. */
  engagementRatePct: number | null;
  viewsPerPost: number | null;
  engagementPerPost: number | null;
  medianViews: number | null;
  medianEngagement: number | null;
}

/** Engagement counted in the rate: photo posts without a view count are left out, like the dashboard's own rate. */
export const rateEngagement = (rows: RecordRow[]) => rows.reduce((a, r) => a + (r.views > 0 ? r.engagement : 0), 0);

export function totals(rows: RecordRow[]): Totals {
  const sum = (k: "views" | "engagement" | "likes" | "comments" | "shares") => rows.reduce((a, r) => a + r[k], 0);
  const posts = rows.length;
  const views = sum("views");
  const engagement = sum("engagement");
  return {
    posts,
    views,
    engagement,
    likes: sum("likes"),
    comments: sum("comments"),
    shares: sum("shares"),
    engagementRatePct: views ? round((rateEngagement(rows) / views) * 100) : null,
    viewsPerPost: posts ? round(views / posts, 1) : null,
    engagementPerPost: posts ? round(engagement / posts, 1) : null,
    medianViews: posts ? median(rows.map((r) => r.views)) : null,
    medianEngagement: posts ? median(rows.map((r) => r.engagement)) : null,
  };
}

/** Days in the asked range (both ends counted); an open end stops at the matching rows. */
function period(rows: RecordRow[], f: Filters) {
  let first = "";
  let last = "";
  for (const r of rows) {
    if (!first || r.date < first) first = r.date;
    if (r.date > last) last = r.date;
  }
  const start = f.startDate || first;
  const end = f.endDate || last;
  const days = start && end ? Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1 : 0;
  return { start, end, days, firstPost: first, lastPost: last };
}

function notesFor(rows: RecordRow[]): string[] {
  const out = [NOTES.lifetime, NOTES.clips, NOTES.engagement, NOTES.views, NOTES.old];
  if (rows.some((r) => r.platform === "Facebook")) out.push(NOTES.reels);
  return out;
}

export const MAX_GROUPS = 400;

export function summarize(all: RecordRow[], f: Filters, groupBy: Group[] = [], sortBy: keyof Totals | "group" = "views", limit = 100) {
  for (const g of groupBy) if (!GROUPS.includes(g)) throw new QueryError(`จัดกลุ่มตาม "${g}" ไม่ได้ ใช้ได้: ${GROUPS.join(", ")}`);
  if (groupBy.length > 3) throw new QueryError("จัดกลุ่มได้ไม่เกิน 3 ระดับ");
  const rows = filterRows(all, f);
  const range = period(rows, f);
  const total = totals(rows);
  const perDay = range.days ? { posts: round(total.posts / range.days), views: round(total.views / range.days, 1), engagement: round(total.engagement / range.days, 1) } : null;
  const answer = { period: range, total, perDay, notes: notesFor(rows) };
  if (!groupBy.length) return answer;
  const map = new Map<string, { names: Record<string, string>; rows: RecordRow[] }>();
  for (const r of rows) {
    const names = Object.fromEntries(groupBy.map((g) => [g, groupValue(r, g)]));
    const key = JSON.stringify(Object.values(names));
    const entry = map.get(key);
    if (entry) entry.rows.push(r);
    else map.set(key, { names, rows: [r] });
  }
  const groups = [...map].map(([key, e]) => ({ key, row: { ...e.names, ...totals(e.rows) } }));
  const val = (t: Totals) => (sortBy === "group" ? 0 : (t[sortBy] ?? -1));
  groups.sort((a, b) => (sortBy === "group" ? 0 : val(b.row) - val(a.row)) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const max = Math.min(Math.max(1, Math.floor(limit)), MAX_GROUPS);
  return { ...answer, groupCount: groups.length, groupsShown: Math.min(max, groups.length), groups: groups.slice(0, max).map((g) => g.row) };
}

export const MAX_CLIPS = 100;

export function listClips(all: RecordRow[], f: Filters, sortBy: ClipSort = "views", order: "desc" | "asc" = "desc", limit = 20, minViews = 0) {
  if (!CLIP_SORTS.includes(sortBy)) throw new QueryError(`เรียงตาม "${sortBy}" ไม่ได้ ใช้ได้: ${CLIP_SORTS.join(", ")}`);
  const rows = filterRows(all, f).filter((r) => r.views >= minViews);
  const rate = (r: RecordRow) => (r.views ? r.engagement / r.views : 0);
  const val = (r: RecordRow) => (sortBy === "engagementRate" ? rate(r) : r[sortBy]);
  const dir = order === "asc" ? 1 : -1;
  rows.sort((a, b) => (val(a) < val(b) ? -dir : val(a) > val(b) ? dir : 0));
  const max = Math.min(Math.max(1, Math.floor(limit)), MAX_CLIPS);
  return {
    period: period(rows, f),
    matched: rows.length,
    shown: Math.min(max, rows.length),
    clips: rows.slice(0, max).map((r) => ({
      date: r.date,
      time: r.publishTime,
      program: r.program,
      platform: r.platform,
      channel: r.channel,
      vdoType: r.vdoType,
      topicType: r.topicType,
      title: r.topic.replace(/\s+/g, " ").trim().slice(0, 160),
      views: r.views,
      engagement: r.engagement,
      likes: r.likes,
      comments: r.comments,
      shares: r.shares,
      engagementRatePct: r.views ? round(rate(r) * 100) : null,
      url: r.url,
    })),
    notes: notesFor(rows),
  };
}

/** TV episodes with their ratings: ONE31 and GMM25 kept apart. */
export function tvRatings(all: RecordRow[], f: Pick<Filters, "startDate" | "endDate" | "programs">, limit = 60) {
  checkDay(f.startDate, "startDate");
  checkDay(f.endDate, "endDate");
  if (f.startDate && f.endDate && f.startDate > f.endDate) throw new QueryError("startDate อยู่หลัง endDate");
  const tv = all.filter((r) => !online(r));
  const program = known(tv, "program", f.programs);
  const rows = tv
    .filter((r) => (!f.startDate || r.date >= f.startDate) && (!f.endDate || r.date <= f.endDate) && (!program || program.has(r.program)))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const avg = (list: number[], d: number) => {
    const has = list.filter((v) => v > 0);
    return { average: has.length ? round(has.reduce((a, b) => a + b, 0) / has.length, d) : null, episodes: has.length };
  };
  const max = Math.min(Math.max(1, Math.floor(limit)), 300);
  return {
    period: period(rows, f),
    episodes: rows.length,
    one31: { rating: avg(rows.map((r) => r.ratingTotal), 3), audience: avg(rows.map((r) => r.audienceTotal), 0) },
    gmm25: { rating: avg(rows.map((r) => r.gmmRating), 3), audience: avg(rows.map((r) => r.gmmAudience), 0) },
    shown: Math.min(max, rows.length),
    list: rows.slice(0, max).map((r) => ({
      date: r.date,
      program: r.program,
      topic: r.topic.slice(0, 160),
      one31Rating: r.ratingTotal || null,
      one31Audience: r.audienceTotal || null,
      gmm25Rating: r.gmmRating || null,
      gmm25Audience: r.gmmAudience || null,
    })),
    notes: [NOTES.tv],
  };
}

export function describeData(all: RecordRow[], dataAsOf: string) {
  const rows = all.filter(online);
  const tv = all.filter((r) => !online(r));
  const list = (key: Parameters<typeof values>[1], max: number) => values(rows, key).slice(0, max).map(([name, posts]) => ({ name, posts }));
  const latest = Object.fromEntries(list("platform", 10).map(({ name }) => [name, period(rows.filter((r) => r.platform === name), {}).lastPost]));
  return {
    dataAsOf,
    online: { posts: rows.length, firstPost: period(rows, {}).firstPost, latestPostByPlatform: latest },
    tv: { episodes: tv.length, programs: values(tv, "program").map(([v]) => v), latestEpisode: period(tv, {}).lastPost },
    programs: list("program", 80),
    platforms: list("platform", 10),
    channels: list("channel", 60),
    topicTypes: list("topicType", 60),
    vdoTypes: list("vdoType", 30),
    groupBy: GROUPS,
    notes: Object.values(NOTES),
  };
}
