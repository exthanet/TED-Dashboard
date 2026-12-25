"use client";
// The รายการ filter in the top bar, in LogoPicker's look: a round logo + name per program.
// Same rules as before (ProgramChecks): tick one or several, ทั้งหมด, or "เฉพาะ" for one alone.
import { useEffect, useRef, useState } from "react";
import { PROGRAM_NONE, programLabel, programList, programValue } from "@/lib/dashboard/programFilter";

/** A program's round logo: its short mark and colour (known shows fixed, others from their name). */
const KNOWN: Record<string, [string, string]> = {
  ถกไม่เถียง: ["ถก", "#e0262b"],
  ถกซิ่งดิวะ: ["ซิ่ง", "#f97316"],
  ถกใจคนค้นหมาป่า: ["หมา", "#b91c1c"],
  เงินทองของจริง: ["฿", "#ca8a04"],
  "TERO News": ["TN", "#1d4ed8"],
  "Off Script Off Record": ["OS", "#111827"],
  Kidsfun: ["KF", "#16a34a"],
  Hitzradio: ["HZ", "#7c3aed"],
  "BetterTrade 2026": ["BT", "#0891b2"],
  PROMO: ["PR", "#64748b"],
};
const PALETTE = ["#0f766e", "#9333ea", "#db2777", "#0369a1", "#a16207", "#4d7c0f"];
export function programLogo(name: string): [string, string] {
  if (KNOWN[name]) return KNOWN[name];
  const latin = name.match(/[A-Za-z0-9]+/g);
  const mark = latin && latin.length > 1 ? latin.slice(0, 2).map((w) => w[0]).join("").toUpperCase() : name.replace(/\s/g, "").slice(0, 2);
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return [mark, PALETTE[h % PALETTE.length]];
}

function Logo({ name }: { name: string }) {
  const [mark, color] = programLogo(name);
  return (
    <span className="lp-logo pp-logo" style={{ background: color }} aria-hidden="true">
      {mark}
    </span>
  );
}

/**
 * `only`: the programs this page has; the others are listed but can't be ticked.
 * `uncheckAll`: what unticking ทั้งหมด picks (the dashboard's default program).
 */
export function ProgramPicker({ value, onChange, options: all, only, uncheckAll }: { value: string; onChange: (v: string) => void; options: string[]; only?: readonly string[]; uncheckAll?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = programList(value);
  const options = only ? all.filter((o) => only.includes(o)) : all;
  const others = only ? all.filter((o) => !only.includes(o)) : [];
  const picked = list || options;
  const every = options.length > 0 && options.every((o) => picked.includes(o));

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggle = (o: string) => onChange(programValue(picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o], all));

  // The button: one program = its logo; several = up to three logos stacked; all = "ทุกรายการ".
  const face = !list ? (
    <span className="lp-logo pp-logo pp-all" aria-hidden="true">
      ALL
    </span>
  ) : list.length === 1 ? (
    <Logo name={list[0]} />
  ) : (
    <span className="pp-stack" aria-hidden="true">
      {list.slice(0, 3).map((p) => (
        <Logo key={p} name={p} />
      ))}
    </span>
  );
  const text = !list ? "ทุกรายการ" : list.length === 0 ? "ยังไม่ได้เลือกรายการ" : list.length === 1 ? list[0] : `${list.length} รายการ`;

  return (
    <div className="lp pp" ref={box}>
      <button type="button" className="lp-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={`รายการ: ${programLabel(value)}`} title={programLabel(value)} onClick={() => setOpen((v) => !v)}>
        {face}
        <span className="lp-name">{text}</span>
      </button>
      {open && (
        <div className="lp-menu pp-menu" role="listbox" aria-multiselectable="true" aria-label="รายการ">
          <label className="pp-row pp-all-row">
            <input
              type="checkbox"
              checked={every}
              ref={(el) => {
                if (el) el.indeterminate = !every && picked.length > 0;
              }}
              onChange={() => onChange(!every ? "ALL" : uncheckAll && options.includes(uncheckAll) ? uncheckAll : PROGRAM_NONE)}
            />
            <span className="lp-logo pp-logo pp-all" aria-hidden="true">
              ALL
            </span>
            <span>
              ทุกรายการ<small>{options.length} รายการ</small>
            </span>
          </label>
          {options.map((o) => (
            <label key={o} className={`pp-row ${list && picked.includes(o) ? "on" : ""}`}>
              <input type="checkbox" checked={picked.includes(o)} onChange={() => toggle(o)} />
              <Logo name={o} />
              <span className="pp-name">{o}</span>
              <button
                type="button"
                className="pp-only"
                onClick={(e) => {
                  e.preventDefault();
                  onChange(programValue([o], all));
                  setOpen(false);
                }}
              >
                เฉพาะ
              </button>
            </label>
          ))}
          {others.map((o) => (
            <label key={o} className="pp-row pp-off" title="ไม่มีข้อมูลของรายการนี้ในหน้านี้">
              <input type="checkbox" checked={false} disabled readOnly />
              <Logo name={o} />
              <span className="pp-name">{o}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
