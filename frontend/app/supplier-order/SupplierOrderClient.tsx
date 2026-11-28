"use client";

import { useEffect, useMemo, useState } from "react";
import AuthGuard from "../components/AuthGuard";
import ExcelButton from "../components/ExcelButton";
import { API_BASE, authFetch } from "../lib/auth";
import { downloadXlsx } from "../lib/excel";
import { formatDisplayDate } from "../reports/components/DateRangeModal";
import { formatAmount, stickyClass, tdClass, thClass } from "../reports/sales/salesData";
import {
  DAY_OPTIONS,
  LineStatus,
  OrderLine,
  OrderParams,
  Supplier,
  SupplierListData,
  SupplierOrderData,
  buildLines,
  buildSuppliers,
  errorOf,
  formatDaily,
  formatLasts,
  formatQty,
} from "./supplierOrderData";

const cardClass = "rounded-xl border bg-card text-card-foreground shadow p-5";
const inputClass =
  "rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const SETTINGS_KEY = "supplier_order_settings";

const pad = (n: number) => String(n).padStart(2, "0");
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const STATUS_LABEL: Record<LineStatus, string> = {
  urgent: "Կվերջանա",
  order: "Պատվիրել",
  ok: "Բավական է",
};
const STATUS_CLASS: Record<LineStatus, string> = {
  urgent: "bg-red-100 text-red-800",
  order: "bg-amber-100 text-amber-800",
  ok: "bg-emerald-100 text-emerald-800",
};

type Settings = { supplier?: string; days?: number; arrivalDays?: number; coverDays?: number };

const loadSettings = (): Settings => {
  try {
    return JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
};

const saveSettings = (settings: Settings) => {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Remembering the choice is only a convenience.
  }
};

const loadError = (err: unknown, fallback: string) =>
  String((err as Error)?.message ?? "").includes("(504)") ? "1C-ն չպատասխանեց. փորձեք մի փոքր ուշ" : fallback;

