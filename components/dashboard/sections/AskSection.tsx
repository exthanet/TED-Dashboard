"use client";
// ค้นหา: type a question in Thai, get the number, how it was worked out, a table and the clips
// counted. Reading the question: lib/dashboard/ask.ts · working it out: lib/dashboard/askAnswer.ts.
// Everything runs in the browser on the dashboard's own rows. No revenue here.
import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, List, MessageSquareText, Search, X } from "lucide-react";
import { isLocal } from "@/components/dashboard/sections/AskClaude";
import { ClipDetailPanel } from "@/components/dashboard/sections/ClipDetailPanel";
import { recordDownload } from "@/lib/auth/activity";
import { buildPrompt, claudeLink } from "@/lib/claude/askLink";
import { addDays, parseAsk, type Ask, type AskContext, type AskGroup, type AskMetric, type AskPeriod, type AskStat } from "@/lib/dashboard/ask";
import { answerAsk, askTvPrograms, GROUP_LABEL, METRIC_LABEL, periodLabel, STAT_LABEL, type AnswerTable, type CompetitorInput, type Fmt } from "@/lib/dashboard/askAnswer";
import { PLATFORM_COLORS } from "@/lib/dashboard/constants";
import { num } from "@/lib/dashboard/format";
import { TV_PROGRAMS } from "@/lib/dashboard/tvReport";
import type { RecordRow } from "@/lib/dashboard/types";
import { track } from "@/lib/loadingBar";
import { loadTvCompetitors } from "@/lib/tvCompetitorData";

const EXAMPLES = ["10 คลิปวิวสูงสุดสัปดาห์นี้", "เทียบยอดวิวเดือนนี้กับเดือนที่แล้ว", "รายการไหน engagement สูงสุดเดือนนี้", "มีกี่คลิปที่วิวเกิน 1 ล้านปีนี้", "ลงคลิปวันไหนดีที่สุด", "เรตติ้งถกไม่เถียงเดือนนี้", "คู่แข่งถกไม่เถียงเดือนนี้"];

const REFUSE: Record<string, string> = {
  why: "หน้านี้ตอบเป็นตัวเลขได้ แต่ตอบว่า “ทำไม” หรือ “ควรทำอะไร” ไม่ได้ ลองถามเป็นตัวเลขก่อน เช่น “เทียบยอดวิวเดือนนี้กับเดือนที่แล้ว แยกแพลตฟอร์ม”",
  revenue: "หน้านี้ไม่ตอบเรื่องรายได้ เพราะเป็นข้อมูลที่จำกัดสิทธิ์ ดูได้ที่เมนู รายได้ ถ้ามีสิทธิ์",
  followers: "ยอดผู้ติดตามยังถามในหน้านี้ไม่ได้ ดูได้ที่เมนู ผู้ติดตาม",
  website: "ข้อมูลเว็บไซต์ยังถามในหน้านี้ไม่ได้ ดูได้ที่เมนู เว็บไซต์",
  impression: "ระบบไม่มียอด impression หรือ reach แยกให้ มีเฉพาะยอดวิว",
  watch: "เวลาดูและ retention ยังถามในหน้านี้ไม่ได้ มีเฉพาะของ YouTube ที่เมนู YouTube Deep Dive",
  empty: "พิมพ์คำถามก่อน เช่น “10 คลิปวิวสูงสุดสัปดาห์นี้”",
};

const show = (v: string | number | null, f: Fmt) => {
  if (v === null || v === "") return v === null ? "–" : "";
  if (typeof v === "string") return f === "date" ? thDate(v) : v;
  if (f === "rating") return v.toFixed(3);
  if (f === "pct") return `${v.toFixed(2)}%`;
  if (f === "change") return `${v > 0 ? "▲" : v < 0 ? "▼" : ""} ${Math.abs(v).toFixed(1)}%`;
  if (f === "dec") return new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
  return num(Math.round(v));
};
const thDate = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" }).format(new Date(`${iso}T00:00:00Z`));
const thaiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
const GROUPS = Object.keys(GROUP_LABEL) as AskGroup[];
const METRICS = Object.keys(METRIC_LABEL) as AskMetric[];
const STATS = Object.keys(STAT_LABEL) as AskStat[];
const PLATFORMS = ["YouTube", "TikTok", "Facebook", "Instagram"];
const STEP = 20;

interface Props {
  rows: RecordRow[];
  programs: string[];
  latestDate: string;
  /** Permission "download". */
  canDownload?: boolean;
}

