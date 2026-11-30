"use client";

import { useEffect, useMemo, useState } from "react";
import AuthGuard from "../../components/AuthGuard";
import { Bar, ErrorCard, Findings, Hero, HeroStat, Loading, PageHeader, Section, Segmented } from "../../components/PageKit";
import ExcelButton from "../../components/ExcelButton";
import { API_BASE, authFetch, isDemoUser } from "../../lib/auth";
import { downloadXlsx } from "../../lib/excel";
import { formatAmount } from "../../reports/sales/salesData";
import { demoLostSales } from "./demo";
import { LostSalesData, Radar, Row, Status, buildRadar } from "./lostSales";

const STATUS: Record<Status, { label: string; cls: string }> = {
  out: { label: "Չկա", cls: "bg-red-100 text-red-800" },
  phantom: { label: "Ֆանտոմ", cls: "bg-purple-100 text-purple-800" },
  soon: { label: "Կվերջանա", cls: "bg-amber-100 text-amber-800" },
  ok: { label: "Կարգին", cls: "bg-emerald-100 text-emerald-800" },
};
const DAY_OPTIONS = [14, 28, 56];
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const exportRadar = (r: Radar, rows: Row[]) =>
  downloadXlsx(`Կորած վաճառքներ ${r.days} օր`, [
    {
      name: "Կորած վաճառքներ",
      title: ["Կորած վաճառքների ռադար", `Վերջին ${r.days} օր`],
      columns: [
        { header: "Ապրանք", width: 40 },
        { header: "Խանութ", width: 18 },
        { header: "Վիճակ", width: 12 },
        { header: "Վաճառք/օր", numeric: true, width: 11 },
        { header: "Օր առանց մնացորդի", numeric: true, width: 12 },
        { header: "Կորուստ", numeric: true },
        { header: "Մնացորդ", numeric: true, width: 10 },
        { header: "Կբավականացնի (օր)", numeric: true, width: 12 },
        { header: "Տեղափոխել որտեղից", width: 22 },
        { header: "Քանակ", numeric: true, width: 10 },
      ],
      rows: rows.map((x) => ({
        cells: [x.name, x.store, STATUS[x.status].label, Number(x.perDay.toFixed(2)), x.daysOut, Math.round(x.lostSum + x.phantomSum), x.stock, x.cover === null ? null : Math.floor(x.cover), x.transfer?.from ?? null, x.transfer?.qty ?? null],
      })),
    },
  ]);

