// Invented data for /dashboard/monthly?demo=1: the real page with no customer's
// numbers or names, for presentations and videos. Same month = same numbers.
import type { ReceiptRow, ReportInputs } from "./monthlyReport";
import { lastDayOf, shiftMonth } from "./monthlyReport";

const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const STORES: { name: string; base: number; now: number }[] = [
  { name: "Կենտրոն", base: 18_500_000, now: 1.06 },
  { name: "Արաբկիր", base: 12_800_000, now: 1.09 },
  { name: "Կոմիտաս", base: 9_600_000, now: 1.02 },
  { name: "Մալաթիա", base: 7_400_000, now: 0.76 },
  { name: "Դավթաշեն", base: 5_200_000, now: 1.12 },
];
// Seasonality by calendar month (Jan..Dec).
const SEASON = [0.82, 0.86, 0.95, 0.97, 1.0, 0.98, 0.94, 0.93, 1.0, 1.03, 1.06, 1.32];

const CUSTOMERS = [
  "Արարատ Մարկետ ՍՊԸ", "Գրանդ Թրեյդ ՍՊԸ", "Սևան Ֆուդ ՍՊԸ", "Ալֆա Դիստրիբյուշն ՍՊԸ", "Վերնիսաժ ՍՊԸ",
  "Էկո Հոմ ՍՊԸ", "Մեգա Բիլդ ՍՊԸ", "Զովք ՍՊԸ", "Նոր Լույս ՍՊԸ", "Արևիկ Սուպերմարկետ",
];
const MANAGERS = ["Արամ Հ.", "Լիլիթ Ս.", "Դավիթ Մ.", "Անի Կ."];
const ITEMS = [
  "Սուրճ աղացած 250գ", "Կաթ 3.2% 1լ", "Պանիր Լոռի 1կգ", "Ձեթ արևածաղկի 1լ", "Շաքարավազ 1կգ",
  "Թեյ սև 100 տոպրակ", "Շոկոլադ կաթնային 100գ", "Հանքային ջուր 1.5լ", "Մակարոն 500գ", "Բրինձ 1կգ",
  "Լվացքի փոշի 3կգ", "Աման լվանալու հեղուկ 1լ", "Թղթե անձեռոցիկ", "Կարագ 82% 180գ", "Հյութ խնձորի 1լ",
  "Մածուն 500գ", "Հնդկաձավար 900գ", "Ձու 10 հատ", "Լավաշ", "Գաթա տնական",
];

