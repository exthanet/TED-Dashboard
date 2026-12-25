"use client";
// ถาม Claude: a report the dashboard doesn't have. Opens the Claude app with the question
// and the current filters filled in; the numbers come from the connector on this PC
// (docs/claude-connector.md), so the button shows only when the site runs on this PC.
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, ExternalLink, MessageSquareText, X } from "lucide-react";
import { buildPrompt, claudeLink, filterText, type AskFilters } from "@/lib/claude/askLink";

const EXAMPLES = [
  "ขอตาราง views, engagement และ engagement ต่อคลิป แยกแพลตฟอร์มและรายเดือน",
  "10 คลิปที่ engagement สูงสุด มีอะไรเหมือนกัน",
  "เทียบช่วงนี้กับช่วงก่อนหน้าที่ยาวเท่ากัน อะไรดีขึ้น อะไรแย่ลง",
  "ลงคลิปวันไหนและเวลาไหนได้ผลดีที่สุด",
];

/** The connector is on this PC, so the link is offered only when the site runs here too. */
export const isLocal = () => !!(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV;

export function AskClaude({ filters }: { filters: AskFilters | null }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [useFilters, setUseFilters] = useState(true);
  const [copied, setCopied] = useState("");
  const scope = filterText(filters);
  const prompt = useMemo(() => buildPrompt(question, useFilters ? filters : null), [question, useFilters, filters]);
  const link = useMemo(() => claudeLink(prompt), [prompt]);
  if (!isLocal()) return null;
  const ready = !!question.trim() && !!link;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied("คัดลอกแล้ว");
    } catch {
      setCopied("คัดลอกไม่สำเร็จ");
    }
    window.setTimeout(() => setCopied(""), 2500);
  };

  return (
    <>
      <button type="button" className="ask-claude-btn" onClick={() => setOpen(true)}>
        <MessageSquareText /> ถาม Claude
      </button>
      {/* On the body: inside the page toolbar the menu could cover it. */}
      {open && createPortal(
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <section
            className="source-modal ask-claude"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ask-claude-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          >
            <button type="button" className="close" onClick={() => setOpen(false)} aria-label="ปิด">
              <X />
            </button>
            <h2 id="ask-claude-title">ถาม Claude</h2>
            <p>ขอรายงานที่ไม่มีใน dashboard ได้ พิมพ์สิ่งที่อยากรู้ แล้วไปต่อในแอป Claude</p>
            <label>
              <span>อยากได้รายงานอะไร</span>
              <textarea autoFocus rows={4} maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} />
            </label>
            <div className="ask-examples">
              {EXAMPLES.map((x) => (
                <button key={x} type="button" onClick={() => setQuestion(x)}>
                  {x}
                </button>
              ))}
            </div>
            {scope && (
              <label className="ask-scope">
                <input type="checkbox" checked={useFilters} onChange={(e) => setUseFilters(e.target.checked)} />
                <div>
                  <b>ใช้ตัวกรองที่เลือกอยู่</b>
                  <small>{scope}</small>
                </div>
              </label>
            )}
            <div className="ask-actions">
              <button type="button" className="ask-copy" disabled={!question.trim()} onClick={copy}>
                {copied === "คัดลอกแล้ว" ? <Check /> : <Copy />} {copied || "คัดลอกคำถาม"}
              </button>
              <a className="ask-go" href={ready && link ? link : undefined} aria-disabled={!ready}>
                <ExternalLink /> เปิดในแอป Claude
              </a>
            </div>
            <small>
              {link ? "Claude จะเปิดแชตใหม่พร้อมคำถาม กดส่งเองอีกครั้ง ต้องติดตั้งตัวเชื่อม TERO Dashboard ในเครื่องก่อน" : "ข้อความยาวเกินกว่าจะส่งผ่านลิงก์ ให้คัดลอกไปวางใน Claude แทน"}
            </small>
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
