"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import AuthGuard from "../../components/AuthGuard";
import { Bar, Change, ErrorCard, Findings, Hero, HeroStat, Kpi, Loading, PageHeader, Section } from "../../components/PageKit";
import { API_BASE, authFetch, getUserSections, isDemoUser } from "../../lib/auth";
import { fetchDeviceReport } from "../../lib/device";
import { extractAbcRows } from "../../reports/abc/AbcTable";
import { extractDebtRows } from "../../reports/debts/DebtsTable";
import type { FrozenStockData } from "../../reports/frozen-stock/FrozenStockClient";
import type { OverdueData } from "../../reports/overdue-debts/OverdueDebtsClient";
import type { MonthlyData } from "../../reports/sales-monthly/SalesMonthlyClient";
import { formatAmount, toNumber } from "../../reports/sales/salesData";
import type { RetailPlanData } from "../../retail/RetailClient";
import type { Dashboard } from "../DashboardClient";
import { demoInputs } from "./demoData";
import { Compared, ReceiptRow, ReceiptStats, Report, ReportInputs, buildReport, lastDayOf, monthName, shiftMonth } from "./monthlyReport";

const pad = (n: number) => String(n).padStart(2, "0");
const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
// Until the month is over, the last finished one is the useful default.
const defaultMonth = () => shiftMonth(currentMonth(), -1);

// A report that fails (no endpoint, no access, 1C error) only drops its block.
const safe = async <T,>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch (e) {
    console.warn("Monthly report part failed", e);
    return null;
  }
};

// The 1C MonthlyReport method: sales with cost, customers, items, days and cash receipts in one answer.
type MonthlyReportData = {
  Sales?: { Месяц?: string; Склад?: string; Сумма?: number | string; Себестоимость?: number | string }[];
  Partners?: { Месяц?: string; Партнер?: string; Сумма?: number | string }[];
  Items?: { Месяц?: string; Номенклатура?: string; Сумма?: number | string; Себестоимость?: number | string }[];
  Days?: { Дата?: string; Сумма?: number | string }[];
  Receipts?: ReceiptRow[];
  Hours?: ReportInputs["hours"];
  ErrorMessage?: string;
};

async function loadInputs(month: string): Promise<ReportInputs> {
  const get = <T,>(path: string) => safe(authFetch<T>(`${API_BASE}/${path}`));
  const end = lastDayOf(month);
  const start = `${month}-01`;
  const prevMonth = shiftMonth(month, -1);
  const prevEnd = lastDayOf(prevMonth);
  const monthly = (from: number, group = "") =>
    get<MonthlyData>(`sales-monthly?start=${shiftMonth(month, from)}-01&end=${end}${group ? `&group=${group}` : ""}`).then((r) => r?.Sales ?? null);

  // Debts, overdue, frozen stock, managers and plans always come from their own reports.
  const common = Promise.all([
    monthly(-1, "manager"),
    get<unknown>(`debts?start=${start}&end=${end}`).then((r) => (r ? extractDebtRows(r) : null)),
    get<OverdueData>(`overdue-debts?date=${end}`),
    get<OverdueData>(`overdue-debts?date=${prevEnd}`),
    get<FrozenStockData>(`frozen-stock?date=${end}&days=90`),
    getUserSections().retail ? safe(fetchDeviceReport<RetailPlanData>(`retail-plan?date=${end}`)) : Promise.resolve(null),
  ]);

  const one = await get<MonthlyReportData>(`monthly-report?month=${month}`);
  if (one && Array.isArray(one.Sales) && (!one.ErrorMessage || one.ErrorMessage === "200")) {
    const [managers, debts, overdue, overduePrev, frozen, plan] = await common;
    const itemsOf = (m: string) =>
      (one.Items ?? []).filter((i) => String(i.Месяц ?? "").startsWith(m)).map((i) => ({ Номенклатура: i.Номенклатура, СуммаВыручки: i.Сумма, Себестоимость: i.Себестоимость }));
    return {
      month,
      totals: one.Sales,
      partners: one.Partners ?? null,
      managers,
      items: one.Items ?? null,
      abc: itemsOf(month),
      abcPrev: itemsOf(prevMonth),
      debts,
      overdue,
      overduePrev,
      frozen,
      days: (one.Days ?? []).map((d) => ({ date: String(d.Дата ?? "").slice(0, 10), amount: toNumber(d.Сумма) })),
      plan,
      receipts: one.Receipts ?? null,
      hours: one.Hours ?? null,
    };
  }

  // No MonthlyReport method in this 1C: build the same from the existing reports.
  const [[managers, debts, overdue, overduePrev, frozen, plan], totals, partners, items, abc, abcPrev, dashboard] = await Promise.all([
    common,
    monthly(-12),
    monthly(-6, "partner"),
    monthly(-1, "item"),
    get<unknown>(`abc?start=${start}&end=${end}`).then((r) => (r ? extractAbcRows(r) : null)),
    get<unknown>(`abc?start=${prevMonth}-01&end=${prevEnd}`).then((r) => (r ? extractAbcRows(r) : null)),
    get<Dashboard>(`dashboard?date=${end}`),
  ]);

  const days = dashboard?.SalesByDay
    ?.map((d) => ({ date: String(d.Период ?? "").slice(0, 10), amount: toNumber(d.Сумма) }))
    .filter((d) => d.date.startsWith(month)) ?? null;

  return { month, totals, partners, managers, items, abc, abcPrev, debts, overdue, overduePrev, frozen, days, plan };
}

