"use client";
// เว็บไซต์ → Site health, SEO and AEO, laid out like Ahrefs' own overview: a strip of metrics, then
// the Site Audit issues. Numbers are Ahrefs' (lib/integrations/ahrefsCollect.ts), read once a week.
import { useEffect, useState } from "react";
import { compact, num } from "@/lib/dashboard/format";
import { loadAhrefs } from "@/lib/websiteData";
import type { AhrefsData, AhrefsIssue, AhrefsPoint } from "@/lib/integrations/ahrefsCollect";

const AEO = "AI Discoverability";
const FILTERS = [
  { id: "all", label: "ทั้งหมด", of: () => true },
  { id: "Error", label: "Error", of: (i: AhrefsIssue) => i.importance === "Error" },
  { id: "Warning", label: "Warning", of: (i: AhrefsIssue) => i.importance === "Warning" },
  { id: "Notice", label: "Notice", of: (i: AhrefsIssue) => i.importance === "Notice" },
  { id: "aeo", label: "AEO (AI อ่านเว็บ)", of: (i: AhrefsIssue) => i.category === AEO },
] as const;
const PAGE = 10;

/** What an issue means in Thai; Ahrefs' own name is shown under it. */
const THAI: Record<string, string> = {
  "Orphan page (has no incoming internal links)": "ไม่มีหน้าอื่นในเว็บลิงก์มาหา",
  "Non-canonical page in sitemap": "sitemap มีหน้าที่ไม่ใช่หน้าหลัก (canonical)",
  "Canonical points to redirect": "canonical ชี้ไปหน้าที่ redirect",
  "Page has links to broken page": "มีลิงก์ไปหน้าที่เสีย",
  "Image file size too large": "ไฟล์รูปใหญ่เกินไป",
  "Image broken": "รูปเสีย",
  "Page has broken image": "หน้ามีรูปเสีย",
  "404 page": "หน้า 404",
  "4XX page": "หน้าเปิดไม่ได้ (4XX)",
  "Multiple title tags": "มี title มากกว่า 1 อัน",
  "Slow page": "หน้าโหลดช้า",
  "Page has links to redirect": "มีลิงก์ไปหน้าที่ redirect",
  "Meta description tag missing or empty": "ไม่มี meta description",
  "Meta description too long": "meta description ยาวเกินไป",
  "Meta description too short": "meta description สั้นเกินไป",
  "Open Graph tags incomplete": "ข้อมูลตอนแชร์ลงโซเชียล (Open Graph) ไม่ครบ",
  "Open Graph URL not matching canonical": "ลิงก์ตอนแชร์ไม่ตรงกับหน้าหลัก",
  "H1 tag missing or empty": "ไม่มีหัวข้อหลัก (H1)",
  "Multiple H1 tags": "มี H1 มากกว่า 1 อัน",
  "Title too long": "title ยาวเกินไป",
  "Title too short": "title สั้นเกินไป",
  "3XX redirect": "หน้าที่ redirect",
  "Noindex page": "หน้าที่ตั้งไม่ให้ Google เก็บ",
  "HTTPS/HTTP mixed content": "หน้า HTTPS เรียกไฟล์แบบ HTTP",
  "HTTPS page links to HTTP image": "หน้า HTTPS ใช้รูปแบบ HTTP",
  "Missing alt text": "รูปไม่มีคำอธิบาย (alt)",
  "Indexable page not in sitemap": "หน้าที่ควรอยู่ใน sitemap แต่ไม่มี",
  "Page has only one dofollow incoming internal link": "มีลิงก์ในเว็บมาหาแค่ 1 ลิงก์",
  "External 3XX redirect": "ลิงก์ออกไปเว็บอื่นที่ redirect",
  "External 4XX": "ลิงก์ออกไปหน้าที่เปิดไม่ได้",
  "Slow server response for AI crawlers": "เซิร์ฟเวอร์ตอบบอทของ AI ช้า",
  "Changed pages not submitted to IndexNow": "แก้หน้าแล้วไม่ได้แจ้ง IndexNow",
  "Date modified missing or not updated after content change": "ไม่มีวันที่แก้ไข หรือไม่อัปเดตหลังแก้เนื้อหา",
  "Page not cited in AI answers": "หน้าที่ยังไม่ถูก AI อ้างอิง",
  "Article page missing Article schema": "หน้าบทความไม่มี Article schema",
  "Product page missing Product schema": "หน้าสินค้าไม่มี Product schema",
};

