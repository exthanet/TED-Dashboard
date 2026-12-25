// ค้นหา page: reads a typed Thai question into filters, a number to work out and a grouping.
// Rules only (no AI): what isn't understood is reported, never guessed. The numbers are
// worked out in askAnswer.ts.
//
// How it reads: each part found (show, dates, metric, …) is taken out of the text and
// replaced by TAKEN, so no word counts twice; what is left at the end is `unused`.
//
// Relative imports only: tests run this file directly with Node.

export type AskMetric = "views" | "engagement" | "er" | "likes" | "comments" | "shares" | "posts";
export type AskStat = "total" | "perPost" | "perDay" | "median" | "share";
export type AskGroup = "program" | "platform" | "channel" | "topicType" | "vdoType" | "month" | "week" | "day" | "weekday" | "hour";
export interface AskPeriod {
  start: string;
  end: string;
}

export interface Ask {
  kind: "online" | "tv" | "competitor";
  /** Empty = every show. */
  programs: string[];
  platforms: string[];
  vdoTypes: string[];
  topicTypes: string[];
  /** Any of these must be in the title, show, channel or hashtags (every word of it). */
  terms: string[];
  /** One period, or the earlier and the later one to compare. */
  periods: AskPeriod[];
  metrics: AskMetric[];
  stat: AskStat;
  groups: AskGroup[];
  /** Clips (or TV episodes) instead of totals. */
  list: boolean;
  sort: "best" | "worst" | "latest";
  /** How many clips or groups; null = the usual. */
  limit: number | null;
  /** Only clips above / below a number. */
  bound: { metric: AskMetric; min?: number; max?: number } | null;
  /** Not in the question: the page's defaults (every show, the last 28 days). */
  fromFilter: { program: boolean; period: boolean };
  /** Words that weren't understood and changed nothing. */
  unused: string[];
}

export type AskResult = { ask: Ask } | { refuse: "why" | "revenue" | "followers" | "website" | "impression" | "watch" | "empty" | "date"; text: string };

export interface AskContext {
  /** Today in Thailand, YYYY-MM-DD. */
  today: string;
  /** Names in the data. */
  programs: string[];
  topicTypes: string[];
  /** Defaults for what the question doesn't say; no shows = every show. */
  filterPrograms: string[];
  filterStart: string;
  filterEnd: string;
}

