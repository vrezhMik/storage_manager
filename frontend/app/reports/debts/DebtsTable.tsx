"use client";

import { Fragment, useState } from "react";
import { DateRange, formatDisplayDate } from "../components/DateRangeModal";
import { formatAmount, stickyClass, tdClass, thClass, toNumber } from "../sales/salesData";
import ExcelButton from "../../components/ExcelButton";
import { Change, Hero, HeroStat, Segmented } from "../../components/PageKit";
import MobileRows from "../components/MobileRows";
import { downloadXlsx } from "../../lib/excel";

// 1C returns { Datestart, Date, Debts: [{ Менеджер, Партнер, ОбъектРасчетов, Валюта,
// НачальныйОстаток, Увеличение, Уменьшение, КонечныйОстаток }] }.
export type DebtRow = {
  Менеджер?: string;
  Партнер?: string;
  ОбъектРасчетов?: string;
  Валюта?: string;
  НачальныйОстаток?: number | string;
  Увеличение?: number | string;
  Уменьшение?: number | string;
  КонечныйОстаток?: number | string;
};

const isDebtRow = (entry: unknown): entry is DebtRow =>
  Boolean(entry) &&
  typeof entry === "object" &&
  ("Партнер" in (entry as object) || "Менеджер" in (entry as object));

export const extractDebtRows = (data: unknown): DebtRow[] | null => {
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? (data as Record<string, unknown>).Debts ??
        Object.values(data as Record<string, unknown>).find(Array.isArray)
      : undefined;
  if (!Array.isArray(list)) return null;
  if (list.length === 0) return [];
  return list.some(isDebtRow) ? list.filter(isDebtRow) : null;
};

type Balance = { start: number; increase: number; decrease: number; end: number };

const emptyBalance = (): Balance => ({ start: 0, increase: 0, decrease: 0, end: 0 });

const addRow = (target: Balance, row: DebtRow) => {
  target.start += toNumber(row.НачальныйОстаток);
  target.increase += toNumber(row.Увеличение);
  target.decrease += toNumber(row.Уменьшение);
  target.end += toNumber(row.КонечныйОстаток);
};

type ManagerGroup = Balance & { name: string; partners: (Balance & { name: string })[] };

const text = (value: unknown) => String(value ?? "").trim() || "—";

const buildGroups = (rows: DebtRow[]) => {
  const managers = new Map<string, Balance & { partners: Map<string, Balance> }>();
  const totals = emptyBalance();

  rows.forEach((row) => {
    const manager = text(row.Менеджер);
    const partner = text(row.Партнер);
    let group = managers.get(manager);
    if (!group) {
      group = { ...emptyBalance(), partners: new Map() };
      managers.set(manager, group);
    }
    let partnerBalance = group.partners.get(partner);
    if (!partnerBalance) {
      partnerBalance = emptyBalance();
      group.partners.set(partner, partnerBalance);
    }
    addRow(group, row);
    addRow(partnerBalance, row);
    addRow(totals, row);
  });

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const groups: ManagerGroup[] = Array.from(managers, ([name, group]) => ({
    name,
    start: group.start,
    increase: group.increase,
    decrease: group.decrease,
    end: group.end,
    partners: Array.from(group.partners, ([partnerName, balance]) => ({
      name: partnerName,
      ...balance,
    })).sort(byName),
  })).sort(byName);

  return { groups, totals };
};

/// Phone cards: the four balance columns as a short list.
const balanceDetails = (b: Balance, range: DateRange) => [
  { label: `Սկզբնական մնացորդ (${formatDisplayDate(range.start)})`, value: formatAmount(b.start) },
  { label: "Ավելացում", value: formatAmount(b.increase) },
  { label: "Նվազում", value: formatAmount(b.decrease) },
  { label: `Վերջնական մնացորդ (${formatDisplayDate(range.end)})`, value: formatAmount(b.end), strong: true },
];

function BalanceCells({ balance, bold }: { balance: Balance; bold?: boolean }) {
  const cls = `${tdClass} ${bold ? "font-semibold" : ""}`;
  return (
    <>
      <td className={cls}>{formatAmount(balance.start)}</td>
      <td className={cls}>{formatAmount(balance.increase)}</td>
      <td className={cls}>{formatAmount(balance.decrease)}</td>
      <td className={`${tdClass} font-semibold`}>{formatAmount(balance.end)}</td>
    </>
  );
}

