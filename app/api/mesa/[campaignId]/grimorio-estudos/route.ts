import {z} from "zod";
import {GmCampaignError} from "@/lib/server/gm-campaign/errors";
import {isWizardInscriptionEnabled} from "@/lib/server/gm-campaign/wizard-pilot-config";
import {assertEntityUuid,gmApi,parseGmBody} from "@/lib/server/gm-campaign/api";
import {
 executeMesaDowntimeQuote,invalidateStaleMesaDowntimeWindow,prepareMesaDowntimeQuote,setMesaDowntimeApproval,
} from "@/lib/server/gm-campaign/wizard-downtime-store";
import {
 executeMesaInscriptionCommit,prepareMesaInscriptionCommitQuote,readMesaWizardStudiesOverview,
 recordMesaWizardDecipherAttempt,recordMesaWizardStudyCheck,setMesaInscriptionApproval,
} from "@/lib/server/gm-campaign/wizard-inscription-store";
import {
 executeMesaBookReconciliation,executeMesaScrollAttestation,prepareMesaBookReconciliation,prepareMesaScrollAttestation,
 previewMesaWizardInscription,setMesaBookApproval,setMesaScrollAttestationApproval,
} from "@/lib/server/gm-campaign/wizard-spellbook-store";

const id=z.string().min(1).max(180);

const postBodySchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("reconcile_prepare"),heroId:id,layout:z.unknown()}).strict(),
 z.object({action:z.literal("reconcile_approve"),reconciliationId:id,role:z.enum(["owner-book","gm-book"]),confirmationKey:id,choice:z.enum(["attest-existing","withdraw"])}).strict(),
 z.object({action:z.literal("reconcile_execute"),reconciliationId:id}).strict(),
 z.object({action:z.literal("scroll_attest_prepare"),heroId:id,sourceInstanceId:id,spellId:id,arcaneListId:id,circle:z.number().int().min(0).max(9)}).strict(),
 z.object({action:z.literal("scroll_attest_approve"),attestationId:id,role:z.enum(["owner-scroll","gm-scroll"]),confirmationKey:id,choice:z.enum(["attest","withdraw"])}).strict(),
 z.object({action:z.literal("scroll_attest_execute"),attestationId:id}).strict(),
 z.object({action:z.literal("preview_inscription"),heroId:id,sourceInstanceId:id,destinationBookInstanceId:id,spellId:id,allowOpenSession:z.boolean().optional()}).strict(),
 z.object({action:z.literal("decipher_record"),heroId:id,input:z.unknown()}).strict(),
 z.object({action:z.literal("study_check_record"),heroId:id,input:z.unknown()}).strict(),
 z.object({action:z.literal("downtime_prepare"),sessionId:id.nullable(),command:z.unknown()}).strict(),
 z.object({action:z.literal("downtime_approve"),quoteId:id,role:z.enum(["gm-time","owner-time"]),confirmationKey:id,choice:z.enum(["approve","revoke"])}).strict(),
 z.object({action:z.literal("downtime_execute"),quoteId:id}).strict(),
 z.object({action:z.literal("downtime_invalidate_stale"),windowId:id}).strict(),
 z.object({action:z.literal("inscription_prepare"),heroId:id,windowId:id,taskId:id,idempotencyKey:id.optional()}).strict(),
 z.object({action:z.literal("inscription_approve"),inscriptionId:id,role:z.enum(["owner-inscribe","gm-inscribe"]),confirmationKey:id,choice:z.enum(["approve","revoke"])}).strict(),
 z.object({action:z.literal("inscription_execute"),inscriptionId:id}).strict(),
]);

type Context={params:Promise<{campaignId:string}>};

export async function GET(request:Request,ctx:Context){
 return gmApi(request,async identity=>{
  if(!isWizardInscriptionEnabled())throw new GmCampaignError("Estudos do grimório indisponíveis.",404);
  const {campaignId}=await ctx.params;
  const safeCampaignId=assertEntityUuid(campaignId,"Campanha");
  const heroIdParam=new URL(request.url).searchParams.get("heroId");
  const safeHeroId=heroIdParam?assertEntityUuid(heroIdParam,"Herói"):undefined;
  return readMesaWizardStudiesOverview(identity.userId,safeCampaignId,safeHeroId);
 });
}

