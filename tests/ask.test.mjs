import test from "node:test";
import assert from "node:assert/strict";
import { parseAsk } from "../lib/dashboard/ask.ts";
import { answerAsk } from "../lib/dashboard/askAnswer.ts";
import { normalizeRowsWithDeduplication } from "../lib/dashboard/normalize.ts";

const A = "ถกไม่เถียง";
const K = "Kidsfun";
const O = "Off Script Off Record";
const ctx = { today: "2026-12-25", programs: [A, K, O, "เงินทองของจริง", "BetterTrade 2026"], topicTypes: ["ข่าวการเมือง"], filterPrograms: [A], filterStart: "2026-11-27", filterEnd: "2026-12-24" };
const ask = (q, more) => {
  const r = parseAsk(q, { ...ctx, ...more });
  assert.ok(r.ask, `${q}: ${JSON.stringify(r)}`);
  return r.ask;
};
const days = (q, more) => ask(q, more).periods.map((p) => `${p.start}..${p.end}`);

test("the drafted question", () => {
  const a = ask("Off Script Off Record เดือนนี้ engagement ต่อคลิป แยกแพลตฟอร์ม");
  assert.deepEqual([a.programs, a.metrics, a.stat, a.groups, a.unused, a.fromFilter], [[O], ["engagement"], "perPost", ["platform"], [], { program: false, period: false }]);
  assert.deepEqual(a.periods, [{ start: "2026-12-01", end: "2026-12-24" }]);
});

test("dates in Thai", () => {
  assert.deepEqual(days("วิววันที่ 1–22 ธ.ค. 2026"), ["2026-12-01..2026-12-22"]);
  assert.deepEqual(days("วิว 30 พ.ย. ถึง 5 ธ.ค. 69"), ["2026-11-30..2026-12-05"]);
  assert.deepEqual(days("วิว 20 ธ.ค. ถึง 5 ม.ค.", { today: "2027-01-10" }), ["2026-12-20..2027-01-05"]);
  assert.deepEqual(days("วิว พ.ย. กับ ธ.ค. 2568"), ["2025-11-01..2025-11-30", "2025-12-01..2025-12-31"]);
  assert.deepEqual(days("วิว 7 วันล่าสุด"), ["2026-12-18..2026-12-24"]);
  assert.deepEqual(days("วิวสัปดาห์นี้"), ["2026-12-21..2026-12-24"]);
  assert.deepEqual(days("วิวไตรมาส 3"), ["2026-07-01..2026-09-30"]);
  assert.deepEqual(days("วิวเดือนนี้", { today: "2026-12-01" }), ["2026-12-01..2026-12-01"]);
  assert.deepEqual(days("วิว BetterTrade 2026"), ["2026-11-27..2026-12-24"]);
  assert.equal(parseAsk("วิววันที่ 31 พ.ย.", ctx).refuse, "date");
});

test("two periods are compared, earlier first", () => {
  assert.deepEqual(days("ยอดวิวเดือนนี้เทียบเดือนที่แล้ว"), ["2026-11-01..2026-11-30", "2026-12-01..2026-12-24"]);
  assert.deepEqual(days("ธ.ค. เทียบปีที่แล้ว"), ["2025-12-01..2025-12-24", "2026-12-01..2026-12-24"]);
  assert.deepEqual(days("วิวเพิ่มขึ้นหรือลดลงจากช่วงก่อนหน้า"), ["2026-10-30..2026-11-26", "2026-11-27..2026-12-24"]);
});

test("keywords keep words that look like numbers' names, and end where the next part starts", () => {
  assert.deepEqual(ask("คลิปที่พูดถึงทองคำเดือนนี้ได้กี่วิว").terms, ["ทองคำ"]);
  assert.deepEqual(ask("คลิปเรื่องแชร์ลูกโซ่ปีนี้").terms, ["แชร์ลูกโซ่"]);
  assert.deepEqual(ask("buddydean, บัดดี้ดีน").terms, ["buddydean", "บัดดี้ดีน"]);
});

test("limits, lists, thresholds and shares", () => {
  const top = ask("10 คลิปวิวสูงสุดสัปดาห์นี้");
  assert.deepEqual([top.list, top.limit, top.sort], [true, 10, "best"]);
  const many = ask("มีกี่คลิปที่วิวเกิน 1.5 ล้านปีนี้");
  assert.deepEqual([many.list, many.metrics[0], many.bound], [false, "posts", { metric: "views", min: 1500000 }]);
  const shows = ask("5 รายการที่ engagement สูงสุด เดือนนี้");
  assert.deepEqual([shows.programs, shows.groups, shows.limit, shows.list], [[], ["program"], 5, false]);
  assert.equal(ask("ลงคลิปวันไหนดีที่สุด").stat, "perPost");
});

test("what it can't answer is said, and unknown words are reported", () => {
  for (const [q, why] of [["ทำไมยอดตก", "why"], ["รายได้เดือนนี้", "revenue"], ["ผู้ติดตามเท่าไร", "followers"], ["impression เดือนนี้", "impression"], ["", "empty"]]) assert.equal(parseAsk(q, ctx).refuse, why);
  assert.deepEqual(ask("ยอดวิวเดือนนี้ xyzabc").unused, ["xyzabc"]);
});

const row = (Date, Program, Platform, Topic, Views, Likes, Comments = 0, Shares = 0) => ({ Date, Program, Platform, Channel: "c", Topic, Views, Likes, Comments, Shares, URL: `u-${Date}-${Platform}-${Topic}` });
const rows = normalizeRowsWithDeduplication([
  row("2026-11-10", A, "YouTube", "ก", 100, 10),
  row("2026-12-01", A, "YouTube", "ทองคำ", 300, 10, 5, 5),
  row("2026-12-02", A, "TikTok", "ข", 100, 20),
  row("2026-12-03", K, "TikTok", "ค", 600, 60),
  { Date: "2026-12-02", Program: A, Platform: "TV", Channel: "One31", Topic: "x", TV_Rating_Total: 0.4, "TV_Rating_15+BKK": 0.6, TV_Audience_Total: 280000 },
]);
const answer = (q) => answerAsk(rows, ask(q));

test("sums, per clip, share and change", () => {
  const per = answer("ถกไม่เถียง เดือนนี้ engagement ต่อคลิป แยกแพลตฟอร์ม");
  assert.equal(per.cards[0].value, 20);
  assert.equal(per.cards[0].how, "40 Engagement ÷ 2 โพสต์");
  assert.equal(per.matched, 2);
  assert.equal(answer("TikTok คิดเป็นกี่ % ของวิวถกไม่เถียงเดือนนี้").cards[0].value, 25);
  assert.equal(answer("ยอดวิวเดือนนี้เทียบเดือนที่แล้ว").cards[0].change, 300);
  assert.match(answer("ถกไม่เถียงกับ Kidsfun เดือนนี้ ใครวิวเยอะกว่า").line, /^Kidsfun มากกว่า ถกไม่เถียง 1.5 เท่า/);
  assert.equal(answer("คลิปที่พูดถึงทองคำ เดือนนี้").matched, 1);
  assert.deepEqual(answer("1 คลิปวิวสูงสุดเดือนนี้ ทุกรายการ").clips.map((r) => r.views), [600]);
});

test("TV ratings are never added to online numbers", () => {
  const tv = answer("เรตติ้งถกไม่เถียงเดือนนี้");
  assert.deepEqual([tv.cards[0].value, tv.cards[1].value], [0.4, null]);
  assert.equal(answer("ยอดวิวรวมเดือนนี้").cards[0].value, 400);
});