const day = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit" }).format(new Date(iso));

function Ring({ value, color, label }: { value: number; color: string; label: string }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ah-ring" viewBox="0 0 76 76" role="img" aria-label={`${label} ${value} จาก 100`}>
      <circle cx="38" cy="38" r={r} fill="none" stroke="#eceef2" strokeWidth="8" />
      <circle cx="38" cy="38" r={r} fill="none" stroke={color} strokeWidth="8" strokeDasharray={`${(c * Math.min(100, value)) / 100} ${c}`} transform="rotate(-90 38 38)" />
      <text x="38" y="44.5" textAnchor="middle">
        {num(value)}
      </text>
    </svg>
  );
}
function Delta({ now, was }: { now: number; was: number | null | undefined }) {
  if (was === null || was === undefined || now === was) return null;
  return <i className={now > was ? "up" : "down"}>{`${now > was ? "+" : "−"}${num(Math.abs(now - was))}`}</i>;
}

export function AhrefsPanel({ site }: { site: { id: string; name: string } }) {
  const [data, setData] = useState<AhrefsData | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [page, setPage] = useState(1);
  useEffect(() => {
    let live = true;
    setData(null);
    loadAhrefs(site.id).then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [site.id]);
  if (!data) return null;

  const was: AhrefsPoint | undefined = data.history.filter((h) => h.date < data.date).at(-1);
  const health = data.audit?.health ?? 0;
  const list = data.issues.filter(FILTERS.find((f) => f.id === filter)!.of);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const at = Math.min(page, pages);
  const rows = list.slice((at - 1) * PAGE, at * PAGE);
  const most = Math.max(1, ...data.ai.platforms.map((p) => p.responses));

  return (
    <div className="ah" aria-label={`Site health, SEO และ AEO ของ ${site.name}`}>
      <div className="ah-head">
        <b>{site.name}</b>
        <span>Site health · SEO · AEO</span>
        <span className="ah-src">ข้อมูลจาก Ahrefs · ดึงเมื่อ {day(data.date)} · อัปเดตสัปดาห์ละครั้ง</span>
      </div>

      <div className="ah-strip">
        <section>
          <h4>Site health</h4>
          {data.audit ? (
            <>
              <div className="ah-ring-row">
                <Ring value={health} color={health >= 80 ? "#17a34a" : health >= 50 ? "#ff8800" : "#e5383b"} label="Health Score" />
                <div>
                  <span className="ah-label">
                    Health Score <Delta now={health} was={was?.health} />
                  </span>
                  <small>ตรวจเมื่อ {day(data.audit.crawledAt)}</small>
                  <small>{num(data.audit.urls)} URL</small>
                </div>
              </div>
              <dl className="ah-lines">
                <div><dt><u className="ah-dot Error" />URL ที่มี Error</dt><dd>{num(data.audit.errors)}</dd></div>
                <div><dt><u className="ah-dot Warning" />URL ที่มี Warning</dt><dd>{num(data.audit.warnings)}</dd></div>
                <div><dt><u className="ah-dot Notice" />URL ที่มี Notice</dt><dd>{num(data.audit.notices)}</dd></div>
              </dl>
              <small className="ah-note">คะแนนหักเฉพาะ URL ที่มี Error · 1 URL มีได้หลายระดับ</small>
            </>
          ) : (
            <small>ยังไม่มีผลตรวจ Site Audit</small>
          )}
        </section>

        <section>
          <h4>SEO</h4>
          <div className="ah-ring-row">
            <Ring value={data.dr} color="#ff8800" label="Domain Rating" />
            <div>
              <span className="ah-label">
                Domain Rating <Delta now={data.dr} was={was?.dr} />
              </span>
              <small>ความแข็งแรงของลิงก์จากเว็บอื่น เต็ม 100</small>
            </div>
          </div>
          <dl className="ah-lines">
            <div><dt>คำที่ติดอันดับ Google</dt><dd className="big">{num(data.keywords)} <Delta now={data.keywords} was={was?.keywords} /></dd></div>
            <div><dt>ติด Top 3</dt><dd>{num(data.keywordsTop3)}</dd></div>
            <div><dt>คนเข้าจาก Google ต่อเดือน (ประมาณ)</dt><dd>{num(data.traffic)}</dd></div>
          </dl>
          <small className="ah-note">Ahrefs นับเฉพาะคำในฐานข้อมูลของ Ahrefs คลิกจริงดูที่การ์ด &quot;คลิกจาก Google&quot;</small>
        </section>

        <section>
          <h4>AEO</h4>
          <span className="ah-label">คำตอบของ AI ที่มีเว็บเรา</span>
          <p className="ah-big">
            {num(data.ai.total)} <Delta now={data.ai.total} was={was?.ai} />
            <small>จาก {num(data.ai.pages)} หน้า</small>
          </p>
          <div className="ah-ai">
            {data.ai.platforms.map((p) => (
              <div key={p.name}>
                <span>{p.name}</span>
                <em><i style={{ width: `${(p.responses / most) * 100}%` }} /></em>
                <b>{num(p.responses)}</b>
              </div>
            ))}
          </div>
          <small className="ah-note">นับทุกคำตอบที่ AI พบเว็บเรา แม้ไม่ได้ใส่ลิงก์อ้างอิงในคำตอบ</small>
        </section>
      </div>

      {data.issues.length > 0 && (
        <div className="ah-issues">
          <div className="ah-tabs" role="group" aria-label="กรองปัญหา">
            <b>ปัญหาที่พบ</b>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                className={filter === f.id ? "on" : ""}
                onClick={() => {
                  setFilter(f.id);
                  setPage(1);
                }}
              >
                {f.label} <span>{num(data.issues.filter(f.of).length)}</span>
              </button>
            ))}
          </div>
          <table>
            <thead>
              <tr>
                <th>ปัญหา</th>
                <th className="ah-cat">หมวด</th>
                <th className="num">URL</th>
                <th className="num" title="เทียบกับการตรวจครั้งก่อน">เปลี่ยน</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.name + i.importance + i.indexable}>
                  <td>
                    <u className={`ah-dot ${i.importance}`} title={i.importance} />
                    <span className="ah-issue">
                      {THAI[i.name] || i.name}
                      {!i.indexable && " (หน้าที่ไม่อยู่ใน Google)"}
                      <small>{i.importance}{THAI[i.name] ? ` · ${i.name}` : ""}</small>
                    </span>
                  </td>
                  <td className="ah-cat">{i.category === AEO ? "AEO" : i.category}</td>
                  <td className="num ah-blue">{num(i.urls)}</td>
                  {/* More pages with a problem is worse: red. */}
                  <td className={`num ${i.change ? (i.change > 0 ? "worse" : "better") : ""}`}>{i.change ? `${i.change > 0 ? "+" : "−"}${compact(Math.abs(i.change))}` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pages > 1 && (
            <div className="pagination website-pager">
              <span>
                {num((at - 1) * PAGE + 1)}–{num(Math.min(at * PAGE, list.length))} จาก {num(list.length)} ปัญหา
              </span>
              <button type="button" onClick={() => setPage(at - 1)} disabled={at === 1}>
                ก่อนหน้า
              </button>
              <b>
                {at} / {pages}
              </b>
              <button type="button" onClick={() => setPage(at + 1)} disabled={at === pages}>
                ถัดไป
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
