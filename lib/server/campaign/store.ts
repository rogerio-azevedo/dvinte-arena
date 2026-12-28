import { randomInt, randomUUID, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { currentActor } from "@/lib/rules/combat/engine";
import { db } from "@/lib/db/client";
import {
  campaign,
  campaignEvent,
  campaignMember,
  campaignReward,
  campaignSession,
  character,
} from "@/lib/db/schema";
import type { CampaignSettings } from "@/lib/campaign/types";
import { parseCampaignSettings } from "@/lib/campaign/adaptive";
import {
  applyStoryGrimoirePrepSync,
  previewStoryGrimoirePrepSync,
  resolveAuthorizedGrimoireSourceId,
  type GrimoireSyncPreview,
} from "@/lib/campaign/grimoire-sync";
import type { CharacterBuild } from "@/lib/rules/types";
import { ownsCharacter } from "../character-owner";
import {
  lockEconomyTargetsTx,
  lockGlobalCharacterTx,
  type EconomyLockTarget,
} from "../economy-locks";
import { loadUserDiceStyles } from "../dice-styles";
import {createStoryWardReceiptVerifier,executePrivateStoryWardPreparation,hasStoryWardReceipt,hydrateFreshProvenStoryWard,referencedStoryWardEventRevisions,reconcileWardVictoryBoard,settlePrivateStoryWardLifecycle,type CommittedWardCastEvent} from "./companion-poison-ward";
import {
  hydrateLegacyCoopCompanionsTx,
  resolveAuthorizedCompanionForStoryHeroTx,
} from "./companions";
import {
  CampaignError,
  cloneHeroForCoop,
  expireCoopPendingRolls,
  initialSave,
  newHero,
  projectCoopStateForPlayer,
  requireRule,
  restore,
  selectRoster,
  settlements,
  snapshot,
  transition,
  validClass,
  type GameCommand,
  type HeroOwner,
} from "./rules";
import { findExpiredPendingRollIds } from "@/lib/rules/interactive-rolls";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Command =
  | GameCommand
  | { type: "invite" | "revoke"; userId: string; requestId?: string }
  | {
      type: "accept";
      inviteId: string;
      classId?: string;
      characterId?: string;
    }
  | { type: "delegate"; userId: string; cohost: boolean }
  | { type: "open" | "join" | "close" | "pass" }
  | { type: "roster"; userIds: string[] }
  | { type: "sync-grimoire"; expectedSourceRevision: number };

export type CoopHeroChoice =
  | string
  | { classId?: string; characterId?: string };

export type CampaignRequest = {
  campaignId: string;
  sessionId: string | null;
  expectedRevision: number;
  key: string;
  command: Command;
};

function generate(person: HeroOwner, level: number) {
  return newHero(person, level, randomUUID(), randomInt(1, 2147483647));
}

async function cloneOwnedHero(
  tx: Tx,
  actorId: string,
  characterId: string,
  options?: { targetRestEpoch?: number; nowIso?: string },
) {
  const [row] = await tx
    .select()
    .from(character)
    .where(and(eq(character.id, characterId), isNull(character.deletedAt)));
  requireRule(row && ownsCharacter(row.ownerId, actorId), "denied");
  return cloneHeroForCoop(row.build, actorId, randomUUID(), options);
}

function memberKey(id: string, userId: string) {
  return and(
    eq(campaignMember.campaignId, id),
    eq(campaignMember.userId, userId),
  );
}

function validateKey(key: string) {
  requireRule(typeof key === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(key));
}

async function accepted(tx: Tx, id: string) {
  return tx
    .select()
    .from(campaignMember)
    .where(
      and(
        eq(campaignMember.campaignId, id),
        isNotNull(campaignMember.acceptedAt),
      ),
    );
}

async function activeSession(tx: Tx, id: string) {
  const [current] = await tx
    .select()
    .from(campaignSession)
    .where(
      and(eq(campaignSession.campaignId, id), isNull(campaignSession.closedAt)),
    );
  return current;
}

/** Only the DB transaction can supply proof events to restore. No input DTO
 * contains this argument. Ordinary saves perform no extra query. */
async function readStoryWardEvidence(tx:Tx,id:string,raw:unknown,revision:number,pending?:CommittedWardCastEvent) {
  const revisions=referencedStoryWardEventRevisions(raw,id,revision);
  const events:CommittedWardCastEvent[]=revisions.length?await tx.select({campaignId:campaignEvent.campaignId,actorId:campaignEvent.actorId,requestKey:campaignEvent.requestKey,revision:campaignEvent.revision,command:campaignEvent.command})
    .from(campaignEvent).where(and(eq(campaignEvent.campaignId,id),inArray(campaignEvent.revision,revisions))):[];
  // Only this same transaction's verified pending event: the command event
  // is inserted before the transaction commits, alongside its new snapshot.
  if(pending&&pending.campaignId===id&&pending.revision===revision&&revisions.includes(revision)&&!events.some(e=>e.revision===revision))events.push(pending);
  return {campaignId:id,events};
}
async function restoreWithStoryWardEvidence(tx:Tx,id:string,raw:unknown,revision:number,members:HeroOwner[],pending?:CommittedWardCastEvent) {
  const evidence=await readStoryWardEvidence(tx,id,raw,revision,pending);
  return restore(raw,revision,members,createStoryWardReceiptVerifier(evidence));
}

async function previous(
  tx: Tx,
  id: string,
  actorId: string,
  key: string,
  command: Record<string, unknown>,
) {
  const [event] = await tx
    .select()
    .from(campaignEvent)
    .where(
      and(
        eq(campaignEvent.campaignId, id),
        eq(campaignEvent.actorId, actorId),
        eq(campaignEvent.requestKey, key),
      ),
    );
  if (event) requireRule(isDeepStrictEqual(event.command, command), "conflict");
  return event;
}

// actorId must come from the authenticated server context, never from a command.
export async function createCampaign(
  actorId: string,
  key: string,
  choice: CoopHeroChoice,
  settings: CampaignSettings,
  identity?: { title: string; alias: string },
) {
  validateKey(key);
  const classId = typeof choice === "string" ? choice : choice.classId;
  const characterId = typeof choice === "string" ? undefined : choice.characterId;
  requireRule(Boolean(characterId) !== Boolean(classId));
  if (classId) validClass(classId);
  const config = parseCampaignSettings(settings);
  requireRule(config);
  const command = characterId
    ? { type: "create", characterId, settings: config, ...identity }
    : { type: "create", classId, settings: config, ...identity };
  return db.transaction(async (tx) => {
    if (characterId) {
      await lockGlobalCharacterTx(tx, characterId);
    }
    const [already] = await tx
      .select({ id: campaign.id })
      .from(campaign)
      .where(and(eq(campaign.ownerId, actorId), eq(campaign.creationKey, key)));
    if (already) {
      requireRule(await previous(tx, already.id, actorId, key, command), "conflict");
      return already.id;
    }
    const id = randomUUID(),
      now = new Date();
    const nowIso = now.toISOString();
    const hero = characterId
      ? await cloneOwnedHero(tx, actorId, characterId, { targetRestEpoch: 1, nowIso })
      : generate({ userId: actorId, classId: classId!, hero: null }, config.startingLevel);
    const heroClassId = hero.classId;
    const initialCompanion = characterId
      ? await resolveAuthorizedCompanionForStoryHeroTx(tx, {
          userId: actorId,
          sourceCharacterId: characterId,
          storyHero: hero,
          timestamp: nowIso,
        })
      : null;
    const companionSources: Record<string, string> = {
      [hero.id]: characterId ?? "none",
    };
    const [created] = await tx
      .insert(campaign)
      .values({
        id,
        title: identity?.title,
        ownerId: actorId,
        creationKey: key,
        revision: 1,
        snapshot: snapshot(
          initialSave(hero, config, nowIso, {
            allowAnyLevel: Boolean(characterId),
            ...(initialCompanion ? { companions: [initialCompanion] } : {}),
            companionSources,
          }),
        ),
      })
      .onConflictDoNothing({ target: [campaign.ownerId, campaign.creationKey] })
      .returning({ id: campaign.id });
    if (!created) {
      const [existing] = await tx
        .select({ id: campaign.id })
        .from(campaign)
        .where(
          and(eq(campaign.ownerId, actorId), eq(campaign.creationKey, key)),
        );
      requireRule(
        existing && (await previous(tx, existing.id, actorId, key, command)),
        "conflict",
      );
      return existing.id;
    }
    await tx.insert(campaignMember).values({
      campaignId: id,
      userId: actorId,
      alias: identity?.alias,
      acceptedAt: now,
      hero,
      classId: heroClassId,
    });
    await tx.insert(campaignEvent).values({
      campaignId: id,
      revision: 1,
      actorId,
      requestKey: key,
      command,
    });
    return id;
  });
}

// Only the addressed account can recover the invitation. This listing has no snapshot.
export async function myCampaigns(actorId: string) {
  return db
    .select({
      id: campaign.id,
      title: campaign.title,
      joined: sql<boolean>`coalesce(${campaignSession.participants} ? ${actorId},false)`,
      revision: campaign.revision,
      sessionId: campaignSession.id,
      inviteId: campaignMember.inviteId,
      expiresAt: campaignMember.expiresAt,
    })
    .from(campaignMember)
    .innerJoin(campaign, eq(campaign.id, campaignMember.campaignId))
    .leftJoin(
      campaignSession,
      and(
        eq(campaign.id, campaignSession.campaignId),
        isNull(campaignSession.closedAt),
      ),
    )
    .where(
      and(
        eq(campaignMember.userId, actorId),
        sql`(${campaignMember.acceptedAt} is not null or (${campaignMember.inviteId} is not null and ${campaignMember.expiresAt}>now()))`,
      ),
    );
}

export async function readCampaign(actorId: string, id: string) {
  return db.transaction(
    async (tx) => {
      const [row] = await tx
        .select({
          title: campaign.title,
          snapshot: campaign.snapshot,
          revision: campaign.revision,
          ownerId: campaign.ownerId,
        })
        .from(campaign)
        .innerJoin(campaignMember, eq(campaignMember.campaignId, campaign.id))
        .where(
          and(memberKey(id, actorId), isNotNull(campaignMember.acceptedAt)),
        );
      requireRule(row, "denied");
      const session = await activeSession(tx, id);
      requireRule(!session || session.participants.includes(actorId), "denied");
      const members = await accepted(tx, id);
      const diceStyles = await loadUserDiceStyles(
        members.map((m) => m.userId),
        tx,
      );
      const save = await restoreWithStoryWardEvidence(tx,id,row.snapshot,row.revision,members);
      const projected = projectCoopStateForPlayer(save, actorId);
      let grimoireSyncPreview: GrimoireSyncPreview | null = null;
      const myPartyHero = save.party.find((h) => h.ownerId === actorId) ?? null;
      if (myPartyHero) {
        const sourceId = resolveAuthorizedGrimoireSourceId(save, myPartyHero);
        if (sourceId) {
          const [sourceChar] = await tx
            .select({ ownerId: character.ownerId, build: character.build })
            .from(character)
            .where(and(eq(character.id, sourceId), isNull(character.deletedAt)));
          if (sourceChar && ownsCharacter(sourceChar.ownerId, actorId)) {
            try {
              grimoireSyncPreview = previewStoryGrimoirePrepSync(save, {
                heroId: myPartyHero.id,
                sourceBuild: sourceChar.build,
              });
            } catch {
              grimoireSyncPreview = null;
            }
          }
        }
      }
      return {
        id,
        title: row.title,
        you: actorId,
        ownerId: row.ownerId,
        revision: row.revision,
        session: session ?? null,
        members: members.map((m) => ({
          userId: m.userId,
          cohost: m.cohost,
          alias: m.alias,
          classId: m.classId,
          heroName: m.hero?.name ?? null,
          heroLevel: m.hero?.level ?? null,
          ...(diceStyles[m.userId] ? { diceStyle: diceStyles[m.userId] } : {}),
        })),
        reward:
          save.checkpoint?.plan && save.activeCombat?.status === "party_won"
            ? ((
                await tx
                  .select({ xp: campaignReward.xp, loot: campaignReward.loot })
                  .from(campaignReward)
                  .where(
                    and(
                      eq(campaignReward.campaignId, id),
                      eq(campaignReward.userId, actorId),
                      eq(
                        campaignReward.encounterId,
                        save.checkpoint.plan.encounterId,
                      ),
                    ),
                  )
              )[0] ?? null)
            : null,
        hero: members.find((m) => m.userId === actorId)!.hero,
        progress: projected.progress,
        combatVision: projected.combatVision,
        currentActorHidden: projected.currentActorHidden,
        activeLightIds: projected.activeLightIds,
        campVision: projected.campVision,
        campCue: projected.campCue,
        party: save.party,
        grimoireSyncPreview,
        serverNowMs: Date.now(),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

function receipt(sessionId: string | null, revision: number) {
  return { sessionId, revision };
}

export async function expireCoopCampaignRollsIfDue(
  actorId: string,
  id: string,
  privateOptions?: {storyCompanionWardPilot:true},
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(campaign)
      .where(eq(campaign.id, id))
      .for("update");
    if (!row) return false;
    const [member] = await tx
      .select()
      .from(campaignMember)
      .where(and(memberKey(id, actorId), isNotNull(campaignMember.acceptedAt)));
    if (!member) return false;
    const members = await accepted(tx, id);
    const before = await restoreWithStoryWardEvidence(tx,id,row.snapshot,row.revision,members);
    const now = new Date();
    const nowMs = now.getTime();
    const expiredCombatIds = findExpiredPendingRollIds(
      before.activeCombat?.interactiveRolls,
      nowMs,
    );
    const expiredExploreCount =
      (before.exploration?.pendingRolls ?? []).filter(
        (r) => r.status === "pending" && r.deadlineAtMs !== null && nowMs >= r.deadlineAtMs,
      ).length +
      (before.exploration?.pendingTrapRolls ?? []).filter(
        (r) => r.status === "pending" && r.deadlineAtMs !== null && nowMs >= r.deadlineAtMs,
      ).length +
      (before.exploration?.utilitySpells?.pendingRolls ?? []).filter(
        (r) => r.status === "pending" && r.deadlineAtMs !== null && nowMs >= r.deadlineAtMs,
      ).length;
    const expiredNightCombatIds = findExpiredPendingRollIds(
      before.dynamicCamp?.nightCombat?.interactiveRolls,
      now.getTime(),
    );
    const campPending = before.dynamicCamp?.pendingRoll;
    const expiredCampStandalone = Boolean(
      campPending &&
        campPending.status === "pending" &&
        campPending.deadlineAtMs !== null &&
        now.getTime() >= campPending.deadlineAtMs,
    );
    const expiredIds = [
      ...expiredCombatIds,
      ...expiredNightCombatIds,
      ...(expiredCampStandalone && campPending ? [campPending.id] : []),
    ];
    if (expiredIds.length === 0 && expiredExploreCount === 0) return false;
    const pilotEvidence=privateOptions?.storyCompanionWardPilot?await readStoryWardEvidence(tx,id,row.snapshot,row.revision):undefined;
    const exp = expireCoopPendingRolls(before, now.getTime(), now.toISOString(), {
      ...(pilotEvidence?{prepareFreshStoryCombat:(prior,fresh)=>hydrateFreshProvenStoryWard(prior,fresh,pilotEvidence)}:{}),
      interactiveRolls: {
        enabled: true,
        defaultTimeoutMs: 10_000,
        nowMs: now.getTime(),
      },
    });
    if (!exp.changed) return false;
    const resolvedRollCount = expiredIds.length + expiredExploreCount;
    const next = pilotEvidence?reconcileWardVictoryBoard(before,settlePrivateStoryWardLifecycle(before,exp.save,pilotEvidence),pilotEvidence):exp.save;
    for (const entry of settlements(before, next)) {
      await tx.insert(campaignReward).values({ campaignId: id, ...entry });
    }
    for (const hero of next.party) {
      const person = members.find((m) => m.userId === hero.ownerId);
      requireRule(
        person && (!person.hero || person.hero.id === hero.id),
        "incompatible",
      );
      if (!isDeepStrictEqual(person.hero, hero)) {
        await tx
          .update(campaignMember)
          .set({ hero })
          .where(memberKey(id, person.userId));
      }
    }
    const revision = row.revision + 1;
    const candidate = snapshot({ ...next, updatedAt: now.toISOString(), revision });
    const validated = await restoreWithStoryWardEvidence(tx,id,candidate,revision,await accepted(tx,id));
    const state = hasStoryWardReceipt(candidate) ? snapshot(validated) : candidate;
    const session = await activeSession(tx, id);
    await tx
      .update(campaign)
      .set({ snapshot: state, revision, updatedAt: now })
      .where(eq(campaign.id, id));
    await tx.insert(campaignEvent).values({
      campaignId: id,
      actorId,
      revision,
      requestKey: randomUUID(),
      sessionId: session?.id ?? null,
      command: {
        sessionId: session?.id ?? null,
        expectedRevision: row.revision,
        action: { type: "roll-timeout-expire", resolvedRollCount },
      },
    });
    return true;
  });
}

export async function executeCampaign(
  actorId: string,
  request: CampaignRequest,
  /** Internal QA-only option: no API route passes it. Do not expose to input DTO. */
  privateOptions?: {storyCompanionWardPilot:true},
) {
  const {
    campaignId: id,
    sessionId,
    key,
    command: cmd,
    expectedRevision,
  } = request;
  validateKey(key);
  requireRule(Number.isSafeInteger(expectedRevision) && expectedRevision > 0);
  const safeCommand =
    cmd.type === "accept"
      ? {
          type: cmd.type,
          ...(cmd.classId ? { classId: cmd.classId } : {}),
          ...(cmd.characterId ? { characterId: cmd.characterId } : {}),
          digest: createHash("sha256").update(cmd.inviteId).digest("hex"),
        }
      : cmd;
  // JSONB disregards object key order and drops undefined properties.
  const command = JSON.parse(
    JSON.stringify({ sessionId, expectedRevision, action: safeCommand }),
  );
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(campaign)
      .where(eq(campaign.id, id))
      .for("update");
    requireRule(row, "denied");
    const [actor] = await tx
      .select()
      .from(campaignMember)
      .where(memberKey(id, actorId));
    requireRule(
      actor &&
        (actor.acceptedAt ||
          (cmd.type === "accept" && actor.inviteId === cmd.inviteId)),
      "denied",
    );
    const prior = await previous(tx, id, actorId, key, command);
    if (prior) return receipt(prior.sessionId, prior.revision);
    requireRule(row.revision === expectedRevision, "conflict");
    const session = await activeSession(tx, id);
    requireRule((session?.id ?? null) === sessionId, "conflict");
    const members = await accepted(tx, id);
    const before = await restoreWithStoryWardEvidence(tx,id,row.snapshot,row.revision,members);
    const pilotEvidence=privateOptions?.storyCompanionWardPilot?await readStoryWardEvidence(tx,id,row.snapshot,row.revision):undefined;
    const pendingWardEvent:CommittedWardCastEvent|undefined=pilotEvidence?{campaignId:id,actorId,requestKey:key,revision:row.revision+1,command}:undefined;
    if (
      cmd.type === "open" ||
      cmd.type === "start" ||
      cmd.type === "retry" ||
      cmd.type === "roster" ||
      (cmd.type === "accept" && cmd.characterId)
    ) {
      const lockTargets: EconomyLockTarget[] = [];
      if (cmd.type === "accept" && cmd.characterId) {
        lockTargets.push({ kind: "global", characterId: cmd.characterId });
      }
      for (const m of members) {
        if (m.hero?.id) lockTargets.push({ kind: "global", characterId: m.hero.id });
      }
      for (const sourceId of Object.values(before.companionSources ?? {})) {
        if (sourceId && sourceId !== "none") {
          lockTargets.push({ kind: "global", characterId: sourceId });
        }
      }
      await lockEconomyTargetsTx(tx, lockTargets);
    }
    const now = new Date();
    const inActiveCombat =
      before.phase === "combat" && before.activeCombat?.status === "active";
    const safeHydrationCmds = new Set([
      "open",
      "roster",
      "start",
      "retry",
      "advance",
      "chapter",
    ]);
    const hydratedBefore =
      !inActiveCombat && safeHydrationCmds.has(cmd.type)
        ? await hydrateLegacyCoopCompanionsTx(tx, {
            campaignId: id,
            save: before,
            members,
            timestamp: now.toISOString(),
          })
        : before;
    let next = hydratedBefore;
    let settlementBefore=hydratedBefore;
    let eventSession = sessionId;
    const host = row.ownerId === actorId || actor.cohost;
    const present = (userId: string) => session?.participants.includes(userId);
    if (session && cmd.type !== "join" && cmd.type !== "accept")
      requireRule(present(actorId), "denied");
    if ((cmd.type === "invite" || cmd.type === "revoke") && cmd.requestId) {
      requireRule(host, "denied");
      const [pending] = await tx
        .select()
        .from(campaignMember)
        .where(
          and(
            memberKey(id, cmd.userId),
            eq(campaignMember.requestId, cmd.requestId),
            isNull(campaignMember.acceptedAt),
            gt(campaignMember.expiresAt, sql`clock_timestamp()`),
          ),
        );
      requireRule(
        pending && (cmd.type === "revoke" || !pending.inviteId),
        "conflict",
      );
    }
    switch (cmd.type) {
      case "invite": {
        requireRule(host, "denied");
        requireRule(!members.some((m) => m.userId === cmd.userId), "conflict");
        const invitation = {
          inviteId: randomUUID(),
          expiresAt: new Date(now.getTime() + 86400000),
        };
        await tx
          .insert(campaignMember)
          .values({ campaignId: id, userId: cmd.userId, ...invitation })
          .onConflictDoUpdate({
            target: [campaignMember.campaignId, campaignMember.userId],
            set: invitation,
            setWhere: isNull(campaignMember.acceptedAt),
          });
        break;
      }
      case "revoke": {
        requireRule(host, "denied");
        const revoked = await tx
          .delete(campaignMember)
          .where(
            and(memberKey(id, cmd.userId), isNull(campaignMember.acceptedAt)),
          )
          .returning({ id: campaignMember.userId });
        requireRule(revoked.length, "conflict");
        break;
      }
      case "accept": {
        requireRule(Boolean(cmd.characterId) !== Boolean(cmd.classId));
        requireRule(
          !actor.acceptedAt &&
            actor.inviteId &&
            actor.inviteId === cmd.inviteId,
          "denied",
        );
        // Late join somente entre encontros: bloqueado durante combate, checkpoint ou acampamento aberto.
        requireRule(
          !hydratedBefore.dynamicCamp &&
            hydratedBefore.phase !== "combat" &&
            !hydratedBefore.activeCombat &&
            !hydratedBefore.checkpoint,
          "conflict",
        );
        let acceptedClassId: string;
        let acceptedHero: CharacterBuild | null = null;
        if (cmd.characterId) {
          acceptedHero = await cloneOwnedHero(tx, actorId, cmd.characterId, {
            targetRestEpoch: hydratedBefore.journeyClock?.restEpoch ?? 1,
            nowIso: now.toISOString(),
          });
          acceptedClassId = acceptedHero.classId;
        } else {
          validClass(cmd.classId ?? null);
          acceptedClassId = cmd.classId!;
        }
        const joined = await tx
          .update(campaignMember)
          .set({
            acceptedAt: now,
            classId: acceptedClassId,
            ...(acceptedHero ? { hero: acceptedHero } : {}),
            inviteId: null,
            expiresAt: null,
          })
          .where(
            and(
              memberKey(id, actorId),
              gt(campaignMember.expiresAt, sql`clock_timestamp()`),
            ),
          )
          .returning({ id: campaignMember.userId });
        requireRule(joined.length, "denied");
        if (acceptedHero && cmd.characterId) {
          const acceptedCompanion = await resolveAuthorizedCompanionForStoryHeroTx(tx, {
            userId: actorId,
            sourceCharacterId: cmd.characterId,
            storyHero: acceptedHero,
            timestamp: now.toISOString(),
          });
          const nextSources = {
            ...(next.companionSources ?? {}),
            [acceptedHero.id]: cmd.characterId,
          };
          const existingCompanions = (next.companions ?? []).filter(
            (c) => c.ownerEntityId !== acceptedHero!.id,
          );
          const nextCompanions = acceptedCompanion
            ? [...existingCompanions, acceptedCompanion]
            : existingCompanions;
          next = {
            ...next,
            ...(nextCompanions.length > 0 ? { companions: nextCompanions } : {}),
            companionSources: nextSources,
          };
        }
        break;
      }
      case "delegate": {
        requireRule(
          actorId === row.ownerId && cmd.userId !== actorId,
          "denied",
        );
        requireRule(
          members.some((m) => m.userId === cmd.userId) &&
            typeof cmd.cohost === "boolean",
        );
        await tx
          .update(campaignMember)
          .set({ cohost: cmd.cohost })
          .where(memberKey(id, cmd.userId));
        break;
      }
      case "open":
        requireRule(host, "denied");
        requireRule(!session, "conflict");
        eventSession = randomUUID();
        await tx.insert(campaignSession).values({
          id: eventSession,
          campaignId: id,
          openedBy: actorId,
          turnSince: now,
          participants: [actorId],
        });
        break;
      case "join":
        requireRule(session, "conflict");
        if (present(actorId)) return receipt(session.id, row.revision);
        await tx
          .update(campaignSession)
          .set({ participants: [...session.participants, actorId] })
          .where(eq(campaignSession.id, session.id));
        break;
      case "close":
        requireRule(host, "denied");
        requireRule(session, "conflict");
        await tx
          .update(campaignSession)
          .set({ closedAt: now })
          .where(eq(campaignSession.id, session.id));
        break;
      case "pass": {
        requireRule(session && host, "denied");
        const combat = before.activeCombat;
        requireRule(combat?.status === "active", "conflict");
        const unit = combat.pendingAoo
          ? combat.combatants.find((c) => c.id === combat.pendingAoo!.reactorId)
          : currentActor(combat);
        requireRule(unit?.ownerId && unit.ownerId !== actorId, "denied");
        const absent = members.find((m) => m.userId === unit.ownerId);
        requireRule(
          absent &&
            now.getTime() -
              Math.max(
                (session.turnSince ?? session.openedAt).getTime(),
                absent.lastSeenAt?.getTime() ?? 0,
              ) >=
              90000,
          "conflict",
        );
        next = transition(
          before,
          unit.ownerId,
          false,
          {
            type: "act",
            action: {
              type: combat.pendingAoo ? "decline-aoo" : "end-turn",
              actorId: unit.id,
            },
          },
          now.toISOString(),
        );
        break;
      }
      case "roster": {
        requireRule(host && session, "denied");
        const selected = cmd.userIds.map((userId) => {
          const person = members.find((m) => m.userId === userId);
          requireRule(person && present(userId), "denied");
          return person;
        });
        next = selectRoster(hydratedBefore, selected, generate);
        break;
      }
      case "sync-grimoire": {
        requireRule(session, "denied");
        const myHero = hydratedBefore.party.find((h) => h.ownerId === actorId);
        requireRule(myHero, "denied");
        const sourceId = resolveAuthorizedGrimoireSourceId(hydratedBefore, myHero);
        requireRule(sourceId, "denied");
        // Leitura estritamente read-only da ficha global autorizada do próprio jogador; jamais escreve em character/gm_hero.
        const [sourceRow] = await tx
          .select({ ownerId: character.ownerId, build: character.build })
          .from(character)
          .where(and(eq(character.id, sourceId), isNull(character.deletedAt)));
        requireRule(sourceRow && ownsCharacter(sourceRow.ownerId, actorId), "denied");
        const preview = previewStoryGrimoirePrepSync(hydratedBefore, {
          heroId: myHero.id,
          sourceBuild: sourceRow.build,
          expectedSourceRevision: cmd.expectedSourceRevision,
        });
        requireRule(preview.eligibility.allowed, "conflict");
        requireRule(preview.hasApplicableChanges, "conflict");
        const syncResult = applyStoryGrimoirePrepSync(
          hydratedBefore,
          {
            heroId: myHero.id,
            sourceBuild: sourceRow.build,
            expectedSourceRevision: cmd.expectedSourceRevision,
          },
          now.toISOString(),
        );
        requireRule(syncResult.applied, "conflict");
        next = syncResult.save;
        break;
      }
      default:
        requireRule(session, "denied");
        if (cmd.type === "start" || cmd.type === "retry")
          requireRule(
            hydratedBefore.party.every((h) => present(h.ownerId!)),
            "conflict",
          );
        if (cmd.type === "dcamp-confirm" && hydratedBefore.dynamicCamp) {
          // Prontidão de todos os jogadores ativos online; ausentes (>45s) não travam o grupo.
          const readySet = new Set([
            ...hydratedBefore.dynamicCamp.readyUserIds,
            actorId,
          ]);
          const onlineThresholdMs = now.getTime() - 45_000;
          const blockingMember = hydratedBefore.party.find((h) => {
            if (!h.ownerId || h.ownerId === actorId) return false;
            const m = members.find((entry) => entry.userId === h.ownerId);
            const isOnline = Boolean(
              m &&
                present(m.userId) &&
                m.lastSeenAt &&
                m.lastSeenAt.getTime() >= onlineThresholdMs,
            );
            return isOnline && !readySet.has(h.ownerId);
          });
          requireRule(!blockingMember, "conflict");
        }
        try {
          const isExplicitRollResolve =
            cmd.type === "explore-resolve-roll" ||
            cmd.type === "dcamp-resolve-roll" ||
            ((cmd.type === "act" || cmd.type === "dcamp-act") &&
              (cmd.action.type === "resolve-roll" ||
                cmd.action.type === "resolve-rolls-batch"));
          const interactiveRollsConfig = {
            enabled: true as const,
            defaultTimeoutMs: 10_000,
            nowMs: now.getTime(),
          };
          const expiredBeforeCmd = isExplicitRollResolve
            ? hydratedBefore
            : expireCoopPendingRolls(
                hydratedBefore,
                now.getTime(),
                now.toISOString(),
                { interactiveRolls: interactiveRollsConfig, ...(pilotEvidence?{prepareFreshStoryCombat:(prior,fresh)=>hydrateFreshProvenStoryWard(prior,fresh,pilotEvidence)}:{}) },
              ).save;
          const baseForCmd=pilotEvidence?settlePrivateStoryWardLifecycle(hydratedBefore,expiredBeforeCmd,pilotEvidence):expiredBeforeCmd;
          settlementBefore=baseForCmd;
          const onlineThresholdMs = now.getTime() - 45_000;
          const onlineOtherUserIds = hydratedBefore.party
            .map((h) => h.ownerId)
            .filter((uid): uid is string => {
              if (!uid || uid === actorId) return false;
              const m = members.find((entry) => entry.userId === uid);
              return Boolean(
                m &&
                  present(m.userId) &&
                  m.lastSeenAt &&
                  m.lastSeenAt.getTime() >= onlineThresholdMs,
              );
            });
          next = transition(
            baseForCmd,
            actorId,
            host,
            cmd,
            now.toISOString(),
            {
              interactiveRolls: interactiveRollsConfig,
              onlineOtherUserIds,
              requestKey: key,
              ...(pilotEvidence&&pendingWardEvent?{
                prepareFreshStoryCombat:(prior,fresh)=>hydrateFreshProvenStoryWard(prior,fresh,pilotEvidence),
                executeStoryPreparation:(s,action,ts)=>executePrivateStoryWardPreparation(s,action,ts,pendingWardEvent,pilotEvidence),
              }:{}),
            },
          );
          if (cmd.type === "explore-start" && next === baseForCmd) {
            return receipt(session.id, row.revision);
          }
        } catch (error) {
          if (
            error instanceof CampaignError ||
            (cmd.type !== "act" &&
              cmd.type !== "equipment" &&
              cmd.type !== "token" &&
              cmd.type !== "light" &&
              cmd.type !== "explore-start" &&
              cmd.type !== "explore-move" &&
              cmd.type !== "explore-sense" &&
              cmd.type !== "explore-search" &&
              cmd.type !== "explore-interact" &&
              cmd.type !== "explore-check" &&
              cmd.type !== "explore-resolve-roll" &&
              cmd.type !== "explore-apply-outcome" &&
              cmd.type !== "prepare-action" &&
              cmd.type !== "companion-return-validate-legacy" &&
              cmd.type !== "companion-return-coop-consent" &&
              cmd.type !== "companion-return-coop-ready" &&
              cmd.type !== "companion-return-cleric-resurrect" &&
              cmd.type !== "companion-return-temple-service" &&
              cmd.type !== "companion-return-buy-diamond" &&
              cmd.type !== "companion-return-druid-ritual" &&
              cmd.type !== "dcamp-open" &&
              cmd.type !== "dcamp-plan" &&
              cmd.type !== "dcamp-ready" &&
              cmd.type !== "dcamp-confirm" &&
              cmd.type !== "dcamp-watch-check" &&
              cmd.type !== "dcamp-choice" &&
              cmd.type !== "dcamp-resolve-roll" &&
              cmd.type !== "dcamp-act" &&
              cmd.type !== "dcamp-retry" &&
              cmd.type !== "dcamp-accept-defeat" &&
              cmd.type !== "dcamp-resume-rest" &&
              cmd.type !== "dcamp-close" &&
              cmd.type !== "camp-move" &&
              cmd.type !== "camp-stance" &&
              cmd.type !== "camp-light" &&
              cmd.type !== "camp-watch" &&
              cmd.type !== "camp-perceive" &&
              cmd.type !== "camp-ignore-cue" &&
              cmd.type !== "camp-evade")
          )
            throw error;
          throw new CampaignError("invalid");
        }
    }
    if (
      session &&
      (["act", "start", "retry", "pass", "dcamp-act", "dcamp-retry", "dcamp-resolve-roll"].includes(
        cmd.type,
      ) ||
        (cmd.type === "explore-interact" &&
          next.activeCombat?.status === "active" &&
          before.activeCombat?.status !== "active"))
    ) {
      await tx
        .update(campaignSession)
        .set({ turnSince: now })
        .where(eq(campaignSession.id, session.id));
    }
    if (session || cmd.type === "open")
      await tx
        .update(campaignMember)
        .set({ lastSeenAt: now })
        .where(memberKey(id, actorId));
    if(pilotEvidence&&cmd.type!=="prepare-action")next=reconcileWardVictoryBoard(settlementBefore,settlePrivateStoryWardLifecycle(settlementBefore,next,pilotEvidence),pilotEvidence);
    const revision = row.revision + 1;
    if (next !== before) {
      for (const entry of settlements(before, next))
        await tx.insert(campaignReward).values({ campaignId: id, ...entry });
      for (const hero of next.party) {
        const person = members.find((m) => m.userId === hero.ownerId);
        requireRule(
          person && (!person.hero || person.hero.id === hero.id),
          "incompatible",
        );
        if (!isDeepStrictEqual(person.hero, hero))
          await tx
            .update(campaignMember)
            .set({ hero })
            .where(memberKey(id, person.userId));
      }
    }
    const candidate = snapshot(
      next === before
        ? before
        : { ...next, updatedAt: now.toISOString(), revision },
    );
    const validated = await restoreWithStoryWardEvidence(tx,id,candidate,revision,await accepted(tx,id),pendingWardEvent);
    // A newly issued private ward must survive proof validation in this same
    // transaction, or abort instead of consuming a slot with a lost effect.
    if(pendingWardEvent){
      for(const record of candidate.progress.companions??[]){
        const ward=record.storyPoisonWard;
        if(ward?.proof?.eventRevision===revision)requireRule(isDeepStrictEqual(ward,validated.companions?.find(c=>c.id===record.id)?.storyPoisonWard),"incompatible");
      }
    }
    const state = hasStoryWardReceipt(candidate) ? snapshot(validated) : candidate;
    await tx
      .update(campaign)
      .set({ snapshot: state, revision, updatedAt: now })
      .where(eq(campaign.id, id));
    await tx.insert(campaignEvent).values({
      campaignId: id,
      actorId,
      revision,
      requestKey: key,
      sessionId: eventSession,
      command,
    });
    return receipt(eventSession, revision);
  });
}

// Requests do not grant access or invalidate a turn in progress.
export async function requestEntry(actorId: string, id: string, alias: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: campaign.id })
      .from(campaign)
      .where(eq(campaign.id, id))
      .for("update");
    requireRule(row, "denied");
    const [member] = await tx
      .select()
      .from(campaignMember)
      .where(memberKey(id, actorId));
    requireRule(!member?.acceptedAt, "conflict");
    if (member?.expiresAt && member.expiresAt.getTime() > Date.now())
      return { requestId: member.requestId };
    const request = {
      alias,
      requestId: randomUUID(),
      expiresAt: new Date(Date.now() + 86400000),
      inviteId: null,
    };
    await tx
      .insert(campaignMember)
      .values({ campaignId: id, userId: actorId, ...request })
      .onConflictDoUpdate({
        target: [campaignMember.campaignId, campaignMember.userId],
        set: request,
      });
    return { requestId: request.requestId };
  });
}

