// 13-week cash forecast: today's cash, then week by week what is expected in
// (customers by due date, retail takings) and out (suppliers by due date,
// approved payment requests, recurring expenses found in the last 3 months).
// Scenarios move customers' payments later and cut what is collected.
import { toNumber } from "../../reports/sales/salesData";

export type CashFlowData = {
  Date?: string;
  Balances?: { Тип?: string; Название?: string; Валюта?: string; Сумма?: number | string }[];
  Payables?: { Партнер?: string; Сумма?: number | string; ДатаПлатежа?: string }[];
  PlannedPayments?: { Получатель?: string; Статья?: string; Сумма?: number | string; Дата?: string }[];
  Expenses?: { Статья?: string; Месяц?: string; Сумма?: number | string; ПоследняяДата?: string }[];
  RetailWeeks?: { Неделя?: string; Сумма?: number | string }[];
  Warnings?: string[];
  ErrorMessage?: string;
};

export type Receivable = { Партнер?: string; Долг?: number | string; ДатаПогашения?: string };

export type Scenario = {
  delayDays: number; // customers pay this many days after the due date
  collectPct: number; // % of what customers owe that actually comes in (100 = all)
  retailPct: number; // retail takings vs. the last 8 weeks' average
};

export const SCENARIOS: Record<"good" | "base" | "bad", { label: string; value: Scenario }> = {
  good: { label: "Լավատեսական", value: { delayDays: 0, collectPct: 100, retailPct: 105 } },
  base: { label: "Հիմնական", value: { delayDays: 7, collectPct: 90, retailPct: 100 } },
  bad: { label: "Վատատեսական", value: { delayDays: 21, collectPct: 70, retailPct: 85 } },
};

export type FlowItem = { label: string; amount: number; kind: "customer" | "overdue" | "retail" | "supplier" | "planned" | "expense" };
export type Week = {
  index: number;
  start: string; // Monday, yyyy-MM-dd
  opening: number;
  inflow: number;
  outflow: number;
  closing: number;
  items: FlowItem[];
};
export type Finding = { level: "bad" | "warn" | "good" | "info"; text: string };
export type Forecast = {
  today: string;
  cash: number;
  otherCurrencies: { name: string; currency: string; amount: number }[];
  weeks: Week[];
  lowest: { week: Week; balance: number };
  firstGap: Week | null;
  totals: { inflow: number; outflow: number; receivables: number; overdue: number; payables: number; monthlyExpenses: number; weeklyRetail: number };
  expenses: { name: string; monthly: number; day: number }[];
  // All spending by expense item and month (the last 3 full months and this month so far).
  expenseByItem: { months: string[]; rows: { name: string; byMonth: number[]; avg: number; total: number }[] };
  findings: Finding[];
  warnings: string[];
};

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
const monday = (d: Date) => {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7));
  return r;
};
const fmt = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/ /g, " ");
const text = (v: unknown, f = "—") => String(v ?? "").trim() || f;
const isDram = (c: string) => c === "" || /amd|դրամ|драм|֏/i.test(c);
export const WEEKS = 13;

