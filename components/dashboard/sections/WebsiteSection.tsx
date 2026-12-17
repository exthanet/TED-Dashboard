"use client";
// เว็บไซต์: the website report as designed (proposal "ศูนย์รวม traffic ออนไลน์"). GA4 and Search
// Console are not connected yet, so every number here is a sample and the page says so.
// The layout, picker and cards are the real ones the connected page will use.
import { useMemo, useState } from "react";
import { Bot, Eye, Gauge, Globe2, MousePointerClick, Search, Sparkles } from "lucide-react";
import { DateRangePicker } from "@/components/dashboard/shared/DateRangePicker";
import { LogoPicker, type LogoPickerItem } from "@/components/dashboard/shared/LogoPicker";
import { Sparkline } from "@/components/dashboard/shared/Sparkline";

const SITES: LogoPickerItem[] = [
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
const KPIS = [
  { label: "Total views", value: "1.42M", change: "▲ 6.4%", up: true, icon: <Eye size={15} />, color: "#e0262b", base: 48000, trend: 0.15, seed: 1, src: ["GA4"] as Source[] },
  { label: "Sessions", value: "689K", change: "▲ 5.1%", up: true, icon: <Globe2 size={15} />, color: "#2563eb", base: 23000, trend: 0.1, seed: 2, src: ["GA4"] as Source[] },
  { label: "คลิกจาก Google", value: "96.4K", change: "▼ 3.4%", up: false, icon: <Search size={15} />, color: "#138a3e", base: 3400, trend: -0.08, seed: 3, src: ["Search Console"] as Source[] },
  { label: "คลิกจาก AI", value: "3.1K", change: "▲ 41%", up: true, icon: <Bot size={15} />, color: "#7c3aed", base: 90, trend: 0.6, seed: 4, src: ["GA4"] as Source[] },
];
/** Where a card's numbers come from, shown on the card. */
type Source = "GA4" | "Search Console" | "Ahrefs" | "PageSpeed" | "Uptime";
const SOURCE_TIP: Record<Source, string> = {
  GA4: "Google Analytics 4 (GA4 Data API)",
  "Search Console": "Google Search Console (Search Analytics API)",
  Ahrefs: "Ahrefs Brand Radar",
  PageSpeed: "PageSpeed Insights API (Core Web Vitals)",
  Uptime: "ตัวเช็กเว็บล่มของระบบ",
};
function Src({ from }: { from: Source[] }) {
  return (
    <span className="website-src">
      {from.map((x) => (
        <span key={x} className={`website-src-tag ${x === "Search Console" ? "gsc" : x.toLowerCase()}`} title={SOURCE_TIP[x]}>
          {x}
        </span>
      ))}
    </span>
  );
}
const short = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v));
const TYPES: [string, number][] = [["ข่าว", 44], ["รายการ", 27], ["การเงิน", 15], ["วิดีโอ / Live", 9], ["อื่น ๆ", 5]];
const KEYWORDS: [string, string, string][] = [["ข่าวการเมืองวันนี้", "8.1K", "3.2"], ["ถกไม่เถียง ล่าสุด", "5.4K", "1.4"], ["เงินทองของจริง", "2.9K", "2.1"], ["ทิน โชคกมลกิจ", "2.2K", "1.8"]];
const PAGES: [string, string, string, string][] = [["/news/การเมือง-…", "38.2K", "2:41", "Google"], ["/thok-mai-thiang/ep-…", "21.7K", "4:05", "Facebook"], ["/money/ลงทุน-…", "12.9K", "3:12", "LINE"], ["/live", "9.4K", "6:30", "Direct"]];
const AI: [string, number][] = [["ChatGPT", 38], ["Gemini", 26], ["Perplexity", 21], ["Copilot", 9]];
const HEALTH: [string, string, string][] = [["86", "คะแนนความเร็ว", "Core Web Vitals"], ["12", "หน้าที่ index ไม่ได้", "Search Console"], ["99.9%", "ออนไลน์", "30 วัน"]];
const CITED: [string, string, string][] = [["/money/ภาษี-…", "18", "640"], ["/news/ราคาทอง-…", "14", "410"], ["/thok-mai-thiang/…", "9", "220"]];

