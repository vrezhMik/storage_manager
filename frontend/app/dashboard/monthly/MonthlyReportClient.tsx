"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AuthGuard from "../../components/AuthGuard";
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
import { Compared, Level, ReceiptRow, ReceiptStats, Report, ReportInputs, buildReport, lastDayOf, monthName, shiftMonth } from "./monthlyReport";

const cardClass = "rounded-xl border bg-card text-card-foreground shadow p-5";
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

function Change({ value, invert }: { value: number | null; invert?: boolean }) {
  if (value === null || !Number.isFinite(value)) return <span className="text-muted-foreground">—</span>;
  const good = invert ? value <= 0 : value >= 0;
  return (
    <span className={`font-semibold ${good ? "text-emerald-700" : "text-red-700"}`}>
      {value >= 0 ? "▲" : "▼"} {Math.abs(value).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%
    </span>
  );
}

function Kpi({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className={`${cardClass} space-y-1`}>
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold tabular-nums text-foreground">{value}</div>
      <div className="text-xs text-muted-foreground space-y-0.5">{children}</div>
    </div>
  );
}

const DOT: Record<Level, string> = { bad: "bg-red-500", warn: "bg-amber-500", good: "bg-emerald-500", info: "bg-sky-500" };

function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <div className={`${cardClass} space-y-3`}>
      <div>
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Trend({ report }: { report: Report }) {
  const max = Math.max(1, ...report.trend.map((t) => t.value));
  const lastYear = shiftMonth(report.month, -12);
  return (
    <div className="flex h-40 items-end gap-1">
      {report.trend.map((t) => {
        const current = t.month === report.month;
        const ly = t.month === lastYear;
        return (
          <div key={t.month} className="flex flex-1 flex-col items-center gap-1" title={`${monthName(t.month)}: ${formatAmount(t.value)}`}>
            <div
              className={`w-full rounded-t ${current ? "bg-primary" : ly ? "bg-amber-400" : "bg-primary/30"}`}
              style={{ height: `${Math.max(2, (t.value / max) * 130)}px` }}
            />
            <span className={`text-[10px] ${current ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{t.month.slice(5)}</span>
          </div>
        );
      })}
    </div>
  );
}

function CompareTable({ rows, total, limit = 10, nameLabel }: { rows: Compared[]; total?: number; limit?: number; nameLabel: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="py-1 pr-3 text-left font-medium">{nameLabel}</th>
            <th className="py-1 px-2 text-right font-medium">Այս ամիս</th>
            <th className="py-1 px-2 text-right font-medium">Նախորդ</th>
            <th className="py-1 px-2 text-right font-medium">Փոփոխ.</th>
            {total ? <th className="py-1 pl-2 text-right font-medium">Մասնաբաժին</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((r) => (
            <tr key={r.name} className="border-t">
              <td className="py-1.5 pr-3 max-w-[16rem] truncate" title={r.name}>{r.name}</td>
              <td className="py-1.5 px-2 text-right tabular-nums">{formatAmount(r.value)}</td>
              <td className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">{formatAmount(r.prev)}</td>
              <td className="py-1.5 px-2 text-right text-xs"><Change value={pct(r.value, r.prev)} /></td>
              {total ? <td className="py-1.5 pl-2 text-right tabular-nums text-muted-foreground">{((r.value / total) * 100).toFixed(1)}%</td> : null}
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
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate">{r.label}</span>
            <span className="tabular-nums text-muted-foreground">{r.note ?? formatAmount(r.value)}</span>
          </div>
          <div className="mt-1 h-2 rounded bg-muted">
            <div className={`h-2 rounded ${r.tone ?? "bg-primary"}`} style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const WEEKDAYS = ["Երկ", "Երք", "Չրք", "Հնգ", "Ուրբ", "Շբթ", "Կիր"];

function Stat({ label, value, now, prev, invert }: { label: string; value: string; now: number; prev: number | null; invert?: boolean }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-bold tabular-nums">{value}</div>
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
      <div className="grid gap-3 grid-cols-2 md:grid-cols-5">
        <Stat label="Կտրոններ (գնորդներ)" value={formatAmount(now.checks)} now={now.checks} prev={prev?.checks ?? null} />
        <Stat label="Միջին կտրոն" value={formatAmount(now.average)} now={now.average} prev={prev?.average ?? null} />
        <Stat label="Ապրանք մեկ կտրոնում" value={now.perCheck.toFixed(1)} now={now.perCheck} prev={prev?.perCheck ?? null} />
        <Stat label="Զեղչեր" value={`${discountPct(now).toFixed(1)}%`} now={discountPct(now)} prev={prev ? discountPct(prev) : null} invert />
        <Stat label="Վերադարձներ" value={formatAmount(now.returnsSum)} now={now.returnsSum} prev={prev?.returnsSum ?? null} invert />
      </div>
      {receipts.byStore.length > 1 && (
        <div className="overflow-x-auto pt-2">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="py-1 pr-3 text-left font-medium">Խանութ</th>
                <th className="py-1 px-2 text-right font-medium">Կտրոններ</th>
                <th className="py-1 px-2 text-right font-medium">Փոփոխ.</th>
                <th className="py-1 px-2 text-right font-medium">Միջին կտրոն</th>
                <th className="py-1 pl-2 text-right font-medium">Փոփոխ.</th>
              </tr>
            </thead>
            <tbody>
              {receipts.byStore.map((s) => (
                <tr key={s.name} className="border-t">
                  <td className="py-1.5 pr-3 max-w-[16rem] truncate">{s.name}</td>
                  <td className="py-1.5 px-2 text-right tabular-nums">{formatAmount(s.now.checks)}</td>
                  <td className="py-1.5 px-2 text-right text-xs"><Change value={pct(s.now.checks, s.prev?.checks ?? null)} /></td>
                  <td className="py-1.5 px-2 text-right tabular-nums">{formatAmount(s.now.average)}</td>
                  <td className="py-1.5 pl-2 text-right text-xs"><Change value={pct(s.now.average, s.prev?.average ?? null)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {hours && hours.length > 0 && (
        <div className="pt-2">
          <div className="text-sm font-medium mb-2">Գնորդները ըստ ժամերի</div>
          <div className="flex h-28 items-end gap-1">
            {hours.map((h) => {
              const max = Math.max(...hours.map((x) => x.checks));
              return (
                <div key={h.hour} className="flex flex-1 flex-col items-center gap-1" title={`${h.hour}:00 · ${h.checks} կտրոն · ${formatAmount(h.sum)}`}>
                  <div className="w-full rounded-t bg-primary/70" style={{ height: `${Math.max(2, (h.checks / max) * 90)}px` }} />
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

export function ReportView({ report }: { report: Report }) {
  const r = report;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-3">
        <Kpi label="Վաճառք" value={formatAmount(r.revenue)}>
          <div>նախորդ ամսվա համեմատ <Change value={pct(r.revenue, r.revenuePrev)} /></div>
          <div>անցյալ տարվա համեմատ <Change value={pct(r.revenue, r.revenueLastYear)} /></div>
        </Kpi>
        <Kpi label="Համախառն մարժա" value={r.margin ? `${r.margin.pct.toFixed(1)}%` : "—"}>
          {r.margin ? (
            <>
              <div>շահույթ՝ {formatAmount(r.margin.revenue - r.margin.cost)}</div>
              {r.margin.pctPrev !== null && <div>նախորդ ամիս՝ {r.margin.pctPrev.toFixed(1)}%</div>}
            </>
          ) : (
            <div>Ինքնարժեքը հասանելի կլինի ամսվա փակումից հետո</div>
          )}
        </Kpi>
        <Kpi label="Դեբիտորական պարտք" value={r.receivables ? formatAmount(r.receivables.end) : "—"}>
          {r.receivables && <div>ամսվա սկզբին՝ {formatAmount(r.receivables.start)} <Change value={pct(r.receivables.end, r.receivables.start)} invert /></div>}
        </Kpi>
        <Kpi label="Ժամկետանց պարտք" value={r.overdue ? formatAmount(r.overdue.total) : "—"}>
          {r.overdue?.prev !== null && r.overdue && <div>նախորդ ամսվա վերջին՝ {formatAmount(r.overdue.prev!)}</div>}
        </Kpi>
        <Kpi label="Սառեցված ապրանք (90+ օր)" value={r.frozen ? formatAmount(r.frozen.cost) : "—"}>
          {r.frozen && <div>{r.frozen.items} դիրք, ինքնարժեքով</div>}
        </Kpi>
        <Kpi label={`Կանխատեսում՝ ${monthName(shiftMonth(r.month, 1))}`} value={r.forecast ? `≈ ${formatAmount(r.forecast)}` : "—"}>
          <div>անցյալ տարվա սեզոնայնությամբ, մոտավոր</div>
        </Kpi>
      </div>

      <Section title="⚠️ Ուշադրություն դարձրեք" hint="Ավտոմատ եզրակացություններ ամսվա թվերից">
        {r.findings.length === 0 ? (
          <p className="text-sm text-muted-foreground">Էական փոփոխություններ չկան 👍</p>
        ) : (
          <ul className="space-y-2">
            {r.findings.map((f, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[f.level]}`} />
                <span>{f.text}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Վաճառքը 13 ամսում" hint="Կանաչ՝ ընտրված ամիսը, դեղին՝ նույն ամիսը անցյալ տարի">
        <Trend report={r} />
      </Section>

      {r.stores.length > 1 && (
        <Section title="🏪 Խանութներ / պահեստներ">
          <CompareTable rows={r.stores} total={r.revenue} nameLabel="Խանութ" limit={20} />
        </Section>
      )}

      {r.receipts && <ReceiptsBlock receipts={r.receipts} hours={r.hours} />}

      <div className="grid gap-4 lg:grid-cols-2">
        {r.plan && r.plan.length > 0 && (
          <Section title="🎯 Պլանի կատարում">
            <Bars
              rows={r.plan.map((p) => ({
                label: p.name,
                value: p.pct,
                note: `${p.pct.toFixed(0)}% · ${formatAmount(p.sales)} / ${formatAmount(p.plan)}`,
                tone: p.pct >= 100 ? "bg-emerald-500" : p.pct >= 90 ? "bg-amber-500" : "bg-red-500",
              }))}
            />
          </Section>
        )}
        {r.weekdays && (
          <Section title="📅 Միջին վաճառքը ըստ շաբաթվա օրերի" hint={r.bestDay ? `Լավագույն օրը՝ ${r.bestDay.date.slice(8, 10)}.${r.bestDay.date.slice(5, 7)} (${formatAmount(r.bestDay.amount)})` : undefined}>
            <Bars rows={r.weekdays.map((w) => ({ label: WEEKDAYS[w.day], value: w.average }))} />
          </Section>
        )}
        {r.frozen && r.frozen.byStore.length > 1 && (
          <Section title="🧊 Սառեցված ապրանք ըստ խանութների">
            <Bars rows={r.frozen.byStore.slice(0, 8).map((s) => ({ label: s.name, value: s.cost, tone: "bg-sky-500" }))} />
          </Section>
        )}
      </div>

      {r.customers.length > 0 && (
        <Section title="👥 Հաճախորդներ">
          <CompareTable rows={r.customers} total={r.revenue} nameLabel="Հաճախորդ" />
          <div className="grid gap-4 md:grid-cols-2 pt-2">
            <div>
              <div className="text-sm font-medium">Այս ամիս չեն գնել (կանոնավորներ)</div>
              {r.lostCustomers.length ? (
                <ul className="mt-1 text-sm space-y-1">
                  {r.lostCustomers.map((c) => (
                    <li key={c.name} className="flex justify-between gap-3">
                      <span className="truncate">{c.name}</span>
                      <span className="tabular-nums text-muted-foreground">միջ. {formatAmount(c.average)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">Չկան 👍</p>
              )}
            </div>
            <div>
              <div className="text-sm font-medium">Նոր հաճախորդներ</div>
              <p className="mt-1 text-sm text-muted-foreground">
                {r.newCustomers.count ? `${r.newCustomers.count} հաճախորդ, ${formatAmount(r.newCustomers.sum)}` : "Չկան"}
              </p>
            </div>
          </div>
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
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
          <ul className="text-sm space-y-1">
            {r.lossItems.map((i) => (
              <li key={i.name} className="flex justify-between gap-3">
                <span className="truncate">{i.name}</span>
                <span className="tabular-nums text-red-700">−{formatAmount(i.cost - i.revenue)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {r.managers.length > 1 && (
          <Section title="🧑‍💼 Մենեջերներ">
            <CompareTable rows={r.managers} nameLabel="Մենեջեր" />
          </Section>
        )}
        {r.overdue && r.overdue.top.length > 0 && (
          <Section title="⏰ Ամենամեծ ժամկետանց պարտքերը">
            <ul className="text-sm space-y-1">
              {r.overdue.top.map((d) => (
                <li key={d.name} className="flex justify-between gap-3">
                  <span className="truncate">{d.name}</span>
                  <span className="tabular-nums">
                    {formatAmount(d.amount)} <span className="text-xs text-muted-foreground">· {d.days} օր</span>
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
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
      <main className="container mx-auto px-4 py-6 pb-20 space-y-4">
        <div className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <Link href="/dashboard" className="text-xs text-primary hover:underline">← Դաշբորդ</Link>
            <h2 className="text-xl font-semibold text-foreground">Ամսական ամփոփում</h2>
            <p className="text-sm text-muted-foreground">{monthName(month)} · ղեկավարի համար</p>
          </div>
          <input
            type="month"
            value={month}
            max={currentMonth()}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm"
            aria-label="Ամիս"
          />
        </div>

        {error && (
          <div className={cardClass}>
            <p className="text-sm text-red-600">{error}</p>
          </div>
        )}
        {loading && !report ? (
          <div className={`${cardClass} space-y-2`}>
            <p className="text-sm text-muted-foreground">Հավաքում ենք ամսվա տվյալները 1C-ից…</p>
            <div className="h-4 w-1/2 rounded bg-muted animate-pulse" />
            <div className="h-4 w-1/3 rounded bg-muted animate-pulse" />
          </div>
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
