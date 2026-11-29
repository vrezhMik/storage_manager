import dynamic from "next/dynamic";

const LostSalesClient = dynamic(() => import("./LostSalesClient"), {
  ssr: false,
});

export default function Page() {
  return <LostSalesClient />;
}
