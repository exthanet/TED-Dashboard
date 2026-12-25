import assert from "node:assert/strict";
import test from "node:test";
import { decodeFields, encodeFields } from "../lib/integrations/firestoreRest.ts";
import { collectAhrefs, syncAhrefs } from "../lib/integrations/ahrefsCollect.ts";

const site = { id: "a", name: "a.example", gscSite: "https://a.example/" };
const answers = {
  "site-audit/projects": { healthscores: [{ project_id: "1", date: null, health_score: null }, { project_id: "2", date: "2026-12-24T11:00:00Z", health_score: 90, total: 100, urls_with_errors: 10, urls_with_warnings: 5, urls_with_notices: 1 }] },
  "site-audit/issues": { issues: [
    { name: "Slow page", importance: "Warning", category: "Usability and performance", crawled: 50, change: 2, is_indexable: null },
    { name: "404 page", importance: "Error", category: "Internal pages", crawled: 1, change: 0, is_indexable: null },
    { name: "Fine", importance: "Error", category: "Links", crawled: 0, change: 0, is_indexable: true },
  ] },
  "site-explorer/domain-rating": { domain_rating: { domain_rating: 9 } },
  "site-explorer/metrics": { metrics: { org_keywords: 85, org_keywords_1_3: 50, org_traffic: 239 } },
  "site-explorer/ai-responses-count": { ai_responses_count: { all_platforms: { citations: 56, pages: 4 }, google_ai_overviews: { citations: 3 }, google_ai_overviews_keywords: { citations: 47 }, chatgpt: { citations: 6 } } },
};
const calls = [];
const api = (over = {}) => async (url, init) => {
  const u = new URL(url);
  const path = u.pathname.replace("/v3/", "");
  calls.push({ path, params: Object.fromEntries(u.searchParams), auth: init.headers.Authorization });
  const body = path in over ? over[path] : answers[path];
  return { ok: body !== 403, status: body === 403 ? 403 : 200, json: async () => body };
};
const fakeDb = (docs) => ({
  docs,
  get: async (p) => (docs[p] ? { fields: encodeFields(docs[p]) } : null),
  set: async (p, f) => void (docs[p] = decodeFields(f)),
});
const config = { "syncSecrets/websites": { sites: [site] } };

test("reads the project crawled last; issues with pages only, errors first; platforms add up to the total", async () => {
  calls.length = 0;
  const d = await collectAhrefs(site, "2026-12-25", "k", [], api());
  assert.equal(calls.find((c) => c.path === "site-audit/issues").params.project_id, "2");
  assert.equal(calls.find((c) => c.path === "site-explorer/metrics").params.target, "a.example");
  assert.deepEqual([d.audit.health, d.dr, d.keywords, d.ai.total], [90, 9, 85, 56]);
  assert.deepEqual(d.issues.map((i) => i.name), ["404 page", "Slow page"]);
  assert.deepEqual(d.ai.platforms[0], { name: "Google AI Overviews", responses: 50 });
  assert.equal(d.ai.platforms.reduce((a, p) => a + p.responses, 0), d.ai.total);
});

test("a site without a Site Audit project still has its SEO and AEO numbers", async () => {
  const d = await collectAhrefs(site, "2026-12-25", "k", [], api({ "site-audit/projects": { healthscores: [] } }));
  assert.deepEqual([d.audit, d.issues, d.dr], [null, [], 9]);
});

test("reads once a week and keeps each reading; failures and empty answers keep the old numbers", async () => {
  const db = fakeDb({ ...config });
  assert.equal((await syncAhrefs(db, "2026-12-25", "k", api())).updated, 1);
  calls.length = 0;
  assert.equal((await syncAhrefs(db, "2026-12-31", "k", api())).updated, 0);
  assert.equal(calls.length, 0, "no API units spent inside the week");
  const before = db.docs["websiteStats/ahrefs-a"].json;
  for (const over of [{ "site-explorer/metrics": 403 }, { "site-explorer/domain-rating": {} }]) {
    const r = await syncAhrefs(db, "2027-01-01", "secret-key", api(over));
    assert.equal(r.problems.length, 1);
    assert.ok(!r.problems[0].includes("secret-key"));
    assert.equal(db.docs["websiteStats/ahrefs-a"].json, before);
  }
  assert.equal((await syncAhrefs(db, "2027-01-01", "k", api())).updated, 1);
  assert.deepEqual(JSON.parse(db.docs["websiteStats/ahrefs-a"].json).history.map((h) => h.date), ["2026-12-25", "2027-01-01"]);
});
