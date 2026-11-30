"use client";

import { ComponentType, ReactNode, SVGProps, useEffect, useMemo, useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ArrowDownToLineIcon from "./UI/ArrowDownToLineIcon";
import ArrowUpFromLineIcon from "./UI/ArrowUpFromLineIcon";
import ChartIcon from "./UI/ChartIcon";
import DashboardIcon from "./UI/DashboardIcon";
import SparklesIcon from "./UI/SparklesIcon";
import ReceiptIcon from "./UI/ReceiptIcon";
import ShoppingCartIcon from "./UI/ShoppingCartIcon";
import StoreIcon from "./UI/StoreIcon";
import TagIcon from "./UI/TagIcon";
import TrendIcon from "./UI/TrendIcon";
import WalletIcon from "./UI/WalletIcon";
import WarehouseIcon from "./UI/WarehouseIcon";
import AuthGuard, { SECTIONS_CHANGED_EVENT } from "./components/AuthGuard";
import TelegramNotifyCard from "./components/TelegramNotifyCard";
import FlexikAvatar from "./components/FlexikAvatar";
import { API_BASE, Section, SectionAccess, authFetch, getUserFirstName, getUserSections } from "./lib/auth";
import { fetchDeviceReport } from "./lib/device";
import type { Dashboard } from "./dashboard/DashboardClient";
import type { RetailPlanData } from "./retail/RetailClient";
import { formatAmount, toNumber } from "./reports/sales/salesData";

type Group = "analysis" | "daily" | "documents";
type Tile = {
  key: string;
  section: Section;
  href: Route;
  label: string;
  hint: string;
  group: Group;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  tone: string;
};

// Cool colours that sit well with the brand green; no orange or yellow tiles.
// Gold is only an accent (the icons on dark tiles).
const TONES = {
  forest: "bg-gradient-to-br from-[#00613C] to-[#0b8a57] text-white",
  teal: "bg-gradient-to-br from-[#0f766e] to-[#14a39a] text-white",
  ocean: "bg-gradient-to-br from-[#1e40af] to-[#3b82f6] text-white",
  indigo: "bg-gradient-to-br from-[#3730a3] to-[#6366f1] text-white",
  slate: "bg-gradient-to-br from-[#1e293b] to-[#475569] text-white",
  deep: "bg-gradient-to-br from-[#023a23] to-[#00613C] text-white",
  light: "bg-card text-foreground border",
};

const TILES: Tile[] = [
  { key: "dashboard", section: "dashboard", href: "/dashboard", label: "Դաշբորդ", hint: "Այսօրվա պատկերը", group: "analysis", Icon: DashboardIcon, tone: TONES.forest },
  { key: "monthly", section: "dashboard", href: "/dashboard/monthly" as Route, label: "Ամսական ամփոփում", hint: "Եզրակացություններ", group: "analysis", Icon: TrendIcon, tone: TONES.teal },
  { key: "cash", section: "dashboard", href: "/dashboard/cash-flow" as Route, label: "Դրամական հոսքեր", hint: "13 շաբաթ առաջ", group: "analysis", Icon: WalletIcon, tone: TONES.ocean },
  { key: "lost", section: "dashboard", href: "/dashboard/lost-sales" as Route, label: "Կորած վաճառքներ", hint: "Ինչ չվաճառվեց", group: "analysis", Icon: WarehouseIcon, tone: TONES.indigo },
  { key: "reports", section: "reports", href: "/reports", label: "Հաշվետվություններ", hint: "Վաճառք, պարտքեր, ABC", group: "analysis", Icon: ChartIcon, tone: TONES.slate },
  { key: "assistant", section: "assistant", href: "/assistant", label: "Flexik օգնական", hint: "Հարցրեք հայերեն", group: "analysis", Icon: SparklesIcon, tone: TONES.deep },
  { key: "price", section: "price_check", href: "/price-check", label: "Գնի հարցում", hint: "Սկանավորեք շտրիխկոդը", group: "daily", Icon: TagIcon, tone: TONES.deep },
  { key: "retail", section: "retail", href: "/retail", label: "Մանրածախ", hint: "Պլան, ապրանքանիշեր", group: "daily", Icon: StoreIcon, tone: TONES.forest },
  { key: "supplier", section: "supplier_order", href: "/supplier-order" as Route, label: "Պատվեր մատակարարին", hint: "Ինչ պատվիրել", group: "daily", Icon: ShoppingCartIcon, tone: TONES.teal },
  { key: "sales", section: "sales", href: "/sales", label: "Վաճառքներ", hint: "Պատվերներ, e-invoicing", group: "daily", Icon: ReceiptIcon, tone: TONES.ocean },
  { key: "in", section: "documents_in", href: "/documents/in", label: "Մուտքեր", hint: "Ընդունում", group: "documents", Icon: ArrowDownToLineIcon, tone: TONES.light },
  { key: "out", section: "documents_out", href: "/documents/out", label: "Ելքեր", hint: "Հավաքում", group: "documents", Icon: ArrowUpFromLineIcon, tone: TONES.light },
];

const GROUP_LABEL: Record<Group, string> = { analysis: "Վերլուծություն", daily: "Ամենօրյա", documents: "Փաստաթղթեր" };
const WEEKDAYS = ["կիրակի", "երկուշաբթի", "երեքշաբթի", "չորեքշաբթի", "հինգշաբթի", "ուրբաթ", "շաբաթ"];
const MONTHS = ["հունվարի", "փետրվարի", "մարտի", "ապրիլի", "մայիսի", "հունիսի", "հուլիսի", "օգոստոսի", "սեպտեմբերի", "հոկտեմբերի", "նոյեմբերի", "դեկտեմբերի"];
const pad = (n: number) => String(n).padStart(2, "0");
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const short = (n: number) =>
  Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} մլն` : formatAmount(n);

type Live = {
  today?: number;
  yesterday?: number | null;
  overdue?: number;
  monthChange?: number | null;
  plan?: { sales: number; plan: number; pct: number; pace: number; store: string | null };
};

function useLive(sections: SectionAccess) {
  const [live, setLive] = useState<Live>({});
  useEffect(() => {
    let cancelled = false;
    const date = todayIso();
    // Only users who see analysis or store plans load numbers; price-check users load nothing.
    if (sections.dashboard) {
      authFetch<Dashboard>(`${API_BASE}/dashboard?date=${date}`)
        .then((d) => {
          if (cancelled || !d) return;
          const days = (d.SalesByDay ?? []).map((x) => ({ day: String(x.Период ?? "").slice(0, 10), sum: toNumber(x.Сумма) }));
          const yesterday = days.length >= 2 ? days[days.length - 2].sum : null;
          const month = toNumber(d.SalesMonth);
          const prev = toNumber(d.SalesPrevMonth);
          const dayOfMonth = new Date().getDate();
          const daysPrev = new Date(new Date().getFullYear(), new Date().getMonth(), 0).getDate();
          // Same pace as last month: compare this month so far with last month's daily average.
          const monthChange = prev > 0 ? ((month / dayOfMonth - prev / daysPrev) / (prev / daysPrev)) * 100 : null;
          setLive((l) => ({ ...l, today: toNumber(d.SalesToday), yesterday, overdue: toNumber(d.DebtsOverdue), monthChange }));
        })
        .catch(() => {});
    }
    if (sections.retail) {
      fetchDeviceReport<RetailPlanData>(`retail-plan?date=${date}`)
        .then((p) => {
          if (cancelled || !p) return;
          const stores = p.Stores ?? [];
          const sales = stores.length ? stores.reduce((s, x) => s + toNumber(x.Продажи), 0) : toNumber(p.Продажи);
          const plan = stores.length ? stores.reduce((s, x) => s + toNumber(x.План), 0) : toNumber(p.План);
          const now = new Date();
          const pace = (now.getDate() / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()) * 100;
          if (plan > 0) setLive((l) => ({ ...l, plan: { sales, plan, pct: (sales / plan) * 100, pace, store: stores.length === 1 ? String(stores[0].Магазин ?? stores[0].Склад ?? "") : null } }));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [sections.dashboard, sections.retail]);
  return live;
}

function Change({ value, invert }: { value: number | null | undefined; invert?: boolean }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const good = invert ? value <= 0 : value >= 0;
  return <span className={good ? "text-emerald-700" : "text-red-700"}>{value >= 0 ? "▲" : "▼"} {Math.abs(value).toFixed(0)}%</span>;
}

function Kpi({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className="flex-1 rounded-2xl bg-card p-3 shadow-sm border">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-bold tabular-nums">{value}</div>
      <div className="text-[11px] font-semibold">{children}</div>
    </div>
  );
}

function TileLink({ tile, big, note }: { tile: Tile; big?: boolean; note?: string }) {
  const { Icon } = tile;
  return (
    <Link
      href={tile.href}
      className={`${tile.tone} group rounded-2xl shadow-sm transition-transform active:scale-[0.98] hover:shadow-md ${
        big ? "flex items-center gap-4 p-5 min-h-[104px]" : "flex flex-col justify-between gap-3 p-3.5 min-h-[92px]"
      }`}
    >
      <span
        className={`inline-flex items-center justify-center rounded-xl ${
          tile.tone === TONES.light ? "bg-primary/10 text-primary" : "bg-white/15 text-[#f3df6a]"
        } ${big ? "h-14 w-14" : "h-9 w-9"}`}
      >
        <Icon className={big ? "h-7 w-7" : "h-5 w-5"} />
      </span>
      <span>
        <span className={`block font-semibold leading-tight ${big ? "text-lg" : "text-sm"}`}>{tile.label}</span>
        <span className={`block text-xs mt-0.5 ${tile.tone === TONES.light ? "text-muted-foreground" : "text-white/85"}`}>{note ?? tile.hint}</span>
      </span>
    </Link>
  );
}

// The Flexik assistant, kept at the top: the question opens the assistant with its answer.
function FlexikCard({ dataQuestions }: { dataQuestions: boolean }) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const quick = dataQuestions
    ? ["Ո՞վ է այս ամիս ամենաշատը վաճառել", "Ժամկետանց պարտքերը ըստ հաճախորդների", "Ո՞ր հաճախորդներն են 30 օր չեն գնել"]
    : ["Ինչպե՞ս ձևակերպել ապրանքի վերադարձը", "Որտե՞ղ տեսնել մնացորդները ըստ պահեստների"];
  const ask = (text: string) => {
    const q = text.trim();
    if (q.length < 3) return;
    router.push(`/assistant?q=${encodeURIComponent(q)}` as Route);
  };
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#023a23] via-[#00613C] to-[#0b8a57] p-4 text-white shadow-sm sm:p-5">
      <div className="pointer-events-none absolute -right-6 -top-6 h-28 w-28 rounded-full bg-[#CFB40B]/20 blur-2xl" />
      <div className="relative flex items-center gap-2.5">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/90 shadow-sm">
          <FlexikAvatar size={46} />
        </span>
        <div>
          <div className="text-base font-bold leading-tight">Բարև, ես Flexik-ն եմ 👋 Ինչո՞վ օգնեմ</div>
          <div className="text-xs opacity-80">{dataQuestions ? "Վաճառք, պարտքեր, հաճախորդներ կամ ինչպես անել 1C-ում" : "Ինչպես անել 1C-ում և տերմինալում"}</div>
        </div>
      </div>
      <form
        className="relative mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={1000}
          placeholder="Գրեք ձեր հարցը հայերեն…"
          className="min-w-0 flex-1 rounded-2xl border-0 bg-white px-4 py-3 text-[15px] text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-[#CFB40B]"
        />
        <button
          type="submit"
          disabled={question.trim().length < 3}
          aria-label="Հարցնել"
          className="flex w-12 shrink-0 items-center justify-center rounded-2xl bg-[#CFB40B] text-lg font-bold text-[#023a23] shadow disabled:opacity-60"
        >
          ➜
        </button>
      </form>
      <div className="relative mt-2.5 flex flex-wrap gap-1.5">
        {quick.map((q) => (
          <button key={q} type="button" onClick={() => ask(q)} className="rounded-full bg-white/15 px-3 py-1.5 text-left text-xs font-medium hover:bg-white/25">
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Բարի առավոտ" : h < 18 ? "Բարի օր" : "Բարի երեկո";
}

export default function HomeClient() {
  const router = useRouter();
  const [sections, setSections] = useState<SectionAccess>(getUserSections);
  const [name, setName] = useState("");

  useEffect(() => {
    setName(getUserFirstName());
    const update = () => {
      setSections(getUserSections());
      setName(getUserFirstName());
    };
    window.addEventListener(SECTIONS_CHANGED_EVENT, update);
    return () => window.removeEventListener(SECTIONS_CHANGED_EVENT, update);
  }, []);

  const tiles = useMemo(() => TILES.filter((t) => sections[t.section]), [sections]);
  const sectionCount = useMemo(() => new Set(tiles.map((t) => t.section)).size, [tiles]);
  const live = useLive(sections);

  // One section only (e.g. the price-check staff): open it straight away.
  useEffect(() => {
    if (sectionCount === 1 && tiles.length === 1) router.replace(tiles[0].href);
  }, [sectionCount, tiles, router]);

  const now = new Date();
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  const dateText = `${WEEKDAYS[now.getDay()][0].toUpperCase()}${WEEKDAYS[now.getDay()].slice(1)}, ${now.getDate()} ${MONTHS[now.getMonth()]}`;

  const notes: Record<string, string | undefined> = {
    dashboard: live.monthChange != null ? `${live.monthChange >= 0 ? "+" : ""}${live.monthChange.toFixed(0)}% ամիսը` : undefined,
    retail: live.plan ? `Պլան՝ ${live.plan.pct.toFixed(0)}%` : undefined,
  };

  const attention: string[] = [];
  if (live.plan && live.plan.pct < live.plan.pace - 5) attention.push(`Պլանից հետ ենք մնում. կատարված է ${live.plan.pct.toFixed(0)}%, իսկ ամսվա այս օրը սպասվում էր ${live.plan.pace.toFixed(0)}%`);
  if (live.today !== undefined && live.yesterday && live.today < live.yesterday * 0.6 && now.getHours() >= 15) attention.push("Այսօրվա վաճառքը զգալիորեն ցածր է երեկվանից");
  if (live.overdue && live.overdue > 0 && live.today !== undefined && live.overdue > (live.today || 1) * 3) attention.push(`Ժամկետանց պարտք՝ ${short(live.overdue)}`);

  const many = sectionCount >= 4;
  // The assistant has its own card at the top.
  const gridTiles = tiles.filter((t) => t.key !== "assistant");

  return (
    <AuthGuard>
      <div className="App">
        <main className="container mx-auto max-w-3xl px-4 py-5 pb-20 space-y-4">
          <div>
            <h2 className="text-2xl font-bold text-foreground">
              {greeting()}{name ? `, ${name}` : ""} 👋
            </h2>
            <p className="text-sm text-muted-foreground">{dateText}{live.plan?.store ? ` · ${live.plan.store}` : ""}</p>
          </div>

          {sections.assistant && <FlexikCard dataQuestions={sections.reports} />}

          {tiles.length === 0 && (
            <div className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">Ձեզ համար հասանելի բաժիններ չկան։ Դիմեք ադմինիստրատորին։</div>
          )}

          {sections.dashboard && live.today !== undefined && (
            <div className="flex gap-2">
              <Kpi label="Այսօր" value={short(live.today)}>
                {live.yesterday ? <><Change value={((live.today - live.yesterday) / live.yesterday) * 100} /> <span className="text-muted-foreground font-normal">երեկվանից</span></> : null}
              </Kpi>
              <Kpi label="Ժամկետանց" value={live.overdue ? short(live.overdue) : "0"} />
            </div>
          )}

          {/* Anyone with the retail section sees the month's plan. */}
          {sections.retail && live.plan && (
            <div className="rounded-2xl border bg-card p-4 shadow-sm">
              <div className="flex justify-between text-sm font-semibold">
                <span>Ամսվա պլան</span>
                <span className={live.plan.pct >= live.plan.pace - 5 ? "text-emerald-700" : "text-red-700"}>
                  {live.plan.pct.toFixed(0)}% · {live.plan.pct >= live.plan.pace - 5 ? "ըստ գրաֆիկի" : "հետ ենք մնում"}
                </span>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-gradient-to-r from-[#00613C] to-[#CFB40B]" style={{ width: `${Math.min(100, live.plan.pct)}%` }} />
              </div>
              <div className="mt-1.5 flex justify-between text-xs text-muted-foreground">
                <span>{short(live.plan.sales)} / {short(live.plan.plan)}</span>
                <span>{daysLeft > 0 ? `${daysLeft} օր մնաց` : "ամսվա վերջին օրն է"}</span>
              </div>
            </div>
          )}

          {attention.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
              <div className="text-sm font-bold text-amber-900">⚠️ Այսօր ուշադրություն դարձրեք</div>
              <ul className="mt-1 space-y-0.5 text-xs text-amber-900">
                {attention.map((a) => <li key={a}>• {a}</li>)}
              </ul>
            </div>
          )}

          {many ? (
            (["analysis", "daily", "documents"] as Group[]).map((g) => {
              const list = gridTiles.filter((t) => t.group === g);
              if (!list.length) return null;
              return (
                <section key={g}>
                  <div className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">{GROUP_LABEL[g]}</div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {list.map((t) => <TileLink key={t.key} tile={t} note={notes[t.key]} />)}
                  </div>
                </section>
              );
            })
          ) : (
            <div className="space-y-3">
              {gridTiles.map((t) => <TileLink key={t.key} tile={t} big note={notes[t.key]} />)}
            </div>
          )}

          <TelegramNotifyCard />
        </main>
      </div>
    </AuthGuard>
  );
}
