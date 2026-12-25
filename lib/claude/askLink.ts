// "ถาม Claude": the question typed in the dashboard, opened as a new chat in the Claude
// app. The link only fills the box; the person reads it and presses send there.
//
// Relative imports only: tests run this file directly with Node.
import { programList } from "../dashboard/programFilter.ts";

export interface AskFilters {
  /** The รายการ filter value ("ALL", one name, or several). */
  program: string;
  platform: string;
  vdoType: string;
  topicType: string;
  search: string;
  startDate: string;
  endDate: string;
}

/** The Claude app cuts a longer text off (support.claude.com, "Open Claude Desktop with a link"). */
export const MAX_LINK_TEXT = 14000;

/** The dashboard's filters in words; "" when nothing is filtered. */
export function filterText(f: AskFilters | null): string {
  if (!f) return "";
  const out: string[] = [];
  const programs = programList(f.program);
  if (programs?.length) out.push(`รายการ: ${programs.join(", ")}`);
  const add = (label: string, v: string) => v && v !== "ALL" && out.push(`${label}: ${v}`);
  add("แพลตฟอร์ม", f.platform);
  add("ประเภทวิดีโอ", f.vdoType);
  add("ประเภทเนื้อหา", f.topicType);
  add("คำค้น", f.search.trim());
  if (f.startDate || f.endDate) out.push(`วันที่ลงคลิป: ${f.startDate || "เริ่มต้น"} ถึง ${f.endDate || "ล่าสุด"}`);
  return out.join("\n");
}

export function buildPrompt(question: string, filters: AskFilters | null): string {
  const scope = filterText(filters);
  return [
    question.trim(),
    scope && `ขอบเขตจาก dashboard (ถ้าคำถามระบุไว้ต่างจากนี้ ให้ยึดตามคำถาม)\n${scope}`,
    "ใช้ข้อมูลจากตัวเชื่อม TERO Dashboard เท่านั้น ถ้าเรียกใช้ไม่ได้หรือไม่มีข้อมูลให้บอกตรง ๆ และบอกช่วงวันที่ วันของข้อมูล และวิธีนับในคำตอบ",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The link that opens the Claude app, or null when the text is too long for it. */
export function claudeLink(prompt: string): string | null {
  const q = encodeURIComponent(prompt);
  return q.length > MAX_LINK_TEXT ? null : `claude://claude.ai/new?q=${q}`;
}
