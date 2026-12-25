// ค้นหา page: works out the answer to a question read by ask.ts, from the same rows as the
// rest of the dashboard. Nothing is estimated: sums, divisions, averages and medians only.
//
// Relative imports only: tests run this file directly with Node.
import type { RecordRow } from "./types.ts";
import { groupValue, rateEngagement, totals, type Totals } from "../claude/reportQuery.ts";
import { competitorRanking, type CompetitorRow } from "./competitors.ts";
import { daysIn, type Ask, type AskGroup, type AskMetric, type AskPeriod, type AskStat } from "./ask.ts";
import { TV_AREAS, TV_CHANNELS, TV_PROGRAMS, tvAudienceOf, tvLines, tvRating, tvReportRows, type TvChannel } from "./tvReport.ts";

export const METRIC_LABEL: Record<AskMetric, string> = { views: "วิว", engagement: "Engagement", er: "Engagement rate", likes: "ไลก์", comments: "คอมเมนต์", shares: "แชร์", posts: "จำนวนโพสต์" };
export const STAT_LABEL: Record<AskStat, string> = { total: "ยอดรวม", perPost: "เฉลี่ยต่อคลิป", perDay: "เฉลี่ยต่อวัน", median: "ค่ากลางต่อคลิป", share: "สัดส่วน %" };
export const GROUP_LABEL: Record<AskGroup, string> = { program: "รายการ", platform: "แพลตฟอร์ม", channel: "ช่อง / เพจ", topicType: "ประเภทเนื้อหา", vdoType: "ประเภทวิดีโอ", month: "เดือน", week: "สัปดาห์", day: "วัน", weekday: "วันในสัปดาห์", hour: "ชั่วโมงที่ลง" };

export type Fmt = "int" | "dec" | "pct" | "change" | "rating" | "text" | "date";
export interface AnswerTable {
  title: string;
  columns: { label: string; fmt: Fmt }[];
  rows: (string | number | null)[][];
  /** The last row is the total. */
  total?: boolean;
  note?: string;
}
export interface AnswerCard {
  label: string;
  value: number | null;
  fmt: Fmt;
  /** How it was worked out, with the numbers used. */
  how: string;
  /** Against the earlier period, percent. */
  change?: number | null;
}
export interface Answer {
  cards: AnswerCard[];
  /** One sentence comparing two things. */
  line?: string;
  tables: AnswerTable[];
  /** The clips counted, best first (or the list asked for). */
  clips: RecordRow[];
  /** Clips are the answer itself, not just the ones counted. */
  clipsFirst: boolean;
  matched: number;
  notes: string[];
}

const n0 = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(v);
const thDay = (d: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" }).format(new Date(`${d}T00:00:00Z`));
const thMonth = (m: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", month: "short", year: "2-digit" }).format(new Date(`${m}-01T00:00:00Z`));
export function periodLabel(p: AskPeriod): string {
  if (!p.start && !p.end) return "ทุกวันที่มีข้อมูล";
  if (p.start === p.end) return thDay(p.start);
  return `${p.start <= "2000-01-01" || !p.start ? "เริ่มต้น" : thDay(p.start)} – ${thDay(p.end)}`;
}

const inPeriod = (r: RecordRow, p: AskPeriod) => (!p.start || r.date >= p.start) && (!p.end || r.date <= p.end);
const erOf = (r: RecordRow) => (r.views ? (r.engagement / r.views) * 100 : 0);
const valueOf = (r: RecordRow, m: AskMetric) => (m === "er" ? erOf(r) : m === "posts" ? 1 : r[m]);
const pctChange = (now: number | null, was: number | null) => (now === null || !was ? null : ((now - was) / was) * 100);

/** Every word of any one term, in the title, show, channel or hashtags. */
export function matchesTerms(r: RecordRow, terms: string[]): boolean {
  if (!terms.length) return true;
  const hay = `${r.topic} ${r.program} ${r.channel} ${r.hashtags || ""}`.toLowerCase();
  return terms.some((t) => t.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w)));
}

