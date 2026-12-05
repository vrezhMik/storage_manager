import { errorText } from "../salesShared";

// "ՀԴՄ կտրոններ": receipts printed through the company's electronic cash
// register (e-ՀԴՄ) at the tax service.

export type HdmMode = "off" | "mock" | "test" | "live" | "device";

export type HdmItem = {
  goodName: string;
  goodCode?: string;
  adgCode?: string;
  unit?: string;
  quantity: number;
  price?: number;
  discount?: number;
  discountType?: number;
  receiptProductId?: number;
  emarks?: string[];
};

export type HdmReceipt = {
  id: number;
  type: "SALE" | "RETURN";
  mode: HdmMode;
  status: "OK" | "FAILED";
  receiptId: string | null;
  fiscal: string | null;
  partnerTin: string | null;
  cash: number;
  card: number;
  total: number;
  returnOfId: number | null;
  returnedTotal: number;
  error: string | null;
  user: string | null;
  printedAt: string | null;
  // Only on a single receipt:
  crn?: string | null;
  sn?: string | null;
  tin?: string | null;
  taxpayer?: string | null;
  address?: string | null;
  change?: number;
  qr?: string | null;
  items?: HdmItem[];
  returnOfReceiptId?: string | null;
  emarks?: string[];
  copy?: boolean;
};

export const MODE_NOTICE: Partial<Record<HdmMode, string>> = {
  mock: "Փորձարկման ռեժիմ (mock). կտրոնները ՊԵԿ չեն ուղարկվում և իրական չեն։",
  test: "ՊԵԿ-ի թեստային համակարգ. կտրոնները իրական չեն։",
};

// "e-HDM error 152 PAID_AMOUNT_LESS_THAN_TOTAL: <Armenian text>" -> the Armenian text.
export const hdmError = (err: unknown) => {
  const text = errorText(err);
  if (text.startsWith("e-HDM is not set up")) {
    return "e-ՀԴՄ-ն կարգավորված չէ։ Ադմինկայում (DB entries) ընտրեք e-ՀԴՄ ռեժիմը։";
  }
  if (text.startsWith("The e-HDM service is not reachable")) {
    return "ՊԵԿ-ի e-ՀԴՄ ծառայությունը հասանելի չէ սերվերից։";
  }
  const m = /^e-HDM error (\d+)(?: [A-Z_]+)?: ([\s\S]*)$/.exec(text);
  return m ? `${m[2]} (կոդ ${m[1]})` : text;
};

export const round2 = (n: number) => Math.round((n + (n >= 0 ? 1e-9 : -1e-9)) * 100) / 100;

export const num = (s: string) => {
  const n = Number(String(s).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

// The user's physical cash register (ՀԴՄ) in the shop's network.
export type HdmDevice = { ip: string; port: number };
export type HdmDeviceConfig = HdmDevice & { password: string; cashier: number; pin: string; dep: number };

// Answer codes of a physical register (SRC protocol v0.7).
const DEVICE_CODES: Record<number, string> = {
  101: "ՀԴՄ-ի գաղտնաբառը սխալ է",
  102: "Սեսիայի բանալին սխալ է, փորձեք կրկին",
  103: "Հարցման ձևաչափը սխալ է",
  104: "Հարցման հերթական համարի սխալ, փորձեք կրկին",
  105: "JSON-ի ձևաչափը սխալ է",
  111: "Գանձապահի գաղտնաբառը (PIN) սխալ է",
  112: "Այդ համարով գանձապահ ՀԴՄ-ում չկա",
  113: "Գանձապահը ակտիվ չէ",
  121: "Օգտատերը սխալ է",
  141: "Վերջին կտրոնը չկա",
  143: "Տպիչի սխալ",
  145: "Թուղթը վերջացել է",
  151: "Այդ բաժինը ՀԴՄ-ում չկա",
  152: "Վճարված գումարը քիչ է ընդհանուրից",
  153: "Գումարը գերազանցում է սահմանը",
  155: "ՀԴՄ-ն պետք է համաժամացվի ՊԵԿ-ի հետ",
  159: "Գինը կամ քանակը դրական չէ",
  160: "Զեղչի տոկոսը սխալ է",
  161: "Ապրանքի կոդը սխալ է",
  162: "Ապրանքի անվանումը սխալ է",
  163: "Չափման միավորը դատարկ է",
  164: "Անկանխիկ վճարման սխալ",
  167: "Անկանխիկը մեծ է ընդհանուրից",
  183: "ԱՏԳ ԱԱ կոդը սխալ է",
  192: "ԱՏԳ ԱԱ կոդը պարտադիր է",
  193: "Գնորդի ՀՎՀՀ-ն սխալ է",
  195: "EMark կոդի ձևաչափը սխալ է",
  403: "ՀԴՄ-ն չի թույլատրում այս սարքի IP-ն",
  500: "ՀԴՄ-ի ներքին սխալ",
};

export const hdmDeviceCodeText = (code: number) => `${DEVICE_CODES[code] ?? "ՀԴՄ-ն մերժեց հարցումը"} (կոդ ${code})`;

export const hdmDeviceError = (err: unknown) => {
  const text = errorText(err);
  if (text === "HDM_APP_MISSING") return "Ֆիզիկական ՀԴՄ-ով տպելու համար բացեք տերմինալը Flexit Android հավելվածով (1.3+), նույն ցանցում, որտեղ ՀԴՄ-ն է։";
  if (/ConnectException|SocketTimeoutException|NoRouteToHost|UnknownHost/i.test(text)) {
    return "ՀԴՄ-ն չի պատասխանում։ Ստուգեք, որ հեռախոսը և ՀԴՄ-ն նույն Wi-Fi ցանցում են, և IP-ն ու պորտը ճիշտ են։";
  }
  return text;
};