/** One thing understood from the question, changed by picking another value. */
function Pill({ label, value, options, onChange, fromFilter }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void; fromFilter?: boolean }) {
  return (
    <label className={`ask-pill ${fromFilter ? "from-filter" : ""}`} title={fromFilter ? "ไม่ได้บอกในคำถาม จึงใช้ค่าเริ่มต้น" : undefined}>
      <span>{label}{fromFilter ? " (ค่าเริ่มต้น)" : ""}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function ResultTable({ t }: { t: AnswerTable }) {
  return (
    <article className="growth-table">
      <h3>{t.title}</h3>
      {t.rows.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {t.columns.map((c, i) => (
                  <th key={i} className={c.fmt === "text" || c.fmt === "date" ? "" : "num"}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, i) => (
                <tr key={i} className={t.total && i === t.rows.length - 1 ? "acc-total" : ""}>
                  {r.map((v, j) => {
                    const f = t.columns[j].fmt;
                    const tone = f === "change" && typeof v === "number" ? (v > 0 ? "up" : v < 0 ? "down" : "") : "";
                    return (
                      <td key={j} className={`${f === "text" || f === "date" ? "" : "num"} ${tone}`}>
                        {show(v, f)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="audience-note">ไม่มีข้อมูลในช่วงนี้</p>
      )}
      {t.note && <p className="audience-note">{t.note}</p>}
    </article>
  );
}

export function AskSection({ rows, programs, latestDate, canDownload = true }: Props) {
  const [text, setText] = useState("");
  const [question, setQuestion] = useState("");
  /** What the person changed on the pills. */
  const [edits, setEdits] = useState<Partial<Ask>>({});
  const [clipsOpen, setClipsOpen] = useState(false);
  const [clipCount, setClipCount] = useState(STEP);
  const [opened, setOpened] = useState<RecordRow | null>(null);
  const [sources, setSources] = useState<CompetitorInput[] | null>(null);
  const [sourceError, setSourceError] = useState("");

  const today = thaiToday();
  const topicTypes = useMemo(() => [...new Set(rows.map((r) => r.topicType))].filter(Boolean), [rows]);
  // What the question doesn't say: every show, the last 28 days. The dashboard's filters aren't used here.
  const yesterday = addDays(today, -1);
  const from = addDays(yesterday, -27);
  const ctx = useMemo<AskContext>(() => ({ today, programs, topicTypes, filterPrograms: [], filterStart: from, filterEnd: yesterday }), [today, programs, topicTypes, from, yesterday]);
  const read = useMemo(() => (question ? parseAsk(question, ctx) : null), [question, ctx]);
  const asked = read && "ask" in read ? read.ask : null;
  const ask = useMemo<Ask | null>(
    () => (asked ? { ...asked, ...edits, fromFilter: { program: asked.fromFilter.program && !edits.programs, period: asked.fromFilter.period && !edits.periods } } : null),
    [asked, edits],
  );
  const needSources = ask?.kind === "competitor";
  useEffect(() => {
    if (!needSources || sources) return;
    track(loadTvCompetitors())
      .then(setSources)
      .catch((e) => setSourceError(String(e?.message || e)));
  }, [needSources, sources]);
  const waiting = needSources && !sources;
  const answer = useMemo(() => (ask && !waiting ? answerAsk(rows, ask, sources || []) : null), [rows, ask, waiting, sources]);
  const run = (q: string) => {
    setText(q);
    setQuestion(q.trim());
    setEdits({});
    setClipsOpen(false);
    setClipCount(STEP);
  };
  const edit = (e: Partial<Ask>) => {
    setEdits((old) => ({ ...old, ...e }));
    setClipCount(STEP);
  };

  const month = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(month, -1);
  const to = (start: string): AskPeriod => ({ start, end: start > yesterday ? today : yesterday });
  const presets: [string, AskPeriod][] = [
    ["7 วันล่าสุด", to(addDays(yesterday, -6))],
    ["28 วันล่าสุด", { start: from, end: yesterday }],
    ["เดือนนี้", to(month)],
    ["เดือนที่แล้ว", { start: `${lastMonthEnd.slice(0, 7)}-01`, end: lastMonthEnd }],
    ["ปีนี้", to(`${today.slice(0, 4)}-01-01`)],
  ];
  const key = (p: AskPeriod[]) => p.map((x) => `${x.start}|${x.end}`).join(" ");
  const online = ask?.kind === "online";
  const tvShows = ask && !online ? askTvPrograms(ask) : null;
  const programValue = ask ? (online ? ask.programs : tvShows?.length === TV_PROGRAMS.length ? [] : tvShows || ask.programs).join("|") : "";
  const programOptions = online ? programs : [...TV_PROGRAMS];
  const askPrompt = question ? buildPrompt(question, { program: "ALL", platform: "ALL", vdoType: "ALL", topicType: "ALL", search: "", startDate: from, endDate: yesterday }) : "";
  const link = askPrompt ? claudeLink(askPrompt) : null;

  function downloadCsv() {
    if (!answer) return;
    const cell = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines: unknown[][] = [["คำถาม", question]];
    for (const c of answer.cards) lines.push([c.label, c.value, c.how]);
    for (const t of answer.tables) lines.push([], [t.title], t.columns.map((c) => c.label), ...t.rows);
    if (answer.clips.length) {
      lines.push([], ["Date", "Platform", "Channel", "Program", "Topic", "Views", "Likes", "Comments", "Shares", "Engagement", "URL"]);
      for (const r of answer.clips) lines.push([r.date, r.platform, r.channel, r.program, r.topic, r.views, r.likes, r.comments, r.shares, r.engagement, r.url]);
    }
    const blob = new Blob(["\uFEFF" + lines.map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ask-${question.replace(/[^\p{L}\p{M}\p{N}]+/gu, "_").slice(0, 60)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    recordDownload("csv-ask", a.download, answer.clips.length);
  }

  const claude = isLocal() && link && (
    <a className="ask-act" href={link}>
      <MessageSquareText size={15} /> ถามต่อใน Claude
    </a>
  );
  const clipsShown = !!answer && answer.clips.length > 0 && (answer.clipsFirst || clipsOpen);

  return (
    <section className="ask-page">
      {opened && <ClipDetailPanel clip={opened} allRows={rows} latestDate={latestDate} onClose={() => setOpened(null)} />}
      <form
        className="ask-box"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          run(text);
        }}
      >
        <Search aria-hidden="true" />
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label="พิมพ์คำถาม" placeholder="พิมพ์ถาม เช่น Off Script Off Record เดือนนี้ engagement ต่อคลิป แยกแพลตฟอร์ม" enterKeyHint="search" />
        {text && (
          <button type="button" className="ask-clear" onClick={() => run("")} aria-label="ล้างคำถาม">
            <X size={16} />
          </button>
        )}
        <button type="submit">ถาม</button>
      </form>
      <div className="ask-try">
        <span>ลองถาม</span>
        {EXAMPLES.map((x) => (
          <button key={x} type="button" onClick={() => run(x)}>
            {x}
          </button>
        ))}
      </div>

      {!question && (
        <p className="ask-help">
          ถามได้เรื่องยอดของคลิปออนไลน์ (วิว engagement ไลก์ คอมเมนต์ แชร์) และเรตติ้ง TV · คำนวณยอดรวม เฉลี่ยต่อคลิปหรือต่อวัน ค่ากลาง สัดส่วน และเทียบสองช่วง · หาคลิปจากคำ ใช้ “พูดถึง…” หรือใส่เครื่องหมายคำพูด
          · ถ้าไม่บอกรายการหรือวันที่ จะใช้ทุกรายการ 28 วันล่าสุด
        </p>
      )}

      {read && "refuse" in read && (
        <div className="ask-card">
          <p>{read.refuse === "date" ? `อ่านวันที่ไม่ได้: ${read.text}` : REFUSE[read.refuse]}</p>
          {read.refuse === "why" && claude && <div className="ask-acts">{claude}</div>}
        </div>
      )}

      {ask && (
        <div className="ask-card">
          <small>ระบบเข้าใจว่า (กดเพื่อแก้)</small>
          <div className="ask-pills">
            <Pill
              label="รายการ"
              fromFilter={ask.fromFilter.program}
              value={programValue}
              onChange={(v) => edit({ programs: v ? v.split("|") : [] })}
              options={[["", online ? "ทุกรายการ" : "ทั้ง 2 รายการ"], ...(programValue && !programOptions.includes(programValue) ? [[programValue, programValue.split("|").join(" + ")] as [string, string]] : []), ...programOptions.map((p) => [p, p] as [string, string])]}
            />
            <Pill
              label="ช่วงวันที่"
              fromFilter={ask.fromFilter.period}
              value={key(ask.periods)}
              onChange={(v) => edit({ periods: v.split(" ").map((x) => ({ start: x.split("|")[0], end: x.split("|")[1] })) })}
              options={[
                [key(ask.periods), ask.periods.map(periodLabel).join(" เทียบ ")],
                ...(asked && key(asked.periods) !== key(ask.periods) ? [[key(asked.periods), `ตามคำถาม: ${asked.periods.map(periodLabel).join(" เทียบ ")}`] as [string, string]] : []),
                ...presets.filter(([, p]) => key([p]) !== key(ask.periods)).map(([n, p]) => [key([p]), `${n} (${periodLabel(p)})`] as [string, string]),
              ].filter(([v], i, a) => a.findIndex(([w]) => w === v) === i) as [string, string][]}
            />
            {online && (
              <Pill
                label="แพลตฟอร์ม"
                value={ask.platforms.join("|")}
                onChange={(v) => edit({ platforms: v ? v.split("|") : [] })}
                options={[["", "ทุกแพลตฟอร์ม"], ...(ask.platforms.length > 1 ? [[ask.platforms.join("|"), ask.platforms.join(" + ")] as [string, string]] : []), ...PLATFORMS.map((p) => [p, p] as [string, string])]}
              />
            )}
            {online && (
              <Pill
                label={ask.list ? "เรียงตาม" : "ตัวเลข"}
                value={ask.metrics.join("|")}
                onChange={(v) => edit({ metrics: v.split("|") as AskMetric[], ...(v === "er" || v === "posts" ? { stat: "total" as AskStat } : {}) })}
                options={[...(ask.metrics.length > 1 ? [[ask.metrics.join("|"), ask.metrics.map((m) => METRIC_LABEL[m]).join(", ")] as [string, string]] : []), ...METRICS.filter((m) => !ask.list || m !== "posts").map((m) => [m, METRIC_LABEL[m]] as [string, string])]}
              />
            )}
            {online && !ask.list && ask.metrics[0] !== "er" && (
              <Pill label="คิดเป็น" value={ask.stat} onChange={(v) => edit({ stat: v as AskStat })} options={STATS.filter((s) => ask.metrics[0] !== "posts" || (s !== "perPost" && s !== "median")).map((s) => [s, STAT_LABEL[s]])} />
            )}
            {ask.kind !== "competitor" && (online || !ask.list) && (
              <Pill
                label="แยกตาม"
                value={ask.groups.join("|")}
                onChange={(v) => edit({ groups: v ? (v.split("|") as AskGroup[]) : [] })}
                options={[["", "ไม่แยก"], ...(ask.groups.length > 1 ? [[ask.groups.join("|"), ask.groups.map((g) => GROUP_LABEL[g]).join(" + ")] as [string, string]] : []), ...GROUPS.filter((g) => online || ["month", "week", "day", "weekday"].includes(g)).map((g) => [g, GROUP_LABEL[g]] as [string, string])]}
              />
            )}
            {ask.terms.length > 0 && (
              <span className="ask-pill">
                <span>มีคำว่า</span>
                {ask.terms.join(" หรือ ")}
                <button type="button" onClick={() => edit({ terms: [] })} aria-label="ไม่ใช้คำค้นนี้">
                  <X size={13} />
                </button>
              </span>
            )}
            {[...ask.vdoTypes.map((v) => ["vdoTypes", v]), ...ask.topicTypes.map((v) => ["topicTypes", v])].map(([k, v]) => (
              <span key={v} className="ask-pill">
                <span>เฉพาะ</span>
                {v}
                <button type="button" onClick={() => edit({ [k]: (ask[k as "vdoTypes" | "topicTypes"] as string[]).filter((x) => x !== v) })} aria-label={`ไม่จำกัด ${v}`}>
                  <X size={13} />
                </button>
              </span>
            ))}
            {ask.bound && (
              <span className="ask-pill">
                <span>เฉพาะคลิปที่{METRIC_LABEL[ask.bound.metric]}</span>
                {[ask.bound.min !== undefined && `ตั้งแต่ ${num(ask.bound.min)}`, ask.bound.max !== undefined && `ไม่เกิน ${num(ask.bound.max)}`].filter(Boolean).join(" ")}
                <button type="button" onClick={() => edit({ bound: null })} aria-label="ไม่จำกัดตัวเลข">
                  <X size={13} />
                </button>
              </span>
            )}
          </div>
          {ask.unused.length > 0 && !edits.unused && (
            <p className="ask-unused">
              ไม่เข้าใจคำว่า {ask.unused.map((w) => `“${w}”`).join(" ")} จึงไม่ได้ใช้
              {online && (
                <button type="button" onClick={() => edit({ terms: [...ask.terms, ask.unused.join(" ")], unused: [] })}>
                  หาคลิปที่มีคำนี้
                </button>
              )}
            </p>
          )}
        </div>
      )}

      {waiting && <p className="ask-help">{sourceError ? `โหลดข้อมูลคู่แข่งไม่สำเร็จ: ${sourceError}` : "กำลังโหลดข้อมูลคู่แข่ง…"}</p>}

      {ask && !online && !tvShows && <div className="ask-card"><p>{ask.programs.join(", ")} ไม่ได้ออกอากาศทางทีวี มีเรตติ้งเฉพาะ {TV_PROGRAMS.join(" และ ")}</p></div>}

      {answer && ask && (online || tvShows) && (
        <div className="ask-card ask-answer" aria-live="polite">
          {!answer.matched ? (
            <p>
              ไม่พบข้อมูลที่ตรงกับคำถามในช่วงนี้
            </p>
          ) : (
            <>
              {answer.cards.length > 0 && (
                <div className="ask-nums">
                  {answer.cards.map((c) => (
                    <div key={c.label}>
                      <span>{c.label}</span>
                      <strong>{show(c.value, c.fmt)}</strong>
                      {typeof c.change === "number" && <b className={c.change >= 0 ? "up" : "down"}>{show(c.change, "change")}</b>}
                      <small>{c.how}</small>
                    </div>
                  ))}
                </div>
              )}
              {answer.line && <p className="ask-line">{answer.line}</p>}
              {answer.tables.map((t) => (
                <ResultTable key={t.title} t={t} />
              ))}
              <div className="ask-acts">
                {answer.clips.length > 0 && !answer.clipsFirst && (
                  <button type="button" className="ask-act" aria-expanded={clipsOpen} onClick={() => setClipsOpen((v) => !v)}>
                    <List size={15} /> {clipsOpen ? "ซ่อนคลิป" : `ดูคลิปที่นับ (${num(answer.matched)})`}
                  </button>
                )}
                {canDownload && (
                  <button type="button" className="ask-act" onClick={downloadCsv}>
                    <Download size={15} /> CSV
                  </button>
                )}
                {claude}
              </div>
              {clipsShown && (
                <article className="growth-table ask-clips">
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>คลิป</th>
                          <th>แพลตฟอร์ม</th>
                          <th>วันที่ลง</th>
                          <th className="num">วิว</th>
                          <th className="num">Engagement</th>
                          <th className="num">ER</th>
                        </tr>
                      </thead>
                      <tbody>
                        {answer.clips.slice(0, answer.clipsFirst ? undefined : clipCount).map((r, i) => (
                          <tr key={`${r.url}-${i}`}>
                            <td>
                              <button type="button" className="clip-open" onClick={() => setOpened(r)} title={r.topic}>
                                {r.topic || "ไม่ระบุประเด็น"}
                              </button>
                              {r.url && (
                                <a href={r.url} target="_blank" rel="noreferrer" aria-label="เปิดคลิป">
                                  <ExternalLink size={12} />
                                </a>
                              )}
                              <small>{r.program}</small>
                            </td>
                            <td>
                              <b style={{ color: PLATFORM_COLORS[r.platform] || "#475569" }}>{r.platform}</b>
                            </td>
                            <td>{thDate(r.date)}</td>
                            <td className="num">{num(r.views)}</td>
                            <td className="num">{num(r.engagement)}</td>
                            <td className="num">{r.views ? `${((r.engagement / r.views) * 100).toFixed(2)}%` : "–"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!answer.clipsFirst && clipCount < answer.clips.length && (
                    <button type="button" className="ask-act" onClick={() => setClipCount((n) => n + STEP)}>
                      แสดงเพิ่ม
                    </button>
                  )}
                  {!answer.clipsFirst && answer.matched > answer.clips.length && <p className="audience-note">แสดงได้สูงสุด {num(answer.clips.length)} คลิปแรกจาก {num(answer.matched)} คลิปที่นับ</p>}
                </article>
              )}
              {answer.notes.map((n) => (
                <p key={n} className="audience-note">
                  {n}
                </p>
              ))}
            </>
          )}
        </div>
      )}
    </section>
  );
}
