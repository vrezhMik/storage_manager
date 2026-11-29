import dynamic from "next/dynamic";

const MonthlyReportClient = dynamic(() => import("./MonthlyReportClient"), {
  ssr: false,
});

export default function Page() {
  return <MonthlyReportClient />;
}