type Part = "programs" | "platforms" | "vdoTypes" | "topicTypes" | "terms";
function matches(r: RecordRow, a: Ask, skip?: Part): boolean {
  const ok = (part: Part, v: string) => skip === part || !a[part].length || a[part].includes(v);
  if (!ok("programs", r.program) || !ok("platforms", r.platform) || !ok("vdoTypes", r.vdoType) || !ok("topicTypes", r.topicType)) return false;
  if (skip !== "terms" && !matchesTerms(r, a.terms)) return false;
  if (a.bound) {
    const v = valueOf(r, a.bound.metric);
    if (a.bound.min !== undefined && v < a.bound.min) return false;
    if (a.bound.max !== undefined && v > a.bound.max) return false;
  }
  return true;
}

const median = (list: number[]) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const total = (t: Totals, m: AskMetric): number | null => (m === "er" ? t.engagementRatePct : t[m]);
/** One number for a set of clips. `base` = the whole, for a share. */
function figure(rows: RecordRow[], m: AskMetric, stat: AskStat, days: number, base?: RecordRow[]): number | null {
  const t = totals(rows);
  if (m === "er") return t.engagementRatePct;
  const v = total(t, m)!;
  if (stat === "perDay") return days ? v / days : null;
  if (m !== "posts" && stat === "perPost") return rows.length ? v / rows.length : null;
  if (m !== "posts" && stat === "median") return median(rows.map((r) => valueOf(r, m)));
  if (stat === "share") {
    const whole = total(totals(base || rows), m)!;
    return whole ? (v / whole) * 100 : null;
  }
  return v;
}
const fmtOf = (m: AskMetric, stat: AskStat): Fmt => (m === "er" || stat === "share" ? "pct" : stat === "total" ? "int" : "dec");
const nameOf = (m: AskMetric, stat: AskStat) => (stat === "total" || m === "er" ? METRIC_LABEL[m] : stat === "share" ? `สัดส่วน${METRIC_LABEL[m]}` : `${METRIC_LABEL[m]}${STAT_LABEL[stat].replace("ค่ากลาง", " ค่ากลาง").replace("เฉลี่ย", " เฉลี่ย")}`);

function howOf(rows: RecordRow[], m: AskMetric, stat: AskStat, days: number, base?: RecordRow[]): string {
  const t = totals(rows);
  const posts = `${n0(t.posts)} โพสต์`;
  if (m === "er") return `${n0(rateEngagement(rows))} engagement ÷ ${n0(t.views)} วิว (ไม่นับโพสต์ที่ไม่มียอดวิว)`;
  const v = `${n0(total(t, m)!)}${m === "posts" ? " โพสต์" : ` ${METRIC_LABEL[m]}`}`;
  if (stat === "perDay") return `${v} ÷ ${n0(days)} วัน`;
  if (stat === "share") return `${v} ÷ ทั้งหมด ${n0(total(totals(base || rows), m)!)}`;
  if (m === "posts") return "1 โพสต์ต่อ 1 แพลตฟอร์ม";
  if (stat === "perPost") return `${v} ÷ ${posts}`;
  if (stat === "median") return `ครึ่งหนึ่งของ ${posts} ได้มากกว่านี้`;
  return `จาก ${posts}`;
}

const TIME: AskGroup[] = ["month", "week", "day", "weekday", "hour"];
const showGroup = (g: AskGroup, v: string) =>
  g === "month" ? thMonth(v) : g === "day" ? thDay(v) : g === "week" ? `${thDay(v)} (จันทร์)` : g === "weekday" ? v.slice(2) : g === "hour" && /^\d/.test(v) ? `${v}:00–${v}:59` : v;

function grouped(rows: RecordRow[], groups: AskGroup[]) {
  const map = new Map<string, { names: string[]; rows: RecordRow[] }>();
  for (const r of rows) {
    const names = groups.map((g) => groupValue(r, g));
    const key = JSON.stringify(names);
    const e = map.get(key);
    if (e) e.rows.push(r);
    else map.set(key, { names, rows: [r] });
  }
  return map;
}

