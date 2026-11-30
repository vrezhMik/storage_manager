"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import CameraIcon from "../UI/CameraIcon";
import PlusIcon from "../UI/PlusIcon";
import ScanIcon from "../UI/ScanIcon";
import AuthGuard from "../components/AuthGuard";
import {
  USER_MANUAL_ALLOWED_KEY,
  USER_MANUAL_TEXT_ALLOWED_KEY,
  loadErrorText,
} from "../lib/auth";
import { fetchDeviceReport } from "../lib/device";

// 1C returns { Barcode, ItemID, ItemName, Price, Stock }; ItemName, Price and Stock are shown.
// Stock is either a single number or broken down by warehouse, in one of these shapes:
//   Stock: [{ Warehouse: "...", Stock: 5 }, ...]
//   Stock: { "<warehouse>": 5, ... }
//   several rows of the same item, each with its own Warehouse + Stock
type RawItem = Record<string, unknown>;

type WarehouseStock = { name: string; qty: unknown };

type PriceItem = {
  name: unknown;
  price: unknown;
  stock: unknown;
  warehouses: WarehouseStock[] | null;
  segment: unknown;
};

const WAREHOUSE_NAME_KEYS = ["Warehouse", "WarehouseName", "Store", "Склад", "СкладНаименование", "Name", "Наименование"];
const WAREHOUSE_QTY_KEYS = ["Stock", "Quantity", "Qty", "Остаток", "Количество"];

const pick = (obj: RawItem, keys: string[]) => {
  const key = keys.find((k) => k in obj);
  return key ? obj[key] : undefined;
};

const isRecord = (value: unknown): value is RawItem =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const toWarehouses = (stock: unknown): WarehouseStock[] | null => {
  if (Array.isArray(stock)) {
    return stock.filter(isRecord).map((w) => ({
      name: String(pick(w, WAREHOUSE_NAME_KEYS) ?? "—"),
      qty: pick(w, WAREHOUSE_QTY_KEYS),
    }));
  }
  if (isRecord(stock)) {
    return Object.entries(stock).map(([name, qty]) => ({ name, qty }));
  }
  return null;
};

// Warehouse name at the item level (shape 3); "Name"-like keys are skipped
// there because they would clash with the item name.
const rowWarehouse = (row: RawItem) =>
  pick(row, ["Warehouse", "WarehouseName", "Store", "Склад", "СкладНаименование"]);

const toPriceItems = (data: unknown): PriceItem[] => {
  const rows = (Array.isArray(data) ? data : [data]).filter(
    (entry): entry is RawItem => isRecord(entry) && Boolean(entry.ItemName),
  );
  const items: PriceItem[] = [];
  const byKey = new Map<string, PriceItem>();

  rows.forEach((row) => {
    const warehouse = rowWarehouse(row);
    if (warehouse === undefined) {
      items.push({
        name: row.ItemName,
        price: row.Price,
        stock: row.Stock,
        warehouses: toWarehouses(row.Stock),
        segment: row.Segment,
      });
      return;
    }
    const key = String(row.ItemID ?? row.Barcode ?? row.ItemName);
    let item = byKey.get(key);
    if (!item) {
      item = {
        name: row.ItemName,
        price: row.Price,
        stock: undefined,
        warehouses: [],
        segment: row.Segment,
      };
      byKey.set(key, item);
      items.push(item);
    }
    item.warehouses!.push({ name: String(warehouse), qty: row.Stock });
  });

  return items;
};

const displayValue = (value: unknown) =>
  value === null || value === undefined || value === "" ? "—" : String(value);

const toNumber = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

const formatQty = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 3 });

// Prices are shown without a currency sign: companies work in different currencies.
const formatPrice = (value: unknown) => {
  const n = toNumber(value);
  return n === null ? displayValue(value) : n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
};

// At most this many left counts as "running low".
const LOW_STOCK = 5;

