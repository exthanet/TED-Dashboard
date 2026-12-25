import type { RawRow, RecordRow } from "@/lib/dashboard/types";

export const n = (v: unknown) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const text = String(v ?? "").trim(),
    isPercent = text.includes("%"),
    x = Number(text.replaceAll(",", "").replace("%", ""));
  return Number.isFinite(x) ? (isPercent ? x / 100 : x) : 0;
};

export const s = (v: unknown) => String(v ?? "").trim();

export const pick = (r: RawRow, ...keys: string[]) => {
  for (const key of keys)
    if (r[key] !== undefined && r[key] !== null && r[key] !== "") return r[key];
  return null;
};

// masterData stores dates as plain days ("YYYY-MM-DD") that match the source
// files exactly. The dashboard reads them as written and never shifts them;
// anything else is flagged so it gets fixed in the data, not hidden in code.

/** A plain calendar day as stored in masterData. */
export const isPlainDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Excel serial (days since 1899-12-30) → YYYY-MM-DD, date arithmetic only. */
const serialDay = (n: number) =>
  new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10);

const dmyDay = (t: string) => {
  const m = t.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?:\s|$)/);
  if (!m) return "";
  let year = Number(m[3]);
  if (year > 2400) year -= 543; // Buddhist Era (2569 → 2026)
  return `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
};

/**
 * The day exactly as written in an imported file: Excel serial, "YYYY-MM-DD"
 * or "DD/MM/YYYY" (Buddhist years allowed). Returns "" for anything that would
 * need a timezone guess (JS Dates, timestamps), so imports never invent a day.
 */
export function sourceDay(v: unknown): string {
  if (typeof v === "number") return v > 20000 && v < 80000 ? serialDay(v) : "";
  const t = s(v);
  if (isPlainDay(t)) return t;
  return dmyDay(t);
}

/** Rows whose stored date is not a plain "YYYY-MM-DD" day. */
export function countNonPlainDates(rows: RawRow[]): number {
  return rows.filter((r) => {
    const v = pick(r, "Date", "date", "Publish Date");
    return v !== null && !isPlainDay(v);
  }).length;
}

/** Day the dashboard uses for a row. Plain days and file formats are read as written. */
export const excelDate = (v: unknown) => {
  if (!v) return "";
  const day = sourceDay(v);
  if (day) return day;
  // Legacy shapes (Firestore Timestamps, JS Dates, ISO instants) are read
  // literally as their UTC date, with no adjustment. countNonPlainDates makes
  // the dashboard warn about them so the data is corrected at the source.
  if (typeof v === "object" && v !== null) {
    if ("toDate" in v && typeof (v as { toDate: () => Date }).toDate === "function") {
      const d = (v as { toDate: () => Date }).toDate();
      return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
    }
    if ("seconds" in v && typeof (v as { seconds: number }).seconds === "number") {
      return new Date((v as { seconds: number }).seconds * 1000).toISOString().slice(0, 10);
    }
  }
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  if (typeof v === "number") {
    if (v > 1000000000000) return new Date(v).toISOString().slice(0, 10);
    if (v > 1000000000) return new Date(v * 1000).toISOString().slice(0, 10);
    return "";
  }
  const t = s(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const parsed = new Date(t);
  return isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
};

export const normalizeVdoType = (v: string, p: string) => {
  const t = v.toLowerCase();
  if (p === "TV" || t.includes("tv")) return "TV Episode";
  if (t.includes("live")) return p === "YouTube" ? "YouTube Live" : `${p} Live`;
  if (t.includes("short")) return "YouTube Shorts";
  if (t.includes("highlight")) return "YouTube Highlight";
  if (p === "YouTube" && (t.includes("full") || t.includes("episode")))
    return "YouTube Full Episode";
  if (t.includes("reel")) return "Facebook/IG Reels";
  if (p === "TikTok") return "TikTok";
  if (p === "YouTube" && t.includes("video")) return "YouTube Highlight";
  return v || "Other";
};

export const normalizeTopic = (v: string) => {
  const x = v.toLowerCase();
  // "ไม่ระบุ" and spreadsheet errors such as "#REF!" mean the same as blank.
  if (!x || x === "ไม่ระบุ" || x.startsWith("#")) return "ไม่ระบุประเภท";
  if (x.includes("กัมพูชา")) return "ข่าวไทย–กัมพูชา";
  if (x.includes("อิหร่าน") || x.includes("สหรัฐ") || x.includes("ต่างประเทศ"))
    return "ข่าวต่างประเทศ / อิหร่าน–สหรัฐ";
  if (x.includes("ตำรวจ") || x.includes("อาชญากรรม") || x.includes("สแกม"))
    return "ข่าวตำรวจ / อาชญากรรม / สแกมเมอร์";
  if (x.includes("กระแส") || x.includes("viral")) return "ข่าวกระแส / Viral";
  if (x.includes("ชาวบ้าน")) return "ข่าวชาวบ้าน";
  if (x.includes("ผู้ว่า") || x.includes("บิ๊กโจ๊ก") || x.includes("บุคคล"))
    return "ข่าวบุคคล / การเมืองท้องถิ่น";
  if (x.includes("ประวัติศาสตร์")) return "ประวัติศาสตร์";
  if (x.includes("พระเครื่อง")) return "พระเครื่อง";
  if (x.includes("ลูกค้า") || x.includes("งานขอ") || x.includes("branded"))
    return "งานลูกค้า / Branded Content";
  if (x.includes("การเงิน")) return "การเงิน / ธุรกิจ";
  if (x.includes("การเมือง") || x.includes("การมือง")) return "ข่าวการเมือง";
  return v;
};

export function normalize(r: RawRow): RecordRow {
  const raw = s(pick(r, "Platform", "platform"));
  const channel = s(pick(r, "Channel", "channel", "Page Name", "page-name"));
  const platform =
    raw ||
    (channel.toLowerCase().includes("one") ||
    channel.toLowerCase().includes("gmm")
      ? "TV"
      : "Other");
  const views = n(pick(r, "Views", "views", "View"));
  const likes = n(pick(r, "Likes", "likes", "Like"));
  const comments = n(pick(r, "Comments", "comments"));
  const shares = n(pick(r, "Shares", "shares", "Share"));
  const engagement =
    n(pick(r, "Engagement", "engagement")) || likes + comments + shares;
  const rate = n(
    pick(r, "Engagement_Rate", "Engagement Rate", "engagement_rate"),
  );
  const notes = s(pick(r, "Notes", "notes"));
  const gmmRating = n(notes.match(/GMM Rating:\s*([\d,.]+)/i)?.[1]);
  const gmmAudience = n(notes.match(/GMM Audience:\s*([\d,]+)/i)?.[1]);
  const sourceAudience = n(pick(r, "TV_Audience_Total"));
  return {
    date: excelDate(pick(r, "Date", "date", "Publish Date")),
    program: s(pick(r, "Program", "รายการ", "program")) || "ไม่ระบุรายการ",
    episodeId: s(pick(r, "Episode_ID", "Episode ID")),
    topic: s(pick(r, "Topic", "ประเด็น", "Video title")),
    topicType: normalizeTopic(
      s(pick(r, "Topic_Type", "Topic Type", "ประเภทเนื้อหา")),
    ),
    vdoType: normalizeVdoType(
      s(pick(r, "VDO_Type", "VDO Type", "video type")),
      platform,
    ),
    platform,
    channel,
    province: s(pick(r, "Province", "จังหวัด", "province")),
    contentId: s(pick(r, "Content_ID", "Content", "Video ID")),
    url: s(pick(r, "URL", "Url")),
    durationMin: n(pick(r, "Duration_Min", "Duration Min")),
    views,
    likes,
    comments,
    shares,
    engagement,
    engagementRate: rate || (views ? engagement / views : 0),
    ratingTotal: n(pick(r, "TV_Rating_Total", "Rating Total")),
    ratingBkk: n(pick(r, "TV_Rating_15+BKK")),
    ratingUrban: n(pick(r, "TV_Rating_15+URBAN")),
    ratingBkkUrban: n(pick(r, "TV_Rating_15+BKK&URBAN")),
    ratingRural: n(pick(r, "TV_Rating_15+RURAL")),
    audienceTotal: sourceAudience || (platform === "TV" ? views : 0),
    gmmRating,
    gmmAudience,
    // Filled when the GMM25 row is merged into its episode (normalizeRowsWithDeduplication).
    gmmBkk: null,
    gmmUrban: null,
    gmmBkkUrban: null,
    gmmRural: null,
    bestOfMonth: s(pick(r, "Best_of_Month", "Best of Month")),
    uploadCount: n(pick(r, "Upload_Count")) || 1,
    revenue: n(pick(r, "Revenue", "Estimated revenue (THB)")),
    publishTime: s(pick(r, "Publish_Time")),
    hashtags: s(pick(r, "Hashtags")),
    avgWatchSec: n(pick(r, "Avg_Watch_Sec")),
    videoLengthSec: n(pick(r, "Video_Length_Sec")),
    skipRate: s(pick(r, "Skip_Rate")) === "" ? null : n(pick(r, "Skip_Rate")),
    clicks: s(pick(r, "Clicks")) === "" ? null : n(pick(r, "Clicks")),
    linkClicks: s(pick(r, "Link_Clicks")) === "" ? null : n(pick(r, "Link_Clicks")),
    impressions: n(pick(r, "Impressions")),
  };
}

/**
 * Normalizes an array of raw rows and deduplicates TV rows by Date + Program so each broadcast episode is counted exactly once with merged One31 + GMM25 ratings.
 */
export function normalizeRowsWithDeduplication(rawRows: RawRow[]): RecordRow[] {
  const normalized = rawRows.map(normalize).filter((r) => r.date);
  const digitalRows: RecordRow[] = [];
  const tvByDateAndProgram = new Map<string, RecordRow[]>();

  for (const row of normalized) {
    if (row.platform === "TV" || row.ratingTotal > 0 || row.gmmRating > 0) {
      const key = `${row.date}_${row.program || "ถกไม่เถียง"}`;
      if (!tvByDateAndProgram.has(key)) {
        tvByDateAndProgram.set(key, []);
      }
      tvByDateAndProgram.get(key)!.push(row);
    } else {
      digitalRows.push(row);
    }
  }

  const mergedTvRows: RecordRow[] = [];
  for (const [, list] of tvByDateAndProgram.entries()) {
    // A broadcast can arrive as one row per channel ("One31", "GMM25"), as a
    // legacy "ONE31" row carrying GMM figures in Notes, or both. Take each
    // channel's figures from that channel's own row, never from the other's.
    const isGmm = (r: RecordRow) => /gmm/i.test(r.channel);
    const one31Rows = list.filter((r) => !isGmm(r));
    const one31Row =
      one31Rows.find((r) => r.ratingTotal > 0 && r.topic) ||
      one31Rows.find((r) => r.ratingTotal > 0);
    const gmmChannelRow = list.find((r) => isGmm(r) && (r.ratingTotal > 0 || r.audienceTotal > 0));
    const gmmNotesRow = list.find((r) => r.gmmRating > 0 || r.gmmAudience > 0);
    const base = one31Row || one31Rows.find((r) => r.topic) || one31Rows[0] || list[0];

    mergedTvRows.push({
      ...base,
      topic: base.topic || list.find((r) => r.topic)?.topic || "",
      platform: "TV",
      channel: "ONE31",
      ratingTotal: one31Row?.ratingTotal || 0,
      ratingBkk: one31Row?.ratingBkk || 0,
      ratingUrban: one31Row?.ratingUrban || 0,
      ratingBkkUrban: one31Row?.ratingBkkUrban || 0,
      ratingRural: one31Row?.ratingRural || 0,
      audienceTotal: one31Row?.audienceTotal || 0,
      gmmRating: gmmChannelRow?.ratingTotal || gmmNotesRow?.gmmRating || 0,
      gmmAudience: gmmChannelRow?.audienceTotal || gmmNotesRow?.gmmAudience || 0,
      // Areas come only from GMM25's own row; legacy Notes carry the nationwide figure alone.
      gmmBkk: gmmChannelRow?.ratingBkk ?? null,
      gmmUrban: gmmChannelRow?.ratingUrban ?? null,
      gmmBkkUrban: gmmChannelRow?.ratingBkkUrban ?? null,
      gmmRural: gmmChannelRow?.ratingRural ?? null,
    });
  }

  return [...digitalRows, ...mergedTvRows];
}

