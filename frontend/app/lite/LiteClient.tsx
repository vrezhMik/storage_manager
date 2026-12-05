"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import AuthGuard from "../components/AuthGuard";
import { card, PageHeader, Segmented } from "../components/PageKit";
import { API_BASE, authFetch } from "../lib/auth";
import { canUseHdmDevice } from "../lib/device";
import { formatAmount } from "../reports/sales/salesData";
import { errorText } from "../sales/salesShared";
import { APP_MISSING, buildDeviceReceipt, checkDevice, printOnDevice, returnOnDevice } from "../sales/hdm/deviceReceipt";
import HdmReceiptView, { printReceipt, useEscape } from "../sales/hdm/HdmReceiptView";
import EmarkScanner, { isEmark, normalizeEmark, showEmark } from "../sales/hdm/EmarkScanner";
import { HdmDevice, HdmDeviceConfig, HdmReceipt, num, round2 } from "../sales/hdm/hdmShared";

// Flexit Lite: a shop without 1C. Its own product list, a sale screen and
// receipts printed on the shop's physical cash register (ՀԴՄ) by the
// Flexit Android app on a phone in the same network.

type Product = { id: number; name: string; atg: string; unit: string; price: number; barcode: string | null; code: string | null };

type Line = { id: number; qty: number };
type Tab = "sale" | "products" | "receipts";

