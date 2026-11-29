"use client";

import { Fragment, ReactNode, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AuthGuard from "../../components/AuthGuard";
import ExcelButton from "../../components/ExcelButton";
import { API_BASE, authFetch, isDemoUser } from "../../lib/auth";
import { downloadXlsx } from "../../lib/excel";
import type { OverdueData } from "../../reports/overdue-debts/OverdueDebtsClient";
import { formatAmount } from "../../reports/sales/salesData";
import { CashFlowData, Forecast, FlowItem, Receivable, SCENARIOS, Scenario, buildForecast } from "./cashFlow";
import { demoCashFlow } from "./demo";

const cardClass = "rounded-xl border bg-card text-card-foreground shadow p-5";
const DOT = { bad: "bg-red-500", warn: "bg-amber-500", good: "bg-emerald-500", info: "bg-sky-500" } as const;
const KIND: Record<FlowItem["kind"], string> = {
  customer: "Հաճախորդ",
  overdue: "Ժամկետանց պարտք",
  retail: "Մանրածախ",
  supplier: "Մատակարար",
  planned: "Վճարման հայտ",
  expense: "Ծախս",
};
const weekLabel = (start: string) => `${start.slice(8, 10)}.${start.slice(5, 7)}`;

function Kpi({ label, value, tone, children }: { label: string; value: string; tone?: string; children?: ReactNode }) {
  return (
    <div className={`${cardClass} space-y-1`}>
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold tabular-nums ${tone ?? "text-foreground"}`}>{value}</div>
      <div className="text-xs text-muted-foreground">{children}</div>
    </div>
  );
}

// Bars: money in (up, green) and out (down, red) per week; line: balance at the week's end.
function Chart({ f }: { f: Forecast }) {
  const W = 1000, H = 300, PAD = 40;
  const maxFlow = Math.max(1, ...f.weeks.map((w) => Math.max(w.inflow, w.outflow)));
  const balances = f.weeks.map((w) => w.closing).concat(f.cash);
  const maxB = Math.max(1, ...balances), minB = Math.min(0, ...balances);
  const step = (W - PAD * 2) / f.weeks.length;
  const mid = H / 2;
  const barH = (v: number) => (v / maxFlow) * (H / 2 - 30);
  const yB = (v: number) => 20 + ((maxB - v) / (maxB - minB || 1)) * (H - 40);
  const points = f.weeks.map((w, i) => `${PAD + step * i + step / 2},${yB(w.closing)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full h-auto">
      <line x1={PAD} x2={W - PAD} y1={mid} y2={mid} stroke="currentColor" className="text-border" />
      {f.weeks.map((w, i) => {
        const x = PAD + step * i + step * 0.18;
        const bw = step * 0.64;
        return (
          <g key={w.start}>
            <rect x={x} y={mid - barH(w.inflow)} width={bw} height={barH(w.inflow)} rx={3} className="fill-emerald-500/70" />
            <rect x={x} y={mid} width={bw} height={barH(w.outflow)} rx={3} className="fill-red-500/60" />
            <text x={x + bw / 2} y={H + 18} textAnchor="middle" className="fill-muted-foreground" fontSize={12}>{weekLabel(w.start)}</text>
          </g>
        );
      })}
      <line x1={PAD} x2={W - PAD} y1={yB(0)} y2={yB(0)} stroke="#ef4444" strokeDasharray="6 5" strokeWidth={1.5} />
      <polyline points={points} fill="none" stroke="#0f5132" strokeWidth={3} strokeLinejoin="round" />
      {f.weeks.map((w, i) => (
        <circle key={w.start} cx={PAD + step * i + step / 2} cy={yB(w.closing)} r={w.closing < 0 ? 6 : 4} className={w.closing < 0 ? "fill-red-600" : "fill-[#0f5132]"} />
      ))}
    </svg>
  );
}

const exportForecast = (f: Forecast, scenarioName: string) =>
  downloadXlsx(`Դրամական հոսքեր ${f.today}`, [
    {
      name: "Ըստ շաբաթների",
      title: ["Դրամական հոսքերի կանխատեսում, 13 շաբաթ", `${f.today} · սցենար՝ ${scenarioName}`],
      columns: [
        { header: "Շաբաթ", width: 14 },
        { header: "Սկզբում", numeric: true },
        { header: "Մուտք", numeric: true },
        { header: "Ելք", numeric: true },
        { header: "Վերջում", numeric: true },
      ],
      rows: f.weeks.map((w) => ({ cells: [weekLabel(w.start), w.opening, w.inflow, w.outflow, w.closing], bold: w.closing < 0 })),
    },
    {
      name: "Մանրամասն",
      columns: [{ header: "Շաբաթ", width: 12 }, { header: "Տեսակ", width: 18 }, { header: "Ում / ինչ", width: 40 }, { header: "Գումար", numeric: true }],
      rows: f.weeks.flatMap((w) => w.items.map((i) => ({ cells: [weekLabel(w.start), KIND[i.kind], i.label, Math.round(i.amount)] }))),
    },
  ]);

export function CashFlowView() {
  const demo = isDemoUser();
  const [data, setData] = useState<CashFlowData | null>(null);
  const [receivables, setReceivables] = useState<Receivable[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<keyof typeof SCENARIOS | "custom">("base");
  const [scenario, setScenario] = useState<Scenario>(SCENARIOS.base.value);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (demo) {
      const d = demoCashFlow();
      setData(d.data);
      setReceivables(d.receivables);
      setLoading(false);
      return;
    }
    Promise.all([
      authFetch<CashFlowData>(`${API_BASE}/cash-flow`).catch(() => null),
      authFetch<OverdueData>(`${API_BASE}/cash-flow/debts`).catch(() => null),
    ])
      .then(([cash, debts]) => {
        if (!cash || (cash.ErrorMessage && cash.ErrorMessage !== "200")) setError("Չհաջողվեց ստանալ դրամական միջոցների տվյալները 1C-ից");
        setData(cash);
        setReceivables((debts?.Debts as Receivable[] | undefined) ?? []);
      })
      .finally(() => setLoading(false));
  }, [demo]);

  const f = useMemo(() => (data ? buildForecast(data, receivables, scenario) : null), [data, receivables, scenario]);
  const choose = (key: keyof typeof SCENARIOS) => {
    setPreset(key);
    setScenario(SCENARIOS[key].value);
  };
  const tweak = (patch: Partial<Scenario>) => {
    setPreset("custom");
    setScenario((s) => ({ ...s, ...patch }));
  };
  const scenarioName = preset === "custom" ? "Ձեռքով" : SCENARIOS[preset].label;

  return (
    <div className="App">
      <main className="container mx-auto px-4 py-6 pb-20 space-y-4">
        <div className={`${cardClass} space-y-4`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Link href="/dashboard" className="text-xs text-primary hover:underline">← Դաշբորդ</Link>
              <h2 className="text-xl font-semibold text-foreground">Դրամական հոսքերի կանխատեսում</h2>
              <p className="text-sm text-muted-foreground">Հաջորդ 13 շաբաթը. կբավականացնի՞ գումարը</p>
            </div>
            {f && <ExcelButton onExport={() => exportForecast(f, scenarioName)} />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(SCENARIOS) as (keyof typeof SCENARIOS)[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => choose(key)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${preset === key ? "bg-primary text-primary-foreground shadow" : "border border-input hover:bg-accent"}`}
              >
                {SCENARIOS[key].label}
              </button>
            ))}
            {preset === "custom" && <span className="rounded-full bg-muted px-3 py-1 text-sm">Ձեռքով</span>}
          </div>
          <div className="grid gap-4 md:grid-cols-3 text-sm">
            <label className="space-y-1">
              <div className="flex justify-between"><span>Հաճախորդները ուշացնում են</span><b>{scenario.delayDays} օր</b></div>
              <input type="range" min={0} max={45} step={1} value={scenario.delayDays} onChange={(e) => tweak({ delayDays: Number(e.target.value) })} className="w-full accent-[#0f5132]" />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between"><span>Կհավաքվի պարտքերից</span><b>{scenario.collectPct}%</b></div>
              <input type="range" min={40} max={100} step={5} value={scenario.collectPct} onChange={(e) => tweak({ collectPct: Number(e.target.value) })} className="w-full accent-[#0f5132]" />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between"><span>Մանրածախ հասույթ</span><b>{scenario.retailPct}%</b></div>
              <input type="range" min={60} max={130} step={5} value={scenario.retailPct} onChange={(e) => tweak({ retailPct: Number(e.target.value) })} className="w-full accent-[#0f5132]" />
            </label>
          </div>
        </div>

        {error && <div className={cardClass}><p className="text-sm text-red-600">{error}</p></div>}
        {loading && <div className={cardClass}><p className="text-sm text-muted-foreground">Հաշվում ենք կանխատեսումը…</p></div>}

        {f && !error && (
          <>
            <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
              <Kpi label="Գումարը հիմա" value={formatAmount(f.cash)}>
                բանկ և դրամարկղ, դրամով
                {f.otherCurrencies.length > 0 && <div>{f.otherCurrencies.map((c) => `${formatAmount(c.amount)} ${c.currency}`).join(" · ")}</div>}
              </Kpi>
              <Kpi label="Ամենացածր կետը" value={formatAmount(f.lowest.balance)} tone={f.lowest.balance < 0 ? "text-red-700" : "text-foreground"}>
                {weekLabel(f.lowest.week.start)}-ի շաբաթում
              </Kpi>
              <Kpi label="13 շաբաթ հետո" value={formatAmount(f.weeks[f.weeks.length - 1].closing)}>
                մուտք {formatAmount(f.totals.inflow)} · ելք {formatAmount(f.totals.outflow)}
              </Kpi>
              <Kpi label="Մշտական ծախսեր" value={f.totals.monthlyExpenses ? formatAmount(f.totals.monthlyExpenses) : "—"}>ամսական, ավտոմատ գտնված</Kpi>
            </div>

            <div className={`${cardClass} space-y-2`}>
              <h3 className="text-base font-semibold">⚠️ Ինչին ուշադրություն դարձնել</h3>
              <ul className="space-y-2">
                {f.findings.map((x, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[x.level]}`} />
                    <span>{x.text}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className={`${cardClass} space-y-2`}>
              <div>
                <h3 className="text-base font-semibold">Մուտքեր, ելքեր և մնացորդ ըստ շաբաթների</h3>
                <p className="text-xs text-muted-foreground">Կանաչ՝ մուտք, կարմիր՝ ելք, գիծը՝ մնացորդը շաբաթվա վերջում, կետագիծը՝ զրո</p>
              </div>
              <Chart f={f} />
            </div>

            <div className={`${cardClass} space-y-2`}>
              <h3 className="text-base font-semibold">Ըստ շաբաթների <span className="text-xs font-normal text-muted-foreground">(սեղմեք շաբաթի վրա՝ մանրամասների համար)</span></h3>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th className="py-1 pr-3 text-left font-medium">Շաբաթ</th>
                      <th className="py-1 px-2 text-right font-medium">Սկզբում</th>
                      <th className="py-1 px-2 text-right font-medium">Մուտք</th>
                      <th className="py-1 px-2 text-right font-medium">Ելք</th>
                      <th className="py-1 pl-2 text-right font-medium">Վերջում</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.weeks.map((w) => (
                      <Fragment key={w.start}>
                        <tr className={`border-t cursor-pointer hover:bg-accent ${w.closing < 0 ? "bg-red-50" : ""}`} onClick={() => setOpen(open === w.index ? null : w.index)}>
                          <td className="py-1.5 pr-3">{open === w.index ? "▾" : "▸"} {weekLabel(w.start)}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">{formatAmount(w.opening)}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums text-emerald-700">+{formatAmount(w.inflow)}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums text-red-700">−{formatAmount(w.outflow)}</td>
                          <td className={`py-1.5 pl-2 text-right tabular-nums font-semibold ${w.closing < 0 ? "text-red-700" : ""}`}>{formatAmount(w.closing)}</td>
                        </tr>
                        {open === w.index && (
                          <tr>
                            <td colSpan={5} className="bg-muted/40 px-3 py-2">
                              {w.items.length === 0 ? (
                                <span className="text-xs text-muted-foreground">Շարժ չկա</span>
                              ) : (
                                <ul className="space-y-1 text-xs">
                                  {w.items.map((i, k) => (
                                    <li key={k} className="flex justify-between gap-3">
                                      <span className="truncate"><span className="text-muted-foreground">{KIND[i.kind]} · </span>{i.label}</span>
                                      <span className={`tabular-nums ${i.amount > 0 ? "text-emerald-700" : "text-red-700"}`}>{i.amount > 0 ? "+" : "−"}{formatAmount(Math.abs(i.amount))}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {f.expenses.length > 0 && (
              <div className={`${cardClass} space-y-2`}>
                <h3 className="text-base font-semibold">Կանոնավոր ծախսեր <span className="text-xs font-normal text-muted-foreground">(վերջին 3 ամսից)</span></h3>
                <ul className="text-sm space-y-1">
                  {f.expenses.map((e) => (
                    <li key={e.name} className="flex justify-between gap-3">
                      <span>{e.name} <span className="text-xs text-muted-foreground">· ամսի {e.day}-ին</span></span>
                      <span className="tabular-nums">{formatAmount(e.monthly)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {f.warnings.length > 0 && (
              <p className="text-xs text-muted-foreground">Որոշ տվյալներ 1C-ից չստացվեցին ({f.warnings.join("; ")})։ Կանխատեսումը կառուցված է մնացածով։</p>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default function CashFlowClient() {
  return (
    <AuthGuard section="dashboard">
      <CashFlowView />
    </AuthGuard>
  );
}
