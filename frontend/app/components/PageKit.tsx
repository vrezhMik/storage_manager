"use client";

import { ReactNode, useRef } from "react";
import Link from "next/link";
import type { Route } from "next";

// Shared look of the report pages: the same cards, header and colours as the home page.

export const TONE = {
  forest: "from-[#023a23] via-[#00613C] to-[#0b8a57]",
  teal: "from-[#0b5e58] via-[#0f766e] to-[#14a39a]",
  ocean: "from-[#1e3a8a] via-[#1e40af] to-[#3b82f6]",
  indigo: "from-[#312e81] via-[#3730a3] to-[#6366f1]",
} as const;
export type Tone = keyof typeof TONE;

export const card = "rounded-2xl border bg-card text-card-foreground shadow-sm";

export function PageHeader({ title, subtitle, back, right }: { title: ReactNode; subtitle?: ReactNode; back?: { href: Route; label: string }; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#00613C] hover:underline">
            ‹ {back.label}
          </Link>
        )}
        <h2 className="text-[22px] font-bold leading-tight text-foreground sm:text-2xl">{title}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

// The coloured summary card at the top of a page.
export function Hero({ tone = "forest", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <div className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${TONE[tone]} p-5 text-white md:p-6 ${className}`}>{children}</div>;
}

// A small box inside the hero.
export function HeroStat({ label, value, note, tone }: { label: ReactNode; value: ReactNode; note?: ReactNode; tone?: "bad" }) {
  return (
    <div className={`rounded-2xl px-3.5 py-3 ${tone === "bad" ? "bg-red-500/30" : "bg-white/10"}`}>
      <div className="text-xs opacity-75">{label}</div>
      <div className="text-lg font-extrabold tabular-nums md:text-[22px]">{value}</div>
      {note && <div className="text-xs font-semibold text-[#f3df6a]">{note}</div>}
    </div>
  );
}

export function Kpi({ label, value, tone, children }: { label: ReactNode; value: ReactNode; tone?: string; children?: ReactNode }) {
  return (
    <div className={`${card} p-4`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-0.5 text-xl font-extrabold tabular-nums sm:text-[22px] ${tone ?? "text-foreground"}`}>{value}</div>
      {children && <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

export function Section({ title, hint, right, children, className = "" }: { title: ReactNode; hint?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`${card} min-w-0 space-y-3 p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-foreground">{title}</h3>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

export type Level = "bad" | "warn" | "good" | "info";
const DOT: Record<Level, string> = { bad: "bg-red-500", warn: "bg-amber-500", good: "bg-emerald-500", info: "bg-sky-500" };

// Conclusions from the figures, like the home page's attention card.
export function Findings({ title = "Ինչին ուշադրություն դարձնել", items, empty }: { title?: string; items: { level: Level; text: ReactNode }[]; empty?: string }) {
  const serious = items.some((i) => i.level === "bad" || i.level === "warn");
  return (
    <div className={`rounded-2xl border p-4 ${serious ? "border-amber-300 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
      <div className={`text-sm font-bold ${serious ? "text-amber-900" : "text-emerald-900"}`}>{serious ? "⚠️" : "✅"} {title}</div>
      {items.length === 0 ? (
        <p className="mt-1 text-sm text-emerald-900">{empty ?? "Էական փոփոխություններ չկան"}</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {items.map((f, i) => (
            <li key={i} className="flex gap-2.5 text-sm text-foreground">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[f.level]}`} />
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// A row of choices, like the price check tabs.
export function Segmented<T extends string | number>({ options, value, onChange, disabled }: { options: { value: T; label: ReactNode }[]; value: T | null; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-2xl bg-muted p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`rounded-xl px-3 py-1.5 text-sm font-semibold transition disabled:opacity-60 ${
            value === o.value ? "bg-background text-[#00613C] shadow" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Change({ value, invert, light }: { value: number | null; invert?: boolean; light?: boolean }) {
  if (value === null || !Number.isFinite(value)) return <span className={light ? "opacity-60" : "text-muted-foreground"}>—</span>;
  const good = invert ? value <= 0 : value >= 0;
  const color = light ? (good ? "text-[#a7f3c9]" : "text-red-200") : good ? "text-emerald-700" : "text-red-700";
  return (
    <b className={`font-bold ${color}`}>
      {value >= 0 ? "▲" : "▼"} {Math.abs(value).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%
    </b>
  );
}

// A thin bar; the marker shows where the value should be by now.
export function Bar({ share, tone = "bg-gradient-to-r from-[#00613C] to-[#0b8a57]", marker, tall }: { share: number; tone?: string; marker?: number; tall?: boolean }) {
  return (
    <div className={`relative rounded-full bg-muted ${tall ? "h-3.5" : "h-2"}`}>
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(share, 1)) * 100}%` }} />
      {marker !== undefined && <div className="absolute -bottom-1 -top-1 w-0.5 rounded bg-foreground/70" style={{ left: `${Math.min(marker, 1) * 100}%` }} />}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => toIso(new Date());
export const shiftDay = (iso: string, by: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return toIso(new Date(y, m - 1, d + by));
};
const WEEKDAYS = ["Կիր", "Երկ", "Երք", "Չրք", "Հնգ", "Ուրբ", "Շբթ"];
const MONTHS = ["հունվարի", "փետրվարի", "մարտի", "ապրիլի", "մայիսի", "հունիսի", "հուլիսի", "օգոստոսի", "սեպտեմբերի", "հոկտեմբերի", "նոյեմբերի", "դեկտեմբերի"];
export const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${d} ${MONTHS[m - 1]}`;
};

// A date with ‹ › for the day before and after; the middle opens the calendar.
export function DatePicker({ date, onChange }: { date: string; onChange: (d: string) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const arrow = "flex h-10 w-9 items-center justify-center text-lg text-muted-foreground hover:text-foreground disabled:opacity-30";
  return (
    <div className="flex items-center rounded-2xl border-[1.5px] border-input bg-card shadow-sm">
      <button type="button" className={arrow} onClick={() => onChange(shiftDay(date, -1))} aria-label="Նախորդ օրը">
        ‹
      </button>
      <label className="relative flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-foreground">
        <span aria-hidden>📅</span>
        <span className="hidden sm:inline">{longDate(date)}</span>
        <span className="sm:hidden">{`${date.slice(8, 10)}.${date.slice(5, 7)}`}</span>
        <input
          ref={inputRef}
          type="date"
          value={date}
          max={todayIso()}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          onClick={() => inputRef.current?.showPicker?.()}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="Ամսաթիվ"
        />
      </label>
      <button type="button" className={arrow} disabled={date >= todayIso()} onClick={() => onChange(shiftDay(date, 1))} aria-label="Հաջորդ օրը">
        ›
      </button>
    </div>
  );
}

export function Loading({ text }: { text?: string }) {
  return (
    <div className="space-y-3.5">
      <div className="h-40 animate-pulse rounded-3xl bg-muted" />
      {text && <p className="text-sm text-muted-foreground">{text}</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={`${card} space-y-2 p-4`}>
            <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
            <div className="h-6 w-2/3 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ErrorCard({ text }: { text: string }) {
  return (
    <div className={`${card} p-5`}>
      <p className="text-sm text-red-600">{text}</p>
    </div>
  );
}