const UNITS = ["հատ", "կգ", "լ", "մ", "տուփ"];
const input =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00613C] focus:outline-none focus:ring-1 focus:ring-[#00613C]";
const primary = "rounded-xl bg-[#00613C] px-4 py-2 text-sm font-semibold text-white shadow hover:bg-[#0b8a57] disabled:opacity-50";
const ghost = "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";

const matches = (p: Product, q: string) => {
  const s = q.trim().toLowerCase();
  return !s || p.name.toLowerCase().includes(s) || p.barcode === s.trim() || p.atg.startsWith(s) || (p.code ?? "").toLowerCase() === s;
};
const when = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function Modal({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-4 text-slate-900 shadow-lg" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

/* ---------- product form ---------- */
function ProductForm({ product, onClose, onSaved }: { product: Product | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: product?.name ?? "",
    atg: product?.atg ?? "",
    unit: product?.unit ?? "հատ",
    price: product ? String(product.price) : "",
    barcode: product?.barcode ?? "",
    code: product?.code ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !/^\d{2,}[\d.]*$/.test(form.atg) || num(form.price) <= 0) {
      setError("Լրացրեք անվանումը, ԱՏԳ ԱԱ կոդը և գինը");
      return;
    }
    setSaving(true);
    try {
      await authFetch(`${API_BASE}/lite/products${product ? `/${product.id}` : ""}`, {
        method: product ? "PUT" : "POST",
        body: JSON.stringify({ ...form, price: num(form.price), barcode: form.barcode || null, code: form.code || null }),
      });
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <h3 className="text-lg font-bold">{product ? "Խմբագրել ապրանքը" : "Նոր ապրանք"}</h3>
        <label className="block text-xs font-medium text-slate-500">
          Անվանում *
          <input value={form.name} onChange={(e) => set("name", e.target.value.slice(0, 50))} className={`${input} mt-1`} autoFocus />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs font-medium text-slate-500">
            ԱՏԳ ԱԱ կոդ *
            <input value={form.atg} onChange={(e) => set("atg", e.target.value.replace(/[^\d.]/g, ""))} inputMode="numeric" placeholder="օր. 1905" className={`${input} mt-1`} />
          </label>
          <label className="block text-xs font-medium text-slate-500">
            Միավոր *
            <select value={form.unit} onChange={(e) => set("unit", e.target.value)} className={`${input} mt-1`}>
              {UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-500">
            Գին (֏) *
            <input value={form.price} onChange={(e) => set("price", e.target.value)} inputMode="decimal" className={`${input} mt-1`} />
          </label>
          <label className="block text-xs font-medium text-slate-500">
            Ներքին կոդ
            <input value={form.code} onChange={(e) => set("code", e.target.value.slice(0, 50))} className={`${input} mt-1`} />
          </label>
        </div>
        <label className="block text-xs font-medium text-slate-500">
          Շտրիխկոդ
          <input value={form.barcode} onChange={(e) => set("barcode", e.target.value.trim())} placeholder="սկանավորեք կամ գրեք" className={`${input} mt-1`} />
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={ghost}>
            Չեղարկել
          </button>
          <button disabled={saving} className={primary}>
            {saving ? "…" : "Պահպանել"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- return ---------- */
// A return of some rows of a sale receipt on the register: rows can be
// removed or their quantity lowered; the money goes back the way it was paid.
function ReturnModal({ sale, onClose, onDone }: { sale: HdmReceipt; onClose: () => void; onDone: (r: HdmReceipt) => void }) {
  const items = sale.items ?? [];
  const [rows, setRows] = useState(
    items.map((it, index) => ({ index, name: it.goodName, unit: it.unit ?? "", price: it.price ?? 0, discount: it.discount ?? 0, max: it.quantity, qty: String(it.quantity) })),
  );
  const [way, setWay] = useState<"cash" | "card">(sale.card > 0 && sale.cash === 0 ? "card" : "cash");
  const [codes, setCodes] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = rows.filter((r) => num(r.qty) > 0);
  const amount = round2(chosen.reduce((s, r) => s + num(r.qty) * r.price * (1 - r.discount / 100), 0));
  const left = round2(sale.total - (sale.returnedTotal ?? 0));
  const problems: string[] = [];
  if (chosen.length === 0) problems.push("ընտրեք գոնե մեկ տող");
  if (rows.some((r) => num(r.qty) > r.max)) problems.push("քանակը մեծ է վաճառվածից");
  if (amount > left + 0.01) problems.push(`վերադարձը մեծ է մնացածից (${formatAmount(left)} ֏)`);

  const send = async () => {
    if (busy || problems.length > 0) return;
    if (!window.confirm(`Տպե՞լ վերադարձի կտրոն ${formatAmount(amount)} դրամով։`)) return;
    setBusy(true);
    setError(null);
    try {
      const cfg = await authFetch<HdmDeviceConfig>(`${API_BASE}/lite/device`);
      const cash = way === "cash" ? amount : 0;
      const card = way === "card" ? amount : 0;
      const returned = chosen.map((r) => ({ index: r.index, quantity: num(r.qty), full: num(r.qty) >= r.max }));
      const { result, failure } = await returnOnDevice(cfg, { crn: sale.crn ?? null, receiptId: sale.receiptId, rows: items.length }, returned, cash, card, codes);
      const saved = await authFetch<HdmReceipt>(`${API_BASE}/lite/receipts/${sale.id}/return`, {
        method: "POST",
        body: JSON.stringify({
          cashAmount: cash,
          cardAmount: card,
          total: amount,
          items: chosen.map((r) => ({ receiptProductId: r.index, goodName: r.name, quantity: num(r.qty), unit: r.unit, price: r.price })),
          emarks: codes,
          result,
          error: failure,
        }),
      }).catch((err) => {
        if (!failure) throw new Error(`Վերադարձը տպվեց ՀԴՄ-ով, բայց չպահպանվեց Flexit-ում (${errorText(err)})`);
        return null;
      });
      if (failure) {
        setError(failure);
        setBusy(false);
        return;
      }
      if (saved) onDone(saved);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose}>
      <div className="space-y-3">
        <h3 className="text-lg font-bold">↩ Վերադարձ · կտրոն N {sale.receiptId}</h3>
        <p className="text-xs text-slate-500">Թողեք միայն վերադարձվող տողերը (✕) կամ փոքրացրեք քանակը։</p>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {rows.map((r) => (
            <li key={r.index} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{r.name}</span>
                <span className="text-xs text-slate-500">
                  {formatAmount(r.price)} ֏ · վաճառվել է {r.max} {r.unit}
                </span>
              </span>
              <input
                value={r.qty}
                onChange={(e) => setRows((prev) => prev.map((x) => (x.index === r.index ? { ...x, qty: e.target.value } : x)))}
                inputMode="decimal"
                className="w-16 rounded-lg border border-slate-300 bg-white px-1 py-1 text-center text-sm text-slate-900"
                aria-label={`Վերադարձվող քանակ՝ ${r.name}`}
              />
              <button
                type="button"
                onClick={() => setRows((prev) => prev.filter((x) => x.index !== r.index))}
                className="rounded-lg px-2 py-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                aria-label={`Հեռացնել ${r.name}`}
              >
                ✕
              </button>
            </li>
          ))}
          {rows.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-500">Տողեր չեն մնացել</li>}
        </ul>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["cash", "💵 Կանխիկ"],
              ["card", "💳 Քարտ"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setWay(k)}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold ${way === k ? "border-[#00613C] bg-emerald-50 text-[#00613C]" : "border-slate-300 bg-white text-slate-700"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setScanning(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#00613C] bg-emerald-50 px-3 py-2 text-sm font-bold text-[#00613C]"
        >
          📷 eMark (վերադարձվող դրոշմավորված ապրանքի)
          {codes.length > 0 && <span className="rounded-full bg-[#00613C] px-2 py-0.5 text-xs text-white">{codes.length}</span>}
        </button>
        {(sale.emarks ?? []).length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            <span className="text-slate-500">Վաճառքի կոդերը՝</span>
            {(sale.emarks ?? []).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCodes((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))}
                className={`rounded px-1.5 py-0.5 font-mono ${codes.includes(c) ? "bg-[#00613C] text-white" : "bg-slate-100 text-slate-700"}`}
                title={c}
              >
                {showEmark(c, 20)}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
          <span className="text-sm text-slate-600">Վերադարձ</span>
          <b className="text-2xl tabular-nums text-red-700">−{formatAmount(amount)} ֏</b>
        </div>
        {problems.length > 0 && <p className="text-xs text-slate-500">{problems.join(", ")}</p>}
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">✕ {error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={ghost}>
            Չեղարկել
          </button>
          <button type="button" onClick={send} disabled={busy || problems.length > 0} className={primary}>
            {busy ? "Տպվում է…" : "↩ Տպել վերադարձ"}
          </button>
        </div>
      </div>
      {scanning && <EmarkScanner title="վերադարձ" codes={codes} taken={new Set()} onChange={setCodes} onClose={() => setScanning(false)} />}
    </Modal>
  );
}

/* ---------- page ---------- */
function LiteView() {
  const [tab, setTab] = useState<Tab>("sale");
  const [products, setProducts] = useState<Product[] | null>(null);
  const [device, setDevice] = useState<HdmDevice | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inApp, setInApp] = useState(true);

  const load = useCallback(() => {
    authFetch<{ products: Product[]; device: HdmDevice | null }>(`${API_BASE}/lite`)
      .then((res) => {
        setProducts(res?.products ?? []);
        setDevice(res?.device ?? null);
        setLoadError(null);
      })
      .catch((err) => setLoadError(errorText(err)));
  }, []);
  useEffect(() => {
    setInApp(canUseHdmDevice());
    load();
  }, [load]);

  const deviceConfig = () => authFetch<HdmDeviceConfig>(`${API_BASE}/lite/device`);

  /* sale */
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [payment, setPayment] = useState<"cash" | "card">("cash");
  const [given, setGiven] = useState("");
  const [sending, setSending] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [shown, setShown] = useState<HdmReceipt | null>(null);
  const [returning, setReturning] = useState<HdmReceipt | null>(null);
  const [check, setCheck] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const byId = useMemo(() => new Map((products ?? []).map((p) => [p.id, p])), [products]);
  const found = (products ?? []).filter((p) => matches(p, search));
  const total = round2(cart.reduce((s, l) => s + (byId.get(l.id)?.price ?? 0) * l.qty, 0));
  const cash = payment === "card" ? 0 : given.trim() === "" ? total : round2(num(given));
  const cardAmount = payment === "card" ? total : 0;
  const change = round2(cash + cardAmount - total);

  const add = (id: number) =>
    setCart((prev) => {
      const line = prev.find((l) => l.id === id);
      return line ? prev.map((l) => (l.id === id ? { ...l, qty: Math.round((l.qty + 1) * 1000) / 1000 } : l)) : [...prev, { id, qty: 1 }];
    });
  const setQty = (id: number, qty: number) =>
    setCart((prev) => (qty > 0 ? prev.map((l) => (l.id === id ? { ...l, qty: Math.round(qty * 1000) / 1000 } : l)) : prev.filter((l) => l.id !== id)));

  /* eMark codes belong to the whole receipt (the register takes them as one list). */
  const [emarks, setEmarks] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    const q = search.trim();
    // A 2D scanner read an eMark into the search field.
    const code = normalizeEmark(q);
    if (isEmark(code)) {
      if (emarks.includes(code)) setSaleError("Այս eMark կոդն արդեն կտրոնում է");
      else setEmarks([...emarks, code]);
      setSearch("");
      return;
    }
    const exact = (products ?? []).find((p) => p.barcode && p.barcode === q);
    const pick = exact ?? (found.length === 1 ? found[0] : null);
    if (pick) {
      add(pick.id);
      setSearch("");
    } else if (q) setSaleError(`«${q}» կոդով ապրանք չկա`);
  };

  const runCheck = async () => {
    setChecking(true);
    setCheck(null);
    try {
      setCheck(await checkDevice(await deviceConfig()));
    } catch (err) {
      setCheck({ ok: false, text: errorText(err) });
    } finally {
      setChecking(false);
    }
  };

  const sell = async () => {
    if (sending || cart.length === 0) return;
    if (cash + cardAmount < total - 0.001) {
      setSaleError("Ստացված գումարը քիչ է");
      return;
    }
    setSending(true);
    setSaleError(null);
    try {
      const cfg = await deviceConfig();
      const lines = cart.map((l) => {
        const p = byId.get(l.id)!;
        return { goodName: p.name, goodCode: p.code || p.barcode || "", adgCode: p.atg, unit: p.unit, quantity: l.qty, price: p.price };
      });
      const { stored, body } = buildDeviceReceipt(lines, cfg, cash, cardAmount, null, emarks);
      const { result, failure } = await printOnDevice(cfg, body);
      let receipt: HdmReceipt | null = null;
      try {
        receipt = await authFetch<HdmReceipt>(`${API_BASE}/lite/receipts`, {
          method: "POST",
          body: JSON.stringify({ cashAmount: cash, cardAmount, total, items: stored, emarks, result, error: failure }),
        });
      } catch (err) {
        if (!failure) {
          setSaleError(`Կտրոնը տպվեց ՀԴՄ-ով, բայց չպահպանվեց Flexit-ում (${errorText(err)})`);
          setCart([]);
          setEmarks([]);
          setGiven("");
          return;
        }
      }
      if (failure) {
        setSaleError(failure);
        return;
      }
      setCart([]);
      setEmarks([]);
      setGiven("");
      if (receipt) setShown(receipt);
    } catch (err) {
      setSaleError(errorText(err) === APP_MISSING ? APP_MISSING : errorText(err));
    } finally {
      setSending(false);
    }
  };

  /* products */
  const [pSearch, setPSearch] = useState("");
  const [editing, setEditing] = useState<Product | null | "new">(null);
  const remove = async (p: Product) => {
    if (!window.confirm(`Ջնջե՞լ «${p.name}»-ը`)) return;
    try {
      await authFetch(`${API_BASE}/lite/products/${p.id}`, { method: "DELETE" });
      setCart((prev) => prev.filter((l) => l.id !== p.id));
      load();
    } catch (err) {
      window.alert(errorText(err));
    }
  };

  /* receipts */
  const [receipts, setReceipts] = useState<HdmReceipt[] | null>(null);
  const loadReceipts = useCallback(() => {
    authFetch<HdmReceipt[]>(`${API_BASE}/lite/receipts`)
      .then((r) => setReceipts(r ?? []))
      .catch(() => setReceipts([]));
  }, []);
  useEffect(() => {
    if (tab === "receipts") loadReceipts();
    if (tab === "sale") searchRef.current?.focus();
  }, [tab, loadReceipts]);
  const openReceipt = async (id: number) => {
    try {
      setShown(await authFetch<HdmReceipt>(`${API_BASE}/lite/receipts/${id}`));
    } catch (err) {
      window.alert(errorText(err));
    }
  };
  const today = new Date().toDateString();
  const todays = (receipts ?? []).filter((r) => r.status === "OK" && r.printedAt && new Date(r.printedAt).toDateString() === today);
  const todayTotal = round2(todays.reduce((s, r) => s + (r.type === "RETURN" ? -r.total : r.total), 0));

  return (
    <div className="App">
      <main className="container mx-auto space-y-4 px-4 py-6 pb-24">
        <PageHeader
          title="Flexit Lite"
          subtitle={device ? `ՀԴՄ ${device.ip}:${device.port}` : "ՀԴՄ սարքը կարգավորված չէ"}
          right={<Segmented<Tab> value={tab} onChange={setTab} options={[{ value: "sale", label: "🛒 Վաճառք" }, { value: "products", label: "📦 Ապրանքներ" }, { value: "receipts", label: "🧾 Կտրոններ" }]} />}
        />

        {loadError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>}
        {!device && products && (
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            ՀԴՄ սարքը կարգավորված չէ։ Ադմինկայում (Users) լրացրեք ՀԴՄ IP-ն, պորտը, գաղտնաբառը և գանձապահի PIN-ը։
          </p>
        )}
        {device && !inApp && (
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Կտրոն տպելու համար բացեք տերմինալը Flexit Android հավելվածով (1.3+)՝ նույն Wi-Fi ցանցում, որտեղ ՀԴՄ-ն է։
          </p>
        )}

        {tab === "sale" && (
          <div className="grid items-start gap-4 lg:grid-cols-[1fr_360px]">
            <div className="min-w-0 space-y-3">
              <input
                ref={searchRef}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSaleError(null);
                }}
                onKeyDown={onSearchKey}
                placeholder="Որոնել անունով կամ սկանավորել շտրիխկոդը…"
                className={`${input} py-3 text-base`}
                autoFocus
              />
              {products === null ? (
                <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
              ) : products.length === 0 ? (
                <div className={`${card} p-6 text-center text-sm text-slate-600`}>
                  Դեռ ապրանքներ չկան։{" "}
                  <button type="button" onClick={() => setTab("products")} className="font-semibold text-[#00613C] hover:underline">
                    Ավելացնել ապրանք
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                  {found.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => add(p.id)}
                      className="flex min-h-[88px] flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3 text-left text-slate-900 shadow-sm transition hover:border-emerald-300 hover:shadow active:scale-[0.98]"
                    >
                      <span className="text-sm font-semibold leading-snug">{p.name}</span>
                      <span className="text-[11px] text-slate-500">
                        ԱՏԳ {p.atg} · {p.unit}
                      </span>
                      <span className="font-bold text-[#00613C]">{formatAmount(p.price)} ֏</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <aside className={`${card} space-y-3 p-4 text-slate-900 lg:sticky lg:top-20`}>
              <h3 className="font-bold">Կտրոն</h3>
              {cart.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">Ընտրեք ապրանքը կամ սկանավորեք շտրիխկոդը</p>
              ) : (
                <ul className="max-h-[45vh] divide-y divide-dashed divide-slate-200 overflow-y-auto">
                  {cart.map((l) => {
                    const p = byId.get(l.id);
                    if (!p) return null;
                    return (
                      <li key={l.id} className="py-2">
                        <div className="flex justify-between gap-2 text-sm">
                          <span className="font-semibold">{p.name}</span>
                          <span className="font-semibold tabular-nums">{formatAmount(round2(p.price * l.qty))}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                          <button type="button" onClick={() => setQty(l.id, l.qty - 1)} className="rounded-lg bg-emerald-50 px-2.5 py-0.5 text-base font-bold text-[#00613C]">
                            −
                          </button>
                          <input
                            key={l.qty}
                            defaultValue={l.qty}
                            onBlur={(e) => setQty(l.id, num(e.target.value))}
                            inputMode="decimal"
                            className="w-16 rounded-lg border border-slate-300 bg-white px-1 py-0.5 text-center text-sm text-slate-900"
                            aria-label={`Քանակ՝ ${p.name}`}
                          />
                          <button type="button" onClick={() => setQty(l.id, l.qty + 1)} className="rounded-lg bg-emerald-50 px-2.5 py-0.5 text-base font-bold text-[#00613C]">
                            +
                          </button>
                          <span>
                            {p.unit} × {formatAmount(p.price)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <button
                type="button"
                onClick={() => setScanning(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#00613C] bg-emerald-50 px-3 py-2.5 text-sm font-bold text-[#00613C] hover:bg-emerald-100"
              >
                📷 eMark (դրոշմավորման կոդ)
                {emarks.length > 0 && <span className="rounded-full bg-[#00613C] px-2 py-0.5 text-xs text-white">{emarks.length}</span>}
              </button>
              <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
                <span className="text-sm text-slate-600">Ընդամենը</span>
                <b className="text-2xl tabular-nums text-[#00613C]">{formatAmount(total)} ֏</b>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["cash", "💵 Կանխիկ"],
                    ["card", "💳 Քարտ"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPayment(k)}
                    className={`rounded-xl border px-3 py-2 text-sm font-semibold ${payment === k ? "border-[#00613C] bg-emerald-50 text-[#00613C]" : "border-slate-300 bg-white text-slate-700"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {payment === "cash" && (
                <label className="block text-xs font-medium text-slate-500">
                  Ստացված գումար
                  <input value={given} onChange={(e) => setGiven(e.target.value)} inputMode="decimal" placeholder={formatAmount(total)} className={`${input} mt-1`} />
                </label>
              )}
              {change > 0 && (
                <p className="text-sm font-semibold text-[#00613C]">
                  Մանր՝ <span className="tabular-nums">{formatAmount(change)} ֏</span>
                </p>
              )}
              {saleError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">✕ {saleError}</p>}
              <button type="button" onClick={sell} disabled={sending || cart.length === 0 || !device} className={`${primary} w-full py-3 text-base`}>
                {sending ? "Տպվում է…" : "🧾 Տպել կտրոնը"}
              </button>
              {cart.length > 0 && (
                <button type="button" onClick={() => { setCart([]); setEmarks([]); }} className={`${ghost} w-full`}>
                  Մաքրել
                </button>
              )}
              {device && (
                <div className="border-t border-slate-200 pt-3 text-xs">
                  <button type="button" onClick={runCheck} disabled={checking} className="font-semibold text-[#00613C] hover:underline disabled:opacity-50">
                    {checking ? "Ստուգվում է…" : "🔌 Ստուգել կապը ՀԴՄ-ի հետ"}
                  </button>
                  {check && <p className={`mt-1 ${check.ok ? "text-emerald-700" : "text-red-700"}`}>{check.text}</p>}
                </div>
              )}
            </aside>
          </div>
        )}

        {tab === "products" && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input value={pSearch} onChange={(e) => setPSearch(e.target.value)} placeholder="Որոնել ապրանք…" className={input} />
              <button type="button" onClick={() => setEditing("new")} className={`${primary} shrink-0`}>
                ＋ Նոր ապրանք
              </button>
            </div>
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900">
              2027-ի հունվարի 1-ից ՀԴՄ կտրոնի վրա պարտադիր են ապրանքի <b>անվանումը</b>, <b>ԱՏԳ ԱԱ կոդը</b>, <b>քանակը</b> և <b>չափման միավորը</b>։
            </p>
            <div className={`${card} divide-y divide-slate-100 text-slate-900`}>
              {(products ?? []).filter((p) => matches(p, pSearch)).map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{p.name}</p>
                    <p className="text-xs text-slate-500">
                      ԱՏԳ <span className="rounded bg-emerald-50 px-1 font-mono text-[#00613C]">{p.atg}</span> · {p.unit}
                      {p.barcode ? ` · ${p.barcode}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <b className="tabular-nums">{formatAmount(p.price)} ֏</b>
                    <button type="button" onClick={() => setEditing(p)} className={ghost} aria-label="Խմբագրել">
                      ✏️
                    </button>
                    <button type="button" onClick={() => remove(p)} className={ghost} aria-label="Ջնջել">
                      🗑️
                    </button>
                  </div>
                </div>
              ))}
              {products && products.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-500">Ապրանքներ դեռ չկան</p>}
            </div>
          </div>
        )}

        {tab === "receipts" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className={`${card} p-4`}>
                <p className="text-xs text-slate-500">Այսօրվա վաճառք</p>
                <p className="text-2xl font-bold tabular-nums text-[#00613C]">{formatAmount(todayTotal)} ֏</p>
              </div>
              <div className={`${card} p-4`}>
                <p className="text-xs text-slate-500">Կտրոններ այսօր</p>
                <p className="text-2xl font-bold tabular-nums text-[#00613C]">{todays.filter((r) => r.type !== "RETURN").length}</p>
              </div>
            </div>
            <div className={`${card} divide-y divide-slate-100 text-sm text-slate-900`}>
              {receipts === null ? (
                <div className="h-16 animate-pulse" />
              ) : receipts.length === 0 ? (
                <p className="px-4 py-6 text-center text-slate-500">Դեռ կտրոններ չկան</p>
              ) : (
                receipts.map((r) => (
                  <button key={r.id} type="button" onClick={() => r.status === "OK" && openReceipt(r.id)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {r.type === "RETURN" ? "↩ Վերադարձ" : "Կտրոն"}{r.receiptId ? ` N ${r.receiptId}` : ""}
                        {r.fiscal ? ` · ՖՀ ${r.fiscal}` : ""}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {when(r.printedAt)}
                        {r.user ? ` · ${r.user}` : ""}
                        {r.card > 0 ? " · 💳" : ""}
                      </span>
                      {r.status === "FAILED" && r.error && <span className="block text-xs text-red-700">{r.error}</span>}
                    </span>
                    {r.status === "FAILED" ? (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">Սխալ</span>
                    ) : (
                      <b className={`tabular-nums ${r.type === "RETURN" ? "text-red-700" : ""}`}>{r.type === "RETURN" ? "−" : ""}{formatAmount(r.total)} ֏{r.returnedTotal > 0 ? <span className="block text-right text-[11px] font-normal text-red-700">վերադարձ՝ {formatAmount(r.returnedTotal)}</span> : null}</b>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {scanning && <EmarkScanner title="կտրոն" codes={emarks} taken={new Set()} onChange={setEmarks} onClose={() => setScanning(false)} />}

      {editing !== null && (
        <ProductForm
          product={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}

      {shown && (
        <Modal onClose={() => setShown(null)}>
          <div className="max-h-[70vh] overflow-y-auto rounded-lg border bg-white">
            <HdmReceiptView receipt={shown} />
          </div>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            {shown.type === "SALE" && shown.status === "OK" && shown.mode === "device" && (shown.returnedTotal ?? 0) < shown.total - 0.01 && (
              <button
                type="button"
                onClick={() => {
                  setReturning(shown);
                  setShown(null);
                }}
                className={ghost}
              >
                ↩ Վերադարձ
              </button>
            )}
            <button type="button" onClick={() => setShown(null)} className={ghost}>
              Փակել
            </button>
            <button type="button" onClick={printReceipt} className={primary}>
              🖨 Տպել
            </button>
          </div>
        </Modal>
      )}

      {returning && (
        <ReturnModal
          sale={returning}
          onClose={() => setReturning(null)}
          onDone={(r) => {
            setReturning(null);
            setShown(r);
            loadReceipts();
          }}
        />
      )}
    </div>
  );
}

export default function LiteClient() {
  return (
    <AuthGuard section="lite">
      <LiteView />
    </AuthGuard>
  );
}
