import type { ReactNode } from "react";

export function Kpi({
  tone,
  icon,
  label,
  value,
  detail,
  growth,
  all,
  spark,
  onOpen,
  openLabel,
}: {
  tone: string;
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  detail: React.ReactNode;
  /** % change badge(s) shown beside the value. */
  growth?: React.ReactNode;
  /** The same number for every program, while the รายการ filter picks some. */
  all?: React.ReactNode;
  /** A small line chart of the value over the selected dates (Sparkline). */
  spark?: ReactNode;
  /** Click (or Enter) opens a page, e.g. ผู้ติดตาม; `openLabel` names it for screen readers. */
  onOpen?: () => void;
  openLabel?: string;
}) {
  const hasAll = all !== undefined && all !== null;
  return (
    <article
      className={`kpi-card ${tone}${onOpen ? " kpi-link" : ""}`}
      {...(onOpen
        ? { role: "button", tabIndex: 0, "aria-label": openLabel, onClick: onOpen, onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen()) }
        : {})}
    >
      <div className="kpi-icon">{icon}</div>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
        {spark}
        {(growth || hasAll) && (
          <div className="kpi-growth-row">
            {growth}
            {hasAll && <span className="kpi-all">ทุกรายการ <b>{all}</b></span>}
          </div>
        )}
        <small>{detail}</small>
      </div>
    </article>
  );
}
