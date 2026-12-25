"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { createDieModel, type DieSides } from "@/lib/dice3d/polyhedra";
import type { DieAppearance } from "@/lib/dice3d/styles";
import { paintDieMaterials } from "@/lib/dice3d/textures";

export interface DiePreview3DProps {
  sides: DieSides;
  appearance: DieAppearance;
  rollNonce: number;
  className?: string;
}

function disposeMesh(mesh: THREE.Mesh | null) {
  if (!mesh) return;
  mesh.geometry.dispose();
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const mat of mats) {
    const std = mat as THREE.MeshStandardMaterial;
    std.map?.dispose();
    std.dispose();
  }
}

export function DiePreview3D({
  sides,
  appearance,
  rollNonce,
  className = "",
}: DiePreview3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    pivot: THREE.Group;
    mesh: THREE.Mesh | null;
    anisotropy: number;
    spinVelX: number;
    spinVelY: number;
    dragging: boolean;
    lastX: number;
    lastY: number;
    reducedMotion: boolean;
  } | null>(null);

  // Initialize Three.js canvas once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      const id = window.requestAnimationFrame(() => setWebglFailed(true));
      return () => window.cancelAnimationFrame(id);
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.style.cursor = "grab";

    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    camera.position.set(0, 0.45, 4.9);
    camera.lookAt(0, 0, 0);

    // Match BoardScene warm key + hemisphere + subtle gold rim light
    scene.add(new THREE.AmbientLight(0xf6ede0, 0.85));
    scene.add(new THREE.HemisphereLight(0xfff5e4, 0x3b2a1c, 0.65));

    const key = new THREE.DirectionalLight(0xfff1dc, 1.85);
    key.position.set(-4, 7, 6);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xf0c36a, 0.75);
    rim.position.set(5, -3, -4);
    scene.add(rim);

    const pivot = new THREE.Group();
    pivot.rotation.set(0.38, -0.45, 0.12);
    scene.add(pivot);

    const state = {
      renderer,
      scene,
      camera,
      pivot,
      mesh: null as THREE.Mesh | null,
      anisotropy: Math.min(8, Math.max(1, renderer.capabilities.getMaxAnisotropy())),
      spinVelX: 0,
      spinVelY: 0,
      dragging: false,
      lastX: 0,
      lastY: 0,
      reducedMotion,
    };
    sceneRef.current = state;

    const resize = () => {
      const w = Math.max(120, host.clientWidth || 260);
      const h = Math.max(120, host.clientHeight || 220);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();

    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(host);

    const canvas = renderer.domElement;
    const onDown = (e: PointerEvent) => {
      state.dragging = true;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.spinVelX = 0;
      state.spinVelY = 0;
      canvas.style.cursor = "grabbing";
      canvas.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!state.dragging) return;
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.pivot.rotation.y += dx * 0.012;
      state.pivot.rotation.x += dy * 0.012;
    };
    const onUp = (e: PointerEvent) => {
      if (!state.dragging) return;
      state.dragging = false;
      canvas.style.cursor = "grab";
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        canvas.releasePointerCapture?.(e.pointerId);
      }
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);

    let rafId = 0;
    let lastTime = performance.now();
    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!state.dragging) {
        if (Math.abs(state.spinVelX) > 0.02 || Math.abs(state.spinVelY) > 0.02) {
          state.pivot.rotation.x += state.spinVelX * dt;
          state.pivot.rotation.y += state.spinVelY * dt;
          const decay = Math.exp(-2.8 * dt);
          state.spinVelX *= decay;
          state.spinVelY *= decay;
        } else if (!state.reducedMotion) {
          state.pivot.rotation.y += 0.42 * dt;
          state.pivot.rotation.x += 0.14 * dt;
        }
      }

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      disposeMesh(state.mesh);
      state.mesh = null;
      renderer.dispose();
      if (canvas.parentElement === host) {
        host.removeChild(canvas);
      }
      sceneRef.current = null;
    };
  }, []);

  const { diceColor, labelColor, pattern, patternColor, finish } = appearance;

  // Rebuild die mesh whenever sides or appearance changes
  useEffect(() => {
    const state = sceneRef.current;
    if (!state) return;
    if (state.mesh) {
      state.pivot.remove(state.mesh);
      disposeMesh(state.mesh);
      state.mesh = null;
    }
    const die = createDieModel(sides, 1.32);
    const materials = paintDieMaterials(
      die,
      { diceColor, labelColor, pattern, patternColor, finish },
      state.anisotropy,
    );
    const mesh = new THREE.Mesh(die.geometry, materials);
    state.pivot.add(mesh);
    state.mesh = mesh;
    state.renderer.render(state.scene, state.camera);
  }, [sides, diceColor, labelColor, pattern, patternColor, finish]);

  // Trigger tumble impulse when rollNonce increments
  useEffect(() => {
    const state = sceneRef.current;
    if (!state || rollNonce <= 0) return;
    if (state.reducedMotion) {
      state.pivot.rotation.set(
        state.pivot.rotation.x + 0.8,
        state.pivot.rotation.y + 1.1,
        0,
      );
      return;
    }
    state.spinVelX = 7.5 + (rollNonce % 3) * 1.4;
    state.spinVelY = 10.5 + ((rollNonce + 1) % 3) * 1.6;
  }, [rollNonce]);

  if (webglFailed) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-xl border border-[#3a2a1c] bg-[radial-gradient(circle_at_50%_40%,#2d2117_0%,#130d0a_75%)] ${className}`}
        aria-label={`Prévia do d${sides}`}
      >
        <div
          className="flex h-24 w-24 items-center justify-center rounded-2xl border-2 border-white/15 text-3xl font-bold shadow-2xl"
          style={{
            backgroundColor: appearance.diceColor,
            color: appearance.labelColor,
          }}
        >
          {sides}
        </div>
        <span className="mt-2 text-[11px] text-[#b9a48a]">d{sides}</span>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-[#3a2a1c] bg-[radial-gradient(circle_at_50%_38%,#342519_0%,#16100c_68%,#0d0907_100%)] ${className}`}
    >
      <div
        ref={hostRef}
        className="h-full w-full"
        aria-label={`Prévia 3D interativa do d${sides}`}
      />
      <span className="pointer-events-none absolute bottom-2 right-2.5 rounded-full bg-[#120d0a]/75 px-2 py-0.5 text-[10px] text-[#b9a48a]">
        Arraste para girar
      </span>
    </div>
  );
}
