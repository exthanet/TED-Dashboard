"use client";
// เว็บไซต์: the website report (proposal "ศูนย์รวม traffic ออนไลน์").
// Real numbers when there are some: on this PC (npm run dev) from output/website-local.json, which a
// local script pulls read-only from GA4 + Search Console (git-ignored; never part of a build).
// Without them (and for AI answer / Site health / Generative AI report, not connected yet) the cards
// show marked samples. Each card names the tool its numbers come from.
import { useEffect, useMemo, useState } from "react";
import { Bot, Eye, Gauge, Globe2, MousePointerClick, Search, Sparkles } from "lucide-react";
import { DateRangePicker } from "@/components/dashboard/shared/DateRangePicker";
import { LogoPicker, type LogoPickerItem } from "@/components/dashboard/shared/LogoPicker";
import { Sparkline } from "@/components/dashboard/shared/Sparkline";
import { compact, num } from "@/lib/dashboard/format";
import { WEBSITE_BRAND, WEBSITE_PROGRAMS, type WebsiteDay, type WebsiteRange } from "@/lib/integrations/websiteCollect";
import { programLogo } from "@/components/dashboard/shared/ProgramPicker";
import { programList } from "@/lib/dashboard/programFilter";

interface LocalSite {
  id: string;
  name: string;
  ranges: Record<string, { cur: WebsiteRange; prev: WebsiteRange }>;
  daily: WebsiteDay[];
}
interface LocalData {
  generatedAt: string;
  last: string;
  sites: LocalSite[];
}

/** On this PC only: the git-ignored file of real numbers. A build never contains this code path. */
function useLocalWebsite(): LocalData | null {
  const [data, setData] = useState<LocalData | null>(null);
  useEffect(() => {
    if (!(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) return;
    // This module is served as /@fs/<project>/components/dashboard/sections/WebsiteSection.tsx;
    // the file sits at /@fs/<project>/output/website-local.json.
    const file = import.meta.url.replace(/components\/dashboard\/sections\/WebsiteSection\.tsx.*$/, "output/website-local.json");
    fetch(file)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.sites?.length && setData(d))
      .catch(() => undefined);
  }, []);
  return data;
}

const SAMPLE_SITES: LogoPickerItem[] = [
  { id: "all", label: "ทุกเว็บ", sub: "3 เว็บไซต์", logo: <b>ALL</b>, color: "#64748b" },
  { id: "tero", label: "terodigital.com", sub: "TERO Digital", logo: <b>TD</b>, color: "#e0262b" },
  { id: "shows", label: "เว็บรายการ", sub: "ถกไม่เถียง · เงินทองของจริง", logo: <b>ถก</b>, color: "#2563eb" },
  { id: "hitz", label: "hitz.co.th", sub: "HITZ Thailand", logo: <b>HZ</b>, color: "#7c3aed" },
];

// Dates: the last full day is yesterday (GA4 lags ~1 day). Local dates, not toISOString of "now".
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return ymd(new Date(y, m - 1, d + n));
};
const thDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
};
const RANGES = [
  { id: "7", label: "7 วันล่าสุด" },
  { id: "28", label: "28 วันล่าสุด" },
  { id: "month", label: "เดือนนี้" },
  { id: "year", label: "ปีล่าสุด (ตั้งแต่ 1 ม.ค.)" },
  { id: "custom", label: "กำหนดเอง" },
] as const;
type RangeId = (typeof RANGES)[number]["id"];
function rangeOf(id: RangeId, last: string, from: string, to: string): { from: string; to: string } {
  if (id === "7") return { from: addDays(last, -6), to: last };
  if (id === "28") return { from: addDays(last, -27), to: last };
  if (id === "month") return { from: `${last.slice(0, 7)}-01`, to: last };
  if (id === "year") return { from: `${last.slice(0, 4)}-01-01`, to: last };
  const a = from || addDays(last, -27);
  const b = to || last;
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}
// Sample lines: a smooth wave over the range (daily up to 62 days, about 40 points beyond).
const sampleLine = (from: string, to: string, base: number, trend: number, seed: number) => {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const days = Math.round((new Date(ty, tm - 1, td).getTime() - new Date(fy, fm - 1, fd).getTime()) / 86400000) + 1;
  const step = days <= 62 ? 1 : Math.ceil(days / 40);
  const out = [];
  for (let i = 0; i < days; i += step) out.push({ date: addDays(from, i), value: Math.round(base * (1 + (trend * i) / days + 0.08 * Math.sin(i * 0.9 + seed))) });
  return out;
};
/** A real daily line over the range: daily up to 62 days, else summed per week so it stays readable. */
const realLine = (daily: WebsiteDay[], from: string, to: string, key: keyof Omit<WebsiteDay, "date">) => {
  const rows = daily.filter((d) => d.date >= from && d.date <= to && d[key] !== undefined);
  if (rows.length <= 62) return rows.map((d) => ({ date: d.date, value: d[key] || 0 }));
  const out: { date: string; value: number }[] = [];
  for (let i = 0; i < rows.length; i += 7) out.push({ date: rows[i].date, value: rows.slice(i, i + 7).reduce((a, d) => a + (d[key] || 0), 0) });
  return out;
};
const pctChange = (cur: number, prev: number) => (prev ? (cur - prev) / prev : null);
const sumDays = (daily: WebsiteDay[], from: string, to: string, key: keyof Omit<WebsiteDay, "date">) =>
  daily.filter((d) => d.date >= from && d.date <= to).reduce((a, d) => a + (d[key] || 0), 0);

