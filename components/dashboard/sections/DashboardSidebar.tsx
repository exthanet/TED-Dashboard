"use client";
import type { Tab } from "@/lib/dashboard/pageFilters";
import { Fragment, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import type { DashboardModel } from "@/hooks/useDashboard";
import type { User as AuthUser } from "@/lib/auth/types";
import { isStale, type SyncStatus } from "@/lib/sync/status";
import {
  Presentation,
  BadgeDollarSign,
  BarChart3,
  Bell,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  FileSpreadsheet,
  FileUp,
  Gauge,
  Images,
  KeyRound,
  Layers,
  LayoutList,
  Search,
  Globe2,
  Hash,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  ListOrdered,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  Sparkles,
  TrendingUp,
  Trophy,
  Tv,
  Upload,
  User as UserIcon,
  Users,
  X, MonitorPlay, GitFork, UsersRound } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { can, type Perm } from "@/lib/auth/permissions";


interface DashboardSidebarProps extends Pick<DashboardModel, "menuOpen" | "setMenuOpen" | "setSourceOpen"> {
  currentUser?: AuthUser | null;
  activeTab?: Tab;
  onTabChange?: (tab: Tab) => void;
  /** Admins only. undefined = not loaded yet; null = no sync has run. */
  syncStatus?: SyncStatus | null;
  openSyncStatus?: () => void;
  openTvSources?: () => void;
  openProgramSplits?: () => void;
  openSocialAccounts?: () => void;
  openTvUpload?: () => void;
  openNotifications?: () => void;
  onOpenUserManagement?: () => void;
  onOpenChangePassword?: () => void;
  onLogout?: () => void;
}

type NavItem = { id: string; label: string; icon: ReactNode; tab?: Tab; adminOnly?: boolean; perm?: Perm; /** An item with sub-items (ภาพรวม): a click opens its own page and unfolds them; the arrow folds them. */ children?: NavItem[]; /** A small heading shown above this sub-item (e.g. วิเคราะห์เชิงลึก). */ heading?: string };

const GROUPS: { id: string; label: string; items: NavItem[]; adminOnly?: boolean }[] = [
  {
    id: "reports",
    label: "รายงาน",
    items: [
      { id: "ask", label: "ค้นหา", icon: <Search />, tab: "ask" },
      {
        id: "overview",
        label: "ภาพรวม",
        icon: <LayoutDashboard />,
        children: [
          // Sections of the overview page, then the online pages that used to sit under Social media.
          { id: "ranking", label: "Ranking ดี/แย่", icon: <ListOrdered /> },
          { id: "ai-analysis", label: "Executive Analysis", icon: <Lightbulb /> },
          { id: "platforms", label: "แพลตฟอร์ม", icon: <BarChart3 /> },
          { id: "topics", label: "ประเภทเนื้อหา", icon: <Sparkles /> },
          { id: "best", label: "Top 10 ประเด็น", icon: <Trophy /> },
          { id: "compare", label: "ผลงานรายเทป", icon: <FileSpreadsheet /> },
          { id: "search-results", label: "ผลการค้นหา", icon: <Search />, tab: "search", heading: "รายงานแยกหน้า" },
          { id: "program-report", label: "รวมรายการ", icon: <LayoutList />, tab: "programs" },
          { id: "trending-hashtags", label: "Trending Hashtag", icon: <Hash />, tab: "trending" },
          { id: "monthly-report", label: "รายงานรายเดือน", icon: <Presentation />, tab: "monthly", perm: "monthlyReport" },
          // วิเคราะห์เชิงลึก: analysis pages, each behind its own permission.
          { id: "platform-report", label: "รายงานรวมแพลตฟอร์ม", icon: <Layers />, tab: "platform", heading: "วิเคราะห์เชิงลึก" },
          { id: "growth", label: "การเติบโต", icon: <TrendingUp />, tab: "growth", perm: "advanced" },
          { id: "quality", label: "คุณภาพคลิป", icon: <Gauge />, tab: "quality", perm: "advanced" },
          { id: "thumbnail", label: "Thumbnail", icon: <Images />, tab: "thumbnail", perm: "advanced" },
          { id: "youtube", label: "YouTube Deep Dive", icon: <MonitorPlay />, tab: "youtube", perm: "deepDive" },
          { id: "advice", label: "คำแนะนำ", icon: <ListChecks />, tab: "advice", perm: "advanced" },
        ],
      },
      { id: "followers", label: "ผู้ติดตาม", icon: <UsersRound />, tab: "followers" },
      { id: "rating", label: "TV Rating", icon: <Tv />, tab: "tv" },
      { id: "website", label: "เว็บไซต์", icon: <Globe2 />, tab: "website" },
    ],
  },
  {
    id: "revenue",
    label: "รายได้",
    items: [
      { id: "revenue", label: "YouTube Revenue", icon: <BadgeDollarSign />, tab: "revenue", perm: "revenue" },
      { id: "affiliate", label: "YouTube Affiliate", icon: <BadgeDollarSign />, tab: "affiliate", perm: "revenue" },
      { id: "acc", label: "Monthly ACC", icon: <FileSpreadsheet />, tab: "acc", perm: "revenue" },
    ],
  },
  {
    id: "help",
    label: "ช่วยเหลือ",
    items: [{ id: "help", label: "คู่มือ & FAQ", icon: <CircleHelp />, tab: "help" }],
  },
];
const SECTION_IDS = GROUPS[0].items.flatMap((i) => i.children || [i]).filter((i) => !i.tab).map((i) => i.id).filter((id) => id !== "overview");
const GROUP_KEY = "sidebar-groups";
const SLIM_KEY = "sidebar-slim";

/** The menu as a narrow strip of icons (remembered per viewer). Phones keep the full drawer. */
function useSlimMenu(): [boolean, () => void] {
  const [slim, setSlim] = useState(false);
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    try {
      setSlim(localStorage.getItem(SLIM_KEY) === "1");
    } catch {
      /* storage unavailable: full menu */
    }
    const wide = window.matchMedia("(min-width: 801px)");
    const read = () => setDesktop(wide.matches);
    read();
    wide.addEventListener("change", read);
    return () => wide.removeEventListener("change", read);
  }, []);
  const on = slim && desktop;
  // On <html>, so the page beside the menu can take the room (styles/sidebar.css).
  useEffect(() => {
    document.documentElement.classList.toggle("menu-slim", on);
    return () => document.documentElement.classList.remove("menu-slim");
  }, [on]);
  const toggle = () => {
    try {
      localStorage.setItem(SLIM_KEY, slim ? "0" : "1");
    } catch {
      /* ignore */
    }
    setSlim(!slim);
  };
  return [on, toggle];
}

