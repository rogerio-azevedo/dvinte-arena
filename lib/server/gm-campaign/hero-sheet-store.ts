import { isPersonal } from "@/lib/minis/personal";
import { canEquip } from "@/lib/server/personal-tokens";
import { getWildingClaspBindings, reconcileWildingClaspBindings } from "@/lib/rules/wild-shape-equipment";
import {validateSpentPreparationMutation} from "./spent-preparations";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { EconomyLedgerEntry } from "@/lib/data/compendium/schema";
import { db } from "@/lib/db/client";
import { gmCampaign, gmHero, gmMember, gmSession } from "@/lib/db/schema";
import {
  alignmentRestrictionForBuild,
  replaceAlignment,
  type VerifiedPrestigeAlignmentException,
} from "@/lib/game/alignment";
import { summarizeBuild } from "@/lib/game/build-character";
import { replaceFeats, type FeatSelection } from "@/lib/game/feats";
import { isCampaignArtifactInstance } from "@/lib/game/gm-campaign/artifacts";
import { withoutOne } from "@/lib/game/inventory";
import { totalCharacterLevel } from "@/lib/game/multiclass";
import { applyProfileUpdate, type ProfileUpdateInput } from "@/lib/game/profile";
import { replaceToken } from "@/lib/game/token";
import { anyspellDomainEntryId, anyspellSpecForCircle, isAnyspellSpellId } from "@/lib/rules/anyspell";
import { xpForLevel } from "@/lib/rules/character";
import type { CharacterBuild } from "@/lib/rules/types";
import { applyClassLevelCommand, type ClassLevelCommand } from "@/lib/server/classes";
import { lockGmCampaignEconomyTx } from "@/lib/server/economy-locks";
import {
  applyEconomyCommand,
  shopPolicyFromCampaignSettings,
  type EconomyCommand,
} from "@/lib/server/economy";
import { applyGrimoireCommand, type GrimoireCommand } from "@/lib/server/grimoire";
import { reconcileActiveCompanionsVitalsInTx } from "@/lib/server/companions/store";
import { GmCampaignError } from "./errors";
import { resolveVerifiedExceptionsForCampaignHero } from "./prestige-alignment-exception";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function requireCampaignMember(tx: Tx, campaignId: string, userId: string) {
  const [member] = await tx
    .select()
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.status, "active"),
      ),
    );
  if (!member) throw new GmCampaignError("Campanha indisponível.", 404);
  return member;
}

async function assertNoActiveCombat(tx: Tx, campaignId: string) {
  const [combatSession] = await tx
    .select({ id: gmSession.id, activeRunId: gmSession.activeRunId })
    .from(gmSession)
    .where(
      and(
        eq(gmSession.campaignId, campaignId),
        eq(gmSession.phase, "combat"),
      ),
    );
  if (combatSession) {
    throw new GmCampaignError(
      "Não é possível alterar a ficha do herói durante combate ativo. Encerre o combate primeiro.",
      409,
    );
  }
}

async function syncHeroesIntoOpenSessions(
  tx: Tx,
  campaignId: string,
  updatedBuilds: Map<string, CharacterBuild>,
  now: Date,
) {
  if (updatedBuilds.size === 0) return;
  const openSessions = await tx
    .select({ id: gmSession.id, revision: gmSession.revision, scene: gmSession.scene })
    .from(gmSession)
    .where(
      and(
        eq(gmSession.campaignId, campaignId),
        inArray(gmSession.phase, ["scene", "paused"]),
      ),
    )
    .for("update");
  for (const s of openSessions) {
    const hasMatch = s.scene.sceneState.party.some((h) => updatedBuilds.has(h.id));
    if (!hasMatch) continue;
    const nextParty = s.scene.sceneState.party.map((h) => updatedBuilds.get(h.id) ?? h);
    await tx
      .update(gmSession)
      .set({
        scene: {
          ...s.scene,
          sceneState: {
            ...s.scene.sceneState,
            party: nextParty,
          },
        },
        revision: s.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmSession.id, s.id));
  }
}

