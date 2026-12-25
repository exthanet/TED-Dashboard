"use client";
// เว็บไซต์: the website report (proposal "ศูนย์รวม traffic ออนไลน์").
// Real numbers from GA4 and Search Console, written by the daily sync (lib/websiteData.ts).
// GA4 cards leave out bot countries (EXCLUDED_COUNTRIES) and show GA4's own total beside them.
// Site health, SEO and AEO come from Ahrefs (AhrefsPanel). Only connected data is shown.
import { useEffect, useMemo, useState } from "react";
import { Bot, ExternalLink, Eye, Globe2, MousePointerClick, Newspaper, Search, Sparkles } from "lucide-react";
import { AhrefsPanel } from "@/components/dashboard/sections/AhrefsPanel";
import { DateRangePicker } from "@/components/dashboard/shared/DateRangePicker";
import { LogoPicker, type LogoPickerItem } from "@/components/dashboard/shared/LogoPicker";
import { Sparkline } from "@/components/dashboard/shared/Sparkline";
import { compact, num } from "@/lib/dashboard/format";
import { EXCLUDED_COUNTRIES, leastViewed, mostViewed, OWN_SITE_PROGRAMS, WEBSITE_BRAND, WEBSITE_PROGRAMS, type WebsiteDay, type WebsiteRange } from "@/lib/integrations/websiteCollect";
import { programLogo } from "@/components/dashboard/shared/ProgramPicker";
import { programList } from "@/lib/dashboard/programFilter";
import { loadWebsiteDaily, loadWebsiteKeywords, loadWebsiteRanges, type WebsiteDaily } from "@/lib/websiteData";
import type { WebsiteRanges } from "@/lib/integrations/websiteStore";

type Site = WebsiteDaily & { ranges: WebsiteRanges };

/** The connected sites; null while loading. `failed` = could not be read. */
function useWebsites(): { sites: Site[] | null; failed: boolean } {
  const [state, setState] = useState<{ sites: Site[] | null; failed: boolean }>({ sites: null, failed: false });
  useEffect(() => {
    let live = true;
    loadWebsiteDaily()
      .then((list) => Promise.all(list.map(async (s) => ({ ...s, ranges: (await loadWebsiteRanges(s.id)) || {} }))))
      .then((sites) => live && setState({ sites, failed: false }))
      .catch(() => live && setState({ sites: [], failed: true }));
    return () => {
      live = false;
    };
  }, []);
  return state;
}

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
/** A daily line over the range: daily up to 62 days, else summed per week so it stays readable. */
const dayLine = (daily: WebsiteDay[], from: string, to: string, key: keyof Omit<WebsiteDay, "date">) => {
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
type Source = "GA4" | "Search Console";
const SOURCE_TIP: Record<Source, string> = {
  GA4: "Google Analytics 4 (GA4 Data API)",
  "Search Console": "Google Search Console (Search Analytics API)",
};
function Src({ from }: { from: Source }) {
  return (
    <span className="website-src">
      <span className={`website-src-tag ${from === "Search Console" ? "gsc" : "ga4"}`} title={SOURCE_TIP[from]}>
        {from}
      </span>
    </span>
  );
}
const short = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(Math.round(v)));
type DayKey = keyof Omit<WebsiteDay, "date">;
const KPIS: { label: string; key: DayKey; raw?: DayKey; of: (r: WebsiteRange) => number; ofRaw?: (r: WebsiteRange) => number; icon: React.ReactNode; color: string; src: Source }[] = [
  { label: "Total views", key: "views", raw: "rawViews", of: (r) => r.ga?.views || 0, ofRaw: (r) => r.ga?.rawViews || 0, icon: <Eye size={15} />, color: "#e0262b", src: "GA4" },
  { label: "Sessions", key: "sessions", raw: "rawSessions", of: (r) => r.ga?.sessions || 0, ofRaw: (r) => r.ga?.rawSessions || 0, icon: <Globe2 size={15} />, color: "#2563eb", src: "GA4" },
  { label: "คลิกจาก Google", key: "clicks", of: (r) => r.gsc?.clicks || 0, icon: <Search size={15} />, color: "#138a3e", src: "Search Console" },
  { label: "คลิกจาก AI", key: "aiSessions", of: (r) => r.ga?.aiSessions || 0, icon: <Bot size={15} />, color: "#7c3aed", src: "GA4" },
];
const BOTS = EXCLUDED_COUNTRIES.map((c) => c.name).join("และ");
const pathOnly = (u: string) => {
  try {
    return decodeURIComponent(new URL(u).pathname);
  } catch {
    return u;
  }
};

