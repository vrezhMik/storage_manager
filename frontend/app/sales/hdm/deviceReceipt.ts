import { hdmDevice } from "../../lib/device";
import { HdmDeviceConfig, hdmDeviceCodeText, hdmDeviceError } from "./hdmShared";

// A sale receipt printed on the physical cash register (ՀԴՄ) by the Android
// app: the rows as the terminal keeps them and the register's request body.

export type DeviceLine = {
  goodName: string;
  goodCode?: string;
  adgCode: string;
  unit: string;
  quantity: number;
  price: number;
  discount?: number; // percent
  emarks?: string[];
};

export const APP_MISSING = hdmDeviceError(new Error("HDM_APP_MISSING"));

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

// receiptEmarks: eMark codes scanned for the whole receipt (the register takes one list).
export function buildDeviceReceipt(lines: DeviceLine[], cfg: HdmDeviceConfig, cash: number, card: number, partnerTin: string | null, receiptEmarks: string[] = []) {
  const stored = lines.map((l) => ({
    adgCode: l.adgCode,
    dep: cfg.dep,
    goodCode: (l.goodCode || "").trim() || l.adgCode,
    goodName: l.goodName.trim().slice(0, 50),
    quantity: r3(l.quantity),
    unit: l.unit.trim(),
    price: r2(l.price),
    ...(l.discount && l.discount > 0 ? { discount: r2(l.discount), discountType: 1 } : {}),
    ...(l.emarks && l.emarks.length > 0 ? { emarks: l.emarks } : {}),
  }));
  const emarks = [...lines.flatMap((l) => l.emarks ?? []), ...receiptEmarks];
  const body = {
    paidAmount: r2(cash),
    paidAmountCard: r2(card),
    partialAmount: 0,
    prePaymentAmount: 0,
    mode: 2,
    partnerTin: partnerTin || null,
    // A card payment made on a separate bank terminal.
    useExtPOS: true,
    ...(emarks.length > 0 ? { eMarks: emarks } : {}),
    items: stored.map((s) => ({
      dep: s.dep,
      qty: s.quantity,
      price: s.price,
      productCode: s.goodCode.slice(0, 50),
      productName: s.goodName,
      unit: s.unit,
      adgCode: s.adgCode,
      ...("discount" in s ? { discount: s.discount, discountType: 1 } : {}),
    })),
  };
  return { stored, body };
}

/**
 * Prints on the register. Returns the register's result, or the failure text
 * (null result). Throws APP_MISSING outside the Android app.
 */
export async function printOnDevice(cfg: HdmDeviceConfig, body: Record<string, unknown>): Promise<{ result: Record<string, unknown> | null; failure: string | null }> {
  try {
    const res = await hdmDevice({ action: "print", ip: cfg.ip, port: cfg.port, password: cfg.password, cashier: cfg.cashier, pin: cfg.pin, body });
    if (res.code === 200) return { result: JSON.parse(res.body || "{}"), failure: null };
    return { result: null, failure: hdmDeviceCodeText(res.code) };
  } catch (err) {
    const failure = hdmDeviceError(err);
    if (failure === APP_MISSING) throw new Error(APP_MISSING);
    return { result: null, failure };
  }
}

/** Operators and departments of the register, as a one-line text. */
export async function checkDevice(cfg: HdmDeviceConfig): Promise<{ ok: boolean; text: string }> {
  try {
    const res = await hdmDevice({ action: "check", ip: cfg.ip, port: cfg.port, password: cfg.password });
    if (res.code !== 200) return { ok: false, text: hdmDeviceCodeText(res.code) };
    const info = JSON.parse(res.body || "{}") as { c?: { id: number; name: string }[]; d?: { id: number; name: string }[] };
    const cashiers = (info.c ?? []).map((c) => `${c.id} ${c.name}`).join(", ");
    const deps = (info.d ?? []).map((d) => `${d.id} ${d.name}`).join(", ");
    return { ok: true, text: `Կապը կա։ Գանձապահներ՝ ${cashiers || "—"}։ Բաժիններ՝ ${deps || "—"}։` };
  } catch (err) {
    return { ok: false, text: hdmDeviceError(err) };
  }
}

/** One session operation on the register (Flexit app 1.4+): {result} or {failure}. */
export async function callOnDevice(cfg: HdmDeviceConfig, operation: number, body: Record<string, unknown>): Promise<{ result: Record<string, unknown> | null; failure: string | null; code?: number }> {
  try {
    const res = await hdmDevice({ action: "call", operation, ip: cfg.ip, port: cfg.port, password: cfg.password, cashier: cfg.cashier, pin: cfg.pin, body });
    if (res.code === 200) return { result: JSON.parse(res.body || "{}"), failure: null, code: 200 };
    return { result: null, failure: hdmDeviceCodeText(res.code), code: res.code };
  } catch (err) {
    const failure = hdmDeviceError(err);
    if (failure === APP_MISSING) throw new Error(APP_MISSING);
    return { result: null, failure };
  }
}

export type ReturnRow = { index: number; quantity: number; full: boolean };

/**
 * A return receipt (operation 6) for some rows of a printed sale receipt.
 * The rows' ids on the register (rpid) come from operation 10; if the
 * register does not answer it, the row's position is used. A return of
 * every row in full sends no row list.
 */
export async function returnOnDevice(
  cfg: HdmDeviceConfig,
  sale: { crn: string | null; receiptId: string | null; rows: number },
  rows: ReturnRow[],
  cash: number,
  card: number,
  emarks: string[],
): Promise<{ result: Record<string, unknown> | null; failure: string | null }> {
  const receiptId = String(sale.receiptId ?? "");
  const crn = sale.crn ?? "";

  let rpids: (number | undefined)[] = [];
  const info = await callOnDevice(cfg, 10, { receiptId, crn });
  if (info.result) {
    const list = ((info.result.totals ?? info.result.items ?? []) as Record<string, unknown>[]) || [];
    rpids = list.map((r) => (typeof r.rpid === "number" ? r.rpid : typeof r.receiptProductId === "number" ? r.receiptProductId : undefined));
  }

  const whole = rows.length === sale.rows && rows.every((r) => r.full);
  const body = (ticket: string | number) => ({
    crn,
    returnTicketId: ticket,
    cashAmountForReturn: r2(cash),
    cardAmountForReturn: r2(card),
    ...(emarks.length > 0 ? { eMarks: emarks } : {}),
    ...(whole ? {} : { returnItemList: rows.map((r) => ({ rpid: rpids[r.index] ?? r.index, quantity: r3(r.quantity) })) }),
  });

  // The spec types the receipt number as a number, its example sends a string: try both.
  const asNumber = /^\d+$/.test(receiptId) ? Number(receiptId) : receiptId;
  const first = await callOnDevice(cfg, 6, body(asNumber));
  if (first.result || typeof asNumber === "string" || ![105, 157, 400].includes(first.code ?? 0)) return first;
  return callOnDevice(cfg, 6, body(receiptId));
}
