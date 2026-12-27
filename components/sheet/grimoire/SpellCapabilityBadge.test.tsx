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

describe("spellCapability — regra das seis categorias e contrato honesto (R0)", () => {
  test("cobre exatamente seis categorias distintas e mutuamente exclusivas", () => {
    expect(SPELL_CAPABILITY_CATEGORIES).toHaveLength(6);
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
    ]);
    expect(observed).toEqual(new Set(SPELL_CAPABILITY_CATEGORIES));
  });

  test("exemplos sintéticos Ramza/Summit sem autorização contextual nunca afirmam 'Conjurável neste modo'", () => {
    // 1. Consulta com rota de combate registrada (P0 visão / P1A / P1B / transform)
    for (const id of [
      "light",
      "magic-fang",
      "magic-weapon-greater",
      "cure-light-wounds-mass",
      "polymorph",
    ]) {
      const info = resolveSpellCapability({ spellId: id, surface: "grimoire" });
      expect(info.catalogSupport, id).toBe("reference");
      expect(info.catalogLabelPt, id).toBe("Consulta");
      expect(info.category, id).toBe("combat-route-partial");
      expect(info.labelPt, id).toBe("Rota de combate (parcial)");
      expect(info.canCastNow, id).toBe(false);
    }
    expect(resolveSpellCapability({ spellId: "light" }).detailPt).toMatch(
      /ancorada no combatente/i,
    );
    expect(resolveSpellCapability({ spellId: "polymorph" }).castActionExecutable).toBe(false);
    expect(resolveSpellCapability({ spellId: "polymorph" }).runtimeExecutable).toBe(true);

    // 2. Parciais declarados (4 de Ramza)
    for (const id of [
      "magic-circle-against-evil",
      "magic-vestment",
      "spikes",
      "luminous-armor-greater",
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
      "detect-magic",
      "shatter",
      "read-magic",
      "purify-food-and-drink",
      "inflict-serious-wounds-mass",
      "dictum",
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
    expect(staleLight.catalogSupport).toBe("reference");
    expect(staleLight.category).toBe("combat-route-partial");
    expect(staleLight.staleSnapshotDetected).toBe(true);
  });

  test("auditoria integral sobre os 615 verbetes de magias: zero promoção indevida e zero falsa conjuração", () => {
    const shard = getSpellShard();
    expect(shard).toHaveLength(615);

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
    expect(screen.getByTestId("spell-catalog-support-badge").textContent).toBe("Automático");
    expect(screen.getByTestId("spell-capability-badge").textContent).toContain(
      "Conjurável neste modo",
    );
    expect(screen.getByTestId("spell-capability-badge").getAttribute("data-can-cast-now")).toBe(
      "true",
    );

    // Consulta com rota autorizada: mantém selo Consulta separado + indica parcial
    rerender(
      <ActionBarSpellCapabilityBadge spellId="magic-fang" legalForSpell={true} />,
    );
    expect(screen.getByTestId("spell-catalog-support-badge").textContent).toBe("Consulta");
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
    expect(screen.getByTestId("spell-catalog-support-badge").textContent).toBe("Consulta");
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

  test("variante panel e legenda possuem semântica acessível e listam todas as seis categorias", () => {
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
    expect(legend.textContent).toContain("Apenas consulta");
  });
});
