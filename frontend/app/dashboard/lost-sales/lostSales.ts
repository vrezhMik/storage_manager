// Lost sales radar: from days without stock and the pace of sales while in stock,
// how much was not sold, what stands on the shelf without selling ("phantom"
// stock), what will run out soon, and from which warehouse to move goods.
import { toNumber } from "../../reports/sales/salesData";

export type LostSalesData = {
  Date?: string;
  Days?: number | string;
  Items?: {
    Код?: string;
    Номенклатура?: string;
    Склад?: string;
    Продано?: number | string;
    Выручка?: number | string;
    ДнейВНаличии?: number | string;
    ДнейБезОстатка?: number | string;
    ДнейБезПродаж?: number | string;
    Остаток?: number | string;
  }[];
  Stock?: { Код?: string; Склад?: string; Остаток?: number | string }[];
  Totals?: { Товаров?: number; Строк?: number };
  ErrorMessage?: string;
};

export type Status = "out" | "phantom" | "soon" | "ok";
export type Transfer = { from: string; qty: number; available: number };
export type Row = {
  code: string;
  name: string;
  store: string;
  sold: number;
  price: number;
  perDay: number;
  daysOut: number;
  daysIdle: number;
  stock: number;
  cover: number | null; // days the stock lasts at the usual pace
  lostQty: number;
  lostSum: number;
  phantomSum: number; // what should have sold during the idle days
  status: Status;
  transfer: Transfer | null;
};
export type Finding = { level: "bad" | "warn" | "good" | "info"; text: string };
export type Radar = {
  days: number;
  rows: Row[];
  totals: { lost: number; perMonth: number; outNow: number; phantom: number; phantomSum: number; soon: number; transfers: number; checked: number };
  stores: { name: string; lost: number; outNow: number; phantom: number }[];
  findings: Finding[];
};

const fmt = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/ /g, " ");
const text = (v: unknown, f = "—") => String(v ?? "").trim() || f;
// How many days of sales a store keeps after a transfer.
const TARGET_DAYS = 14;

