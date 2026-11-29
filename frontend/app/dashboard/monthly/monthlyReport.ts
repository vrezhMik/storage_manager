// The head's monthly summary: one month's numbers from the existing 1C reports,
// compared with the previous month and the same month last year, plus findings
// from fixed rules (no AI). Every block is optional: a report 1C did not answer
// (or the user may not open) is left out.
import type { AbcRow } from "../../reports/abc/AbcTable";
import type { DebtRow } from "../../reports/debts/DebtsTable";
import type { FrozenStockData } from "../../reports/frozen-stock/FrozenStockClient";
import type { OverdueData } from "../../reports/overdue-debts/OverdueDebtsClient";
import type { MonthlyRow } from "../../reports/sales-monthly/SalesMonthlyClient";
import type { RetailPlanData } from "../../retail/RetailClient";
import { toNumber } from "../../reports/sales/salesData";

export type ReportInputs = {
  month: string; // yyyy-MM
  totals: MonthlyRow[] | null; // no grouping, month-12 .. month (rows per warehouse)
  partners: MonthlyRow[] | null; // by partner, month-6 .. month
  managers: MonthlyRow[] | null; // by manager, month-1 .. month
  items: MonthlyRow[] | null; // by item, month-1 .. month
  abc: AbcRow[] | null; // month, with cost when the month is closed
  abcPrev: AbcRow[] | null;
  debts: DebtRow[] | null; // balances at the start and the end of the month
  overdue: OverdueData | null; // at the month's last day
  overduePrev: OverdueData | null; // at the previous month's last day
  frozen: FrozenStockData | null; // 90+ days without sales, at the month's last day
  days: { date: string; amount: number }[] | null; // sales per day in the month
  plan: RetailPlanData | null; // store plans at the month's last day
  // Only from the 1C MonthlyReport method: cash receipts of month-1 and month, and by hour.
  receipts?: ReceiptRow[] | null;
  hours?: { Час?: number | string; Чеков?: number | string; Сумма?: number | string }[] | null;
};

export type ReceiptRow = {
  Месяц?: string;
  Склад?: string;
  Чеков?: number | string;
  Сумма?: number | string;
  Позиций?: number | string;
  Скидка?: number | string;
  Возвратов?: number | string;
  СуммаВозвратов?: number | string;
};

export type ReceiptStats = { checks: number; sum: number; average: number; perCheck: number; discount: number; returns: number; returnsSum: number };

export type Level = "bad" | "warn" | "good" | "info";
export type Finding = { level: Level; text: string };
export type Compared = { name: string; value: number; prev: number };
export type Report = {
  month: string;
  revenue: number;
  revenuePrev: number | null;
  revenueLastYear: number | null;
  trend: { month: string; value: number }[];
  margin: { revenue: number; cost: number; pct: number; pctPrev: number | null } | null;
  stores: Compared[];
  managers: Compared[];
  customers: (Compared & { share: number })[];
  lostCustomers: { name: string; average: number }[];
  newCustomers: { count: number; sum: number };
  risingItems: Compared[];
  fallingItems: Compared[];
  lossItems: { name: string; revenue: number; cost: number }[];
  receivables: { start: number; end: number } | null;
  overdue: { total: number; prev: number | null; top: { name: string; amount: number; days: number }[] } | null;
  frozen: { cost: number; items: number; byStore: { name: string; cost: number }[] } | null;
  weekdays: { day: number; average: number }[] | null; // 0 = Monday
  bestDay: { date: string; amount: number } | null;
  plan: { name: string; sales: number; plan: number; pct: number }[] | null;
  forecast: number | null;
  receipts: {
    now: ReceiptStats;
    prev: ReceiptStats | null;
    byStore: { name: string; now: ReceiptStats; prev: ReceiptStats | null }[];
  } | null;
  hours: { hour: number; checks: number; sum: number }[] | null;
  findings: Finding[];
};

const statsOf = (rows: ReceiptRow[]): ReceiptStats | null => {
  if (!rows.length) return null;
  const n = (k: keyof ReceiptRow) => rows.reduce((s, r) => s + toNumber(r[k]), 0);
  const checks = n("Чеков");
  const sum = n("Сумма");
  if (checks <= 0) return null;
  return {
    checks,
    sum,
    average: sum / checks,
    perCheck: n("Позиций") / checks,
    discount: n("Скидка"),
    returns: n("Возвратов"),
    returnsSum: n("СуммаВозвратов"),
  };
};

