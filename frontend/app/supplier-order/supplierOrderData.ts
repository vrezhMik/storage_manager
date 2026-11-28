import { toNumber } from "../reports/sales/salesData";

// 1C /SupplierList: { Suppliers: [{ Code, Name }], ErrorMessage }.
export type SupplierListData = {
  Suppliers?: { Code?: string; Name?: string }[];
  ErrorMessage?: string;
};

// 1C /SupplierOrder: the supplier's goods (last received from this supplier),
// Sold = quantity sold over Days days; Pack 0/1 = no rounding.
export type SupplierOrderData = {
  Supplier?: string;
  Days?: number | string;
  Items?: {
    Code?: string;
    Article?: string;
    Name?: string;
    Unit?: string;
    Stock?: number | string;
    Sold?: number | string;
    MinQty?: number | string;
    Pack?: number | string;
    Ordered?: number | string;
    Price?: number | string;
    LastDate?: string;
  }[];
  ErrorMessage?: string;
};

export type Supplier = { code: string; name: string };

// urgent: runs out before the goods arrive, or already below the minimum.
export type LineStatus = "urgent" | "order" | "ok";

export type OrderLine = {
  code: string;
  article: string;
  name: string;
  unit: string;
  stock: number;
  daily: number;
  minQty: number;
  pack: number;
  ordered: number;
  price: number;
  lastDate: string;
  // Days the stock lasts at the current pace; null = not selling.
  lastsDays: number | null;
  suggested: number;
  status: LineStatus;
};

export type OrderParams = {
  // Sales period the daily average is taken from.
  days: number;
  // In how many days the goods arrive.
  arrivalDays: number;
  // How many days the order should last after it arrives.
  coverDays: number;
};

export const DAY_OPTIONS = [30, 60, 90];

export const errorOf = (data: { ErrorMessage?: string } | null | undefined) => {
  const message = String(data?.ErrorMessage ?? "200").trim();
  return message === "" || message === "200" ? null : message;
};

export const buildSuppliers = (data: SupplierListData | null): Supplier[] =>
  (data?.Suppliers ?? [])
    .map((s) => ({ code: String(s.Code ?? "").trim(), name: String(s.Name ?? "").trim() }))
    .filter((s) => s.code !== "")
    .sort((a, b) => a.name.localeCompare(b.name, "hy"));

// Rounds up to whole units, or to whole packs when the pack is bigger than 1.
export const roundToPack = (qty: number, pack: number) => {
  if (qty <= 0) return 0;
  const step = pack > 1 ? pack : 1;
  // Guards against 2.0000001 becoming 3 after the division.
  return Math.ceil(qty / step - 1e-9) * step;
};

/**
 * Needed = sales/day × (days until arrival + days it should last) + minimum
 *          − stock − already ordered, rounded up to the pack.
 */
export const buildLines = (data: SupplierOrderData | null, params: OrderParams): OrderLine[] => {
  const salesDays = Math.max(1, params.days);
  const rank: Record<LineStatus, number> = { urgent: 0, order: 1, ok: 2 };

  return (data?.Items ?? [])
    .map((row): OrderLine => {
      const stock = Math.max(0, toNumber(row.Stock));
      const daily = Math.max(0, toNumber(row.Sold)) / salesDays;
      const minQty = Math.max(0, toNumber(row.MinQty));
      const pack = Math.max(0, toNumber(row.Pack));
      const ordered = Math.max(0, toNumber(row.Ordered));
      const lastsDays = daily > 0 ? stock / daily : null;
      const need = daily * (params.arrivalDays + params.coverDays) + minQty - stock - ordered;
      const suggested = roundToPack(need, pack);
      // Stock and goods already on the way do not last until the new delivery.
      const runsOut = daily > 0 && stock + ordered < daily * params.arrivalDays;
      const status: LineStatus = (runsOut || stock < minQty) && suggested > 0 ? "urgent" : suggested > 0 ? "order" : "ok";

      return {
        code: String(row.Code ?? "").trim(),
        article: String(row.Article ?? "").trim(),
        name: String(row.Name ?? "").trim() || "—",
        unit: String(row.Unit ?? "").trim(),
        stock,
        daily,
        minQty,
        pack,
        ordered,
        price: toNumber(row.Price),
        lastDate: String(row.LastDate ?? "").slice(0, 10),
        lastsDays,
        suggested,
        status,
      };
    })
    .sort(
      (a, b) =>
        rank[a.status] - rank[b.status] ||
        (a.lastsDays ?? Infinity) - (b.lastsDays ?? Infinity) ||
        a.name.localeCompare(b.name, "hy"),
    );
};

export const formatQty = (value: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value).replace(/,/g, " ");

export const formatDaily = (value: number) =>
  value === 0 ? "0" : value < 0.1 ? "<0.1" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);

export const formatLasts = (days: number | null) => (days === null ? "—" : days >= 999 ? "999+" : String(Math.floor(days)));