/** Keyword tabs: every program, each program with a website section, then the company's own name. */
const KW_ALL = "ทุกรายการ";
const KW_TABS = [KW_ALL, ...WEBSITE_PROGRAMS.map((p) => p.program), ...OWN_SITE_PROGRAMS, WEBSITE_BRAND];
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

const NEWS_ALL = "ทุกหมวด";
const minutes = (sec: number) => (sec >= 60 ? `${Math.floor(sec / 60)} น. ${sec % 60} วิ` : `${sec} วิ`);

/** The tab that matches the top bar's รายการ: one picked program with a website section, else every program. */
function tabFromFilter(program?: string): string {
  const picked = programList(program || "ALL");
  const hits = KW_TABS.filter((t) => picked?.includes(t));
  return hits.length === 1 ? hits[0] : KW_ALL;
}

/** The site shown when the page opens. */
const DEFAULT_SITE = "terodigital";
const hasGa = (s: Site) => s.daily.some((d) => d.rawViews !== undefined);

export function WebsiteSection({ program }: { program?: string }) {
  const { sites, failed } = useWebsites();
  const [kwTab, setKwTab] = useState(() => tabFromFilter(program));
  const [picked, setSite] = useState(DEFAULT_SITE);
  // The default site may not be connected (or not loaded yet): every site then.
  const site = sites?.some((s) => s.id === picked) ? picked : "all";
  useEffect(() => {
    const t = tabFromFilter(program);
    // Hitzradio has a site of its own: its tab is empty on terodigital.com.
    setKwTab(site === DEFAULT_SITE && OWN_SITE_PROGRAMS.includes(t) ? KW_ALL : t);
  }, [program, site]);
  const [kwSort, setKwSort] = useState<KwSort>("clicks");
  const [kwDir, setKwDir] = useState<"asc" | "desc">("desc");
  const sortKw = (c: KwSort) => {
    if (c === kwSort) setKwDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setKwSort(c);
      setKwDir(KW_FIRST[c]);
    }
  };
  const [kwPage, setKwPage] = useState(1);
  const [kwSize, setKwSize] = useState(10);
  const [newsOrder, setNewsOrder] = useState<"top" | "bottom">("top");
  const [newsTab, setNewsTab] = useState(NEWS_ALL);
  const last = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return ymd(d);
  }, []);
  const [rangeId, setRangeId] = useState<RangeId>("28");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const lastDay = sites?.length ? sites.map((s) => s.last).sort().at(-1)! : last;
  const range = rangeOf(rangeId, lastDay, customFrom, customTo);

  // "ทุกเว็บ" adds the sites up.
  const items: LogoPickerItem[] = [
    { id: "all", label: "ทุกเว็บ", sub: `${sites?.length || 0} เว็บไซต์ที่เชื่อมแล้ว`, logo: <b>ALL</b>, color: "#64748b" },
    ...(sites || []).map((s) => ({ id: s.id, label: s.name, sub: hasGa(s) ? "GA4 + Search Console" : "Search Console", logo: <b>{s.name.slice(0, 2).toUpperCase()}</b>, color: "#e0262b" })),
  ];
  const chosen = useMemo(() => (sites || []).filter((s) => site === "all" || s.id === site), [sites, site]);
  // Sites whose GA4 is not connected: said on the page, never shown as 0.
  const noGa = chosen.filter((s) => !hasGa(s));
  /** Sites whose GA4 numbers leave out the bot countries. */
  const filtered = chosen.filter((s) => s.daily.some((d) => d.rawSessions !== d.sessions));
  const gaShown = noGa.length < chosen.length;
  // A preset range: its own totals and lists. A custom range: totals summed from the days, lists of 28 days.
  const listKey = rangeId === "custom" ? "28" : rangeId;
  // Every keyword of the range, read when the range is shown.
  const kwKey = `${listKey}|${chosen.map((s) => s.id).join(",")}`;
  const [kwLoaded, setKwLoaded] = useState<{ key: string; rows: { program: string; query: string; clicks: number; impressions: number; position: number }[] } | null>(null);
  useEffect(() => {
    if (!chosen.length) return;
    let live = true;
    Promise.all(chosen.map((s) => loadWebsiteKeywords(s.id, listKey))).then((list) => {
      if (!live) return;
      const rows = list.flatMap((k) => Object.entries(k).flatMap(([p, l]) => l.map(([query, clicks, impressions, position]) => ({ program: p, query, clicks, impressions, position }))));
      setKwLoaded({ key: kwKey, rows });
    });
    return () => {
      live = false;
    };
  }, [kwKey, chosen, listKey]);
  const kwReady = kwLoaded?.key === kwKey;
  useEffect(() => setKwPage(1), [kwKey, kwTab, kwSort, kwDir, kwSize]);
  const cur = chosen.map((s) => s.ranges[listKey]?.cur).filter(Boolean);
  const prev = chosen.map((s) => s.ranges[listKey]?.prev).filter(Boolean);
  const sum = (list: WebsiteRange[], f: (r: WebsiteRange) => number) => list.reduce((a, r) => a + (f(r) || 0), 0);
  const dailyByDate = useMemo(() => {
    const m = new Map<string, WebsiteDay>();
    for (const d of chosen.flatMap((s) => s.daily)) {
      const x = m.get(d.date) || { date: d.date };
      for (const k of ["views", "sessions", "rawViews", "rawSessions", "aiSessions", "clicks", "impressions"] as const) if (d[k] !== undefined) x[k] = (x[k] || 0) + (d[k] || 0);
      m.set(d.date, x);
    }
    return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [chosen]);
  const custom = rangeId === "custom";
  const prevRange = { from: addDays(range.from, -(Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86400000) + 1)), to: addDays(range.from, -1) };
  const kpis = KPIS.map((k) => {
    const value = custom ? sumDays(dailyByDate, range.from, range.to, k.key) : sum(cur, k.of);
    const before = custom ? sumDays(dailyByDate, prevRange.from, prevRange.to, k.key) : sum(prev, k.of);
    const raw = !k.raw || !k.ofRaw ? null : custom ? sumDays(dailyByDate, range.from, range.to, k.raw) : sum(cur, k.ofRaw);
    // No % when the numbers begin inside the range it compares with.
    const first = dailyByDate.find((d) => d[k.key] !== undefined)?.date || "";
    return { ...k, value, raw, change: first && first <= prevRange.from ? pctChange(value, before) : null, points: dayLine(dailyByDate, range.from, range.to, k.key) };
  });

  const typeSum = new Map<string, number>();
  for (const t of cur.flatMap((r) => r.ga?.types || [])) typeSum.set(t.name, (typeSum.get(t.name) || 0) + t.views);
  const types = [...typeSum].sort((a, b) => b[1] - a[1]);
  const typeTotal = sum(cur, (r) => r.ga?.views || 0);
  const typeRows: [string, number][] = types.slice(0, 6).map(([k, v]) => [k, typeTotal ? (v / typeTotal) * 100 : 0]);
  // Keywords by program (Search Console keyword → the page it led to → the program of that page).
  const programTotals = KW_TABS.slice(1).flatMap((p) => {
    const t = cur.flatMap((r) => r.gsc?.programTotals || []).filter((x) => x.program === p);
    return t.length ? [{ program: p, keywords: t.reduce((a, x) => a + x.keywords, 0), clicks: t.reduce((a, x) => a + x.clicks, 0) }] : [];
  });
  const keywords = (kwReady ? kwLoaded.rows : [])
    .filter((k) => (kwTab === KW_ALL ? k.program !== WEBSITE_BRAND : k.program === kwTab))
    .sort((a, b) => (kwDir === "asc" ? 1 : -1) * (a[kwSort] - b[kwSort]) || b.clicks - a.clicks || b.impressions - a.impressions);
  const kwPages = Math.max(1, Math.ceil(keywords.length / kwSize));
  const kwAt = Math.min(kwPage, kwPages);
  const keywordRows = keywords.slice((kwAt - 1) * kwSize, kwAt * kwSize);
  const pageRows = chosen
    .flatMap((s) => (s.ranges[listKey]?.cur.ga?.topPages || []).map((p) => ({ ...p, host: s.name })))
    .sort((a, b) => b.views - a.views)
    .slice(0, 6);
  // หัวข้อข่าว: articles only, most or least viewed, per section of the site.
  const newsParts = chosen.flatMap((s) => (s.ranges[listKey]?.cur.ga?.articles || []).map((p) => ({ ...p, host: s.name })));
  const newsCount = (t: string) => newsParts.filter((p) => t === NEWS_ALL || p.section === t).reduce((a, p) => a + p.total, 0);
  const newsTabs = [NEWS_ALL, ...[...new Set(newsParts.map((p) => p.section))].sort((a, b) => newsCount(b) - newsCount(a))];
  const newsShown = newsTabs.includes(newsTab) ? newsTab : NEWS_ALL;
  const newsIn = newsParts.filter((p) => newsShown === NEWS_ALL || p.section === newsShown);
  const newsRows = newsIn
    .flatMap((p) => p[newsOrder].map((a) => ({ ...a, section: p.section, host: p.host })))
    .sort(newsOrder === "top" ? mostViewed : leastViewed)
    .slice(0, 10);
  const newsOne = newsIn.reduce((a, p) => a + p.oneView, 0);
  const aiSources = cur.flatMap((r) => r.ga?.aiSources || []).sort((a, b) => b.sessions - a.sessions);
  const gscLast = dailyByDate.filter((d) => d.clicks !== undefined).at(-1)?.date;

  if (!sites?.length)
    return (
      <section className="panel full website-report" id="website">
        <p className="website-sample">
          <Globe2 size={15} /> {!sites ? "กำลังโหลด…" : failed ? "อ่านข้อมูลเว็บไซต์ไม่ได้ ลองรีเฟรชหน้านี้" : "ยังไม่มีข้อมูลเว็บไซต์ จะขึ้นหลัง sync รอบถัดไป"}
        </p>
      </section>
    );

  return (
    <section className="panel full website-report" id="website">
      <p className="website-sample real">
        <Sparkles size={15} /> ข้อมูลถึง {thDay(lastDay)}
        {gscLast ? ` (Search Console ถึง ${thDay(gscLast)})` : ""} · อัปเดตทุกเช้า{filtered.length ? ` · ตัวเลข GA4 ของ ${filtered.map((s) => s.name).join(", ")} ไม่รวมคนเข้าจาก${BOTS} ซึ่งเกือบทั้งหมดเป็นบอท มียอดดิบกำกับไว้` : ""} · วันล่าสุดอาจเพิ่มขึ้นอีกเล็กน้อยในวันถัดไป
      </p>
      <div className="website-head">
        <LogoPicker items={items} value={site} onChange={setSite} label="เว็บไซต์" size="lg" />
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
              min={dailyByDate[0]?.date || ""}
              max={lastDay}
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
          {custom ? " · รายการด้านล่างเป็นของ 28 วันล่าสุด" : ""}
        </span>
      </div>

      {noGa.length > 0 && (
        <p className="website-sample">
          <Globe2 size={15} /> {noGa.map((s) => s.name).join(", ")} ยังไม่ได้เชื่อม GA4 จึงไม่รวมในการ์ด GA4
        </p>
      )}

      <div className="website-kpis">
        {kpis.map((k) => (
          <div key={k.label} className="website-kpi">
            <span className="website-kpi-label">
              {k.icon} {k.label}
              <Src from={k.src} />
            </span>
            <b>{k.src === "GA4" && !gaShown ? "–" : compact(k.value)}</b>
            {k.change !== null && <i className={k.change >= 0 ? "up" : "down"}>{`${k.change >= 0 ? "▲" : "▼"} ${Math.abs(k.change * 100).toFixed(1)}%`}</i>}
            {k.raw !== null && gaShown && filtered.length > 0 && (
              <small className="website-raw" title={`ยอดที่ GA4 แสดง รวมคนเข้าจาก${BOTS}`}>
                ยอดดิบ GA4 {num(k.raw)}
              </small>
            )}
            <Sparkline points={k.points} color={k.color} label={k.label} format={short} fromZero={false} />
          </div>
        ))}
      </div>

      <div className="website-grid g2">
        <div className="website-card">
          <h3>
            Views แยกตามประเภทเนื้อหา <Src from="GA4" />
          </h3>
          <p className="website-muted">แยกจากส่วนแรกของ URL เช่น /money-guru/… · % ของทั้งหมด {num(typeTotal)} วิว</p>
          {!gaShown && <p className="website-muted">ยังไม่ได้เชื่อม GA4</p>}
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
            <Search size={15} /> Keyword ตามรายการ <Src from="Search Console" />
          </h3>
          <p className="website-muted">คำค้นใน Google ที่พาคนเข้าหน้าของแต่ละรายการ (/thediscussion · /moneyguru · /kidsfun) และทั้งเว็บ hitzthailand.com</p>
          <div className="website-kw-tabs" role="tablist" aria-label="รายการ">
            {KW_TABS.filter((t) => t === KW_ALL || t === kwTab || programTotals.some((x) => x.program === t)).map((t) => {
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
                    {kwReady ? "ยังไม่มีคำค้นที่พาเข้าหน้ารายการนี้ในช่วงนี้" : "กำลังโหลดคำค้น…"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {keywords.length > 0 && (
            <div className="pagination website-pager">
              <span>
                {num((kwAt - 1) * kwSize + 1)}–{num(Math.min(kwAt * kwSize, keywords.length))} จาก {num(keywords.length)} คำ
              </span>
              <label>
                แถวต่อหน้า{" "}
                <select value={kwSize} onChange={(e) => setKwSize(Number(e.target.value))}>
                  {[10, 25, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={() => setKwPage(1)} disabled={kwAt === 1} aria-label="หน้าแรก">
                «
              </button>
              <button type="button" onClick={() => setKwPage(kwAt - 1)} disabled={kwAt === 1}>
                ก่อนหน้า
              </button>
              <b>
                {num(kwAt)} / {num(kwPages)}
              </b>
              <button type="button" onClick={() => setKwPage(kwAt + 1)} disabled={kwAt === kwPages}>
                ถัดไป
              </button>
              <button type="button" onClick={() => setKwPage(kwPages)} disabled={kwAt === kwPages} aria-label="หน้าสุดท้าย">
                »
              </button>
            </div>
          )}
        </div>
      </div>

      {newsParts.length > 0 && (
      <div className="website-card website-kw website-news">
        <h3>
          <Newspaper size={15} /> หัวข้อข่าว <Src from="GA4" />
        </h3>
        <div className="website-news-bar">
          <div className="website-news-order" role="group" aria-label="เรียงหัวข้อข่าว">
            {([["top", "คนเข้าชมมากที่สุด"], ["bottom", "คนเข้าชมน้อยที่สุด"]] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={newsOrder === id} className={newsOrder === id ? "on" : ""} onClick={() => setNewsOrder(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="website-kw-tabs" role="tablist" aria-label="หมวดข่าว">
            {newsTabs.map((t) => (
              <button key={t} type="button" role="tab" aria-selected={newsShown === t} className={newsShown === t ? "on" : ""} onClick={() => setNewsTab(t)}>
                <span>{t}</span>
                <b>{num(newsCount(t))}</b>
              </button>
            ))}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th className="website-news-no">#</th>
              <th>หัวข้อ</th>
              <th className="website-news-sec">หมวด</th>
              <th className="num">วิว</th>
              <th className="num">ผู้ใช้</th>
              <th className="num">อ่านเฉลี่ย</th>
            </tr>
          </thead>
          <tbody>
            {newsRows.map((a, i) => (
              <tr key={a.host + a.path}>
                <td className="website-news-no">{i + 1}</td>
                <td className="website-news-title">
                  <a href={`https://${a.host}${a.path}`} target="_blank" rel="noopener noreferrer" title={a.title}>
                    {a.title} <ExternalLink size={12} />
                  </a>
                </td>
                <td className="website-news-sec">{a.section}</td>
                <td className="num">{num(a.views)}</td>
                <td className="num">{num(a.users)}</td>
                <td className="num">{minutes(a.avgSeconds)}</td>
              </tr>
            ))}
            {!newsRows.length && (
              <tr>
                <td colSpan={6} className="website-muted">
                  ยังไม่มีหัวข้อข่าวที่มีคนเข้าในช่วงนี้
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {newsRows.length > 0 && (
          <p className="website-muted">
            10 อันดับจาก {num(newsCount(newsShown))} หัวข้อที่มีคนเข้าในช่วงนี้
            {newsOrder === "bottom" ? ` · ${num(newsOne)} หัวข้อมีแค่ 1 วิว ถ้าวิวเท่ากันจะเรียงจากเวลาอ่านสั้นสุด · หัวข้อที่ไม่มีคนเข้าเลยไม่อยู่ใน GA4 จึงไม่แสดง` : ""}
          </p>
        )}
      </div>
      )}

      <div className="website-grid g2">
        <div className="website-card">
          <h3>
            <MousePointerClick size={15} /> Top page <Src from="GA4" />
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
              {!gaShown && (
                <tr>
                  <td colSpan={3} className="website-muted">
                    ยังไม่ได้เชื่อม GA4
                  </td>
                </tr>
              )}
              {pageRows.map((p) => (
                <tr key={p.host + p.path + p.title}>
                  <td className="website-path" title={p.title || pathOnly(p.path)}>
                    {chosen.length > 1 ? p.host : ""}
                    {pathOnly(p.path)}
                  </td>
                  <td className="num">{compact(p.views)}</td>
                  <td className="num">{compact(p.users)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="website-card">
          <h3>
            <Bot size={15} /> คลิกมาจาก AI <Src from="GA4" />
          </h3>
          <p className="website-muted">Sessions ที่มาจากผู้ช่วย AI แยกตามแหล่ง</p>
          {aiSources.slice(0, 6).map((a) => (
            <div key={a.source} className="website-bar ai">
              <span title={a.source}>{a.source}</span>
              <em style={{ width: `${(a.sessions / aiSources[0].sessions) * 100}%` }} />
              <b>{num(a.sessions)}</b>
            </div>
          ))}
          {!aiSources.length && <p className="website-muted">{gaShown ? "ยังไม่มีคนเข้าจาก AI ในช่วงนี้" : "ยังไม่ได้เชื่อม GA4"}</p>}
        </div>
      </div>

      {chosen.map((s) => (
        <AhrefsPanel key={s.id} site={s} />
      ))}
    </section>
  );
}
