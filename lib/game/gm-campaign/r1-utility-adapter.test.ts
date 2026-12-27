import { describe, expect, test } from "vitest";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { startCombat } from "@/lib/rules/combat/engine";
import { CELL_VISION_CODE, type ViewerVisionProjection } from "@/lib/rules/vision";
import {
  dispatchR1UtilityProposal,
  type DetectMagicResult,
  type R1CasterContext,
  type ReadMagicEvaluateResult,
  type ReadMagicStartResult,
} from "@/lib/rules/spells/r1-utility";
import type { GmScene } from "./prep";
import {
  buildGmSealedDetectMagicSlice,
  buildGmSealedInscriptionFromOwnedItem,
  buildGmSealedInscriptionFromSceneClue,
  projectGmUtilityEnvelopeForViewer,
} from "./r1-utility-adapter";

function makeVisionProjection(width: number, height: number, cellOverrides: Record<string, number>): ViewerVisionProjection {
  const cells = new Array<0 | 1 | 2 | 3 | 4>(width * height).fill(CELL_VISION_CODE.unexplored);
  for (const [key, code] of Object.entries(cellOverrides)) {
    const [x, y] = key.split(",").map(Number);
    cells[y! * width + x!] = code as 0 | 1 | 2 | 3 | 4;
  }
  return {
    enabled: true,
    mode: "individual",
    ambientLight: "dim",
    width,
    height,
    cells,
    visibleLightSources: [],
    observerSummary: { heroId: "hero-a", heroName: "Clérigo Sintético", badges: [] },
  };
}

function makeCaster(overrides: Partial<R1CasterContext> = {}): R1CasterContext {
  return {
    casterId: "hero-a",
    casterName: "Clérigo Sintético",
    casterClassList: "cleric",
    castingOrigin: "prepared",
    casterLevel: 13,
    spellcastingAbilityMod: 5,
    preparedOccurrenceId: "cleric:0:0",
    preparedSpellId: "detect-magic",
    preparedCircle: 0,
    hasSpellSlotAvailable: true,
    components: {
      canSpeak: true,
      canGesture: true,
      hasCrystalOrMineralPrismFocus: true,
    },
    skills: {
      spellcraftRanks: 12,
      spellcraftBonus: 14,
      wisdomCheckBonus: 5,
    },
    position: { x: 2, y: 2, elevationFeet: 0 },
    ...overrides,
  };
}

