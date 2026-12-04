"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import AuthGuard from "../../components/AuthGuard";
import { ErrorCard, Findings, Hero, HeroStat, Loading, PageHeader, Section, Segmented } from "../../components/PageKit";
import ExcelButton from "../../components/ExcelButton";
import { API_BASE, authFetch, isDemoUser } from "../../lib/auth";
import { downloadXlsx } from "../../lib/excel";
import type { OverdueData } from "../../reports/overdue-debts/OverdueDebtsClient";
import { formatAmount } from "../../reports/sales/salesData";
import { CashFlowData, Forecast, FlowItem, Receivable, SCENARIOS, Scenario, buildForecast } from "./cashFlow";
import { demoCashFlow } from "./demo";

const KIND: Record<FlowItem["kind"], string> = {
  customer: "Հաճախորդ",
  overdue: "Ժամկետանց պարտք",
  retail: "Մանրածախ",
  supplier: "Մատակարար",
  planned: "Վճարման հայտ",
  expense: "Ծախս",
};
const weekLabel = (start: string) => `${start.slice(8, 10)}.${start.slice(5, 7)}`;
const MONTHS = ["հունվ.", "փետր.", "մարտ", "ապր.", "մայիս", "հունիս", "հուլիս", "օգոստ.", "սեպտ.", "հոկտ.", "նոյ.", "դեկտ."];
const monthLabel = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym;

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
    <svg viewBox={`0 0 ${W} ${H + 24}`} className="h-auto w-full">
      <defs>
        <linearGradient id="cf-in" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b8a57" />
          <stop offset="1" stopColor="#00613C" />
        </linearGradient>
        <linearGradient id="cf-out" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f87171" />
          <stop offset="1" stopColor="#dc2626" />
        </linearGradient>
      </defs>
      <line x1={PAD} x2={W - PAD} y1={mid} y2={mid} stroke="currentColor" className="text-border" />
      {f.weeks.map((w, i) => {
        const x = PAD + step * i + step * 0.18;
        const bw = step * 0.64;
        return (
          <g key={w.start}>
            <rect x={x} y={mid - barH(w.inflow)} width={bw} height={barH(w.inflow)} rx={5} fill="url(#cf-in)" opacity={0.85} />
            <rect x={x} y={mid} width={bw} height={barH(w.outflow)} rx={5} fill="url(#cf-out)" opacity={0.75} />
            <text x={x + bw / 2} y={H + 18} textAnchor="middle" className="fill-muted-foreground" fontSize={12}>{weekLabel(w.start)}</text>
          </g>
        );
      })}
      <line x1={PAD} x2={W - PAD} y1={yB(0)} y2={yB(0)} stroke="#ef4444" strokeDasharray="6 5" strokeWidth={1.5} />
      <polyline points={points} fill="none" stroke="#1e40af" strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
      {f.weeks.map((w, i) => (
        <circle
          key={w.start}
          cx={PAD + step * i + step / 2}
          cy={yB(w.closing)}
          r={w.closing < 0 ? 7 : 5}
          fill={w.closing < 0 ? "#dc2626" : "#fff"}
          stroke={w.closing < 0 ? "#fff" : "#1e40af"}
          strokeWidth={2.5}
        />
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

function Slider({ label, value, unit, min, max, step, onChange }: { label: string; value: number; unit: string; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="block space-y-1.5 rounded-xl bg-muted/50 p-3">
      <div className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <b className="whitespace-nowrap text-[#1e40af]">
          {value} {unit}
        </b>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#1e40af]" />
    </label>
  );
}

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
  const scenarioKeys = Object.keys(SCENARIOS) as (keyof typeof SCENARIOS)[];

  return (
    <div className="App">
      <main className="container mx-auto max-w-5xl space-y-3.5 px-4 py-5 pb-20">
        <PageHeader
          back={{ href: "/dashboard", label: "Դաշբորդ" }}
          title="Դրամական հոսքեր"
          subtitle="Հաջորդ 13 շաբաթը. կբավականացնի՞ գումարը"
          right={f ? <ExcelButton onExport={() => exportForecast(f, scenarioName)} /> : undefined}
        />

        {error && <ErrorCard text={error} />}
        {loading && <Loading text="Հաշվում ենք կանխատեսումը…" />}

        {f && !error && (
          <>
            <Hero tone="ocean">
              <div className="grid gap-4 md:grid-cols-[1.3fr,1fr]">
                <div>
                  <div className="text-sm opacity-80">Գումարը հիմա · բանկ և դրամարկղ</div>
                  <div className="mt-1 text-[38px] font-extrabold leading-tight tracking-tight tabular-nums md:text-5xl">{formatAmount(f.cash)}</div>
                  {f.otherCurrencies.length > 0 && (
                    <div className="mt-1 text-sm opacity-80">{f.otherCurrencies.map((c) => `${formatAmount(c.amount)} ${c.currency}`).join(" · ")}</div>
                  )}
                  <div className="mt-2.5 flex flex-wrap gap-2 text-[13px] font-semibold">
                    <span className="rounded-full bg-white/15 px-3 py-1">
                      <b className="text-[#a7f3c9]">+{formatAmount(f.totals.inflow)}</b> մուտք
                    </span>
                    <span className="rounded-full bg-white/15 px-3 py-1">
                      <b className="text-red-200">−{formatAmount(f.totals.outflow)}</b> ելք
                    </span>
                    {f.totals.monthlyExpenses ? <span className="rounded-full bg-white/15 px-3 py-1">ծախսեր՝ {formatAmount(f.totals.monthlyExpenses)}/ամիս</span> : null}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 md:grid-cols-1">
                  <HeroStat
                    label="Ամենացածր կետը"
                    value={formatAmount(f.lowest.balance)}
                    note={`${weekLabel(f.lowest.week.start)}-ի շաբաթում`}
                    tone={f.lowest.balance < 0 ? "bad" : undefined}
                  />
                  <HeroStat label="13 շաբաթ հետո" value={formatAmount(f.weeks[f.weeks.length - 1].closing)} note={`սցենար՝ ${scenarioName}`} />
                </div>
              </div>
            </Hero>

            <Section title="🎛️ Սցենար" hint="Ընտրեք պատրաստը կամ փոխեք սահիչներով">
              <Segmented
                options={[...scenarioKeys.map((k) => ({ value: k as string, label: SCENARIOS[k].label })), ...(preset === "custom" ? [{ value: "custom", label: "Ձեռքով" }] : [])]}
                value={preset}
                onChange={(v) => v !== "custom" && choose(v as keyof typeof SCENARIOS)}
              />
              <div className="grid gap-2.5 md:grid-cols-3">
                <Slider label="Հաճախորդները ուշացնում են" value={scenario.delayDays} unit="օր" min={0} max={45} step={1} onChange={(v) => tweak({ delayDays: v })} />
                <Slider label="Կհավաքվի պարտքերից" value={scenario.collectPct} unit="%" min={40} max={100} step={5} onChange={(v) => tweak({ collectPct: v })} />
                <Slider label="Մանրածախ հասույթ" value={scenario.retailPct} unit="%" min={60} max={130} step={5} onChange={(v) => tweak({ retailPct: v })} />
              </div>
            </Section>

            <Findings items={f.findings} />

            <Section
              title="📊 Մուտքեր, ելքեր և մնացորդ ըստ շաբաթների"
              hint="Կանաչ՝ մուտք, կարմիր՝ ելք, կապույտ գիծը՝ մնացորդը շաբաթվա վերջում, կետագիծը՝ զրո"
            >
              <Chart f={f} />
            </Section>

            <Section title="🗓️ Ըստ շաբաթների" hint="Սեղմեք շաբաթի վրա՝ մանրամասների համար">
              <div className="-mx-1 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th className="px-1 py-1.5 pr-3 text-left font-semibold">Շաբաթ</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Սկզբում</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Մուտք</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Ելք</th>
                      <th className="py-1.5 pl-2 pr-1 text-right font-semibold">Վերջում</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.weeks.map((w) => (
                      <Fragment key={w.start}>
                        <tr
                          className={`cursor-pointer border-t border-border hover:bg-accent ${w.closing < 0 ? "bg-red-50" : ""}`}
                          onClick={() => setOpen(open === w.index ? null : w.index)}
                        >
                          <td className="px-1 py-2 pr-3 font-medium">
                            <span className="text-muted-foreground">{open === w.index ? "▾" : "▸"}</span> {weekLabel(w.start)}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">{formatAmount(w.opening)}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-emerald-700">+{formatAmount(w.inflow)}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-red-700">−{formatAmount(w.outflow)}</td>
                          <td className={`py-2 pl-2 pr-1 text-right font-bold tabular-nums ${w.closing < 0 ? "text-red-700" : ""}`}>{formatAmount(w.closing)}</td>
                        </tr>
                        {open === w.index && (
                          <tr>
                            <td colSpan={5} className="rounded-xl bg-muted/50 px-3 py-2">
                              {w.items.length === 0 ? (
                                <span className="text-xs text-muted-foreground">Շարժ չկա</span>
                              ) : (
                                <ul className="space-y-1 text-xs">
                                  {w.items.map((i, k) => (
                                    <li key={k} className="flex justify-between gap-3">
                                      <span className="truncate">
                                        <span className="text-muted-foreground">{KIND[i.kind]} · </span>
                                        {i.label}
                                      </span>
                                      <span className={`font-semibold tabular-nums ${i.amount > 0 ? "text-emerald-700" : "text-red-700"}`}>
                                        {i.amount > 0 ? "+" : "−"}
                                        {formatAmount(Math.abs(i.amount))}
                                      </span>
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
            </Section>

            {f.expenses.length > 0 && (
              <Section title="🔁 Կանոնավոր ծախսեր" hint="Վերջին 3 ամսից ավտոմատ գտնված">
                <ul className="text-sm">
                  {f.expenses.map((e) => (
                    <li key={e.name} className="flex justify-between gap-3 border-t border-border py-2 first:border-0">
                      <span>
                        {e.name} <span className="text-xs text-muted-foreground">· ամսի {e.day}-ին</span>
                      </span>
                      <b className="tabular-nums">{formatAmount(e.monthly)}</b>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {f.expenseByItem.rows.length > 0 && (
              <Section title="📊 Ծախսեր ըստ հոդվածների" hint="Բոլոր ծախսերը, բացի մատակարարներին վճարումներից և ներքին տեղափոխություններից">
                <div className="-mx-1 overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead>
                      <tr className="text-xs text-muted-foreground">
                        <th className="px-1 py-2 text-left font-semibold">Հոդված</th>
                        {f.expenseByItem.months.map((m) => (
                          <th key={m} className="px-1 py-2 text-right font-semibold">
                            {monthLabel(m)}
                            {m === f.today.slice(0, 7) ? <span className="block font-normal">մինչ երեկ</span> : null}
                          </th>
                        ))}
                        <th className="px-1 py-2 text-right font-semibold">Միջին/ամիս</th>
                      </tr>
                    </thead>
                    <tbody>
                      {f.expenseByItem.rows.map((r) => (
                        <tr key={r.name} className="border-t border-border">
                          <td className="px-1 py-2">{r.name}</td>
                          {r.byMonth.map((v, i) => (
                            <td key={i} className="px-1 py-2 text-right tabular-nums">
                              {v ? formatAmount(v) : <span className="text-muted-foreground">—</span>}
                            </td>
                          ))}
                          <td className="px-1 py-2 text-right font-semibold tabular-nums">{formatAmount(Math.round(r.avg))}</td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-border font-bold">
                        <td className="px-1 py-2">Ընդամենը</td>
                        {f.expenseByItem.months.map((m, i) => (
                          <td key={m} className="px-1 py-2 text-right tabular-nums">
                            {formatAmount(f.expenseByItem.rows.reduce((s, r) => s + r.byMonth[i], 0))}
                          </td>
                        ))}
                        <td className="px-1 py-2 text-right tabular-nums">{formatAmount(Math.round(f.expenseByItem.rows.reduce((s, r) => s + r.avg, 0)))}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Section>
            )}

            {f.warnings.length > 0 && (
              <p className="px-1 text-xs text-muted-foreground">Որոշ տվյալներ 1C-ից չստացվեցին ({f.warnings.join("; ")})։ Կանխատեսումը կառուցված է մնացածով։</p>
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
