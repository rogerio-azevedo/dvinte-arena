import { CharacterSheetPage } from "@/components/sheet/CharacterSheetPage";

export default async function CharacterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CharacterSheetPage id={id} />;
}
