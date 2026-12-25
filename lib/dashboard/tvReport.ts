// TV Rating page: the two shows on air, each on One31 and GMM25, by viewing area.
// Ratings are the workbook's own figures, only averaged. Areas are shown as ratings
// only: the workbook's audience is rating × 700,000 for every area alike, so an area's
// "people" would exceed the whole country's.
//
// Relative imports only: tests run this file directly with Node.
import type { RecordRow } from "./types.ts";
import { PROGRAM_NONE, programList, programMatches } from "./programFilter.ts";
import { grainKey, type TvGrain } from "./tvTrend.ts";

export const TV_PROGRAMS = ["ถกไม่เถียง", "เงินทองของจริง"] as const;
export const TV_CHANNELS = ["One31", "GMM25"] as const;
export type TvChannel = (typeof TV_CHANNELS)[number];

/**
 * The shared รายการ choice as the TV page uses it: only the shows on TV. A choice without any
 * of them (e.g. Kidsfun, picked on another page) reads as both shows; the shared choice itself stays.
 */
export function tvProgramValue(value: string): string {
  const list = programList(value);
  if (!list) return "ALL";
  if (!list.length) return PROGRAM_NONE;
  return TV_PROGRAMS.filter((p) => programMatches(value, p)).join("|") || "ALL";
}

export const TV_AREAS = [
  { id: "total", label: "ทั่วประเทศ", short: "ทั่วประเทศ" },
  { id: "bkk", label: "กรุงเทพฯ", short: "กทม." },
  { id: "urban", label: "หัวเมือง", short: "หัวเมือง" },
  { id: "bkkUrban", label: "กรุงเทพฯ + หัวเมือง", short: "กทม.+หัวเมือง" },
  { id: "rural", label: "ชนบท", short: "ชนบท" },
] as const;
export type TvArea = (typeof TV_AREAS)[number]["id"];

const FIELD = {
  One31: { total: "ratingTotal", bkk: "ratingBkk", urban: "ratingUrban", bkkUrban: "ratingBkkUrban", rural: "ratingRural" },
  GMM25: { total: "gmmRating", bkk: "gmmBkk", urban: "gmmUrban", bkkUrban: "gmmBkkUrban", rural: "gmmRural" },
} as const;

/**
 * An episode's rating; null when it has none on this channel. A 0 in an area is a real
 * 0 (too few viewers there) as long as the episode has a nationwide rating.
 */
export function tvRating(r: RecordRow, channel: TvChannel, area: TvArea): number | null {
  if (!(r[FIELD[channel].total] > 0)) return null;
  const v = r[FIELD[channel][area]];
  return v === null || v === undefined ? null : v;
}

export const tvAudienceOf = (r: RecordRow, channel: TvChannel) => (channel === "One31" ? r.audienceTotal : r.gmmAudience);

/** The two shows' episodes in the range that have a rating on either channel, newest first. */
export function tvReportRows(rows: RecordRow[], programs: readonly string[], start: string, end: string): RecordRow[] {
  return rows
    .filter((r) => r.platform === "TV" && programs.includes(r.program) && (!start || r.date >= start) && (!end || r.date <= end) && (r.ratingTotal > 0 || r.gmmRating > 0))
    .sort((a, b) => b.date.localeCompare(a.date) || TV_PROGRAMS.indexOf(a.program as never) - TV_PROGRAMS.indexOf(b.program as never));
}

const mean = (list: number[]) => (list.length ? list.reduce((a, v) => a + v, 0) / list.length : null);

export interface TvLine {
  program: string;
  channel: TvChannel;
  episodes: number;
  /** Average rating per area; null = the area has no figures. */
  areas: Record<TvArea, number | null>;
  /** Average nationwide audience per episode, as in the workbook. */
  audience: number | null;
  best: RecordRow | null;
}

/** One line per show and channel. */
export function tvLines(rows: RecordRow[], programs: readonly string[]): TvLine[] {
  return programs.flatMap((program) =>
    TV_CHANNELS.map((channel) => {
      const list = rows.filter((r) => r.program === program && tvRating(r, channel, "total") !== null);
      const areas = Object.fromEntries(TV_AREAS.map((a) => [a.id, mean(list.map((r) => tvRating(r, channel, a.id)).filter((v): v is number => v !== null))])) as TvLine["areas"];
      const best = list.reduce<RecordRow | null>((b, r) => (!b || tvRating(r, channel, "total")! > tvRating(b, channel, "total")! ? r : b), null);
      return { program, channel, episodes: list.length, areas, audience: mean(list.map((r) => tvAudienceOf(r, channel)).filter((v) => v > 0)), best };
    }),
  );
}

export const tvSeriesKey = (program: string, channel: TvChannel) => `${program} · ${channel}`;

/** Average rating of one area per day, month or year: a key per show and channel, missing where it didn't air. */
export function tvTrendPoints(rows: RecordRow[], programs: readonly string[], area: TvArea, grain: TvGrain): Record<string, number | string>[] {
  const m = new Map<string, Map<string, number[]>>();
  for (const r of rows) {
    if (!programs.includes(r.program)) continue;
    for (const channel of TV_CHANNELS) {
      const v = tvRating(r, channel, area);
      if (v === null) continue;
      const at = grainKey(r.date, grain);
      const point = m.get(at) || new Map<string, number[]>();
      const key = tvSeriesKey(r.program, channel);
      point.set(key, [...(point.get(key) || []), v]);
      m.set(at, point);
    }
  }
  return [...m]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, point]) => ({ date, ...Object.fromEntries([...point].map(([k, l]) => [k, Math.round(mean(l)! * 1000) / 1000])) }));
}