export function WebsiteSection() {
  const [site, setSite] = useState("all");
  const last = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return ymd(d);
  }, []);
  const [rangeId, setRangeId] = useState<RangeId>("28");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const range = rangeOf(rangeId, last, customFrom, customTo);
  return (
    <section className="panel full website-report" id="website">
      <p className="website-sample">
        <Sparkles size={15} /> หน้าตัวอย่างตามแบบที่เสนอ · ยังไม่ได้ต่อ GA4 / Search Console / Ahrefs ตัวเลขทั้งหมดในหน้านี้เป็นตัวอย่าง · ป้ายบนการ์ดบอกว่าตัวเลขชุดนั้นจะมาจากเครื่องมือไหน
      </p>
      <div className="website-head">
        <LogoPicker items={SITES} value={site} onChange={setSite} label="เว็บไซต์" size="lg" />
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
              min=""
              max={last}
              label={`${thDay(range.from)} – ${thDay(range.to)}`}
              onPick={(a, b) => {
                setCustomFrom(a);
                setCustomTo(b);
                setRangeId("custom");
              }}
            />
          </div>
        </div>
        <span className="website-range">เทียบช่วงก่อนหน้า</span>
      </div>

      <div className="website-kpis">
        {KPIS.map((k) => (
          <div key={k.label} className="website-kpi">
            <span className="website-kpi-label">
              {k.icon} {k.label}
              <Src from={k.src} />
            </span>
            <b>{k.value}</b>
            <i className={k.up ? "up" : "down"}>{k.change}</i>
            <Sparkline points={sampleLine(range.from, range.to, k.base, k.trend, k.seed)} color={k.color} label={k.label} format={short} fromZero={false} />
          </div>
        ))}
      </div>

      <div className="website-grid g2">
        <div className="website-card">
          <h3>
            Views แยกตามประเภทเนื้อหา <Src from={["GA4"]} />
          </h3>
          {TYPES.map(([k, v]) => (
            <div key={k} className="website-bar">
              <span>{k}</span>
              <em style={{ width: `${(v / TYPES[0][1]) * 100}%` }} />
              <b>{v}%</b>
            </div>
          ))}
        </div>
        <div className="website-card">
          <h3>
            <Search size={15} /> Top keyword <Src from={["Search Console"]} />
          </h3>
          <table>
            <thead>
              <tr>
                <th>คำค้น</th>
                <th className="num">คลิก</th>
                <th className="num">อันดับ</th>
              </tr>
            </thead>
            <tbody>
              {KEYWORDS.map(([a, b, c]) => (
                <tr key={a}>
                  <td>{a}</td>
                  <td className="num">{b}</td>
                  <td className="num">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="website-grid g3">
        <div className="website-card">
          <h3>
            <MousePointerClick size={15} /> Top page <Src from={["GA4"]} />
          </h3>
          <table>
            <thead>
              <tr>
                <th>หน้า</th>
                <th className="num">ผู้ใช้</th>
                <th className="num">มาจาก</th>
              </tr>
            </thead>
            <tbody>
              {PAGES.map(([a, b, , d]) => (
                <tr key={a}>
                  <td>{a}</td>
                  <td className="num">{b}</td>
                  <td className="num">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="website-card">
          <h3>
            <Bot size={15} /> AI answer <Src from={["Ahrefs"]} />
          </h3>
          <p className="website-muted">AI พูดถึงเราใน % ของคำตอบ</p>
          {AI.map(([k, v]) => (
            <div key={k} className="website-bar ai">
              <span>{k}</span>
              <em style={{ width: `${(v / AI[0][1]) * 100}%` }} />
              <b>{v}%</b>
            </div>
          ))}
        </div>
        <div className="website-card">
          <h3>
            <Gauge size={15} /> Site health <Src from={["PageSpeed", "Search Console", "Uptime"]} />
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
          <Sparkles size={15} /> Generative AI report · พ.ย. 2569 <Src from={["GA4", "Ahrefs"]} />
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