const MAX_CLIPS = 100;
const MAX_ROWS = 400;
/** Below this an engagement rate says little: a clip with 3 views and 1 like is 33%. */
export const MIN_VIEWS_FOR_ER = 1000;

function onlineAnswer(all: RecordRow[], a: Ask): Answer {
  const online = all.filter((r) => r.platform !== "TV");
  const notes: string[] = [];
  const last = a.periods[a.periods.length - 1];
  const before = a.periods.length > 1 ? a.periods[0] : null;
  const ofPeriod = (p: AskPeriod, skip?: Part) => online.filter((r) => inPeriod(r, p) && matches(r, a, skip));
  const now = ofPeriod(last);
  const was = before ? ofPeriod(before) : null;
  const days = daysIn(last);
  const main = a.metrics[0];

  // A share of what: everything but the narrowest thing asked about.
  const part = (["terms", "topicTypes", "vdoTypes", "platforms", "programs"] as Part[]).find((p) => a[p].length && !(p === "programs" && (a.fromFilter.program || a.groups.length > 0)) && !(p === "platforms" && a.groups.includes("platform")));
  const base = (p: AskPeriod) => (a.stat === "share" && part ? ofPeriod(p, part) : ofPeriod(p));
  const nowBase = base(last);

  const cards: AnswerCard[] = a.list
    ? []
    : a.metrics.map((m) => {
        const stat = a.stat === "share" && !part ? "total" : a.stat;
        const v = figure(now, m, stat, days, nowBase);
        const old = was && before ? figure(was, m, stat, daysIn(before), base(before)) : null;
        const f = fmtOf(m, stat);
        return {
          label: nameOf(m, stat),
          value: v,
          fmt: f,
          how: howOf(now, m, stat, days, nowBase) + (was ? ` · ช่วงก่อน ${old === null ? "–" : `${n0(Math.round(old * 100) / 100)}${f === "pct" ? "%" : ""}`}` : ""),
          change: was ? pctChange(v, old) : undefined,
        };
      });

  // Clips: the answer for a list, otherwise the ones that were counted.
  const key: AskMetric = main === "posts" ? "views" : main;
  const dir = a.sort === "worst" ? 1 : -1;
  let pool = now;
  if (a.list && key === "er" && a.sort !== "latest") {
    pool = now.filter((r) => r.views >= MIN_VIEWS_FOR_ER);
    notes.push(`จัดอันดับ engagement rate เฉพาะคลิปที่มีวิวตั้งแต่ ${n0(MIN_VIEWS_FOR_ER)} ขึ้นไป (ไม่นับ ${n0(now.length - pool.length)} คลิป)`);
  }
  const sorted = [...pool].sort((x, y) =>
    a.sort === "latest" ? y.date.localeCompare(x.date) || y.publishTime.localeCompare(x.publishTime) : (valueOf(x, key) - valueOf(y, key)) * dir || y.date.localeCompare(x.date),
  );
  let clips = sorted.slice(0, a.list ? (a.limit ?? 10) : MAX_CLIPS);
  if (a.list && a.groups.length) {
    const each = Math.min(a.limit ?? 3, 20);
    clips = [...grouped(sorted, a.groups).values()].flatMap((g) => g.rows.slice(0, each)).slice(0, 200);
    notes.push(`${each} คลิปต่อ 1 ${a.groups.map((g) => GROUP_LABEL[g]).join(" + ")}`);
  }

  const tables: AnswerTable[] = [];
  let line: string | undefined;
  if (!a.list) {
    const groups: AskGroup[] = a.groups.length ? a.groups : a.platforms.length === 1 ? [] : ["platform"];
    if (groups.length && now.length + (was?.length || 0)) {
      const time = groups.some((g) => TIME.includes(g));
      const cur = grouped(now, groups);
      const old = was ? grouped(was, groups) : null;
      const names = new Map([...(old || []), ...cur].map(([k, e]) => [k, e.names]));
      const lines = [...names].map(([k, nm]) => {
        const rows = cur.get(k)?.rows || [];
        const prev = old?.get(k)?.rows || [];
        return { k, nm, rows, prev, v: figure(rows, main, a.stat, days, nowBase) ?? -1 };
      });
      lines.sort((x, y) => (time && a.groups.length && !(a.limit || (a.stat === "perPost" && !was)) ? x.k.localeCompare(y.k) : (y.v - x.v) * (a.sort === "worst" ? -1 : 1)) || x.k.localeCompare(y.k));
      const max = a.limit && a.groups.length ? a.limit : MAX_ROWS;
      const kept = lines.slice(0, max);
      const head = groups.map((g) => ({ label: GROUP_LABEL[g], fmt: "text" as Fmt }));
      const label = (nm: string[]) => nm.map((v, i) => showGroup(groups[i], v));
      if (was && before) {
        const f = fmtOf(main, a.stat);
        const b0 = base(before);
        const cells = (nm: string[], r: RecordRow[], p: RecordRow[]) => {
          const x = figure(p, main, a.stat, daysIn(before), b0);
          const y = figure(r, main, a.stat, days, nowBase);
          return [...nm, x, y, pctChange(y, x)];
        };
        tables.push({
          title: `${nameOf(main, a.stat)} แยก${groups.map((g) => GROUP_LABEL[g]).join(" + ")}`,
          columns: [...head, { label: periodLabel(before), fmt: f }, { label: periodLabel(last), fmt: f }, { label: "เปลี่ยน", fmt: "change" }],
          rows: [...kept.map((l) => cells(label(l.nm), l.rows, l.prev)), cells(["รวม", ...groups.slice(1).map(() => "")], now, was)],
          total: true,
        });
      } else {
        const shown = a.metrics.filter((m) => m !== "posts" && m !== "er");
        const withStat = a.stat !== "total" && main !== "er";
        const withEr = a.metrics.includes("er") || a.metrics.includes("engagement");
        const cells = (nm: string[], r: RecordRow[]) => {
          const t = totals(r);
          return [...nm, t.posts, ...shown.map((m) => total(t, m)), ...(withStat ? [figure(r, main, a.stat, days, nowBase)] : []), ...(withEr ? [t.engagementRatePct] : [])];
        };
        tables.push({
          title: `แยก${groups.map((g) => GROUP_LABEL[g]).join(" + ")}`,
          columns: [
            ...head,
            { label: "โพสต์", fmt: "int" },
            ...shown.map((m) => ({ label: METRIC_LABEL[m], fmt: "int" as Fmt })),
            ...(withStat ? [{ label: STAT_LABEL[a.stat], fmt: fmtOf(main, a.stat) }] : []),
            ...(withEr ? [{ label: "ER", fmt: "pct" as Fmt }] : []),
          ],
          rows: [...kept.map((l) => cells(label(l.nm), l.rows)), ...(kept.length === lines.length && lines.length > 1 ? [cells(["รวม", ...groups.slice(1).map(() => "")], now)] : [])],
          total: kept.length === lines.length && lines.length > 1,
          note: kept.length < lines.length ? `แสดง ${n0(kept.length)} จาก ${n0(lines.length)} กลุ่ม` : undefined,
        });
        // Exactly two named things: say which is ahead.
        const asked = groups[0] === "program" ? a.programs : groups[0] === "platform" ? a.platforms : [];
        if (groups.length === 1 && asked.length === 2 && lines.length === 2 && lines[1].v > 0) {
          const [x, y] = [...lines].sort((p, q) => q.v - p.v);
          line = x.v === y.v ? `${x.nm[0]} กับ ${y.nm[0]} เท่ากัน` : `${x.nm[0]} มากกว่า ${y.nm[0]} ${n0(x.v / y.v)} เท่า (${nameOf(main, a.stat)})`;
        }
      }
    }
  }
  if (was && before && daysIn(before) !== days && a.stat !== "perDay" && main !== "er") {
    const per = (r: RecordRow[], d: number) => n0((total(totals(r), main) || 0) / d);
    notes.push(`สองช่วงยาวไม่เท่ากัน (${n0(daysIn(before))} กับ ${n0(days)} วัน) เฉลี่ยต่อวัน ${per(was, daysIn(before))} กับ ${per(now, days)}`);
  }
  notes.push("ตัวเลขเป็นยอดสะสมถึงวันนี้ของคลิปที่ลงในช่วงที่เลือก คลิปที่ลงใหม่จึงยังเพิ่มได้อีก · นับ 1 โพสต์ต่อ 1 แพลตฟอร์ม");
  if (a.metrics.some((m) => m === "engagement" || m === "er")) notes.push("Engagement = ไลก์ + คอมเมนต์ + แชร์");
  if (a.metrics.some((m) => ["engagement", "er", "shares"].includes(m)) && now.some((r) => r.platform === "Facebook")) notes.push("Facebook Reels ไม่มียอดแชร์ในระบบ จึงอาจต่ำกว่าจริง");
  return { cards, line, tables, clips, clipsFirst: a.list, matched: now.length, notes };
}

