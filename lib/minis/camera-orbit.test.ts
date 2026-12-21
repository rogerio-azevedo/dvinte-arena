import { describe, expect, test } from "vitest";
import * as THREE from "three";
import {
  DEFAULT_PITCH,
  DEFAULT_VIEW,
  MAX_PITCH,
  MAX_ZOOM,
  MIN_PITCH,
  MIN_ZOOM,
  cameraDir,
  orbitBy,
  zoomBy,
} from "./camera-orbit";

describe("camera orbit", () => {
  test("default view matches the current overhead camera direction", () => {
    const dir = cameraDir(DEFAULT_VIEW);
    const expected = new THREE.Vector3(0, 1, 0.14).normalize();
    expect(dir.x).toBeCloseTo(expected.x);
    expect(dir.y).toBeCloseTo(expected.y);
    expect(dir.z).toBeCloseTo(expected.z);
    expect(DEFAULT_VIEW.pitch).toBeCloseTo(DEFAULT_PITCH);
    expect(DEFAULT_VIEW.zoom).toBe(1);
  });

  test("cameraDir is a unit vector", () => {
    const dir = cameraDir({ yaw: 1.2, pitch: 0.9, zoom: 1 });
    expect(dir.length()).toBeCloseTo(1);
  });

  test("horizontal drag changes yaw and leaves pitch", () => {
    const next = orbitBy(DEFAULT_VIEW, 40, 0);
    expect(next.yaw).not.toBe(DEFAULT_VIEW.yaw);
    expect(next.pitch).toBe(DEFAULT_VIEW.pitch);
  });

  test("dragging down lowers the camera toward a diagonal view", () => {
    const next = orbitBy(DEFAULT_VIEW, 0, 80);
    expect(next.pitch).toBeLessThan(DEFAULT_VIEW.pitch);
    expect(next.yaw).toBe(DEFAULT_VIEW.yaw);
  });

  test("pitch stays between the diagonal and overhead limits", () => {
    expect(orbitBy(DEFAULT_VIEW, 0, 10_000).pitch).toBe(MIN_PITCH);
    expect(orbitBy({ ...DEFAULT_VIEW, pitch: MIN_PITCH }, 0, -10_000).pitch).toBe(MAX_PITCH);
  });

  test("yaw is free to rotate past a full turn", () => {
    const next = orbitBy(DEFAULT_VIEW, -2000, 0);
    expect(Math.abs(next.yaw)).toBeGreaterThan(Math.PI * 2);
  });

  test("scroll up zooms in and scroll down zooms out", () => {
    expect(zoomBy(DEFAULT_VIEW, -120).zoom).toBeLessThan(1);
    expect(zoomBy(DEFAULT_VIEW, 120).zoom).toBeGreaterThan(1);
  });

  test("zoom stays inside the allowed range", () => {
    expect(zoomBy(DEFAULT_VIEW, -10_000).zoom).toBe(MIN_ZOOM);
    expect(zoomBy(DEFAULT_VIEW, 10_000).zoom).toBe(MAX_ZOOM);
  });
});
