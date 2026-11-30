"use client";

import { useEffect, useState } from "react";

export type DateRange = { start: string; end: string };

// Dates are kept as YYYY-MM-DD (the <input type="date"> value format).
const toInputDate = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const defaultDateRange = (): DateRange => {
  const today = new Date();
  return {
    start: toInputDate(new Date(today.getFullYear(), today.getMonth(), 1)),
    end: toInputDate(today),
  };
};

export const formatDisplayDate = (value: string) => {
  const [y, m, d] = value.split("-");
  return y && m && d ? `${d}.${m}.${y}` : value;
};

// Ready periods, so most reports need one tap instead of two dates.
export const PRESETS: { key: string; label: string; range: () => DateRange }[] = [
  { key: "today", label: "Այսօր", range: () => ({ start: toInputDate(new Date()), end: toInputDate(new Date()) }) },
  {
    key: "yesterday",
    label: "Երեկ",
    range: () => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      return { start: toInputDate(d), end: toInputDate(d) };
    },
  },
  {
    key: "week",
    label: "Այս շաբաթ",
    range: () => {
      const d = new Date();
      const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
      return { start: toInputDate(monday), end: toInputDate(d) };
    },
  },
  { key: "month", label: "Այս ամիս", range: defaultDateRange },
  {
    key: "prevMonth",
    label: "Նախորդ ամիս",
    range: () => {
      const d = new Date();
      return { start: toInputDate(new Date(d.getFullYear(), d.getMonth() - 1, 1)), end: toInputDate(new Date(d.getFullYear(), d.getMonth(), 0)) };
    },
  },
  {
    key: "quarter",
    label: "Վերջին 3 ամիս",
    range: () => {
      const d = new Date();
      return { start: toInputDate(new Date(d.getFullYear(), d.getMonth() - 2, 1)), end: toInputDate(d) };
    },
  },
  {
    key: "year",
    label: "Այս տարի",
    range: () => {
      const d = new Date();
      return { start: toInputDate(new Date(d.getFullYear(), 0, 1)), end: toInputDate(d) };
    },
  },
];

// The preset a range matches, if any.
export const presetOf = (range: DateRange | null) => PRESETS.find((p) => {
  if (!range) return false;
  const r = p.range();
  return r.start === range.start && r.end === range.end;
});

export function PresetChips({ value, onPick, className = "" }: { value: DateRange | null; onPick: (range: DateRange) => void; className?: string }) {
  const active = presetOf(value)?.key;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {PRESETS.map((p) => (
        <button
          key={p.key}
          type="button"
          onClick={() => onPick(p.range())}
          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
            active === p.key ? "bg-[#00613C] text-white shadow-sm" : "bg-muted text-muted-foreground hover:text-foreground"
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

type Props = {
  open: boolean;
  title: string;
  initial?: DateRange;
  onClose: () => void;
  onSubmit: (range: DateRange) => void;
};

const inputClass =
  "w-full rounded-xl border-[1.5px] border-input bg-transparent px-3 py-2.5 text-sm font-semibold outline-none focus:border-[#00613C]";

export default function DateRangeModal({ open, title, initial, onClose, onSubmit }: Props) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const range = initial ?? defaultDateRange();
    setStart(range.start);
    setEnd(range.end);
    setError(null);
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!start || !end) {
      setError("Նշեք երկու ամսաթվերը");
      return;
    }
    if (start > end) {
      setError("Սկիզբը չի կարող լինել վերջից հետո");
      return;
    }
    onSubmit({ start, end });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 px-3 pb-3 sm:items-center sm:px-4 sm:pb-0" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="date-range-title"
        className="w-full max-w-md space-y-4 rounded-3xl border bg-card p-5 text-card-foreground shadow-xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div>
          <h2 id="date-range-title" className="text-lg font-bold text-foreground">
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">Ընտրեք ժամանակահատվածը</p>
        </div>
        {/* A ready period shows the report right away. */}
        <PresetChips value={start && end ? { start, end } : null} onPick={onSubmit} />
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">Սկիզբ</span>
            <input type="date" className={inputClass} value={start} max={end || undefined} onChange={(e) => setStart(e.target.value)} required />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">Վերջ</span>
            <input type="date" className={inputClass} value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} required />
          </label>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 items-center justify-center rounded-2xl border-[1.5px] border-input px-4 text-sm font-semibold hover:bg-accent"
          >
            Չեղարկել
          </button>
          <button type="submit" className="inline-flex h-11 items-center justify-center rounded-2xl bg-[#00613C] px-4 text-sm font-bold text-white shadow hover:bg-[#03643c]/90">
            Ցուցադրել
          </button>
        </div>
      </form>
    </div>
  );
}