const thTime = (iso: string) =>
  new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

function syncBadge(status: SyncStatus | null | undefined): { tone: string; text: string } {
  if (status === undefined) return { tone: "none", text: "กำลังโหลดสถานะ…" };
  if (!status) return { tone: "warn", text: "ยังไม่มีการ sync" };
  if (status.status === "failed") return { tone: "bad", text: "Sync ล้มเหลว" };
  if (status.status === "blocked") return { tone: "warn", text: "Sync ไม่ผ่านการตรวจ" };
  if (isStale(status)) return { tone: "warn", text: "ไม่มีการ sync เกิน 26 ชม." };
  return { tone: "ok", text: `Sync ล่าสุด ${thTime(status.finishedAt)} น.` };
}

/** Close a popover on outside click or Esc. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

export function DashboardSidebar({
  menuOpen,
  setMenuOpen,
  setSourceOpen,
  currentUser,
  activeTab = "overview",
  onTabChange,
  syncStatus,
  openSyncStatus,
  openTvSources,
  openProgramSplits,
  openSocialAccounts,
  openTvUpload,
  openNotifications,
  onOpenUserManagement,
  onOpenChangePassword,
  onLogout,
}: DashboardSidebarProps) {
  const isAdmin = currentUser?.role === "admin";
  const allowed = (item: NavItem): boolean =>
    (!item.adminOnly || isAdmin) && (!item.perm || can(currentUser, item.perm)) && (!item.children || item.children.some(allowed));
  const [slim, toggleSlim] = useSlimMenu();
  const [section, setSection] = useState("overview");
  // The section picked in the menu stays highlighted until the person scrolls
  // themselves: side-by-side sections share a top, and the smooth scroll passes others.
  const pinned = useRef<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [toolsOpen, setToolsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const toolsRef = useDismiss(toolsOpen, () => setToolsOpen(false));
  const accountRef = useDismiss(accountOpen, () => setAccountOpen(false));

  // Remember which groups are folded (per viewer, optional).
  useEffect(() => {
    try {
      setCollapsed(JSON.parse(localStorage.getItem(GROUP_KEY) || "{}"));
    } catch {
      /* storage unavailable: all groups open */
    }
  }, []);
  // `startsClosed`: an item folded until opened (ภาพรวม); groups start open.
  const toggleGroup = (id: string, startsClosed = false) =>
    setCollapsed((c) => {
      const next = { ...c, [id]: startsClosed ? c[id] === false : !c[id] };
      try {
        localStorage.setItem(GROUP_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

  // Highlight the section currently on screen.
  useEffect(() => {
    if (activeTab !== "overview") return;
    const onScroll = () => {
      // Page order differs from menu order, so take the section whose top is
      // closest above a line near the top of the screen. At the very bottom
      // the last sections can't reach that line, so take the lowest one.
      if (pinned.current) {
        setSection(pinned.current);
        return;
      }
      const atBottom =
        window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      // Just below the floating Performance / Revenue / Affiliate bar (lower on phones).
      const bar = document.querySelector(".top-tab-bar")?.getBoundingClientRect().bottom || 60;
      const line = atBottom ? Infinity : bar + 36;
      let current = "overview";
      let best = -Infinity;
      for (const id of SECTION_IDS) {
        const rect = document.getElementById(id)?.getBoundingClientRect();
        // Sections hidden on phones have no size (and report top 0): skip them.
        if (!rect || rect.height === 0) continue;
        const top = rect.top;
        if (top <= line && top > best) {
          best = top;
          current = id;
        }
      }
      setSection(current);
    };
    const unpin = () => {
      pinned.current = null;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", unpin, { passive: true });
    window.addEventListener("touchstart", unpin, { passive: true });
    window.addEventListener("keydown", unpin);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", unpin);
      window.removeEventListener("touchstart", unpin);
      window.removeEventListener("keydown", unpin);
    };
  }, [activeTab]);

  // Mobile drawer: Esc closes it and the page behind it stops scrolling.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, setMenuOpen]);

  const go = (item: NavItem, e: ReactMouseEvent) => {
    setMenuOpen(false);
    const tab = item.tab || "overview";
    const switching = activeTab !== tab;
    if (onTabChange && switching) onTabChange(tab);
    // A page of its own opens at its top, not where the last page was scrolled to.
    if (item.tab) window.scrollTo({ top: 0, behavior: "instant" });
    pinned.current = item.tab || item.id === "overview" ? null : item.id;
    if (item.tab) return;
    setSection(item.id);
    // A section of the overview: scroll to it ourselves. Coming from another page the
    // overview is not drawn yet when the link is clicked, so wait for the section,
    // jump there, and jump again once its charts have settled.
    e.preventDefault();
    window.history.replaceState(null, "", `#${item.id}`);
    let tries = 0;
    const jump = (again: boolean) => {
      const el = document.getElementById(item.id);
      if (!el) {
        if (tries++ < 40) window.setTimeout(() => jump(again), 50);
        return;
      }
      el.scrollIntoView(switching ? { behavior: "instant", block: "start" } : { block: "start" }); // same page: the site-wide smooth scrolling
      if (again) window.setTimeout(() => pinned.current === item.id && el.scrollIntoView({ behavior: "instant", block: "start" }), 500);
    };
    window.setTimeout(() => jump(switching), 0);
  };
  const isActive = (item: NavItem): boolean =>
    item.tab ? activeTab === item.tab : activeTab === "overview" && section === item.id;
  // Folding items (ภาพรวม) start closed; they open by a click (remembered with the groups).
  const subOpen = (item: NavItem) => !slim && collapsed[`sub:${item.id}`] === false;
  const link = (item: NavItem, active = isActive(item)) => (
    <a
      key={item.id}
      href={item.tab ? undefined : `#${item.id}`}
      className={active ? "active" : ""}
      onClick={(e) => {
        if (!slim && item.children && !subOpen(item)) toggleGroup(`sub:${item.id}`, true);
        go(item, e);
      }}
      role={item.tab ? "button" : undefined}
      title={slim ? item.label : undefined}
      aria-label={slim ? item.label : undefined}
    >
      {item.icon}
      {!slim && item.label}
    </a>
  );
  const run = (fn?: () => void) => () => {
    setToolsOpen(false);
    setAccountOpen(false);
    setMenuOpen(false);
    fn?.();
  };
  const badge = syncBadge(syncStatus);

  return (
    <>
      <div className={`sidebar-backdrop ${menuOpen ? "open" : ""}`} onClick={() => setMenuOpen(false)} aria-hidden="true" />
      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <button type="button" className="sidebar-close" onClick={() => setMenuOpen(false)} aria-label="ปิดเมนู">
          <X />
        </button>
        <div className="brand">
          <h1 aria-label={BRAND.product}>
            {/* The company logo in place of "TERO": white lettering on the black menu, the original on the light one. */}
            <img className="brand-logo dark" src="/brand/tero-digital-dark.png" alt="" />
            <img className="brand-logo light" src="/brand/tero-digital.png" alt="" />
            <span className="brand-sub">{BRAND.productShort}</span>
          </h1>
          <button type="button" className="sidebar-slim" onClick={toggleSlim} aria-expanded={!slim} aria-label={slim ? "ขยายเมนู" : "ย่อเมนู"} title={slim ? "ขยายเมนู" : "ย่อเมนู"}>
            {slim ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>

        <div className="sidebar-scroll">
          {GROUPS.filter((g) => (!g.adminOnly || isAdmin) && g.items.some(allowed)).map((g) => (
            <div key={g.id} className="sidebar-group">
              <button type="button" className="sidebar-group-head" onClick={() => toggleGroup(g.id)} aria-expanded={!collapsed[g.id]}>
                {g.label}
                <ChevronDown className={collapsed[g.id] ? "folded" : ""} />
              </button>
              {(slim || !collapsed[g.id]) && (
                <nav>
                  {g.items.filter(allowed).map((item) =>
                    item.children ? (
                      <div key={item.id}>
                        <div className="sidebar-parent">
                          {link(item, isActive(item) || (!subOpen(item) && item.children.some(isActive)))}
                          <button
                            type="button"
                            className="sidebar-fold"
                            aria-expanded={subOpen(item)}
                            aria-label={`${subOpen(item) ? "ยุบ" : "ขยาย"}เมนูย่อย${item.label}`}
                            onClick={() => toggleGroup(`sub:${item.id}`, true)}
                          >
                            <ChevronDown className={subOpen(item) ? "" : "folded"} />
                          </button>
                        </div>
                        {subOpen(item) && (
                          <div className="sidebar-sub">
                            {item.children.filter(allowed).map((c) =>
                              c.heading ? (
                                <Fragment key={c.id}>
                                  <span className="sidebar-sub-head">{c.heading}</span>
                                  {link(c)}
                                </Fragment>
                              ) : (
                                link(c)
                              ),
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      link(item)
                    ),
                  )}
                </nav>
              )}
            </div>
          ))}
        </div>

        <div className="sidebar-foot">
          {isAdmin ? (
            <button type="button" className={`sidebar-sync ${badge.tone}`} onClick={run(openSyncStatus)} title={slim ? badge.text : "เปิดสถานะการ Sync"}>
              <i />
              <span>{badge.text}</span>
            </button>
          ) : (
            // Everyone else: the latest sync at a glance, without the details.
            <div className={`sidebar-sync sidebar-sync-static ${badge.tone}`} title={slim ? badge.text : "สถานะการอัปเดตข้อมูลล่าสุด"}>
              <i />
              <span>{badge.text}</span>
            </div>
          )}

          {isAdmin && (
            <div className="sidebar-pop-wrap" ref={toolsRef}>
              <button type="button" className="sidebar-foot-btn" title={slim ? "เครื่องมือ admin" : undefined} onClick={() => setToolsOpen((v) => !v)} aria-expanded={toolsOpen}>
                <Settings />
                <span>เครื่องมือ admin</span>
                <ChevronUp className={toolsOpen ? "" : "folded"} />
              </button>
              {toolsOpen && (
                <div className="sidebar-pop" role="menu">
                  <button type="button" onClick={run(openSyncStatus)}>
                    <RefreshCw /> สถานะการ Sync
                  </button>
                  {openTvUpload && (
                    <button type="button" className="mobile-hide" onClick={run(openTvUpload)}>
                      <FileUp /> อัปโหลดไฟล์ TV
                    </button>
                  )}
                  {openTvSources && (
                    <button type="button" onClick={run(openTvSources)}>
                      <Tv /> แหล่งข้อมูล TV
                    </button>
                  )}
                  {openProgramSplits && (
                    <button type="button" onClick={run(openProgramSplits)}>
                      <GitFork /> แยกรายการย่อย
                    </button>
                  )}
                  {openSocialAccounts && (
                    <button type="button" onClick={run(openSocialAccounts)}>
                      <UsersRound /> บัญชีโซเชียล
                    </button>
                  )}
                  {openNotifications && (
                    <button type="button" onClick={run(openNotifications)}>
                      <Bell /> การแจ้งเตือน
                    </button>
                  )}
                  <button type="button" className="mobile-hide" onClick={run(() => setSourceOpen(true))}>
                    <Upload /> Import Excel / CSV
                  </button>
                  <button type="button" onClick={run(onOpenUserManagement)}>
                    <Users /> จัดการผู้ใช้
                  </button>
                </div>
              )}
            </div>
          )}

          {currentUser && (
            <div className="sidebar-pop-wrap" ref={accountRef}>
              <button type="button" className="sidebar-account" title={slim ? currentUser.name : undefined} onClick={() => setAccountOpen((v) => !v)} aria-expanded={accountOpen}>
                <span className="sidebar-user-avatar">
                  {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : <UserIcon size={16} />}
                </span>
                <span className="sidebar-account-meta">
                  <b title={currentUser.name}>{currentUser.name}</b>
                  <small className={currentUser.role}>{currentUser.role}</small>
                </span>
                <ChevronUp className={accountOpen ? "" : "folded"} />
              </button>
              {accountOpen && (
                <div className="sidebar-pop" role="menu">
                  <p className="sidebar-pop-email">{currentUser.email}</p>
                  <button type="button" onClick={run(onOpenChangePassword)}>
                    <KeyRound /> เปลี่ยนรหัสผ่าน
                  </button>
                  <button type="button" className="danger" onClick={run(onLogout)}>
                    <LogOut /> ออกจากระบบ
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