export async function presence(
  actorId: string,
  id: string,
  sessionId: string | null,
) {
  return db.transaction(async (tx) => {
    // Serialize with pass so a concurrent reconnect cannot be missed.
    const [row] = await tx
      .select({ owner: campaign.ownerId, revision: campaign.revision })
      .from(campaign)
      .where(eq(campaign.id, id))
      .for("update");
    const [member] = await tx
      .select({
        acceptedAt: campaignMember.acceptedAt,
        cohost: campaignMember.cohost,
      })
      .from(campaignMember)
      .where(memberKey(id, actorId));
    requireRule(row && member?.acceptedAt, "denied");
    const session = await activeSession(tx, id);
    requireRule(
      (session?.id ?? null) === sessionId &&
        (!session || session.participants.includes(actorId)),
      "conflict",
    );
    if (session)
      await tx
        .update(campaignMember)
        .set({ lastSeenAt: new Date() })
        .where(memberKey(id, actorId));
    const pending =
      member.cohost || row.owner === actorId
        ? await tx
            .select({
              userId: campaignMember.userId,
              alias: campaignMember.alias,
              requestId: campaignMember.requestId,
              approved: sql<boolean>`${campaignMember.inviteId} is not null`,
            })
            .from(campaignMember)
            .where(
              and(
                eq(campaignMember.campaignId, id),
                isNull(campaignMember.acceptedAt),
                gt(campaignMember.expiresAt, sql`now()`),
              ),
            )
        : [];
    const online = session
      ? (
          await tx
            .select({ userId: campaignMember.userId })
            .from(campaignMember)
            .where(
              and(
                eq(campaignMember.campaignId, id),
                isNotNull(campaignMember.acceptedAt),
                gt(
                  campaignMember.lastSeenAt,
                  sql`now() - interval '45 seconds'`,
                ),
              ),
            )
        )
          .filter((m) => session.participants.includes(m.userId))
          .map((m) => m.userId)
      : [];
    return { pending, online, revision: row.revision };
  });
}
