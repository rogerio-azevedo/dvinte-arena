import { describe, expect, it } from "vitest";
import { validateTerrainLayout } from "@/lib/rules/terrain";
import {
  compileMapDraftToArenaMap,
  createBlankMapDraft,
  generateMapThumbnailSvg,
  isSafeMapBackgroundUrl,
  mapDraftFromPreset,
  projectMapDraftForPlayer,
  projectMapVisualForViewer,
} from "./map-draft";
import { GM_MAP_PRESETS } from "./presets";

describe("Onda C1 · MapDraft, compilador ArenaMap/TerrainLayout e segurança", () => {
  it("compila masmorra em branco com 3 salas, paredes, 2 baús, portas, escada e plataforma sem erros de colisão/terreno", () => {
    const draft = createBlankMapDraft({
      title: "Masmorra das Três Salas",
      width: 16,
      height: 12,
      floorStyle: "stone",
      ambientLight: "darkness",
    });

    // Paredes separando 3 salas + corredor
    draft.walls = [
      "5,0", "5,1", "5,2", "5,4", "5,5", "5,6",
      "10,0", "10,1", "10,2", "10,4", "10,5", "10,6",
      "0,6", "1,6", "2,6", "3,6", "4,6",
    ];

    // Portas: uma fechada, uma aberta e uma secreta (GM-only)
    draft.doors = [
      { id: "d1", cell: "5,3", orientation: "v", state: "closed", visibility: "public" },
      { id: "d2", cell: "10,3", orientation: "v", state: "open", visibility: "public" },
      { id: "d3", cell: "3,6", orientation: "h", state: "secret", visibility: "gm-secret" },
    ];

    // Dois baús (bloqueiam passo mas NÃO bloqueiam visão!) + velas puramente decorativas
    draft.props = [
      {
        id: "p-chest-1",
        kind: "chest",
        label: "Baú do Altar",
        cell: "2,2",
        scale: 1,
        rotationDeg: 0,
        blocksMovement: true,
        blocksVision: false,
        visibility: "public",
      },
      {
        id: "p-chest-2",
        kind: "chest",
        label: "Baú Oculto",
        cell: "13,2",
        scale: 1,
        rotationDeg: 90,
        blocksMovement: true,
        blocksVision: false,
        visibility: "gm-secret",
        notes: "SEGREDO_BAU_ARMADILHADO",
      },
      {
        id: "p-decor",
        kind: "candles",
        label: "Velas",
        cell: "7,3",
        scale: 1,
        rotationDeg: 0,
        blocksMovement: false,
        blocksVision: false,
        visibility: "public",
      },
    ];

    // Plataforma 5' + Escada conectando térreo à plataforma
    draft.elevations = [
      { cell: "12,8", elevationFeet: 5, kind: "ledge" },
      { cell: "13,8", elevationFeet: 5, kind: "ledge" },
      { cell: "11,8", elevationFeet: 0, kind: "stairs" },
    ];

    draft.spawns = [
      { id: "sp-h1", kind: "party", cell: "1,2" },
      { id: "sp-e1", kind: "enemy", cell: "12,8" },
    ];

    draft.secretZones = [
      { id: "sz1", label: "CAMARA_SECRETA_GM", cells: ["14,1", "14,2"], notes: "Tesouro escondido" },
    ];
    draft.notes = [
      { id: "n1", cell: "7,3", text: "Inscrição visível", visibility: "public" },
      { id: "n2", cell: "5,3", text: "SENHA_SECRETA_PORTA", visibility: "gm-secret" },
    ];

    const compiled = compileMapDraftToArenaMap(draft, { revisionTag: "test-v1" });
    expect(compiled.errors).toEqual([]);
    expect(validateTerrainLayout(compiled.map)).toEqual([]);

    // Porta fechada e secreta bloqueiam movimento; porta aberta fica transitável!
    expect(compiled.map.walls).toContain("5,3");
    expect(compiled.map.walls).toContain("3,6");
    expect(compiled.map.walls).not.toContain("10,3");

    // Baú bloqueia passo mas fica em transparentWalls (não bloqueia visão no Cloud of War)
    expect(compiled.map.walls).toContain("2,2");
    expect(compiled.map.transparentWalls).toContain("2,2");

    // Decoração (velas) não bloqueia movimento nem visão
    expect(compiled.map.walls).not.toContain("7,3");

    // TerrainLayout compilado com plataforma + escada bidirecional
    expect(compiled.map.terrainLayout).toBeDefined();
    expect(
      compiled.map.terrainLayout!.transitions.some(
        (t) => t.from === "11,8" && t.to === "12,8" && t.mode === "stairs",
      ),
    ).toBe(true);
    expect(
      compiled.map.terrainLayout!.transitions.some(
        (t) => t.from === "12,8" && t.to === "11,8" && t.mode === "stairs",
      ),
    ).toBe(true);

    // Thumbnail SVG é determinística e não vaza segredos
    const svg = generateMapThumbnailSvg(draft);
    expect(svg).toContain("<svg");
    expect(svg).not.toContain("CAMARA_SECRETA_GM");
    expect(svg).not.toContain("SEGREDO_BAU_ARMADILHADO");

    // Projeção de jogador oculta absolutamente todos os segredos (porta secreta vira parede comum)
    const playerDraft = projectMapDraftForPlayer(draft);
    const playerVisual = projectMapVisualForViewer(draft, "player");
    const serialized = JSON.stringify({ playerDraft, playerVisual });
    expect(serialized).not.toContain("CAMARA_SECRETA_GM");
    expect(serialized).not.toContain("SEGREDO_BAU_ARMADILHADO");
    expect(serialized).not.toContain("SENHA_SECRETA_PORTA");
    expect(playerDraft.doors.map((d) => d.id)).toEqual(["d1", "d2"]);
    expect(playerDraft.walls).toContain("3,6");
    expect(playerVisual.props.map((p) => p.id)).toEqual(["p-chest-1", "p-decor"]);
  });

  it("clona modelo global com verticalidade (vertical-arena) sem alterar o original", () => {
    const original = GM_MAP_PRESETS.find((p) => p.id === "vertical-arena")!;
    const beforeWalls = [...original.map.walls];

    const cloned = mapDraftFromPreset("vertical-arena", "Torre da Campanha");
    cloned.draft.walls.push("0,0");

    expect(original.map.walls).toEqual(beforeWalls);
    expect(cloned.draft.elevations.length).toBeGreaterThan(0);
    expect(cloned.draft.elevations.some((e) => e.kind === "ramp")).toBe(true);
    const compiled = compileMapDraftToArenaMap(cloned.draft);
    expect(compiled.errors).toEqual([]);
  });

  it("rejeita erros de geometria (parede+elevação, rampa isolada ou spawn em parede)", () => {
    const draft = createBlankMapDraft({ title: "Inválido", width: 10, height: 10 });
    draft.walls = ["2,2"];
    draft.elevations = [
      { cell: "2,2", elevationFeet: 5, kind: "ledge" },
      { cell: "6,6", elevationFeet: 0, kind: "ramp", rampDirection: "e" },
    ];
    draft.spawns = [{ id: "s1", kind: "party", cell: "2,2" }];

    const compiled = compileMapDraftToArenaMap(draft);
    expect(compiled.errors.length).toBeGreaterThanOrEqual(3);
  });

  it("valida URLs de fundo de mapa contra hotlinks externos e cross-tenant (Onda C2)", () => {
    const campA = "11111111-1111-4111-8111-111111111111";
    const campB = "22222222-2222-4222-8222-222222222222";
    const assetId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    expect(isSafeMapBackgroundUrl("/maps/ruins.jpg", campA)).toBe(true);
    expect(
      isSafeMapBackgroundUrl(`/api/mesa/${campA}/assets/${assetId}/file`, campA),
    ).toBe(true);

    // Cross-tenant, externo, data/javascript e path traversal bloqueados
    expect(
      isSafeMapBackgroundUrl(`/api/mesa/${campB}/assets/${assetId}/file`, campA),
    ).toBe(false);
    expect(isSafeMapBackgroundUrl("https://evil.example/map.png", campA)).toBe(false);
    expect(isSafeMapBackgroundUrl("javascript:alert(1)", campA)).toBe(false);
    expect(isSafeMapBackgroundUrl("/maps/../secret.png", campA)).toBe(false);
  });
});