async function mutateCampaignHero<TExtra = Record<string, never>>(
  userId: string,
  campaignId: string,
  heroId: string | undefined,
  mutator: (ctx: {
    hero: typeof gmHero.$inferSelect;
    camp: typeof gmCampaign.$inferSelect;
    isGm: boolean;
    approvedPrestigeAlignmentExceptions: readonly VerifiedPrestigeAlignmentException[];
  }) => { build: CharacterBuild; extra?: TExtra; syncVitalsOnLevelChange?: boolean },
): Promise<{ character: CharacterBuild; extra?: TExtra }> {
  return db.transaction(async (tx) => {
    await lockGmCampaignEconomyTx(tx, campaignId);
    const member = await requireCampaignMember(tx, campaignId, userId);
    const isGm = member.role === "gm";
    await assertNoActiveCombat(tx, campaignId);

    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId));
    if (!camp || camp.status === "archived") {
      throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
    }

    const [hero] =
      isGm && heroId
        ? await tx
            .select()
            .from(gmHero)
            .where(
              and(
                eq(gmHero.id, heroId),
                eq(gmHero.campaignId, campaignId),
                eq(gmHero.status, "active"),
                isNull(gmHero.archivedAt),
              ),
            )
            .for("update")
        : await tx
            .select()
            .from(gmHero)
            .where(
              and(
                eq(gmHero.campaignId, campaignId),
                eq(gmHero.ownerId, userId),
                eq(gmHero.status, "active"),
                isNull(gmHero.archivedAt),
              ),
            )
            .for("update");

    if (!hero) {
      throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
    }

    const oldMaxHp = summarizeBuild(hero.build).hp;
    const preMutationExceptions = resolveVerifiedExceptionsForCampaignHero({
      settings: camp.settings,
      campaignId,
      ownerUserId: hero.ownerId,
      heroId: hero.id,
      build: hero.build,
    });
    const { build: rawNextBuild, extra, syncVitalsOnLevelChange } = mutator({
      hero,
      camp,
      isGm,
      approvedPrestigeAlignmentExceptions: preMutationExceptions.verified,
    });

    // Mantém o id da ficha de campanha como autoridade 100% isolada de `character`
    const nextBuild: CharacterBuild = {
      ...rawNextBuild,
      id: hero.id,
      ownerId: hero.ownerId,
    };

    // Revalida o requisito de tendência após a mutação usando o hash estrutural relevante da ficha resultante
    // (exige nova aprovação do Mestre caso tenha havido alteração relevante ou revogação).
    const postMutationExceptions = resolveVerifiedExceptionsForCampaignHero({
      settings: camp.settings,
      campaignId,
      ownerUserId: hero.ownerId,
      heroId: hero.id,
      build: nextBuild,
    });
    const postAlignErr = alignmentRestrictionForBuild(nextBuild, nextBuild.alignment, {
      approvedPrestigeAlignmentExceptions: postMutationExceptions.verified,
    });
    if (postAlignErr) {
      throw new GmCampaignError(
        `${postAlignErr} (exige exceção individual ativa do Mestre para esta ficha e revisão na campanha).`,
        422,
        hero.revision,
        "PRESTIGE_ALIGNMENT_EXCEPTION_REQUIRED",
      );
    }

    const nextLevel = totalCharacterLevel(nextBuild);
    const nextSummary = summarizeBuild(nextBuild);
    const now = new Date();
    const nowIso = now.toISOString();

    let nextVitals = hero.vitals;
    if (syncVitalsOnLevelChange || nextSummary.hp !== oldMaxHp) {
      const hpDelta = nextSummary.hp - oldMaxHp;
      const nextCurrentHp = Math.min(
        nextSummary.hp,
        Math.max(1, hero.vitals.currentHp + Math.max(0, hpDelta)),
      );
      nextVitals = {
        ...hero.vitals,
        currentHp: nextCurrentHp,
        maxHpSnapshot: nextSummary.hp,
        updatedAt: nowIso,
      };
    }

    await tx
      .update(gmHero)
      .set({
        name: nextBuild.name,
        classId: nextBuild.classId,
        level: nextLevel,
        build: nextBuild,
        vitals: nextVitals,
        revision: hero.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmHero.id, hero.id));

    await reconcileActiveCompanionsVitalsInTx(tx, {
      ownerContext: "gm_hero",
      ownerEntityId: hero.id,
      ownerBuild: nextBuild,
      now,
    });

    await syncHeroesIntoOpenSessions(tx, campaignId, new Map([[hero.id, nextBuild]]), now);

    return { character: nextBuild, extra };
  });
}