const TAKEN = "\u0001";
const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => iso(ms(d) + n * DAY);
export const daysIn = (p: AskPeriod) => Math.round((ms(p.end) - ms(p.start)) / DAY) + 1;
const monthEnd = (y: number, m: number) => iso(Date.UTC(y, m, 0));
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Other spellings of the shows; the names in the data are always known. */
const PROGRAM_WORDS: Record<string, string[]> = {
  "Off Script Off Record": ["off script off record", "off script", "offscript", "ออฟสคริปต์", "ออฟสคริป"],
  Kidsfun: ["kids fun", "คิดส์ฟัน", "คิดฟัน"],
  Hitzradio: ["hitz radio", "hitz thailand", "hitz", "ฮิตซ์"],
  EazyFM: ["eazy fm", "eazy"],
  เงินทองของจริง: ["เงินทอง"],
  "BetterTrade 2026": ["bettertrade", "better trade"],
  ถกใจคนค้นหมาป่า: ["คนค้นหมาป่า"],
  ถกซิ่งดิวะ: ["ถกซิ่ง"],
};
const PLATFORM_WORDS: [string, RegExp][] = [
  ["YouTube", /youtube|\byt\b|ยูทูป|ยูทูบ|ยูทูป/],
  ["TikTok", /tik ?tok|\btt\b|ติ๊?กต็?[อ๊]*[กอ]ก?/],
  ["Facebook", /facebook|\bfb\b|เฟซบุ๊?[กค]|เฟสบุ๊?[กค]|เฟซ|เฟส/],
  ["Instagram", /instagram|\big\b|อินสตาแกรม|อินสตา|ไอจี/],
];
const VDO_WORDS: [string, RegExp][] = [
  ["YouTube Shorts", /(?:youtube )?shorts?\b|ชอร์ต/],
  ["Facebook/IG Reels", /reels?\b|รีลส์|รีล/],
  ["YouTube Full Episode", /full ?episodes?|full ?ep\b|เต็มเทป|เทปเต็ม|เต็มรายการ/],
  ["YouTube Live", /\blive\b|ไลฟ์สด|ไลฟ์/],
  ["YouTube Highlight", /highlights?|ไฮไลท์|ไฮไลต์/],
];
const TOPIC_WORDS: [string, RegExp][] = [
  ["ข่าวการเมือง", /ข่าวการเมือง|การเมือง/],
  ["ข่าวไทย–กัมพูชา", /ข่าวไทย ?[-–]? ?กัมพูชา|ไทย ?[-–]? ?กัมพูชา/],
  ["การเงิน / ธุรกิจ", /การเงิน ?\/? ?ธุรกิจ|ข่าวการเงิน|การเงิน|ข่าวธุรกิจ/],
  ["ข่าวตำรวจ / อาชญากรรม / สแกมเมอร์", /ข่าวตำรวจ|ข่าวอาชญากรรม|อาชญากรรม/],
  ["งานลูกค้า / Branded Content", /งานลูกค้า|branded(?: content)?/],
  ["ข่าวกระแส / Viral", /ข่าวกระแส|viral|ไวรัล/],
  ["ข่าวต่างประเทศ / อิหร่าน–สหรัฐ", /ข่าวต่างประเทศ/],
  ["ข่าวชาวบ้าน", /ข่าวชาวบ้าน/],
];
const ER = /engagement ?rate|\ber\b|อัตรา(?:การมีส่วนร่วม| ?engagement)|เอนเกจเมนต์เรต/;
const METRIC_WORDS: [AskMetric, RegExp][] = [
  ["er", ER],
  ["engagement", /(?:ยอด ?)?(?:engagements?|engage|\beng\b|เอ็?นเกจเม้?น[ทต]์?|เอ็?นเกจ|การมีส่วนร่วม)/],
  ["posts", /(?:มี|ลง|โพสต์)?(?:ทั้งหมด)?กี่(?:คลิป|โพสต์|โพส|ตอน|คอนเทนต์|ชิ้น)|จำนวน ?(?:คลิป|โพสต์|โพส|ตอน|คอนเทนต์)/],
  ["comments", /(?:ยอด ?)?(?:comments?|คอม[เม]*้?[นม]*[ทต]์|ความคิดเห็น)/],
  ["likes", /(?:ยอด ?|กด)?(?:likes?|ไล[คก]์|ถูกใจ)/],
  ["shares", /(?:ยอด ?)?(?:shares?\b|แชร์)/],
  ["views", /ยอด ?(?:วิว|ดู|ชม|views?)|วิว|views?|คนดู|ผู้ชม/],
];
/** A keyword typed without spaces ends where one of these starts. */
const AFTER_KEYWORD = /(?:ได้|มี)?(?:ยอด|วิว|views?|engagement|กี่|เท่าไ|แยก|แบ่ง|เฉลี่ย|รวม|สูง(?:ที่)?สุด|มากที่สุด|ต่ำ(?:ที่)?สุด|เรียง|ของ|ใน|ที่ลง|ที่วิว|แต่ละ|ทั้งหมด|เทียบ|บน|จาก|หน่อย|ล่าสุด|ช่วง)/;
/** Words with no effect of their own. */
const FILLER = /ใคร|เยอะ|กี่|เรื่อง|ว่า|กรุณา|รบกวน|ช่วย|แสดงผล|แสดง|คำนวณ|คำนวน|สรุป|รายงาน|ตาราง|ตัวเลข|ข้อมูล|เปรียบเทียบ|เทียบ|เรียงตาม|เรียงจาก|เรียง|ลำดับ|ยอดรวม|ทั้งหมด|รวมกัน|ทั้งสอง|รวม|อยากรู้|อยากได้|อยากดู|เท่าไหร่|เท่าไร|เท่าใด|เท่ากับ|หน่อย|แล้วก็|ด้วย|ระหว่าง|ในช่วง|ช่วง|ที่ลง|ที่ได้|ที่มี|ที่|ของ|และ|กับ|หรือ|ต่างกัน|แตกต่าง|มากกว่า|น้อยกว่า|กว่ากัน|กว่า|เพิ่มขึ้น|ลดลง|เปลี่ยนแปลง|เป็น|คือ|อะไร|ยังไง|อย่างไร|บ้าง|ไหน|ใด|ไหม|มั้ย|หรือเปล่า|จำนวน|รายการ|แพลตฟอร์ม|คลิป|โพสต์|โพส|วิดีโอ|วีดีโอ|คอนเทนต์|ตอน|เทป|อันดับ|ประเภท|ช่อง|ยอด|ครับ|ค่ะ|คะ|นะ|ขอดู|ขอ|ดู|หา|ให้|ได้|มี|ใน|บน|จาก|ถึง|ต่อ|แยก|แบ่ง|ตาม|ราย|ทุก|แต่ละ|เฉพาะ|แค่|มาก|น้อย|สูง|ต่ำ|ค่า|ผล|งาน|คิด|วัน|เดือน|ปี|ลง|vs\.?|\b(?:and|of|the|in|by|per|for|clips?|posts?|videos?|total|all|show|me|average|avg)\b/g;