const MEDALS = ["bg-[#CFB40B] text-white", "bg-slate-300 text-slate-700", "bg-[#e2b48a] text-[#5b3412]"];
const pctText = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%` : "");
const SHOWN = 15;

// How a balance moved over the period: up is bad for a debt.
function Move({ b }: { b: Balance }) {
  const diff = b.end - b.start;
  if (Math.abs(diff) < 0.5) return <span className="text-muted-foreground">առանց փոփոխության</span>;
  return (
    <span className={diff > 0 ? "text-red-700" : "text-emerald-700"}>
      {diff > 0 ? "▲" : "▼"} {formatAmount(Math.abs(diff))}
    </span>
  );
}

// A ranked list of balances; a row may open to the rows inside it.
function RankList({ rows, whole, sub }: { rows: (Balance & { name: string; note?: string; inner?: (Balance & { name: string })[] })[]; whole: number; sub?: string }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const max = Math.max(0, ...rows.map((r) => r.end));
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <>
      <ol>
        {shown.map((r, i) => {
          const isOpen = open === r.name;
          return (
            <li key={r.name} className="border-t border-border first:border-0">
              <button
                type="button"
                disabled={!r.inner}
                onClick={() => setOpen(isOpen ? null : r.name)}
                aria-expanded={r.inner ? isOpen : undefined}
                className="flex w-full items-center gap-3 py-3 text-left"
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${r.end > 0 ? MEDALS[i] ?? "bg-muted text-muted-foreground" : "bg-muted text-muted-foreground"}`}>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-foreground">{r.name}</span>
                    <span className="whitespace-nowrap text-sm font-bold tabular-nums text-foreground">
                      {formatAmount(r.end)}
                      {r.end > 0 && <span className="ml-1.5 text-[11px] font-semibold text-muted-foreground">{pctText(r.end, whole)}</span>}
                      {/* A negative balance: the customer paid in advance. */}
                      {r.end < 0 && <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">կանխավճար</span>}
                    </span>
                  </span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-gradient-to-r from-[#3730a3] to-[#6366f1]" style={{ width: `${max > 0 ? Math.max(0, (r.end / max) * 100) : 0}%` }} />
                  </span>
                  <span className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
                    <span>
                      {r.note ?? sub}
                      {r.inner && <span className={`ml-1 inline-block transition-transform ${isOpen ? "rotate-90" : ""}`}>▸</span>}
                    </span>
                    <Move b={r} />
                  </span>
                </span>
              </button>
              {isOpen && r.inner && (
                <div className="mb-3 ml-10 rounded-xl bg-muted/50 px-3 py-1">
                  {[...r.inner].sort((a, b) => b.end - a.end).map((p) => (
                    <div key={p.name} className="flex items-baseline justify-between gap-3 border-t border-border/70 py-2 text-sm first:border-0">
                      <span className="min-w-0 break-words">{p.name}</span>
                      <span className="whitespace-nowrap text-right tabular-nums">
                        <b>{formatAmount(p.end)}</b>
                        <span className="block text-[11px]"><Move b={p} /></span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {rows.length > SHOWN && (
        <button type="button" onClick={() => setAll((v) => !v)} className="w-full py-2 text-xs font-semibold text-[#3730a3]">
          {all ? "Ցույց տալ քիչ" : `Ցույց տալ բոլորը (${rows.length})`}
        </button>
      )}
    </>
  );
}

function CurrencyView({ rows, range, currency }: { rows: DebtRow[]; range: DateRange; currency: string | null }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [view, setView] = useState<"debtors" | "managers" | "table">("debtors");
  const { groups, totals } = buildGroups(rows);
  const allExpanded = groups.every((g) => expanded.has(g.name));

  const toggle = (name: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  // Every partner once, with its manager; a partner with several managers is listed per manager.
  const debtors = groups
    .flatMap((g) => g.partners.map((p) => ({ ...p, name: groups.length > 1 ? `${p.name}` : p.name, note: g.name, key: `${g.name}::${p.name}` })))
    .sort((a, b) => b.end - a.end)
    .map((p, i, list) => ({ ...p, name: list.filter((x) => x.name === p.name).length > 1 ? `${p.name} · ${p.note}` : p.name }));
  const managers = [...groups].sort((a, b) => b.end - a.end).map((g) => ({ ...g, note: `${g.partners.length} գործընկեր`, inner: g.partners }));
  const debtorCount = debtors.filter((d) => d.end > 0).length;
  const owed = totals.start + totals.increase;
  const collected = owed > 0 ? (totals.decrease / owed) * 100 : null;
  const change = totals.start !== 0 ? ((totals.end - totals.start) / Math.abs(totals.start)) * 100 : null;
  const cur = currency ? ` ${currency}` : "";

  return (
    <div className="space-y-3.5">
      <Hero tone="indigo">
        <div className="grid gap-4 md:grid-cols-[1.3fr,1fr]">
          <div>
            <div className="text-sm opacity-80">
              Պարտք {formatDisplayDate(range.end)}-ի դրությամբ{cur}
            </div>
            <div className="mt-1 text-[38px] font-extrabold leading-tight tracking-tight tabular-nums md:text-5xl">{formatAmount(totals.end)}</div>
            <div className="mt-2.5 flex flex-wrap gap-2 text-[13px] font-semibold">
              <span className="rounded-full bg-white/15 px-3 py-1">
                <Change value={change} invert light /> {formatDisplayDate(range.start)}-ից
              </span>
              <span className="rounded-full bg-white/15 px-3 py-1">{debtorCount} պարտապան</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <HeroStat label="Նոր պարտք" value={formatAmount(totals.increase)} note="ժամանակահատվածում" />
            <HeroStat label="Վճարվել է" value={formatAmount(totals.decrease)} note={collected === null ? undefined : `հավաքագրում ${collected.toFixed(0)}%`} />
          </div>
        </div>
      </Hero>

      <div className="min-w-0 rounded-2xl border bg-card p-4 text-card-foreground shadow-sm sm:p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <Segmented
            options={[
              { value: "debtors", label: "🏆 Պարտապաններ" },
              { value: "managers", label: "👤 Մենեջերներ" },
              { value: "table", label: "📋 Աղյուսակ" },
            ]}
            value={view}
            onChange={setView}
          />
          {view === "table" && (
            <button
              type="button"
              onClick={() => setExpanded(allExpanded ? new Set() : new Set(groups.map((g) => g.name)))}
              className="hidden text-xs font-semibold text-[#3730a3] hover:underline md:inline"
            >
              {allExpanded ? "Փակել բոլորը" : "Բացել բոլորը"}
            </button>
          )}
        </div>

        {view === "debtors" && <RankList rows={debtors} whole={totals.end} />}
        {view === "managers" && (
          <>
            <p className="text-xs text-muted-foreground">Սեղմեք մենեջերի վրա՝ նրա գործընկերներին տեսնելու համար</p>
            <RankList rows={managers} whole={totals.end} />
          </>
        )}
        {view === "table" && (
          <>
            <div className="md:hidden">
              <MobileRows
                rows={groups.map((g) => ({
                  key: g.name,
                  title: g.name,
                  value: formatAmount(g.end),
                  details: balanceDetails(g, range),
                  children: g.partners.map((p) => ({ key: `${g.name}::${p.name}`, title: p.name, value: formatAmount(p.end), details: balanceDetails(p, range) })),
                }))}
                total={{ key: "total", title: "Ընդամենը", value: formatAmount(totals.end), details: balanceDetails(totals, range) }}
              />
            </div>
            <div className="-mx-4 hidden overflow-x-auto px-4 sm:-mx-5 sm:px-5 md:block">
              <table className="min-w-full border-collapse">
                <thead>
                  <tr>
                    <th className={`${thClass} ${stickyClass}`}>Մենեջեր / Գործընկեր</th>
                    <th className={`${thClass} whitespace-normal text-right`}>
                      Սկզբնական մնացորդ
                      <div className="font-normal">{formatDisplayDate(range.start)}</div>
                    </th>
                    <th className={`${thClass} text-right`}>Ավելացում</th>
                    <th className={`${thClass} text-right`}>Նվազում</th>
                    <th className={`${thClass} whitespace-normal text-right`}>
                      Վերջնական մնացորդ
                      <div className="font-normal">{formatDisplayDate(range.end)}</div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((group) => {
                    const isOpen = expanded.has(group.name);
                    return (
                      <Fragment key={group.name}>
                        <tr className="bg-muted/30">
                          <th scope="row" className={`${thClass} ${stickyClass} max-w-[14rem] whitespace-normal bg-muted font-semibold text-foreground`}>
                            <button type="button" onClick={() => toggle(group.name)} aria-expanded={isOpen} className="inline-flex items-center gap-2 text-left">
                              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-input bg-background text-sm leading-none">
                                {isOpen ? "−" : "+"}
                              </span>
                              {group.name}
                            </button>
                          </th>
                          <BalanceCells balance={group} bold />
                        </tr>
                        {isOpen &&
                          group.partners.map((partner) => (
                            <tr key={`${group.name}::${partner.name}`}>
                              <th scope="row" className={`${thClass} ${stickyClass} max-w-[14rem] whitespace-normal pl-10 font-normal text-foreground`}>
                                {partner.name}
                              </th>
                              <BalanceCells balance={partner} />
                            </tr>
                          ))}
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/50">
                    <th scope="row" className={`${thClass} ${stickyClass} bg-muted text-foreground`}>
                      Ընդամենը
                    </th>
                    <BalanceCells balance={totals} bold />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// One view per currency, so amounts in different currencies are never added up.
export default function DebtsTable({ rows, range }: { rows: DebtRow[]; range: DateRange }) {
  const byCurrency = new Map<string, DebtRow[]>();
  rows.forEach((row) => {
    const currency = String(row.Валюта ?? "").trim();
    byCurrency.set(currency, [...(byCurrency.get(currency) ?? []), row]);
  });
  // The currency with the most rows first: usually the local one.
  const currencies = Array.from(byCurrency.keys()).sort((a, b) => byCurrency.get(b)!.length - byCurrency.get(a)!.length || a.localeCompare(b));
  const [picked, setPicked] = useState<string | null>(null);
  const currency = picked !== null && byCurrency.has(picked) ? picked : currencies[0];

  if (rows.length === 0) {
    return <div className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground shadow-sm">Տվյալներ չկան</div>;
  }

  // One sheet per currency, managers with their partners underneath.
  const exportExcel = () => {
    const period = `${formatDisplayDate(range.start)} – ${formatDisplayDate(range.end)}`;
    const cells = (b: Balance) => [b.start, b.increase, b.decrease, b.end];
    return downloadXlsx(
      `Պարտքեր ${period}`,
      [...currencies].sort().map((cur) => {
        const { groups, totals } = buildGroups(byCurrency.get(cur)!);
        return {
          name: cur || "Պարտքեր",
          title: [`Պարտքեր${cur ? `, ${cur}` : ""}`, period],
          columns: [
            { header: "Մենեջեր / Գործընկեր", width: 42 },
            { header: `Սկզբնական մնացորդ ${formatDisplayDate(range.start)}`, numeric: true, width: 20 },
            { header: "Ավելացում", numeric: true },
            { header: "Նվազում", numeric: true },
            { header: `Վերջնական մնացորդ ${formatDisplayDate(range.end)}`, numeric: true, width: 20 },
          ],
          rows: groups.flatMap((g) => [
            { cells: [g.name, ...cells(g)], level: 0 as const },
            ...g.partners.map((p) => ({ cells: [p.name, ...cells(p)], level: 1 as const })),
          ]),
          total: ["Ընդամենը", ...cells(totals)],
        };
      }),
    );
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {currencies.length > 1 ? (
          <Segmented options={currencies.map((c) => ({ value: c, label: c || "Առանց արժույթի" }))} value={currency} onChange={setPicked} />
        ) : (
          <span />
        )}
        <ExcelButton onExport={exportExcel} />
      </div>
      <CurrencyView key={currency || "-"} rows={byCurrency.get(currency)!} range={range} currency={currency || null} />
    </div>
  );
}