export async function runCampaignHeroShop(
  userId: string,
  campaignId: string,
  command: EconomyCommand,
  heroId?: string,
): Promise<{ character: CharacterBuild; replayed: boolean; ledgerEntry?: EconomyLedgerEntry }> {
  const { character, extra } = await mutateCampaignHero(
    userId,
    campaignId,
    heroId,
    ({ hero, camp }) => {
      const policy = shopPolicyFromCampaignSettings(camp.settings);
      const result = applyEconomyCommand(hero.build, command, policy);
      if (!result.ok) {
        throw new GmCampaignError(result.error, result.status);
      }
      return {
        build: result.build,
        extra: { replayed: result.replayed, ledgerEntry: result.ledgerEntry },
      };
    },
  );
  return {
    character,
    replayed: extra?.replayed ?? false,
    ...(extra?.ledgerEntry ? { ledgerEntry: extra.ledgerEntry } : {}),
  };
}

export async function runCampaignHeroClasses(
  userId: string,
  campaignId: string,
  command: ClassLevelCommand,
  heroId?: string,
): Promise<{ character: CharacterBuild }> {
  const { character } = await mutateCampaignHero(
    userId,
    campaignId,
    heroId,
    ({ hero, isGm, approvedPrestigeAlignmentExceptions }) => {
      if (command.action === "remove-level" && !isGm) {
        throw new GmCampaignError(
          "Apenas o Mestre pode reduzir o nível de um herói da campanha.",
          403,
        );
      }
      if (command.action === "add-level" && !isGm) {
        const nextTotal = totalCharacterLevel(hero.build) + 1;
        const neededXp = xpForLevel(nextTotal);
        const currentXp = hero.build.xp ?? 0;
        if (currentXp < neededXp) {
          throw new GmCampaignError(
            `XP insuficiente para subir ao nível ${nextTotal} (necessário ${neededXp.toLocaleString("pt-BR")} XP; atual ${currentXp.toLocaleString("pt-BR")} XP).`,
            400,
          );
        }
      }
      const result = applyClassLevelCommand(hero.build, command, {
        allowGmRitualApproval: isGm,
        approvedPrestigeAlignmentExceptions,
      });
      if (!result.ok) {
        throw new GmCampaignError(result.error, result.status ?? 400);
      }
      return { build: result.build, syncVitalsOnLevelChange: true };
    },
  );
  return { character };
}

export async function runCampaignHeroGrimoire(
  userId: string,
  campaignId: string,
  command: GrimoireCommand,
  heroId?: string,
): Promise<{ character: CharacterBuild }> {
  const { character } = await mutateCampaignHero(
    userId,
    campaignId,
    heroId,
    ({ hero, isGm }) => {
      if (command.action === "rest" && !isGm) {
        throw new GmCampaignError(
          "Peça descanso longo ao Mestre na mesa para recuperar espaços diários.",
          403,
        );
      }
      if (command.action === "clear-anyspell" && !isGm) {
        throw new GmCampaignError(
          "Em campanha, o preparo arcano via Anyspell só é restaurado no descanso longo ou por intervenção do Mestre.",
          403,
        );
      }
      if (command.action === "prepare-anyspell") {
        // A ficha não controla o relógio da sessão. Use o comando dedicado que
        // valida autoria/etapa e avança exatamente os 15 minutos de exploração.
        throw new GmCampaignError("Prepare Anyspell pela ficha aberta na sessão da campanha para registrar os 15 minutos de preparo.", 400);
      }
      if ((command.action === "unprepare" || command.action === "replace") &&
          (command.domainSlot || command.slotKind === "domain" || isAnyspellSpellId(command.action === "replace" ? command.removeSpellId : command.spellId)) &&
          (command.slotCircle === 3 || command.slotCircle === 6)) {
        const currentAnyspell = Object.values(hero.vitals.anyspellPreparations ?? {}).some(
          (prep) => prep.domainSlotCircle === command.slotCircle && (!command.listId || prep.progressionId === command.listId),
        );
        const spentAnyspell = (hero.vitals.spentPreparedEntryIds ?? []).some((entryId) =>
          entryId === anyspellDomainEntryId(command.listId ?? "cleric", anyspellSpecForCircle(command.slotCircle)!.id),
        );
        if (currentAnyspell || spentAnyspell) {
          throw new GmCampaignError("O espaço de domínio reservado a Anyspell já foi preparado ou gasto hoje. Aguarde o descanso longo.", 409);
        }
      }
      const result = applyGrimoireCommand(hero.build, command, {
        allowGmGrantedSource: isGm,
        spentPreparedEntryIds: hero.vitals.spentPreparedEntryIds,
      });
      if (!result.ok) {
        throw new GmCampaignError(result.error, result.status ?? 400);
      }
      const spentMutation=validateSpentPreparationMutation(hero.build,result.build,hero.vitals.spentPreparedEntryIds);
      if(spentMutation) throw new GmCampaignError(spentMutation,409);
      return { build: result.build };
    },
  );
  return { character };
}