const pad = (n: number) => String(n).padStart(2, "0");
const monthIndex = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return y * 12 + (m - 1);
};
export const shiftMonth = (ym: string, delta: number) => {
  const i = monthIndex(ym) + delta;
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
};
export const lastDayOf = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${pad(new Date(y, m, 0).getDate())}`;
};
const MONTHS_GEN = ["հունվարի", "փետրվարի", "մարտի", "ապրիլի", "մայիսի", "հունիսի", "հուլիսի", "օգոստոսի", "սեպտեմբերի", "հոկտեմբերի", "նոյեմբերի", "դեկտեմբերի"];
const MONTHS = ["Հունվար", "Փետրվար", "Մարտ", "Ապրիլ", "Մայիս", "Հունիս", "Հուլիս", "Օգոստոս", "Սեպտեմբեր", "Հոկտեմբեր", "Նոյեմբեր", "Դեկտեմբեր"];
export const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const monthGen = (ym: string) => MONTHS_GEN[Number(ym.slice(5, 7)) - 1];

const rowMonth = (row: MonthlyRow) => String(row.Месяц ?? row.Период ?? "").slice(0, 7);
const text = (value: unknown, fallback = "—") => String(value ?? "").trim() || fallback;
// Walk-in buyers in 1C ("Розничный покупатель"): not a customer that can be lost or depended on.
const isWalkIn = (name: string) => /розничн|մանրածախ|retail|անհայտ/i.test(name);

const fmt = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/ /g, " ");
const pctText = (n: number) => `${Math.abs(n).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`;
const change = (current: number, base: number) => (base > 0 ? ((current - base) / base) * 100 : null);

const sumBy = (rows: MonthlyRow[], key: (r: MonthlyRow) => string, month: string) => {
  const map = new Map<string, number>();
  rows.forEach((r) => {
    if (rowMonth(r) !== month) return;
    const k = key(r);
    map.set(k, (map.get(k) ?? 0) + toNumber(r.Сумма));
  });
  return map;
};

const compare = (rows: MonthlyRow[], key: (r: MonthlyRow) => string, month: string): Compared[] => {
  const now = sumBy(rows, key, month);
  const before = sumBy(rows, key, shiftMonth(month, -1));
  const names = new Set(Array.from(now.keys()).concat(Array.from(before.keys())));
  return Array.from(names)
    .map((name) => ({ name, value: now.get(name) ?? 0, prev: before.get(name) ?? 0 }))
    .sort((a, b) => b.value - a.value);
};

const marginOf = (rows: AbcRow[] | null) => {
  if (!rows?.length) return null;
  let revenue = 0;
  let cost = 0;
  let withCost = false;
  rows.forEach((r) => {
    revenue += toNumber(r.СуммаВыручки);
    if (r.Себестоимость !== undefined && r.Себестоимость !== null && r.Себестоимость !== "") {
      cost += toNumber(r.Себестоимость);
      if (toNumber(r.Себестоимость) !== 0) withCost = true;
    }
  });
  // No cost at all = the month is not closed in 1C yet: no margin rather than 100%.
  return withCost && revenue > 0 ? { revenue, cost, pct: ((revenue - cost) / revenue) * 100 } : null;
};

const overdueOf = (data: OverdueData | null, date: string) => {
  if (!data?.Debts) return null;
  const end = Date.parse(date);
  const byPartner = new Map<string, { amount: number; days: number }>();
  let total = 0;
  data.Debts.forEach((d) => {
    const amount = toNumber(d.Долг);
    const due = Date.parse(String(d.ДатаПогашения ?? "").slice(0, 10));
    if (amount <= 0 || Number.isNaN(due) || due >= end) return;
    const days = Math.round((end - due) / 86_400_000);
    total += amount;
    const name = text(d.Партнер);
    const prev = byPartner.get(name) ?? { amount: 0, days: 0 };
    byPartner.set(name, { amount: prev.amount + amount, days: Math.max(prev.days, days) });
  });
  const top = Array.from(byPartner).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.amount - a.amount).slice(0, 5);
  return { total, top };
};

export function buildReport(input: ReportInputs): Report {
  const { month } = input;
  const prevMonth = shiftMonth(month, -1);
  const lastYear = shiftMonth(month, -12);
  const findings: Finding[] = [];
  const add = (level: Level, t: string) => findings.push({ level, text: t });

  // Sales trend
  const totals = input.totals ?? [];
  const byMonth = new Map<string, number>();
  totals.forEach((r) => byMonth.set(rowMonth(r), (byMonth.get(rowMonth(r)) ?? 0) + toNumber(r.Сумма)));
  const trend = Array.from({ length: 13 }, (_, i) => shiftMonth(month, i - 12)).map((m) => ({ month: m, value: byMonth.get(m) ?? 0 }));
  const revenue = byMonth.get(month) ?? 0;
  const revenuePrev = byMonth.has(prevMonth) ? byMonth.get(prevMonth)! : null;
  const revenueLastYear = byMonth.has(lastYear) ? byMonth.get(lastYear)! : null;

  const vsPrev = revenuePrev !== null ? change(revenue, revenuePrev) : null;
  const vsYear = revenueLastYear !== null ? change(revenue, revenueLastYear) : null;
  if (vsPrev !== null && Math.abs(vsPrev) >= 10) {
    add(vsPrev < 0 ? "bad" : "good", `Վաճառքը ${vsPrev < 0 ? "նվազել" : "աճել"} է ${pctText(vsPrev)}-ով նախորդ ամսվա համեմատ (${fmt(revenuePrev!)} → ${fmt(revenue)})։`);
  }
  if (vsYear !== null && Math.abs(vsYear) >= 10) {
    add(vsYear < 0 ? "warn" : "good", `Անցյալ տարվա ${monthGen(month)} համեմատ վաճառքը ${vsYear < 0 ? "պակաս" : "ավելի"} է ${pctText(vsYear)}-ով։`);
  }

  // Stores (warehouses) — the retail view
  const stores = compare(totals, (r) => text(r.Склад, "Առանց պահեստի"), month).filter((s) => s.value > 0 || s.prev > 0);
  if (stores.length > 1 && revenuePrev !== null) {
    const diff = revenue - revenuePrev;
    const moves = stores.map((s) => ({ ...s, delta: s.value - s.prev }));
    const driver = [...moves].sort((a, b) => (diff < 0 ? a.delta - b.delta : b.delta - a.delta))[0];
    if (driver && Math.abs(diff) > 0 && Math.sign(driver.delta) === Math.sign(diff) && Math.abs(driver.delta) >= Math.abs(diff) * 0.5) {
      add(diff < 0 ? "warn" : "info", `Փոփոխության հիմնական մասը «${driver.name}»-ից է. ${driver.delta < 0 ? "−" : "+"}${fmt(Math.abs(driver.delta))}։`);
    }
    const falling = moves.filter((s) => s.prev > 0 && change(s.value, s.prev)! <= -20);
    falling.slice(0, 2).forEach((s) => add("warn", `«${s.name}» խանութի վաճառքը նվազել է ${pctText(change(s.value, s.prev)!)}-ով։`));
  }

  // Margin (only when the month is closed in 1C)
  const m = marginOf(input.abc);
  const mPrev = marginOf(input.abcPrev);
  const margin = m ? { ...m, pctPrev: mPrev?.pct ?? null } : null;
  if (margin && margin.pctPrev !== null && Math.abs(margin.pct - margin.pctPrev) >= 3) {
    add(margin.pct < margin.pctPrev ? "bad" : "good", `Համախառն մարժան ${margin.pct < margin.pctPrev ? "ընկել" : "բարձրացել"} է ${margin.pctPrev.toFixed(1)}%-ից ${margin.pct.toFixed(1)}%։`);
  }
  const lossItems = (input.abc ?? [])
    .map((r) => ({ name: text(r.Номенклатура), revenue: toNumber(r.СуммаВыручки), cost: toNumber(r.Себестоимость) }))
    .filter((r) => r.revenue > 0 && r.cost > r.revenue)
    .sort((a, b) => b.cost - b.revenue - (a.cost - a.revenue))
    .slice(0, 5);
  if (margin && lossItems.length) {
    add("bad", `${lossItems.length} ապրանք վաճառվել է ինքնարժեքից ցածր, օրինակ «${lossItems[0].name}» (−${fmt(lossItems[0].cost - lossItems[0].revenue)})։`);
  }

  // Customers
  const partnerRows = input.partners ?? [];
  const customersAll = compare(partnerRows, (r) => text(r.Партнер), month);
  const named = customersAll.filter((c) => !isWalkIn(c.name));
  const customers = customersAll.slice(0, 10).map((c) => ({ ...c, share: revenue > 0 ? (c.value / revenue) * 100 : 0 }));
  const top = named[0];
  if (top && revenue > 0 && top.value / revenue >= 0.3) {
    add("warn", `Վաճառքի ${pctText((top.value / revenue) * 100)}-ը մեկ հաճախորդից է («${top.name}»). կախվածության ռիսկ։`);
  }
  const history = Array.from({ length: 6 }, (_, i) => shiftMonth(month, -1 - i));
  const perMonth = history.map((h) => sumBy(partnerRows, (r) => text(r.Партнер), h));
  const thisMonth = sumBy(partnerRows, (r) => text(r.Партнер), month);
  const regulars = new Map<string, number[]>();
  perMonth.forEach((map) => map.forEach((v, name) => v > 0 && regulars.set(name, [...(regulars.get(name) ?? []), v])));
  const lostCustomers = Array.from(regulars)
    .filter(([name, values]) => !isWalkIn(name) && values.length >= 3 && !(thisMonth.get(name) ?? 0))
    .map(([name, values]) => ({ name, average: values.reduce((s: number, v: number) => s + v, 0) / values.length }))
    .sort((a, b) => b.average - a.average);
  if (lostCustomers.length) {
    add("warn", `${lostCustomers.length} կանոնավոր հաճախորդ այս ամիս ոչինչ չի գնել${lostCustomers.length ? `, ամենամեծը՝ «${lostCustomers[0].name}» (միջինում ${fmt(lostCustomers[0].average)} ամսական)` : ""}։`);
  }
  const fresh = Array.from(thisMonth).filter(([name, v]) => v > 0 && !isWalkIn(name) && !regulars.has(name));
  const newCustomers = { count: fresh.length, sum: fresh.reduce((s, [, v]) => s + v, 0) };
  if (partnerRows.length && newCustomers.count) {
    add("good", `${newCustomers.count} նոր հաճախորդ (վերջին 6 ամսում չէին գնել)՝ ${fmt(newCustomers.sum)} վաճառքով։`);
  }

  // Managers
  const managers = compare(input.managers ?? [], (r) => text(r.Менеджер, "Առանց մենեջերի"), month);
  const managerDrop = managers.filter((x) => x.prev > 0 && change(x.value, x.prev)! <= -25).sort((a, b) => a.value - a.prev - (b.value - b.prev))[0];
  if (managerDrop) add("warn", `${managerDrop.name}-ի վաճառքը նվազել է ${pctText(change(managerDrop.value, managerDrop.prev)!)}-ով։`);

  // Items that moved
  const itemMoves = compare(input.items ?? [], (r) => text(r.Номенклатура), month).map((i) => ({ ...i, delta: i.value - i.prev }));
  const risingItems = itemMoves.filter((i) => i.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 5);
  const fallingItems = itemMoves.filter((i) => i.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 5);

  // Debts
  let receivables: Report["receivables"] = null;
  if (input.debts) {
    const start = input.debts.reduce((s, d) => s + Math.max(0, toNumber(d.НачальныйОстаток)), 0);
    const end = input.debts.reduce((s, d) => s + Math.max(0, toNumber(d.КонечныйОстаток)), 0);
    receivables = { start, end };
    const grow = change(end, start);
    if (grow !== null && grow >= 15 && end - start > 0) add("warn", `Դեբիտորական պարտքն աճել է ${pctText(grow)}-ով (${fmt(start)} → ${fmt(end)})։`);
    if (revenue > 0 && end > revenue * 1.5) add("warn", `Պարտքը (${fmt(end)}) ավելի քան 1.5 ամսվա վաճառք է. գումարը «սառած» է հաճախորդների մոտ։`);
  }
  const od = overdueOf(input.overdue, lastDayOf(month));
  const odPrev = overdueOf(input.overduePrev, lastDayOf(prevMonth));
  const overdue = od ? { total: od.total, prev: odPrev?.total ?? null, top: od.top } : null;
  if (overdue && overdue.total > 0) {
    const grew = overdue.prev !== null && overdue.total - overdue.prev > 0 ? `, աճը՝ +${fmt(overdue.total - overdue.prev)}` : "";
    const worst = overdue.top[0];
    add(overdue.prev !== null && overdue.total > overdue.prev ? "bad" : "info",
      `Ժամկետանց պարտք՝ ${fmt(overdue.total)}${grew}${worst ? `. ամենամեծը՝ «${worst.name}» (${fmt(worst.amount)}, ${worst.days} օր)` : ""}։`);
  }

  // Frozen stock
  let frozen: Report["frozen"] = null;
  if (input.frozen?.Stock) {
    const byStore = new Map<string, number>();
    let cost = 0;
    input.frozen.Stock.forEach((s) => {
      const c = toNumber(s.Себестоимость);
      cost += c;
      const name = text(s.Склад);
      byStore.set(name, (byStore.get(name) ?? 0) + c);
    });
    frozen = { cost, items: input.frozen.Stock.length, byStore: Array.from(byStore).map(([name, c]) => ({ name, cost: c })).sort((a, b) => b.cost - a.cost) };
    if (cost > 0) add(revenue > 0 && cost > revenue * 0.5 ? "warn" : "info", `${fmt(cost)} (ինքնարժեքով) ապրանք 90+ օր չի վաճառվել. ${frozen.items} դիրք${frozen.byStore.length > 1 ? `, ամենաշատը՝ «${frozen.byStore[0].name}»` : ""}։`);
  }

  // Days of the week (from the month's daily sales)
  let weekdays: Report["weekdays"] = null;
  let bestDay: Report["bestDay"] = null;
  if (input.days?.length) {
    const sums = Array(7).fill(0);
    const counts = Array(7).fill(0);
    input.days.forEach(({ date, amount }) => {
      const d = (new Date(`${date}T12:00:00`).getDay() + 6) % 7;
      sums[d] += amount;
      counts[d] += 1;
    });
    weekdays = sums.map((s, day) => ({ day, average: counts[day] ? s / counts[day] : 0 }));
    bestDay = [...input.days].sort((a, b) => b.amount - a.amount)[0] ?? null;
    const open = weekdays.filter((w) => w.average > 0);
    if (open.length >= 5) {
      const best = [...open].sort((a, b) => b.average - a.average)[0];
      const worst = [...open].sort((a, b) => a.average - b.average)[0];
      if (worst.average > 0 && best.average / worst.average >= 1.5) {
        const names = ["երկուշաբթի", "երեքշաբթի", "չորեքշաբթի", "հինգշաբթի", "ուրբաթ", "շաբաթ", "կիրակի"];
        add("info", `Ամենաուժեղ օրը ${names[best.day]}ն է, ամենաթույլը՝ ${names[worst.day]}ը (${(best.average / worst.average).toFixed(1)} անգամ տարբերություն). ակցիաները կարելի է պլանավորել թույլ օրերին։`);
      }
    }
  }

  // Store plans
  let plan: Report["plan"] = null;
  if (input.plan?.Stores?.length) {
    plan = input.plan.Stores.map((s) => {
      const sales = toNumber(s.Продажи);
      const target = toNumber(s.План);
      return { name: text(s.Магазин ?? s.Склад), sales, plan: target, pct: target > 0 ? (sales / target) * 100 : 0 };
    })
      .filter((s) => s.plan > 0)
      .sort((a, b) => b.pct - a.pct);
    const missed = plan.filter((s) => s.pct < 90);
    if (plan.length && missed.length) add("warn", `Պլանը չեն կատարել ${missed.length} խանութ. ամենացածրը՝ «${missed[missed.length - 1].name}» (${missed[missed.length - 1].pct.toFixed(0)}%)։`);
    else if (plan.length) add("good", "Բոլոր խանութները կատարել են պլանի առնվազն 90%-ը։");
  }

  // Next month: this month × last year's move from this month to the next; else the 3-month average.
  let forecast: number | null = null;
  const lyNow = byMonth.get(lastYear) ?? 0;
  const lyNext = byMonth.get(shiftMonth(lastYear, 1)) ?? 0;
  if (revenue > 0 && lyNow > 0 && lyNext > 0) forecast = revenue * (lyNext / lyNow);
  else {
    const last3 = [0, -1, -2].map((d) => byMonth.get(shiftMonth(month, d)) ?? 0).filter((v) => v > 0);
    forecast = last3.length === 3 ? last3.reduce((s, v) => s + v, 0) / 3 : null;
  }

  // Cash receipts: traffic (number of receipts) vs. the average receipt explains a sales change.
  let receipts: Report["receipts"] = null;
  const receiptRows = input.receipts ?? [];
  const nowStats = statsOf(receiptRows.filter((r) => String(r.Месяц ?? "").slice(0, 7) === month));
  if (nowStats) {
    const prevRows = receiptRows.filter((r) => String(r.Месяц ?? "").slice(0, 7) === prevMonth);
    const prevStats = statsOf(prevRows);
    const storeNames = Array.from(new Set(receiptRows.map((r) => text(r.Склад))));
    const byStore = storeNames
      .map((name) => ({
        name,
        now: statsOf(receiptRows.filter((r) => text(r.Склад) === name && String(r.Месяц ?? "").slice(0, 7) === month)),
        prev: statsOf(receiptRows.filter((r) => text(r.Склад) === name && String(r.Месяц ?? "").slice(0, 7) === prevMonth)),
      }))
      .filter((s): s is { name: string; now: ReceiptStats; prev: ReceiptStats | null } => s.now !== null)
      .sort((a, b) => b.now.sum - a.now.sum);
    receipts = { now: nowStats, prev: prevStats, byStore };

    if (prevStats) {
      const traffic = change(nowStats.checks, prevStats.checks)!;
      const avg = change(nowStats.average, prevStats.average)!;
      const salesMove = change(nowStats.sum, prevStats.sum)!;
      if (Math.abs(salesMove) >= 5) {
        if (Math.abs(traffic) < 5 && Math.abs(avg) >= 5) {
          add(avg < 0 ? "warn" : "good",
            `Գնորդների թիվը գրեթե նույնն է (${traffic >= 0 ? "+" : "−"}${pctText(traffic)}), բայց միջին կտրոնը ${avg < 0 ? "նվազել" : "աճել"} է ${pctText(avg)}-ով (${fmt(prevStats.average)} → ${fmt(nowStats.average)})${avg < 0 ? ". արժե աշխատել լրացուցիչ վաճառքի և վաճառողների հետ" : ""}։`);
        } else if (Math.abs(traffic) >= 5) {
          add(traffic < 0 ? "warn" : "good",
            `Կտրոնների քանակը ${traffic < 0 ? "նվազել" : "աճել"} է ${pctText(traffic)}-ով (${fmt(prevStats.checks)} → ${fmt(nowStats.checks)})${traffic < 0 ? ". ավելի քիչ գնորդ է եկել, հարցը հոսքի և գովազդի մեջ է" : ""}։`);
        }
      }
      const discountNow = nowStats.sum > 0 ? (nowStats.discount / (nowStats.sum + nowStats.discount)) * 100 : 0;
      const discountPrev = prevStats.sum > 0 ? (prevStats.discount / (prevStats.sum + prevStats.discount)) * 100 : 0;
      if (discountNow >= 10 || discountNow - discountPrev >= 3) {
        add("warn", `Զեղչերը կազմել են վաճառքի ${discountNow.toFixed(1)}%-ը (${fmt(nowStats.discount)})${discountPrev ? `, նախորդ ամիս՝ ${discountPrev.toFixed(1)}%` : ""}։`);
      }
    }
    const returnsPct = nowStats.sum > 0 ? (nowStats.returnsSum / nowStats.sum) * 100 : 0;
    if (returnsPct >= 3) add("warn", `Վերադարձները՝ ${nowStats.returns} կտրոն, ${fmt(nowStats.returnsSum)} (վաճառքի ${returnsPct.toFixed(1)}%)։`);
  }

  let hours: Report["hours"] = null;
  if (input.hours?.length) {
    hours = input.hours
      .map((h) => ({ hour: toNumber(h.Час), checks: toNumber(h.Чеков), sum: toNumber(h.Сумма) }))
      .filter((h) => h.checks > 0)
      .sort((a, b) => a.hour - b.hour);
    const total = hours.reduce((s, h) => s + h.checks, 0);
    const peak = [...hours].sort((a, b) => b.checks - a.checks).slice(0, 2).sort((a, b) => a.hour - b.hour);
    if (total > 0 && peak.length === 2) {
      const share = ((peak[0].checks + peak[1].checks) / total) * 100;
      add("info", `Ամենածանրաբեռնված ժամերը ${pad(peak[0].hour)}:00 և ${pad(peak[1].hour)}:00 են (գնորդների ${share.toFixed(0)}%-ը). այդ ժամերին պետք է ամենաշատ վաճառողները։`);
    }
  }

  const order: Record<Level, number> = { bad: 0, warn: 1, good: 2, info: 3 };
  findings.sort((a, b) => order[a.level] - order[b.level]);

  return {
    month,
    revenue,
    revenuePrev,
    revenueLastYear,
    trend,
    margin,
    stores,
    managers,
    customers,
    lostCustomers: lostCustomers.slice(0, 8),
    newCustomers,
    risingItems,
    fallingItems,
    lossItems,
    receivables,
    overdue,
    frozen,
    weekdays,
    bestDay,
    plan,
    forecast,
    receipts,
    hours,
    findings,
  };
}
