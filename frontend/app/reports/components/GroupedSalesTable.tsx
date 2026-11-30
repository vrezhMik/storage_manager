"use client";

import { Fragment, useState } from "react";
import { formatDisplayDate } from "./DateRangeModal";
import ExcelButton from "../../components/ExcelButton";
import { Hero, HeroStat, Segmented } from "../../components/PageKit";
import MobileRows from "./MobileRows";
import { downloadXlsx } from "../../lib/excel";
import {
  SaleRow,
  formatAmount,
  rowDate,
  rowPartner,
  stickyClass,
  tdClass,
  thClass,
  toNumber,
  NO_MANAGER,
  NO_VALUE,
} from "../sales/salesData";

type Amounts = { byDate: Map<string, number>; total: number };

type Group = Amounts & {
  name: string;
  partners: (Amounts & { name: string })[];
};

const addAmount = (target: Amounts, date: string, amount: number) => {
  target.byDate.set(date, (target.byDate.get(date) ?? 0) + amount);
  target.total += amount;
};

const emptyAmounts = (): Amounts => ({ byDate: new Map(), total: 0 });

const buildGroups = (rows: SaleRow[], groupOf: (row: SaleRow) => string) => {
  const groupsByName = new Map<string, Amounts & { partners: Map<string, Amounts> }>();
  const totals = emptyAmounts();
  const dates = new Set<string>();

  rows.forEach((row) => {
    const groupName = groupOf(row);
    const partner = rowPartner(row);
    const date = rowDate(row);
    const amount = toNumber(row.СуммаВыручки);
    dates.add(date);

    let group = groupsByName.get(groupName);
    if (!group) {
      group = { ...emptyAmounts(), partners: new Map() };
      groupsByName.set(groupName, group);
    }
    let partnerAmounts = group.partners.get(partner);
    if (!partnerAmounts) {
      partnerAmounts = emptyAmounts();
      group.partners.set(partner, partnerAmounts);
    }
    addAmount(group, date, amount);
    addAmount(partnerAmounts, date, amount);
    addAmount(totals, date, amount);
  });

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  // Rows without a group name go last.
  const isEmptyGroup = (name: string) => name === NO_MANAGER || name === NO_VALUE;
  const groupOrder = (a: { name: string }, b: { name: string }) =>
    Number(isEmptyGroup(a.name)) - Number(isEmptyGroup(b.name)) || byName(a, b);
  const groups: Group[] = Array.from(groupsByName, ([name, group]) => ({
    name,
    byDate: group.byDate,
    total: group.total,
    partners: Array.from(group.partners, ([partnerName, amounts]) => ({
      name: partnerName,
      ...amounts,
    })).sort(byName),
  })).sort(groupOrder);

  return { groups, totals, dates: Array.from(dates).sort() };
};

function AmountCells({ amounts, dates, bold }: { amounts: Amounts; dates: string[]; bold?: boolean }) {
  return (
    <>
      {dates.map((date) => {
        const value = amounts.byDate.get(date);
        return (
          <td key={date} className={`${tdClass} ${bold ? "font-semibold" : ""}`}>
            {value === undefined ? (
              <span className="text-muted-foreground">—</span>
            ) : (
              formatAmount(value)
            )}
          </td>
        );
      })}
      <td className={`${tdClass} font-semibold`}>{formatAmount(amounts.total)}</td>
    </>
  );
}

type Props = {
  rows: SaleRow[];
  // Name of the group (manager, warehouse, ...) each row belongs to.
  groupOf: (row: SaleRow) => string;
  // First column header, e.g. "Պահեստ / Գործընկեր".
  groupHeader: string;
  // Report name, used for the Excel file.
  title?: string;
};

