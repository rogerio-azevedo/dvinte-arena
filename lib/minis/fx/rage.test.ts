import { describe, expect, test } from "vitest";
import * as THREE from "three";
import { applyRageTint, captureRageBaseColors, clearRageTint, isRaging, ragePulse } from "./rage";

describe("rage visual", () => {
  test("only the raging condition lights the fury look", () => {
    expect(isRaging(["raging"])).toBe(true);
    expect(isRaging(["fatigued"])).toBe(false);
    expect(isRaging([])).toBe(false);
  });

  test("reduced motion keeps a steady red glow", () => {
    const first = ragePulse(0, true);
    const later = ragePulse(900, true);
    expect(later).toEqual(first);
    expect(first.emissiveIntensity).toBeGreaterThan(0.3);
    expect(first.auraOpacity).toBeGreaterThan(0.3);
  });

  test("the aura pulses while fury lasts", () => {
    const low = ragePulse(0, false);
    const high = ragePulse(440, false);
    expect(high.auraScale).not.toBeCloseTo(low.auraScale);
    expect(high.emissiveIntensity).not.toBeCloseTo(low.emissiveIntensity);
    expect(Math.max(low.auraOpacity, high.auraOpacity)).toBeLessThanOrEqual(0.8);
  });

  test("rage tints the token and restores the original color afterwards", () => {
    const material = new THREE.MeshStandardMaterial({ color: 0x3d7ea6 });
    const bases = captureRageBaseColors([material]);
    applyRageTint([material], bases, ragePulse(0, true), 0);
    expect(material.color.getHex()).not.toBe(0x3d7ea6);
    expect(material.emissiveIntensity).toBeGreaterThan(0.3);
    clearRageTint([material], bases);
    expect(material.color.getHex()).toBe(0x3d7ea6);
    expect(material.emissive.getHex()).toBe(0x000000);
  });
});
