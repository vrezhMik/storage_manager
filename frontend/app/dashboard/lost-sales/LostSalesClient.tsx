"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AuthGuard from "../../components/AuthGuard";
import ExcelButton from "../../components/ExcelButton";
import { API_BASE, authFetch, isDemoUser } from "../../lib/auth";
import { downloadXlsx } from "../../lib/excel";
import { formatAmount } from "../../reports/sales/salesData";
import { demoLostSales } from "./demo";
import { LostSalesData, Radar, Row, Status, buildRadar } from "./lostSales";

const cardClass = "rounded-xl border bg-card text-card-foreground shadow p-5";
const DOT = { bad: "bg-red-500", warn: "bg-amber-500", good: "bg-emerald-500", info: "bg-sky-500" } as const;
const STATUS: Record<Status, { label: string; cls: string }> = {
  out: { label: "Չկա", cls: "bg-red-100 text-red-800" },
  phantom: { label: "Ֆանտոմ", cls: "bg-purple-100 text-purple-800" },
  soon: { label: "Կվերջանա", cls: "bg-amber-100 text-amber-800" },
  ok: { label: "Կարգին", cls: "bg-emerald-100 text-emerald-800" },
};
const DAY_OPTIONS = [14, 28, 56];
const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function Kpi({ label, value, tone, children }: { label: string; value: string; tone?: string; children?: ReactNode }) {
  return (
    <div className={`${cardClass} space-y-1`}>
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold tabular-nums ${tone ?? "text-foreground"}`}>{value}</div>
      <div className="text-xs text-muted-foreground">{children}</div>
    </div>
  );
}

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
      <main className="container mx-auto px-4 py-6 pb-20 space-y-4">
        <div className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <Link href="/dashboard" className="text-xs text-primary hover:underline">← Դաշբորդ</Link>
            <h2 className="text-xl font-semibold text-foreground">Կորած վաճառքների ռադար</h2>
            <p className="text-sm text-muted-foreground">Ինչ չվաճառվեց, որովհետև չկար, և ինչ կա, բայց չի վաճառվում</p>
          </div>
          <div className="flex items-center gap-2">
            {DAY_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                disabled={demo}
                className={`rounded-full px-3 py-1 text-sm font-medium ${days === d ? "bg-primary text-primary-foreground shadow" : "border border-input hover:bg-accent"}`}
              >
                {d} օր
              </button>
            ))}
          </div>
        </div>

        {error && <div className={cardClass}><p className="text-sm text-red-600">{error}</p></div>}
        {loading && !radar && <div className={cardClass}><p className="text-sm text-muted-foreground">Ստուգում ենք ապրանքները ըստ օրերի…</p></div>}

        {radar && !error && (
          <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
            <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
              <Kpi label={`Կորած վաճառք (${radar.days} օր)`} value={formatAmount(radar.totals.lost)} tone="text-red-700">
                ամսական մոտ {formatAmount(radar.totals.perMonth)}
              </Kpi>
              <Kpi label="Հիմա չկա" value={String(radar.totals.outNow)}>ապրանք այնտեղ, որտեղ վաճառվում է</Kpi>
              <Kpi label="Ֆանտոմ մնացորդ" value={String(radar.totals.phantom)} tone="text-purple-700">
                կա ծրագրում, չի վաճառվում{radar.totals.phantomSum ? ` · ${formatAmount(radar.totals.phantomSum)}` : ""}
              </Kpi>
              <Kpi label="Կվերջանա 7 օրում" value={String(radar.totals.soon)}>
                {radar.totals.transfers ? `${radar.totals.transfers} տեղափոխման առաջարկ` : "պատվիրեք ժամանակին"}
              </Kpi>
            </div>

            <div className={`${cardClass} space-y-2`}>
              <h3 className="text-base font-semibold">⚠️ Ինչին ուշադրություն դարձնել</h3>
              <ul className="space-y-2">
                {radar.findings.map((x, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[x.level]}`} />
                    <span>{x.text}</span>
                  </li>
                ))}
              </ul>
            </div>

            {radar.stores.length > 1 && (
              <div className={`${cardClass} space-y-2`}>
                <h3 className="text-base font-semibold">🏪 Ըստ խանութների</h3>
                <div className="space-y-2">
                  {radar.stores.map((s) => {
                    const max = Math.max(1, ...radar.stores.map((x) => x.lost));
                    return (
                      <button key={s.name} type="button" onClick={() => setStore(store === s.name ? "all" : s.name)} className={`block w-full text-left text-sm rounded-md p-1 ${store === s.name ? "bg-accent" : ""}`}>
                        <div className="flex justify-between gap-3">
                          <span>{s.name}</span>
                          <span className="tabular-nums text-muted-foreground">
                            {formatAmount(s.lost)} · չկա {s.outNow} · ֆանտոմ {s.phantom}
                          </span>
                        </div>
                        <div className="mt-1 h-2 rounded bg-muted">
                          <div className="h-2 rounded bg-red-500" style={{ width: `${(s.lost / max) * 100}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className={`${cardClass} space-y-3`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {(["all", "out", "phantom", "soon"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatus(s)}
                      className={`rounded-full px-3 py-1 text-xs font-medium ${status === s ? "bg-primary text-primary-foreground" : "border border-input hover:bg-accent"}`}
                    >
                      {s === "all" ? "Բոլորը" : STATUS[s].label}
                    </button>
                  ))}
                  {store !== "all" && (
                    <button type="button" onClick={() => setStore("all")} className="rounded-full bg-muted px-3 py-1 text-xs">
                      {store} ✕
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Որոնել ապրանք" className="rounded-md border border-input bg-transparent px-3 py-1.5 text-sm" />
                  <ExcelButton onExport={() => exportRadar(radar, rows)} />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th className="py-1 pr-3 text-left font-medium">Ապրանք</th>
                      <th className="py-1 px-2 text-left font-medium">Վիճակ</th>
                      <th className="py-1 px-2 text-right font-medium">Վաճառք/օր</th>
                      <th className="py-1 px-2 text-right font-medium">Չկար (օր)</th>
                      <th className="py-1 px-2 text-right font-medium">Կորուստ</th>
                      <th className="py-1 px-2 text-right font-medium">Մնացորդ</th>
                      <th className="py-1 pl-2 text-left font-medium">Ինչ անել</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr><td colSpan={7} className="py-3 text-muted-foreground">Ոչինչ չի գտնվել 👍</td></tr>
                    ) : (
                      rows.slice(0, 300).map((x) => (
                        <tr key={`${x.code}|${x.store}`} className="border-t align-top">
                          <td className="py-1.5 pr-3 max-w-[18rem]">
                            <div className="truncate" title={x.name}>{x.name}</div>
                            <div className="text-xs text-muted-foreground">{x.store}</div>
                          </td>
                          <td className="py-1.5 px-2"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[x.status].cls}`}>{STATUS[x.status].label}</span></td>
                          <td className="py-1.5 px-2 text-right tabular-nums">{x.perDay.toFixed(1)}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums">{x.daysOut || "—"}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums text-red-700">{x.lostSum + x.phantomSum ? formatAmount(x.lostSum + x.phantomSum) : "—"}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums">
                            {qty(x.stock)}
                            {x.cover !== null && x.stock > 0 && <div className="text-xs text-muted-foreground">{Math.floor(x.cover)} օր</div>}
                          </td>
                          <td className="py-1.5 pl-2 text-xs">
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
            </div>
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
