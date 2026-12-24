import { describe, expect, it } from "vitest";
import {
  compileMapDraftToArenaMap,
  projectMapVisualForViewer,
} from "@/lib/game/gm-campaign/map-draft";
import {
  applyMapRevisionPatch,
  compileBlueprintToMapDraft,
  mapBlueprintSchema,
  mapRevisionPatchSchema,
  sanitizeExternalMapDraft,
} from "./map-blueprint";
import { lintMapDraft, MAP_V1_LIGHTING_LIMITATION } from "./map-lint";

function buildCamaraDoSinoBlueprint() {
  return mapBlueprintSchema.parse({
    title: "Câmara do Sino",
    width: 20,
    height: 16,
    floorStyle: "stone",
    ambientLight: "darkness",
    baseFill: "walls",
    rooms: [
      { id: "entrada", label: "Átrio de Entrada", x: 1, y: 1, width: 5, height: 5 },
      { id: "tesouro", label: "Sala do Baú", x: 9, y: 1, width: 5, height: 5 },
      { id: "ritual", label: "Câmara do Sino", x: 12, y: 9, width: 7, height: 6 },
      {
        id: "alcova-secreta",
        label: "Alcova do Ritual Secreto",
        x: 1,
        y: 10,
        width: 4,
        height: 4,
        secret: true,
        secretNotes: "Passagem oculta usada pelos cultistas.",
      },
    ],
    corridors: [
      // Corredor entre entrada e sala do baú
      { id: "corr-norte", points: [{ x: 6, y: 3 }, { x: 8, y: 3 }], width: 1 },
      // Corredor em L entre sala do baú e câmara do sino
      {
        id: "corr-l",
        points: [
          { x: 11, y: 6 },
          { x: 11, y: 8 },
          { x: 15, y: 8 },
          { x: 15, y: 9 },
        ],
        width: 1,
      },
      // Corredor secreto ligando câmara do sino à alcova secreta
      {
        id: "corr-secreto",
        points: [
          { x: 5, y: 12 },
          { x: 11, y: 12 },
        ],
        width: 1,
      },
    ],
    doors: [
      { id: "porta-1", cell: "7,3", orientation: "v", state: "closed", label: "Porta de Ferro" },
      { id: "porta-2", cell: "15,8", orientation: "h", state: "closed", label: "Portal do Sino" },
      {
        id: "porta-sec",
        cell: "11,12",
        orientation: "v",
        state: "secret",
        label: "Fenda Secreta",
        // Tentativa proposital de passar public para testar que o compilador força gm-secret!
        visibility: "public",
      },
    ],
    props: [
      {
        id: "bau-mimico",
        kind: "chest",
        label: "Baú Suspeito",
        cell: "11,2",
        notes: "SEGREDO GM: Mímico adormecido até alguém tocar a tranca.",
      },
      { id: "altar-sino", kind: "shelf", label: "Altar do Sino", cell: "18,12" },
      { id: "velas-1", kind: "candles", label: "Velas rituais (decor)", cell: "18,11" },
      { id: "velas-2", kind: "candles", label: "Velas rituais (decor)", cell: "18,13" },
    ],
    elevations: [
      // Patamar elevado de 5ft com escada ortogonalmente adjacente válida
      { cell: "17,11", elevationFeet: 5, kind: "ledge" },
      { cell: "17,12", elevationFeet: 5, kind: "ledge" },
      { cell: "17,13", elevationFeet: 5, kind: "ledge" },
      { cell: "16,12", elevationFeet: 0, kind: "stairs" },
    ],
    spawns: [
      { id: "p1", kind: "party", cell: "2,2", label: "Herói 1" },
      { id: "p2", kind: "party", cell: "3,2", label: "Herói 2" },
      { id: "p3", kind: "party", cell: "2,3", label: "Herói 3" },
      { id: "p4", kind: "party", cell: "3,3", label: "Herói 4" },
      { id: "e1", kind: "enemy", cell: "15,12", label: "Acolito do Sino" },
    ],
    notes: [
      {
        id: "nota-mimico",
        cell: "11,2",
        text: "Segredo: CD 20 Observar nota dentes sob a tampa.",
        visibility: "gm-secret",
      },
    ],
  });
}

