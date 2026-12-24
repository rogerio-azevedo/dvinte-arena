import * as THREE from "three";
import { describe, expect, test } from "vitest";
import { VERTICAL_ARENA_MAP } from "@/lib/game/arena-vertical-map";
import {
  CELL_VISION_CODE,
  LIGHT_SOURCE_PRESETS,
  buildViewerVisionProjection,
  createInitialSessionVisionState,
  resolveVisionProfile,
} from "@/lib/rules/vision";
import { CAMPFIRE_CELL, CAMPFIRE_CLEARING_MAP } from "@/lib/tabletop/scene";
import {
  CloudOfWarLayer,
  applyDarkvisionTint,
  clearDarkvisionTint,
  encodeCellVisionRgba,
  lightRigForAmbient,
} from "./cloud-of-war";

describe("3D Cloud of War layer & darkvision visual helpers", () => {
  test("encodes cell vision states cleanly into RGBA channels", () => {
    expect(encodeCellVisionRgba(CELL_VISION_CODE.unexplored)).toEqual([0, 0, 0, 1]);
    expect(encodeCellVisionRgba(CELL_VISION_CODE.explored)).toEqual([1, 0, 0, 0.85]);
    expect(encodeCellVisionRgba(CELL_VISION_CODE["visible-darkvision"])).toEqual([1, 1, 1, 0.25]);
    expect(encodeCellVisionRgba(CELL_VISION_CODE["visible-dim"])).toEqual([1, 1, 0, 0.52]);
    expect(encodeCellVisionRgba(CELL_VISION_CODE["visible-bright"])).toEqual([1, 1, 0, 0]);
  });

  test("CloudOfWarLayer builds non-raycastable dual meshes, syncs DataTexture, interpolates, and disposes", () => {
    const layer = new CloudOfWarLayer(CAMPFIRE_CLEARING_MAP, false);
    expect(layer.group.visible).toBe(false);
    expect(layer.group.children).toHaveLength(2);
    expect(layer.matchesDimensions(16, 11)).toBe(true);

    const vision = createInitialSessionVisionState({
      enabled: true,
      mode: "individual",
      ambientLight: "darkness",
      lightSources: [
        {
          id: "camp-fire",
          label: "Fogueira",
          kind: "campfire",
          anchor: { kind: "cell", position: CAMPFIRE_CELL },
          brightFeet: LIGHT_SOURCE_PRESETS.campfire.brightFeet,
          dimFeet: LIGHT_SOURCE_PRESETS.campfire.dimFeet,
          active: true,
        },
      ],
    });

    const dwarfProj = buildViewerVisionProjection({
      map: CAMPFIRE_CLEARING_MAP,
      vision,
      observers: [
        {
          id: "dwarf",
          position: { x: 7, y: 3 },
          size: "medium",
          profile: resolveVisionProfile({ raceId: "dwarf" }),
        },
      ],
    });

    layer.sync(dwarfProj);
    expect(layer.group.visible).toBe(true);

    const bytes = layer.getTextureBytes();
    // Célula (7,2) próxima da fogueira -> bright (R=255, G=255, B=0, A=0)
    const brightIdx = (2 * 16 + 7) * 4;
    expect(bytes[brightIdx]).toBe(255);
    expect(bytes[brightIdx + 1]).toBe(255);
    expect(bytes[brightIdx + 2]).toBe(0);
    expect(bytes[brightIdx + 3]).toBe(0);

    // Célula (14,5) fora da fogueira mas dentro de 60 pés do Anão -> darkvision (B=255)
    const dvIdx = (5 * 16 + 14) * 4;
    expect(bytes[dvIdx]).toBe(255);
    expect(bytes[dvIdx + 1]).toBe(255);
    expect(bytes[dvIdx + 2]).toBe(255);

    // Transição para Humano interpola suavemente ao longo de step(dt)
    const humanProj = buildViewerVisionProjection({
      map: CAMPFIRE_CLEARING_MAP,
      vision,
      observers: [
        {
          id: "human",
          position: { x: 7, y: 3 },
          size: "medium",
          profile: resolveVisionProfile({ raceId: "human" }),
        },
      ],
    });
    layer.sync(humanProj);
    // Antes de dar step, ainda guarda o estado anterior (lerp suave)
    expect(layer.getTextureBytes()[dvIdx + 2]).toBe(255);
    // Depois de vários frames (~0.8s), converge para unexplored (0,0,0,255)
    for (let i = 0; i < 40; i += 1) layer.step(0.02);
    expect(layer.getTextureBytes()[dvIdx]).toBe(0);
    expect(layer.getTextureBytes()[dvIdx + 1]).toBe(0);
    expect(layer.getTextureBytes()[dvIdx + 2]).toBe(0);
    expect(layer.getTextureBytes()[dvIdx + 3]).toBe(255);

    // Desativar oculta a camada completamente
    layer.sync(null);
    expect(layer.group.visible).toBe(false);
    layer.dispose();
  });

  test("CloudOfWarLayer elevates vertices above vertical terrain surfaces", () => {
    const layer = new CloudOfWarLayer(VERTICAL_ARENA_MAP, true);
    const veil = layer.group.children[0] as THREE.Mesh;
    const pos = veil.geometry.attributes.position as THREE.BufferAttribute;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      maxY = Math.max(maxY, pos.getY(i));
    }
    // Torre de 10 pés em (10,8) tem surfaceWorldY = 2.0; o véu precisa subir acima dela
    expect(maxY).toBeGreaterThan(1.9);
    layer.dispose();
  });

  test("darkvision tint desaturates miniature colors and restores cleanly", () => {
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.9, 0.2, 0.1) });
    const bases = [mat.color.clone()];

    applyDarkvisionTint([mat], bases, 0);
    // Canal azul passa a dominar o vermelho no tom frio monocromático
    expect(mat.color.b).toBeGreaterThan(mat.color.r);
    expect(mat.emissiveIntensity).toBeGreaterThan(0);

    clearDarkvisionTint([mat], bases);
    expect(mat.color.r).toBeCloseTo(0.9, 3);
    expect(mat.color.g).toBeCloseTo(0.2, 3);
    expect(mat.color.b).toBeCloseTo(0.1, 3);
  });

  test("ambient light rig darkens progressively from bright -> dim -> darkness and lifts slightly for darkvision", () => {
    const bright = lightRigForAmbient("bright", false);
    const dim = lightRigForAmbient("dim", true);
    const dark = lightRigForAmbient("darkness", true, false);
    const darkDv = lightRigForAmbient("darkness", true, true);
    expect(bright.keyIntensity).toBeGreaterThan(dim.keyIntensity);
    expect(dim.keyIntensity).toBeGreaterThan(dark.keyIntensity);
    expect(darkDv.keyIntensity).toBeGreaterThan(dark.keyIntensity);
    expect(darkDv.ambientIntensity).toBeGreaterThan(dark.ambientIntensity);
  });
});