export function buildRadar(data: LostSalesData | null): Radar {
  const days = toNumber(data?.Days) || 28;
  // Other warehouses' stock by item, for transfers.
  const stockByCode = new Map<string, { store: string; qty: number }[]>();
  (data?.Stock ?? []).forEach((s) => {
    const code = text(s.Код, "");
    const qty = toNumber(s.Остаток);
    if (!code || qty <= 0) return;
    stockByCode.set(code, [...(stockByCode.get(code) ?? []), { store: text(s.Склад), qty }]);
  });
  // Each source's spare stock is shared between the stores that need it.
  const used = new Map<string, number>();

  const rows: Row[] = (data?.Items ?? [])
    .map((i) => {
      const sold = toNumber(i.Продано);
      const daysIn = toNumber(i.ДнейВНаличии);
      const perDay = daysIn > 0 ? sold / daysIn : 0;
      const price = sold > 0 ? toNumber(i.Выручка) / sold : 0;
      const daysOut = toNumber(i.ДнейБезОстатка);
      const daysIdle = toNumber(i.ДнейБезПродаж);
      const stock = Math.max(0, toNumber(i.Остаток));
      const lostQty = perDay * daysOut;
      // Idle days only count when at the usual pace at least 3 should have sold.
      const phantom = stock > 0 && daysIdle >= 5 && perDay * daysIdle >= 3;
      const cover = perDay > 0 ? stock / perDay : null;
      const status: Status = stock <= 0 ? "out" : phantom ? "phantom" : cover !== null && cover < 7 ? "soon" : "ok";
      return {
        code: text(i.Код, ""),
        name: text(i.Номенклатура),
        store: text(i.Склад),
        sold,
        price,
        perDay,
        daysOut,
        daysIdle,
        stock,
        cover,
        lostQty,
        lostSum: Math.round(lostQty * price),
        phantomSum: phantom ? Math.round(perDay * daysIdle * price) : 0,
        status,
        transfer: null as Transfer | null,
      };
    })
    .sort((a, b) => b.lostSum + b.phantomSum - (a.lostSum + a.phantomSum));

  // Transfers for what is out or runs out: from the warehouse with the most stock,
  // leaving it at least half.
  rows.forEach((r) => {
    if (r.status !== "out" && r.status !== "soon") return;
    const need = Math.ceil(r.perDay * TARGET_DAYS - r.stock);
    if (need <= 0) return;
    const sources = (stockByCode.get(r.code) ?? [])
      .filter((s) => s.store !== r.store)
      .map((s) => ({ ...s, spare: Math.floor(s.qty / 2) - (used.get(`${r.code}|${s.store}`) ?? 0) }))
      .filter((s) => s.spare > 0)
      .sort((a, b) => b.spare - a.spare);
    const best = sources[0];
    if (!best) return;
    const qty = Math.min(need, best.spare);
    used.set(`${r.code}|${best.store}`, (used.get(`${r.code}|${best.store}`) ?? 0) + qty);
    r.transfer = { from: best.store, qty, available: best.qty };
  });

  const lost = rows.reduce((s, r) => s + r.lostSum, 0);
  const phantomRows = rows.filter((r) => r.status === "phantom");
  const outRows = rows.filter((r) => r.status === "out");
  const soonRows = rows.filter((r) => r.status === "soon");
  const transfers = rows.filter((r) => r.transfer).length;

  const storeMap = new Map<string, { lost: number; outNow: number; phantom: number }>();
  rows.forEach((r) => {
    const s = storeMap.get(r.store) ?? { lost: 0, outNow: 0, phantom: 0 };
    s.lost += r.lostSum;
    if (r.status === "out") s.outNow += 1;
    if (r.status === "phantom") s.phantom += 1;
    storeMap.set(r.store, s);
  });
  const stores = Array.from(storeMap).map(([name, s]) => ({ name, ...s })).sort((a, b) => b.lost - a.lost);

  const findings: Finding[] = [];
  if (lost > 0) {
    findings.push({ level: "bad", text: `Վերջին ${days} օրում ապրանքի բացակայության պատճառով չի վաճառվել մոտ ${fmt(lost)}, այսինքն ամսական մոտ ${fmt((lost / days) * 30)}։` });
  }
  const top = rows.filter((r) => r.lostSum > 0)[0];
  if (top) {
    findings.push({ level: "warn", text: `Ամենամեծ կորուստը՝ «${top.name}» (${top.store})․ ${top.daysOut} օր չի եղել, սովորաբար վաճառվում է ${top.perDay.toFixed(1)} օրական, կորուստը՝ ${fmt(top.lostSum)}։` });
  }
  if (outRows.length) findings.push({ level: "warn", text: `Հիմա ${outRows.length} ապրանք չկա այնտեղ, որտեղ վաճառվում է։` });
  if (transfers) findings.push({ level: "info", text: `Կա ${transfers} տեղափոխման առաջարկ. ապրանքը կա այլ պահեստում, կարելի է տեղափոխել առանց նոր պատվերի։` });
  if (phantomRows.length) {
    const p = phantomRows.sort((a, b) => b.phantomSum - a.phantomSum)[0];
    findings.push({ level: "warn", text: `${phantomRows.length} ապրանք ըստ ծրագրի կա, բայց չի վաճառվում («ֆանտոմ» մնացորդ). օրինակ «${p.name}» (${p.store})՝ ${p.daysIdle} օր առանց վաճառքի, մնացորդը՝ ${fmt(p.stock)}։ Ստուգեք դարակը։` });
  }
  if (soonRows.length) findings.push({ level: "info", text: `${soonRows.length} ապրանք կվերջանա մինչև 7 օրում. արժե պատվիրել հիմա («Պատվեր մատակարարին»)։` });
  if (stores.length > 1 && stores[0].lost > 0) {
    const share = lost > 0 ? (stores[0].lost / lost) * 100 : 0;
    if (share >= 40) findings.push({ level: "warn", text: `Կորուստի ${Math.round(share)}%-ը «${stores[0].name}»-ում է։` });
  }
  if (!lost && !phantomRows.length && !outRows.length) findings.push({ level: "good", text: "Ապրանքի պակասից կորուստներ չեն գտնվել 👍" });

  return {
    days,
    rows,
    totals: {
      lost,
      perMonth: Math.round((lost / days) * 30),
      outNow: outRows.length,
      phantom: phantomRows.length,
      phantomSum: phantomRows.reduce((s, r) => s + r.phantomSum, 0),
      soon: soonRows.length,
      transfers,
      checked: toNumber(data?.Totals?.Строк),
    },
    stores,
    findings,
  };
}
