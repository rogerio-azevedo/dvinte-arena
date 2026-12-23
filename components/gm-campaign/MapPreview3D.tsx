"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  compileMapDraftToArenaMap,
  projectMapVisualForViewer,
  type GmMapDraft,
} from "@/lib/game/gm-campaign/map-draft";
import { buildCustomMapScenery } from "@/lib/minis/custom-map-scenery";
import { disposeObject } from "@/lib/minis/figure";

interface MapPreview3DProps {
  draft: GmMapDraft;
  viewerMode: "gm" | "player";
}

export function MapPreview3D({ draft, viewerMode }: MapPreview3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [cameraMode, setCameraMode] = useState<"perspective" | "aerial">("perspective");
  const viewStateRef = useRef({
    yaw: 0.55,
    pitch: 0.78,
    distance: Math.max(draft.width, draft.height) * 1.15,
    panX: 0,
    panZ: 0,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);

    // Iluminação calibrada pelo ambientLight do mapa
    const lightCfg =
      draft.ambientLight === "darkness"
        ? { ambColor: 0x4b5c78, ambInt: 0.45, keyColor: 0x8eaad4, keyInt: 0.7 }
        : draft.ambientLight === "dim"
          ? { ambColor: 0x8d8ba6, ambInt: 0.62, keyColor: 0xdec4a0, keyInt: 1.05 }
          : { ambColor: 0xf3e9dc, ambInt: 0.8, keyColor: 0xfff1dc, keyInt: 1.55 };

    const ambient = new THREE.AmbientLight(lightCfg.ambColor, lightCfg.ambInt);
    const hemi = new THREE.HemisphereLight(0xfff4e0, 0x2e2117, 0.45);
    const key = new THREE.DirectionalLight(lightCfg.keyColor, lightCfg.keyInt);
    key.position.set(-8, 16, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const span = Math.max(16, Math.max(draft.width, draft.height) * 0.9);
    key.shadow.camera.left = -span;
    key.shadow.camera.right = span;
    key.shadow.camera.top = span;
    key.shadow.camera.bottom = -span;
    scene.add(ambient, hemi, key);

    const mapGroup = new THREE.Group();
    scene.add(mapGroup);

    const compiled = compileMapDraftToArenaMap(draft);
    const visual = projectMapVisualForViewer(draft, viewerMode);
    buildCustomMapScenery(mapGroup, visual, compiled.map, () => !disposed);

    const syncCamera = () => {
      const s = viewStateRef.current;
      const pitch = cameraMode === "aerial" ? 1.48 : s.pitch;
      const dist = Math.max(6, Math.min(60, s.distance));
      const horiz = Math.cos(pitch) * dist;
      const y = Math.sin(pitch) * dist;
      camera.position.set(
        s.panX + Math.sin(s.yaw) * horiz,
        y,
        s.panZ + Math.cos(s.yaw) * horiz,
      );
      camera.lookAt(s.panX, 0, s.panZ);
    };

    const resize = () => {
      if (disposed) return;
      const w = mount.clientWidth || 640;
      const h = mount.clientHeight || 360;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      syncCamera();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    let dragging: { x: number; y: number; pan: boolean } | null = null;
    const onDown = (ev: PointerEvent) => {
      ev.preventDefault();
      renderer.domElement.setPointerCapture(ev.pointerId);
      dragging = { x: ev.clientX, y: ev.clientY, pan: ev.button === 2 || ev.shiftKey };
    };
    const onMove = (ev: PointerEvent) => {
      if (!dragging) return;
      const dx = ev.clientX - dragging.x;
      const dy = ev.clientY - dragging.y;
      dragging.x = ev.clientX;
      dragging.y = ev.clientY;
      const s = viewStateRef.current;
      if (dragging.pan) {
        const factor = s.distance * 0.0022;
        const cos = Math.cos(s.yaw);
        const sin = Math.sin(s.yaw);
        s.panX -= (dx * cos + dy * sin) * factor;
        s.panZ -= (-dx * sin + dy * cos) * factor;
      } else {
        s.yaw -= dx * 0.007;
        s.pitch = Math.max(0.28, Math.min(1.48, s.pitch + dy * 0.006));
      }
      syncCamera();
    };
    const onUp = () => {
      dragging = null;
    };
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const s = viewStateRef.current;
      s.distance = Math.max(6, Math.min(60, s.distance * (ev.deltaY > 0 ? 1.09 : 0.92)));
      syncCamera();
    };
    const onCtx = (ev: MouseEvent) => ev.preventDefault();

    const canvas = renderer.domElement;
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onCtx);

    let raf = 0;
    const tick = () => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onCtx);
      disposeObject(mapGroup);
      renderer.dispose();
      if (canvas.parentNode === mount) mount.removeChild(canvas);
    };
  }, [draft, viewerMode, cameraMode]);

  return (
    <div className="relative flex h-[380px] w-full flex-col overflow-hidden rounded-xl border border-[#3a2a1c] bg-[#120d0a] lg:h-[460px]">
      <div className="absolute left-2.5 top-2.5 z-10 flex flex-wrap items-center gap-1.5 rounded-lg border border-[#3a2a1c] bg-[#18110d]/90 px-2.5 py-1 text-[11px] text-[#e6d7be]">
        <button
          type="button"
          onClick={() =>
            setCameraMode((m) => (m === "perspective" ? "aerial" : "perspective"))
          }
          className="rounded bg-[#3a2a1c] px-2 py-0.5 text-[#f0c36a] hover:bg-[#4e3824]"
        >
          {cameraMode === "perspective" ? "Vista Aérea" : "Perspectiva 3D"}
        </button>
        <button
          type="button"
          onClick={() => {
            viewStateRef.current = {
              yaw: 0.55,
              pitch: 0.78,
              distance: Math.max(draft.width, draft.height) * 1.15,
              panX: 0,
              panZ: 0,
            };
            setCameraMode("perspective");
          }}
          className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-white"
        >
          Resetar câmera
        </button>
        <span className="hidden text-[10px] text-[#8f7b65] sm:inline">
          Arraste: orbitar · Shift/Botão dir.: mover · Roda: zoom
        </span>
      </div>
      <div ref={mountRef} className="h-full w-full" />
    </div>
  );
}
