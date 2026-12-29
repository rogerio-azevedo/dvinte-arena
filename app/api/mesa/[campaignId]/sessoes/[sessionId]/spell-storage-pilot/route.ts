import {assertCampaignUuid,assertEntityUuid,gmApi,parseGmBody} from "@/lib/server/gm-campaign/api";
import {GmCampaignError} from "@/lib/server/gm-campaign/errors";
import {isSpellStoragePilotEnvironmentEnabled,privateSpellStorageEnvelopeSchema} from "@/lib/server/gm-campaign/spell-storage-pilot";
import {executePrivateSpellStorageCommand} from "@/lib/server/gm-campaign/store";
type Context={params:Promise<{campaignId:string;sessionId:string}>};
export function POST(request:Request,ctx:Context){
 return gmApi(request,async({userId})=>{
  const params=await ctx.params,campaignId=assertCampaignUuid(params.campaignId),sessionId=assertEntityUuid(params.sessionId,"Sessão");
  if(!isSpellStoragePilotEnvironmentEnabled(campaignId))throw new GmCampaignError("Piloto indisponível.",404);
  const envelope=await parseGmBody(request,privateSpellStorageEnvelopeSchema);
  return executePrivateSpellStorageCommand(userId,campaignId,sessionId,envelope);
 });
}