/** The TV shows asked about; none of them on TV = null. */
export function askTvPrograms(a: Ask): string[] | null {
  if (!a.programs.length) return [...TV_PROGRAMS];
  const list = TV_PROGRAMS.filter((p) => a.programs.includes(p));
  if (list.length) return list;
  return a.fromFilter.program ? [...TV_PROGRAMS] : null;
}

function tvAnswer(all: RecordRow[], a: Ask): Answer {
  const programs = askTvPrograms(a) || [];
  const last = a.periods[a.periods.length - 1];
  const before = a.periods.length > 1 ? a.periods[0] : null;
  const rowsOf = (p: AskPeriod) => tvReportRows(all, programs, p.start, p.end).filter((r) => matchesTerms(r, a.terms));
  const now = rowsOf(last);
  const lines = tvLines(now, programs);
  const old = before ? tvLines(rowsOf(before), programs) : null;
  const notes = ["เรตติ้งเฉลี่ยจากไฟล์ TV (คนดูอายุ 15 ปีขึ้นไป) ไม่นับเทปที่ยังไม่มีเรตติ้ง"];
  const cards: AnswerCard[] = lines.map((l, i) => ({
    label: `${l.program} · ${l.channel}`,
    value: l.areas.total,
    fmt: "rating",
    how: `เฉลี่ยทั่วประเทศ ${n0(l.episodes)} เทป${old ? ` · ช่วงก่อน ${old[i].areas.total?.toFixed(3) ?? "–"}` : ""}`,
    change: old ? pctChange(l.areas.total, old[i].areas.total) : undefined,
  }));
  const tables: AnswerTable[] = [];
  const g = a.groups.find((x) => x === "month" || x === "day" || x === "week" || x === "weekday");
  if (a.list) {
    const best = (r: RecordRow) => Math.max(tvRating(r, "One31", "total") || 0, tvRating(r, "GMM25", "total") || 0);
    const list = [...now].sort((x, y) => (a.sort === "latest" ? y.date.localeCompare(x.date) : (best(y) - best(x)) * (a.sort === "worst" ? -1 : 1)));
    tables.push({
      title: a.sort === "latest" ? "เทปล่าสุด" : a.sort === "worst" ? "เทปที่เรตติ้งต่ำสุด" : "เทปที่เรตติ้งสูงสุด",
      columns: [{ label: "วันที่", fmt: "date" }, { label: "ประเด็น", fmt: "text" }, { label: "รายการ", fmt: "text" }, { label: "One31", fmt: "rating" }, { label: "GMM25", fmt: "rating" }, { label: "ผู้ชม One31", fmt: "int" }, { label: "ผู้ชม GMM25", fmt: "int" }],
      rows: list.slice(0, a.limit ?? 10).map((r) => [r.date, r.topic, r.program, tvRating(r, "One31", "total"), tvRating(r, "GMM25", "total"), tvAudienceOf(r, "One31") || null, tvAudienceOf(r, "GMM25") || null]),
      note: "เรียงตามเรตติ้งทั่วประเทศของช่องที่สูงกว่า",
    });
  } else {
    if (g) {
      const map = grouped(now, [g]);
      const cols = programs.flatMap((p) => TV_CHANNELS.map((c) => [p, c] as [string, TvChannel]));
      tables.push({
        title: `เรตติ้งเฉลี่ยทั่วประเทศ แยก${GROUP_LABEL[g]}`,
        columns: [{ label: GROUP_LABEL[g], fmt: "text" }, ...cols.map(([p, c]) => ({ label: programs.length > 1 ? `${p} · ${c}` : c, fmt: "rating" as Fmt }))],
        rows: [...map].sort((x, y) => x[0].localeCompare(y[0])).map(([, e]) => {
          const t = tvLines(e.rows, programs);
          return [showGroup(g, e.names[0]), ...t.map((l) => l.areas.total)];
        }),
      });
    }
    tables.push({
      title: "แยกพื้นที่คนดู",
      columns: [{ label: "รายการ · ช่อง", fmt: "text" }, { label: "เทป", fmt: "int" }, ...TV_AREAS.map((x) => ({ label: x.label, fmt: "rating" as Fmt })), { label: "ผู้ชมเฉลี่ย/เทป", fmt: "int" }],
      rows: lines.map((l) => [`${l.program} · ${l.channel}`, l.episodes, ...TV_AREAS.map((x) => l.areas[x.id]), l.audience === null ? null : Math.round(l.audience)]),
    });
  }
  return { cards: a.list ? [] : cards, tables, clips: [], clipsFirst: false, matched: now.length, notes };
}