const MONTHS = [
  ["มกราคม", "มกรา", "ม\\.? ?ค\\.", "january", "jan"],
  ["กุมภาพันธ์", "กุมภา", "ก\\.? ?พ\\.", "february", "feb"],
  ["มีนาคม", "มีนา", "มี\\.? ?ค\\.", "march", "mar"],
  ["เมษายน", "เมษา", "เม\\.? ?ย\\.", "april", "apr"],
  ["พฤษภาคม", "พฤษภา", "พ\\.? ?ค\\.", "may"],
  ["มิถุนายน", "มิถุนา", "มิ\\.? ?ย\\.", "june", "jun"],
  ["กรกฎาคม", "กรกฎา", "ก\\.? ?ค\\.", "july", "jul"],
  ["สิงหาคม", "สิงหา", "ส\\.? ?ค\\.", "august", "aug"],
  ["กันยายน", "กันยา", "ก\\.? ?ย\\.", "september", "sep"],
  ["ตุลาคม", "ตุลา", "ต\\.? ?ค\\.", "october", "oct"],
  ["พฤศจิกายน", "พฤศจิกา", "พ\\.? ?ย\\.", "november", "nov"],
  ["ธันวาคม", "ธันวา", "ธ\\.? ?ค\\.", "december", "dec"],
];
const MONTH_RES = MONTHS.map((list) => new RegExp(`^(?:${list.map((w) => (/^[a-z]+$/.test(w) ? `${w}\\b` : w)).join("|")})`));
const MON = `(?:เดือน ?)?(${MONTHS.flat().map((w) => (/^[a-z]+$/.test(w) ? `\\b${w}\\b` : w)).join("|")})`;
const YEAR = `(?: ?(?:พ\\.?ศ\\.?|ค\\.?ศ\\.?|ปี|/)? ?(\\d{4}|\\d{2})(?!\\d|[.,]\\d| ?(?:คลิป|โพสต์|อันดับ|วัน|เทป|ตอน|รายการ|ประเด็น|เรื่อง|[-–]|ถึง|ม\\.|มี\\.|ก\\.|เม|พ\\.|พฤ|มิ|ส\\.|ต\\.|ธ)))?`;
const D = "(?:วันที่ ?)?(\\d{1,2})";
const TO = " ?(?:-|–|จนถึง|ถึง|\\bto\\b) ?";
const monthNo = (w: string) => MONTH_RES.findIndex((r) => r.test(w)) + 1;
/** 2569 / 69 / 2026 / 26 → 2026. */
const yearNo = (y: string) => {
  const n = Number(y);
  if (y.length === 2) return n >= 50 ? 1957 + n : 2000 + n;
  return n > 2400 ? n - 543 : n;
};

class BadDate extends Error {}

type Found = AskPeriod & { at: number; rel?: "week" | "month" | "year" };