export function buildForecast(data: CashFlowData | null, receivables: Receivable[] | null, scenario: Scenario, now = new Date()): Forecast {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const firstMonday = monday(today);
  const weekOf = (d: Date) => Math.max(0, Math.floor((monday(d).getTime() - firstMonday.getTime()) / (7 * DAY)));
  const weeks: Week[] = Array.from({ length: WEEKS }, (_, i) => ({
    index: i,
    start: iso(new Date(firstMonday.getTime() + i * 7 * DAY)),
    opening: 0,
    inflow: 0,
    outflow: 0,
    closing: 0,
    items: [],
  }));
  const put = (w: number, item: FlowItem) => {
    if (w < 0 || w >= WEEKS || !item.amount) return;
    weeks[w].items.push(item);
    if (item.amount > 0) weeks[w].inflow += item.amount;
    else weeks[w].outflow -= item.amount;
  };

  // Cash now
  let cash = 0;
  const otherCurrencies: Forecast["otherCurrencies"] = [];
  (data?.Balances ?? []).forEach((b) => {
    const amount = toNumber(b.Сумма);
    if (isDram(text(b.Валюта, ""))) cash += amount;
    else otherCurrencies.push({ name: text(b.Название), currency: text(b.Валюта), amount });
  });

  // Customers: not yet due -> due date + delay; overdue -> by age, part of it.
  const collect = Math.max(0, Math.min(100, scenario.collectPct)) / 100;
  let receivableTotal = 0;
  let overdueTotal = 0;
  const byCustomer = new Map<string, { total: number; overdue: number; overdueExpected: number; firstWeek: number }>();
  (receivables ?? []).forEach((r) => {
    const amount = toNumber(r.Долг);
    if (amount <= 0) return;
    const name = text(r.Партнер);
    const due = parse(r.ДатаПогашения) ?? today;
    receivableTotal += amount;
    const ageDays = Math.round((today.getTime() - due.getTime()) / DAY);
    let week: number;
    let share: number;
    let kind: FlowItem["kind"] = "customer";
    if (ageDays > 0) {
      overdueTotal += amount;
      kind = "overdue";
      // The older the debt, the later and the less of it comes in.
      if (ageDays <= 30) { week = 1; share = 0.85; } else if (ageDays <= 90) { week = 2; share = 0.6; } else { week = 4; share = 0.25; }
      week += Math.round(scenario.delayDays / 7);
    } else {
      week = weekOf(new Date(due.getTime() + scenario.delayDays * DAY));
      share = 1;
    }
    const expected = amount * share * collect;
    put(week, { label: name, amount: expected, kind });
    const c = byCustomer.get(name) ?? { total: 0, overdue: 0, overdueExpected: 0, firstWeek: week };
    c.total += expected;
    if (ageDays > 0) {
      c.overdue += amount;
      c.overdueExpected += expected;
    }
    c.firstWeek = Math.min(c.firstWeek, week);
    byCustomer.set(name, c);
  });

  // Retail takings: the last 8 full weeks' average; the current week only for the days left.
  const retailWeeks = (data?.RetailWeeks ?? []).map((w) => toNumber(w.Сумма)).filter((v) => v > 0);
  const weeklyRetail = retailWeeks.length ? (retailWeeks.reduce((s, v) => s + v, 0) / retailWeeks.length) * (scenario.retailPct / 100) : 0;
  if (weeklyRetail > 0) {
    const daysLeft = 7 - ((today.getDay() + 6) % 7);
    weeks.forEach((w) => put(w.index, { label: "Մանրածախ հասույթ", amount: w.index === 0 ? (weeklyRetail * daysLeft) / 7 : weeklyRetail, kind: "retail" }));
  }

  // Suppliers by due date; already due -> this week.
  let payablesTotal = 0;
  (data?.Payables ?? []).forEach((p) => {
    const amount = toNumber(p.Сумма);
    if (amount <= 0) return;
    payablesTotal += amount;
    const due = parse(p.ДатаПлатежа) ?? today;
    put(weekOf(due < today ? today : due), { label: text(p.Партнер), amount: -amount, kind: "supplier" });
  });

  // Approved payment requests
  (data?.PlannedPayments ?? []).forEach((p) => {
    const amount = toNumber(p.Сумма);
    if (amount <= 0) return;
    const date = parse(p.Дата) ?? today;
    put(weekOf(date < today ? today : date), { label: `${text(p.Получатель)} · ${text(p.Статья, "")}`.replace(/ · $/, ""), amount: -amount, kind: "planned" });
  });

  // Recurring expenses: each item's monthly average over the 3 months, paid on the
  // day of the month it was last paid.
  const expenseMap = new Map<string, { sum: number; months: Set<string>; lastDay: number }>();
  (data?.Expenses ?? []).forEach((e) => {
    const name = text(e.Статья, "Այլ ծախսեր");
    const amount = toNumber(e.Сумма);
    if (amount <= 0) return;
    const entry = expenseMap.get(name) ?? { sum: 0, months: new Set<string>(), lastDay: 25 };
    entry.sum += amount;
    entry.months.add(text(e.Месяц, ""));
    const last = parse(e.ПоследняяДата);
    if (last) entry.lastDay = last.getDate();
    expenseMap.set(name, entry);
  });
  // Items paid in at least 2 of the 3 months are recurring; one-off spending is left out.
  const expenses = Array.from(expenseMap)
    .filter(([, e]) => e.months.size >= 2)
    .map(([name, e]) => ({ name, monthly: e.sum / 3, day: e.lastDay }))
    .sort((a, b) => b.monthly - a.monthly);
  expenses.forEach((e) => {
    for (let m = 0; m <= 3; m++) {
      const d = new Date(today.getFullYear(), today.getMonth() + m, 1);
      const day = Math.min(e.day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
      const date = new Date(d.getFullYear(), d.getMonth(), day);
      if (date < today) continue;
      put(weekOf(date), { label: e.name, amount: -e.monthly, kind: "expense" });
    }
  });

  // Spending table: every item, also one-off ones; the average is over the full months.
  const thisMonth = iso(today).slice(0, 7);
  const monthSet = new Set<string>();
  const byItem = new Map<string, Map<string, number>>();
  (data?.Expenses ?? []).forEach((e) => {
    const month = text(e.Месяц, "");
    const amount = toNumber(e.Сумма);
    if (!month || amount === 0) return;
    monthSet.add(month);
    const name = text(e.Статья, "Առանց հոդվածի");
    const row = byItem.get(name) ?? new Map<string, number>();
    row.set(month, (row.get(month) ?? 0) + amount);
    byItem.set(name, row);
  });
  const months = Array.from(monthSet).sort();
  const fullMonths = months.filter((m) => m !== thisMonth);
  const expenseByItem = {
    months,
    rows: Array.from(byItem)
      .map(([name, row]) => ({
        name,
        byMonth: months.map((m) => row.get(m) ?? 0),
        avg: fullMonths.length ? fullMonths.reduce((s, m) => s + (row.get(m) ?? 0), 0) / fullMonths.length : 0,
        total: months.reduce((s, m) => s + (row.get(m) ?? 0), 0),
      }))
      .sort((a, b) => b.total - a.total),
  };

  // Running balance
  let balance = cash;
  weeks.forEach((w) => {
    w.opening = balance;
    balance = balance + w.inflow - w.outflow;
    w.closing = balance;
    w.items.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  });
  const lowestWeek = weeks.reduce((min, w) => (w.closing < min.closing ? w : min), weeks[0]);
  const firstGap = weeks.find((w) => w.closing < 0) ?? null;
  const monthlyExpenses = expenses.reduce((s, e) => s + e.monthly, 0);
  const inflow = weeks.reduce((s, w) => s + w.inflow, 0);
  const outflow = weeks.reduce((s, w) => s + w.outflow, 0);

  // Findings
  const findings: Finding[] = [];
  const weekName = (w: Week) => `${w.start.slice(8, 10)}.${w.start.slice(5, 7)}-ի շաբաթում`;
  if (firstGap) {
    findings.push({ level: "bad", text: `⚠️ ${weekName(firstGap)} հնարավոր է գումարի պակաս՝ ${fmt(-firstGap.closing)}։ Ամենացածր կետը՝ ${fmt(lowestWeek.closing)} (${weekName(lowestWeek)})։` });

    // Which single customer paying on time would close the gap?
    const deficit = -firstGap.closing;
    const rescuer = Array.from(byCustomer)
      .filter(([, c]) => c.overdue > 0 && c.overdue - c.overdueExpected >= deficit)
      .sort((a, b) => a[1].overdue - b[1].overdue)[0];
    if (rescuer) findings.push({ level: "warn", text: `Եթե «${rescuer[0]}»-ը մինչև այդ վճարի իր ժամկետանց ${fmt(rescuer[1].overdue)} պարտքը, պակասը կվերանա։` });

    // Which supplier payment in the gap week could move one or two weeks later?
    const supplierPays = firstGap.items.filter((i) => i.kind === "supplier" || i.kind === "planned").sort((a, b) => a.amount - b.amount);
    const movable = supplierPays.find((p) => -p.amount >= deficit);
    if (movable) {
      const later = weeks.slice(firstGap.index + 1, firstGap.index + 3).find((w) => w.closing + movable.amount >= 0);
      if (later) findings.push({ level: "warn", text: `Կարելի է «${movable.label}»-ին ${fmt(-movable.amount)} վճարումը տեղափոխել ${weekName(later)}. այդպես պակաս չի լինի։` });
    }
  } else {
    findings.push({ level: "good", text: `Հաջորդ 13 շաբաթում գումարի պակաս չի սպասվում։ Ամենացածր մնացորդը՝ ${fmt(lowestWeek.closing)} (${weekName(lowestWeek)})։` });
  }

  if (receivableTotal > 0 && overdueTotal / receivableTotal >= 0.25) {
    findings.push({ level: "warn", text: `Հաճախորդների պարտքի ${Math.round((overdueTotal / receivableTotal) * 100)}%-ը ժամկետանց է (${fmt(overdueTotal)})։ Կանխատեսումը դրա միայն մի մասն է հաշվում։` });
  }
  const topCustomer = Array.from(byCustomer).sort((a, b) => b[1].total - a[1].total)[0];
  if (topCustomer && inflow > 0 && topCustomer[1].total / inflow >= 0.25) {
    findings.push({ level: "warn", text: `Սպասվող մուտքերի ${Math.round((topCustomer[1].total / inflow) * 100)}%-ը մեկ հաճախորդից է («${topCustomer[0]}»). եթե նա ուշացնի, կանխատեսումը կփոխվի։` });
  }
  const overdueToSuppliers = (data?.Payables ?? []).filter((p) => (parse(p.ДатаПлатежа) ?? today) < today).reduce((s, p) => s + toNumber(p.Сумма), 0);
  if (overdueToSuppliers > 0) findings.push({ level: "warn", text: `Մատակարարներին ժամկետանց պարտք՝ ${fmt(overdueToSuppliers)}. այն հաշվված է այս շաբաթում։` });
  if (monthlyExpenses > 0) {
    findings.push({ level: "info", text: `Կանոնավոր ծախսերը՝ մոտ ${fmt(monthlyExpenses)} ամսական (${expenses.slice(0, 3).map((e) => e.name).join(", ")}${expenses.length > 3 ? "…" : ""})։` });
    if (cash > 0) {
      const months = cash / monthlyExpenses;
      findings.push({ level: months < 1 ? "warn" : "info", text: `Ներկա գումարը կբավականացնի մշտական ծախսերին մոտ ${months.toFixed(1)} ամիս, առանց նոր մուտքերի։` });
    }
  }
  if (weeklyRetail > 0) findings.push({ level: "info", text: `Մանրածախ հասույթը հաշվված է շաբաթական մոտ ${fmt(weeklyRetail)} (վերջին 8 շաբաթի միջին${scenario.retailPct !== 100 ? `, ${scenario.retailPct}%` : ""})։` });
  const order = { bad: 0, warn: 1, good: 2, info: 3 } as const;
  findings.sort((a, b) => order[a.level] - order[b.level]);

  return {
    today: iso(today),
    cash,
    otherCurrencies,
    weeks,
    lowest: { week: lowestWeek, balance: lowestWeek.closing },
    firstGap,
    totals: { inflow, outflow, receivables: receivableTotal, overdue: overdueTotal, payables: payablesTotal, monthlyExpenses, weeklyRetail },
    expenses,
    expenseByItem,
    findings,
    warnings: data?.Warnings ?? [],
  };
}