export interface CompetitorInput {
  program: string;
  channel: string;
  rows: CompetitorRow[];
}

function competitorAnswer(all: RecordRow[], a: Ask, sources: CompetitorInput[]): Answer {
  const p = a.periods[a.periods.length - 1];
  const programs = askTvPrograms(a) || [];
  const tables: AnswerTable[] = [];
  let matched = 0;
  for (const src of sources.filter((s) => s.rows.length && programs.includes(s.program))) {
    const channel: TvChannel = /gmm/i.test(src.channel) ? "GMM25" : "One31";
    const own = new Map<string, number>();
    for (const r of all) if (r.platform === "TV" && r.program === src.program) {
      const v = tvRating(r, channel, "total");
      if (v !== null) own.set(r.date, v);
    }
    for (const mode of ["channel", "slot"] as const) {
      const list = competitorRanking(src.rows, own, mode, p.start, p.end);
      if (!list.some((x) => !x.own)) continue;
      matched += list.length;
      tables.push({
        title: `${src.program} (${channel}) เทียบ${mode === "channel" ? "ช่องอื่นเวลาเดียวกัน" : "รายการข่าว/ทอล์กคู่แข่ง"}`,
        columns: [{ label: mode === "channel" ? "ช่อง" : "รายการ", fmt: "text" }, { label: "เรตติ้งเฉลี่ย", fmt: "rating" }, { label: "วันที่มีข้อมูล", fmt: "int" }, { label: `${src.program}ชนะ (% ของวัน)`, fmt: "pct" }],
        rows: list.map((x) => [x.own ? src.program : x.key, x.avg, x.days, x.winShare === null ? null : x.winShare * 100]),
      });
    }
  }
  return { cards: [], tables, clips: [], clipsFirst: false, matched, notes: ["เรตติ้งเฉลี่ยทั่วประเทศจากไฟล์ TV · ไฟล์กำหนดคู่แข่งไว้เฉพาะรายการถกไม่เถียง"] };
}

export function answerAsk(all: RecordRow[], a: Ask, sources: CompetitorInput[] = []): Answer {
  if (a.kind === "tv") return tvAnswer(all, a);
  if (a.kind === "competitor") return competitorAnswer(all, a, sources);
  return onlineAnswer(all, a);
}
