import {randomUUID} from "node:crypto";
import {beforeAll,describe,expect,it} from "vitest";
import {DEFAULT_GM_CAMPAIGN_SETTINGS} from "@/lib/game/gm-campaign/types";
import {generateCharacter} from "@/lib/game/generate-character";

const url=process.env.GM_HERO_BINDING_QA_DATABASE_URL?.trim();
describe.skipIf(!url)("Adjudicação de Observar na Mesa GM real",()=>{
  let db:typeof import("@/lib/db/client").db;
  let schema:typeof import("@/lib/db/schema");
  let auth:typeof import("@/lib/auth").auth;
  let store:typeof import("./store");
  beforeAll(async()=>{
    if(!url||!["127.0.0.1","localhost","::1"].includes(new URL(url).hostname)) throw new Error("Use banco local descartável");
    process.env.DATABASE_URL=url;
    process.env.BETTER_AUTH_SECRET="qa-vision-spot-secret-local-2026-32-chars";
    process.env.GM_CAMPAIGN_ENABLED="true";
    db=(await import("@/lib/db/client")).db;schema=await import("@/lib/db/schema");
    auth=(await import("@/lib/auth")).auth;store=await import("./store");
  });
  async function user(name:string){
    return (await auth.api.signUpEmail({body:{email:`${randomUUID()}@dvinte.local`,password:"TesteSpot2026!",name}})).user;
  }
  it("somente mestre marca, eventos ficam privados e detecção/revogação persistem sem alterar combate",async()=>{
    const gm=await user("GM QA spot"), pA=await user("Player A"),pB=await user("Player B");
    const camp=await store.createGmCampaign(gm.id,{title:"QA percepção",description:"QA descartável",alias:"Mestre",
      settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"individual"}});
    await store.updateGmCampaign(gm.id,camp.id,{status:"active"});
    const inv=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:5});
    const heroIds:string[]=[];
    for (const [player,seed] of [[pA,213],[pB,214]] as const) {
      const id=randomUUID(),build={...generateCharacter({classId:"fighter",level:5,seed}),id,ownerId:player.id,name:`Herói QA ${seed}`};
      await db.insert(schema.character).values({id,ownerId:player.id,name:build.name,raceId:build.raceId,classId:build.classId,level:build.level,xp:build.xp??10000,build});
      const binding=await store.acceptGmInvite(player.id,player.name,inv.token,{alias:player.name,characterId:id});
      heroIds.push(binding.heroId!);
    }
    const encounter=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:"QA furtivo",objective:"QA",publicDescription:"",
      mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:10},aiDifficulty:"adventurer",
      units:[{unitId:"qa-spot-enemy",label:"QA ENEMY PRIVATE",source:{kind:"srd",templateId:"wolf"},team:"monsters",position:{x:4,y:3},control:"manual"}],
      partySpawns:[{x:2,y:3},{x:2,y:4}]});
    const published=await store.publishGmEncounter(gm.id,camp.id,encounter.id);
    const session=await store.openGmSession(gm.id,camp.id,{mapPresetId:"camp-night"});
    const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,session.sessionId);
    const view=(uid:string)=>store.readGmSessionSnapshot(uid,camp.id,session.sessionId);
    const command=async(uid:string,cmd:Parameters<typeof store.executeGmSessionCommand>[3]["command"])=>store.executeGmSessionCommand(uid,camp.id,session.sessionId,
      {command:cmd,expectedRevision:(await snap()).revision,idempotencyKey:randomUUID()});
    await command(gm.id,{type:"scene_set_map",mapRef:{kind:"blank",mode:"grid",width:12,height:10}});
    await command(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:2026});
    await command(gm.id,{type:"vision_configure",mode:"individual",enabled:true,ambientLight:"bright"});
    const target=(await snap()).encounter!.combat.combatants.find(c=>c.team==="monsters")!;
    await command(gm.id,{type:"vision_set_stealth",combatantId:target.id,stealthed:true,hideTotal:60});
    const mark={type:"vision_set_spotted",combatantId:target.id,observerId:heroIds[0]!,spotted:true} as const;
    const before=await snap();
    await expect(command(pA.id,mark)).rejects.toThrow("Apenas o mestre");
    expect((await snap()).revision).toBe(before.revision);
    expect(JSON.stringify(await view(pB.id))).not.toContain(target.id);
    await command(gm.id,mark);
    const after=await snap();
    if (after.viewerRole!=="gm") throw new Error("fixture GM inválida");
    expect(after.encounter?.visionState?.stealthedUnits?.[target.id]?.spottedByHeroIds).toContain(heroIds[0]);
    expect(JSON.stringify(after.encounter?.combat)).toBe(JSON.stringify(before.encounter?.combat));
    expect((await view(pA.id)).encounter?.combat.combatants.some(c=>c.id===target.id)).toBe(true);
    const other=await view(pB.id);
    expect(JSON.stringify(other)).not.toContain(target.id);
    expect(JSON.stringify(other.events)).not.toContain("detecção individual");
    expect(after.events.some(e=>e.visibility==="gm-secret"&&e.summary.includes("detecção individual"))).toBe(true);
    await command(gm.id,{...mark,spotted:false});
    expect((await view(pA.id)).encounter?.combat.combatants.some(c=>c.id===target.id)).toBe(false);
  });
});