// Total stock of an item, or null when 1C gave something that is not a number.
const totalStock = (item: PriceItem): number | null => {
  if (!item.warehouses) return toNumber(item.stock);
  const numbers = item.warehouses.map((w) => toNumber(w.qty));
  return numbers.length && numbers.every((n) => n !== null) ? numbers.reduce<number>((s, n) => s + (n ?? 0), 0) : null;
};

const RECENT_KEY = "price_check_recent";
type Recent = { code: string; name: string; price: string; time: number };

const readRecent = (): Recent[] => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
};

const agoText = (time: number) => {
  const min = Math.floor((Date.now() - time) / 60000);
  if (min < 1) return "հենց նոր";
  if (min < 60) return `${min} րոպե առաջ`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} ժամ առաջ` : `${Math.floor(h / 24)} օր առաջ`;
};

const BarcodeGlyph = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M3 5v14M7 5v14M11 5v14M15 5v14M19 5v14" />
  </svg>
);

const ScanFrameGlyph = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
    <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M16 8v8" />
  </svg>
);

const SearchGlyph = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

function StockChip({ total, raw }: { total: number | null; raw: unknown }) {
  if (total === null) {
    return raw === undefined || raw === null || raw === "" ? null : (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600">Մնացորդ՝ {displayValue(raw)}</span>
    );
  }
  const [cls, text] =
    total <= 0
      ? ["bg-red-50 text-red-700", "Չկա պահեստում"]
      : total <= LOW_STOCK
        ? ["bg-amber-50 text-amber-800", `Քիչ է մնացել · ${formatQty(total)}`]
        : ["bg-emerald-50 text-emerald-800", `Առկա է · ${formatQty(total)}`];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${cls}`}>
      <span className="h-2 w-2 rounded-full bg-current" />
      {text}
    </span>
  );
}

function WarehouseList({ warehouses, total }: { warehouses: WarehouseStock[]; total: number | null }) {
  if (warehouses.length === 0) return null;
  const max = Math.max(1, ...warehouses.map((w) => toNumber(w.qty) ?? 0));
  return (
    <div>
      <div className="px-4 pb-2">
        {warehouses.map((w, idx) => {
          const n = toNumber(w.qty);
          return (
            <div key={`${w.name}-${idx}`} className="flex items-center gap-3 border-t border-border py-2.5 text-sm first:border-0">
              <span className="flex-1 break-words text-foreground">{w.name}</span>
              <span className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-muted">
                {n !== null && n > 0 && (
                  <span
                    className={`block h-full rounded-full ${n <= LOW_STOCK ? "bg-amber-500" : "bg-[#0b8a57]"}`}
                    style={{ width: `${Math.max(4, (n / max) * 100)}%` }}
                  />
                )}
              </span>
              <span className={`w-12 shrink-0 text-right font-bold tabular-nums ${n !== null && n <= 0 ? "text-red-700" : "text-foreground"}`}>
                {n === null ? displayValue(w.qty) : formatQty(n)}
              </span>
            </div>
          );
        })}
      </div>
      {warehouses.length > 1 && total !== null && (
        <div className="flex justify-between bg-muted/60 px-4 py-2.5 text-sm font-bold">
          <span>Ընդամենը</span>
          <span className="tabular-nums">{formatQty(total)}</span>
        </div>
      )}
    </div>
  );
}

function PriceCard({ item, code }: { item: PriceItem; code: string }) {
  const total = totalStock(item);
  const none = total !== null && total <= 0;
  const hasSegment = item.segment !== undefined && item.segment !== null && item.segment !== "";
  return (
    <div className="overflow-hidden rounded-3xl bg-card shadow-md">
      <div
        className={`px-5 pb-5 pt-4 text-white ${
          none ? "bg-gradient-to-br from-[#1e293b] to-[#475569]" : "bg-gradient-to-br from-[#023a23] via-[#00613C] to-[#0b8a57]"
        }`}
      >
        <div className="flex items-center gap-1.5 text-xs opacity-75">
          <BarcodeGlyph className="h-3.5 w-3.5" />
          {code}
        </div>
        <div className="mt-1.5 break-words text-[17px] font-bold leading-snug">{displayValue(item.name)}</div>
        <div className="mt-3 text-[44px] font-extrabold leading-none tracking-tight tabular-nums">{formatPrice(item.price)}</div>
      </div>
      <div className="flex flex-wrap gap-1.5 px-4 py-3">
        <StockChip total={total} raw={item.stock} />
        {hasSegment && (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-600">{displayValue(item.segment)}</span>
        )}
      </div>
      {item.warehouses && <WarehouseList warehouses={item.warehouses} total={total} />}
    </div>
  );
}

