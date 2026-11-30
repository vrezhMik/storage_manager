"use client";

import { useMemo, useState } from "react";
import { formatAmount, tdClass, thClass, toNumber } from "../sales/salesData";
import { DateRange, formatDisplayDate } from "../components/DateRangeModal";
import ExcelButton from "../../components/ExcelButton";
import { Findings, Hero, HeroStat, Segmented } from "../../components/PageKit";
import MobileRows from "../components/MobileRows";
import { downloadXlsx } from "../../lib/excel";

// 1C returns { Datestart, Date, Items: [{ Номенклатура, Количество, СуммаВыручки, Себестоимость }] }.
export type AbcRow = {
  Номенклатура?: string;
  Количество?: number | string;
  СуммаВыручки?: number | string;
  Себестоимость?: number | string;
};

const isAbcRow = (entry: unknown): entry is AbcRow =>
  Boolean(entry) && typeof entry === "object" && "СуммаВыручки" in (entry as object);

export const extractAbcRows = (data: unknown): AbcRow[] | null => {
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? (data as Record<string, unknown>).Items ??
        Object.values(data as Record<string, unknown>).find(Array.isArray)
      : undefined;
  if (!Array.isArray(list)) return null;
  if (list.length === 0) return [];
  return list.some(isAbcRow) ? list.filter(isAbcRow) : null;
};

type AbcClass = "A" | "B" | "C";

// A = first 80% of revenue, B = up to 95%, C = the rest.
const CLASS_LIMITS: [AbcClass, number][] = [
  ["A", 80],
  ["B", 95],
  ["C", 100],
];

const CLASS_STYLE: Record<AbcClass, string> = {
  A: "bg-emerald-100 text-emerald-800",
  B: "bg-teal-50 text-teal-700",
  C: "bg-slate-100 text-slate-600",
};

const CLASS_BAR: Record<AbcClass, string> = {
  A: "bg-gradient-to-r from-[#00613C] to-[#0b8a57]",
  B: "bg-gradient-to-r from-[#0f766e] to-[#14a39a]",
  C: "bg-slate-400",
};

const CLASS_HINT: Record<AbcClass, string> = {
  A: "եկամտի 80%-ը",
  B: "հաջորդ 15%-ը",
  C: "վերջին 5%-ը",
};

type Item = {
  name: string;
  qty: number;
  revenue: number;
  cost: number | null;
  share: number;
  cumulative: number;
  abc: AbcClass;
};

const percent = (value: number) => `${value.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`;

const buildItems = (rows: AbcRow[]) => {
  const byName = new Map<string, { qty: number; revenue: number; cost: number | null }>();
  rows.forEach((row) => {
    const name = String(row.Номенклатура ?? "").trim() || "—";
    const prev = byName.get(name) ?? { qty: 0, revenue: 0, cost: null };
    const hasCost = row.Себестоимость !== undefined && row.Себестоимость !== null && row.Себестоимость !== "";
    byName.set(name, {
      qty: prev.qty + toNumber(row.Количество),
      revenue: prev.revenue + toNumber(row.СуммаВыручки),
      cost: hasCost ? (prev.cost ?? 0) + toNumber(row.Себестоимость) : prev.cost,
    });
  });

  const sorted = Array.from(byName, ([name, v]) => ({ name, ...v }))
    .filter((i) => i.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue);
  const total = sorted.reduce((sum, i) => sum + i.revenue, 0);

  let running = 0;
  const items: Item[] = sorted.map((i) => {
    // The class is decided by the cumulative share *before* this item, so the
    // item that crosses 80% still counts as A.
    const before = total > 0 ? (running / total) * 100 : 0;
    running += i.revenue;
    const share = total > 0 ? (i.revenue / total) * 100 : 0;
    const abc = CLASS_LIMITS.find(([, limit]) => before < limit)?.[0] ?? "C";
    return { ...i, share, cumulative: total > 0 ? (running / total) * 100 : 0, abc };
  });

  return { items, total };
};

