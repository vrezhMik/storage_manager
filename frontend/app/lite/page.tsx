import dynamic from "next/dynamic";

const LiteClient = dynamic(() => import("./LiteClient"), {
  ssr: false,
});

export default function Page() {
  return <LiteClient />;
}