export async function runCampaignHeroFeats(
  userId: string,
  campaignId: string,
  input: FeatSelection,
  heroId?: string,
): Promise<{ character: CharacterBuild }> {
  const { character } = await mutateCampaignHero(userId, campaignId, heroId, ({ hero }) => {
    const result = replaceFeats(hero.build, input);
    if (!result.ok) throw new GmCampaignError(result.error, 400);
    return { build: result.build };
  });
  return { character };
}

export async function runCampaignHeroToken(
  userId: string,
  campaignId: string,
  tokenId: string,
  heroId?: string,
): Promise<{ character: CharacterBuild }> {
  if (isPersonal(tokenId) && !await canEquip(userId, tokenId)) {
    throw new GmCampaignError("Esse token não pertence à sua biblioteca.", 403);
  }
  const { character } = await mutateCampaignHero(userId, campaignId, heroId, ({ hero }) => {
    const result = replaceToken(hero.build, tokenId);
    if (!result.ok) throw new GmCampaignError(result.error, 400);
    return { build: result.build };
  });
  return { character };
}

export async function runCampaignHeroProfile(
  userId: string,
  campaignId: string,
  input: ProfileUpdateInput,
  heroId?: string,
): Promise<{ character: CharacterBuild }> {
  const { character } = await mutateCampaignHero(userId, campaignId, heroId, ({ hero }) => {
    const result = applyProfileUpdate(hero.build, input);
    if (!result.ok) throw new GmCampaignError(result.error, 400);
    return { build: result.build };
  });
  return { character };
}

export async function runCampaignHeroAlignment(
  userId: string,
  campaignId: string,
  alignment: string,
  heroId?: string,
): Promise<{ character: CharacterBuild }> {
  const { character } = await mutateCampaignHero(
    userId,
    campaignId,
    heroId,
    ({ hero, approvedPrestigeAlignmentExceptions }) => {
      const result = replaceAlignment(hero.build, alignment, {
        approvedPrestigeAlignmentExceptions,
      });
      if (!result.ok) throw new GmCampaignError(result.error, 400);
      return { build: result.build };
    },
  );
  return { character };
}

/**
 * Transferência atômica fora de combate de ouro ou itens da mochila entre dois `gm_hero`
 * da mesma campanha (100% isolada de `character` global; artefatos de campanha exigem custódia do GM).
 */