const clampInt = (value: string, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const exportOrder = (supplier: Supplier, lines: OrderLine[], qty: (l: OrderLine) => number, params: OrderParams) => {
  const rows = lines.filter((l) => qty(l) > 0);
  const total = rows.reduce((sum, l) => sum + qty(l) * l.price, 0);
  return downloadXlsx(`Պատվեր ${supplier.name} ${formatDisplayDate(todayIso())}`, [
    {
      name: "Պատվեր",
      title: [
        `Պատվեր մատակարարին՝ ${supplier.name}`,
        `${formatDisplayDate(todayIso())} · մատակարարումը ${params.arrivalDays} օրից · բավականացնի ${params.coverDays} օր`,
      ],
      columns: [
        { header: "Կոդ", width: 14 },
        { header: "Արտիկուլ", width: 16 },
        { header: "Ապրանք", width: 46 },
        { header: "Միավոր", width: 10 },
        { header: "Քանակ", numeric: true, width: 12 },
        { header: "Գին", numeric: true, width: 12 },
        { header: "Գումար", numeric: true, width: 14 },
      ],
      rows: rows.map((l) => ({
        cells: [l.code, l.article, l.name, l.unit, qty(l), l.price || null, l.price ? qty(l) * l.price : null],
      })),
      total: ["Ընդամենը", null, `${rows.length} ապրանք`, null, rows.reduce((s, l) => s + qty(l), 0), null, total],
    },
  ]);
};

function SupplierPicker({
  suppliers,
  value,
  onChange,
  disabled,
}: {
  suppliers: Supplier[];
  value: Supplier | null;
  onChange: (s: Supplier) => void;
  disabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? suppliers.filter((s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)) : suppliers).slice(0, 60);
  }, [query, suppliers]);

  return (
    <div className="relative w-full sm:max-w-md">
      <input
        type="search"
        value={open ? query : value?.name ?? ""}
        placeholder={disabled ? "Բեռնվում է..." : "Ընտրել մատակարար"}
        disabled={disabled}
        onFocus={() => {
          setQuery("");
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQuery(e.target.value)}
        className={`${inputClass} w-full`}
        aria-label="Մատակարար"
      />
      {open && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-card shadow-lg">
          {shown.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">Չի գտնվել</li>
          ) : (
            shown.map((s) => (
              <li key={s.code}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(s);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left text-sm hover:bg-accent ${value?.code === s.code ? "font-semibold text-primary" : ""}`}
                >
                  {s.name}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function NumberField({ label, value, onChange, suffix }: { label: string; value: number; onChange: (v: string) => void; suffix: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      {label}
      <input type="number" inputMode="numeric" min={0} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} w-20`} />
      {suffix}
    </label>
  );
}

function SupplierOrderView() {
  const [settings] = useState(loadSettings);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [days, setDays] = useState(settings.days ?? 30);
  const [customDays, setCustomDays] = useState(!DAY_OPTIONS.includes(settings.days ?? 30));
  const [arrivalDays, setArrivalDays] = useState(settings.arrivalDays ?? 3);
  const [coverDays, setCoverDays] = useState(settings.coverDays ?? 14);
  const [data, setData] = useState<SupplierOrderData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [onlyToOrder, setOnlyToOrder] = useState(true);

  useEffect(() => {
    authFetch<SupplierListData>(`${API_BASE}/supplier-list`)
      .then((res) => {
        const message = errorOf(res);
        if (message) throw new Error(message);
        const list = buildSuppliers(res);
        setSuppliers(list);
        setSupplier(list.find((s) => s.code === settings.supplier) ?? null);
      })
      .catch((err) => {
        console.error("Supplier list failed", err);
        setError(loadError(err, "Չհաջողվեց ստանալ մատակարարների ցուցակը"));
      })
      .finally(() => setListLoading(false));
  }, [settings.supplier]);

  useEffect(() => {
    saveSettings({ supplier: supplier?.code, days, arrivalDays, coverDays });
  }, [supplier, days, arrivalDays, coverDays]);

  // Sales, stock and minimums come from 1C; arrival and cover days only change the math.
  useEffect(() => {
    if (!supplier) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    authFetch<SupplierOrderData>(`${API_BASE}/supplier-order?supplier=${encodeURIComponent(supplier.code)}&days=${days}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        const message = errorOf(res);
        if (message) {
          setError(`1C: ${message}`);
          setData(null);
          return;
        }
        setData(res ?? {});
        setEdited({});
      })
      .catch((err: any) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        console.error("Supplier order failed", err);
        setError(loadError(err, "Չհաջողվեց ստանալ տվյալները"));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [supplier, days]);

  const params: OrderParams = { days, arrivalDays, coverDays };
  const lines = useMemo(() => buildLines(data, params), [data, days, arrivalDays, coverDays]); // eslint-disable-line react-hooks/exhaustive-deps
  const qty = (l: OrderLine) => {
    const raw = edited[l.code];
    if (raw === undefined) return l.suggested;
    const n = Number(raw.replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lines.filter(
      (l) =>
        (!onlyToOrder || l.status !== "ok" || qty(l) > 0) &&
        (!q || l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q) || l.article.toLowerCase().includes(q)),
    );
  }, [lines, search, onlyToOrder, edited]); // eslint-disable-line react-hooks/exhaustive-deps

  const orderLines = lines.filter((l) => qty(l) > 0);
  const orderSum = orderLines.reduce((sum, l) => sum + qty(l) * l.price, 0);
  const urgentCount = lines.filter((l) => l.status === "urgent").length;

  const qtyInput = (l: OrderLine) => (
    <input
      type="number"
      inputMode="decimal"
      min={0}
      step={l.pack > 1 ? l.pack : 1}
      value={edited[l.code] ?? (l.suggested ? String(l.suggested) : "")}
      placeholder="0"
      onChange={(e) => setEdited((prev) => ({ ...prev, [l.code]: e.target.value }))}
      className={`${inputClass} w-24 text-right tabular-nums ${qty(l) > 0 ? "font-semibold" : ""}`}
      aria-label={`Քանակ՝ ${l.name}`}
    />
  );

  return (
    <div className="App">
      <main className="container mx-auto px-4 py-6 pb-28">
        <div className="space-y-4">
          <div className={`${cardClass} space-y-4`}>
            <div>
              <h2 className="text-xl font-semibold text-foreground">Պատվեր մատակարարին</h2>
              <p className="text-sm text-muted-foreground">
                Ընտրեք մատակարարը. ցուցակում այն ապրանքներն են, որոնք վերջին անգամ (2 տարվա ընթացքում) բերել է հենց այս մատակարարը
              </p>
            </div>
            <SupplierPicker suppliers={suppliers} value={supplier} onChange={setSupplier} disabled={listLoading} />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Միջին վաճառք՝ վերջին</span>
              {DAY_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setCustomDays(false);
                    setDays(option);
                  }}
                  aria-pressed={!customDays && days === option}
                  className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                    !customDays && days === option
                      ? "bg-primary text-primary-foreground shadow"
                      : "border border-input hover:bg-accent hover:text-accent-foreground"
                  }`}
                >
                  {option} օր
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCustomDays(true)}
                aria-pressed={customDays}
                className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                  customDays ? "bg-primary text-primary-foreground shadow" : "border border-input hover:bg-accent hover:text-accent-foreground"
                }`}
              >
                Այլ
              </button>
              {customDays && (
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={365}
                  defaultValue={days}
                  onBlur={(e) => setDays(clampInt(e.target.value, 1, 365, days))}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  className={`${inputClass} w-20`}
                  aria-label="Օրերի քանակ"
                />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <NumberField label="Ապրանքը կգա" value={arrivalDays} onChange={(v) => setArrivalDays(clampInt(v, 0, 365, 0))} suffix="օրից" />
              <NumberField label="Պատվերը բավականացնի" value={coverDays} onChange={(v) => setCoverDays(clampInt(v, 0, 365, 0))} suffix="օր" />
            </div>
          </div>

          {error ? (
            <div className={cardClass}>
              <p className="text-sm text-red-600">{error}</p>
            </div>
          ) : !supplier ? null : loading && !data ? (
            <div className={`${cardClass} space-y-2`}>
              <div className="h-4 w-1/2 rounded bg-muted animate-pulse" />
              <div className="h-4 w-1/3 rounded bg-muted animate-pulse" />
            </div>
          ) : (
            <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
              <div className="grid gap-4 grid-cols-3">
                <div className={`${cardClass} space-y-1`}>
                  <div className="text-sm text-muted-foreground">Կվերջանա</div>
                  <div className="text-2xl font-bold text-red-700 tabular-nums">{urgentCount}</div>
                  <div className="text-xs text-muted-foreground">մինչև ապրանքի գալը</div>
                </div>
                <div className={`${cardClass} space-y-1`}>
                  <div className="text-sm text-muted-foreground">Պատվերում</div>
                  <div className="text-2xl font-bold text-foreground tabular-nums">{orderLines.length}</div>
                  <div className="text-xs text-muted-foreground">{lines.length} ապրանքից</div>
                </div>
                <div className={`${cardClass} space-y-1`}>
                  <div className="text-sm text-muted-foreground">Գումար</div>
                  <div className="text-2xl font-bold text-foreground tabular-nums">{formatAmount(orderSum)}</div>
                  <div className="text-xs text-muted-foreground">վերջին գնով</div>
                </div>
              </div>

              <div className={`${cardClass} space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Որոնել ապրանք"
                    className={`${inputClass} w-full sm:max-w-xs`}
                  />
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-sm text-muted-foreground">
                      <input type="checkbox" checked={onlyToOrder} onChange={(e) => setOnlyToOrder(e.target.checked)} />
                      Միայն պատվիրելիքը
                    </label>
                    <ExcelButton onExport={() => exportOrder(supplier, lines, qty, params)} />
                  </div>
                </div>

                {shown.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {lines.length === 0 ? "Այս մատակարարից ապրանք չի գտնվել" : "Պատվիրելու կարիք չկա"}
                  </p>
                ) : (
                  <>
                    <ul className="md:hidden divide-y">
                      {shown.map((l) => (
                        <li key={l.code} className="py-3 space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-foreground">{l.name}</div>
                              <div className="text-xs text-muted-foreground">{[l.code, l.article].filter(Boolean).join(" · ")}</div>
                            </div>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_CLASS[l.status]}`}>
                              {STATUS_LABEL[l.status]}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-2 text-xs">
                            <div><div className="text-muted-foreground">Մնացորդ</div><div className="tabular-nums">{formatQty(l.stock)}</div></div>
                            <div><div className="text-muted-foreground">Օրական</div><div className="tabular-nums">{formatDaily(l.daily)}</div></div>
                            <div><div className="text-muted-foreground">Բավական</div><div className="tabular-nums">{formatLasts(l.lastsDays)} օր</div></div>
                            <div><div className="text-muted-foreground">Մին.</div><div className="tabular-nums">{l.minQty ? formatQty(l.minQty) : "—"}</div></div>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-xs text-muted-foreground">
                              {l.ordered > 0 ? `Ճանապարհին՝ ${formatQty(l.ordered)} · ` : ""}
                              {l.pack > 1 ? `Տուփում՝ ${formatQty(l.pack)}` : ""}
                            </span>
                            {qtyInput(l)}
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="hidden md:block overflow-x-auto -mx-5 px-5">
                      <table className="min-w-full border-collapse">
                        <thead>
                          <tr>
                            <th className={`${thClass} ${stickyClass}`}>Ապրանք</th>
                            <th className={`${thClass} text-right`}>Մնացորդ</th>
                            <th className={`${thClass} text-right`}>Վաճառք/օր</th>
                            <th className={`${thClass} text-right`}>Բավական է</th>
                            <th className={`${thClass} text-right`}>Մին.</th>
                            <th className={`${thClass} text-right`}>Ճանապարհին</th>
                            <th className={`${thClass} text-right`}>Տուփ</th>
                            <th className={`${thClass} text-right`}>Գին</th>
                            <th className={thClass}>Վիճակ</th>
                            <th className={`${thClass} text-right`}>Պատվեր</th>
                          </tr>
                        </thead>
                        <tbody>
                          {shown.map((l) => (
                            <tr key={l.code}>
                              <th scope="row" className={`${thClass} ${stickyClass} text-foreground font-normal max-w-[20rem] whitespace-normal`}>
                                {l.name}
                                <div className="text-xs text-muted-foreground">{[l.code, l.article].filter(Boolean).join(" · ")}</div>
                              </th>
                              <td className={tdClass}>{formatQty(l.stock)}</td>
                              <td className={tdClass}>{formatDaily(l.daily)}</td>
                              <td className={tdClass}>{formatLasts(l.lastsDays)} օր</td>
                              <td className={tdClass}>{l.minQty ? formatQty(l.minQty) : "—"}</td>
                              <td className={tdClass}>{l.ordered ? formatQty(l.ordered) : "—"}</td>
                              <td className={tdClass}>{l.pack > 1 ? formatQty(l.pack) : "—"}</td>
                              <td className={tdClass}>{l.price ? formatAmount(l.price) : "—"}</td>
                              <td className={`${tdClass} text-left`}>
                                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_CLASS[l.status]}`}>{STATUS_LABEL[l.status]}</span>
                              </td>
                              <td className={tdClass}>{qtyInput(l)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function SupplierOrderClient() {
  return (
    <AuthGuard section="supplier_order">
      <SupplierOrderView />
    </AuthGuard>
  );
}