// All items (not only the filtered class), in revenue order.
const exportAbc = (items: Item[], total: number, range?: DateRange) => {
  const period = range ? `${formatDisplayDate(range.start)} – ${formatDisplayDate(range.end)}` : "";
  const hasCost = items.some((i) => i.cost !== null);
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return downloadXlsx(`Թոփ ապրանքներ ABC ${period}`, [
    {
      name: "ABC",
      title: ["Թոփ ապրանքներ (ABC)", period],
      columns: [
        { header: "#", width: 6, numeric: true },
        { header: "Ապրանք", width: 46 },
        { header: "Դաս", width: 7 },
        { header: "Քանակ", numeric: true, width: 12 },
        { header: "Եկամուտ", numeric: true },
        { header: "Մաս, %", numeric: true, width: 10 },
        { header: "Կուտակային, %", numeric: true, width: 14 },
        ...(hasCost ? [{ header: "Շահույթ", numeric: true }, { header: "Մարժա, %", numeric: true, width: 11 }] : []),
      ],
      rows: items.map((item, idx) => {
        const profit = item.cost === null ? null : item.revenue - item.cost;
        const margin = profit === null || item.revenue === 0 ? null : round1((profit / item.revenue) * 100);
        return {
          cells: [
            idx + 1,
            item.name,
            item.abc,
            item.qty,
            item.revenue,
            round1(item.share),
            round1(item.cumulative),
            ...(hasCost ? [profit, margin] : []),
          ],
        };
      }),
      total: [null, "Ընդամենը", null, null, total, 100, null, ...(hasCost ? [null, null] : [])],
    },
  ]);
};

const SHOWN = 50;

