// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { getSpellShard } from "@/lib/data/compendium/shards";
import {
  ActionBarSpellCapabilityBadge,
  SpellCapabilityBadge,
  SpellCapabilityLegend,
} from "./SpellCapabilityBadge";
import {
  resolveSpellCapability,
  SPELL_CAPABILITY_CATEGORIES,
  SPELL_CAPABILITY_LEGEND_ITEMS,
  type SpellCapabilityCategory,
} from "./spellCapability";

afterEach(cleanup);

describe("spellCapability — regra das oito categorias e contrato honesto (R0)", () => {
  test("cobre exatamente oito categorias distintas e mutuamente exclusivas", () => {
    expect(SPELL_CAPABILITY_CATEGORIES).toHaveLength(8);
    expect(new Set(SPELL_CAPABILITY_LEGEND_ITEMS.map((i) => i.category))).toEqual(
      new Set(SPELL_CAPABILITY_CATEGORIES),
    );

    const observed = new Set<SpellCapabilityCategory>([
      resolveSpellCapability({ spellId: "bless", legalActionAuthorized: true }).category,
      resolveSpellCapability({
        spellId: "magic-fang",
        legalActionAuthorized: false,
        contextBlockedReason: "Exige Magia Natural",
      }).category,
      resolveSpellCapability({ spellId: "light" }).category,
      resolveSpellCapability({ spellId: "anyspell-greater" }).category,
      resolveSpellCapability({ spellId: "stoneskin" }).category,
      resolveSpellCapability({ spellId: "detect-magic" }).category,
      resolveSpellCapability({ spellId: "dictum" }).category,
      resolveSpellCapability({ spellId: "shatter" }).category,
    ]);
    expect(observed).toEqual(new Set(SPELL_CAPABILITY_CATEGORIES));
  });

  test("Dictum mostra somente piloto Mesa GM e nunca afirma conjuração genérica ou promove o catálogo", () => {
    for (const legalActionAuthorized of [undefined, true, false]) {
      const info = resolveSpellCapability({ spellId: "dictum", surface: "grimoire", legalActionAuthorized });
      expect(info).toMatchObject({
        category: "gm-pilot-partial", catalogSupport: "reference", canCastNow: false,
        runtimeExecutable: false, castActionExecutable: false, labelPt: "Piloto Mesa GM (parcial)",
      });
      expect(info.detailPt).toMatch(/Mestre confirma fatos/);
      expect(info.detailPt).toMatch(/Arena ou História/);
    }
    for (const id of ["holy-word", "blasphemy", "word-of-chaos"]) {
      expect(resolveSpellCapability({ spellId: id, legalActionAuthorized: true })).toMatchObject({
        category: "reference-only", catalogSupport: "reference", canCastNow: false,
      });
    }
  });

  test("exemplos sintéticos Ramza/Summit sem autorização contextual nunca afirmam 'Conjurável neste modo'", () => {
    // 1. Consulta com rota de combate registrada (P0 visão / P1A / P1B / R2-B / transform)
    for (const id of [
      "dominate-person",
      "feather-fall",
    ]) {
      const info = resolveSpellCapability({ spellId: id, surface: "grimoire" });
      expect(info.catalogSupport, id).toBe("reference");
      expect(info.catalogLabelPt, id).toBe("Consulta");
      expect(info.category, id).toBe("combat-route-partial");
      expect(info.labelPt, id).toBe("Rota de combate (parcial)");
      expect(info.canCastNow, id).toBe(false);
    }
    for (const id of [
      "light",
      "darkvision",
      "see-invisibility",
      "darkness",
      "daylight",
    ]) {
      const info = resolveSpellCapability({ spellId: id, surface: "grimoire" });
      expect(info.route, id).toBe("vision");
      expect(info.catalogSupport, id).toBe("partial");
      expect(info.category, id).toBe("combat-route-partial");
      // Texto neutro geral para rota vision — não inventa ancoragem em combatente/objeto para Darkvision/See Invisibility
      expect(info.detailPt, id).toMatch(/visão\/iluminação registrada no motor/i);
      expect(info.detailPt, id).not.toMatch(/ancorada no combatente|objeto tocado/i);
    }
    expect(resolveSpellCapability({ spellId: "polymorph" }).castActionExecutable).toBe(false);
    expect(resolveSpellCapability({ spellId: "polymorph" }).runtimeExecutable).toBe(true);

    // 2. Parciais declarados de Ramza e mass inflict (Arena Online validada)
    for (const id of [
      "antimagic-field",
      "polymorph",
      "break-enchantment",
      "charm-person",
      "darkness",
      "blindness-deafness",
      "glitterdust",
      "silence",
      "sleet-storm",
      "hold-monster",
      "light",
      "fly",
      "fog-cloud",
      "solid-fog",
      "obscuring-mist",
      "magic-weapon",
      "heal-mass",
      "remove-blindness-deafness",
      "spell-immunity",
      "dispel-magic-greater",
      "magic-fang",
      "magic-weapon-greater",
      "cure-light-wounds-mass",
      "magic-circle-against-evil",
      "magic-vestment",
      "spikes",
      "luminous-armor-greater",
      "inflict-light-wounds-mass",
      "inflict-moderate-wounds-mass",
      "inflict-serious-wounds-mass",
      "inflict-critical-wounds-mass",
    ]) {
      const info = resolveSpellCapability({ spellId: id, surface: "grimoire" });
      expect(info.catalogSupport, id).toBe("partial");
      expect(info.catalogLabelPt, id).toBe("Parcial");
      expect(info.category, id).toBe("combat-route-partial");
      expect(info.labelPt, id).toBe("Rota de combate (parcial)");
      expect(info.canCastNow, id).toBe(false);
    }

    // 3. Automáticos declarados fora de ação legal confirmada
    for (const id of ["bless", "flame-strike"]) {
      const info = resolveSpellCapability({ spellId: id, surface: "grimoire" });
      expect(info.catalogSupport, id).toBe("automated");
      expect(info.catalogLabelPt, id).toBe("Automático");
      expect(info.category, id).toBe("combat-route-partial");
      expect(info.labelPt, id).toBe("Rota de combate");
      expect(info.canCastNow, id).toBe(false);
    }

    // 4. Ritual especial Anyspell (nunca botão cast mesmo se chamador passar legalActionAuthorized)
    for (const id of ["anyspell", "anyspell-greater", "greater-anyspell"]) {
      const info = resolveSpellCapability({
        spellId: id,
        surface: "action-bar",
        legalActionAuthorized: true,
      });
      expect(info.catalogSupport, id).toBe("reference");
      expect(info.category, id).toBe("ritual-preparation");
      expect(info.labelPt, id).toBe("Requer preparação ritual");
      expect(info.canCastNow, id).toBe(false);
    }

    // 5. Bloqueadas por componente material / foco / XP obrigatório (fail-closed mesmo com legalActionAuthorized)
    const blockedExpectations: ReadonlyArray<[string, RegExp]> = [
      ["stoneskin", /250 PO/i],
      ["shield-other", /50 PO/i],
      ["restoration", /100 PO/i],
      ["restoration-greater", /500 XP/i],
    ];
    for (const [id, pattern] of blockedExpectations) {
      const info = resolveSpellCapability({
        spellId: id,
        surface: "action-bar",
        legalActionAuthorized: true,
      });
      expect(info.catalogSupport, id).toBe("reference");
      expect(info.category, id).toBe("component-blocked");
      expect(info.labelPt, id).toBe("Bloqueada — componente obrigatório");
      expect(info.blockReasonPt, id).toMatch(pattern);
      expect(info.canCastNow, id).toBe(false);
    }

    // 6. Ausência real de rota (Apenas consulta, fail-closed mesmo com legalActionAuthorized)
    for (const id of [
      "detect-poison",
      "create-water",
      "shatter",
      "holy-word",
      "enlarge-person",
      "summon-monster-i",
      "summon-monster-vii",
      "greater-spell-name",
    ]) {
      const info = resolveSpellCapability({
        spellId: id,
        surface: "action-bar",
        legalActionAuthorized: true,
      });
      expect(info.catalogSupport, id).toBe("reference");
      expect(info.category, id).toBe("reference-only");
      expect(info.labelPt, id).toBe("Apenas consulta");
      expect(info.canCastNow, id).toBe(false);
    }
  });

  test("R1: somente as três rotas de exploração homologadas, nunca cast ou promoção de catálogo", () => {
    for (const id of ["detect-magic", "read-magic", "purify-food-and-drink"]) {
      for (const surface of ["compendium", "grimoire", "slot-picker", "grimoire-combat", "action-bar"] as const) {
        const info = resolveSpellCapability({ spellId: id, surface, legalActionAuthorized: true });
        expect(info.catalogSupport, id).toBe("reference");
        expect(info.category, id).toBe("exploration-route-partial");
        expect(info.labelPt, id).toBe("Rota de exploração (parcial)");
        expect(info.detailPt, id).toMatch(/Modo História.*Solo e Co-op/);
        expect(info.runtimeExecutable, id).toBe(false);
        expect(info.castActionExecutable, id).toBe(false);
        expect(info.canCastNow, id).toBe(false);
      }
    }
    for (const id of ["detect-poison", "create-water"]) {
      expect(resolveSpellCapability({ spellId: id, legalActionAuthorized: true }).category).toBe("reference-only");
    }
  });

  test("snapshots antigos desatualizados não mentem sobre selo nem sobre rota atual", () => {
    const staleShatter = resolveSpellCapability({
      spellId: "shatter",
      snapshotSupport: "automated",
    });
    expect(staleShatter.catalogSupport).toBe("reference");
    expect(staleShatter.category).toBe("reference-only");
    expect(staleShatter.staleSnapshotDetected).toBe(true);

    const staleStoneskin = resolveSpellCapability({
      spellId: "stoneskin",
      snapshotSupport: "automated",
    });
    expect(staleStoneskin.catalogSupport).toBe("reference");
    expect(staleStoneskin.category).toBe("component-blocked");
    expect(staleStoneskin.staleSnapshotDetected).toBe(true);

    const staleBless = resolveSpellCapability({
      spellId: "bless",
      snapshotSupport: "reference",
    });
    expect(staleBless.catalogSupport).toBe("automated");
    expect(staleBless.category).toBe("combat-route-partial");
    expect(staleBless.canCastNow).toBe(false);
    expect(staleBless.staleSnapshotDetected).toBe(true);

    const staleLight = resolveSpellCapability({
      spellId: "light",
      snapshotSupport: "automated",
    });
    expect(staleLight.catalogSupport).toBe("partial");
    expect(staleLight.category).toBe("combat-route-partial");
    expect(staleLight.staleSnapshotDetected).toBe(true);
  });

  test("auditoria integral sobre os 617 verbetes de magias: zero promoção indevida e zero falsa conjuração", () => {
    const shard = getSpellShard();
    expect(shard).toHaveLength(617);

    for (const entry of shard) {
      const info = resolveSpellCapability({
        spellId: entry.id,
        snapshotSupport: entry.support,
        surface: "compendium",
      });
      // Selo do catálogo nunca é promovido nem rebaixado arbitrariamente
      expect(info.catalogSupport, entry.id).toBe(entry.support);
      expect(info.staleSnapshotDetected, entry.id).toBe(false);
      // Sem autorização contextual, nenhuma magia afirma "Conjurável neste modo"
      expect(info.category, entry.id).not.toBe("castable-now");
      expect(info.canCastNow, entry.id).toBe(false);
      // "Apenas consulta" só aparece quando realmente não há rota runtime, ritual ou bloqueio de componente
      if (info.category === "reference-only") {
        expect(info.runtimeExecutable, entry.id).toBe(false);
        expect(info.route === "reference-only" || info.route === "glossary-entry", entry.id).toBe(
          true,
        );
      }
    }
  });
});

