// The one rule for filters: every page (but ค้นหา, เว็บไซต์ and ผู้ติดตาม, the user's choice) uses the same รายการ picker (top bar) and วันเดือนปี
// (filter bar) as ภาพรวม, with the same values, so a choice follows the person from page to page.
// A page never draws its own show or date filter. A new page is added here first
// (tests/page-filters.test.mjs fails when a menu item is missing or a page has its own date filter).
//
// Relative imports only: tests run this file directly with Node.

export type PageFilter =
  /** รายการ, วันเดือนปี, Cross Platform, VDO Type, Topic Type and search. */
  | "all"
  /** รายการ and วันเดือนปี: the default for a page whose numbers have no platform or clip type. */
  | "dates"
  /** The numbers exist per calendar month only: the page picks a month or a year. */
  | "month"
  /** ค้นหา, เว็บไซต์ and ผู้ติดตาม only: no shared filters; the page has its own choice (ค้นหา: from the question). Not for a new page. */
  | "own"
  /** Nothing to filter. */
  | "none";

export const PAGE_FILTERS = {
  overview: "all",
  ask: "own",
  search: "all",
  programs: "all",
  trending: "all",
  platform: "all",
  growth: "all",
  quality: "all",
  thumbnail: "all",
  youtube: "all",
  advice: "all",
  followers: "own",
  tv: "dates",
  website: "own",
  monthly: "month",
  revenue: "month",
  affiliate: "month",
  acc: "month",
  help: "none",
} as const satisfies Record<string, PageFilter>;

/** Every page of the dashboard. */
export type Tab = keyof typeof PAGE_FILTERS;

/** The page shows the shared filter bar. */
export const hasFilterBar = (tab: Tab) => PAGE_FILTERS[tab] === "all" || PAGE_FILTERS[tab] === "dates";
