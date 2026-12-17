"use client";
// One platform's board from รายงานรวมแพลตฟอร์ม (PlatformStudio / TvStudio), opened over the
// overview from the Cross Platform totals. Same rows, range and comparison as that report;
// a dropdown at the top (round logo + name) moves between platforms without closing.
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import type { RecordRow } from "@/lib/dashboard/types";
import { inRange } from "@/lib/dashboard/platformReport";
import { DIGITAL } from "@/lib/dashboard/platformStudio";
import { PlatformStudio, TvStudio } from "@/components/dashboard/sections/PlatformStudio";
import { ClipDetailPanel } from "@/components/dashboard/sections/ClipDetailPanel";
import { LogoPicker, type LogoPickerItem } from "@/components/dashboard/shared/LogoPicker";
import { PlatformMark } from "@/components/dashboard/shared/PlatformMark";
import { compact, num } from "@/lib/dashboard/format";

const thDate = (iso: string) => (iso ? new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${iso}T00:00:00Z`)) : "");
const PLATFORMS = [...DIGITAL, "TV"] as const;

export function PlatformReportModal({
  platform,
  onClose,
  rows,
  allRows,
  startDate,
  endDate,
  comparePeriod,
  latestDate,
  canDeepDive,
}: {
  /** "Facebook", "TikTok", "YouTube", "Instagram" or "TV"; null = closed. */
  platform: string | null;
  onClose: () => void;
  /** Rows passing the filters except platform and date (as รายงานรวมแพลตฟอร์ม). */
  rows: RecordRow[];
  allRows: RecordRow[];
  startDate: string;
  endDate: string;
  comparePeriod: { start: string; end: string } | null;
  latestDate: string;
  canDeepDive: boolean;
}) {
  const [shown, setShown] = useState(platform);
  const [opened, setOpened] = useState<RecordRow | null>(null);
  useEffect(() => setShown(platform), [platform]);
  useEffect(() => {
    if (!platform) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !opened && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [platform, opened, onClose]);

  const cur = useMemo(() => inRange(rows, startDate, endDate), [rows, startDate, endDate]);
  // The picker: each platform's round logo, name, and its views + posts in this range.
  const pickerItems = useMemo<LogoPickerItem[]>(
    () =>
      PLATFORMS.map((p) => {
        const list = cur.filter((r) => r.platform === p);
        const tv = p === "TV";
        const total = list.reduce((a, r) => a + (tv ? r.audienceTotal + r.gmmAudience : r.views), 0);
        return {
          id: p,
          label: tv ? "TV Rating" : p,
          sub: list.length ? (tv ? `ผู้ชม ${compact(total)} · ${num(list.length)} วันออกอากาศ` : `${compact(total)} วิว · ${num(list.length)} โพสต์`) : "ไม่มีข้อมูลในช่วงนี้",
          logo: tv ? <b>TV</b> : <PlatformMark platform={p} size={17} />,
          color: tv ? "#f59e0b" : "#ffffff",
        };
      }),
    [cur],
  );
  const prev = useMemo(() => (comparePeriod ? inRange(rows, comparePeriod.start, comparePeriod.end) : []), [rows, comparePeriod]);
  if (!platform || !shown) return null;
  const of = (list: RecordRow[]) => list.filter((r) => r.platform === shown);
  const c = of(cur);
  const compareText = comparePeriod ? `เทียบ ${thDate(comparePeriod.start)} – ${thDate(comparePeriod.end)}` : "";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="source-modal platform-modal platform-report" onClick={(e) => e.stopPropagation()}>
        {opened && <ClipDetailPanel clip={opened} allRows={allRows} latestDate={latestDate} onClose={() => setOpened(null)} />}
        <button className="close" onClick={onClose} aria-label="ปิด">
          <X size={18} />
        </button>
        <div className="platform-modal-head">
          <div>
            <h2 className="sr-only">{shown === "TV" ? "TV Rating" : shown}</h2>
            <LogoPicker items={pickerItems} value={shown} onChange={setShown} label="แพลตฟอร์ม" size="lg" />
            <p className="growth-sub">
              {thDate(startDate)} – {thDate(endDate)} · ตามตัวกรองด้านบน{compareText ? ` · % ${compareText}` : ""}
            </p>
          </div>
        </div>
        {!c.length ? (
          <p className="growth-notice">ไม่มีข้อมูล {shown} ในช่วงและตัวกรองนี้</p>
        ) : shown === "TV" ? (
          <TvStudio cur={c} prev={of(prev)} mine={of(rows)} startDate={startDate} endDate={endDate} compareText={compareText} />
        ) : (
          <PlatformStudio
            platform={shown as (typeof DIGITAL)[number]}
            cur={c}
            prev={of(prev)}
            mine={of(rows)}
            startDate={startDate}
            endDate={endDate}
            latestDate={latestDate}
            compareText={compareText}
            canDeepDive={canDeepDive}
            onOpen={setOpened}
          />
        )}
      </section>
    </div>
  );
}