const pct = (current: number, base: number | null) => (base && base > 0 ? ((current - base) / base) * 100 : null);

function Trend({ report }: { report: Report }) {
  const max = Math.max(1, ...report.trend.map((t) => t.value));
  const lastYear = shiftMonth(report.month, -12);
  return (
    <div>
      <div className="flex h-40 items-end gap-1 sm:gap-1.5">
        {report.trend.map((t) => {
          const current = t.month === report.month;
          const ly = t.month === lastYear;
          return (
            <div key={t.month} className="flex flex-1 flex-col items-center gap-1" title={`${monthName(t.month)}: ${formatAmount(t.value)}`}>
              <div
                className={`w-full rounded-t-[5px] rounded-b-sm ${
                  current
                    ? "bg-gradient-to-b from-[#f3df6a] to-[#CFB40B]"
                    : ly
                      ? "bg-gradient-to-b from-[#14a39a] to-[#0f766e]"
                      : "bg-gradient-to-b from-[#9fd8bb] to-[#7cc6a1]"
                }`}
                style={{ height: `${Math.max(2, (t.value / max) * 130)}px` }}
              />
              <span className={`text-[10px] ${current ? "font-bold text-foreground" : "text-muted-foreground"}`}>{t.month.slice(5)}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-[11.5px] text-muted-foreground">
        <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] bg-[#CFB40B]" />Ընտրված ամիսը</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] bg-[#0f766e]" />Նույն ամիսը անցյալ տարի</span>
      </div>
    </div>
  );
}

function CompareTable({ rows, total, limit = 10, nameLabel }: { rows: Compared[]; total?: number; limit?: number; nameLabel: string }) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="px-1 py-1.5 pr-3 text-left font-semibold">{nameLabel}</th>
            <th className="px-2 py-1.5 text-right font-semibold">Այս ամիս</th>
            <th className="px-2 py-1.5 text-right font-semibold">Նախորդ</th>
            <th className="px-2 py-1.5 text-right font-semibold">Փոփոխ.</th>
            {total ? <th className="py-1.5 pl-2 pr-1 text-right font-semibold">Մասնաբաժին</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((r) => (
            <tr key={r.name} className="border-t border-border">
              <td className="max-w-[16rem] truncate px-1 py-2 pr-3" title={r.name}>{r.name}</td>
              <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatAmount(r.value)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">{formatAmount(r.prev)}</td>
              <td className="px-2 py-2 text-right text-xs"><Change value={pct(r.value, r.prev)} /></td>
              {total ? <td className="py-2 pl-2 pr-1 text-right tabular-nums text-muted-foreground">{((r.value / total) * 100).toFixed(1)}%</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Bars({ rows }: { rows: { label: string; value: number; note?: string; tone?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.label} className="text-sm">
          <div className="mb-1 flex justify-between gap-3">
            <span className="truncate">{r.label}</span>
            <span className="font-semibold tabular-nums text-muted-foreground">{r.note ?? formatAmount(r.value)}</span>
          </div>
          <Bar share={r.value / max} tone={r.tone} />
        </div>
      ))}
    </div>
  );
}

const WEEKDAYS = ["Երկ", "Երք", "Չրք", "Հնգ", "Ուրբ", "Շբթ", "Կիր"];

function Stat({ label, value, now, prev, invert }: { label: string; value: string; now: number; prev: number | null; invert?: boolean }) {
  return (
    <div className="rounded-xl bg-muted/60 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-extrabold tabular-nums">{value}</div>
      <div className="text-xs"><Change value={pct(now, prev)} invert={invert} /></div>
    </div>
  );
}

// Cash receipts: traffic, average receipt, items per receipt, discounts, returns, busy hours.
function ReceiptsBlock({ receipts, hours }: { receipts: NonNullable<Report["receipts"]>; hours: Report["hours"] }) {
  const { now, prev } = receipts;
  const discountPct = (s: ReceiptStats) => (s.sum + s.discount > 0 ? (s.discount / (s.sum + s.discount)) * 100 : 0);
  return (
    <Section title="🧾 Կտրոններ (ՀԴՄ)" hint="Հոսք և միջին կտրոն. փոփոխությունը նախորդ ամսվա համեմատ">
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
        <Stat label="Կտրոններ (գնորդներ)" value={formatAmount(now.checks)} now={now.checks} prev={prev?.checks ?? null} />
        <Stat label="Միջին կտրոն" value={formatAmount(now.average)} now={now.average} prev={prev?.average ?? null} />
        <Stat label="Ապրանք մեկ կտրոնում" value={now.perCheck.toFixed(1)} now={now.perCheck} prev={prev?.perCheck ?? null} />
        <Stat label="Զեղչեր" value={`${discountPct(now).toFixed(1)}%`} now={discountPct(now)} prev={prev ? discountPct(prev) : null} invert />
        <Stat label="Վերադարձներ" value={formatAmount(now.returnsSum)} now={now.returnsSum} prev={prev?.returnsSum ?? null} invert />
      </div>
      {receipts.byStore.length > 1 && (
        <div className="-mx-1 overflow-x-auto pt-1">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="px-1 py-1.5 pr-3 text-left font-semibold">Խանութ</th>
                <th className="px-2 py-1.5 text-right font-semibold">Կտրոններ</th>
                <th className="px-2 py-1.5 text-right font-semibold">Փոփոխ.</th>
                <th className="px-2 py-1.5 text-right font-semibold">Միջին կտրոն</th>
                <th className="py-1.5 pl-2 pr-1 text-right font-semibold">Փոփոխ.</th>
              </tr>
            </thead>
            <tbody>
              {receipts.byStore.map((s) => (
                <tr key={s.name} className="border-t border-border">
                  <td className="max-w-[16rem] truncate px-1 py-2 pr-3">{s.name}</td>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatAmount(s.now.checks)}</td>
                  <td className="px-2 py-2 text-right text-xs"><Change value={pct(s.now.checks, s.prev?.checks ?? null)} /></td>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatAmount(s.now.average)}</td>
                  <td className="py-2 pl-2 pr-1 text-right text-xs"><Change value={pct(s.now.average, s.prev?.average ?? null)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {hours && hours.length > 0 && (
        <div className="pt-1">
          <div className="mb-2 text-sm font-semibold">Գնորդները ըստ ժամերի</div>
          <div className="flex h-28 items-end gap-1">
            {hours.map((h) => {
              const max = Math.max(...hours.map((x) => x.checks));
              const peak = h.checks === max;
              return (
                <div key={h.hour} className="flex flex-1 flex-col items-center gap-1" title={`${h.hour}:00 · ${h.checks} կտրոն · ${formatAmount(h.sum)}`}>
                  <div
                    className={`w-full rounded-t-[4px] ${peak ? "bg-gradient-to-b from-[#f3df6a] to-[#CFB40B]" : "bg-gradient-to-b from-[#14a39a] to-[#0f766e]"}`}
                    style={{ height: `${Math.max(2, (h.checks / max) * 90)}px` }}
                  />
                  <span className="text-[10px] text-muted-foreground">{h.hour}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Section>
  );
}

function NameList({ rows }: { rows: { name: string; right: ReactNode; tone?: string }[] }) {
  return (
    <ul className="text-sm">
      {rows.map((r) => (
        <li key={r.name} className="flex justify-between gap-3 border-t border-border py-2 first:border-0">
          <span className="truncate">{r.name}</span>
          <span className={`whitespace-nowrap tabular-nums ${r.tone ?? ""}`}>{r.right}</span>
        </li>
      ))}
    </ul>
  );
}

export function ReportView({ report }: { report: Report }) {
  const r = report;
  return (
    <div className="space-y-3.5">
      <Hero tone="teal">
        <div className="grid gap-4 md:grid-cols-[1.3fr,1fr]">
          <div>
            <div className="text-sm opacity-80">Վաճառք · {monthName(r.month)}</div>
            <div className="mt-1 text-[38px] font-extrabold leading-tight tracking-tight tabular-nums md:text-5xl">{formatAmount(r.revenue)}</div>
            <div className="mt-2.5 flex flex-wrap gap-2 text-[13px] font-semibold">
              <span className="rounded-full bg-white/15 px-3 py-1">
                <Change value={pct(r.revenue, r.revenuePrev)} light /> նախորդ ամսից
              </span>
              <span className="rounded-full bg-white/15 px-3 py-1">
                <Change value={pct(r.revenue, r.revenueLastYear)} light /> անցյալ տարվանից
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-1">
            <HeroStat
              label="Համախառն մարժա"
              value={r.margin ? `${r.margin.pct.toFixed(1)}%` : "—"}
              note={r.margin ? `շահույթ՝ ${formatAmount(r.margin.revenue - r.margin.cost)}` : "ամսվա փակումից հետո"}
            />
            <HeroStat label={`Կանխատեսում՝ ${monthName(shiftMonth(r.month, 1))}`} value={r.forecast ? `≈ ${formatAmount(Math.round(r.forecast))}` : "—"} note="սեզոնայնությամբ, մոտավոր" />
          </div>
        </div>
      </Hero>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Kpi label="Դեբիտորական պարտք" value={r.receivables ? formatAmount(r.receivables.end) : "—"}>
          {r.receivables && (
            <div>
              ամսվա սկզբին՝ {formatAmount(r.receivables.start)} <Change value={pct(r.receivables.end, r.receivables.start)} invert />
            </div>
          )}
        </Kpi>
        <Kpi label="Ժամկետանց պարտք" value={r.overdue ? formatAmount(r.overdue.total) : "—"} tone={r.overdue && r.overdue.total > 0 ? "text-red-700" : undefined}>
          {r.overdue?.prev !== null && r.overdue && <div>նախորդ ամսվա վերջին՝ {formatAmount(r.overdue.prev!)}</div>}
        </Kpi>
        <div className="col-span-2 md:col-span-1">
          <Kpi label="Սառեցված ապրանք (90+ օր)" value={r.frozen ? formatAmount(r.frozen.cost) : "—"}>
            {r.frozen && <div>{r.frozen.items} դիրք, ինքնարժեքով</div>}
          </Kpi>
        </div>
      </div>

      <Findings title="Ուշադրություն դարձրեք" items={r.findings} empty="Էական փոփոխություններ չկան 👍" />

      <Section title="📊 Վաճառքը 13 ամսում">
        <Trend report={r} />
      </Section>

      {r.stores.length > 1 && (
        <Section title="🏪 Խանութներ / պահեստներ">
          <CompareTable rows={r.stores} total={r.revenue} nameLabel="Խանութ" limit={20} />
        </Section>
      )}

      {r.receipts && <ReceiptsBlock receipts={r.receipts} hours={r.hours} />}

      <div className="grid gap-3.5 lg:grid-cols-2">
        {r.plan && r.plan.length > 0 && (
          <Section title="🎯 Պլանի կատարում">
            <Bars
              rows={r.plan.map((p) => ({
                label: p.name,
                value: p.pct,
                note: `${p.pct.toFixed(0)}% · ${formatAmount(p.sales)} / ${formatAmount(p.plan)}`,
                tone: p.pct >= 100 ? "bg-gradient-to-r from-[#00613C] to-[#0b8a57]" : p.pct >= 90 ? "bg-amber-500" : "bg-red-500",
              }))}
            />
          </Section>
        )}
        {r.weekdays && (
          <Section
            title="📅 Միջին վաճառքը ըստ շաբաթվա օրերի"
            hint={r.bestDay ? `Լավագույն օրը՝ ${r.bestDay.date.slice(8, 10)}.${r.bestDay.date.slice(5, 7)} (${formatAmount(r.bestDay.amount)})` : undefined}
          >
            <Bars rows={r.weekdays.map((w) => ({ label: WEEKDAYS[w.day], value: w.average, tone: "bg-gradient-to-r from-[#0f766e] to-[#14a39a]" }))} />
          </Section>
        )}
        {r.frozen && r.frozen.byStore.length > 1 && (
          <Section title="🧊 Սառեցված ապրանք ըստ խանութների">
            <Bars rows={r.frozen.byStore.slice(0, 8).map((s) => ({ label: s.name, value: s.cost, tone: "bg-gradient-to-r from-[#1e40af] to-[#3b82f6]" }))} />
          </Section>
        )}
      </div>

      {r.customers.length > 0 && (
        <Section title="👥 Հաճախորդներ">
          <CompareTable rows={r.customers} total={r.revenue} nameLabel="Հաճախորդ" />
          <div className="grid gap-3 pt-1 md:grid-cols-2">
            <div className="rounded-xl bg-muted/50 p-3">
              <div className="text-sm font-semibold">Այս ամիս չեն գնել (կանոնավորներ)</div>
              {r.lostCustomers.length ? (
                <NameList rows={r.lostCustomers.map((c) => ({ name: c.name, right: `միջ. ${formatAmount(c.average)}`, tone: "text-muted-foreground" }))} />
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">Չկան 👍</p>
              )}
            </div>
            <div className="rounded-xl bg-muted/50 p-3">
              <div className="text-sm font-semibold">Նոր հաճախորդներ</div>
              <p className="mt-1 text-sm text-muted-foreground">
                {r.newCustomers.count ? `${r.newCustomers.count} հաճախորդ, ${formatAmount(r.newCustomers.sum)}` : "Չկան"}
              </p>
            </div>
          </div>
        </Section>
      )}

      <div className="grid gap-3.5 lg:grid-cols-2">
        {r.risingItems.length > 0 && (
          <Section title="📈 Ամենաշատն աճած ապրանքները">
            <CompareTable rows={r.risingItems} nameLabel="Ապրանք" />
          </Section>
        )}
        {r.fallingItems.length > 0 && (
          <Section title="📉 Ամենաշատն ընկած ապրանքները">
            <CompareTable rows={r.fallingItems} nameLabel="Ապրանք" />
          </Section>
        )}
      </div>

      {r.lossItems.length > 0 && (
        <Section title="🔻 Վաճառվել է ինքնարժեքից ցածր">
          <NameList rows={r.lossItems.map((i) => ({ name: i.name, right: `−${formatAmount(i.cost - i.revenue)}`, tone: "font-semibold text-red-700" }))} />
        </Section>
      )}

      <div className="grid gap-3.5 lg:grid-cols-2">
        {r.managers.length > 1 && (
          <Section title="🧑‍💼 Մենեջերներ">
            <CompareTable rows={r.managers} nameLabel="Մենեջեր" />
          </Section>
        )}
        {r.overdue && r.overdue.top.length > 0 && (
          <Section title="⏰ Ամենամեծ ժամկետանց պարտքերը">
            <NameList
              rows={r.overdue.top.map((d) => ({
                name: d.name,
                right: (
                  <>
                    <b>{formatAmount(d.amount)}</b> <span className="text-xs text-muted-foreground">· {d.days} օր</span>
                  </>
                ),
              }))}
            />
          </Section>
        )}
      </div>
    </div>
  );
}

function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const arrow = "flex h-10 w-9 items-center justify-center text-lg text-muted-foreground hover:text-foreground disabled:opacity-30";
  return (
    <div className="flex items-center rounded-2xl border-[1.5px] border-input bg-card shadow-sm">
      <button type="button" className={arrow} onClick={() => onChange(shiftMonth(month, -1))} aria-label="Նախորդ ամիսը">
        ‹
      </button>
      <label className="relative flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-sm font-semibold">
        <span aria-hidden>📅</span>
        {monthName(month)}
        <input
          type="month"
          value={month}
          max={currentMonth()}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="Ամիս"
        />
      </label>
      <button type="button" className={arrow} disabled={month >= currentMonth()} onClick={() => onChange(shiftMonth(month, 1))} aria-label="Հաջորդ ամիսը">
        ›
      </button>
    </div>
  );
}

function MonthlyReportView() {
  const [month, setMonth] = useState(defaultMonth);
  const [inputs, setInputs] = useState<ReportInputs | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    // ?demo=1: invented data for presentations, nothing asked from 1C.
    const demo = isDemoUser();
    (demo ? Promise.resolve(demoInputs(month)) : loadInputs(month))
      .then((res) => {
        if (cancelled) return;
        if (!res.totals) setError("Չհաջողվեց ստանալ վաճառքի տվյալները 1C-ից");
        setInputs(res);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [month]);

  const report = useMemo(() => (inputs && inputs.month === month ? buildReport(inputs) : null), [inputs, month]);

  return (
    <div className="App">
      <main className="container mx-auto max-w-5xl space-y-3.5 px-4 py-5 pb-20">
        <PageHeader
          back={{ href: "/dashboard", label: "Դաշբորդ" }}
          title="Ամսական ամփոփում"
          subtitle="Ղեկավարի համար՝ ամսվա գլխավորը մեկ էջում"
          right={<MonthPicker month={month} onChange={setMonth} />}
        />

        {error && <ErrorCard text={error} />}
        {loading && !report ? (
          <Loading text="Հավաքում ենք ամսվա տվյալները 1C-ից…" />
        ) : report && !error ? (
          <div className={`transition-opacity ${loading ? "opacity-60" : ""}`}>
            <ReportView report={report} />
          </div>
        ) : null}
      </main>
    </div>
  );
}

export default function MonthlyReportClient() {
  return (
    <AuthGuard section="dashboard">
      <MonthlyReportView />
    </AuthGuard>
  );
}