describe("map-blueprint compiler & map-lint", () => {
  it("compila Câmara do Sino 20x16 com 3 salas, corredor L, portas, porta secreta, escada e preview ASCII sem erros", () => {
    const bp = buildCamaraDoSinoBlueprint();
    const compiledBp = compileBlueprintToMapDraft(bp);

    expect(compiledBp.errors).toEqual([]);
    // Forçou visibility="gm-secret" na porta secreta e emitiu aviso
    expect(compiledBp.warnings.some((w) => w.includes("gm-secret"))).toBe(true);
    const secretDoor = compiledBp.draft.doors.find((d) => d.id === "porta-sec");
    expect(secretDoor?.visibility).toBe("gm-secret");

    const lint = lintMapDraft(compiledBp.draft);
    expect(lint.valid).toBe(true);
    expect(lint.errors).toEqual([]);
    expect(lint.stats.width).toBe(20);
    expect(lint.stats.height).toBe(16);
    expect(lint.stats.secretDoorCount).toBe(1);
    expect(lint.stats.partySpawnCount).toBe(4);
    expect(lint.stats.unreachableOpenCells).toBe(0);

    // Aviso explícito e honesto de que velas/estante NÃO emitem iluminação dinâmica
    expect(
      lint.warnings.some((w) => w.includes("decorativos") && w.includes("NÃO emitem iluminação")),
    ).toBe(true);
    expect(lint.limitations).toContain(MAP_V1_LIGHTING_LIMITATION);

    // Compila sem erros pelo motor oficial do DVinte
    const arena = compileMapDraftToArenaMap(compiledBp.draft);
    expect(arena.errors).toEqual([]);
    expect(arena.map.terrainLayout?.transitions.some((t) => t.mode === "stairs")).toBe(true);

    // Projeção de jogador nunca vaza porta secreta, notas do baú ou spawns inimigos
    const playerVisual = projectMapVisualForViewer(compiledBp.draft, "player");
    expect(playerVisual.doors.some((d) => d.id === "porta-sec")).toBe(false);
    expect(playerVisual.walls).toContain("11,12");
    expect(playerVisual.spawns).toEqual([]);
    const chestForPlayer = playerVisual.props.find((p) => p.id === "bau-mimico");
    expect(chestForPlayer).toBeDefined();
    expect(chestForPlayer?.notes).toBeUndefined();

    // Preview ASCII inclui elementos principais e legenda
    expect(lint.asciiPreview).toContain("@");
    expect(lint.asciiPreview).toContain("B");
    expect(lint.asciiPreview).toContain("?");
    expect(lint.asciiPreview).toContain("=");
    expect(lint.asciiPreview).toContain("Legenda:");
  });

  it("detecta salas desconectadas via BFS e reporta aviso claro", () => {
    const bp = mapBlueprintSchema.parse({
      title: "Salas Isoladas",
      width: 12,
      height: 10,
      baseFill: "walls",
      rooms: [
        { id: "r1", x: 1, y: 1, width: 3, height: 3 },
        { id: "r2", x: 7, y: 5, width: 3, height: 3 },
      ],
      spawns: [{ id: "p1", kind: "party", cell: "2,2" }],
    });
    const { draft } = compileBlueprintToMapDraft(bp);
    const lint = lintMapDraft(draft);
    expect(lint.valid).toBe(true);
    expect(lint.stats.unreachableOpenCells).toBe(9);
    expect(lint.warnings.some((w) => w.includes("inacessíveis"))).toBe(true);
  });

  it("aplica patch cirúrgico de revisão preservando o restante do mapa", () => {
    const { draft } = compileBlueprintToMapDraft(buildCamaraDoSinoBlueprint());
    const patch = mapRevisionPatchSchema.parse({
      setMeta: { title: "Câmara do Sino — Revisada" },
      upsertProps: [
        {
          id: "bau-mimico",
          kind: "chest",
          label: "Baú do Mímico (movido)",
          cell: "12,2",
          notes: "Moveu 1 célula para leste.",
        },
      ],
      removeNoteIds: ["nota-mimico"],
      upsertNotes: [
        {
          id: "nota-2",
          cell: "12,2",
          text: "Mímico ataca ao abrir.",
          visibility: "gm-secret",
        },
      ],
    });

    const applied = applyMapRevisionPatch(draft, patch);
    expect(applied.draft.title).toBe("Câmara do Sino — Revisada");
    expect(applied.draft.props.find((p) => p.id === "bau-mimico")?.cell).toBe("12,2");
    expect(applied.draft.notes.map((n) => n.id)).toEqual(["nota-2"]);
    // Original imutável
    expect(draft.props.find((p) => p.id === "bau-mimico")?.cell).toBe("11,2");

    const lint = lintMapDraft(applied.draft);
    expect(lint.valid).toBe(true);
  });

  it("remove backgroundUrl externa ao sanitizar draft recebido via MCP", () => {
    const { draft } = compileBlueprintToMapDraft(buildCamaraDoSinoBlueprint());
    draft.floor.backgroundUrl = "https://evil.example/ssrf.png";
    const { draft: clean, warnings } = sanitizeExternalMapDraft(draft);
    expect(clean.floor.backgroundUrl).toBeUndefined();
    expect(warnings.some((w) => w.includes("Imagem de fundo foi removida"))).toBe(true);
  });
});
