import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRowsWithDeduplication } from "../lib/dashboard/normalize.ts";
import { tvLines, tvProgramValue, tvReportRows, tvTrendPoints, tvRating } from "../lib/dashboard/tvReport.ts";

const row = (Date, Program, Channel, [t, b, u, bu, r]) => ({
  Date, Program, Channel, Platform: "TV", Topic: "x", TV_Rating_Total: t, "TV_Rating_15+BKK": b, "TV_Rating_15+URBAN": u, "TV_Rating_15+BKK&URBAN": bu, "TV_Rating_15+RURAL": r, TV_Audience_Total: t * 700000,
});
const A = "ถกไม่เถียง";
const B = "เงินทองของจริง";
const rows = normalizeRowsWithDeduplication([
  row("2026-11-30", A, "One31", [0.2, 0.3, 0.4, 0.35, 0.1]),
  row("2026-11-30", A, "GMM25", [0.1, 0.5, 0, 0.2, 0.05]),
  row("2026-12-01", A, "One31", [0.4, 0.5, 0.6, 0.55, 0.3]),
  row("2026-12-01", A, "GMM25", [0, 0, 0, 0, 0]),
  row("2026-12-01", B, "One31", [0.3, 0.1, 0.2, 0.15, 0.4]),
]);

test("GMM25 keeps its own area ratings beside One31's", () => {
  const r = rows.find((x) => x.date === "2026-11-30");
  assert.deepEqual([r.ratingBkk, r.gmmBkk, r.gmmUrban, r.gmmBkkUrban, r.gmmRural], [0.3, 0.5, 0, 0.2, 0.05]);
  assert.equal(rows.find((x) => x.program === B).gmmBkk, null);
});

test("averages count an area's 0, but not an episode without a nationwide rating", () => {
  const [one, gmm] = tvLines(rows, [A]);
  assert.equal(one.episodes, 2);
  assert.ok(Math.abs(one.areas.bkk - 0.4) < 1e-9);
  assert.deepEqual([gmm.episodes, gmm.areas.total, gmm.areas.urban], [1, 0.1, 0]);
  assert.equal(tvRating(rows.find((x) => x.date === "2026-12-01" && x.program === A), "GMM25", "bkk"), null);
  assert.equal(tvLines(rows, [B])[1].areas.total, null);
});

test("range, order and trend by area", () => {
  assert.deepEqual(tvReportRows(rows, [A, B], "2026-12-01", "2026-12-31").map((r) => r.program), [A, B]);
  assert.deepEqual(tvTrendPoints(rows, [A], "bkk", "month"), [
    { date: "2026-11", [`${A} · One31`]: 0.3, [`${A} · GMM25`]: 0.5 },
    { date: "2026-12", [`${A} · One31`]: 0.5 },
  ]);
});

test("the TV page keeps only the shows on TV from the shared รายการ choice", () => {
  assert.equal(tvProgramValue("ALL"), "ALL");
  assert.equal(tvProgramValue("NONE"), "NONE");
  assert.equal(tvProgramValue(`Kidsfun|${A}`), A);
  assert.equal(tvProgramValue("Kidsfun"), "ALL");
});
