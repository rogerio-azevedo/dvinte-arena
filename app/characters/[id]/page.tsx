import { Suspense } from "react";
import { CharacterSheetPage } from "@/components/sheet/CharacterSheetPage";

export default function CharacterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-[#b9a48a]">Abrindo a ficha...</p>}>
      <CharacterLoader params={params} />
    </Suspense>
  );
}

async function CharacterLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CharacterSheetPage id={id} />;
}
