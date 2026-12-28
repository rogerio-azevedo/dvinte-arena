import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { creatureInputSchema } from "@/lib/game/gm-campaign/schemas";
import { resolveLoadout } from "@/lib/data/srd";
import { combatantFromBuild } from "@/lib/game/build-character";
import { budgetCp, ownedIds, spentCp, validatePurchase } from "@/lib/game/shop";

const QA_DB = process.env.SCIMITAR_QA_DATABASE_URL?.trim();
describe.skipIf(!QA_DB)("Mesa NPC classSpec: explicit canonical scimitar", () => {
  test("GM creates Druid, reads exact weapon and attack, Wizard and unauthorized actor cannot create partial rows", async () => {
    if (!QA_DB) throw Error("Missing disposable QA database");
    const url = new URL(QA_DB);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/dvinte_scimitar_qa") {
      throw Error("Use exclusivamente banco local descartável dvinte_scimitar_qa");
    }
    process.env.DATABASE_URL = QA_DB;
    process.env.BETTER_AUTH_SECRET = "qa-scimitar-local-disposable-only-secret";
    process.env.GM_CAMPAIGN_ENABLED = "true";

    const { db } = await import("@/lib/db/client");
    const schema = await import("@/lib/db/schema");
    const { auth } = await import("@/lib/auth");
    const store = await import("./store");

    const user = async (name: string) => (await auth.api.signUpEmail({body:{
      name, email: randomUUID()+"@example.invalid", password: randomUUID()+"QA!"
    }})).user;
    const gm = await user("GM Cimitarra QA"), outsider = await user("Terceiro Cimitarra QA");
    const campaign = await store.createGmCampaign(gm.id,{
      title: "[QA SCIMITAR] "+randomUUID(), description:"Synthetic disposable only", alias:"GM QA"
    });
    const payload = creatureInputSchema.parse({
      name:"Druida Cimitarra QA",kind:"npc-class",teamDefault:"monsters",
      classSpec:{classId:"druid",raceId:"human",level:13,weaponId:"scimitar",armorId:null,shieldId:null,seed:1301}
    });
    const input = {
      name: payload.name, kind: payload.kind, teamDefault: payload.teamDefault, classSpec:payload.classSpec
    };
    const rows=()=>db.select().from(schema.gmCreature).where(eq(schema.gmCreature.campaignId,campaign.id));
    const before=await rows();
    expect(before).toEqual([]);
    await expect(store.createGmCreature(outsider.id,campaign.id,input)).rejects.toThrow();
    expect(await rows()).toEqual(before);
    const created=await store.createGmCreature(gm.id,campaign.id,input);
    expect(created).toMatchObject({name:payload.name,kind:"npc-class",revision:1,build:{level:13,classId:"druid",weaponId:"scimitar"}});
    const after=await rows();
    expect(after).toHaveLength(1);
    const detail=await store.getGmCampaignDetail(gm.id,campaign.id);
    if (!("creatures" in detail) || !detail.creatures) throw Error("GM detail missing creatures");
    const readback=detail.creatures.find(c=>c.id===created.id);
    if(!readback?.build)throw Error("Persisted classSpec build not found");
    const build=readback.build;
    expect(after[0]?.spec.build).toEqual(build);
    expect(build.weaponId).toBe("scimitar");
    expect(validatePurchase(build)).toBeNull();
    expect(build.goldCp).toBe(budgetCp("druid",13)-spentCp(ownedIds(build)));
    expect(resolveLoadout(build).weapon).toMatchObject({id:"scimitar",price:15,damageMedium:"1d6",damageSmall:"1d4",damageType:"slashing",critRange:18,critMultiplier:2});
    expect(combatantFromBuild(build,{x:4,y:4}).attacks[0]).toMatchObject({damageType:"slashing",critRange:18,critMultiplier:2});
    const wizard=creatureInputSchema.parse({...payload,name:"Mago Cimitarra QA",classSpec:{...payload.classSpec,classId:"wizard"}});
    await expect(store.createGmCreature(gm.id,campaign.id,{
      name:wizard.name,kind:wizard.kind,teamDefault:wizard.teamDefault,classSpec:wizard.classSpec
    })).rejects.toThrow(/profici.ncia/i);
    expect(await rows()).toEqual(after);
  },60_000);
});
