// Telegram alerts: every sync run (data-sync.yml → scripts/notify-telegram.mjs)
// and a failed local backup (scripts/backup-local.mjs). Plain text, no markup,
// so titles with any characters are safe. A Telegram problem never fails a run.
//
// The bot token and chat id come from GitHub Secrets (TELEGRAM_BOT_TOKEN,
// TELEGRAM_CHAT_ID) or, on the office PC, .secrets/telegram.json. The token is
// never printed: errors carry Telegram's description only.
import type { RunReport } from "./syncWriter.ts";

export interface TelegramTarget {
  token: string;
  chatId: string;
}

/** Send one message. Returns "" when sent, otherwise why not. */
export async function sendTelegram(target: TelegramTarget, text: string, fetcher: typeof fetch = fetch): Promise<string> {
  try {
    const res = await fetcher(`https://api.telegram.org/bot${target.token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: target.chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    return res.ok && body.ok ? "" : `Telegram ${res.status}: ${body.description || "ส่งไม่สำเร็จ"}`;
  } catch (e) {
    return `Telegram: ${e instanceof Error ? e.name : "error"}`;
  }
}

const n = (v: unknown) => Number(v || 0).toLocaleString("en-US");
const minutes = (sec: number) => (sec < 90 ? `${sec} วินาที` : `${Math.round(sec / 60)} นาที`);
/** Bangkok date and time, e.g. "9 ต.ค. 05:42". */
export function bangkokTime(iso: string): string {
  const d = new Date(Date.parse(iso) + 7 * 3600000);
  if (Number.isNaN(d.getTime())) return "";
  const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

const FROM: Record<string, string> = { link: "ลิงก์ SharePoint", sharepoint: "Microsoft Graph", upload: "ไฟล์ที่อัปโหลด", file: "ไฟล์ในเครื่อง" };
const dayTh = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}` : iso);

/**
 * The TV line of the message: new episodes (air days), updated, latest day with a
 * rating, waiting and where it was read from; null when the run had no TV source.
 */
export function tvLine(report: Partial<RunReport>): string | null {
  const sources = report.tvSources || [];
  if (!sources.length) return null;
  const tv = report.tv;
  const days = [...new Set(tv?.inserted || [])].sort().map(dayTh);
  const pending = Math.max(0, ...sources.map((s) => s.pending || 0));
  const skipped = sources.flatMap((s) => s.skipped || []);
  const from = [...new Set(sources.filter((s) => s.ok && s.from).map((s) => FROM[s.from!] || s.from!))].join(" / ");
  const parts = [
    days.length ? `ใหม่ ${days.join(", ")}` : "ไม่มีเทปใหม่",
    tv?.updated ? `อัปเดต ${n(tv.updated)} เทป` : "",
    tv?.latest ? `ล่าสุดมี rating ${dayTh(tv.latest)}` : "",
    pending ? `รอ rating ${n(pending)}` : "",
    skipped.length ? `⚠️ ข้าม ${n(skipped.length)} เทปที่ตัวเลขผิด (${skipped.slice(0, 3).join(" · ")}${skipped.length > 3 ? " …" : ""}) ให้แก้ในไฟล์` : "",
    from ? `จาก${from}` : "",
  ].filter(Boolean);
  // Programs named from their clips: the newest day's name and clip count, and rows to check.
  const named = (tv?.named || []).map((n) => `
📺 ${n.program} ${dayTh(n.date)}: ${n.topic ? n.topic.slice(0, 60) : "ยังไม่มีชื่อตอน"}${n.clips ? ` · ${n.clips}` : ""}`).join("");
  const stuck = sources.reduce((a, s) => a + (s.problems?.length || 0), 0);
  return `📺 TV: ${parts.join(" · ")}${named}${stuck ? `
⚠️ TV ติด ${stuck} แถว (ดูสถานะการ Sync)` : ""}`;
}

/**
 * The message for one sync job. `report` = this job's run report (null when the
 * job stopped before writing one). `jobStatus` = GitHub's job.status.
 */
export function syncMessage(
  report: Partial<RunReport> | null,
  opts: { jobStatus: string; runUrl: string; mode?: string },
): string {
  const link = opts.runUrl ? `\n${opts.runUrl}` : "";
  const test = opts.mode === "test-run" ? " (ตรวจอย่างเดียว ไม่เขียน)" : "";
  const timings = report?.timings || [];
  const total = timings.reduce((a, t) => a + (t.sec || 0), 0);
  const slowest = [...timings].sort((a, b) => b.sec - a.sec).slice(0, 2).map((t) => `${t.step} ${minutes(t.sec)}`).join(", ");
  const time = total ? ` · ${minutes(total)}${slowest ? ` (นานสุด: ${slowest})` : ""}` : "";
  const when = report?.startedAt ? bangkokTime(report.startedAt) : "";
  const t = report?.totals || {};

  if (opts.jobStatus === "cancelled") {
    const written = report?.status === "success" ? "\nเขียนข้อมูลเสร็จแล้วก่อนถูกหยุด ข้อมูลใน dashboard เป็นของรอบนี้" : "\nยังไม่ได้เขียนข้อมูล dashboard ยังเป็นข้อมูลรอบก่อน";
    return `⚠️ Data sync เกินเวลา ถูกหยุด${test}${when ? ` · ${when}` : ""}${written}${link}`;
  }
  // A test run writes no report: the job's own outcome is the result.
  if (opts.mode === "test-run") {
    return opts.jobStatus === "success" ? `🧪 Data sync test-run ผ่านการตรวจ (ไม่ได้เขียนข้อมูล)${link}` : `⚠️ Data sync test-run ไม่ผ่าน (ไม่ได้เขียนข้อมูล)${link}`;
  }
  if (!report) {
    return `⚠️ Data sync ไม่สำเร็จ${test} ก่อนบันทึกรายงาน (ข้อมูลเดิมไม่ถูกแตะ)${link}`;
  }
  if (report.status === "success" && opts.jobStatus === "success") {
    const tvText = tvLine(report);
    const tv = tvText ? `
${tvText}` : "";
    const problems = Object.entries(report.platforms || {}).filter(([, p]) => p && !p.ok).map(([k]) => k);
    const integrations = [
      ...Object.entries(report.integrations || {}).filter(([, s]) => s && !s.ok).map(([k]) => k),
      ...(report.tvSources || []).filter((s) => !s.ok || s.error).map((s) => `TV ${s.name}`),
    ];
    const warn = [...problems, ...integrations].length ? `\nควรดู: ${[...problems, ...integrations].join(", ")}` : "";
    // A lost sign-in never fixes itself: say so plainly, once, instead of a name in "ควรดู".
    const relogin = Object.entries(report.integrations || {}).find(([, s]) => s && !s.ok && /ล็อกอินใหม่/.test(s.error || ""));
    const signIn = relogin ? `\n⚠️ ${relogin[0]}: ${relogin[1].error}` : "";
    return `✅ Data sync ${when}${test}\nอัปเดต ${n(t.updated)} · ใหม่ ${n(t.inserted)} · รวม ${n(t.rowsAfter)} แถว${time}${tv}${warn}${signIn}${link}`;
  }
  const why = report.message || (report.status === "blocked" ? "ไม่ผ่านการตรวจ จึงไม่ได้เขียนข้อมูล" : "ไม่สำเร็จ");
  return `⚠️ Data sync ${report.status === "blocked" ? "ไม่ผ่านการตรวจ" : "ไม่สำเร็จ"}${test}${when ? ` · ${when}` : ""}\n${why}${time}${link}`;
}