describe("Adaptador isolado Mesa GM + Cloud of War + AMF (R1 utility)", () => {
  test("Detectar Magia respeita Cloud of War, segredos GM, inventário alheio, AMF e separa DTO GM vs dono vs outro jogador", () => {
    const vision = makeVisionProjection(10, 10, {
      "2,2": CELL_VISION_CODE["visible-bright"],
      "5,2": CELL_VISION_CODE["visible-bright"], // aura visível
      "4,3": CELL_VISION_CODE.explored, // atrás de porta fina de madeira (explorada, sem LoS)
      "8,2": CELL_VISION_CODE["visible-bright"], // suprimida por AMF (distante 15 pés do altar em 5,2)
      // "7,2" permanece unexplored (0) -> Cloud of War!
    });

    // CombatState apenas leitura com Campo Antimagia centrado em (8,2)
    const amfSource = makeCombatant({
      id: "hidden-amf-bearer",
      name: "PORTADOR SECRETO AMF",
      team: "monsters",
      kind: "monster",
      position: { x: 8, y: 2 },
      hp: 60,
      bab: 8,
      abilities: { str: 12, dex: 10, con: 14, int: 14, wis: 14, cha: 10 },
      attacks: [],
    });
    const casterUnit = makeCombatant({
      id: "hero-a",
      name: "Clérigo Sintético",
      team: "party",
      kind: "pc",
      position: { x: 2, y: 2 },
      hp: 80,
      bab: 9,
      abilities: { str: 14, dex: 10, con: 14, int: 12, wis: 20, cha: 12 },
      attacks: [],
    });
    const combat = startCombat({
      seed: 99,
      party: [casterUnit],
      monsters: [amfSource],
      map: { width: 10, height: 10, walls: [] },
    });
    combat.combatants.find((c) => c.id === "hidden-amf-bearer")!.activeEffects = [
      {
        id: "amf-secret",
        effectSpecId: "spell:antimagic-field",
        antimagicFieldRadiusFeet: 5,
        remainingRounds: 10,
        appliedRound: 1,
        conditions: [],
      },
    ];
    const effectsBefore = JSON.stringify(combat.combatants.map((c) => c.activeEffects));

    const { authorizedSlice, casterSuppressedByAntimagic } = buildGmSealedDetectMagicSlice({
      contextVersion: 1,
      hostRevision: 4,
      spatialMode: "grid-cone",
      casterPosition: { x: 2, y: 2, elevationFeet: 0 },
      visionProjection: vision,
      combatStateForAmf: combat,
      auras: [
        {
          candidateId: "gm-visible-altar",
          position: { x: 5, y: 2, elevationFeet: 0 },
          hasLineOfEffect: true,
          inLineOfSight: true,
          authorizedLocationLabelPt: "Altar iluminado (4,5 m)",
          source: {
            kind: "functioning-spell",
            spellLevel: 4,
            school: "evocation",
            gmLabelPt: "Altar consagrado da sala",
          },
        },
        {
          candidateId: "gm-wood-door-relic",
          position: { x: 4, y: 3, elevationFeet: 0 },
          hasLineOfEffect: true,
          inLineOfSight: false,
          behindThinBarrier: true,
          barriers: [{ id: "door", material: "wood", thicknessInches: 2 }],
          authorizedLocationLabelPt: "Atrás da porta de madeira",
          source: {
            kind: "magic-item",
            itemCasterLevel: 8,
            school: "abjuration",
            gmLabelPt: "Relíquia no vestíbulo fechado",
          },
        },
        {
          candidateId: "gm-amf-suppressed-orb",
          position: { x: 8, y: 2, elevationFeet: 0 },
          hasLineOfEffect: true,
          inLineOfSight: true,
          authorizedLocationLabelPt: "Pedestal leste",
          source: {
            kind: "magic-item",
            itemCasterLevel: 12,
            school: "conjuration",
            gmLabelPt: "Orbe suprimido pelo Campo Antimagia",
          },
        },
        {
          candidateId: "gm-fog-unexplored-lich",
          position: { x: 7, y: 2, elevationFeet: 0 },
          hasLineOfEffect: true,
          inLineOfSight: false,
          authorizedLocationLabelPt: "Corredor sob névoa",
          source: {
            kind: "functioning-spell",
            spellLevel: 9,
            school: "necromancy",
            gmLabelPt: "SEGREDO NÉVOA 001",
          },
        },
        {
          candidateId: "gm-secret-trap-aura",
          position: { x: 3, y: 2, elevationFeet: 0 },
          hasLineOfEffect: true,
          inLineOfSight: true,
          gmHidden: true,
          source: {
            kind: "functioning-spell",
            spellLevel: 5,
            school: "illusion",
            gmLabelPt: "ARMADILHA SECRETA GM",
          },
        },
        {
          candidateId: "other-player-ring",
          position: { x: 3, y: 2, elevationFeet: 0 },
          hasLineOfEffect: true,
          inLineOfSight: false,
          inaccessibleInventory: true,
          source: {
            kind: "magic-item",
            itemCasterLevel: 9,
            school: "transmutation",
            gmLabelPt: "Anel secreto na mochila de outro jogador",
          },
        },
      ],
    });

    expect(casterSuppressedByAntimagic).toBe(false);
    // AMF apenas leitura: efeitos de combate intocados
    expect(JSON.stringify(combat.combatants.map((c) => c.activeEffects))).toBe(effectsBefore);

    const caster = makeCaster();
    const r1 = dispatchR1UtilityProposal({
      kind: "detect-magic:start",
      input: {
        commandId: "gm-dm-1",
        castId: "gm-cast-1",
        scanId: "gm-scan-1",
        hostRevision: 4,
        caster,
        clock: { gameSeconds: 0, clockSource: "gm-scene-clock", clockRevision: 4 },
        coneFacingDeg: 0,
        authorizedSlice,
      },
    }) as DetectMagicResult;

    const r2 = dispatchR1UtilityProposal({
      kind: "detect-magic:advance",
      state: r1.nextState!,
      input: {
        commandId: "gm-dm-2",
        action: "concentrate-next-round",
        expectedStateVersion: 1,
        expectedHostRevision: 4,
        caster,
        clock: { gameSeconds: 6, clockSource: "gm-scene-clock", clockRevision: 5 },
        coneFacingDeg: 0,
        authorizedSlice,
      },
    }) as DetectMagicResult;

    const r3 = dispatchR1UtilityProposal({
      kind: "detect-magic:advance",
      state: r2.nextState!,
      input: {
        commandId: "gm-dm-3",
        action: "concentrate-next-round",
        expectedStateVersion: 2,
        expectedHostRevision: 4,
        caster,
        clock: { gameSeconds: 12, clockSource: "gm-scene-clock", clockRevision: 6 },
        coneFacingDeg: 0,
        authorizedSlice,
      },
    }) as DetectMagicResult;

    // Apenas 2 auras detectadas (altar visível + relíquia atrás da madeira fina);
    // AMF, fog não explorada, segredo GM e inventário alheio ficam de fora!
    expect(r3.playerView.auraCount).toBe(2);
    expect(r3.rollRequests).toHaveLength(1);

    const ownerDto = projectGmUtilityEnvelopeForViewer({
      envelope: r3,
      viewerRole: "player",
      viewerUserId: "user-a",
      ownerUserId: "user-a",
    });
    const otherPlayerDto = projectGmUtilityEnvelopeForViewer({
      envelope: r3,
      viewerRole: "player",
      viewerUserId: "user-b",
      ownerUserId: "user-a",
    });
    const gmDto = projectGmUtilityEnvelopeForViewer({
      envelope: r3,
      viewerRole: "gm",
      viewerUserId: "user-gm",
      ownerUserId: "user-a",
    });

    const ownerJson = JSON.stringify(ownerDto);
    expect(ownerJson).not.toContain("SEGREDO NÉVOA 001");
    expect(ownerJson).not.toContain("ARMADILHA SECRETA GM");
    expect(ownerJson).not.toContain("Anel secreto");
    expect(ownerJson).not.toContain("PORTADOR SECRETO AMF");
    expect(ownerJson).not.toContain("gm-amf-suppressed-orb");
    expect(ownerDto.viewerRole).toBe("player");
    if (ownerDto.viewerRole === "player") {
      expect(ownerDto.isOwner).toBe(true);
      expect(ownerDto.rollRequests[0]?.dc).toBeUndefined();
      expect(ownerDto.events.every((e) => e.audience !== "gm-only")).toBe(true);
    }

    // Outro jogador na Mesa GM não recebe percepção privada do conjurador
    expect(otherPlayerDto.viewerRole).toBe("player");
    if (otherPlayerDto.viewerRole === "player") {
      expect(otherPlayerDto.isOwner).toBe(false);
      expect(otherPlayerDto.playerView).toBeNull();
      expect(otherPlayerDto.rollRequests).toEqual([]);
      expect(otherPlayerDto.events.every((e) => e.audience === "table-public")).toBe(true);
    }

    // GM recebe auditoria completa, CD real e todas as disposições (incluindo AMF e fog)
    expect(gmDto.viewerRole).toBe("gm");
    if (gmDto.viewerRole === "gm") {
      expect(gmDto.rollRequests[0]?.dc).toBe(19); // 15 + spellLevel 4
      expect(
        gmDto.gmPrivateAudit.candidateDispositions.some(
          (d) => d.candidateId === "gm-amf-suppressed-orb" && d.disposition === "suppressed-antimagic",
        ),
      ).toBe(true);
      expect(
        gmDto.gmPrivateAudit.candidateDispositions.some(
          (d) => d.candidateId === "gm-fog-unexplored-lich" && d.disposition === "excluded-access-scope",
        ),
      ).toBe(true);
    }
  });

  test("Ler Magias em Mesa GM: pista oculta/cena secreta e item de outro jogador bloqueados fail-closed", () => {
    const scene: Pick<GmScene, "id" | "visibility" | "clues"> = {
      id: "scene-vault",
      visibility: "public",
      clues: [
        {
          id: "clue-hidden",
          title: "Runa Oculta do Lich",
          text: "SENHA SECRETA DA TUMBA",
          revealed: false,
        },
        {
          id: "clue-revealed",
          title: "Laje Visível",
          text: "Texto autorizado da laje.",
          revealed: true,
        },
      ],
    };

    const caster = makeCaster({ preparedSpellId: "read-magic" });
    const started = dispatchR1UtilityProposal({
      kind: "read-magic:start",
      input: {
        commandId: "gm-rm-start",
        castId: "gm-rm-cast",
        effectId: "gm-rm-eff",
        contextVersion: 1,
        hostRevision: 2,
        caster,
        clock: { gameSeconds: 0, clockSource: "gm-scene-clock", clockRevision: 2 },
      },
    }) as ReadMagicStartResult;

    const hiddenInsc = buildGmSealedInscriptionFromSceneClue({
      scene,
      clueId: "clue-hidden",
      kind: "book-or-weapon-inscription",
      hasMagicalWritingMetadata: true,
      inLineOfSight: true,
      gmNotesPt: "NOTA GM INTERNA",
    });
    const hiddenEval = dispatchR1UtilityProposal({
      kind: "read-magic:evaluate",
      input: {
        commandId: "gm-rm-hidden",
        castId: "gm-rm-cast",
        contextVersion: 1,
        hostRevision: 2,
        expectedStateVersion: 1,
        caster,
        clock: { gameSeconds: 6, clockSource: "gm-scene-clock", clockRevision: 3 },
        activeState: started.nextState,
        inscription: hiddenInsc,
      },
    }) as ReadMagicEvaluateResult;
    expect(hiddenEval.status).toBe("rejected");
    const hiddenDto = projectGmUtilityEnvelopeForViewer({
      envelope: hiddenEval,
      viewerRole: "player",
      viewerUserId: "user-a",
      ownerUserId: "user-a",
    });
    expect(JSON.stringify(hiddenDto)).not.toContain("SENHA SECRETA DA TUMBA");
    expect(JSON.stringify(hiddenDto)).not.toContain("NOTA GM INTERNA");

    // Item de outro jogador -> acesso recusado
    const otherItemInsc = buildGmSealedInscriptionFromOwnedItem({
      inscriptionId: "scroll-other",
      objectLabelPt: "Pergaminho Secreto de B",
      ownerHeroId: "hero-b",
      casterHeroId: "hero-a",
      kind: "scroll",
      hasMagicalWritingMetadata: true,
      inLineOfSight: true,
      decipheredSummaryPt: "CONTEÚDO PRIVADO DE B",
    });
    const otherEval = dispatchR1UtilityProposal({
      kind: "read-magic:evaluate",
      input: {
        commandId: "gm-rm-other-item",
        castId: "gm-rm-cast",
        contextVersion: 1,
        hostRevision: 2,
        expectedStateVersion: 1,
        caster,
        clock: { gameSeconds: 6, clockSource: "gm-scene-clock", clockRevision: 3 },
        activeState: started.nextState,
        inscription: otherItemInsc,
      },
    }) as ReadMagicEvaluateResult;
    expect(otherEval.status).toBe("rejected");
    expect(JSON.stringify(otherEval.playerView)).not.toContain("CONTEÚDO PRIVADO DE B");

    // Pista revelada -> decifrada normalmente
    const revealedInsc = buildGmSealedInscriptionFromSceneClue({
      scene,
      clueId: "clue-revealed",
      kind: "book-or-weapon-inscription",
      hasMagicalWritingMetadata: true,
      inLineOfSight: true,
    });
    const revealedEval = dispatchR1UtilityProposal({
      kind: "read-magic:evaluate",
      input: {
        commandId: "gm-rm-revealed",
        castId: "gm-rm-cast",
        contextVersion: 1,
        hostRevision: 2,
        expectedStateVersion: 1,
        caster,
        clock: { gameSeconds: 6, clockSource: "gm-scene-clock", clockRevision: 3 },
        activeState: started.nextState,
        inscription: revealedInsc,
      },
    }) as ReadMagicEvaluateResult;
    expect(revealedEval.status).toBe("resolved");
    expect(revealedEval.playerView.deciphered).toBe(true);
    expect(revealedEval.playerView.decipheredSummaryPt).toContain("Texto autorizado da laje.");
  });
});
