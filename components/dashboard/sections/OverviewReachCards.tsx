"use client";
// ภาพรวม, third row: ผู้ติดตาม (the board's accounts, same rules as the ผู้ติดตาม page, for the
// dashboard's dates and รายการ) and เว็บไซต์ (GA4 views without bot countries, for the dashboard's dates; not split by รายการ). Each opens its page.
import { useEffect, useMemo, useState } from "react";
import { Globe2, UsersRound } from "lucide-react";
import { Kpi } from "@/components/dashboard/shared/Kpi";
import { Sparkline } from "@/components/dashboard/shared/Sparkline";
import { compact, num } from "@/lib/dashboard/format";
import { programList } from "@/lib/dashboard/programFilter";
import { PROGRAM_GROUP, followersAt, followersChange, followersOn, groupOf, type AccountStat, type SocialAccount } from "@/lib/dashboard/socialAccounts";
import { loadAccountStats, loadSocialAccounts } from "@/lib/socialAccountsData";
import { loadWebsiteDaily, type WebsiteDaily } from "@/lib/websiteData";

const shortDay = (d: string) => (d ? new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" }).format(new Date(`${d}T00:00:00Z`)) : "");
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export function OverviewReachCards({ startDate, endDate, program, onOpen }: { startDate: string; endDate: string; program: string; onOpen: (tab: "followers" | "website") => void }) {
  const [accounts, setAccounts] = useState<SocialAccount[] | null>(null);
  const [stats, setStats] = useState<Record<string, AccountStat>>({});
  useEffect(() => {
    Promise.all([loadSocialAccounts(), loadAccountStats()])
      .then(([a, s]) => {
        setAccounts(a);
        setStats(s);
      })
      .catch(() => setAccounts([]));
  }, []);

  // undefined = loading; null = could not be read.
  const [sites, setSites] = useState<WebsiteDaily[] | null | undefined>(undefined);
  useEffect(() => {
    loadWebsiteDaily().then(setSites, () => setSites(null));
  }, []);
  const w = useMemo(() => {
    if (!sites?.length || !startDate || !endDate) return null;
    const byDay = new Map<string, number>();
    let raw = 0;
    for (const d of sites.flatMap((x) => x.daily)) {
      if (d.date < startDate || d.date > endDate || d.views === undefined) continue;
      byDay.set(d.date, (byDay.get(d.date) || 0) + d.views);
      raw += d.rawViews || 0;
    }
    const days = [...byDay].sort((a, b) => a[0].localeCompare(b[0]));
    const step = days.length <= 62 ? 1 : 7;
    const points = [];
    for (let i = 0; i < days.length; i += step) points.push({ date: days[i][0], value: days.slice(i, i + step).reduce((a, d) => a + d[1], 0) });
    return { days: days.length, total: days.reduce((a, d) => a + d[1], 0), raw, points, first: days[0]?.[0] || "", last: days.at(-1)?.[0] || "", names: sites.length === 1 ? sites[0].name : `${sites.length} เว็บ` };
  }, [sites, startDate, endDate]);

  const f = useMemo(() => {
    if (!accounts || !startDate || !endDate) return null;
    const enabled = accounts.filter((a) => a.enabled);
    // รายการ filter → the board's groups (Hitzradio → HITZ Thailand …); every account when all are picked.
    const picked = programList(program);
    const groups = picked ? new Set(picked.map((p) => PROGRAM_GROUP[p] || p)) : null;
    const shown = groups ? enabled.filter((a) => groups.has(groupOf(a))) : enabled;
    const sum = (list: SocialAccount[], day: string) => list.reduce((t, a) => t + (followersAt(a, stats[a.id], day) || 0), 0);
    const changes = shown.map((a) => followersChange(a, stats[a.id], startDate, endDate)).filter((v): v is number => v !== null);
    // The line: accounts with history over the whole range only, so a newly added account is no jump.
    const steady = shown.filter((a) => a.source !== "manual" && followersOn(stats[a.id], addDays(startDate, -1)) !== null);
    const days = Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86400000) + 1;
    const step = days <= 62 ? 1 : Math.ceil(days / 40);
    const points = [];
    for (let d = startDate; d <= endDate; d = addDays(d, step)) points.push({ date: d, value: sum(steady, d) });
    return {
      total: sum(shown, endDate),
      all: groups ? sum(enabled, endDate) : null,
      accounts: shown.length,
      change: changes.length ? changes.reduce((a, v) => a + v, 0) : null,
      points,
    };
  }, [accounts, stats, startDate, endDate, program]);

  return (
    <section className="kpi-grid kpi-reach-extra" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", marginBottom: 12 }}>
      <Kpi
        tone="plain"
        icon={<UsersRound />}
        label="ผู้ติดตาม"
        value={f ? compact(f.total) : "–"}
        onOpen={() => onOpen("followers")}
        openLabel="เปิดหน้าผู้ติดตาม"
        growth={f && f.change !== null ? <span className={`kpi-growth ${f.change >= 0 ? "up" : "down"}`}>{`${f.change >= 0 ? "▲ +" : "▼ "}${compact(Math.abs(f.change))} ในช่วงนี้`}</span> : undefined}
        all={f?.all != null ? compact(f.all) : undefined}
        spark={f && f.points.length > 1 ? <Sparkline points={f.points} color="#0f766e" label="ผู้ติดตาม" format={compact} fromZero={false} /> : undefined}
        detail={f ? (f.accounts ? `${num(f.accounts)} บัญชี · ณ ${shortDay(endDate)} · กดเพื่อดูรายบัญชี` : "ไม่มีบัญชีของรายการที่เลือกในบอร์ดผู้ติดตาม") : "กำลังโหลด…"}
      />
      <Kpi
        tone="plain"
        icon={<Globe2 />}
        label="เว็บไซต์"
        value={w?.days ? compact(w.total) : "–"}
        onOpen={() => onOpen("website")}
        openLabel="เปิดหน้าเว็บไซต์"
        spark={w && w.points.length > 1 ? <Sparkline points={w.points} color="#2563eb" label="Views เว็บไซต์" format={compact} fromZero={false} /> : undefined}
        detail={
          w?.days
            ? `Views ของ ${w.names} ${shortDay(w.first)} – ${shortDay(w.last)} · ไม่รวมบอท (ยอดดิบ GA4 ${num(w.raw)}) · ไม่แยกตามรายการ`
            : sites === undefined
              ? "กำลังโหลด…"
              : sites === null
                ? "อ่านข้อมูลเว็บไซต์ไม่ได้"
                : "ยังไม่มีข้อมูลเว็บไซต์ในช่วงนี้"
        }
      />
    </section>
  );
}