export function demoInputs(month: string): ReportInputs {
  const r = rng(Number(month.replace("-", "")));
  const prevMonth = shiftMonth(month, -1);
  const monthsBack = (n: number) => Array.from({ length: n + 1 }, (_, i) => shiftMonth(month, i - n));
  const factor = (m: string) => {
    const season = SEASON[Number(m.slice(5, 7)) - 1];
    const ageMonths = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - (Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)));
    const growth = Math.pow(1.012, -ageMonths); // ~15% a year
    return season * growth * (0.97 + r() * 0.06);
  };

  // Stores x 13 months
  const totals = monthsBack(12).flatMap((m) =>
    STORES.map((s) => ({ Месяц: m, Склад: s.name, Сумма: Math.round(s.base * factor(m) * (m === month ? s.now : 1)) })),
  );
  const revenueOf = (m: string) => totals.filter((t) => t.Месяц === m).reduce((sum, t) => sum + t.Сумма, 0);

  // Customers: walk-in buyers carry most of the sales; one regular stops, two are new.
  const partners = monthsBack(6).flatMap((m) => {
    const rows = [{ Месяц: m, Партнер: "Розничный покупатель", Сумма: Math.round(revenueOf(m) * 0.62) }];
    CUSTOMERS.forEach((name, i) => {
      if (i === 2 && m === month) return; // a regular who did not buy this month
      if ((i === 8 || i === 9) && m !== month) return; // new this month
      rows.push({ Месяц: m, Партнер: name, Сумма: Math.round((2_600_000 - i * 210_000) * (0.85 + r() * 0.3)) });
    });
    return rows;
  });

  const managers = [prevMonth, month].flatMap((m) =>
    MANAGERS.map((name, i) => ({ Месяц: m, Менеджер: name, Сумма: Math.round((5_400_000 - i * 900_000) * (m === month && i === 3 ? 0.68 : 0.95 + r() * 0.12)) })),
  );

  const itemSales = (m: string) =>
    ITEMS.map((name, i) => {
      const base = 2_600_000 / (1 + i * 0.35);
      const move = m === month ? (i === 1 ? 1.45 : i === 6 ? 1.6 : i === 4 ? 0.62 : i === 11 ? 0.55 : 1) : 1;
      return { name, sum: Math.round(base * move * (0.92 + r() * 0.16)) };
    });
  const itemsNow = itemSales(month);
  const itemsPrev = itemSales(prevMonth);
  const items = [
    ...itemsPrev.map((i) => ({ Месяц: prevMonth, Номенклатура: i.name, Сумма: i.sum })),
    ...itemsNow.map((i) => ({ Месяц: month, Номенклатура: i.name, Сумма: i.sum })),
  ];
  const abcOf = (list: { name: string; sum: number }[], marginPct: number) =>
    list.map((i, idx) => ({
      Номенклатура: i.name,
      СуммаВыручки: i.sum,
      // Two items sold below cost in the month.
      Себестоимость: Math.round(i.sum * (idx === 13 || idx === 17 ? 1.08 : 1 - marginPct - (r() - 0.5) * 0.08)),
    }));

  const endDate = lastDayOf(month);
  const debtStart = Math.round(revenueOf(month) * 0.9);
  const debts = CUSTOMERS.slice(0, 8).map((name, i) => ({
    Партнер: name,
    НачальныйОстаток: Math.round((debtStart / 8) * (1.4 - i * 0.1)),
    КонечныйОстаток: Math.round((debtStart / 8) * (1.4 - i * 0.1) * (i < 3 ? 1.25 : 1.02)),
  }));
  const overdueRows = (date: string, extra: number) =>
    CUSTOMERS.slice(0, 5).map((name, i) => {
      const d = new Date(`${date}T12:00:00`);
      d.setDate(d.getDate() - (15 + i * 12));
      return { Партнер: name, Долг: Math.round((1_900_000 - i * 280_000) * extra), ДатаПогашения: d.toISOString().slice(0, 10) };
    });

  const frozen = {
    Stock: Array.from({ length: 36 }, (_, i) => ({
      Номенклатура: `Ապրանք ${i + 1}`,
      Склад: STORES[i % STORES.length].name,
      Остаток: 5 + Math.round(r() * 40),
      Себестоимость: Math.round(80_000 + r() * 260_000) * (i % STORES.length === 3 ? 2 : 1),
      ДатаПоследнейПродажи: "",
    })),
  };

  // Daily sales with a clear weekday pattern (strong Friday/Saturday, weak Monday).
  const WEEK = [0.7, 0.85, 0.9, 0.95, 1.2, 1.35, 1.05];
  const [y, mo] = month.split("-").map(Number);
  const dayCount = new Date(y, mo, 0).getDate();
  const weights = Array.from({ length: dayCount }, (_, i) => WEEK[(new Date(y, mo - 1, i + 1).getDay() + 6) % 7] * (0.9 + r() * 0.2));
  const weightSum = weights.reduce((s, w) => s + w, 0);
  const days = weights.map((w, i) => ({ date: `${month}-${String(i + 1).padStart(2, "0")}`, amount: Math.round((revenueOf(month) * w) / weightSum) }));

  const plan = {
    Stores: STORES.map((s, i) => {
      const sales = totals.find((t) => t.Месяц === month && t.Склад === s.name)!.Сумма;
      return { Магазин: s.name, Продажи: sales, План: Math.round(sales / [1.04, 1.08, 0.97, 0.78, 1.12][i]) };
    }),
  };

  // Receipts: about the same number of buyers, a smaller average receipt, more discounts.
  const receipts: ReceiptRow[] = [prevMonth, month].flatMap((m) =>
    STORES.map((s) => {
      const sum = totals.find((t) => t.Месяц === m && t.Склад === s.name)!.Сумма;
      const checks = Math.round((s.base / 6_200) * (m === month ? (s.name === "Մալաթիա" ? 0.84 : 1.01) : 1));
      return {
        Месяц: m,
        Склад: s.name,
        Чеков: checks,
        Сумма: sum,
        Позиций: Math.round(checks * (m === month ? 3.6 : 3.9)),
        Скидка: Math.round(sum * (m === month ? 0.118 : 0.082)),
        Возвратов: Math.round(checks * 0.006),
        СуммаВозвратов: Math.round(sum * (m === month ? 0.034 : 0.018)),
      };
    }),
  );
  const HOURS = [0.3, 0.6, 0.8, 1.0, 1.15, 0.9, 0.75, 0.8, 1.1, 1.4, 1.5, 1.1, 0.5];
  const totalChecks = receipts.filter((x) => x.Месяц === month).reduce((s, x) => s + Number(x.Чеков), 0);
  const hourSum = HOURS.reduce((s, h) => s + h, 0);
  const hours = HOURS.map((h, i) => ({ Час: 9 + i, Чеков: Math.round((totalChecks * h) / hourSum), Сумма: Math.round((revenueOf(month) * h) / hourSum) }));

  return {
    month,
    totals,
    partners,
    managers,
    items,
    abc: abcOf(itemsNow, 0.27),
    abcPrev: abcOf(itemsPrev, 0.29),
    debts,
    overdue: { Debts: overdueRows(endDate, 1.15) },
    overduePrev: { Debts: overdueRows(lastDayOf(prevMonth), 1) },
    frozen,
    days,
    plan,
    receipts,
    hours,
  };
}