function NotFound({ code }: { code: string }) {
  return (
    <div className="rounded-3xl border border-red-100 bg-card px-5 py-7 text-center">
      <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-red-700">
        <SearchGlyph className="h-8 w-8" />
      </div>
      <div className="text-[17px] font-bold text-foreground">Ապրանքը չի գտնվել</div>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {code} բարկոդով ապրանք 1C-ում չկա։
        <br />
        Ստուգեք կոդը կամ փորձեք կրկին։
      </p>
    </div>
  );
}

export default function PriceCheckClient() {
  const [canManual, setCanManual] = useState(true);
  const [canManualTextInput, setCanManualTextInput] = useState(true);
  const [tab, setTab] = useState<"manual" | "camera" | "device">("manual");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const storedManual = window.localStorage.getItem(USER_MANUAL_ALLOWED_KEY);
    const storedText =
      window.localStorage.getItem(USER_MANUAL_TEXT_ALLOWED_KEY);
    setCanManual(storedManual !== "false");
    setCanManualTextInput(storedText !== "false");
    if (storedManual === "false") {
      setTab("device");
    }
  }, []);
  const [manualCode, setManualCode] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [searchedCode, setSearchedCode] = useState<string | null>(null);
  // undefined = nothing loaded yet, null = request failed or empty response
  const [result, setResult] = useState<unknown>(undefined);
  const [loading, setLoading] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const zxingControlsRef = useRef<{ stop?: () => void } | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectorRef = useRef<BarcodeDetector | null>(null);
  const [barcode, setBarcode] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const lastScanRef = useRef<{ code: string; time: number } | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const deviceBufferRef = useRef<string>("");
  const deviceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const deviceIdleTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hasBarcode = Boolean(barcode);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [torchOk, setTorchOk] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  useEffect(() => setRecent(readRecent()), []);

  const remember = useCallback((code: string, data: unknown) => {
    const first = toPriceItems(data)[0];
    if (!first) return;
    const entry: Recent = { code, name: displayValue(first.name), price: formatPrice(first.price), time: Date.now() };
    setRecent((prev) => {
      const next = [entry, ...prev.filter((r) => r.code !== code)].slice(0, 5);
      try {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // storage may be unavailable; the list still works for this visit
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!canManual && tab === "manual") setTab("device");
  }, [canManual, tab]);

  const processCode = useCallback(async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) {
      setManualError("Մուտքագրեք բարկոդը");
      return;
    }
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setManualError(null);
    setSearchedCode(code);
    // Keep the searched barcode visible in the input, whatever the source.
    setManualCode(code);
    setResult(undefined);
    setLoading(true);
    try {
      const data = await fetchDeviceReport<unknown>(
        `price-check?barcode=${encodeURIComponent(code)}`,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setResult(data ?? null);
      remember(code, data);
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === "AbortError") return;
      setResult(null);
      setManualError(loadErrorText(err));
      console.error("Price check failed", err);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [remember]);

  useEffect(() => () => requestRef.current?.abort(), []);

  useEffect(() => {
    if (tab === "device" && manualInputRef.current) {
      manualInputRef.current.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (tab !== "device") return;
      e.stopPropagation();
      const key = e.key;
      if (key === "Enter") {
        e.preventDefault();
        const code = deviceBufferRef.current;
        deviceBufferRef.current = "";
        if (deviceTimeoutRef.current) {
          clearTimeout(deviceTimeoutRef.current);
          deviceTimeoutRef.current = null;
        }
        if (deviceIdleTimeoutRef.current) {
          clearTimeout(deviceIdleTimeoutRef.current);
          deviceIdleTimeoutRef.current = null;
        }
        processCode(code);
        return;
      }
      if (key.length === 1) {
        // Mirror the scanner buffer into the input instead of letting keys
        // append to the previous barcode.
        e.preventDefault();
        deviceBufferRef.current += key;
        setManualCode(deviceBufferRef.current);
        if (deviceTimeoutRef.current) clearTimeout(deviceTimeoutRef.current);
        deviceTimeoutRef.current = setTimeout(() => {
          deviceBufferRef.current = "";
        }, 600);
        if (deviceIdleTimeoutRef.current)
          clearTimeout(deviceIdleTimeoutRef.current);
        deviceIdleTimeoutRef.current = setTimeout(() => {
          const buffered = deviceBufferRef.current;
          deviceBufferRef.current = "";
          if (buffered) processCode(buffered);
        }, 900);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (deviceTimeoutRef.current) clearTimeout(deviceTimeoutRef.current);
      if (deviceIdleTimeoutRef.current)
        clearTimeout(deviceIdleTimeoutRef.current);
    };
  }, [tab, processCode]);

  useEffect(() => {
    const handleDetection = (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      const now = Date.now();
      if (
        lastScanRef.current &&
        lastScanRef.current.code === code &&
        now - lastScanRef.current.time < 3000
      ) {
        return;
      }
      lastScanRef.current = { code, time: now };
      if ("vibrate" in navigator) navigator.vibrate(80);
      setBarcode(code);
      setScanError(null);
      processCode(code);
    };

    const startCamera = async () => {
      if (streamRef.current) return;
      const hasDetector =
        typeof window !== "undefined" && "BarcodeDetector" in window;

      const requestStream = async () => {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
          });
        } catch {
          return await navigator.mediaDevices.getUserMedia({ video: true });
        }
      };

      try {
        const stream = await requestStream();
        streamRef.current = stream;
        // The light button is shown only where the phone lets us turn the torch on.
        const track = stream.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
        setTorchOk(Boolean(caps.torch));
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (hasDetector) {
          await startScanDetector(handleDetection);
        } else {
          await startZxing(handleDetection);
        }
      } catch (err) {
        console.error("Camera start failed", err);
        setScanError(
          "Տեսախցիկը չի միանում․ թույլատրեք հասանելիությունը և փորձեք կրկին"
        );
      }
    };

    const startZxing = async (onDetected: (code: string) => void) => {
      if (!videoRef.current) return;
      const reader = new BrowserMultiFormatReader();
      try {
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result, err) => {
            if (result?.getText()) {
              onDetected(result.getText());
            } else if (err && err.name !== "NotFoundException") {
              setScanError("Չհաջողվեց ընթերցել բարկոդը");
            }
          }
        );
        zxingControlsRef.current = controls as unknown as { stop?: () => void };
      } catch {
        setScanError("Բարկոդ ընթերցումը հասանելի չէ այս սարքում");
      }
    };

    const startScanDetector = async (onDetected: (code: string) => void) => {
      if (typeof window === "undefined") return;
      if (!("BarcodeDetector" in window)) {
        return;
      }
      if (!detectorRef.current) {
        detectorRef.current = new BarcodeDetector({
          formats: ["code_128", "ean_13", "ean_8", "qr_code"],
        });
      }
      const scan = async () => {
        if (!videoRef.current || !detectorRef.current) return;
        try {
          const barcodes = await detectorRef.current.detect(videoRef.current);
          if (barcodes.length > 0) {
            const raw = barcodes[0].rawValue ?? "";
            onDetected(raw);
          }
        } catch {
          setScanError("Չհաջողվեց ընթերցել բարկոդը");
        }
        rafRef.current = requestAnimationFrame(scan);
      };
      scan();
    };

    const stopCamera = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (zxingControlsRef.current?.stop) {
        zxingControlsRef.current.stop();
        zxingControlsRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      detectorRef.current = null;
      setBarcode(null);
      setScanError(null);
      setTorchOk(false);
      setTorchOn(false);
      lastScanRef.current = null;
    };

    if (tab === "camera" && cameraActive) {
      startCamera();
    } else {
      stopCamera();
    }

    return stopCamera;
  }, [tab, cameraActive, processCode]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] });
      setTorchOn((v) => !v);
    } catch {
      setTorchOk(false);
    }
  };

  // Back to the start, ready for the next product.
  const scanNext = () => {
    requestRef.current?.abort();
    setSearchedCode(null);
    setResult(undefined);
    setLoading(false);
    setManualCode("");
    setManualError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (tab === "camera") setCameraActive(true);
    else setTimeout(() => manualInputRef.current?.focus(), 0);
  };

  const tabs = [
    ...(canManual ? [{ key: "manual" as const, label: "Ձեռքով", Icon: PlusIcon }] : []),
    { key: "camera" as const, label: "Տեսախցիկ", Icon: CameraIcon },
    { key: "device" as const, label: "Սարք", Icon: ScanIcon },
  ];
  const items = result !== undefined && result !== null ? toPriceItems(result) : [];

  return (
    <AuthGuard section="price_check">
      <div className="App">
        <main className="container mx-auto max-w-xl space-y-3 px-4 py-4 pb-24">
          <div role="tablist" className={`grid gap-1 rounded-2xl bg-muted p-1 ${tabs.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
            {tabs.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition ${
                  tab === key ? "bg-background text-[#00613C] shadow" : "text-muted-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          {canManualTextInput && (
            <div>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  processCode(manualCode);
                  if (tab === "device") {
                    setTimeout(() => manualInputRef.current?.focus(), 0);
                  } else if (canManual) {
                    setTab("manual");
                  }
                }}
              >
                <label
                  className={`flex min-h-[52px] flex-1 items-center gap-2.5 rounded-2xl border-[1.5px] bg-card px-3.5 focus-within:border-[#00613C] ${
                    searchedCode ? "border-[#00613C]" : "border-input"
                  }`}
                >
                  <BarcodeGlyph className={`h-5 w-5 shrink-0 ${searchedCode ? "text-[#00613C]" : "text-muted-foreground"}`} />
                  <input
                    ref={manualInputRef}
                    className="w-full min-w-0 bg-transparent text-base font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground"
                    placeholder={tab === "device" ? "Սկանավորեք բարկոդը" : "Մուտքագրեք բարկոդը"}
                    inputMode={tab === "device" ? "none" : "text"}
                    autoFocus={tab === "device"}
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  aria-label="Գտնել"
                  className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[#00613C] text-white shadow hover:bg-[#03643c]/90"
                >
                  <SearchGlyph className="h-5 w-5" />
                </button>
              </form>
              {manualError && <p className="mt-2 text-sm text-red-600">{manualError}</p>}
            </div>
          )}

          {tab === "camera" && (
            <div>
              <div className="relative h-80 overflow-hidden rounded-3xl bg-[#0b1410]">
                {cameraActive ? (
                  <video ref={videoRef} className="h-full w-full object-cover" playsInline autoPlay muted />
                ) : (
                  <button
                    type="button"
                    onClick={() => setCameraActive(true)}
                    className="flex h-full w-full flex-col items-center justify-center gap-3 text-white"
                  >
                    <span className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#f3df6a]/60 bg-white/10">
                      <CameraIcon className="h-9 w-9 text-[#f3df6a]" />
                    </span>
                    <span className="text-base font-bold">Միացնել տեսախցիկը</span>
                  </button>
                )}
                {cameraActive && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="relative h-36 w-60 -translate-y-3">
                      {["left-0 top-0 border-l-4 border-t-4 rounded-tl-2xl", "right-0 top-0 border-r-4 border-t-4 rounded-tr-2xl", "left-0 bottom-0 border-l-4 border-b-4 rounded-bl-2xl", "right-0 bottom-0 border-r-4 border-b-4 rounded-br-2xl"].map((c) => (
                        <span key={c} className={`absolute h-8 w-8 transition-colors ${hasBarcode ? "border-emerald-400" : "border-[#f3df6a]"} ${c}`} />
                      ))}
                      <span className={`absolute left-3 right-3 top-1/2 h-0.5 ${hasBarcode ? "bg-emerald-400 shadow-[0_0_12px_#34d399]" : "bg-[#f3df6a] shadow-[0_0_12px_#f3df6a]"}`} />
                    </div>
                  </div>
                )}
                {cameraActive && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-3 pt-8 text-center text-sm text-white">
                    {scanError ? <span className="text-red-300">{scanError}</span> : barcode ? `Գտնված բարկոդը՝ ${barcode}` : "Բարկոդը պահեք շրջանակի մեջ"}
                  </div>
                )}
              </div>
              {cameraActive && (
                <div className="mt-2.5 flex gap-2">
                  {torchOk && (
                    <button
                      type="button"
                      onClick={toggleTorch}
                      className={`h-12 flex-1 rounded-2xl border-[1.5px] text-sm font-bold ${torchOn ? "border-[#CFB40B] bg-[#fdf8dc] text-[#7a6500]" : "border-input bg-card text-foreground"}`}
                    >
                      🔦 {torchOn ? "Անջատել լույսը" : "Լույս"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCameraActive(false)}
                    className="h-12 flex-1 rounded-2xl bg-red-50 text-sm font-bold text-red-700"
                  >
                    ■ Անջատել
                  </button>
                </div>
              )}
            </div>
          )}

          {!searchedCode && tab === "device" && (
            <div className="rounded-3xl bg-gradient-to-br from-[#023a23] via-[#00613C] to-[#0b8a57] px-5 py-7 text-center text-white">
              <div className="mx-auto mb-3 flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#f3df6a]/60 bg-white/10">
                <ScanFrameGlyph className="h-12 w-12 text-[#f3df6a]" />
              </div>
              <div className="text-lg font-bold">Պատրաստ է սկանավորման</div>
              <div className="mt-1 text-sm opacity-80">Ուղղեք սկաները ապրանքի բարկոդին</div>
            </div>
          )}

          {searchedCode &&
            (loading ? (
              <div className="overflow-hidden rounded-3xl bg-card shadow-md">
                <div className="space-y-3 bg-gradient-to-br from-[#023a23] via-[#00613C] to-[#0b8a57] px-5 pb-5 pt-4">
                  <div className="h-3 w-1/3 animate-pulse rounded bg-white/25" />
                  <div className="h-4 w-3/4 animate-pulse rounded bg-white/25" />
                  <div className="h-10 w-1/2 animate-pulse rounded bg-white/25" />
                </div>
                <div className="space-y-2 p-4">
                  <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
                </div>
              </div>
            ) : result === undefined || (result === null && manualError) ? null : items.length === 0 ? (
              <NotFound code={searchedCode} />
            ) : (
              items.map((item, idx) => <PriceCard key={idx} item={item} code={searchedCode} />)
            ))}

          {searchedCode && !loading && (
            <button
              type="button"
              onClick={scanNext}
              className="flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-[#00613C] text-[15.5px] font-bold text-white shadow"
            >
              <ScanFrameGlyph className="h-5 w-5 text-[#f3df6a]" />
              Սկանավորել հաջորդը
            </button>
          )}

          {!searchedCode && recent.length > 0 && (
            <section>
              <div className="mb-2 mt-2 px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Վերջին հարցումները</div>
              <div className="overflow-hidden rounded-2xl border bg-card">
                {recent.map((r) => (
                  <button
                    key={r.code}
                    type="button"
                    onClick={() => processCode(r.code)}
                    className="flex w-full items-center justify-between gap-3 border-t border-border px-4 py-3 text-left first:border-0 hover:bg-muted/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-foreground">{r.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {r.code} · {agoText(r.time)}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-bold text-[#00613C] tabular-nums">{r.price}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>
    </AuthGuard>
  );
}
