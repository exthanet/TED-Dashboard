import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PAGE_FILTERS, hasFilterBar } from "../lib/dashboard/pageFilters.ts";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("every page of the menu says which filter it uses", () => {
  const tabs = [...read("components/dashboard/sections/DashboardSidebar.tsx").matchAll(/\btab: "([a-z]+)"/g)].map((m) => m[1]);
  assert.ok(tabs.length > 10);
  for (const t of tabs) assert.ok(PAGE_FILTERS[t], `add "${t}" to lib/dashboard/pageFilters.ts`);
  const shown = [...read("app/dashboard.tsx").matchAll(/activeTab === "([a-z]+)"/g)].map((m) => m[1]);
  for (const t of shown) assert.ok(PAGE_FILTERS[t], `add "${t}" to lib/dashboard/pageFilters.ts`);
});

test("pages use the shared รายการ + วันเดือนปี, never a filter of their own", () => {
  // เว็บไซต์ and ผู้ติดตาม are "own" by the user's choice. Not page filters: the bar itself, the KPI compare range, and dates typed as data in a settings window.
  const allowed = new Set(["WebsiteSection.tsx", "FollowersSection.tsx", "DashboardFilters.tsx", "KpiSummary.tsx", "SocialAccountsModal.tsx"]);
  const dir = "components/dashboard/sections";
  for (const f of fs.readdirSync(new URL(`../${dir}`, import.meta.url))) {
    if (!f.endsWith(".tsx") || allowed.has(f)) continue;
    const code = read(`${dir}/${f}`);
    assert.ok(!/<DateRangePicker\b|type="date"|className="quick-range"/.test(code), `${f} has its own date filter: use the dashboard's (lib/dashboard/pageFilters.ts)`);
    if (f !== "SectionTabs.tsx") assert.ok(!/<ProgramPicker\b/.test(code), `${f} has its own รายการ filter: use the dashboard's (lib/dashboard/pageFilters.ts)`);
  }
});

test("pages with daily numbers show the bar", () => {
  for (const t of ["overview", "tv", "growth"]) assert.equal(hasFilterBar(t), true);
  for (const t of ["ask", "followers", "website", "revenue", "acc", "help"]) assert.equal(hasFilterBar(t), false);
  assert.deepEqual(Object.keys(PAGE_FILTERS).filter((t) => PAGE_FILTERS[t] === "own").sort(), ["ask", "followers", "website"]);
});
