"use client";
// TV Rating: a page of its own for the two shows on air (ถกไม่เถียง, เงินทองของจริง), each on
// One31 and GMM25: nationwide and by viewing area, the trend, ถกไม่เถียง's competitors and
// every episode. Numbers from lib/dashboard/tvReport.ts (the TV workbook, only averaged).
import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Empty } from "@/components/dashboard/shared/Empty";
import { TvCompetitorChart } from "@/components/dashboard/sections/TvCompetitorChart";
import { dateLabel, num } from "@/lib/dashboard/format";
import { programMatches } from "@/lib/dashboard/programFilter";
import { TV_AREAS, TV_CHANNELS, TV_PROGRAMS, tvAudienceOf, tvLines, tvRating, tvReportRows, tvSeriesKey, tvTrendPoints, type TvArea, type TvChannel } from "@/lib/dashboard/tvReport";
import { autoGrain, grainLabel } from "@/lib/dashboard/tvTrend";
import type { RecordRow } from "@/lib/dashboard/types";

const COLOR: Record<TvChannel, string> = { One31: "#0757e8", GMM25: "#f59e0b" };
/** The show with fixed competitors in the workbook. */
const WITH_COMPETITORS = "ถกไม่เถียง";
const PAGE = 15;
const score = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v.toFixed(3));
const thaiDay = (iso: string) =>
  iso ? new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" }).format(new Date(`${iso}T00:00:00Z`)) : "";
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** `program`, `startDate`, `endDate`: the dashboard's own filters (lib/dashboard/pageFilters.ts). */
export function TvRatingPage({ rows, program, startDate, endDate }: { rows: RecordRow[]; program: string; startDate: string; endDate: string }) {
  const all = useMemo(() => tvReportRows(rows, TV_PROGRAMS, "", ""), [rows]);
  const first = all[all.length - 1]?.date || "";
  const [area, setArea] = useState<TvArea>("total");
  const [page, setPage] = useState(1);

  const programs = useMemo<readonly string[]>(() => TV_PROGRAMS.filter((p) => programMatches(program, p)), [program]);
  const range = useMemo(() => ({ start: startDate, end: endDate }), [startDate, endDate]);
  const [grain, setGrain] = useState<"day" | "month">("month");
  useEffect(() => setGrain(autoGrain(range.start, range.end) === "day" ? "day" : "month"), [range]);
  useEffect(() => setPage(1), [range, programs]);

  const shown = useMemo(() => tvReportRows(all, programs, range.start, range.end), [all, programs, range]);
  const lines = useMemo(() => tvLines(shown, programs), [shown, programs]);
  // The same number of days just before, only when the data covers all of them.
  const before = useMemo(() => {
    if (!range.start || !range.end) return null;
    const days = Math.round((Date.parse(range.end) - Date.parse(range.start)) / 86400000) + 1;
    const start = addDays(range.start, -days);
    if (!first || start < first) return null;
    return { start, end: addDays(range.start, -1), lines: tvLines(tvReportRows(all, programs, start, addDays(range.start, -1)), programs) };
  }, [all, programs, range, first]);
  const points = useMemo(() => tvTrendPoints(shown, programs, area, grain), [shown, programs, area, grain]);
  // Areas on one scale for both shows, so the bars compare.
  const max = Math.max(0.001, ...lines.flatMap((l) => TV_AREAS.map((a) => l.areas[a.id] || 0)));
  const areaLabel = TV_AREAS.find((a) => a.id === area)!.label;
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));

  if (!all.length) return <Empty text="ยังไม่มีข้อมูล TV Rating" />;

  if (!programs.length)
    return <Empty text={`ยังไม่ได้เลือกรายการ · เลือก ${TV_PROGRAMS.join(" หรือ ")} ที่ตัวกรองรายการด้านบน`} />;

  return (
    <section className="tv-page">
      <div className="tv-page-head">
        <div>
          <h2>TV Rating</h2>
          <p>
            คนดูอายุ 15 ปีขึ้นไป · {programs.map((p) => `${p}ถึง ${thaiDay(all.find((r) => r.program === p)?.date || "") || "–"}`).join(" · ")}
          </p>
        </div>
      </div>

      <div className="tv-page-cards">
        {lines.map((l, i) => {
          const was = before?.lines[i].areas.total;
          const now = l.areas.total;
          const change = was && now !== null ? (now - was) / was : null;
          return (
            <article key={tvSeriesKey(l.program, l.channel)} style={{ borderTopColor: COLOR[l.channel] }}>
              <span>
                {l.program} · {l.channel}
              </span>
              <strong>{score(now)}</strong>
              <small>เรตติ้งเฉลี่ยทั่วประเทศ · {num(l.episodes)} เทป</small>
              {change !== null && (
                <small className={change >= 0 ? "up" : "down"}>
                  {change >= 0 ? "▲" : "▼"} {Math.abs(change * 100).toFixed(1)}% จากช่วงก่อนหน้า
                </small>
              )}
              <small>{l.audience === null ? "ไม่มีข้อมูลผู้ชม" : `ผู้ชมเฉลี่ย ${num(Math.round(l.audience))} คน/เทป`}</small>
              {l.best && (
                <small title={l.best.topic}>
                  สูงสุด {score(tvRating(l.best, l.channel, "total"))} · {thaiDay(l.best.date)}
                </small>
              )}
            </article>
          );
        })}
      </div>
      {before && <p className="tv-page-note">ช่วงก่อนหน้า = {thaiDay(before.start)} – {thaiDay(before.end)}</p>}

      <div className="tv-page-areas">
        {programs.map((p) => (
          <article key={p} className="panel">
            <h3>{p} แยกพื้นที่คนดู</h3>
            <div className="tv-page-legend" aria-hidden="true">
              {TV_CHANNELS.map((c) => (
                <span key={c}>
                  <i style={{ background: COLOR[c] }} /> {c}
                </span>
              ))}
            </div>
            {TV_AREAS.map((a) => (
              <div key={a.id} className="tv-area">
                <span>{a.label}</span>
                <div>
                  {lines
                    .filter((l) => l.program === p)
                    .map((l) => (
                      <div key={l.channel} className="tv-area-bar" title={`${l.channel} ${a.label}`}>
                        <span>
                          <i style={{ width: `${((l.areas[a.id] || 0) / max) * 100}%`, background: COLOR[l.channel] }} />
                        </span>
                        <b aria-label={`${l.channel} ${score(l.areas[a.id])}`}>{score(l.areas[a.id])}</b>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </article>
        ))}
      </div>
      <p className="tv-page-note">“กรุงเทพฯ + หัวเมือง” เป็นค่ารวมของสองพื้นที่จากไฟล์ TV จึงไม่ต้องบวกเพิ่ม · แสดงแยกพื้นที่เฉพาะเรตติ้ง เพราะจำนวนคนในไฟล์คิดจากเรตติ้ง × 700,000 เท่ากันทุกพื้นที่</p>

      <article className="panel">
        <div className="panel-head">
          <div>
            <h2>แนวโน้มเรตติ้ง · {areaLabel}</h2>
            <p>{grain === "day" ? "รายวันที่ออกอากาศ" : "เฉลี่ยต่อเทปในแต่ละเดือน"}{programs.length > 1 && " · เส้นทึบ = ถกไม่เถียง · เส้นประ = เงินทองของจริง"}</p>
          </div>
          <div className="ranking-controls">
            <div className="segmented">
              {TV_AREAS.map((a) => (
                <button key={a.id} type="button" className={area === a.id ? "active" : ""} aria-pressed={area === a.id} onClick={() => setArea(a.id)}>
                  {a.short}
                </button>
              ))}
            </div>
            <div className="segmented">
              {(["day", "month"] as const).map((g) => (
                <button key={g} type="button" className={grain === g ? "active" : ""} aria-pressed={grain === g} onClick={() => setGrain(g)}>
                  {g === "day" ? "รายวัน" : "รายเดือน"}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="chart-lg">
          {points.length ? (
            <ResponsiveContainer>
              <LineChart data={points}>
                <CartesianGrid vertical={false} stroke="#e8edf5" />
                <XAxis dataKey="date" tickFormatter={(v) => (grain === "day" ? dateLabel(String(v)) : grainLabel(String(v), "month"))} tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis tickFormatter={(v) => Number(v).toFixed(2)} tick={{ fontSize: 11 }} width={44} />
                <Tooltip formatter={(v) => Number(v).toFixed(3)} labelFormatter={(v) => (grain === "day" ? thaiDay(String(v)) : grainLabel(String(v), "month"))} />
                <Legend />
                {programs.flatMap((p) =>
                  TV_CHANNELS.map((c) => (
                    <Line
                      key={tvSeriesKey(p, c)}
                      type="monotone"
                      dataKey={tvSeriesKey(p, c)}
                      stroke={COLOR[c]}
                      strokeWidth={2.4}
                      strokeDasharray={p === WITH_COMPETITORS ? undefined : "6 4"}
                      dot={points.length === 1}
                      connectNulls
                      isAnimationActive={false}
                    />
                  )),
                )}
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <Empty text="ไม่มีเทปในช่วงที่เลือก" />
          )}
        </div>
      </article>

      {programs.includes(WITH_COMPETITORS) ? (
        <TvCompetitorChart rows={all} program={WITH_COMPETITORS} startDate={range.start} endDate={range.end} grain={grain} />
      ) : (
        <article className="panel">
          <h3>คู่แข่ง TV</h3>
          <p className="tv-page-note">{programs[0]}ไม่ได้กำหนดคู่แข่งไว้ในไฟล์ TV</p>
        </article>
      )}

      <article className="panel">
        <div className="panel-head">
          <div>
            <h2>เรตติ้งรายเทป</h2>
            <p>{shown.length ? `${num(shown.length)} เทป · เรียงจากวันล่าสุด` : "ไม่มีเทปในช่วงที่เลือก"}</p>
          </div>
        </div>
        {shown.length > 0 && (
          <>
            <div className="table-scroll">
              <table className="tv-page-table">
                <thead>
                  <tr>
                    <th rowSpan={2}>วันที่</th>
                    <th rowSpan={2}>ประเด็น / รายการ</th>
                    {TV_CHANNELS.map((c) => (
                      <th key={c} colSpan={TV_AREAS.length + 1} className="group">
                        <i style={{ background: COLOR[c] }} /> {c}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {TV_CHANNELS.flatMap((c) => [
                      ...TV_AREAS.map((a) => (
                        <th key={`${c}-${a.id}`} className={`num${a.id === "total" ? " start" : ""}`}>
                          {a.short}
                        </th>
                      )),
                      <th key={`${c}-aud`} className="num" title="ผู้ชมทั่วประเทศ">
                        ผู้ชม
                      </th>,
                    ])}
                  </tr>
                </thead>
                <tbody>
                  {shown.slice((page - 1) * PAGE, page * PAGE).map((r) => (
                    <tr key={`${r.date}-${r.program}`}>
                      <td className="day">{thaiDay(r.date)}</td>
                      <td className="topic">
                        <b title={r.topic}>{r.topic || "–"}</b>
                        <span>{r.program}</span>
                      </td>
                      {TV_CHANNELS.flatMap((c) => [
                        ...TV_AREAS.map((a) => (
                          <td key={`${c}-${a.id}`} className={`num${a.id === "total" ? " start strong" : ""}`}>
                            {score(tvRating(r, c, a.id))}
                          </td>
                        )),
                        <td key={`${c}-aud`} className="num">
                          {tvRating(r, c, "total") !== null && tvAudienceOf(r, c) > 0 ? num(tvAudienceOf(r, c)) : "–"}
                        </td>,
                      ])}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="tv-page-pager">
                <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  ก่อนหน้า
                </button>
                <span>
                  หน้า {page} / {pages}
                </span>
                <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                  ถัดไป
                </button>
              </div>
            )}
          </>
        )}
      </article>
    </section>
  );
}