const MEDALS = ["bg-[#CFB40B] text-white", "bg-slate-300 text-slate-700", "bg-[#e2b48a] text-[#5b3412]"];
const share = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%` : "");
// Partners shown under an opened group before "show all".
const PARTNERS_SHOWN = 10;

// One group in the ranking; tapping it lists its partners, biggest first.
function RankRow({ group, rank, max, whole }: { group: Group; rank: number; max: number; whole: number }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const partners = [...group.partners].sort((a, b) => b.total - a.total);
  const shown = all ? partners : partners.slice(0, PARTNERS_SHOWN);
  return (
    <li className="border-t border-border first:border-0">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-3 py-3 text-left">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${MEDALS[rank] ?? "bg-muted text-muted-foreground"}`}>{rank + 1}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold text-foreground">{group.name}</span>
            <span className="whitespace-nowrap text-sm font-bold tabular-nums text-foreground">
              {formatAmount(group.total)}
              <span className="ml-1.5 text-[11px] font-semibold text-muted-foreground">{share(group.total, whole)}</span>
            </span>
          </span>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-gradient-to-r from-[#00613C] to-[#0b8a57]" style={{ width: `${max > 0 ? Math.max(0, (group.total / max) * 100) : 0}%` }} />
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {group.partners.length} գործընկեր <span className={`inline-block transition-transform ${open ? "rotate-90" : ""}`}>▸</span>
          </span>
        </span>
      </button>
      {open && (
        <div className="mb-3 ml-10 rounded-xl bg-muted/50 px-3 py-1">
          {shown.map((p) => (
            <div key={p.name} className="flex items-baseline justify-between gap-3 border-t border-border/70 py-2 text-sm first:border-0">
              <span className="min-w-0 break-words">{p.name}</span>
              <span className="whitespace-nowrap tabular-nums">
                <b>{formatAmount(p.total)}</b>
                <span className="ml-1.5 text-[11px] text-muted-foreground">{share(p.total, group.total)}</span>
              </span>
            </div>
          ))}
          {partners.length > PARTNERS_SHOWN && (
            <button type="button" onClick={() => setAll((v) => !v)} className="w-full py-2 text-xs font-semibold text-[#00613C]">
              {all ? "Ցույց տալ քիչ" : `Ցույց տալ բոլորը (${partners.length})`}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

// Sales by group (manager, warehouse): a summary, a ranking with the partners
// inside each group, and the pivot with dates as columns.
export default function GroupedSalesTable({ rows, groupOf, groupHeader, title = "Վաճառք" }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [view, setView] = useState<"rank" | "dates">("rank");

  if (rows.length === 0) {
    return <div className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground shadow-sm">Տվյալներ չկան</div>;
  }

  const { groups, totals, dates } = buildGroups(rows, groupOf);
  const allExpanded = groups.every((g) => expanded.has(g.name));
  const groupLabel = groupHeader.split("/")[0].trim();
  const ranked = [...groups].sort((a, b) => b.total - a.total);
  const maxGroup = Math.max(0, ...groups.map((g) => g.total));
  const partnerCount = new Set(groups.flatMap((g) => g.partners.map((p) => p.name))).size;
  const average = dates.length ? totals.total / dates.length : 0;
  const best = ranked[0];

  const toggle = (name: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  // Phone cards: amounts per date, only dates with sales.
  const perDate = (a: Amounts) =>
    dates
      .filter((d) => a.byDate.has(d))
      .map((d) => ({ label: formatDisplayDate(d), value: formatAmount(a.byDate.get(d) ?? 0) }));

  // Excel gets every group with its partners already "opened".
  const exportExcel = () => {
    const amounts = (a: Amounts) => [...dates.map((d) => a.byDate.get(d) ?? null), a.total];
    const period = dates.length ? `${formatDisplayDate(dates[0])} – ${formatDisplayDate(dates[dates.length - 1])}` : "";
    return downloadXlsx(`${title} ${period}`, [
      {
        name: title,
        title: [title, period],
        columns: [
          { header: groupHeader, width: 42 },
          ...dates.map((d) => ({ header: formatDisplayDate(d), width: 14, numeric: true })),
          { header: "Ընդամենը", width: 16, numeric: true },
        ],
        rows: groups.flatMap((g) => [
          { cells: [g.name, ...amounts(g)], level: 0 as const },
          ...g.partners.map((p) => ({ cells: [p.name, ...amounts(p)], level: 1 as const })),
        ]),
        total: ["Ընդամենը", ...amounts(totals)],
      },
    ]);
  };

  return (
    <div className="space-y-3.5">
      <Hero>
        <div className="grid gap-4 md:grid-cols-[1.3fr,1fr]">
          <div>
            <div className="text-sm opacity-80">Վաճառք ժամանակահատվածում</div>
            <div className="mt-1 text-[38px] font-extrabold leading-tight tracking-tight tabular-nums md:text-5xl">{formatAmount(totals.total)}</div>
            {best && (
              <div className="mt-2.5 inline-flex max-w-full rounded-full bg-white/15 px-3 py-1 text-[13px] font-semibold">
                <span className="truncate">
                  🏆 {best.name} · {share(best.total, totals.total)}
                </span>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <HeroStat label="Միջին օրական" value={formatAmount(Math.round(average))} note={`${dates.length} օր վաճառքով`} />
            <HeroStat label={`${groupLabel}ներ`} value={groups.length} note={`${partnerCount} գործընկեր`} />
          </div>
        </div>
      </Hero>

      <div className="rounded-2xl border bg-card p-4 text-card-foreground shadow-sm sm:p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <Segmented
            options={[
              { value: "rank", label: "🏆 Վարկանիշ" },
              { value: "dates", label: "📅 Ըստ օրերի" },
            ]}
            value={view}
            onChange={setView}
          />
          <div className="flex items-center gap-3">
            {view === "dates" && (
              <button
                type="button"
                onClick={() => setExpanded(allExpanded ? new Set() : new Set(groups.map((g) => g.name)))}
                className="hidden text-xs font-semibold text-[#00613C] hover:underline md:inline"
              >
                {allExpanded ? "Փակել բոլորը" : "Բացել բոլորը"}
              </button>
            )}
            <ExcelButton onExport={exportExcel} />
          </div>
        </div>

        {view === "rank" ? (
          <>
            <p className="text-xs text-muted-foreground">Սեղմեք տողի վրա՝ գործընկերներին տեսնելու համար</p>
            <ol className="mt-1">
              {ranked.map((g, i) => (
                <RankRow key={g.name} group={g} rank={i} max={maxGroup} whole={totals.total} />
              ))}
            </ol>
          </>
        ) : (
          <>
            <div className="md:hidden">
              <MobileRows
                rows={groups.map((g) => ({
                  key: g.name,
                  title: g.name,
                  value: formatAmount(g.total),
                  details: perDate(g),
                  children: g.partners.map((p) => ({ key: `${g.name}::${p.name}`, title: p.name, value: formatAmount(p.total), details: perDate(p) })),
                }))}
                total={{ key: "total", title: "Ընդամենը", value: formatAmount(totals.total), details: perDate(totals) }}
              />
            </div>
            <div className="-mx-4 hidden overflow-x-auto px-4 sm:-mx-5 sm:px-5 md:block">
              <table className="min-w-full border-collapse">
                <thead>
                  <tr>
                    <th rowSpan={2} className={`${thClass} ${stickyClass}`}>
                      {groupHeader}
                    </th>
                    <th colSpan={dates.length} className={`${thClass} text-center`}>
                      Ամսաթիվ
                    </th>
                    <th rowSpan={2} className={`${thClass} text-right`}>
                      Ընդամենը
                    </th>
                  </tr>
                  <tr>
                    {dates.map((date) => (
                      <th key={date} className={`${thClass} text-right`}>
                        {formatDisplayDate(date)}
                      </th>
                    ))}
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
                          <AmountCells amounts={group} dates={dates} bold />
                        </tr>
                        {isOpen &&
                          group.partners.map((partner) => (
                            <tr key={`${group.name}::${partner.name}`}>
                              <th scope="row" className={`${thClass} ${stickyClass} max-w-[14rem] whitespace-normal pl-10 font-normal text-foreground`}>
                                {partner.name}
                              </th>
                              <AmountCells amounts={partner} dates={dates} />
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
                    <AmountCells amounts={totals} dates={dates} bold />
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