describe("SpellCapabilityBadge e ActionBarSpellCapabilityBadge (API pronta pós-P2)", () => {
  test("ActionBarSpellCapabilityBadge distingue ação legal, parcial, indisponível, ritual, componente e consulta", () => {
    const { rerender } = render(
      <ActionBarSpellCapabilityBadge spellId="bless" legalForSpell={true} />,
    );
    expect(screen.getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Automático",
    );
    expect(screen.getByTestId("spell-capability-badge").textContent).toContain(
      "Conjurável neste modo",
    );
    expect(screen.getByTestId("spell-capability-badge").getAttribute("data-can-cast-now")).toBe(
      "true",
    );

    // Parcial com rota autorizada: mantém selo Parcial separado + indica parcial
    rerender(
      <ActionBarSpellCapabilityBadge spellId="magic-fang" legalForSpell={true} />,
    );
    expect(screen.getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Parcial",
    );
    expect(screen.getByTestId("spell-capability-badge").textContent).toContain(
      "Conjurável neste modo (parcial)",
    );
    expect(screen.getByTestId("spell-capability-badge").getAttribute("data-can-cast-now")).toBe(
      "true",
    );

    // Forma selvagem sem Magia Natural: rota existe, mas bloqueada no turno atual com motivo
    rerender(
      <ActionBarSpellCapabilityBadge
        spellId="magic-fang"
        legalForSpell={false}
        unavailableReason="Exige Magia Natural"
        showReason
      />,
    );
    expect(screen.getByTestId("spell-catalog-support-badge").textContent).toBe(
      "Selo do catálogo: Parcial",
    );
    expect(screen.getByTestId("spell-capability-badge").textContent).toContain(
      "Indisponível neste modo",
    );
    expect(screen.getByTestId("spell-capability-badge").getAttribute("data-can-cast-now")).toBe(
      "false",
    );
    expect(screen.getByTestId("spell-capability-reason").textContent).toContain(
      "Exige Magia Natural",
    );

    // Espaço já gasto mesmo se legalForSpell fosse true (fail-closed)
    rerender(
      <ActionBarSpellCapabilityBadge
        spellId="cure-light-wounds-mass"
        legalForSpell={true}
        slotSpent={true}
        showReason
      />,
    );
    expect(screen.getByTestId("spell-capability-badge").getAttribute("data-capability")).toBe(
      "combat-route-unavailable",
    );
    expect(screen.getByTestId("spell-capability-badge").getAttribute("data-can-cast-now")).toBe(
      "false",
    );

    // Anyspell Maior jamais fica conjurável mesmo com legalForSpell={true}
    rerender(
      <ActionBarSpellCapabilityBadge
        spellId="anyspell-greater"
        legalForSpell={true}
        showReason
      />,
    );
    expect(screen.getByTestId("spell-capability-badge").textContent).toContain(
      "Requer preparação ritual",
    );
    expect(screen.getByTestId("spell-capability-badge").getAttribute("data-can-cast-now")).toBe(
      "false",
    );

    // Stoneskin bloqueada por componente obrigatório mesmo com legalForSpell={true}
    rerender(
      <ActionBarSpellCapabilityBadge spellId="stoneskin" legalForSpell={true} showReason />,
    );
    expect(screen.getByTestId("spell-capability-badge").textContent).toContain(
      "Bloqueada — componente obrigatório",
    );
    expect(screen.getByTestId("spell-capability-reason").textContent).toMatch(/250 PO/i);
    expect(screen.getByTestId("spell-capability-badge").getAttribute("data-can-cast-now")).toBe(
      "false",
    );

    // Shatter sem rota real permanece Apenas consulta mesmo com legalForSpell={true}
    rerender(<ActionBarSpellCapabilityBadge spellId="shatter" legalForSpell={true} />);
    expect(screen.getByTestId("spell-capability-badge").textContent).toContain("Apenas consulta");
    expect(screen.getByTestId("spell-capability-badge").getAttribute("data-can-cast-now")).toBe(
      "false",
    );
  });

  test("variante panel e legenda possuem semântica acessível e listam todas as sete categorias", () => {
    render(
      <div>
        <SpellCapabilityBadge spellId="restoration-greater" surface="compendium" variant="panel" />
        <SpellCapabilityLegend />
      </div>,
    );

    const panel = screen.getByTestId("spell-capability-panel");
    expect(panel.getAttribute("role")).toBe("note");
    expect(panel.getAttribute("data-capability")).toBe("component-blocked");
    expect(panel.textContent).toContain("Bloqueada — componente obrigatório");
    expect(panel.textContent).toContain("500 XP");
    expect(panel.textContent).toContain("Selo do catálogo:");
    expect(panel.textContent).toContain("Consulta");

    const legend = screen.getByTestId("spell-capability-legend");
    expect(legend.textContent).toContain("Conjurável neste modo");
    expect(legend.textContent).toContain("Indisponível neste modo");
    expect(legend.textContent).toContain("Rota de combate (parcial)");
    expect(legend.textContent).toContain("Requer preparação ritual");
    expect(legend.textContent).toContain("Bloqueada — componente obrigatório");
    expect(legend.textContent).toContain("Rota de exploração (parcial)");
    expect(legend.textContent).toContain("Apenas consulta");
    // Layout 390px: sem shrink-0 forçando overflow e sem fonte 9px na legenda
    expect(legend.innerHTML).not.toContain("shrink-0");
    expect(legend.innerHTML).not.toContain("text-[9px]");
    expect(legend.className).toContain("min-w-0");
  });

  test("catalogLimitationsPt complementa sem substituir distinção rota/ação legal", () => {
    const exactLimitation =
      "Ancorada no combatente (não em objeto tocado) na rota atual de iluminação.";
    const noAuth = resolveSpellCapability({
      spellId: "light",
      surface: "compendium",
      catalogLimitationsPt: exactLimitation,
    });
    expect(noAuth.category).toBe("combat-route-partial");
    expect(noAuth.detailPt).toMatch(/visão\/iluminação registrada no motor/i);
    expect(noAuth.detailPt).toMatch(/ação legal em combate/i);
    expect(noAuth.catalogLimitationsPt).toBe(exactLimitation);
    expect(noAuth.accessibleDetailPt).toContain(noAuth.detailPt);
    expect(noAuth.accessibleDetailPt).toContain(exactLimitation);

    const authorized = resolveSpellCapability({
      spellId: "spikes",
      surface: "action-bar",
      legalActionAuthorized: true,
      catalogLimitationsPt: "Arma solta no chão fica ao Mestre.",
    });
    expect(authorized.category).toBe("castable-now");
    expect(authorized.labelPt).toBe("Conjurável neste modo (parcial)");
    expect(authorized.detailPt).toMatch(/Ação legal confirmada/i);
    expect(authorized.catalogLimitationsPt).toBe("Arma solta no chão fica ao Mestre.");

    render(
      <SpellCapabilityBadge
        spellId="spikes"
        surface="compendium"
        catalogLimitationsPt="Arma solta no chão fica ao Mestre."
        variant="panel"
      />,
    );
    expect(screen.getByTestId("spell-capability-detail").textContent).toMatch(/ação legal/i);
    expect(screen.getByTestId("spell-capability-limitations").textContent).toContain(
      "Arma solta no chão fica ao Mestre.",
    );
  });

  test("badges compactos usam mínimo 11px, wrap/min-w-0, texto acessível sem hover e zero controles interativos dentro de botões", () => {
    render(
      <button type="button" data-testid="outer-host-button">
        <span>Presa Mágica</span>
        <ActionBarSpellCapabilityBadge
          spellId="magic-fang"
          legalForSpell={false}
          unavailableReason="Exige Magia Natural"
          catalogLimitationsPt="Interação com Permanência pendente."
          compact
        />
      </button>,
    );

    const hostBtn = screen.getByTestId("outer-host-button");
    const catBadge = screen.getByTestId("spell-catalog-support-badge");
    const capBadge = screen.getByTestId("spell-capability-badge");

    // Legibilidade mínima 11px + quebra segura para 390px
    expect(catBadge.className).toContain("text-[11px]");
    expect(catBadge.className).not.toContain("text-[9px]");
    expect(catBadge.className).toContain("min-w-0");
    expect(catBadge.className).toContain("break-words");
    expect(capBadge.className).toContain("text-[11px]");
    expect(capBadge.className).not.toContain("text-[9px]");
    expect(capBadge.className).toContain("min-w-0");
    expect(capBadge.className).toContain("max-w-full");
    expect(capBadge.className).toContain("whitespace-normal");

    // Texto útil acessível presente no DOM (sr-only), sem depender só de hover/title
    expect(capBadge.textContent).toContain("Indisponível neste modo");
    expect(capBadge.textContent).toContain("Exige Magia Natural");
    expect(capBadge.textContent).toContain("Interação com Permanência pendente.");

    // Zero controles interativos aninhados dentro de <button>
    expect(
      hostBtn.querySelectorAll("button, a, input, select, textarea, details, summary, [tabindex]"),
    ).toHaveLength(0);
  });
});