/** Every period in the text, in the order written. */
function readPeriods(take: (re: RegExp, fn: (m: RegExpExecArray) => void) => void, today: string): Found[] {
  const [ty, tm] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const yesterday = addDays(today, -1);
  const out: Found[] = [];
  const add = (at: number, start: string, end: string, rel?: Found["rel"]) => {
    if (start > end) throw new BadDate(`วันเริ่มอยู่หลังวันสิ้นสุด (${start} ถึง ${end})`);
    out.push({ at, start, end, rel });
  };
  /** A period still running ends yesterday, like the dashboard's own presets. */
  const upTo = (start: string, end: string) => (end < today ? end : start > yesterday ? (start > today ? end : today) : yesterday);
  const day = (y: number, m: number, d: string) => {
    const s = ymd(y, m, Number(d));
    if (Number(d) < 1 || s > monthEnd(y, m)) throw new BadDate(`ไม่มีวันที่ ${d} ในเดือนนั้น`);
    return s;
  };
  /** Without a year: the latest one that has begun. */
  const guess = (m: number) => (m <= tm ? ty : ty - 1);
  const pair = (m1: number, y1: string | undefined, m2: number, y2: string | undefined): [number, number] => {
    const b = y2 ? yearNo(y2) : y1 ? yearNo(y1) + (m1 > m2 ? 1 : 0) : guess(m2);
    return [y1 ? yearNo(y1) : m1 > m2 ? b - 1 : b, b];
  };
  const quarter = (y: number, q: number) => [ymd(y, q * 3 - 2, 1), monthEnd(y, q * 3)] as const;
  const re = (s: string) => new RegExp(s);

  take(/(\d{4}-\d{2}-\d{2})(?: ?(?:-|–|ถึง|to) ?(\d{4}-\d{2}-\d{2}))?/, (m) => {
    for (const d of [m[1], m[2]]) if (d && (Number.isNaN(ms(d)) || iso(ms(d)) !== d)) throw new BadDate(`ไม่มีวันที่ ${d}`);
    add(m.index, m[1], m[2] || m[1]);
  });
  take(re(`${D} ?${MON}${YEAR}${TO}${D} ?${MON}${YEAR}`), (m) => {
    const [m1, m2] = [monthNo(m[2].replace(/^เดือน ?/, "")), monthNo(m[5])];
    const [y1, y2] = pair(m1, m[3], m2, m[6]);
    add(m.index, day(y1, m1, m[1]), day(y2, m2, m[4]));
  });
  take(re(`${D}${TO}${D} ?${MON}${YEAR}`), (m) => {
    const mo = monthNo(m[3]);
    const y = m[4] ? yearNo(m[4]) : guess(mo);
    add(m.index, day(y, mo, m[1]), day(y, mo, m[2]));
  });
  take(re(`${MON}${YEAR}${TO}${MON}${YEAR}`), (m) => {
    const [m1, m2] = [monthNo(m[1]), monthNo(m[3])];
    const [y1, y2] = pair(m1, m[2], m2, m[4]);
    const start = ymd(y1, m1, 1);
    add(m.index, start, upTo(start, monthEnd(y2, m2)));
  });
  take(re(`ตั้งแต่ ?${D} ?${MON}${YEAR}(?: ?(?:จนถึง|ถึง) ?(?:วันนี้|ปัจจุบัน|เมื่อวาน))?`), (m) => {
    const mo = monthNo(m[2]);
    const s = day(m[3] ? yearNo(m[3]) : guess(mo), mo, m[1]);
    add(m.index, s, s > yesterday ? today : yesterday);
  });
  take(re(`ตั้งแต่ ?${MON}${YEAR}(?: ?(?:จนถึง|ถึง) ?(?:วันนี้|ปัจจุบัน|เมื่อวาน))?`), (m) => {
    const mo = monthNo(m[1]);
    const s = ymd(m[2] ? yearNo(m[2]) : guess(mo), mo, 1);
    add(m.index, s, s > yesterday ? today : yesterday);
  });
  take(re(`${D} ?${MON}${YEAR}`), (m) => {
    const mo = monthNo(m[2]);
    const s = day(m[3] ? yearNo(m[3]) : guess(mo), mo, m[1]);
    add(m.index, s, s);
  });
  // Months alone: "พ.ย. กับ ธ.ค. 2568" gives the year to both.
  const months: { at: number; m: number; y?: number }[] = [];
  take(re(`${MON}${YEAR}`), (m) => months.push({ at: m.index, m: monthNo(m[1]), y: m[2] ? yearNo(m[2]) : undefined }));
  months.sort((a, b) => a.at - b.at);
  months.forEach((x, i) => {
    const next = months.slice(i + 1).find((n) => n.y);
    const y = x.y ?? (next ? next.y! - (x.m > next.m ? 1 : 0) : guess(x.m));
    const start = ymd(y, x.m, 1);
    add(x.at, start, upTo(start, monthEnd(y, x.m)));
  });
  take(/(?:ไตรมาส(?:ที่)? ?|\bq)([1-4])(?: ?(?:\/|ปี)? ?(\d{4}|\d{2})(?!\d))?/, (m) => {
    const q = Number(m[1]);
    const [s, e] = quarter(m[2] ? yearNo(m[2]) : guess(q * 3 - 2), q);
    add(m.index, s, upTo(s, e));
  });
  take(/ไตรมาส(นี้|ก่อน|ที่แล้ว)/, (m) => {
    const now = Math.ceil(tm / 3);
    const back = m[1] !== "นี้";
    const [s, e] = quarter(back && now === 1 ? ty - 1 : ty, back ? (now === 1 ? 4 : now - 1) : now);
    add(m.index, s, upTo(s, e));
  });
  take(/ปี ?(?:พ\.?ศ\.? ?|ค\.?ศ\.? ?)?(\d{4}|\d{2})(?!\d)|\b(25[5-9]\d|20[2-9]\d)\b/, (m) => {
    const y = yearNo(m[1] || m[2]);
    add(m.index, `${y}-01-01`, upTo(`${y}-01-01`, `${y}-12-31`));
  });

  take(/(?:ย้อนหลัง|ใน|ช่วง)? ?(\d{1,3}) ?(วัน|สัปดาห์|อาทิตย์|เดือน) ?(?:ล่าสุด|ที่ผ่านมา|ย้อนหลัง|ที่แล้ว|หลังสุด)|ย้อนหลัง ?(\d{1,3}) ?(วัน|สัปดาห์|อาทิตย์|เดือน)/, (m) => {
    const n = Math.max(1, Number(m[1] || m[3]));
    const unit = m[2] || m[4];
    if (unit === "เดือน") {
      const d = new Date(ms(yesterday));
      const first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1);
      const last = Number(iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n + 1, 0)).slice(8));
      add(m.index, addDays(iso(first + (Math.min(d.getUTCDate(), last) - 1) * DAY), 1), yesterday);
    } else add(m.index, addDays(yesterday, 1 - n * (unit === "วัน" ? 1 : 7)), yesterday);
  });
  const monday = addDays(today, -((new Date(ms(today)).getUTCDay() + 6) % 7));
  take(/(?:สัปดาห์|อาทิตย์)(นี้|ก่อนหน้า|ก่อน|ที่แล้ว|ที่ผ่านมา)/, (m) =>
    m[1] === "นี้" ? add(m.index, monday, upTo(monday, today)) : add(m.index, addDays(monday, -7), addDays(monday, -1), "week"),
  );
  take(/เดือน(นี้|ก่อนหน้า|ก่อน|ที่แล้ว|ที่ผ่านมา)|this month|last month/, (m) => {
    const start = `${today.slice(0, 7)}-01`;
    if (m[1] === "นี้" || m[0] === "this month") return add(m.index, start, upTo(start, today));
    const end = addDays(start, -1);
    add(m.index, `${end.slice(0, 7)}-01`, end, "month");
  });
  take(/(?:ตั้งแต่)?ต้นปี(?:นี้)?|ปี(นี้|ก่อนหน้า|ก่อน|ที่แล้ว|ที่ผ่านมา)/, (m) => {
    if (!m[1] || m[1] === "นี้") return add(m.index, `${ty}-01-01`, upTo(`${ty}-01-01`, today));
    add(m.index, `${ty - 1}-01-01`, `${ty - 1}-12-31`, "year");
  });
  take(/เมื่อวาน(?:นี้)?|yesterday/, (m) => add(m.index, yesterday, yesterday));
  take(/วันนี้|today/, (m) => add(m.index, today, today));
  take(/ตั้งแต่(?:เริ่มต้น|เริ่ม|แรก|ต้น)|ตลอดเวลา|ทุกช่วงเวลา/, (m) => add(m.index, "2000-01-01", yesterday));
  return out.sort((a, b) => a.at - b.at);
}

