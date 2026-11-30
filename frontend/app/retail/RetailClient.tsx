"use client";

import { useEffect, useMemo, useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import AuthGuard from "../components/AuthGuard";
import { Bar, DatePicker, ErrorCard, Hero, HeroStat, Loading, PageHeader, Section, card } from "../components/PageKit";
import { loadErrorText } from "../lib/auth";
import { fetchDeviceReport } from "../lib/device";
import { formatAmount, toNumber } from "../reports/sales/salesData";

// 1C returns { Date, Stores: [{ Магазин, Продажи, План }] }: per store, sales
// from the 1st of the month up to Date and the plan for the whole month.
// A single total without stores ({ Продажи, План }) works too.
type StoreRow = {
  Магазин?: string;
  Склад?: string;
  Продажи?: number | string;
  План?: number | string;
};
// Plans per brand group (one or several brands share one plan).
type BrandRow = {
  Магазин?: string;
  Группа?: string;
  // Each brand with its own sales; older 1C code sends just the names.
  Бренды?: ({ Бренд?: string; Продажи?: number | string } | string)[];
  Продажи?: number | string;
  План?: number | string;
};
export type RetailPlanData = {
  Date?: string;
  Stores?: StoreRow[];
  Brands?: BrandRow[];
  // Brands put in more than one group: their sales are counted twice.
  BrandWarning?: string[];
  Продажи?: number | string;
  План?: number | string;
  // "200" when fine; "Store not found" when the user's store is not in 1C.
  ErrorMessage?: string;
};

type Store = { name: string; sales: number; plan: number };

const MONTHS = ["Հունվար", "Փետրվար", "Մարտ", "Ապրիլ", "Մայիս", "Հունիս", "Հուլիս", "Օգոստոս", "Սեպտեմբեր", "Հոկտեմբեր", "Նոյեմբեր", "Դեկտեմբեր"];
const pad = (n: number) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const percent = (value: number) => `${value.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`;

// How far through the month the date is: day 5 of 30 -> 16.7 %.
export const monthProgress = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  return { day: d, days, share: d / days, label: `${MONTHS[m - 1]} ${y}` };
};

export const readStores = (data: RetailPlanData | null): Store[] => {
  if (!data) return [];
  if (Array.isArray(data.Stores) && data.Stores.length > 0) {
    return data.Stores.map((row) => ({
      name: String(row.Магазин ?? row.Склад ?? "").trim() || "—",
      sales: toNumber(row.Продажи),
      plan: toNumber(row.План),
    }));
  }
  if (data.Продажи !== undefined || data.План !== undefined) {
    return [{ name: "Ընդամենը", sales: toNumber(data.Продажи), plan: toNumber(data.План) }];
  }
  return [];
};

type Brand = { name: string; sales: number | null };
type BrandGroup = { store: string; name: string; brands: Brand[]; sales: number; plan: number };

export const readBrands = (data: RetailPlanData | null): BrandGroup[] =>
  (data?.Brands ?? []).map((row) => ({
    store: String(row.Магазин ?? "").trim() || "—",
    name: String(row.Группа ?? "").trim() || "—",
    brands: Array.isArray(row.Бренды)
      ? row.Бренды.map((b) =>
          typeof b === "string"
            ? { name: b, sales: null }
            : { name: String(b?.Бренд ?? "").trim() || "—", sales: b?.Продажи === undefined ? null : toNumber(b.Продажи) },
        )
      : [],
    sales: toNumber(row.Продажи),
    plan: toNumber(row.План),
  }));

/// Green: on pace or better; amber: a little behind; red: clearly behind.
const paceColor = (done: number, expected: number) => {
  if (done >= 1 || done >= expected) return { bar: "bg-gradient-to-r from-[#00613C] to-[#0b8a57]", text: "text-emerald-700", light: "text-[#a7f3c9]" };
  if (done >= expected * 0.9) return { bar: "bg-amber-500", text: "text-amber-700", light: "text-[#f3df6a]" };
  return { bar: "bg-red-600", text: "text-red-700", light: "text-red-200" };
};

type ViewProps = {
  date: string;
  onDateChange: (date: string) => void;
  data: RetailPlanData | null;
  loading: boolean;
  error: string | null;
};

