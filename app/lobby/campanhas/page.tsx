import { Suspense } from "react";
import { CampaignDirectory } from "@/components/coop/Directory";

type DirectoryProps = {
  searchParams: Promise<{ criar?: string | string[] }>;
};

async function DirectoryMode({ searchParams }: DirectoryProps) {
  const { criar } = await searchParams;
  return <CampaignDirectory startWithNew={criar === "1"} />;
}

export default function Page(props: DirectoryProps) {
  return (
    <Suspense fallback={<p>Carregando campanhas cooperativas…</p>}>
      <DirectoryMode {...props} />
    </Suspense>
  );
}
