"use client";

import { ComponentType, SVGProps, useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthGuard from "../components/AuthGuard";
import { PageHeader } from "../components/PageKit";
import WalletIcon from "../UI/WalletIcon";
import ClockIcon from "../UI/ClockIcon";
import ShoppingCartIcon from "../UI/ShoppingCartIcon";
import WarehouseIcon from "../UI/WarehouseIcon";
import TrendIcon from "../UI/TrendIcon";
import SnowflakeIcon from "../UI/SnowflakeIcon";
import TrophyIcon from "../UI/TrophyIcon";
import UsersIcon from "../UI/UsersIcon";
import DateRangeModal, { DateRange } from "./components/DateRangeModal";
import { abcHref, debtsHref, salesByWarehouseHref, salesHref } from "./links";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
type Group = "sales" | "money" | "stock";

// Reports either ask for a date range first (hrefFor) or pick their own
// filters on the page (href).
type Report = { title: string; hint: string; Icon: Icon; group: Group; tone: string } & (
  | { hrefFor: (range: DateRange) => Route }
  | { href: Route }
);

const REPORTS: Report[] = [
  { title: "Վաճառք ըստ մենեջերների", hint: "Ով որքան վաճառեց", Icon: ShoppingCartIcon, group: "sales", tone: "from-[#023a23] to-[#00613C]", hrefFor: salesHref },
  { title: "Վաճառք ըստ պահեստների", hint: "Խանութների համեմատություն", Icon: WarehouseIcon, group: "sales", tone: "from-[#00613C] to-[#0b8a57]", hrefFor: salesByWarehouseHref },
  { title: "Վաճառքի դինամիկա", hint: "Ամիս առ ամիս, աճ և անկում", Icon: TrendIcon, group: "sales", tone: "from-[#0f766e] to-[#14a39a]", href: "/reports/sales-monthly" },
  { title: "Թոփ ապրանքներ (ABC)", hint: "Ինչն է բերում եկամուտը", Icon: TrophyIcon, group: "sales", tone: "from-[#1e40af] to-[#3b82f6]", hrefFor: abcHref },
  { title: "Պարտքեր", hint: "Ով որքան է պարտք", Icon: WalletIcon, group: "money", tone: "from-[#3730a3] to-[#6366f1]", hrefFor: debtsHref },
  { title: "Ժամկետանց պարտքեր", hint: "Ուշացածները՝ ըստ օրերի", Icon: ClockIcon, group: "money", tone: "from-[#9f1239] to-[#e11d48]", href: "/reports/overdue-debts" },
  { title: "Հաճախորդներ", hint: "Ով գնում է, ով դադարեց", Icon: UsersIcon, group: "money", tone: "from-[#1e293b] to-[#475569]", href: "/reports/customers" },
  { title: "Սառեցված մնացորդ", hint: "Ինչը երկար չի վաճառվում", Icon: SnowflakeIcon, group: "stock", tone: "from-[#0e7490] to-[#22b8cf]", href: "/reports/frozen-stock" },
];

const GROUPS: { key: Group; label: string }[] = [
  { key: "sales", label: "Վաճառք" },
  { key: "money", label: "Պարտքեր և հաճախորդներ" },
  { key: "stock", label: "Պահեստ" },
];

const tileClass =
  "group flex min-h-[104px] flex-col justify-between rounded-2xl bg-gradient-to-br p-4 text-left text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md";

function TileBody({ report }: { report: Report }) {
  return (
    <>
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
        <report.Icon className="h-5 w-5 text-[#f3df6a]" />
      </span>
      <span className="mt-3">
        <span className="block text-[15px] font-bold leading-snug">{report.title}</span>
        <span className="block text-xs opacity-85">{report.hint}</span>
      </span>
    </>
  );
}

export default function ReportsPageClient() {
  const router = useRouter();
  const [modalReport, setModalReport] = useState<Report | null>(null);

  return (
    <AuthGuard section="reports">
      <div className="App">
        <main className="container mx-auto max-w-5xl space-y-4 px-4 py-5 pb-20">
          <PageHeader title="Հաշվետվություններ" subtitle="Ընտրեք հաշվետվությունը" />
          {GROUPS.map((g) => (
            <section key={g.key}>
              <div className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">{g.label}</div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                {REPORTS.filter((r) => r.group === g.key).map((report) =>
                  "href" in report ? (
                    <Link key={report.title} href={report.href} className={`${tileClass} ${report.tone}`}>
                      <TileBody report={report} />
                    </Link>
                  ) : (
                    <button key={report.title} type="button" onClick={() => setModalReport(report)} className={`${tileClass} ${report.tone}`}>
                      <TileBody report={report} />
                    </button>
                  ),
                )}
              </div>
            </section>
          ))}
        </main>
      </div>
      <DateRangeModal
        open={modalReport !== null}
        title={modalReport?.title ?? ""}
        onClose={() => setModalReport(null)}
        onSubmit={(range) => {
          if (!modalReport || !("hrefFor" in modalReport)) return;
          const href = modalReport.hrefFor(range);
          setModalReport(null);
          router.push(href);
        }}
      />
    </AuthGuard>
  );
}