export function LostSalesView() {
  const demo = isDemoUser();
  const [days, setDays] = useState(28);
  const [data, setData] = useState<LostSalesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | "all">("all");
  const [store, setStore] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (demo) {
      setData(demoLostSales());
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    authFetch<LostSalesData>(`${API_BASE}/lost-sales?days=${days}`, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (!res || (res.ErrorMessage && res.ErrorMessage !== "200")) setError(`1C: ${res?.ErrorMessage ?? "պատասխան չկա"}`);
        setData(res);
      })
      .catch((err: any) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        setError(String(err?.message ?? "").includes("(504)") ? "1C-ն չպատասխանեց. փորձեք մի փոքր ուշ" : "Չհաջողվեց ստանալ տվյալները");
      })
      .finally(() => !controller.signal.aborted && setLoading(false));
    return () => controller.abort();
  }, [days, demo]);

  const radar = useMemo(() => (data ? buildRadar(data) : null), [data]);
  const rows = useMemo(() => {
    if (!radar) return [];
    const q = search.trim().toLowerCase();
    return radar.rows.filter(
      (r) => r.status !== "ok" && (status === "all" || r.status === status) && (store === "all" || r.store === store) && (!q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q)),
    );
  }, [radar, status, store, search]);

  return (
    <div className="App">
      <main className="container mx-auto max-w-5xl space-y-3.5 px-4 py-5 pb-20">
        <PageHeader
          back={{ href: "/dashboard", label: "Դաշբորդ" }}
          title="Կորած վաճառքներ"
          subtitle="Ինչ չվաճառվեց, որովհետև չկար, և ինչ կա, բայց չի վաճառվում"
          right={<Segmented options={DAY_OPTIONS.map((d) => ({ value: d, label: `${d} օր` }))} value={days} onChange={setDays} disabled={demo} />}
        />

        {error && <ErrorCard text={error} />}
        {loading && !radar && <Loading text="Ստուգում ենք ապրանքները ըստ օրերի…" />}

        {radar && !error && (
          <div className={`space-y-3.5 transition-opacity ${loading ? "opacity-60" : ""}`}>
            <Hero tone="indigo">
              <div className="grid gap-4 md:grid-cols-[1.2fr,1fr]">
                <div>
                  <div className="text-sm opacity-80">Կորած վաճառք · վերջին {radar.days} օր</div>
                  <div className="mt-1 text-[38px] font-extrabold leading-tight tracking-tight tabular-nums md:text-5xl">{formatAmount(radar.totals.lost)}</div>
                  <div className="mt-2.5 inline-flex rounded-full bg-white/15 px-3 py-1 text-[13px] font-semibold">
                    ամսական մոտ <b className="ml-1 text-[#f3df6a]">{formatAmount(radar.totals.perMonth)}</b>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 md:grid-cols-1 md:gap-2.5">
                  <HeroStat label="Հիմա չկա" value={radar.totals.outNow} note={<span className="hidden md:inline">ապրանք, որը վաճառվում է</span>} />
                  <HeroStat
                    label="Ֆանտոմ"
                    value={radar.totals.phantom}
                    note={<span className="hidden md:inline">կա ծրագրում, չի վաճառվում{radar.totals.phantomSum ? ` · ${formatAmount(radar.totals.phantomSum)}` : ""}</span>}
                  />
                  <HeroStat
                    label="Կվերջանա 7 օրում"
                    value={radar.totals.soon}
                    note={<span className="hidden md:inline">{radar.totals.transfers ? `${radar.totals.transfers} տեղափոխման առաջարկ` : "պատվիրեք ժամանակին"}</span>}
                  />
                </div>
              </div>
            </Hero>

            <Findings items={radar.findings} />

            {radar.stores.length > 1 && (
              <Section title="🏪 Ըստ խանութների" hint="Սեղմեք խանութի վրա՝ ցանկը ֆիլտրելու համար">
                <div className="space-y-1">
                  {radar.stores.map((s) => {
                    const max = Math.max(1, ...radar.stores.map((x) => x.lost));
                    const active = store === s.name;
                    return (
                      <button
                        key={s.name}
                        type="button"
                        onClick={() => setStore(active ? "all" : s.name)}
                        className={`block w-full rounded-xl px-2.5 py-2 text-left text-sm transition ${active ? "bg-indigo-50 ring-1 ring-indigo-200" : "hover:bg-muted/60"}`}
                      >
                        <div className="mb-1.5 flex flex-wrap justify-between gap-x-3">
                          <span className="font-semibold">{s.name}</span>
                          <span className="tabular-nums text-muted-foreground">
                            <b className="text-red-700">{formatAmount(s.lost)}</b> · չկա {s.outNow} · ֆանտոմ {s.phantom}
                          </span>
                        </div>
                        <Bar share={s.lost / max} tone="bg-gradient-to-r from-[#3730a3] to-[#6366f1]" />
                      </button>
                    );
                  })}
                </div>
              </Section>
            )}

            <Section
              title="📋 Ապրանքներ"
              right={
                <div className="flex items-center gap-2">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="🔍 Որոնել ապրանք"
                    className="h-9 w-44 rounded-xl border-[1.5px] border-input bg-card px-3 text-sm outline-none focus:border-[#3730a3]"
                  />
                  <ExcelButton onExport={() => exportRadar(radar, rows)} />
                </div>
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  options={(["all", "out", "phantom", "soon"] as const).map((s) => ({ value: s, label: s === "all" ? "Բոլորը" : STATUS[s].label }))}
                  value={status}
                  onChange={setStatus}
                />
                {store !== "all" && (
                  <button type="button" onClick={() => setStore("all")} className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800">
                    {store} ✕
                  </button>
                )}
              </div>
              <div className="-mx-1 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th className="px-1 py-1.5 pr-3 text-left font-semibold">Ապրանք</th>
                      <th className="px-2 py-1.5 text-left font-semibold">Վիճակ</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Վաճառք/օր</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Չկար (օր)</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Կորուստ</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Մնացորդ</th>
                      <th className="py-1.5 pl-2 pr-1 text-left font-semibold">Ինչ անել</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-1 py-3 text-muted-foreground">
                          Ոչինչ չի գտնվել 👍
                        </td>
                      </tr>
                    ) : (
                      rows.slice(0, 300).map((x) => (
                        <tr key={`${x.code}|${x.store}`} className="border-t border-border align-top">
                          <td className="max-w-[18rem] px-1 py-2 pr-3">
                            <div className="truncate font-medium" title={x.name}>{x.name}</div>
                            <div className="text-xs text-muted-foreground">{x.store}</div>
                          </td>
                          <td className="px-2 py-2">
                            <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${STATUS[x.status].cls}`}>{STATUS[x.status].label}</span>
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">{x.perDay.toFixed(1)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{x.daysOut || "—"}</td>
                          <td className="px-2 py-2 text-right font-semibold tabular-nums text-red-700">{x.lostSum + x.phantomSum ? formatAmount(x.lostSum + x.phantomSum) : "—"}</td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {qty(x.stock)}
                            {x.cover !== null && x.stock > 0 && <div className="text-xs text-muted-foreground">{Math.floor(x.cover)} օր</div>}
                          </td>
                          <td className="py-2 pl-2 pr-1 text-xs">
                            {x.transfer
                              ? `↪ Տեղափոխել ${qty(x.transfer.qty)} «${x.transfer.from}»-ից`
                              : x.status === "phantom"
                                ? `Ստուգել դարակը. ${x.daysIdle} օր առանց վաճառքի`
                                : x.status === "out"
                                  ? "Պատվիրել մատակարարից"
                                  : "Պատվիրել հիմա"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {radar.totals.checked > 0 && <p className="text-xs text-muted-foreground">Ստուգվել է {radar.totals.checked} ապրանք-խանութ զույգ։</p>}
            </Section>
          </div>
        )}
      </main>
    </div>
  );
}

export default function LostSalesClient() {
  return (
    <AuthGuard section="dashboard">
      <LostSalesView />
    </AuthGuard>
  );
}
