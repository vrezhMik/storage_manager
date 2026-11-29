import dynamic from "next/dynamic";

const CashFlowClient = dynamic(() => import("./CashFlowClient"), {
  ssr: false,
});

export default function Page() {
  return <CashFlowClient />;
}
