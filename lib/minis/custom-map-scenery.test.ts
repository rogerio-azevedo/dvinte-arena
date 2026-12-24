import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  compileMapDraftToArenaMap,
  createBlankMapDraft,
  filterCustomVisualForPlayer,
  projectMapVisualForViewer,
} from "@/lib/game/gm-campaign/map-draft";
import { buildCustomMapScenery } from "./custom-map-scenery";

describe("buildCustomMapScenery — props KayKit, fog culling e ausência de caixas duplicadas", () => {
  it("renderiza props em 3D (carroça, caixotes, pilares, parapeitos), marca fogWorldPos em paredes/portas/elevações/props e não duplica caixas sobre props bloqueantes", async () => {
    const draft = createBlankMapDraft({
      title: "Pátio da Caravana 18×12",
      width: 18,
      height: 12,
      floorStyle: "stone",
      ambientLight: "dim",
    });
    draft.walls = ["8,1", "8,2"];
    draft.doors = [
      {
        id: "d-1",
        cell: "8,5",
        orientation: "v",
        state: "closed",
        visibility: "public",
      },
      {
        id: "d-sec",
        cell: "8,3",
        orientation: "v",
        state: "secret",
        visibility: "gm-secret",
      },
    ];
    draft.props = [
      {
        id: "p-wagon",
        kind: "wheelbarrow",
        cell: "5,5",
        scale: 1,
        rotationDeg: 0,
        blocksMovement: true,
        blocksVision: false,
        visibility: "public",
      },
      {
        id: "p-crate",
        kind: "crate",
        cell: "6,5",
        scale: 1,
        rotationDeg: 0,
        blocksMovement: true,
        blocksVision: false,
        visibility: "public",
      },
      {
        id: "p-pillar",
        kind: "pillar",
        cell: "10,4",
        scale: 1,
        rotationDeg: 0,
        blocksMovement: true,
        blocksVision: true,
        visibility: "public",
      },
      {
        id: "p-parapet",
        kind: "fence-stone",
        cell: "10,7",
        scale: 1,
        rotationDeg: 0,
        blocksMovement: true,
        blocksVision: false,
        visibility: "public",
      },
      {
        id: "p-secret",
        kind: "chest",
        cell: "13,2",
        scale: 1,
        rotationDeg: 0,
        blocksMovement: true,
        blocksVision: false,
        visibility: "gm-secret",
      },
    ];
    draft.elevations = [
      { cell: "12,6", elevationFeet: 5, kind: "ledge" },
      { cell: "11,6", elevationFeet: 0, kind: "ramp", rampDirection: "e" },
    ];
    draft.spawns = [{ id: "sp-1", kind: "party", cell: "2,5" }];

    const compiled = compileMapDraftToArenaMap(draft);
    expect(compiled.errors).toEqual([]);

    // Bloqueios dos props entram em compiled.map.walls (colisão lógica), mas NÃO em visual.walls (sem caixas genéricas duplicadas!)
    expect(compiled.map.walls).toContain("5,5");
    expect(compiled.map.walls).toContain("10,4");
    expect(compiled.visual.walls).not.toContain("5,5");
    expect(compiled.visual.walls).not.toContain("10,4");

    const loadedUrls: string[] = [];
    const fakeLoader = async (url: string) => {
      loadedUrls.push(url);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0xffffff }),
      );
      const g = new THREE.Group();
      g.add(mesh);
      return g;
    };

    const gmVisual = projectMapVisualForViewer(draft, "gm");
    const group = new THREE.Group();
    const built = buildCustomMapScenery(group, gmVisual, compiled.map, () => true, fakeLoader);

    // Antes do GLTF carregar, todos os fallbacks + paredes + portas + elevações já têm fogWorldPos
    const taggedBefore: THREE.Object3D[] = [];
    group.traverse((obj) => {
      if (obj.userData.fogWorldPos) taggedBefore.push(obj);
    });
    expect(taggedBefore.length).toBeGreaterThanOrEqual(10);

    // Simula que um objeto foi ocultado pelo Cloud of War antes de o GLTF terminar de carregar
    for (const obj of taggedBefore) {
      obj.visible = false;
    }

    await built.ready;

    // Carregou os ativos KayKit esperados (wheelbarrow, crate, pillar, fence_stone, chest)
    expect(loadedUrls.some((u) => u.endsWith("/wheelbarrow.gltf"))).toBe(true);
    expect(loadedUrls.some((u) => u.endsWith("/crate_A_big.gltf"))).toBe(true);
    expect(loadedUrls.some((u) => u.endsWith("/pillar.gltf.glb"))).toBe(true);
    expect(loadedUrls.some((u) => u.endsWith("/fence_stone_straight.gltf"))).toBe(true);
    expect(built.gridMaterial).toBeInstanceOf(THREE.LineBasicMaterial);

    // Objetos substituídos pelo GLTF preservam visible=false (não furam o fog!) e mantêm fogWorldPos
    const taggedAfter: THREE.Object3D[] = [];
    group.traverse((obj) => {
      if (obj.userData.fogWorldPos) taggedAfter.push(obj);
    });
    expect(taggedAfter.length).toBeGreaterThanOrEqual(10);
    expect(taggedAfter.every((o) => o.visible === false)).toBe(true);

    // Projeção jogador remove spawns, prop secreto e disfarça porta secreta como parede
    const playerVisual = filterCustomVisualForPlayer(gmVisual);
    expect(playerVisual.spawns).toEqual([]);
    expect(playerVisual.props.some((p) => p.id === "p-secret")).toBe(false);
    expect(playerVisual.doors.some((d) => d.id === "d-sec")).toBe(false);
    expect(playerVisual.walls).toContain("8,3");
  });
});
