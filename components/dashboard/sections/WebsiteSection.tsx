"use client";
// เว็บไซต์: the website report as designed (proposal "ศูนย์รวม traffic ออนไลน์"). GA4 and Search
// Console are not connected yet, so every number here is a sample and the page says so.
// The layout, picker and cards are the real ones the connected page will use.
import { useState } from "react";
import { Bot, Eye, Gauge, Globe2, MousePointerClick, Search, Sparkles } from "lucide-react";
import { LogoPicker, type LogoPickerItem } from "@/components/dashboard/shared/LogoPicker";
import { Sparkline } from "@/components/dashboard/shared/Sparkline";

const SITES: LogoPickerItem[] = [
  { id: "all", label: "ทุกเว็บ", sub: "3 เว็บไซต์", logo: <b>ALL</b>, color: "#64748b" },
  { id: "tero", label: "terodigital.com", sub: "TERO Digital", logo: <b>TD</b>, color: "#e0262b" },
  { id: "shows", label: "เว็บรายการ", sub: "ถกไม่เถียง · เงินทองของจริง", logo: <b>ถก</b>, color: "#2563eb" },
  { id: "hitz", label: "hitz.co.th", sub: "HITZ Thailand", logo: <b>HZ</b>, color: "#7c3aed" },
];

const series = (base: number[]) => base.map((value, i) => ({ date: `2026-11-${String(19 + i).padStart(2, "0")}`, value }));
const KPIS = [
  { label: "Total views", value: "1.42M", change: "▲ 6.4%", up: true, icon: <Eye size={15} />, color: "#e0262b", points: series([30, 34, 31, 38, 36, 41, 39, 44, 42, 47]) },
  { label: "Sessions", value: "689K", change: "▲ 5.1%", up: true, icon: <Globe2 size={15} />, color: "#2563eb", points: series([52, 55, 50, 58, 57, 61, 60, 63, 62, 66]) },
  { label: "คลิกจาก Google", value: "96.4K", change: "▼ 3.4%", up: false, icon: <Search size={15} />, color: "#138a3e", points: series([14, 13, 15, 13, 12, 13, 12, 11, 12, 11]) },
  { label: "คลิกจาก AI", value: "3.1K", change: "▲ 41%", up: true, icon: <Bot size={15} />, color: "#7c3aed", points: series([5, 6, 6, 8, 9, 10, 12, 13, 15, 17]) },
];
const TYPES: [string, number][] = [["ข่าว", 44], ["รายการ", 27], ["การเงิน", 15], ["วิดีโอ / Live", 9], ["อื่น ๆ", 5]];
const KEYWORDS: [string, string, string][] = [["ข่าวการเมืองวันนี้", "8.1K", "3.2"], ["ถกไม่เถียง ล่าสุด", "5.4K", "1.4"], ["เงินทองของจริง", "2.9K", "2.1"], ["ทิน โชคกมลกิจ", "2.2K", "1.8"]];
const PAGES: [string, string, string, string][] = [["/news/การเมือง-…", "38.2K", "2:41", "Google"], ["/thok-mai-thiang/ep-…", "21.7K", "4:05", "Facebook"], ["/money/ลงทุน-…", "12.9K", "3:12", "LINE"], ["/live", "9.4K", "6:30", "Direct"]];
const AI: [string, number][] = [["ChatGPT", 38], ["Gemini", 26], ["Perplexity", 21], ["Copilot", 9]];
const HEALTH: [string, string, string][] = [["86", "คะแนนความเร็ว", "Core Web Vitals"], ["12", "หน้าที่ index ไม่ได้", "Search Console"], ["99.9%", "ออนไลน์", "30 วัน"]];
const CITED: [string, string, string][] = [["/money/ภาษี-…", "18", "640"], ["/news/ราคาทอง-…", "14", "410"], ["/thok-mai-thiang/…", "9", "220"]];

export function WebsiteSection() {
  const [site, setSite] = useState("all");
  return (
    <section className="panel full website-report" id="website">
      <p className="website-sample">
        <Sparkles size={15} /> หน้าตัวอย่างตามแบบที่เสนอ · ยังไม่ได้ต่อ GA4 / Search Console / Ahrefs ตัวเลขทั้งหมดในหน้านี้เป็นตัวอย่าง
      </p>
      <div className="website-head">
        <LogoPicker items={SITES} value={site} onChange={setSite} label="เว็บไซต์" size="lg" />
        <span className="website-range">19 พ.ย. – 28 พ.ย. 2569 · เทียบช่วงก่อนหน้า</span>
      </div>

      <div className="website-kpis">
        {KPIS.map((k) => (
          <div key={k.label} className="website-kpi">
            <span className="website-kpi-label">
              {k.icon} {k.label}
            </span>
            <b>{k.value}</b>
            <i className={k.up ? "up" : "down"}>{k.change}</i>
            <Sparkline points={k.points} color={k.color} label={k.label} format={(v) => String(Math.round(v))} />
          </div>
        ))}
      </div>

      <div className="website-grid g2">
        <div className="website-card">
          <h3>Views แยกตามประเภทเนื้อหา</h3>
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
            <Search size={15} /> Top keyword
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
            <MousePointerClick size={15} /> Top page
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
            <Bot size={15} /> AI answer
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
            <Gauge size={15} /> Site health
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
          <Sparkles size={15} /> Generative AI report · พ.ย. 2569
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