// Presentation only, so it can be rendered without the API.
export function RetailView({ date, onDateChange, data, loading, error }: ViewProps) {
  const stores = useMemo(() => readStores(data).sort((a, b) => b.sales - a.sales), [data]);
  const month = monthProgress(date);
  const sales = stores.reduce((s, x) => s + x.sales, 0);
  const plan = stores.reduce((s, x) => s + x.plan, 0);
  const done = plan > 0 ? sales / plan : 0;
  const color = paceColor(done, month.share);
  const forecast = month.day > 0 ? (sales / month.day) * month.days : 0;
  const daysLeft = month.days - month.day;
  const perDayNeeded = daysLeft > 0 && plan > sales ? (plan - sales) / daysLeft : 0;
  // A store user sees one store: show its name.
  const storeName = stores.length === 1 && data?.Stores?.length ? stores[0].name : null;
  const status =
    done >= 1
      ? "Պլանը կատարված է 🎉"
      : done >= month.share
        ? "Առաջ է գրաֆիկից"
        : `Հետ է մնում գրաֆիկից ${formatAmount(Math.round(plan * month.share - sales))}-ով`;
  const fill = done >= 1 || done >= month.share ? "bg-gradient-to-r from-[#CFB40B] to-[#f3df6a]" : done >= month.share * 0.9 ? "bg-amber-400" : "bg-red-400";

  return (
    <div className="App">
      <main className="container mx-auto max-w-5xl space-y-3.5 px-4 py-5 pb-20">
        <PageHeader
          title={
            <>
              Մանրածախ{storeName && <span className="text-[#CFB40B]"> · {storeName}</span>}
            </>
          }
          subtitle={`Պլանի կատարում · ${month.label}`}
          right={
            <>
              <Link
                href={`/retail/suppliers/?date=${date}` as Route}
                className="inline-flex h-10 items-center gap-1.5 rounded-2xl bg-[#00613C] px-3.5 text-sm font-semibold text-white shadow-sm hover:bg-[#03643c]/90"
              >
                🚚 Մատակարարներ
              </Link>
              <DatePicker date={date} onChange={onDateChange} />
            </>
          }
        />

        {error ? (
          <ErrorCard text={error} />
        ) : loading && !data ? (
          <Loading />
        ) : data?.ErrorMessage === "Store not found" ? (
          <ErrorCard text="Ձեր խանութը 1C-ում չգտնվեց։ Ադմինկայում ստուգեք խանութի անունը. այն պետք է լինի ճիշտ այնպես, ինչպես 1C-ում է։" />
        ) : stores.length === 0 ? (
          <div className={`${card} p-5 text-sm text-muted-foreground`}>Այս ամսվա համար տվյալներ չկան</div>
        ) : (
          <div className={`space-y-3.5 transition-opacity ${loading ? "opacity-60" : ""}`}>
            <Hero>
              <div className="grid gap-4 md:grid-cols-[1.3fr,1fr]">
                <div>
                  <div className="text-sm opacity-80">Վաճառք ամսվա սկզբից</div>
                  <div className="mt-1 text-[38px] font-extrabold leading-tight tracking-tight tabular-nums md:text-5xl">{formatAmount(sales)}</div>
                  {plan > 0 ? (
                    <>
                      <div className="mt-3 flex items-baseline justify-between gap-2 text-sm">
                        <span>
                          <b className={`text-xl ${color.light}`}>{percent(done * 100)}</b>
                          <span className="opacity-80"> · պլան {formatAmount(plan)}</span>
                        </span>
                        <span className="text-xs opacity-75">
                          {month.day} օր {month.days}-ից
                        </span>
                      </div>
                      <div className="relative mt-2 h-3.5 rounded-full bg-white/15">
                        <div className={`h-full rounded-full ${fill}`} style={{ width: `${Math.min(done, 1) * 100}%` }} />
                        {/* Where the sales should be today if they were spread evenly over the month. */}
                        <div
                          className="absolute -bottom-1 -top-1 w-0.5 rounded bg-white"
                          style={{ left: `${Math.min(month.share, 1) * 100}%` }}
                          title={`Այսօրվա նախատեսված՝ ${percent(month.share * 100)}`}
                        />
                      </div>
                      <div className={`mt-2 text-sm font-semibold ${color.light}`}>{status}</div>
                    </>
                  ) : (
                    <div className="mt-2 text-sm opacity-80">
                      Պլանը նշված չէ · {month.day} օր {month.days}-ից
                    </div>
                  )}
                </div>
                {plan > 0 && (
                  <div className="grid grid-cols-2 gap-2.5 md:grid-cols-1">
                    <HeroStat label="Կանխատեսում" value={formatAmount(Math.round(forecast))} note={`${percent((forecast / plan) * 100)} պլանից`} />
                    <HeroStat
                      label="Պետք է օրական"
                      value={done >= 1 || daysLeft <= 0 ? "—" : formatAmount(Math.round(perDayNeeded))}
                      note={done >= 1 ? "պլանը կատարված է" : daysLeft > 0 ? `${daysLeft} օր մնաց` : "ամիսն ավարտվել է"}
                    />
                  </div>
                )}
              </div>
            </Hero>
            {plan > 0 && (
              <p className="px-1 text-xs text-muted-foreground">
                Սպիտակ գիծը ցույց է տալիս, թե որքան պետք է լիներ կատարումը այսօր, եթե պլանը բաշխվեր ամսվա օրերի վրա հավասարաչափ։
              </p>
            )}

            {stores.length > 1 && (
              <Section title="🏪 Ըստ խանութների">
                <ul>
                  {stores.map((store, idx) => {
                    const storeDone = store.plan > 0 ? store.sales / store.plan : 0;
                    const storeColor = paceColor(storeDone, month.share);
                    return (
                      <li key={store.name} className="flex items-center gap-3 border-t border-border py-2.5 first:border-0">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                            idx === 0 ? "bg-[#CFB40B] text-white" : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                            <span className="break-words font-semibold text-foreground">{store.name}</span>
                            <span className="tabular-nums">
                              <b>{formatAmount(store.sales)}</b>
                              <span className="text-muted-foreground"> / {store.plan > 0 ? formatAmount(store.plan) : "պլան չկա"}</span>
                              {store.plan > 0 && <b className={`ml-2 ${storeColor.text}`}>{percent(storeDone * 100)}</b>}
                            </span>
                          </div>
                          {store.plan > 0 && <Bar share={storeDone} tone={storeColor.bar} marker={month.share} />}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            )}

            <BrandPlans groups={readBrands(data)} expected={month.share} showStore={stores.length > 1} warning={data?.BrandWarning} />
          </div>
        )}
      </main>
    </div>
  );
}

// Brand group plans; the groups furthest behind pace come first, so the
// store sees right away which brands need work.
function BrandPlans({
  groups,
  expected,
  showStore,
  warning,
}: {
  groups: BrandGroup[];
  expected: number;
  showStore: boolean;
  warning?: string[];
}) {
  if (groups.length === 0) return null;
  const done = (g: BrandGroup) => (g.plan > 0 ? g.sales / g.plan : 0);
  const sorted = [...groups].sort((a, b) => done(a) - done(b));

  return (
    <Section title="🏷️ Պլան ըստ բրենդների" hint="Ամենաշատը հետ մնացողները՝ առաջինը">
      {warning && warning.length > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
          ⚠ Այս բրենդները մեկից ավելի խմբում են, նրանց վաճառքը հաշվվում է կրկնակի՝ {warning.join(", ")}։
        </p>
      )}
      <ul>
        {sorted.map((g) => (
          <BrandGroupRow key={`${g.store}::${g.name}`} group={g} expected={expected} showStore={showStore} />
        ))}
      </ul>
    </Section>
  );
}

// One brand group; tapping a brand shows that brand's own sales.
function BrandGroupRow({ group: g, expected, showStore }: { group: BrandGroup; expected: number; showStore: boolean }) {
  const [selected, setSelected] = useState<string | null>(null);
  const gDone = g.plan > 0 ? g.sales / g.plan : 0;
  const gColor = paceColor(gDone, expected);
  const brand = g.brands.find((b) => b.name === selected);
  // A group of one brand named like the group: the chip would only repeat the name.
  const showChips = g.brands.length > 0 && !(g.brands.length === 1 && g.brands[0].name === g.name);

  return (
    <li className="space-y-1.5 border-t border-border py-3 first:border-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="min-w-0 break-words font-semibold text-foreground">
          {g.name}
          {showStore && <span className="ml-2 text-xs font-normal text-muted-foreground">{g.store}</span>}
        </span>
        <span className="tabular-nums">
          <b>{formatAmount(g.sales)}</b>
          <span className="text-muted-foreground"> / {formatAmount(g.plan)}</span>
          <b className={`ml-2 ${gColor.text}`}>{g.plan > 0 ? percent(gDone * 100) : "—"}</b>
        </span>
      </div>
      {showChips && (
        <div className="flex flex-wrap gap-1">
          {g.brands.map((b) => {
            const active = b.name === selected;
            const clickable = b.sales !== null;
            return (
              <button
                key={b.name}
                type="button"
                disabled={!clickable}
                onClick={() => setSelected(active ? null : b.name)}
                aria-pressed={active}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                  active ? "bg-[#00613C] text-white" : "bg-muted text-muted-foreground enabled:hover:bg-accent enabled:hover:text-foreground"
                }`}
              >
                {b.name}
              </button>
            );
          })}
        </div>
      )}
      {brand && brand.sales !== null && (
        <div className="rounded-xl bg-muted/60 px-3 py-1.5 text-sm">
          <span className="font-medium">{brand.name}</span>
          <span className="text-muted-foreground">՝ </span>
          <span className="font-semibold tabular-nums">{formatAmount(brand.sales)}</span>
          {g.sales > 0 && <span className="text-xs text-muted-foreground"> · խմբի վաճառքի {percent((brand.sales / g.sales) * 100)}</span>}
        </div>
      )}
      {g.plan > 0 && <Bar share={gDone} tone={gColor.bar} marker={expected} />}
    </li>
  );
}

export default function RetailClient() {
  const [date, setDate] = useState(today);
  const [data, setData] = useState<RetailPlanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchDeviceReport<RetailPlanData>(`retail-plan?date=${date}`, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setData(res ?? {});
      })
      .catch((err: any) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        console.error("Retail plan failed", err);
        setError(loadErrorText(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [date]);

  return (
    <AuthGuard section="retail">
      <RetailView date={date} onDateChange={setDate} data={data} loading={loading} error={error} />
    </AuthGuard>
  );
}