export async function POST(request:Request,ctx:Context){
 return gmApi(request,async identity=>{
  if(!isWizardInscriptionEnabled())throw new GmCampaignError("Estudos do grimório indisponíveis.",404);
  const {campaignId}=await ctx.params;
  const safeCampaignId=assertEntityUuid(campaignId,"Campanha");
  const body=await parseGmBody(request,postBodySchema);
  switch(body.action){
   case "reconcile_prepare":
    return prepareMesaBookReconciliation(identity.userId,safeCampaignId,assertEntityUuid(body.heroId,"Herói"),body.layout);
   case "reconcile_approve":
    return setMesaBookApproval(identity.userId,safeCampaignId,assertEntityUuid(body.reconciliationId,"Reconciliação"),{
     role:body.role,confirmationKey:body.confirmationKey,choice:body.choice,
    });
   case "reconcile_execute":
    return executeMesaBookReconciliation(identity.userId,safeCampaignId,assertEntityUuid(body.reconciliationId,"Reconciliação"));
   case "scroll_attest_prepare":
    return prepareMesaScrollAttestation(identity.userId,safeCampaignId,assertEntityUuid(body.heroId,"Herói"),{
     sourceInstanceId:body.sourceInstanceId,spellId:body.spellId,arcaneListId:body.arcaneListId,circle:body.circle,
    });
   case "scroll_attest_approve":
    return setMesaScrollAttestationApproval(identity.userId,safeCampaignId,assertEntityUuid(body.attestationId,"Atestado de pergaminho"),{
     role:body.role,confirmationKey:body.confirmationKey,choice:body.choice,
    });
   case "scroll_attest_execute":
    return executeMesaScrollAttestation(identity.userId,safeCampaignId,assertEntityUuid(body.attestationId,"Atestado de pergaminho"));
   case "preview_inscription":
    return previewMesaWizardInscription(identity.userId,safeCampaignId,assertEntityUuid(body.heroId,"Herói"),{
     sourceInstanceId:body.sourceInstanceId,destinationBookInstanceId:body.destinationBookInstanceId,spellId:body.spellId,
    },{allowOpenSession:Boolean(body.allowOpenSession)});
   case "decipher_record":
    return recordMesaWizardDecipherAttempt(identity.userId,safeCampaignId,assertEntityUuid(body.heroId,"Herói"),body.input);
   case "study_check_record":
    return recordMesaWizardStudyCheck(identity.userId,safeCampaignId,assertEntityUuid(body.heroId,"Herói"),body.input);
   case "downtime_prepare":
    return prepareMesaDowntimeQuote(identity.userId,safeCampaignId,body.sessionId?assertEntityUuid(body.sessionId,"Sessão"):null,body.command);
   case "downtime_approve":
    return setMesaDowntimeApproval(identity.userId,safeCampaignId,assertEntityUuid(body.quoteId,"Proposta de downtime"),{
     role:body.role,confirmationKey:body.confirmationKey,choice:body.choice,
    });
   case "downtime_execute":
    return executeMesaDowntimeQuote(identity.userId,safeCampaignId,assertEntityUuid(body.quoteId,"Proposta de downtime"));
   case "downtime_invalidate_stale":
    return invalidateStaleMesaDowntimeWindow(identity.userId,safeCampaignId,assertEntityUuid(body.windowId,"Janela de downtime"));
   case "inscription_prepare":
    return prepareMesaInscriptionCommitQuote(identity.userId,safeCampaignId,assertEntityUuid(body.heroId,"Herói"),{
     windowId:assertEntityUuid(body.windowId,"Janela de downtime"),taskId:body.taskId,
     ...(body.idempotencyKey?{idempotencyKey:body.idempotencyKey}:{}),
    });
   case "inscription_approve":
    return setMesaInscriptionApproval(identity.userId,safeCampaignId,assertEntityUuid(body.inscriptionId,"Proposta de inscrição"),{
     role:body.role,confirmationKey:body.confirmationKey,choice:body.choice,
    });
   case "inscription_execute":
    return executeMesaInscriptionCommit(identity.userId,safeCampaignId,assertEntityUuid(body.inscriptionId,"Proposta de inscrição"));
  }
 });
}