const shiftYear = (d: string, by: number) => {
  const y = Number(d.slice(0, 4)) + by;
  const end = monthEnd(y, Number(d.slice(5, 7)));
  const s = `${y}${d.slice(4)}`;
  return s > end ? end : s;
};

const GROUP_WORDS: [AskGroup, string][] = [
  ["weekday", "วันในสัปดาห์|วันของสัปดาห์|วันจันทร์ถึงอาทิตย์"],
  ["topicType", "ประเภทเนื้อหา|ประเภทข่าว|หมวดเนื้อหา|หมวดข่าว|หมวด"],
  ["vdoType", "ประเภทวิดีโอ|ประเภทวีดีโอ|ประเภทคลิป|รูปแบบคลิป|รูปแบบ"],
  ["platform", "แพลตฟอร์ม|แพลทฟอร์ม|platforms?|ช่องทาง"],
  ["program", "รายการ|programs?"],
  ["channel", "บัญชี|เพจ|ช่อง|channels?"],
  ["month", "เดือน|months?"],
  ["week", "สัปดาห์|อาทิตย์|weeks?"],
  ["hour", "ชั่วโมง|ช่วงเวลา|เวลา|hours?"],
  ["day", "วัน|days?"],
];

export function parseAsk(question: string, ctx: AskContext): AskResult {
  let s = question
    .normalize("NFC")
    .replace(/ํา/g, "ำ")
    .replace(/[๐-๙]/g, (d) => String("๐๑๒๓๔๕๖๗๘๙".indexOf(d)))
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return { refuse: "empty", text: "" };
  const has = (re: RegExp) => re.test(s);
  /** Take out every match; the length stays, so positions stay true. */
  const take = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    for (let i = 0; i < 50; i++) {
      const m = re.exec(s);
      if (!m || !m[0]) return;
      s = s.slice(0, m.index) + TAKEN.repeat(m[0].length) + s.slice(m.index + m[0].length);
      fn(m);
    }
  };

  const terms: string[] = [];
  take(/["“”]([^"“”]+)["“”]/, (m) => terms.push(m[1].trim()));
  take(/#([^\s#,\u0001]+)/, (m) => terms.push(m[1]));

  // Shows first ("BetterTrade 2026" has a year in it); one named right after "พูดถึง" is a keyword.
  const programs: { at: number; name: string }[] = [];
  const names = ctx.programs
    .filter((p) => p && p !== "ไม่ระบุ")
    .flatMap((p) => [p.toLowerCase(), ...(PROGRAM_WORDS[p] || [])].map((w) => ({ p, w })))
    .sort((a, b) => b.w.length - a.w.length);
  for (const { p, w } of names) {
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    take(new RegExp(`(?<!พูดถึง ?|เกี่ยวกับ ?|คำว่า ?)${/^[a-z]/.test(w) ? "(?<![a-z])" : ""}${esc}${/[a-z0-9]$/.test(w) ? "(?![a-z0-9])" : ""}`), (m) => programs.push({ at: m.index, name: p }));
  }
  programs.sort((a, b) => a.at - b.at);
  let picked = [...new Set(programs.map((p) => p.name))];

  let found: Found[];
  try {
    found = readPeriods(take, ctx.today);
  } catch (e) {
    if (e instanceof BadDate) return { refuse: "date", text: e.message };
    throw e;
  }

  // A keyword: what follows "พูดถึง", "เรื่อง", … up to a space or a word that starts the next part.
  take(/(?:ที่)?(?:พูดถึง|เกี่ยวกับ|มีคำว่า|คำว่า|มีคำ|ค้นหาคำ|ค้นหา|ค้นคำ|ค้น|(?<![\d] ?)เรื่อง|about) ?(?!ไหน|อะไร|ใด|ที่|ละ)([^\s\u0001]+(?:, ?[^\s\u0001]+)*)/, (m) => {
    let word = m[1];
    const cut = AFTER_KEYWORD.exec(word.slice(1));
    if (cut) {
      const rest = word.slice(cut.index + 1);
      word = word.slice(0, cut.index + 1);
      const at = m.index + m[0].length - rest.length;
      s = s.slice(0, at) + rest + s.slice(at + rest.length);
    }
    word.split(",").map((w) => w.trim()).filter(Boolean).forEach((w) => terms.push(w));
  });

  if (has(/ทำไม|เพราะอะไร|เพราะเหตุใด|สาเหตุ|ควรจะ|ควร|แนะนำ|คาดการณ์|พยากรณ์|วิเคราะห์|\bwhy\b/)) return { refuse: "why", text: question };
  if (has(/รายได้|revenue|\brpm\b|\bcpm\b|earning|affiliate|กำไร|ค่าโฆษณา/)) return { refuse: "revenue", text: question };
  if (has(/ผู้ติดตาม|followers?|subscribers?|ซับสไคร|คนติดตาม/)) return { refuse: "followers", text: question };
  if (has(/เว็บไซต์|เว็บ|traffic|ทราฟฟิก|google|sessions?\b/)) return { refuse: "website", text: question };
  if (has(/impressions?|อิมเพรส|\breach\b|การเข้าถึง|ยอดเข้าถึง/)) return { refuse: "impression", text: question };
  if (has(/watch ?time|retention|เวลาดู|เวลาในการรับชม/)) return { refuse: "watch", text: question };

  let signal = found.length > 0 || terms.length > 0;
  let kind: Ask["kind"] = "online";
  take(/คู่แข่ง|competitors?/, () => (kind = "competitor"));
  take(/(?:ค่า)?เรตติ้ง|(?:ค่า)?เรทติ้ง|ratings?|ผู้ชม(?:ทาง)?(?:ทีวี|\btv\b)|รายการทีวี|ทีวี|\btv\b/, () => {
    if (kind === "online") kind = "tv";
  });
  if (kind !== "online") {
    signal = true;
    // Both channels and every area are always shown.
    take(/one ?31|วัน ?31|ช่องวัน|gmm ?25|จีเอ็มเอ็ม ?25|กรุงเทพฯ?|กทม\.?|หัวเมือง|ชนบท|ทั่วประเทศ|พื้นที่|ภูมิภาค|ภาค|แยกช่อง/, () => {});
  }

  // "วิวเกิน 1 ล้าน"
  let bound: Ask["bound"] = null;
  take(/(ไม่ต่ำกว่า|ไม่น้อยกว่า|อย่างน้อย|มากกว่า|สูงกว่า|เกินกว่า|ไม่เกิน|ไม่ถึง|ต่ำกว่า|น้อยกว่า|เกิน|ตั้งแต่) ?(\d[\d,]*(?:\.\d+)?) ?(ล้าน|แสน|หมื่น|พัน|m\b|k\b)?/, (m) => {
    const unit = { ล้าน: 1e6, แสน: 1e5, หมื่น: 1e4, พัน: 1e3, m: 1e6, k: 1e3 }[m[3] || ""] || 1;
    const n = Number(m[2].replace(/,/g, "")) * unit;
    const before = s.slice(0, m.index);
    const near = METRIC_WORDS.map(([k, re]) => ({ k, at: Math.max(-1, ...[...before.matchAll(new RegExp(re, "g"))].map((x) => x.index + x[0].length)) })).sort((a, b) => b.at - a.at)[0];
    const metric = near.at >= 0 && near.k !== "posts" ? near.k : "views";
    const upper = /^(ไม่เกิน|ไม่ถึง|ต่ำกว่า|น้อยกว่า)/.test(m[1]);
    bound = { ...(bound || { metric }), metric, ...(upper ? { max: n } : { min: n }) };
  });

  const platforms: { at: number; name: string }[] = [];
  const vdoTypes: string[] = [];
  const topicTypes: string[] = [];
  for (const [v, re] of VDO_WORDS) take(re, () => vdoTypes.push(v));
  for (const [v, re] of PLATFORM_WORDS) take(re, (m) => platforms.push({ at: m.index, name: v }));
  for (const [v, re] of TOPIC_WORDS) if (ctx.topicTypes.includes(v)) take(re, () => topicTypes.push(v));
  platforms.sort((a, b) => a.at - b.at);
  const platformNames = [...new Set(platforms.map((p) => p.name))];

  // How many, and best or worst.
  let limit: number | null = null;
  let list = false;
  const groups: AskGroup[] = [];
  const addGroup = (g: AskGroup) => !groups.includes(g) && groups.push(g);
  take(/(?:top|ท็อป) ?(\d{1,3})(?: ?(?:คลิป|โพสต์|อันดับ|เทป|ประเด็น|เรื่อง))?/, (m) => ((limit = Number(m[1])), (list = true)));
  take(/(\d{1,3}) ?(?:อันดับ)? ?(?:รายการ|programs?)/, (m) => ((limit = Number(m[1])), (list = false), addGroup("program")));
  take(/(\d{1,3}) ?(?:คลิป|โพสต์|อันดับ|เทป|ตอน|ประเด็น|เรื่อง|clips?|posts?)(?:แรก)?/, (m) => ((limit = Number(m[1])), (list = true)));
  let sort: Ask["sort"] = "best";
  let ranked = false;
  take(/(?:สูง|มาก|เยอะ|ดี|ปัง)(?:ที่)?สุด|\btop\b|ท็อป|ยอดนิยม/, () => (ranked = true));
  take(/(?:ต่ำ|น้อย|แย่)(?:ที่)?สุด|แป้ก/, () => ((ranked = true), (sort = "worst")));
  take(/(?:คลิป|โพสต์|เทป|เรื่อง|ประเด็น)(?:ไหน|อะไร|ใด)|รายชื่อคลิป|(?:ขอ|หา|ดู)คลิป/, () => (list = true));
  take(/ล่าสุด/, () => {
    sort = "latest";
    list = true;
  });

  // Metrics, in the order asked.
  const metricAt: { at: number; m: AskMetric }[] = [];
  for (const [k, re] of METRIC_WORDS) take(re, (m) => metricAt.push({ at: m.index, m: k }));
  metricAt.sort((a, b) => a.at - b.at);
  const metrics = [...new Set(metricAt.map((x) => x.m))];

  let stat: AskStat = "total";
  let statSaid = false;
  const setStat = (v: AskStat) => ((stat = v), (statSaid = true));
  take(/(?:เฉลี่ย ?)?(?:ต่อ ?วัน|วันละ|per day)/, () => setStat("perDay"));
  take(/ค่ากลาง|มัธยฐาน|median/, () => setStat("median"));
  take(/(?:คิดเป็น ?)?(?:สัดส่วน|กี่ ?(?:เปอร์เซ็?น[ตท]์|%)|เปอร์เซ็?น[ตท]์|%|ส่วนแบ่ง)/, () => setStat("share"));
  take(/(?:เฉลี่ย ?)?(?:ต่อ ?(?:คลิป|โพสต์|ตอน|คอนเทนต์|ชิ้น|เทป)|(?:คลิป|โพสต์)ละ|per (?:clip|post))/, () => setStat("perPost"));
  take(/(?:ค่า)?เฉลี่ย|average|avg/, () => {
    if (!statSaid) setStat("perPost");
  });

  // Every show / platform, which is not a grouping.
  let every = false;
  take(/(?:ทุก|รวมทุก)รายการ|ทั้งบริษัท/, () => (every = true));
  take(/(?:รวม)?ทุก ?(?:แพลตฟอร์ม|ช่องทาง|ช่อง)/, () => {});
  // "ลงวันไหนดี" asks for the day of the week.
  take(/ลง(?:คลิป)?(?:วัน)(?:ไหน|อะไร)|วันอะไร/, () => addGroup("weekday"));
  take(/กี่โมง|ตอนไหน/, () => addGroup("hour"));
  const cue = "(?:แยกตาม|แยกเป็น|แยก|แบ่งตาม|แบ่งเป็น|แบ่ง|จัดกลุ่มตาม|ตาม|แต่ละ|ราย|ต่อ|ทุก|\\bby\\b|\\bper\\b) ?(?:ราย|แต่ละ)?";
  for (const [g, w] of GROUP_WORDS) take(new RegExp(`${cue}(?:${w})|(?:${w})(?:ไหน|ใด|อะไร)`), () => addGroup(g));
  // "แยกแพลตฟอร์มและเดือน": the second one has no cue of its own.
  if (groups.length) for (const [g, w] of GROUP_WORDS) take(new RegExp(`(?:และ|กับ|,|\\+) ?(?:ราย)?(?:${w})`), () => addGroup(g));

  const compares = has(/เทียบ|\bvs\b|ต่างกัน|แตกต่าง|กว่า|เปลี่ยนแปลง|เพิ่มขึ้น|ลดลง|โต/);
  let previous = false;
  take(/(?:กับ)?(?:ช่วง)?ก่อนหน้า(?:นี้)?|ช่วงก่อน|(?:เพิ่มขึ้น|ลดลง|โตขึ้น|เติบโต|โต)(?:หรือลดลง|กี่|เท่าไร|เท่าไหร่|ไหม)?/, () => (previous = true));

  if (picked.length > 1 && !groups.includes("program")) groups.unshift("program");
  if (platformNames.length > 1 && !groups.includes("platform")) groups.push("platform");
  const byProgram = groups.includes("program");

  // Periods: one, or two to compare (earlier first).
  let periods: AskPeriod[] = found.map(({ start, end }) => ({ start, end }));
  const paired = picked.length > 1 || platformNames.length > 1;
  const range = { start: ctx.filterStart, end: ctx.filterEnd };
  if (found.length === 1 && found[0].rel && compares && !paired) {
    // "เทียบเดือนที่แล้ว" alone: this month against it.
    const [f] = found;
    const start = f.rel === "year" ? `${ctx.today.slice(0, 4)}-01-01` : addDays(f.end, 1);
    const yesterday = addDays(ctx.today, -1);
    periods = [f, { start, end: start > yesterday ? ctx.today : yesterday }].map(({ start: a, end: b }) => ({ start: a, end: b }));
  } else if (found.length > 1 && found.some((f) => f.rel === "year") && !found.every((f) => f.start.endsWith("-01-01"))) {
    // "ธ.ค. เทียบปีที่แล้ว": the same days a year before.
    const f = found.find((x) => x.rel !== "year")!;
    periods = [{ start: shiftYear(f.start, -1), end: shiftYear(f.end, -1) }, { start: f.start, end: f.end }];
  } else if (previous && periods.length < 2) {
    const p = periods[0] || range;
    if (p.start && p.end) periods = [{ start: addDays(p.start, -daysIn(p)), end: addDays(p.start, -1) }, p];
  }
  const fromPeriod = !found.length;
  if (!periods.length) periods = [range];
  periods = periods.slice(0, 2).sort((a, b) => a.start.localeCompare(b.start));

  if (!picked.length && !every && !byProgram) picked = ctx.filterPrograms;
  const fromProgram = !programs.length && !every && !byProgram;

  signal = signal || !!metrics.length || !!groups.length || list || ranked || statSaid || !!bound || !!platformNames.length || !!vdoTypes.length || !!topicTypes.length || programs.length > 0 || every || previous;

  // What nobody took.
  const clean = (t: string) => t.split(/[\s\u0001,]+/).map((w) => w.replace(/^[?!.()\-–:;/+]+|[?!.()\-–:;/+]+$/g, "")).filter((w) => w.length > 1 && !/^[ะ-ฺ็-๎]+$/.test(w));
  let unused = clean(s.replace(FILLER, " "));
  if (!signal) {
    // Nothing but words: a plain search.
    const words = s.replace(/^(?:ขอดู|ขอ|หา|ดู) ?/, "").split(",").map((w) => w.trim()).filter(Boolean);
    if (!words.length) return { refuse: "empty", text: question };
    terms.push(...words);
    unused = [];
  }
  // Clips above a number, or the best ones with no grouping: a list.
  if (!list && !groups.length && kind !== "competitor" && (ranked || (bound && !metrics.includes("posts") && !statSaid))) list = true;
  if (terms.length && !metrics.length && !groups.length && !statSaid && kind === "online") metrics.push("views", "posts", "engagement");
  if (!metrics.length) metrics.push(bound && !list ? "posts" : "views");
  if (periods.length > 1) list = false;
  // Which day or hour works best: per clip, or the busiest one always wins.
  if (!statSaid && ranked && groups.some((g) => g === "weekday" || g === "hour")) stat = "perPost";
  // A rate has no share and no per-day; posts have no per-post.
  if ((metrics[0] === "er" && stat !== "total") || (metrics[0] === "posts" && (stat === "perPost" || stat === "median"))) stat = "total";

  return {
    ask: { kind, programs: picked, platforms: platformNames, vdoTypes, topicTypes, terms: [...new Set(terms)], periods, metrics: metrics.slice(0, 4), stat, groups: groups.slice(0, 2), list, sort, limit: limit ? Math.min(Math.max(1, limit), 100) : null, bound, fromFilter: { program: fromProgram, period: fromPeriod }, unused },
  };
}