export async function transferCampaignHeroItem(
  userId: string,
  campaignId: string,
  input: {
    targetHeroId: string;
    goldGp?: number;
    itemId?: string;
    instanceId?: string;
  },
): Promise<{ fromBuild: CharacterBuild; toBuild: CharacterBuild; summary: string }> {
  return db.transaction(async (tx) => {
    await lockGmCampaignEconomyTx(tx, campaignId);
    await requireCampaignMember(tx, campaignId, userId);
    await assertNoActiveCombat(tx, campaignId);

    const [sender] = await tx
      .select()
      .from(gmHero)
      .where(
        and(
          eq(gmHero.campaignId, campaignId),
          eq(gmHero.ownerId, userId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      )
      .for("update");
    if (!sender) throw new GmCampaignError("Seu herói não está vinculado à campanha.", 404);
    if (sender.id === input.targetHeroId) {
      throw new GmCampaignError("Selecione outro aliado para transferir.", 400);
    }

    const [receiver] = await tx
      .select()
      .from(gmHero)
      .where(
        and(
          eq(gmHero.id, input.targetHeroId),
          eq(gmHero.campaignId, campaignId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      )
      .for("update");
    if (!receiver) throw new GmCampaignError("Herói destinatário não encontrado na campanha.", 404);

    const fromBuild = structuredClone(sender.build);
    const toBuild = structuredClone(receiver.build);
    const parts: string[] = [];

    if (input.goldGp && input.goldGp > 0) {
      const cp = Math.round(input.goldGp * 100);
      const currentCp = fromBuild.goldCp ?? 0;
      if (currentCp < cp) {
        throw new GmCampaignError("Ouro insuficiente para transferir.", 400);
      }
      fromBuild.goldCp = currentCp - cp;
      toBuild.goldCp = (toBuild.goldCp ?? 0) + cp;
      parts.push(`${input.goldGp} PO`);
    }

    if (input.instanceId) {
      const instances = [...(fromBuild.inventoryInstances ?? [])];
      const idx = instances.findIndex((inst) => inst.instanceId === input.instanceId);
      if (idx < 0) throw new GmCampaignError("Item não encontrado na sua mochila.", 404);
      const moving = instances[idx]!;
      if (getWildingClaspBindings(reconcileWildingClaspBindings(fromBuild)).some((binding) =>
        binding.claspInstanceId === moving.instanceId || binding.targetInstanceId === moving.instanceId,
      )) throw new GmCampaignError("Solte o Fecho Selvagem antes de transferir o item vinculado.", 409);
      if (isCampaignArtifactInstance(moving)) {
        throw new GmCampaignError(
          "Artefatos da campanha devem ser transferidos pelo Mestre na aba de custódia.",
          403,
        );
      }
      instances.splice(idx, 1);
      fromBuild.inventoryInstances = instances;
      if (fromBuild.bag?.includes(moving.itemId)) {
        fromBuild.bag = withoutOne(fromBuild.bag, moving.itemId);
      }
      toBuild.inventoryInstances = [...(toBuild.inventoryInstances ?? []), moving];
      toBuild.bag = [...(toBuild.bag ?? []), moving.itemId];
      parts.push(moving.resolved?.namePt ?? moving.itemId);
    } else if (input.itemId) {
      const bag = fromBuild.bag ?? [];
      if (!bag.includes(input.itemId)) {
        throw new GmCampaignError("Item não encontrado na sua mochila.", 404);
      }
      const matchingInst = (fromBuild.inventoryInstances ?? []).find(
        (inst) => inst.itemId === input.itemId,
      );
      if (matchingInst && getWildingClaspBindings(reconcileWildingClaspBindings(fromBuild)).some((binding) =>
        binding.claspInstanceId === matchingInst.instanceId || binding.targetInstanceId === matchingInst.instanceId,
      )) throw new GmCampaignError("Solte o Fecho Selvagem antes de transferir o item vinculado.", 409);
      if (matchingInst && isCampaignArtifactInstance(matchingInst)) {
        throw new GmCampaignError(
          "Artefatos da campanha devem ser transferidos pelo Mestre na aba de custódia.",
          403,
        );
      }
      fromBuild.bag = withoutOne(bag, input.itemId);
      toBuild.bag = [...(toBuild.bag ?? []), input.itemId];
      if (matchingInst) {
        fromBuild.inventoryInstances = (fromBuild.inventoryInstances ?? []).filter(
          (inst) => inst.instanceId !== matchingInst.instanceId,
        );
        toBuild.inventoryInstances = [...(toBuild.inventoryInstances ?? []), matchingInst];
      }
      parts.push(matchingInst?.resolved?.namePt ?? input.itemId);
    }

    if (parts.length === 0) {
      throw new GmCampaignError("Informe ouro ou um item da mochila para transferir.", 400);
    }

    fromBuild.shopRevision = (fromBuild.shopRevision ?? 0) + 1;
    toBuild.shopRevision = (toBuild.shopRevision ?? 0) + 1;

    const now = new Date();
    await tx
      .update(gmHero)
      .set({ build: fromBuild, revision: sender.revision + 1, updatedAt: now })
      .where(eq(gmHero.id, sender.id));
    await tx
      .update(gmHero)
      .set({ build: toBuild, revision: receiver.revision + 1, updatedAt: now })
      .where(eq(gmHero.id, receiver.id));

    await syncHeroesIntoOpenSessions(
      tx,
      campaignId,
      new Map([
        [sender.id, fromBuild],
        [receiver.id, toBuild],
      ]),
      now,
    );

    return {
      fromBuild,
      toBuild,
      summary: `${sender.name} transferiu ${parts.join(" e ")} para ${receiver.name}.`,
    };
  });
}
