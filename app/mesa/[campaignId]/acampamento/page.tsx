import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { assertCampaignUuid } from "@/lib/server/gm-campaign/api";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { isGmCampaignAllowedForUser } from "@/lib/server/gm-campaign/flag";
import { getGmCampaignDetail } from "@/lib/server/gm-campaign/store";
import { CampSceneClient } from "@/components/tabletop/CampSceneClient";

export const viewport: Viewport = { viewportFit: "cover" };
export const metadata: Metadata = {
  title: "Ensaio de Ambientação · Mesa 3D | DVinte",
  description: "Ensaio privado de ambientação, percepção e combate para o Mestre.",
  robots: { index: false, follow: false },
};

export default function CampaignCampScenePage({ params }: { params: Promise<{ campaignId: string }> }) {
  return <Suspense fallback={<p className="p-8 text-[#b9a48a]">Conferindo acesso à mesa...</p>}><CampaignCampScene params={params} /></Suspense>;
}

async function CampaignCampScene({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  const login = await auth.api.getSession({ headers: await headers(), query: { disableCookieCache: true } });
  if (!login) redirect("/entrar");
  if (!isGmCampaignAllowedForUser(login.user.id, login.user.email)) notFound();
  let detail: Awaited<ReturnType<typeof getGmCampaignDetail>>;
  try {
    detail = await getGmCampaignDetail(login.user.id, assertCampaignUuid(campaignId));
  } catch (err) {
    if (err instanceof GmCampaignError && [400, 403, 404].includes(err.status)) notFound();
    throw err;
  }
  if (detail.role !== "gm" || detail.status === "archived") notFound();
  return <CampSceneClient returnHref={`/mesa/${campaignId}`} />;
}
