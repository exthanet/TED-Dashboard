"use client";
// A dropdown whose button and rows are a round logo + a name (+ a small line under it):
// the platform switch in a platform report, and later the website picker.
// Arrow keys move, Enter picks, Esc or a click outside closes.
import { useEffect, useRef, useState, type ReactNode } from "react";

export interface LogoPickerItem {
  id: string;
  label: string;
  sub?: string;
  /** What goes inside the round logo: a mark, an image or a few letters. */
  logo: ReactNode;
  /** The circle's background. */
  color?: string;
}

export function LogoPicker({ items, value, onChange, label, size = "md" }: { items: LogoPickerItem[]; value: string; onChange: (id: string) => void; label: string; size?: "md" | "lg" }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const picked = items.find((x) => x.id === value) || items[0];

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", away);
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    box.current?.querySelector<HTMLButtonElement>(".lp-btn")?.focus();
  };
  const keys = (e: React.KeyboardEvent) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("li") || [])];
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") (e.preventDefault(), rows[Math.min(rows.length - 1, i + 1)]?.focus());
    else if (e.key === "ArrowUp") (e.preventDefault(), rows[Math.max(0, i - 1)]?.focus());
    else if (e.key === "Escape") (e.stopPropagation(), setOpen(false), box.current?.querySelector<HTMLButtonElement>(".lp-btn")?.focus());
  };
  const circle = (x: LogoPickerItem) => (
    <span className="lp-logo" style={{ background: x.color || "#64748b" }} aria-hidden="true">
      {x.logo}
    </span>
  );

  return (
    <div className={`lp lp-${size}`} ref={box}>
      <button type="button" className="lp-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${picked.label}`} onClick={() => setOpen((o) => !o)}>
        {circle(picked)}
        <span className="lp-name">{picked.label}</span>
      </button>
      {open && (
        <ul className="lp-menu" role="listbox" aria-label={label} ref={list} onKeyDown={keys}>
          {items.map((x) => (
            <li
              key={x.id}
              role="option"
              tabIndex={-1}
              aria-selected={x.id === picked.id}
              onClick={() => choose(x.id)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), choose(x.id))}
            >
              {circle(x)}
              <span>
                {x.label}
                {x.sub && <small>{x.sub}</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
