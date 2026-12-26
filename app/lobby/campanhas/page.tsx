import { Suspense } from "react";
import { redirect } from "next/navigation";
import { STORY_COOP, STORY_COOP_NEW } from "@/components/campaign/StoryModeHeader";

type DirectoryProps = {
  searchParams: Promise<{ criar?: string | string[] }>;
};

async function DirectoryMode({ searchParams }: DirectoryProps) {
  const { criar } = await searchParams;
  return redirect(criar === "1" ? STORY_COOP_NEW : STORY_COOP);
}

export default function Page(props: DirectoryProps) {
  return (
    <Suspense fallback={<p>Carregando História Cooperativa…</p>}>
      <DirectoryMode {...props} />
    </Suspense>
  );
}
