"use client";

import { ComponentType, ReactNode, SVGProps, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import AuthGuard from "../components/AuthGuard";
import TrendIcon from "../UI/TrendIcon";
import WalletIcon from "../UI/WalletIcon";
import WarehouseIcon from "../UI/WarehouseIcon";
import { API_BASE, authFetch } from "../lib/auth";
import { formatDisplayDate } from "../reports/components/DateRangeModal";
import { formatAmount, toNumber } from "../reports/sales/salesData";

// 1C returns { Date, SalesToday, SalesMonth, SalesPrevMonth, DebtsTotal, DebtsOverdue?,
// SalesByDay: [{ Период, Сумма }], TopItems: [{ Номенклатура, Сумма }],
// TopPartners: [{ Партнер, Сумма }] }.
export type Dashboard = {
  Date?: string;
  SalesToday?: number | string;
  SalesMonth?: number | string;
  SalesPrevMonth?: number | string;
  DebtsTotal?: number | string;
  DebtsOverdue?: number | string;
  SalesByDay?: { Период?: string; Сумма?: number | string }[];
  TopItems?: { Номенклатура?: string; Сумма?: number | string }[];
  TopPartners?: { Партнер?: string; Сумма?: number | string }[];
};

const pad = (n: number) => String(n).padStart(2, "0");
const toIsoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => toIsoDate(new Date());
const parseIso = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const shiftDay = (iso: string, by: number) => {
  const d = parseIso(iso);
  d.setDate(d.getDate() + by);
  return toIsoDate(d);
};

// The 30 days ending at `end`, so days without sales still get a (zero) bar.
const last30Days = (end: string) => Array.from({ length: 30 }, (_, i) => shiftDay(end, i - 29));

const WEEKDAYS = ["Կիր", "Երկ", "Երք", "Չրք", "Հնգ", "Ուրբ", "Շբթ"];
const MONTHS = ["հունվարի", "փետրվարի", "մարտի", "ապրիլի", "մայիսի", "հունիսի", "հուլիսի", "օգոստոսի", "սեպտեմբերի", "հոկտեմբերի", "նոյեմբերի", "դեկտեմբերի"];
const longDate = (iso: string) => {
  const d = parseIso(iso);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
const isWeekend = (iso: string) => [0, 6].includes(parseIso(iso).getDay());

const pct = (part: number, whole: number) =>
  `${((part / whole) * 100).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`;

const optionalNumber = (value: unknown) =>
  value === undefined || value === null || value === "" ? null : toNumber(value);

const cardClass = "rounded-2xl border bg-card text-card-foreground shadow-sm";

function Change({ value, label, light }: { value: number | null; label?: string; light?: boolean }) {
  if (value === null || !Number.isFinite(value)) return null;
  const up = value >= 0;
  const color = light ? (up ? "text-[#a7f3c9]" : "text-red-200") : up ? "text-emerald-700" : "text-red-700";
  return (
    <span>
      <b className={color}>
        {up ? "▲" : "▼"} {Math.abs(value).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%
      </b>
      {label && <span className={light ? "" : "text-muted-foreground"}> {label}</span>}
    </span>
  );
}

function DatePicker({ date, onChange }: { date: string; onChange: (d: string) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const atToday = date >= today();
  const arrow = "flex h-10 w-9 items-center justify-center text-lg text-muted-foreground hover:text-foreground disabled:opacity-30";
  return (
    <div className="flex items-center rounded-2xl border-[1.5px] border-input bg-card shadow-sm">
      <button type="button" className={arrow} onClick={() => onChange(shiftDay(date, -1))} aria-label="Նախորդ օրը">
        ‹
      </button>
      <label className="relative flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-foreground">
        <span aria-hidden>📅</span>
        <span className="hidden sm:inline">{longDate(date)}</span>
        <span className="sm:hidden">{formatDisplayDate(date).slice(0, 5)}</span>
        <input
          ref={inputRef}
          type="date"
          value={date}
          max={today()}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          onClick={() => inputRef.current?.showPicker?.()}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="Ամսաթիվ"
        />
      </label>
      <button type="button" className={arrow} disabled={atToday} onClick={() => onChange(shiftDay(date, 1))} aria-label="Հաջորդ օրը">
        ›
      </button>
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 0);
  if (max === 0) return null;
  const step = 300 / Math.max(values.length - 1, 1);
  const points = values.map((v, i) => `L${(i * step).toFixed(1)} ${(58 - (v / max) * 50).toFixed(1)}`).join(" ");
  return (
    <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full opacity-[0.16]" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden>
      <path d={`M0 60 ${points} L300 60 Z`} fill="#fff" />
    </svg>
  );
}

function Kpi({ label, value, children }: { label: ReactNode; value: string; children?: ReactNode }) {
  return (
    <div className={`${cardClass} p-4`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-xl font-extrabold tabular-nums text-foreground sm:text-[22px]">{value}</div>
      {children && <div className="mt-1 text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

function SalesChart({ days, selected, total, average }: { days: { date: string; amount: number }[]; selected: string; total: number; average: number }) {
  const max = Math.max(...days.map((d) => d.amount), 0);
  return (
    <div className={`${cardClass} p-4 sm:p-5`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-bold text-foreground">Վաճառք վերջին 30 օրում</h3>
        <span className="text-sm font-semibold text-muted-foreground tabular-nums">{formatAmount(total)}</span>
      </div>
      {max === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Տվյալներ չկան</p>
      ) : (
        <>
          <div className="relative mt-4 flex h-32 items-end gap-[2px] sm:h-44 sm:gap-[3px]">
            {average > 0 && (
              <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-[#CFB40B]/80" style={{ bottom: `${(average / max) * 100}%` }}>
                <span className="absolute -top-5 right-0 hidden rounded bg-card px-1 text-[11px] font-bold text-[#8a7400] sm:block">
                  միջին {formatAmount(average)}
                </span>
              </div>
            )}
            {days.map((day) => (
              <div
                key={day.date}
                title={`${longDate(day.date)}: ${formatAmount(day.amount)}`}
                className={`flex-1 rounded-t-[5px] rounded-b-sm transition-opacity hover:opacity-80 ${
                  day.date === selected
                    ? "bg-gradient-to-b from-[#f3df6a] to-[#CFB40B]"
                    : isWeekend(day.date)
                      ? "bg-gradient-to-b from-[#9fd8bb] to-[#7cc6a1]"
                      : "bg-gradient-to-b from-[#0b8a57] to-[#00613C]"
                }`}
                style={{ height: `${day.amount > 0 ? Math.max((day.amount / max) * 100, 2) : 0}%` }}
              />
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground tabular-nums">
            <span>{formatDisplayDate(days[0].date).slice(0, 5)}</span>
            <span>{formatDisplayDate(days[14].date).slice(0, 5)}</span>
            <span>{formatDisplayDate(days[29].date).slice(0, 5)}</span>
          </div>
          <div className="mt-2 hidden gap-4 text-[11.5px] text-muted-foreground sm:flex">
            <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] bg-[#00613C]" />Աշխատանքային օր</span>
            <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] bg-[#7cc6a1]" />Շաբաթ-կիրակի</span>
            <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] bg-[#CFB40B]" />Ընտրված օրը</span>
          </div>
        </>
      )}
    </div>
  );
}

const MEDALS = ["bg-[#CFB40B] text-white", "bg-slate-300 text-slate-700", "bg-[#e2b48a] text-[#5b3412]"];

function TopList({ title, rows, whole }: { title: string; rows: { name: string; amount: number }[]; whole: number }) {
  const max = Math.max(...rows.map((r) => r.amount), 0);
  return (
    <div className={`${cardClass} p-4 sm:p-5`}>
      <h3 className="flex items-baseline justify-between font-bold text-foreground">
        {title} <span className="text-xs font-semibold text-muted-foreground">ամիս</span>
      </h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Տվյալներ չկան</p>
      ) : (
        <ol className="mt-2">
          {rows.map((row, idx) => (
            <li key={`${row.name}-${idx}`} className="flex items-center gap-2.5 border-t border-border py-2.5 first:border-0">
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${MEDALS[idx] ?? "bg-muted text-muted-foreground"}`}>
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate text-foreground" title={row.name}>{row.name}</span>
                  <span className="whitespace-nowrap font-bold tabular-nums text-foreground">
                    {formatAmount(row.amount)}
                    {whole > 0 && <span className="ml-1.5 text-[11px] font-semibold text-muted-foreground">{pct(row.amount, whole).replace(/,\d%$/, "%")}</span>}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#00613C] to-[#0b8a57]" style={{ width: `${max > 0 ? (row.amount / max) * 100 : 0}%` }} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const ANALYSIS: { href: "/dashboard/monthly" | "/dashboard/cash-flow" | "/dashboard/lost-sales"; label: string; hint: string; Icon: ComponentType<SVGProps<SVGSVGElement>>; tone: string }[] = [
  { href: "/dashboard/monthly", label: "Ամսական ամփոփում", hint: "Եզրակացություններ և խորհուրդներ", Icon: TrendIcon, tone: "from-[#0f766e] to-[#14a39a]" },
  { href: "/dashboard/cash-flow", label: "Դրամական հոսքեր", hint: "13 շաբաթ առաջ", Icon: WalletIcon, tone: "from-[#1e40af] to-[#3b82f6]" },
  { href: "/dashboard/lost-sales", label: "Կորած վաճառքներ", hint: "Ինչ չվաճառվեց", Icon: WarehouseIcon, tone: "from-[#3730a3] to-[#6366f1]" },
];

export default function DashboardClient() {
  const [date, setDate] = useState(today);
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    authFetch<Dashboard>(`${API_BASE}/dashboard?date=${date}`, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setData(res ?? {});
      })
      .catch((err: any) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        console.error("Dashboard failed", err);
        setError("Չհաջողվեց ստանալ տվյալները");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [date]);

  return (
    <AuthGuard section="dashboard">
      <DashboardView date={date} onDateChange={setDate} data={data} loading={loading} error={error} />
    </AuthGuard>
  );
}

type ViewProps = {
  date: string;
  onDateChange: (date: string) => void;
  data: Dashboard | null;
  loading: boolean;
  error: string | null;
};

// Presentation only, so it can be rendered without the API.
export function DashboardView({ date, onDateChange, data, loading, error }: ViewProps) {
  const days = useMemo(() => {
    const byDay = new Map<string, number>();
    (data?.SalesByDay ?? []).forEach((row) => {
      const day = String(row.Период ?? "").slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + toNumber(row.Сумма));
    });
    return last30Days(date).map((day) => ({ date: day, amount: byDay.get(day) ?? 0 }));
  }, [data, date]);

  const topItems = (data?.TopItems ?? []).map((r) => ({ name: String(r.Номенклатура ?? "—"), amount: toNumber(r.Сумма) }));
  const topPartners = (data?.TopPartners ?? []).map((r) => ({ name: String(r.Партнер ?? "—"), amount: toNumber(r.Сумма) }));

  const salesToday = optionalNumber(data?.SalesToday);
  const month = toNumber(data?.SalesMonth);
  const prevMonth = toNumber(data?.SalesPrevMonth);
  const debts = optionalNumber(data?.DebtsTotal);
  const overdue = optionalNumber(data?.DebtsOverdue);

  const total30 = days.reduce((s, d) => s + d.amount, 0);
  const average = Math.round(total30 / days.length);
  const best = days.reduce((b, d) => (d.amount > b.amount ? d : b), days[0]);
  const yesterday = days[days.length - 2]?.amount ?? 0;
  const selected = parseIso(date);
  const daysInMonth = new Date(selected.getFullYear(), selected.getMonth() + 1, 0).getDate();
  const forecast = month > 0 ? (month / selected.getDate()) * daysInMonth : null;
  const monthChange = prevMonth > 0 ? ((month - prevMonth) / prevMonth) * 100 : null;
  const todayChange = salesToday !== null && yesterday > 0 ? ((salesToday - yesterday) / yesterday) * 100 : null;
  const isToday = date === today();

  return (
    <div className="App">
      <main className="container mx-auto max-w-5xl space-y-3.5 px-4 py-5 pb-20">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[22px] font-bold text-foreground sm:text-2xl">
              <span className="text-[#CFB40B]">Flexit</span> Դաշբորդ
            </h2>
            <p className="hidden text-sm text-muted-foreground sm:block">Ողջ ընկերության վաճառքը և պարտքերը</p>
          </div>
          <DatePicker date={date} onChange={onDateChange} />
        </div>

        {error ? (
          <div className={`${cardClass} p-5`}>
            <p className="text-sm text-red-600">{error}</p>
          </div>
        ) : loading && !data ? (
          <div className="space-y-3.5">
            <div className="h-44 animate-pulse rounded-3xl bg-gradient-to-br from-[#023a23] via-[#00613C] to-[#0b8a57] opacity-70" />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className={`${cardClass} space-y-2 p-4`}>
                  <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                  <div className="h-6 w-2/3 animate-pulse rounded bg-muted" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className={`space-y-3.5 transition-opacity ${loading ? "opacity-60" : ""}`}>
            <div className="relative grid gap-3 overflow-hidden rounded-3xl bg-gradient-to-br from-[#023a23] via-[#00613C] to-[#0b8a57] p-5 text-white md:grid-cols-[1.3fr,1fr] md:gap-4 md:p-6">
              <Sparkline values={days.map((d) => d.amount)} />
              <div className="relative">
                <div className="text-sm opacity-80">Վաճառք ամսվա սկզբից</div>
                <div className="mt-1 text-[38px] font-extrabold leading-tight tracking-tight tabular-nums md:text-5xl">{formatAmount(month)}</div>
                {monthChange !== null ? (
                  <div className="mt-2.5 inline-flex rounded-full bg-white/15 px-3 py-1 text-[13px] font-semibold">
                    <Change value={monthChange} light />
                    <span className="ml-1 hidden sm:inline">նախորդ ամսվա նույն օրերի համեմատ</span>
                    <span className="ml-1 sm:hidden">նախորդ ամսից</span>
                  </div>
                ) : (
                  <div className="mt-2.5 text-xs opacity-75">Նախորդ ամսվա տվյալ չկա</div>
                )}
              </div>
              <div className="relative grid grid-cols-2 gap-2.5 md:grid-cols-1">
                <div className="rounded-2xl bg-white/10 px-3.5 py-3">
                  <div className="text-xs opacity-75">{isToday ? "Այսօր" : formatDisplayDate(date).slice(0, 5)}</div>
                  <div className="text-lg font-extrabold tabular-nums md:text-[22px]">{salesToday === null ? "—" : formatAmount(salesToday)}</div>
                  {todayChange !== null && (
                    <div className="text-xs font-semibold text-[#f3df6a]">
                      {todayChange >= 0 ? "▲" : "▼"} {Math.abs(todayChange).toFixed(0)}%<span className="hidden md:inline"> նախորդ օրվանից</span>
                    </div>
                  )}
                </div>
                <div className="rounded-2xl bg-white/10 px-3.5 py-3">
                  <div className="text-xs opacity-75">Միջին օրական</div>
                  <div className="text-lg font-extrabold tabular-nums md:text-[22px]">{formatAmount(average)}</div>
                  <div className="hidden text-xs font-semibold text-[#f3df6a] md:block">30 օրվա միջինը</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <div className={`${cardClass} order-last col-span-2 p-4 md:order-none md:col-span-1`}>
                <div className="text-xs text-muted-foreground">Դեբիտորական պարտք</div>
                <div className="mt-0.5 text-xl font-extrabold tabular-nums text-foreground sm:text-[22px]">{debts === null ? "—" : formatAmount(debts)}</div>
                {overdue !== null && (
                  <>
                    <div className="mt-2 h-[7px] overflow-hidden rounded-full bg-emerald-50">
                      <div className="h-full bg-red-600" style={{ width: `${debts ? Math.min(100, (overdue / debts) * 100) : 0}%` }} />
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      որից ուշացած՝{" "}
                      <b className={overdue > 0 ? "text-red-700" : "text-emerald-700"}>
                        {formatAmount(overdue)}
                        {overdue > 0 && debts ? ` (${pct(overdue, debts)})` : ""}
                      </b>
                    </div>
                  </>
                )}
              </div>
              <Kpi label={<><span className="sm:hidden">Լավագույն օր</span><span className="hidden sm:inline">Լավագույն օրը (30 օր)</span></>} value={best && best.amount > 0 ? formatAmount(best.amount) : "—"}>
                {best && best.amount > 0 ? <><span className="sm:hidden">{formatDisplayDate(best.date).slice(0, 5)}</span><span className="hidden sm:inline">{longDate(best.date)}</span></> : null}
              </Kpi>
              <Kpi label={<><span className="sm:hidden">Կանխատեսում</span><span className="hidden sm:inline">Ամսվա կանխատեսում</span></>} value={forecast === null ? "—" : formatAmount(Math.round(forecast))}>
                <span className="hidden sm:inline">ներկա տեմպով՝ </span>ամսվա վերջում
              </Kpi>
            </div>

            <SalesChart days={days} selected={date} total={total30} average={average} />

            <div className="grid gap-2.5 md:grid-cols-3 md:gap-3">
              {ANALYSIS.map(({ href, label, hint, Icon, tone }) => (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-3 rounded-2xl bg-gradient-to-br ${tone} p-3.5 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md md:min-h-[112px] md:flex-col md:items-start md:justify-between md:p-4`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Icon className="h-5 w-5 text-[#f3df6a]" />
                  </span>
                  <span>
                    <span className="block text-[15.5px] font-bold">{label}</span>
                    <span className="block text-xs opacity-85">{hint}</span>
                  </span>
                </Link>
              ))}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <TopList title="Թոփ 5 ապրանք" rows={topItems} whole={month} />
              <TopList title="Թոփ 5 գործընկեր" rows={topPartners} whole={month} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
