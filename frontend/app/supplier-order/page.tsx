import dynamic from "next/dynamic";

const SupplierOrderClient = dynamic(() => import("./SupplierOrderClient"), {
  ssr: false,
});

export default function Page() {
  return <SupplierOrderClient />;
}