/** Where a card's numbers come from, shown on the card. */
type Source = "GA4" | "Search Console" | "Ahrefs" | "PageSpeed" | "Uptime";
const SOURCE_TIP: Record<Source, string> = {
  GA4: "Google Analytics 4 (GA4 Data API)",
  "Search Console": "Google Search Console (Search Analytics API)",
  Ahrefs: "Ahrefs Brand Radar",
  PageSpeed: "PageSpeed Insights API (Core Web Vitals)",
  Uptime: "ตัวเช็กเว็บล่มของระบบ",
};
function Src({ from, sample }: { from: Source[]; sample?: boolean }) {
  return (
    <span className="website-src">
      {sample && <span className="website-src-tag sample">ตัวอย่าง</span>}
      {from.map((x) => (
        <span key={x} className={`website-src-tag ${x === "Search Console" ? "gsc" : x.toLowerCase()}`} title={SOURCE_TIP[x]}>
          {x}
        </span>
      ))}
    </span>
  );
}
const short = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(Math.round(v)));
const S_KPIS = [
  { label: "Total views", value: "1.42M", change: 0.064, base: 48000, trend: 0.15, seed: 1 },
  { label: "Sessions", value: "689K", change: 0.051, base: 23000, trend: 0.1, seed: 2 },
  { label: "คลิกจาก Google", value: "96.4K", change: -0.034, base: 3400, trend: -0.08, seed: 3 },
  { label: "คลิกจาก AI", value: "3.1K", change: 0.41, base: 90, trend: 0.6, seed: 4 },
];
const KPI_LOOK = [
  { icon: <Eye size={15} />, color: "#e0262b", src: ["GA4"] as Source[] },
  { icon: <Globe2 size={15} />, color: "#2563eb", src: ["GA4"] as Source[] },
  { icon: <Search size={15} />, color: "#138a3e", src: ["Search Console"] as Source[] },
  { icon: <Bot size={15} />, color: "#7c3aed", src: ["GA4"] as Source[] },
];
const S_TYPES: [string, number][] = [["ข่าว", 44], ["รายการ", 27], ["การเงิน", 15], ["วิดีโอ / Live", 9], ["อื่น ๆ", 5]];
const S_PAGES: [string, number, number][] = [["/news/การเมือง-…", 38200, 31000], ["/thok-mai-thiang/ep-…", 21700, 18000], ["/money/ลงทุน-…", 12900, 11000], ["/live", 9400, 8800]];
const AI: [string, number][] = [["ChatGPT", 38], ["Gemini", 26], ["Perplexity", 21], ["Copilot", 9]];
const HEALTH: [string, string, string][] = [["86", "คะแนนความเร็ว", "Core Web Vitals"], ["12", "หน้าที่ index ไม่ได้", "Search Console"], ["99.9%", "ออนไลน์", "30 วัน"]];
const CITED: [string, string, string][] = [["/money/ภาษี-…", "18", "640"], ["/news/ราคาทอง-…", "14", "410"], ["/thok-mai-thiang/…", "9", "220"]];
const pathOnly = (u: string) => {
  try {
    return decodeURIComponent(new URL(u).pathname);
  } catch {
    return u;
  }
};

