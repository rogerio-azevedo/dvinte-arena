/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { CharacterBuild } from "@/lib/rules/types";
import { CharacterSheet } from "./CharacterSheet";

vi.mock("@/components/TokenPreview", () => ({
  TokenPreview: ({ tokenId }: { tokenId: string }) => <div data-testid="token" data-token={tokenId} />,
}));

const hero: CharacterBuild = {
  id: "c1",
  name: "Lyra",
  raceId: "human",
  classId: "fighter",
  level: 1,
  alignment: "NB",
  baseScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
  skillRanks: { climb: 4 },
  feats: ["dodge", "run"],
  weaponId: "longsword",
  armorId: "chainmail",
  shieldId: "heavy-steel",
  spells: [],
  xp: 0,
  bag: ["ring-protection-1"],
};

afterEach(() => {
  cleanup();
});

describe("CharacterSheet", () => {
  test("shows feats and skills", () => {
    render(<CharacterSheet build={hero} editable={false} perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    expect(screen.getByText("Esquiva")).toBeTruthy();
    expect(screen.getByText("Corrida")).toBeTruthy();
    expect(screen.getByText("ainda sem efeito na arena")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Perícias" }));
    expect(screen.getByText(/Escalar/)).toBeTruthy();
  });

  test("compares a bag item before equipping", () => {
    render(<CharacterSheet build={hero} editable perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Anel de Proteção/ }));
    expect(screen.getByText(/CA \d+ → \d+/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Equipar" })).toBeTruthy();
  });

  test("labels improved AC, lost movement, neutral comparisons and arcane failure in the equipment view", () => {
    render(<CharacterSheet build={{ ...hero, armorId: "leather", shieldId: null, bag: ["breastplate"] }} editable perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Peitoral de aço/ }));
    const ac = screen.getByTestId("equipment-compare-ac");
    expect(ac.textContent).toMatch(/Melhora/);
    const speed = screen.getByTestId("equipment-compare-speed");
    expect(speed.textContent).toMatch(/9 m → 6 m.*Perda/);
    expect(screen.getByTestId("equipment-compare-asf").textContent).toMatch(/Perda/);
    expect(screen.getByTestId("equipment-compare-damage-dice").textContent).toMatch(/Sem alteração/);
    expect(screen.getByTestId("equipment-compare-armor-check").textContent).toMatch(/Perda/);
  });

  test("equips a bag weapon in hand or as the secondary weapon", () => {
    const perform = vi.fn().mockResolvedValue(hero);
    render(
      <CharacterSheet
        build={{ ...hero, bag: [], secondaryWeaponId: "dagger" }}
        editable
        perform={perform}
      />,
    );
    expect(screen.getByText("Adaga")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Adaga/ }));
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    expect(perform).toHaveBeenCalledWith("c1", { action: "unequip", slot: "weapon2" });

    cleanup();
    const bagPerform = vi.fn().mockResolvedValue(hero);
    render(<CharacterSheet build={{ ...hero, bag: ["dagger"] }} editable perform={bagPerform} />);
    fireEvent.click(screen.getByRole("button", { name: /Adaga/ }));
    expect(screen.getByRole("button", { name: "Equipar na mão" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Equipar como secundária" }));
    expect(bagPerform).toHaveBeenCalledWith("c1", { action: "equip", itemId: "dagger", slot: "weapon2" });
  });

  test("stays read-only during a fight", () => {
    render(<CharacterSheet build={hero} editable={false} perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Anel de Proteção/ }));
    expect(screen.queryByRole("button", { name: "Equipar" })).toBeNull();
    expect(screen.getByText(/só para consulta/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    expect(screen.queryByRole("button", { name: "Editar talentos" })).toBeNull();
  });

  test("swaps a wrong feat and fills the open slot", async () => {
    const performFeats = vi.fn().mockResolvedValue(hero);
    render(<CharacterSheet build={hero} editable perform={vi.fn()} performFeats={performFeats} />);
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar talentos" }));
    const save = screen.getByRole("button", { name: "Salvar talentos" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Corrida/ }));
    fireEvent.click(screen.getByRole("button", { name: /Vitalidade/ }));
    fireEvent.click(screen.getByRole("button", { name: /Foco em Arma\+1/ }));
    fireEvent.change(screen.getByLabelText("Arma do Foco em Arma"), { target: { value: "battleaxe" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(performFeats).toHaveBeenCalledWith("c1", {
      feats: ["dodge", "toughness", "weapon-focus"],
      weaponFocusId: "battleaxe",
    });
    expect(await screen.findByRole("button", { name: "Editar talentos" })).toBeTruthy();
  });

  test("keeps the selection open when saving feats fails", async () => {
    const performFeats = vi.fn().mockRejectedValue(new Error("Falhou"));
    render(
      <CharacterSheet
        build={{ ...hero, feats: ["dodge", "run", "toughness"] }}
        editable
        perform={vi.fn()}
        performFeats={performFeats}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar talentos" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar talentos" }));
    expect(await screen.findByText("Falhou")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salvar talentos" })).toBeTruthy();
  });

  test("allows editing equipment while keeping feats read-only when featsEditable is false", () => {
    render(<CharacterSheet build={hero} editable featsEditable={false} perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Anel de Proteção/ }));
    expect(screen.getByRole("button", { name: "Equipar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    expect(screen.getByText("Esquiva")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar talentos" })).toBeNull();
  });

  test("clears selected item when switching to another party hero", () => {
    const onSelectHero = vi.fn();
    const { rerender } = render(
      <CharacterSheet
        build={hero}
        editable
        party={[
          { id: hero.id, name: hero.name },
          { id: "c2", name: "Sariel" },
        ]}
        onSelectHero={onSelectHero}
        perform={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Anel de Proteção/ }));
    expect(screen.getByRole("button", { name: "Equipar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sariel" }));
    expect(onSelectHero).toHaveBeenCalledWith("c2");
    rerender(
      <CharacterSheet
        build={{ ...hero, id: "c2", name: "Sariel", bag: [] }}
        editable
        party={[
          { id: hero.id, name: hero.name },
          { id: "c2", name: "Sariel" },
        ]}
        onSelectHero={onSelectHero}
        perform={vi.fn()}
      />,
    );
    expect(screen.getByText("Escolha um item para ver o que muda.")).toBeTruthy();
  });

  test("adiciona o segundo GLB e aplica seu novo ID à ficha sem substituir o primeiro", async () => {
    const first = { id: "personal-" + "a".repeat(32) + "-" + "1".repeat(32),
      name: "Paladino", scale: 1, yaw: 0, clips: ["Attack"] };
    const second = { ...first, id: first.id.replace("1".repeat(32), "2".repeat(32)), name: "Guerreiro" };
    const performToken = vi.fn().mockResolvedValue({ ...hero, tokenId: second.id });
    const api = vi.fn()
      .mockResolvedValueOnce(Response.json({ items: [first] }))
      .mockResolvedValueOnce(Response.json({ items: [second, first] }));
    vi.stubGlobal("fetch", api);
    try {
      render(<CharacterSheet build={{ ...hero, tokenId: first.id }} editable performToken={performToken} />);
      fireEvent.click(screen.getByRole("button", { name: "Editar token" }));
      fireEvent.click(await screen.findByText("+ Adicionar GLB"));
      const file = new File(["test"], "Guerreiro.glb");
      Object.defineProperty(file, "stream", { value: () => new Response("test").body });
      fireEvent.change(screen.getByLabelText("Arquivo GLB"), { target: { files: [file] } });
      fireEvent.click(screen.getByText("Adicionar e usar na ficha"));
      expect(await screen.findByText("2 de 10 modelos")).toBeTruthy();
      expect(api.mock.calls[1][0]).toBe("/api/personal-tokens");
      expect(performToken).toHaveBeenCalledWith(hero.id, second.id);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("distingue o token pessoal equipado da prévia e confirma a troca", async () => {
    const items = ["Paladino", "Guerreiro"].map((name, i) => ({
      id: "personal-" + "a".repeat(32) + "-" + String(i).repeat(32),
      name, scale: 1, yaw: 0, clips: ["Attack"],
    }));
    const performToken = vi.fn().mockResolvedValue({ ...hero, tokenId: items[1].id });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ items })));
    try {
      const sheet = (tokenId: string) => (
        <CharacterSheet build={{ ...hero, tokenId }} editable perform={vi.fn()} performToken={performToken} />
      );
      const view = render(sheet(items[0].id));
      fireEvent.click(screen.getByRole("button", { name: "Editar token" }));
      expect(await screen.findByText(/Paladino · Em uso na ficha/)).toBeTruthy();
      fireEvent.click(screen.getByText("Guerreiro"));
      expect(screen.getByTestId("token").getAttribute("data-token")).toBe(items[1].id);
      expect(screen.getByText(/Prévia selecionada/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Salvar token" }));
      expect(performToken).toHaveBeenCalledWith(hero.id, items[1].id);
      view.rerender(sheet(items[1].id));
      expect(await screen.findByText(/Guerreiro · Em uso na ficha/)).toBeTruthy();
      expect(screen.queryByText(/Prévia selecionada/)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("opens token editor from PaperDoll, previews live, cancels, and saves a new token", async () => {
    const performToken = vi.fn().mockResolvedValue({ ...hero, tokenId: "solar-fighter-f" });
    render(<CharacterSheet build={hero} editable perform={vi.fn()} performToken={performToken} />);

    expect(screen.getByTestId("token").getAttribute("data-token")).toBe("solar-fighter-m");
    fireEvent.click(screen.getByRole("button", { name: "Editar token" }));

    const save = screen.getByRole("button", { name: "Salvar token" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Guerreira · feminino/ }));
    expect(screen.getByTestId("token").getAttribute("data-token")).toBe("solar-fighter-f");
    expect(screen.getByText("Prévia")).toBeTruthy();
    expect(save.disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByTestId("token").getAttribute("data-token")).toBe("solar-fighter-m");
    expect(save.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Guerreira · feminino/ }));
    fireEvent.click(save);
    expect(performToken).toHaveBeenCalledWith("c1", "solar-fighter-f");
    await screen.findByRole("button", { name: "Salvar token" });
  });

  test("keeps token draft selected when saving fails and stays read-only when tokenEditable is false", async () => {
    const performToken = vi.fn().mockRejectedValue(new Error("Falha ao salvar token"));
    render(<CharacterSheet build={hero} editable perform={vi.fn()} performToken={performToken} />);

    fireEvent.click(screen.getByRole("button", { name: "Token" }));
    fireEvent.click(screen.getByRole("button", { name: /Cavaleiro/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar token" }));

    expect(await screen.findByText("Falha ao salvar token")).toBeTruthy();
    expect(screen.getByTestId("token").getAttribute("data-token")).toBe("knight");

    cleanup();
    render(<CharacterSheet build={hero} editable tokenEditable={false} perform={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Editar token" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Token" }));
    expect(screen.getByText("Guerreiro · masculino")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Salvar token" })).toBeNull();
  });

  test("displays Turn Undead per day, Divine Metamagic choice, and stacked Extra Turning on a Cleric sheet", async () => {
    const cleric: CharacterBuild = {
      ...hero,
      id: "cleric-1",
      name: "Jozan",
      classId: "cleric",
      level: 9,
      baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 15, cha: 14 },
      feats: [
        "extend-spell",
        "persistent-spell",
        "divine-metamagic",
        "extra-turning",
        "extra-turning",
      ],
      divineMetamagicFeatId: "persistent-spell",
      weaponId: "mace",
    };
    const performFeats = vi.fn().mockResolvedValue(cleric);
    render(
      <CharacterSheet
        build={cleric}
        editable
        perform={vi.fn()}
        performFeats={performFeats}
      />,
    );

    expect(screen.getByText("Expulsões/dia")).toBeTruthy();
    expect(screen.getByText("13")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Talentos" }));
    expect(screen.getByText("Metamagia Divina (Magia Persistente)")).toBeTruthy();
    expect(screen.getByText("Expulsão Adicional ×2")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Editar talentos" }));
    fireEvent.change(screen.getByLabelText("Talento metamágico da Metamagia Divina"), {
      target: { value: "extend-spell" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar talentos" }));

    expect(performFeats).toHaveBeenCalledWith("cleric-1", {
      feats: [
        "extend-spell",
        "persistent-spell",
        "divine-metamagic",
        "extra-turning",
        "extra-turning",
      ],
      divineMetamagicFeatId: "extend-spell",
    });

    // Skills tab shows Cleric's specific Knowledge class skills (and omits unrelated untrained ones)
    fireEvent.click(screen.getByRole("button", { name: "Perícias" }));
    expect(screen.getByText("Conhecimento (Religião)")).toBeTruthy();
    expect(screen.getByText("Conhecimento (Arcano)")).toBeTruthy();
    expect(screen.getByText("Conhecimento (Planos)")).toBeTruthy();
    expect(screen.queryByText("Conhecimento (Geografia)")).toBeNull();
  });

  test("displays Radiant Servant greater turnings, searches Complete Divine prestige classes, and lets Clerics pick domains", () => {
    const radiantCleric: CharacterBuild = {
      ...hero,
      id: "cleric-pelor",
      name: "Solarius",
      classId: "cleric",
      level: 9,
      alignment: "NB",
      baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 16, cha: 16 },
      skillRanks: { heal: 5, "knowledge-religion": 9 },
      feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic"],
      domains: ["domain:sun", "domain:healing"],
      weaponId: "mace",
      classes: [
        { classId: "cleric", level: 6 },
        { classId: "radiant-servant-of-pelor", level: 3 },
      ],
    };

    render(<CharacterSheet build={radiantCleric} editable perform={vi.fn()} />);

    expect(screen.getByText("Expulsões Maiores/dia")).toBeTruthy();
    expect(screen.getByText("6")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Classes" }));
    fireEvent.change(screen.getByLabelText("Buscar classe de prestígio"), {
      target: { value: "Inquisidor" },
    });
    expect(screen.getByText("Inquisidor da Igreja")).toBeTruthy();
    expect(screen.queryByText("Arqueiro Arcano")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Magias" }));
    expect(screen.getByText(/Domínio do Sol · Domínio da Cura/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Escolher domínios/i }));
    expect(screen.getByRole("button", { name: "Salvar domínios" })).toBeTruthy();
  });

  test("lets editable characters change alignment inline while respecting active class restrictions", async () => {
    const clericLg: CharacterBuild = {
      ...hero,
      id: "cleric-align-1",
      name: "Aurelius",
      classId: "cleric",
      level: 6,
      alignment: "LB",
      weaponId: "mace",
    };
    const performAlignment = vi.fn().mockResolvedValue({ ...clericLg, alignment: "NB" });

    render(
      <CharacterSheet
        build={clericLg}
        editable
        perform={vi.fn()}
        performAlignment={performAlignment}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Editar tendência" }));
    fireEvent.click(screen.getByRole("button", { name: "Neutro e Bom" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar tendência" }));

    expect(performAlignment).toHaveBeenCalledWith("cleric-align-1", "NB");

    // Radiant Servant of Pelor locks incompatible alignments in the picker
    cleanup();
    const radiant: CharacterBuild = {
      ...clericLg,
      alignment: "NB",
      domains: ["domain:sun", "domain:healing"],
      classes: [
        { classId: "cleric", level: 6 },
        { classId: "radiant-servant-of-pelor", level: 1 },
      ],
    };
    render(<CharacterSheet build={radiant} editable perform={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Editar tendência" }));
    expect((screen.getByRole("button", { name: "Leal e Bom" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Neutro e Bom" }) as HTMLButtonElement).disabled).toBe(false);

    // Alignment editing is hidden when alignmentEditable is false
    cleanup();
    render(
      <CharacterSheet
        build={clericLg}
        editable
        alignmentEditable={false}
        perform={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Editar tendência" })).toBeNull();
  });

  test("offers a direct shortcut from header and Classes tab to configure Cleric domains", () => {
    const clericNoDomains: CharacterBuild = {
      ...hero,
      id: "cleric-nodom",
      name: "Darius",
      classId: "cleric",
      level: 6,
      alignment: "NB",
      skillRanks: { heal: 5, "knowledge-religion": 9 },
      feats: ["extra-turning"],
      weaponId: "mace",
    };
    render(<CharacterSheet build={clericNoDomains} editable perform={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Classes" }));
    fireEvent.change(screen.getByLabelText("Buscar classe de prestígio"), {
      target: { value: "Pelor" },
    });
    expect(screen.getByText(/Acesso ao Domínio do Sol/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Escolher domínio/i }));
    expect(screen.getByRole("button", { name: "Salvar domínios" })).toBeTruthy();
  });

  test("displays patron deity in header and limits Cleric domain and alignment editors to deity rules", () => {
    const pelorCleric: CharacterBuild = {
      ...hero,
      id: "cleric-pelor-deity",
      name: "Jozan",
      classId: "cleric",
      level: 6,
      alignment: "NB",
      deityId: "pelor",
      domains: ["domain:sun", "domain:healing"],
      weaponId: "mace",
    };
    render(<CharacterSheet build={pelorCleric} editable perform={vi.fn()} />);

    expect(screen.getByText(/Pelor \(Deus do Sol · Arma predileta: Maça\)/)).toBeTruthy();

    // Alignment editor enforces Pelor's 1-step rule (LB/NB/CB allowed, LM/N disabled)
    fireEvent.click(screen.getByRole("button", { name: "Editar tendência" }));
    expect((screen.getByRole("button", { name: "Leal e Bom" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Leal e Mau" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Neutro" }) as HTMLButtonElement).disabled).toBe(true);

    // Domain editor lists only Pelor's 4 domains (Sol, Cura, Bem, Força) — not Viagem
    fireEvent.click(screen.getByRole("button", { name: "Editar domínios" }));
    expect(screen.getByText(/domínios de Pelor/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sol" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Força" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Viagem" })).toBeNull();
  });

  test("displays classic physical traits & ownerName in header and saves profile edits from Perfil tab", async () => {
    const gaspar: CharacterBuild = {
      ...hero,
      id: "gaspar-1",
      name: "Gaspar Stronghorn",
      ownerName: "Rogerio Azevedo",
      classId: "cleric",
      deityId: "pelor",
      domains: ["domain:sun", "domain:healing"],
      profile: {
        gender: "Masculino",
        age: 40,
        heightCm: 175,
        weightKg: 70,
        eyes: "Castanhos",
        hair: "Brancos",
        skin: "Branca",
      },
      portrait: { kind: "gallery", id: "human-cleric-m-elder" },
    };
    const performProfile = vi.fn().mockResolvedValue({
      ...gaspar,
      profile: { ...gaspar.profile, age: 41 },
    });

    render(
      <CharacterSheet
        build={gaspar}
        editable
        perform={vi.fn()}
        performProfile={performProfile}
      />,
    );

    expect(screen.getByText("Rogerio Azevedo")).toBeTruthy();
    expect(screen.getByText("40 anos")).toBeTruthy();
    expect(screen.getByText("175 cm")).toBeTruthy();
    expect(screen.getByText("70 kg")).toBeTruthy();
    expect(screen.getByText("Brancos")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Perfil" }));
    fireEvent.change(screen.getByLabelText("Idade (anos)"), { target: { value: "41" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar perfil" }));

    expect(performProfile).toHaveBeenCalledWith(
      "gaspar-1",
      expect.objectContaining({
        name: "Gaspar Stronghorn",
        profile: expect.objectContaining({ age: 41, heightCm: 175 }),
      }),
    );
  });

  test("displays Contemplative stats, honest feature badges, 4-domain selector, and restricts GM ritual approval toggle to GM mode", async () => {
    const contemplativeHero: CharacterBuild = {
      ...hero,
      id: "contemplative-pelor-1",
      name: "Serafim",
      classId: "cleric",
      level: 20,
      alignment: "NB",
      deityId: "pelor",
      domains: ["domain:sun", "domain:healing", "domain:good", "domain:strength"],
      baseScores: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 12 },
      levelScores: { wis: 5 },
      skillRanks: { "knowledge-religion": 13, concentration: 13 },
      feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic", "iron-will"],
      weaponId: "mace",
      gmApprovedRituals: ["contemplative-divine-contact"],
      classes: [
        { classId: "cleric", level: 10 },
        { classId: "contemplative", level: 10 },
      ],
    };

    render(<CharacterSheet build={contemplativeHero} editable perform={vi.fn()} />);

    // StatBlock displays RM 25, Plenitude Divina 40 PV/dia, Extraplanar (Nativo), RD 10/magic
    expect(screen.getByText("RM 25")).toBeTruthy();
    expect(screen.getByText("40 PV/dia")).toBeTruthy();
    expect(screen.getByText("Extraplanar (Nativo)")).toBeTruthy();
    expect(screen.getByText("RD 10/magic")).toBeTruthy();

    // ClassesPanel displays Contemplative features with honest badges (Corpo Eterno -> Ficha) and hides GM ritual toggle for regular players
    fireEvent.click(screen.getByRole("button", { name: "Classes" }));
    expect(screen.getByText("Capacidades do Contemplativo (nv 10)")).toBeTruthy();
    expect(screen.getByText(/Nv 9 · Corpo Eterno/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Aprovar contato\/ritual|Revogar aprovação GM/i })).toBeNull();

    // SpellsPanel shows 4/4 selectable domains helper text for Contemplativo nv 1/6
    fireEvent.click(screen.getByRole("button", { name: "Magias" }));
    fireEvent.click(screen.getByRole("button", { name: /Escolher domínios \(4\/4\)/i }));
    expect(screen.getByText(/inclui \+2 de Contemplativo nv 1\/6/i)).toBeTruthy();

    // GM mode (gmRitualEditable=true) shows ritual approval button and dispatches set-ritual-approval
    cleanup();
    const cleric10: CharacterBuild = {
      ...contemplativeHero,
      id: "cleric-10-gm",
      level: 10,
      domains: ["domain:sun", "domain:healing"],
      gmApprovedRituals: undefined,
      classes: [
        { classId: "cleric", level: 9 },
        { classId: "druid", level: 1 },
      ],
    };
    const performClass = vi.fn().mockResolvedValue({
      ...cleric10,
      gmApprovedRituals: ["contemplative-divine-contact"],
    });
    render(
      <CharacterSheet
        build={cleric10}
        editable
        gmRitualEditable
        perform={vi.fn()}
        performClass={performClass}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Classes" }));
    fireEvent.change(screen.getByLabelText("Buscar classe de prestígio"), {
      target: { value: "Contemplativo" },
    });
    // Dual divine base classes expose progression selector
    expect(screen.getByLabelText("Progressão avançada por Contemplativo")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar contato/ritual (GM)" }));
    expect(performClass).toHaveBeenCalledWith("cleric-10-gm", {
      action: "set-ritual-approval",
      ritualId: "contemplative-divine-contact",
      approved: true,
    });
  });
});
