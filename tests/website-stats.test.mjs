import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { decodeFields, encodeFields } from "../lib/integrations/firestoreRest.ts";
import { articleSections, contentType, headline } from "../lib/integrations/websiteCollect.ts";
import { collectSite, keywordsByProgram, presetRanges, safeMessage, syncWebsites } from "../lib/integrations/websiteStore.ts";

const PROPERTY = "000000001";
const site = (id, ga4Property = PROPERTY) => ({ id, name: `${id}.example`, ga4Property, gscSite: `https://${id}.example/` });
const tokens = { ga: "a", gsc: "b" };

// GA4 answers 100 views in all, 30 of them from people; Search Console answers 7 clicks.
const fetcher = async (url, init) => {
  const body = JSON.parse(init.body);
  const reply = (status, j) => ({ ok: status === 200, status, json: async () => j });
  if (String(url).includes("webmasters")) {
    const keys = (body.dimensions || []).map((d) => (d === "date" ? body.endDate : d === "page" ? "https://a.example/kidsfun/x" : "kids fun"));
    return reply(200, { rows: [{ keys, clicks: 7, impressions: 70, ctr: 0.1, position: 2 }] });
  }
  if (String(url).includes("properties/999999999")) return reply(403, { error: { message: "no access to property 999999999" } });
  if (String(url).includes("properties/888888888")) return reply(200, {});
  const people = !!body.dimensionFilter;
  const dims = (body.dimensions || []).map((d) => ({ value: d.name === "date" ? body.dateRanges[0].endDate.replaceAll("-", "") : d.name === "sessionSource" ? "chatgpt.com" : "/kidsfun/x" }));
  return reply(200, { rows: [{ dimensionValues: dims, metricValues: body.metrics.map(() => ({ value: people ? "30" : "100" })) }] });
};
const fakeDb = (docs = {}) => ({
  docs,
  async get(path) {
    return docs[path] ? { name: path, fields: encodeFields(docs[path]) } : null;
  },
  async set(path, fields) {
    docs[path] = decodeFields(fields);
  },
});

test("preset ranges end on the last full day, also over a new year", () => {
  assert.deepEqual(presetRanges("2026-12-31").year, ["2026-01-01", "2026-12-31"]);
  assert.deepEqual(presetRanges("2027-01-01").month, ["2027-01-01", "2027-01-01"]);
  assert.deepEqual(presetRanges("2027-01-03")["7"], ["2026-12-28", "2027-01-03"]);
});

test("people and GA4's own totals are kept apart, in ranges and per day", async () => {
  const s = await collectSite(site("a"), "2026-12-25", tokens, fetcher);
  assert.equal(s.last, "2026-12-24");
  const ga = s.ranges["28"].cur.ga;
  assert.deepEqual([ga.views, ga.rawViews, ga.sessions, ga.rawSessions], [30, 100, 30, 100]);
  assert.equal(s.ranges["28"].cur.gsc.clicks, 7);
  const day = s.daily.find((d) => d.date === "2026-12-24");
  assert.deepEqual([day.views, day.rawViews, day.aiSessions, day.clicks], [30, 100, 30, 7]);
});

test("a site that fails or answers nothing keeps its old numbers; the others are saved", async () => {
  const old = (id) => ({ id, name: id, last: "2026-12-01", generatedAt: "x", json: "[]" });
  const db = fakeDb({
    "syncSecrets/websites": { sites: [site("a"), site("b", "999999999"), site("c", "888888888")] },
    "websiteStats/daily": { sites: [old("a"), old("b"), old("c"), old("removed")] },
  });
  const r = await syncWebsites(db, "2026-12-25", tokens, fetcher);
  assert.deepEqual([r.sites, r.updated, r.problems.length], [3, 1, 2]);
  assert.ok(!r.problems.join().includes("999999999"), "no property number in messages");
  assert.deepEqual(db.docs["websiteStats/daily"].sites.map((s) => [s.id, s.last]), [["a", "2026-12-24"], ["b", "2026-12-01"], ["c", "2026-12-01"]]);
  assert.ok(db.docs["websiteStats/site-a"] && !db.docs["websiteStats/site-b"]);
  assert.ok(!JSON.stringify([db.docs["websiteStats/daily"], db.docs["websiteStats/site-a"]]).includes(PROPERTY), "no property number where browsers read");
});

test("nothing is written without configured sites, or when every site fails", async () => {
  const none = fakeDb();
  assert.equal((await syncWebsites(none, "2026-12-25", tokens, fetcher)).sites, 0);
  assert.deepEqual(none.docs, {});
  const bad = fakeDb({ "syncSecrets/websites": { sites: [site("b", "999999999")] } });
  await syncWebsites(bad, "2026-12-25", tokens, fetcher);
  assert.deepEqual(Object.keys(bad.docs), ["syncSecrets/websites"]);
});

