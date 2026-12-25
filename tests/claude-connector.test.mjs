import test from "node:test";
import assert from "node:assert/strict";
import { QueryError, describeData, filterRows, listClips, summarize, tvRatings } from "../lib/claude/reportQuery.ts";
import { MAX_LINK_TEXT, buildPrompt, claudeLink, filterText } from "../lib/claude/askLink.ts";
import { normalizeRowsWithDeduplication } from "../lib/dashboard/normalize.ts";

const raw = (o) => ({ Date: "2026-12-01", Program: "Kidsfun", Platform: "TikTok", Channel: "Kids Fun", Topic: "นิทาน", Views: "100", Likes: "5", Comments: "2", Shares: "3", ...o });
const rows = normalizeRowsWithDeduplication([
  raw({}),
  raw({ Date: "2026-12-02", Platform: "Facebook", Views: "300", Likes: "10", Comments: "0", Shares: "0" }),
  raw({ Date: "2026-11-30", Views: "0", Likes: "0", Comments: "0", Shares: "0" }),
  raw({ Date: "2026-12-10", Program: "ถกไม่เถียง", Topic: "ข่าว", Hashtags: "#ด่วน", Revenue: "999" }),
  { Date: "2026-12-01", Program: "ถกไม่เถียง", Platform: "TV", Channel: "ONE31", Topic: "เทป", TV_Rating_Total: "1.5", TV_Audience_Total: "900" },
  { Date: "2026-12-02", Program: "ถกไม่เถียง", Platform: "TV", Channel: "ONE31", Topic: "เทป 2", TV_Rating_Total: "" },
]);

test("totals, averages and days of the asked range", () => {
  const s = summarize(rows, { programs: ["kidsfun"], startDate: "2026-12-01", endDate: "2026-12-10" });
  assert.equal(s.total.posts, 2);
  assert.equal(s.total.views, 400);
  assert.equal(s.total.engagement, 20);
  assert.equal(s.total.engagementRatePct, 5);
  assert.equal(s.total.engagementPerPost, 10);
  assert.equal(s.period.days, 10);
  assert.equal(s.perDay.views, 40);
});

test("groups add up to the total, and TV never mixes with online", () => {
  const s = summarize(rows, {}, ["month", "platform"], "group");
  assert.equal(s.total.posts, 4);
  assert.equal(s.groups.reduce((a, g) => a + g.views, 0), s.total.views);
  assert.deepEqual(s.groups.map((g) => g.month), ["2026-11", "2026-12", "2026-12"]);
  assert.equal(summarize(rows, { endDate: "2026-12-01", startDate: "2026-12-01" }, ["weekday"]).groups[0].weekday, "2 อังคาร");
});

test("nothing found is null averages, not zero; unknown names and dates are refused", () => {
  assert.equal(summarize(rows, { startDate: "2027-01-01" }).total.viewsPerPost, null);
  assert.throws(() => filterRows(rows, { programs: ["ไม่มีรายการนี้"] }), QueryError);
  assert.throws(() => filterRows(rows, { startDate: "2026-02-30" }), QueryError);
  assert.throws(() => filterRows(rows, { startDate: "2026-12-10", endDate: "2026-12-01" }), QueryError);
  assert.throws(() => summarize(rows, {}, ["revenue"]), QueryError);
});

test("clips are sorted, limited and carry no revenue anywhere", () => {
  const c = listClips(rows, { search: "#ด่วน" });
  assert.equal(c.matched, 1);
  assert.equal(listClips(rows, {}, "views", "desc", 1).clips[0].views, 300);
  for (const a of [c, summarize(rows, {}, ["program"]), tvRatings(rows, {})]) assert.ok(!/999|"revenue"/i.test(JSON.stringify(a)));
});

test("TV averages skip episodes without a rating", () => {
  const t = tvRatings(rows, {});
  assert.equal(t.episodes, 2);
  assert.deepEqual(t.one31.rating, { average: 1.5, episodes: 1 });
  assert.equal(describeData(rows, "x").tv.episodes, 2);
});

test("the link carries the question and filters, or refuses when too long", () => {
  const f = { program: "Kidsfun|HITZ", platform: "ALL", vdoType: "ALL", topicType: "ALL", search: "", startDate: "2026-12-01", endDate: "" };
  assert.equal(filterText(f), "รายการ: Kidsfun, HITZ\nวันที่ลงคลิป: 2026-12-01 ถึง ล่าสุด");
  const p = buildPrompt(" ขอยอด & สรุป? ", f);
  const link = claudeLink(p);
  assert.ok(link.startsWith("claude://claude.ai/new?q="));
  assert.equal(new URL(link).searchParams.get("q"), p);
  assert.ok(claudeLink(buildPrompt("ก".repeat(1000), f)).length <= MAX_LINK_TEXT + 30);
  assert.equal(claudeLink("ก".repeat(5000)), null);
});
