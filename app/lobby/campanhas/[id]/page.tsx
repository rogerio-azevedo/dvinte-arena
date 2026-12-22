import { Suspense } from "react";
import { Table } from "@/components/coop/Table";
type Props = { params: Promise<{ id: string }> };
async function Load({ params }: Props) {
  const { id } = await params;
  return <Table key={id} id={id} />;
}
export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<p>Abrindo a campanha…</p>}>
      <Load params={params} />
    </Suspense>
  );
}