test("messages hide long numbers; browsers cannot write websiteStats; no sample numbers left", () => {
  assert.equal(safeMessage(new Error("property 123456789 denied")), "property … denied");
  assert.match(readFileSync("firestore.rules", "utf8"), /match \/websiteStats\/\{doc\} \{\s+allow read: if isActive\(\);\s+allow write: if false;/);
  for (const f of ["WebsiteSection", "OverviewReachCards"]) assert.doesNotMatch(readFileSync(`components/dashboard/sections/${f}.tsx`, "utf8"), /ตัวอย่าง|1\.42M|SAMPLE/);
});

test("articles: listings and archives are left out, titles merged, best and worst ordered", () => {
  const row = (path, views, seconds = 0, title = path) => ({ path, title, views, users: 1, seconds });
  const list = articleSections([
    row("/", 900), row("/kidsfun/", 500), row("/kidsfun/parenting/", 90), row("/tag/x/", 80), row("/category/kidsfun/a/", 70), row("/2024/05/x/", 60), row("/thediscussion/page/2/", 50),
    row("/kidsfun/parenting/vaccine/", 40, 10, "วัคซีน - Kidsfun Tero Digital"), row("/kidsfun/parenting/vaccine", 2, 5, "Vaccine"),
    row("/kidsfun/b/", 1, 9), row("/kidsfun/c/", 1, 3), row("/kidsfun/zero/", 0), row("/money-guru/news/x/", 7), row("/pr/gone/", 5, 0, "Page not found - Tero Digital"),
  ]);
  assert.deepEqual(list.map((s) => [s.section, s.total, s.oneView]), [["Kidsfun", 3, 2], ["เงินทองของจริง", 1, 0]]);
  assert.deepEqual([list[0].top[0].title, list[0].top[0].views], ["วัคซีน", 42]);
  assert.deepEqual(list[0].bottom.map((a) => a.path), ["/kidsfun/c/", "/kidsfun/b/", "/kidsfun/parenting/vaccine/"]);
});

test("headline drops the site's name only", () => {
  assert.equal(headline("สมุย - พะงัน จากสวรรค์ | เงินทองของจริง"), "สมุย - พะงัน จากสวรรค์");
  assert.equal(headline("Tero Digital"), "Tero Digital");
});

test("the comparison range keeps its totals but not its lists", async () => {
  const { prev, cur } = (await collectSite(site("a"), "2026-12-25", tokens, fetcher)).ranges["28"];
  assert.equal(prev.ga.views, 30);
  assert.deepEqual([prev.ga.topPages, prev.ga.articles, cur.ga.articles.length], [[], [], 1]);
});

test("every keyword is kept by program in its own document, and never outgrows it", async () => {
  const s = await collectSite(site("a"), "2026-12-25", tokens, fetcher);
  assert.deepEqual(s.keywords["28"], { Kidsfun: [["kids fun", 7, 70, 2]] });
  assert.equal(s.ranges["28"].cur.gsc.programQueries, undefined);
  const rows = Array.from({ length: 300 }, (_, i) => ({ program: i % 2 ? "Kidsfun" : "ถกไม่เถียง", query: `คำ ${i}`, clicks: 300 - i, impressions: 1, position: 1.234 }));
  const all = keywordsByProgram(rows);
  assert.equal(all.Kidsfun.length + all["ถกไม่เถียง"].length, 300);
  assert.ok(new TextEncoder().encode(JSON.stringify(keywordsByProgram(rows, 2000))).length < 2200);
  const db = fakeDb({ "syncSecrets/websites": { sites: [site("a")] } });
  await syncWebsites(db, "2026-12-25", tokens, fetcher);
  assert.deepEqual(JSON.parse(db.docs["websiteStats/keywords-a-year"].json), s.keywords.year);
});

test("a site of one program: every keyword is that program's, no news; works before GA4 is connected", async () => {
  const s = await collectSite({ id: "h", name: "h.example", gscSite: "sc-domain:h.example", program: "Hitzradio" }, "2026-12-25", tokens, fetcher);
  assert.deepEqual(Object.keys(s.keywords["28"]), ["Hitzradio"]);
  assert.equal(s.ranges["28"].cur.ga, undefined);
  assert.equal(s.daily.some((d) => d.rawViews !== undefined), false);
  const withGa = await collectSite({ ...site("h"), program: "Hitzradio" }, "2026-12-25", tokens, fetcher);
  assert.deepEqual(withGa.ranges["28"].cur.ga.articles, []);
  const empty = async () => ({ ok: true, status: 200, json: async () => ({}) });
  await assert.rejects(collectSite({ id: "h", name: "h", gscSite: "sc-domain:h.example" }, "2026-12-25", tokens, empty));
});

test("a site can count every country; a broken address does not stop the reading", async () => {
  const s = await collectSite({ ...site("h"), allCountries: true }, "2026-12-25", tokens, fetcher);
  assert.equal(s.ranges["28"].cur.ga.sessions, s.ranges["28"].cur.ga.rawSessions);
  assert.equal(contentType("/a%E0%/x"), "a%e0%");
});