/** Keyword tabs: every program, each program with a website section, then the company's own name. */
const KW_ALL = "ทุกรายการ";
const KW_TABS = [KW_ALL, ...WEBSITE_PROGRAMS.map((p) => p.program), WEBSITE_BRAND];
const S_PROGRAM_KW: Record<string, [string, number, number, number][]> = {
  ถกไม่เถียง: [["ถกไม่เถียง ล่าสุด", 540, 3100, 1.4], ["รายการถกไม่เถียงวันนี้", 210, 1500, 2.2]],
  เงินทองของจริง: [["เงินทองของจริง", 290, 1700, 2.1], ["ลดหย่อนภาษี 2569", 120, 4200, 8.3]],
  Kidsfun: [["kids fun คิดฝัน", 90, 600, 1.9], ["เงินอุดหนุนบุตร 2569", 80, 2600, 6.4]],
  [WEBSITE_BRAND]: [["tero digital", 160, 700, 1.1]],
};

type KwSort = "clicks" | "impressions" | "position";
/** First click on a column: most clicks / most impressions / best rank (1 = top of Google). */
const KW_FIRST: Record<KwSort, "asc" | "desc"> = { clicks: "desc", impressions: "desc", position: "asc" };
function KwHead({ label, col, sort, dir, onSort }: { label: string; col: KwSort; sort: KwSort; dir: "asc" | "desc"; onSort: (c: KwSort) => void }) {
  const on = sort === col;
  return (
    <th className="num" aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="sort-head" onClick={() => onSort(col)} title={on ? (dir === "asc" ? "น้อยไปมาก · กดอีกครั้งเพื่อเรียงมากไปน้อย" : "มากไปน้อย · กดอีกครั้งเพื่อเรียงน้อยไปมาก") : `เรียงตาม${label}`}>
        {label}
        <span>{on ? (dir === "asc" ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );
}

/** The tab that matches the top bar's รายการ: one picked program with a website section, else every program. */
function tabFromFilter(program?: string): string {
  const picked = programList(program || "ALL");
  const hits = KW_TABS.filter((t) => picked?.includes(t));
  return hits.length === 1 ? hits[0] : KW_ALL;
}

export function WebsiteSection({ program }: { program?: string }) {
  const local = useLocalWebsite();
  const [kwTab, setKwTab] = useState(() => tabFromFilter(program));
  useEffect(() => setKwTab(tabFromFilter(program)), [program]);
  const [kwSort, setKwSort] = useState<KwSort>("clicks");
  const [kwDir, setKwDir] = useState<"asc" | "desc">("desc");
  const sortKw = (c: KwSort) => {
    if (c === kwSort) setKwDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setKwSort(c);
      setKwDir(KW_FIRST[c]);
    }
  };
  const [site, setSite] = useState("all");
  const last = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return ymd(d);
  }, []);
  const [rangeId, setRangeId] = useState<RangeId>("28");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const range = rangeOf(rangeId, local?.last || last, customFrom, customTo);

  // Real sites in the picker when there are any; "ทุกเว็บ" adds them up (one site today).
  const items: LogoPickerItem[] = local
    ? [
        { id: "all", label: "ทุกเว็บ", sub: `${local.sites.length} เว็บไซต์ที่เชื่อมแล้ว`, logo: <b>ALL</b>, color: "#64748b" },
        ...local.sites.map((s) => ({ id: s.id, label: s.name, sub: "GA4 + Search Console", logo: <b>{s.name.slice(0, 2).toUpperCase()}</b>, color: "#e0262b" })),
      ]
    : SAMPLE_SITES;
  const chosen = local ? (site === "all" ? local.sites : local.sites.filter((s) => s.id === site)) : [];
  // A preset range: its own totals and lists. A custom range: totals summed from the days, lists of 28 days.
  const listKey = rangeId === "custom" ? "28" : rangeId;
  const cur = chosen.map((s) => s.ranges[listKey]?.cur).filter(Boolean);
  const prev = chosen.map((s) => s.ranges[listKey]?.prev).filter(Boolean);
  const sum = (list: WebsiteRange[], f: (r: WebsiteRange) => number) => list.reduce((a, r) => a + (f(r) || 0), 0);
  const daily = chosen.flatMap((s) => s.daily);
  const dailyByDate = useMemo(() => {
    const m = new Map<string, WebsiteDay>();
    for (const d of daily) {
      const x = m.get(d.date) || { date: d.date };
      for (const k of ["views", "sessions", "aiSessions", "clicks", "impressions"] as const) if (d[k] !== undefined) x[k] = (x[k] || 0) + (d[k] || 0);
      m.set(d.date, x);
    }
    return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [daily]);
  const real = !!local && chosen.length > 0;
  const custom = rangeId === "custom";
  const prevRange = { from: addDays(range.from, -(Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86400000) + 1)), to: addDays(range.from, -1) };
  const realKpis = real
    ? (
        [
          ["views", (r: WebsiteRange) => r.ga?.views || 0],
          ["sessions", (r: WebsiteRange) => r.ga?.sessions || 0],
          ["clicks", (r: WebsiteRange) => r.gsc?.clicks || 0],
          ["aiSessions", (r: WebsiteRange) => r.ga?.aiSessions || 0],
        ] as const
      ).map(([key, f], i) => {
        const value = custom ? sumDays(dailyByDate, range.from, range.to, key) : sum(cur, f);
        const before = custom ? sumDays(dailyByDate, prevRange.from, prevRange.to, key) : sum(prev, f);
        return { label: S_KPIS[i].label, value: compact(value), change: pctChange(value, before), points: realLine(dailyByDate, range.from, range.to, key) };
      })
    : null;

  const types = real ? cur.flatMap((r) => r.ga?.types || []) : [];
  const typeTotal = types.reduce((a, t) => a + t.views, 0);
  const typeRows: [string, number][] = real ? types.slice(0, 6).map((t) => [t.name, typeTotal ? (t.views / typeTotal) * 100 : 0]) : S_TYPES;
  // Keywords by program (Search Console keyword → the page it led to → the program of that page).
  const programTotals = real
    ? KW_TABS.slice(1).map((p) => {
        const t = cur.flatMap((r) => r.gsc?.programTotals || []).filter((x) => x.program === p);
        return { program: p, keywords: t.reduce((a, x) => a + x.keywords, 0), clicks: t.reduce((a, x) => a + x.clicks, 0) };
      })
    : KW_TABS.slice(1).map((p) => ({ program: p, keywords: S_PROGRAM_KW[p].length, clicks: S_PROGRAM_KW[p].reduce((a, x) => a + x[1], 0) }));
  const kwAll: { program: string; query: string; clicks: number; impressions: number; position: number }[] = real
    ? cur.flatMap((r) => r.gsc?.programQueries || [])
    : Object.entries(S_PROGRAM_KW).flatMap(([p, l]) => l.map(([query, clicks, impressions, position]) => ({ program: p, query, clicks, impressions, position })));
  const keywordRows = kwAll
    .filter((k) => (kwTab === KW_ALL ? k.program !== WEBSITE_BRAND : k.program === kwTab))
    .sort((a, b) => (kwDir === "asc" ? 1 : -1) * (a[kwSort] - b[kwSort]) || b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, 8);
  const pageRows: [string, number, number][] = real ? cur.flatMap((r) => r.ga?.topPages || []).slice(0, 6).map((p) => [p.path, p.views, p.users]) : S_PAGES;
  const aiSources = real ? cur.flatMap((r) => r.ga?.aiSources || []) : [];
  const gscLast = real ? dailyByDate.filter((d) => d.clicks !== undefined).at(-1)?.date : "";

  return (
    <section className="panel full website-report" id="website">
      {real ? (
        <p className="website-sample real">
          <Sparkles size={15} /> ข้อมูลจริงจาก GA4 และ Search Console (ไฟล์ในเครื่องนี้ ดึงเมื่อ {new Date(local!.generatedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })}) · การ์ดที่มีป้าย
          &quot;ตัวอย่าง&quot; ยังไม่ได้ต่อ{gscLast ? ` · Search Console มีข้อมูลถึง ${thDay(gscLast)}` : ""}
        </p>
      ) : (
        <p className="website-sample">
          <Sparkles size={15} /> หน้าตัวอย่างตามแบบที่เสนอ · ยังไม่ได้ต่อ GA4 / Search Console / Ahrefs ตัวเลขทั้งหมดในหน้านี้เป็นตัวอย่าง · ป้ายบนการ์ดบอกว่าตัวเลขชุดนั้นจะมาจากเครื่องมือไหน
        </p>
      )}
      <div className="website-head">
        <LogoPicker items={items} value={items.some((x) => x.id === site) ? site : "all"} onChange={setSite} label="เว็บไซต์" size="lg" />
      </div>
      {/* Same as the overview's filter: a menu of ranges, and the range itself opens a calendar ("กำหนดเอง"). */}
      <div className="website-dates">
        <div className="filter-box date-filter" role="group" aria-label="วันเดือนปี">
          <span>วันเดือนปี</span>
          <div>
            <select id="website-range" className="quick-range" value={rangeId} aria-label="ช่วงวันที่" onChange={(e) => setRangeId(e.target.value as RangeId)}>
              {RANGES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <DateRangePicker
              start={range.from}
              end={range.to}
              min={real ? dailyByDate[0]?.date || "" : ""}
              max={local?.last || last}
              label={`${thDay(range.from)} – ${thDay(range.to)}`}
              onPick={(a, b) => {
                setCustomFrom(a);
                setCustomTo(b);
                setRangeId("custom");
              }}
            />
          </div>
        </div>
        <span className="website-range">
          % เทียบ {thDay(prevRange.from)} – {thDay(prevRange.to)}
          {real && custom ? " · รายการด้านล่างเป็นของ 28 วันล่าสุด" : ""}
        </span>
      </div>

      <div className="website-kpis">
        {S_KPIS.map((s, i) => {
          const k = realKpis?.[i];
          const change = k ? k.change : s.change;
          return (
            <div key={s.label} className="website-kpi">
              <span className="website-kpi-label">
                {KPI_LOOK[i].icon} {s.label}
                <Src from={KPI_LOOK[i].src} sample={!k} />
              </span>
              <b>{k ? k.value : s.value}</b>
              {change !== null && <i className={change >= 0 ? "up" : "down"}>{`${change >= 0 ? "▲" : "▼"} ${Math.abs(change * 100).toFixed(1)}%`}</i>}
              <Sparkline
                points={k ? k.points : sampleLine(range.from, range.to, s.base, s.trend, s.seed)}
                color={KPI_LOOK[i].color}
                label={s.label}
                format={short}
                fromZero={false}
              />
            </div>
          );
        })}
      </div>

      <div className="website-grid g2">
        <div className="website-card">
          <h3>
            Views แยกตามประเภทเนื้อหา <Src from={["GA4"]} sample={!real} />
          </h3>
          {real && <p className="website-muted">แยกจากส่วนแรกของ URL เช่น /money-guru/… · {num(typeTotal)} วิว</p>}
          {typeRows.map(([k, v]) => (
            <div key={k} className="website-bar">
              <span title={k}>{k}</span>
              <em style={{ width: `${typeRows[0][1] ? (v / typeRows[0][1]) * 100 : 0}%` }} />
              <b>{v.toFixed(0)}%</b>
            </div>
          ))}
        </div>
        <div className="website-card website-kw">
          <h3>
            <Search size={15} /> Keyword ตามรายการ <Src from={["Search Console"]} sample={!real} />
          </h3>
          <p className="website-muted">คำค้นใน Google ที่พาคนเข้าหน้าของแต่ละรายการ (/thediscussion · /moneyguru · /kidsfun) · ตามตัวเลือก &quot;รายการ&quot; ด้านบน</p>
          <div className="website-kw-tabs" role="tablist" aria-label="รายการ">
            {KW_TABS.map((t) => {
              const tot = t === KW_ALL ? programTotals.filter((x) => x.program !== WEBSITE_BRAND).reduce((a, x) => a + x.clicks, 0) : programTotals.find((x) => x.program === t)?.clicks || 0;
              const [mark, color] = t === KW_ALL ? ["ALL", "#64748b"] : t === WEBSITE_BRAND ? ["TD", "#e0262b"] : programLogo(t);
              return (
                <button key={t} type="button" role="tab" aria-selected={kwTab === t} className={kwTab === t ? "on" : ""} onClick={() => setKwTab(t)} title={`${t} · ${num(tot)} คลิก`}>
                  <i style={{ background: color }}>{mark}</i>
                  <span>{t === WEBSITE_BRAND ? "ชื่อบริษัท" : t}</span>
                  <b>{compact(tot)}</b>
                </button>
              );
            })}
          </div>
          <table>
            <thead>
              <tr>
                <th>คำค้น</th>
                {kwTab === KW_ALL && <th>รายการ</th>}
                <KwHead label="คลิก" col="clicks" sort={kwSort} dir={kwDir} onSort={sortKw} />
                <KwHead label="แสดงผล" col="impressions" sort={kwSort} dir={kwDir} onSort={sortKw} />
                <KwHead label="อันดับ" col="position" sort={kwSort} dir={kwDir} onSort={sortKw} />
              </tr>
            </thead>
            <tbody>
              {keywordRows.map((k) => (
                <tr key={k.program + k.query}>
                  <td className="website-path" title={k.query}>
                    {k.query}
                  </td>
                  {kwTab === KW_ALL && <td className="website-kw-prog">{k.program}</td>}
                  <td className="num">{compact(k.clicks)}</td>
                  <td className="num">{compact(k.impressions)}</td>
                  <td className="num">{k.position.toFixed(1)}</td>
                </tr>
              ))}
              {!keywordRows.length && (
                <tr>
                  <td colSpan={5} className="website-muted">
                    ยังไม่มีคำค้นที่พาเข้าหน้ารายการนี้ในช่วงนี้
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {real && kwTab !== KW_ALL && (
            <p className="website-muted">
              ทั้งหมด {num(programTotals.find((x) => x.program === kwTab)?.keywords || 0)} คำค้น · เรียงจาก 50 คำที่คลิกมากสุด แสดง 8 แถวแรก
            </p>
          )}
        </div>
      </div>

      <div className="website-grid g3">
        <div className="website-card">
          <h3>
            <MousePointerClick size={15} /> Top page <Src from={["GA4"]} sample={!real} />
          </h3>
          <table>
            <thead>
              <tr>
                <th>หน้า</th>
                <th className="num">วิว</th>
                <th className="num">ผู้ใช้</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(([a, b, c]) => (
                <tr key={a}>
                  <td className="website-path" title={pathOnly(a)}>
                    {pathOnly(a)}
                  </td>
                  <td className="num">{compact(b)}</td>
                  <td className="num">{compact(c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="website-card">
          <h3>
            <Bot size={15} /> AI answer <Src from={["Ahrefs"]} sample />
          </h3>
          <p className="website-muted">AI พูดถึงเราใน % ของคำตอบ</p>
          {AI.map(([k, v]) => (
            <div key={k} className="website-bar ai">
              <span>{k}</span>
              <em style={{ width: `${(v / AI[0][1]) * 100}%` }} />
              <b>{v}%</b>
            </div>
          ))}
          {real && (
            <p className="website-muted website-real-note">
              ของจริงจาก GA4: คนคลิกมาจาก AI {num(aiSources.reduce((a, s) => a + s.sessions, 0))} sessions
              {aiSources.length ? ` (${aiSources.slice(0, 3).map((s) => `${s.source} ${num(s.sessions)}`).join(" · ")})` : ""}
            </p>
          )}
        </div>
        <div className="website-card">
          <h3>
            <Gauge size={15} /> Site health <Src from={["PageSpeed", "Search Console", "Uptime"]} sample />
          </h3>
          <div className="website-health">
            {HEALTH.map(([a, b, c]) => (
              <div key={b}>
                <b>{a}</b>
                <span>{b}</span>
                <small>{c}</small>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="website-card website-genai">
        <h3>
          <Sparkles size={15} /> Generative AI report · พ.ย. 2569 <Src from={["GA4", "Ahrefs"]} sample />
        </h3>
        <div className="website-grid g2">
          <div>
            <p className="website-muted">บทความที่ AI อ้างถึงมากสุด</p>
            <table>
              <thead>
                <tr>
                  <th>บทความ</th>
                  <th className="num">ถูกอ้าง</th>
                  <th className="num">คลิก</th>
                </tr>
              </thead>
              <tbody>
                {CITED.map(([a, b, c]) => (
                  <tr key={a}>
                    <td>{a}</td>
                    <td className="num">{b}</td>
                    <td className="num">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <p className="website-muted">ทำต่อเดือนหน้า</p>
            <ol>
              <li>เพิ่มย่อหน้าสรุปตอบตรงคำถามในบทความการเงิน 5 บทความ</li>
              <li>ทำหน้ารวมรายการถกไม่เถียง ให้ AI อ้างได้ทั้งรายการ</li>
              <li>ใส่วันที่อัปเดตและชื่อผู้เขียนในบทความข่าว</li>
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