export default function AbcTable({ rows, range }: { rows: AbcRow[]; range?: DateRange }) {
  const [filter, setFilter] = useState<AbcClass | null>(null);
  const [view, setView] = useState<"list" | "table">("list");
  const [search, setSearch] = useState("");
  const [all, setAll] = useState(false);
  const { items, total } = useMemo(() => buildItems(rows), [rows]);

  if (items.length === 0) {
    return <div className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground shadow-sm">Տվյալներ չկան</div>;
  }

  const summary = (["A", "B", "C"] as AbcClass[]).map((abc) => {
    const group = items.filter((i) => i.abc === abc);
    const revenue = group.reduce((sum, i) => sum + i.revenue, 0);
    return { abc, count: group.length, revenue, share: total > 0 ? (revenue / total) * 100 : 0 };
  });
  const q = search.trim().toLowerCase();
  const visible = items.filter((i) => (!filter || i.abc === filter) && (!q || i.name.toLowerCase().includes(q)));
  const hasCost = items.some((i) => i.cost !== null);
  const withCost = items.filter((i) => i.cost !== null);
  const profit = withCost.reduce((s, i) => s + i.revenue - (i.cost ?? 0), 0);
  const costRevenue = withCost.reduce((s, i) => s + i.revenue, 0);
  const losses = withCost.filter((i) => i.revenue - (i.cost ?? 0) < 0);
  const aShare = items.length ? (summary[0].count / items.length) * 100 : 0;
  const max = items[0]?.revenue ?? 0;
  const shown = all ? visible : visible.slice(0, SHOWN);

  return (
    <div className="space-y-3.5">
      <Hero tone="ocean">
        <div className="grid gap-4 md:grid-cols-[1.3fr,1fr]">
          <div>
            <div className="text-sm opacity-80">Եկամուտ ժամանակահատվածում</div>
            <div className="mt-1 text-[38px] font-extrabold leading-tight tracking-tight tabular-nums md:text-5xl">{formatAmount(total)}</div>
            <div className="mt-2.5 inline-flex rounded-full bg-white/15 px-3 py-1 text-[13px] font-semibold">
              Ապրանքների {percent(aShare)}-ը տալիս է եկամտի 80%-ը
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <HeroStat label="Ապրանքներ" value={items.length} note={`A՝ ${summary[0].count}`} />
            <HeroStat
              label={hasCost ? "Շահույթ" : "Մեկ ապրանքի միջին"}
              value={hasCost ? formatAmount(Math.round(profit)) : formatAmount(Math.round(total / items.length))}
              note={hasCost && costRevenue > 0 ? `մարժա ${percent((profit / costRevenue) * 100)}` : undefined}
            />
          </div>
        </div>
      </Hero>

      {losses.length > 0 && (
        <Findings
          items={[
            {
              level: "bad",
              text: `${losses.length} ապրանք վաճառվել է ինքնարժեքից ցածր, ընդհանուր վնասը՝ ${formatAmount(Math.round(-losses.reduce((s, i) => s + i.revenue - (i.cost ?? 0), 0)))}։ Ցանկում դրանք կարմիր են։`,
            },
          ]}
        />
      )}

      <div className="grid grid-cols-3 gap-2.5">
        {summary.map((s) => (
          <button
            key={s.abc}
            type="button"
            onClick={() => setFilter(filter === s.abc ? null : s.abc)}
            aria-pressed={filter === s.abc}
            className={`rounded-2xl border bg-card p-3 text-left shadow-sm transition hover:shadow-md md:p-4 ${filter === s.abc ? "ring-2 ring-[#1e40af]" : ""}`}
          >
            <div className="flex items-center gap-2">
              <span className={`flex h-7 w-7 items-center justify-center rounded-lg text-sm font-extrabold ${CLASS_STYLE[s.abc]}`}>{s.abc}</span>
              <span className="hidden text-xs text-muted-foreground sm:inline">{CLASS_HINT[s.abc]}</span>
            </div>
            <div className="mt-1.5 text-lg font-extrabold tabular-nums text-foreground md:text-xl">
              {s.count} <span className="text-sm font-semibold">ապրանք</span>
            </div>
            <div className="text-xs tabular-nums text-muted-foreground">
              <span className="hidden sm:inline">{formatAmount(s.revenue)} · </span>
              {percent(s.share)}
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className={`h-full rounded-full ${CLASS_BAR[s.abc]}`} style={{ width: `${s.share}%` }} />
            </div>
          </button>
        ))}
      </div>

      <div className="min-w-0 rounded-2xl border bg-card p-4 text-card-foreground shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Segmented
            options={[
              { value: "list", label: "🏆 Ցանկ" },
              { value: "table", label: "📋 Աղյուսակ" },
            ]}
            value={view}
            onChange={setView}
          />
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="🔍 Որոնել"
              className="h-9 w-36 rounded-xl border-[1.5px] border-input bg-card px-3 text-sm outline-none focus:border-[#1e40af] sm:w-44"
            />
            <ExcelButton onExport={() => exportAbc(items, total, range)} />
          </div>
        </div>
        <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{filter ? `Դաս ${filter}՝ ${visible.length} ապրանք` : `${visible.length} ապրանք`}</span>
          {filter && (
            <button type="button" onClick={() => setFilter(null)} className="font-semibold text-[#1e40af] hover:underline">
              Ցույց տալ բոլորը
            </button>
          )}
        </div>

        {view === "list" ? (
          <>
            <ol>
              {shown.map((item) => {
                const rank = items.indexOf(item) + 1;
                const itemProfit = item.cost === null ? null : item.revenue - item.cost;
                const margin = itemProfit === null || item.revenue === 0 ? null : (itemProfit / item.revenue) * 100;
                return (
                  <li key={item.name} className="flex items-center gap-3 border-t border-border py-2.5 first:border-0">
                    <span className="w-7 shrink-0 text-right text-xs font-semibold tabular-nums text-muted-foreground">{rank}</span>
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-extrabold ${CLASS_STYLE[item.abc]}`}>{item.abc}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-medium text-foreground" title={item.name}>{item.name}</span>
                        <span className="whitespace-nowrap text-sm font-bold tabular-nums">{formatAmount(item.revenue)}</span>
                      </span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
                        <span className={`block h-full rounded-full ${CLASS_BAR[item.abc]}`} style={{ width: `${max > 0 ? (item.revenue / max) * 100 : 0}%` }} />
                      </span>
                      <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                        <span>{percent(item.share)}</span>
                        <span>քանակ {formatAmount(item.qty)}</span>
                        {margin !== null && <span className={margin < 0 ? "font-semibold text-red-700" : ""}>մարժա {percent(margin)}</span>}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
            {visible.length > SHOWN && (
              <button type="button" onClick={() => setAll((v) => !v)} className="w-full py-2 text-xs font-semibold text-[#1e40af]">
                {all ? "Ցույց տալ քիչ" : `Ցույց տալ բոլորը (${visible.length})`}
              </button>
            )}
            {visible.length === 0 && <p className="py-3 text-sm text-muted-foreground">Ոչինչ չի գտնվել</p>}
          </>
        ) : (
          <>
            <div className="md:hidden">
              <MobileRows
                rows={visible.map((item) => {
                  const itemProfit = item.cost === null ? null : item.revenue - item.cost;
                  return {
                    key: item.name,
                    title: (
                      <>
                        <span className={`mr-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${CLASS_STYLE[item.abc]}`}>{item.abc}</span>
                        {items.indexOf(item) + 1}. {item.name}
                      </>
                    ),
                    value: formatAmount(item.revenue),
                    metrics: [
                      { label: "Մաս", value: percent(item.share) },
                      { label: "Քանակ", value: formatAmount(item.qty) },
                      ...(itemProfit !== null && item.revenue > 0 ? [{ label: "Մարժա", value: percent((itemProfit / item.revenue) * 100), strong: itemProfit < 0 }] : []),
                    ],
                  };
                })}
              />
            </div>
            <div className="-mx-4 hidden overflow-x-auto px-4 sm:-mx-5 sm:px-5 md:block">
              <table className="min-w-full border-collapse">
                <thead>
                  <tr>
                    <th className={`${thClass} text-right`}>#</th>
                    <th className={`${thClass} text-left`}>Ապրանք</th>
                    <th className={`${thClass} text-center`}>Դաս</th>
                    <th className={`${thClass} text-right`}>Քանակ</th>
                    <th className={`${thClass} text-right`}>Եկամուտ</th>
                    <th className={`${thClass} text-right`}>Մաս</th>
                    <th className={`${thClass} text-right`}>Կուտակային</th>
                    {hasCost && <th className={`${thClass} text-right`}>Շահույթ</th>}
                    {hasCost && <th className={`${thClass} text-right`}>Մարժա</th>}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => {
                    const rank = items.indexOf(item) + 1;
                    const itemProfit = item.cost === null ? null : item.revenue - item.cost;
                    const margin = itemProfit === null || item.revenue === 0 ? null : (itemProfit / item.revenue) * 100;
                    return (
                      <tr key={item.name}>
                        <td className={`${tdClass} text-muted-foreground`}>{rank}</td>
                        <td className={`${tdClass} min-w-[12rem] whitespace-normal text-left text-foreground`}>{item.name}</td>
                        <td className={`${tdClass} text-center`}>
                          <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${CLASS_STYLE[item.abc]}`}>{item.abc}</span>
                        </td>
                        <td className={tdClass}>{formatAmount(item.qty)}</td>
                        <td className={`${tdClass} font-semibold`}>{formatAmount(item.revenue)}</td>
                        <td className={tdClass}>{percent(item.share)}</td>
                        <td className={`${tdClass} text-muted-foreground`}>{percent(item.cumulative)}</td>
                        {hasCost && <td className={`${tdClass} ${itemProfit !== null && itemProfit < 0 ? "text-red-600" : ""}`}>{itemProfit === null ? "—" : formatAmount(itemProfit)}</td>}
                        {hasCost && <td className={`${tdClass} ${margin !== null && margin < 0 ? "text-red-600" : ""}`}>{margin === null ? "—" : percent(margin)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
