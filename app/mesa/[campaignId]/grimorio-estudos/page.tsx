import type {Metadata} from "next";
import {Suspense} from "react";
import {notFound} from "next/navigation";
import {isWizardInscriptionEnabled} from "@/lib/server/gm-campaign/wizard-pilot-config";
import {WizardGrimoireStudiesClient} from "@/components/gm-campaign/WizardGrimoireStudiesClient";

export const metadata:Metadata={
 title:"Grimório Físico, Downtime e Inscrição | DVinte",
 description:"Gerenciamento piloto (fail-closed) de volumes físicos de grimório, downtime autorizado de campanha e inscrição arcana SRD 3.5.",
};

async function WizardGrimoireStudiesContent({
 params,
}:{
 params:Promise<{campaignId:string}>;
}){
 const {campaignId}=await params;
 if(!isWizardInscriptionEnabled())notFound();
 return <WizardGrimoireStudiesClient campaignId={campaignId} />;
}

export default function MesaWizardGrimoireStudiesPage({
 params,
}:{
 params:Promise<{campaignId:string}>;
}){
 return (
  <Suspense fallback={<p className="p-8 text-sm text-[#b9a48a]">Carregando estudos e volumes do grimório...</p>}>
   <WizardGrimoireStudiesContent params={params} />
  </Suspense>
 );
}
