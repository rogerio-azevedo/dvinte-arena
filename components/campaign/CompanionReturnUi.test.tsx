/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  buildSyntheticDeadDinoStoryFixture,
  evaluateStoryDeadCompanionReturn,
  syntheticResurrectionDiamonds5k,
} from "@/lib/campaign/companion-return";
import { CompanionReturnModal } from "./CompanionReturnModal";
import { DeadCompanionCard } from "./DeadCompanionCard";
import { PartyResourcesPanel } from "./PartyResourcesPanel";

afterEach(cleanup);

describe("UI isolada — DeadCompanionCard & CompanionReturnModal (Preparar grupo)", () => {
  test("D4: exibe badge de validação legada pendente, bloqueia confirmação até checkbox explícito e nunca atribui causa/tempo silenciosamente", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch02-moinho-abandonado",
      legacyUnverifiedDeath: true,
      ramzaDiamonds: syntheticResurrectionDiamonds5k(),
    });
    const evalRes = evaluateStoryDeadCompanionReturn({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
    });

    const onOpen = vi.fn();
    render(<DeadCompanionCard evaluation={evalRes} onOpenReturnOptions={onOpen} />);

    const card = screen.getByTestId(`dead-companion-card-${fx.dinoId}`);
    expect(card.textContent).toContain("Dino Sauro (Sintético)");
    expect(card.textContent).toContain("Morto");
    expect(card.textContent).toContain("Validação legada pendente");
    expect(card.textContent).toContain("Descanso não ressuscita companheiros mortos.");

    const cta = within(card).getByRole("button", { name: "Validar morte e ver opções" });
    fireEvent.click(cta);
    expect(onOpen).toHaveBeenCalledWith(fx.dinoId);

    cleanup();

    const onValidate = vi.fn();
    render(
      <CompanionReturnModal
        evaluation={evalRes}
        currentClockElapsedSeconds={fx.save.journeyClock!.elapsedSeconds}
        currentClockLabelPt="Dia 1 · 10:00 · Manhã"
        onClose={vi.fn()}
        onValidateLegacyDeath={onValidate}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Validação explícita obrigatória");
    expect(dialog.textContent).toContain("nenhum valor é atribuído silenciosamente");

    const confirmBtn = within(dialog).getByRole("button", {
      name: "Confirmar metadados da morte",
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    // Somente após marcar checkbox explícito o botão habilita e dispara o payload
    const checkbox = within(dialog).getByRole("checkbox");
    fireEvent.click(checkbox);
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);

    expect(onValidate).toHaveBeenCalledTimes(1);
    expect(onValidate).toHaveBeenCalledWith(
      expect.objectContaining({
        companionId: fx.dinoId,
        deathCause: "hp-damage",
        bodyState: "whole",
        explicitUserConfirmed: true,
      }),
    );
  });

  test("Pilar 1 + D1: exibe bloqueio exato por falta de diamantes físicos e permite confirmação em 2 passos quando elegível", () => {
    // 1) Sem diamantes físicos → exibe bloqueio explícito (mesmo com 6.000 PO em ouro!)
    const fxNoDiamonds = buildSyntheticDeadDinoStoryFixture({
      ramzaDiamonds: [],
    });
    const evalBlocked = evaluateStoryDeadCompanionReturn({
      save: fxNoDiamonds.save,
      returnState: fxNoDiamonds.returnState,
      companionId: fxNoDiamonds.dinoId,
    });

    render(
      <CompanionReturnModal
        evaluation={evalBlocked}
        currentClockElapsedSeconds={fxNoDiamonds.save.journeyClock!.elapsedSeconds}
        currentClockLabelPt="Dia 1 · 10:00 · Manhã"
        onClose={vi.fn()}
        onCastClericResurrection={vi.fn()}
      />,
    );

    const dialogBlocked = screen.getByRole("dialog");
    expect(dialogBlocked.textContent).toContain("diamantes físicos");
    expect(dialogBlocked.textContent).toContain("5.000 PO");
    expect(within(dialogBlocked).queryByRole("button", { name: /Conjurar Reviver os Mortos/ })).toBeNull();

    cleanup();

    // 2) Com diamantes físicos → oferece conjuração com confirmação explícita
    const fxReady = buildSyntheticDeadDinoStoryFixture({
      ramzaDiamonds: syntheticResurrectionDiamonds5k(),
    });
    const evalReady = evaluateStoryDeadCompanionReturn({
      save: fxReady.save,
      returnState: fxReady.returnState,
      companionId: fxReady.dinoId,
    });
    const onCast = vi.fn();

    render(
      <CompanionReturnModal
        evaluation={evalReady}
        currentClockElapsedSeconds={fxReady.save.journeyClock!.elapsedSeconds}
        currentClockLabelPt="Dia 1 · 10:00 · Manhã"
        onClose={vi.fn()}
        onCastClericResurrection={onCast}
      />,
    );

    const dialogReady = screen.getByRole("dialog");
    expect(dialogReady.textContent).toContain("6 → 5 DV");
    fireEvent.click(within(dialogReady).getByRole("button", { name: "Conjurar Reviver os Mortos" }));
    fireEvent.click(within(dialogReady).getByRole("button", { name: "Confirmar conjuração" }));

    expect(onCast).toHaveBeenCalledWith({
      companionId: fxReady.dinoId,
      casterHeroId: fxReady.ramzaId,
      spellId: "raise-dead",
    });
  });

  test("Pilar 2 (Ritual 24h) + D3: separa novo animal do morto, exige confirmação extra ao repetir nome e mostra buffs que expiram", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch06-floresta-esquecida",
    });
    const evalRes = evaluateStoryDeadCompanionReturn({
      save: fx.save,
      returnState: fx.returnState,
      companionId: fx.dinoId,
    });
    const onRitual = vi.fn();

    render(
      <CompanionReturnModal
        evaluation={evalRes}
        currentClockElapsedSeconds={fx.save.journeyClock!.elapsedSeconds}
        currentClockLabelPt="Dia 1 · 10:00 · Manhã"
        onClose={vi.fn()}
        onExecuteDruidRitual={onRitual}
      />,
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("tab", { name: /Ritual 24h/ }));

    expect(dialog.textContent).toContain("NÃO ressuscita Dino Sauro (Sintético)");
    expect(dialog.textContent).toContain("Separado do descanso (D3)");
    expect(dialog.textContent).toContain("Pele de Árvore expira");

    const nameInput = within(dialog).getByLabelText("Nome do novo companheiro") as HTMLInputElement;
    expect(nameInput.value).toBe(""); // Nunca autopreenche com o nome do falecido!

    // Digitar o mesmo nome do falecido aciona alerta + segundo checkbox obrigatório
    fireEvent.change(nameInput, { target: { value: "Dino Sauro (Sintético)" } });
    expect(dialog.textContent).toContain("mesmo nome do companheiro falecido");

    // Troca para um nome novo distinto e confirma
    fireEvent.change(nameInput, { target: { value: "Presa Cinzenta" } });
    const confirmCheckbox = within(dialog).getByRole("checkbox");
    fireEvent.click(confirmCheckbox);

    const submitBtn = within(dialog).getByRole("button", {
      name: "Confirmar ritual de 24h (novo companheiro)",
    }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    fireEvent.click(submitBtn);

    expect(onRitual).toHaveBeenCalledWith(
      expect.objectContaining({
        companionId: fx.dinoId,
        ownerHeroId: fx.summitId,
        newName: "Presa Cinzenta",
        confirmedSeparateNewAnimal: true,
      }),
    );
  });

  test("Pilar 3 (Templo) + D2: mostra bloqueio explícito sob cerco (Cap. 10) e permite contratação paga em capítulo elegível (Cap. 4)", () => {
    const siegeFx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch10-cidade-sitiada",
    });
    const siegeEval = evaluateStoryDeadCompanionReturn({
      save: siegeFx.save,
      returnState: siegeFx.returnState,
      companionId: siegeFx.dinoId,
    });

    render(
      <CompanionReturnModal
        evaluation={siegeEval}
        currentClockElapsedSeconds={siegeFx.save.journeyClock!.elapsedSeconds}
        currentClockLabelPt="Dia 5 · 14:00 · Tarde"
        onClose={vi.fn()}
        onExecuteTempleService={vi.fn()}
      />,
    );

    const siegeDialog = screen.getByRole("dialog");
    fireEvent.click(within(siegeDialog).getByRole("tab", { name: "Templo elegível" }));
    expect(siegeDialog.textContent).toContain("sob cerco ativo");
    expect(within(siegeDialog).queryByRole("button", { name: /Contratar Reviver os Mortos/ })).toBeNull();

    cleanup();

    const ch4Fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch04-cripta-sem-descanso",
      summitGoldCp: 600_000,
    });
    const ch4Eval = evaluateStoryDeadCompanionReturn({
      save: ch4Fx.save,
      returnState: ch4Fx.returnState,
      companionId: ch4Fx.dinoId,
    });
    const onTemple = vi.fn();

    render(
      <CompanionReturnModal
        evaluation={ch4Eval}
        currentClockElapsedSeconds={ch4Fx.save.journeyClock!.elapsedSeconds}
        currentClockLabelPt="Dia 2 · 09:00 · Manhã"
        onClose={vi.fn()}
        onExecuteTempleService={onTemple}
      />,
    );

    const ch4Dialog = screen.getByRole("dialog");
    fireEvent.click(within(ch4Dialog).getByRole("tab", { name: "Templo elegível" }));
    expect(ch4Dialog.textContent).toContain("5.450 PO");
    expect(ch4Dialog.textContent).toContain("Irmã Celina");

    fireEvent.click(within(ch4Dialog).getByRole("button", { name: "Contratar Reviver os Mortos" }));
    fireEvent.click(within(ch4Dialog).getByRole("button", { name: "Confirmar serviço" }));
    expect(onTemple).toHaveBeenCalledWith({
      companionId: ch4Fx.dinoId,
      serviceKind: "raise-dead",
      paymentMode: "gold-only",
    });
  });

  test("PartyResourcesPanel integrado: renderiza DeadCompanionCard, abre CompanionReturnModal e dispara validação D4, compra de diamante e prontidão Co-op", () => {
    const fx = buildSyntheticDeadDinoStoryFixture({
      chapterId: "ch01-caravana-perdida",
      legacyUnverifiedDeath: true,
      ramzaDiamonds: [],
      summitGoldCp: 600_000,
    });
    const onValidate = vi.fn();
    const onBuyDiamond = vi.fn();
    const onMarkReady = vi.fn();

    render(
      <PartyResourcesPanel
        save={fx.save}
        companionReturnActions={{
          onValidateLegacyDeath: onValidate,
          onCastClericResurrection: vi.fn(),
          onExecuteTempleService: vi.fn(),
          onBuySanctuaryDiamond: onBuyDiamond,
          onExecuteDruidRitual: vi.fn(),
        }}
      />,
    );

    const deadCard = screen.getByTestId(`dead-companion-card-${fx.dinoId}`);
    expect(deadCard.textContent).toContain("Dino Sauro (Sintético)");
    expect(deadCard.textContent).toContain("Validação legada pendente");

    fireEvent.click(within(deadCard).getByRole("button", { name: "Validar morte e ver opções" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar metadados da morte" }));
    expect(onValidate).toHaveBeenCalledWith(
      expect.objectContaining({
        companionId: fx.dinoId,
        explicitUserConfirmed: true,
      }),
    );

    // Troca para aba Templo elegível e compra diamante físico (5.000 PO)
    fireEvent.click(within(dialog).getByRole("tab", { name: "Templo elegível" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Comprar diamante (5.000 PO)" }));
    expect(onBuyDiamond).toHaveBeenCalledWith(
      expect.objectContaining({
        diamondItemId: "diamond-5000gp",
        quantity: 1,
      }),
    );

    cleanup();

    // Visão Co-op de colega online (Ramza) vendo Dino de Summit: pode confirmar prontidão (+24h)
    render(
      <PartyResourcesPanel
        save={fx.save}
        controlledHeroId={fx.ramzaId}
        companionReturnActions={{
          currentUserId: "user-ramza-synth",
          onlineOtherUserIds: ["user-summit-synth"],
          onValidateLegacyDeath: vi.fn(),
          onCastClericResurrection: vi.fn(),
          onGrantCoopConsent: vi.fn(),
          onMarkCoopClockReady: onMarkReady,
          onExecuteTempleService: vi.fn(),
          onBuySanctuaryDiamond: vi.fn(),
          onExecuteDruidRitual: vi.fn(),
        }}
      />,
    );

    const coopCard = screen.getByTestId(`dead-companion-card-${fx.dinoId}`);
    fireEvent.click(within(coopCard).getByRole("button"));
    const coopDialog = screen.getByRole("dialog");
    fireEvent.click(within(coopDialog).getByRole("tab", { name: /Ritual 24h/ }));
    fireEvent.click(within(coopDialog).getByRole("button", { name: "Confirmar prontidão (+24h)" }));
    expect(onMarkReady).toHaveBeenCalledWith(fx.dinoId, "druid-ritual-24h");
  });
});
