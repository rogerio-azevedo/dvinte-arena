"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  createDieModel,
  d4FaceCornerLabels,
  dieFaceLabels,
  shiftUpperValue,
} from "@/lib/dice3d/polyhedra";
import {
  addDie,
  applyThrow,
  createDiceTable,
  createThrow,
  DICE_STABLE_FRAMES,
  isBodyStable,
  restoreBody,
  restoreWorld,
  simulateUntilStable,
  snapshotBody,
  snapshotWorld,
  type DiceWorld,
  type DiceZone,
} from "@/lib/dice3d/throw";
import type { DiceZoneRect } from "@/lib/dice3d/zone";
import type { TrayThrow } from "./useDiceFeed";

const PPU = 28;

const PALETTE: Record<string, { dice: string; label: string }> = {
  attack: { dice: "#f4efe4", label: "#1a120e" },
  confirm: { dice: "#f0c36a", label: "#1a120e" },
  damage: { dice: "#6b1f1f", label: "#f3e6d0" },
  sneak: { dice: "#3b1d5c", label: "#e9d5ff" },
  heal: { dice: "#1d4a32", label: "#d1fae5" },
  monster: { dice: "#3a2a1c", label: "#f0c36a" },
};

function calculateTextureSize(approx: number) {
  return Math.max(128, Math.pow(2, Math.floor(Math.log(approx) / Math.log(2))));
}

function createTextTexture(text: string, color: string, backColor: string, size: number) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const textMargin = 1;
  const ts = calculateTextureSize(size / 2 + size * textMargin) * 2;
  canvas.width = canvas.height = ts;
  context.font = `${ts / (1 + 2 * textMargin)}pt Arial`;
  context.fillStyle = backColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = color;
  context.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createD4Texture(corners: string[], color: string, backColor: string, size: number) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const ts = calculateTextureSize(size) * 2;
  canvas.width = canvas.height = ts;
  context.fillStyle = backColor;
  context.fillRect(0, 0, ts, ts);
  context.fillStyle = color;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `${ts / 5}pt Arial`;
  const spots = [
    [ts / 2, ts * 0.22],
    [ts * 0.28, ts * 0.7],
    [ts * 0.72, ts * 0.7],
  ];
  corners.forEach((text, index) => {
    const spot = spots[index] ?? spots[0]!;
    context.fillText(text, spot[0]!, spot[1]!);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function copyCannonToMesh(
  mesh: THREE.Mesh,
  body: { position: { x: number; y: number; z: number }; quaternion: { x: number; y: number; z: number; w: number } },
) {
  mesh.position.set(body.position.x, body.position.y, body.position.z);
  mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
}

function zoneToWorld(zone: DiceZoneRect, width: number, height: number): DiceZone {
  return {
    minX: (zone.x - width / 2) / PPU,
    maxX: (zone.x + zone.w - width / 2) / PPU,
    minZ: (zone.y - height / 2) / PPU,
    maxZ: (zone.y + zone.h - height / 2) / PPU,
  };
}

interface DieView {
  mesh: THREE.Mesh;
  materials: THREE.MeshPhongMaterial[];
}

export function DiceTray({
  throws,
  zone,
  monster,
  fading,
  onSettled,
}: {
  throws: TrayThrow[];
  zone: DiceZoneRect | null;
  monster?: boolean;
  fading?: boolean;
  onSettled?: () => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const api = useRef<{
    play: (next: TrayThrow[], zone: DiceZoneRect, monster: boolean) => void;
    clear: () => void;
    resize: () => void;
  } | null>(null);
  const settledRef = useRef(onSettled);
  const throwsKey = throws.map((item) => `${item.kind}:${item.sides}:${item.value}`).join("|");
  const zoneRef = useRef(zone);
  const throwsRef = useRef(throws);
  const monsterRef = useRef(monster);
  const zoneReady = Boolean(zone);

  useEffect(() => {
    settledRef.current = onSettled;
    zoneRef.current = zone;
    throwsRef.current = throws;
    monsterRef.current = monster;
  }, [onSettled, zone, throws, monster]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    camera.position.set(0, 40, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xf0f5fb, 0.9));
    const key = new THREE.DirectionalLight(0xefdfd5, 1.2);
    key.position.set(-6, 16, 8);
    key.castShadow = true;
    scene.add(key);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.ShadowMaterial({ opacity: 0.28 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    let session: DiceWorld | null = null;
    const views: DieView[] = [];
    let settled = true;
    let stableCount = 0;
    let frame = 0;
    let notified = true;

    const resize = () => {
      const width = Math.max(mount.clientWidth, 1);
      const height = Math.max(mount.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.left = -width / 2 / PPU;
      camera.right = width / 2 / PPU;
      camera.top = height / 2 / PPU;
      camera.bottom = -height / 2 / PPU;
      camera.updateProjectionMatrix();
    };

    const clearDice = () => {
      views.forEach((view) => {
        scene.remove(view.mesh);
        view.mesh.geometry.dispose();
        view.materials.forEach((material) => {
          material.map?.dispose();
          material.dispose();
        });
      });
      views.length = 0;
      session = null;
      settled = true;
      stableCount = 0;
    };

    const paintDie = (die: ReturnType<typeof createDieModel>, colors: { dice: string; label: string }) => {
      if (die.read === "vertex") {
        const corners = d4FaceCornerLabels(die);
        return [
          new THREE.MeshPhongMaterial({
            specular: 0x172022,
            color: 0xf0f0f0,
            shininess: 40,
            flatShading: true,
            map: createTextTexture(" ", colors.label, colors.dice, die.size),
          }),
          ...corners.map(
            (label) =>
              new THREE.MeshPhongMaterial({
                specular: 0x172022,
                color: 0xf0f0f0,
                shininess: 40,
                flatShading: true,
                map: createD4Texture(label, colors.label, colors.dice, die.size),
              }),
          ),
        ];
      }
      return dieFaceLabels(die).map(
        (text) =>
          new THREE.MeshPhongMaterial({
            specular: 0x172022,
            color: 0xf0f0f0,
            shininess: 40,
            flatShading: true,
            map: createTextTexture(text, colors.label, colors.dice, die.size),
          }),
      );
    };

    const play = (next: TrayThrow[], zoneRect: DiceZoneRect, isMonster: boolean) => {
      clearDice();
      if (next.length === 0) return;
      const width = Math.max(mount.clientWidth, 1);
      const height = Math.max(mount.clientHeight, 1);
      const worldZone = zoneToWorld(zoneRect, width, height);
      session = createDiceTable(worldZone);
      const size = Math.max(1.5, Math.min(2.2, Math.min(width, height) / PPU / 12));

      next.forEach((item, index) => {
        const instance = addDie(session!, item.sides, size);
        const colors =
          isMonster && (item.kind === "attack" || item.kind === "confirm")
            ? PALETTE.monster
            : (PALETTE[item.kind] ?? PALETTE.attack);
        applyThrow(session!, createThrow(worldZone, index, next.length), instance);
        const start = snapshotBody(instance.body);
        const resting = snapshotWorld(session!);
        simulateUntilStable(session!);
        shiftUpperValue(
          instance.die,
          new THREE.Quaternion(
            instance.body.quaternion.x,
            instance.body.quaternion.y,
            instance.body.quaternion.z,
            instance.body.quaternion.w,
          ),
          item.value,
        );
        restoreWorld(session!, resting);
        restoreBody(instance.body, start);
        const materials = paintDie(instance.die, colors);
        const mesh = new THREE.Mesh(instance.die.geometry, materials);
        mesh.castShadow = true;
        scene.add(mesh);
        views.push({ mesh, materials });
        copyCannonToMesh(mesh, instance.body);
      });

      settled = false;
      stableCount = 0;
      notified = false;
    };

    api.current = { play, clear: clearDice, resize };
    resize();

    const animate = () => {
      if (session && !settled) {
        session.world.step(1 / 60);
        views.forEach((view, index) => {
          const body = session?.dice[index]?.body;
          if (body) copyCannonToMesh(view.mesh, body);
        });
        const stable = session.dice.every((instance) => isBodyStable(instance.body));
        stableCount = stable ? stableCount + 1 : 0;
        if (stableCount >= DICE_STABLE_FRAMES) {
          settled = true;
          if (!notified) {
            notified = true;
            settledRef.current?.();
          }
        }
      }
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(animate);
    };
    frame = window.requestAnimationFrame(animate);

    const observer = new ResizeObserver(() => resize());
    observer.observe(mount);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      clearDice();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
      api.current = null;
    };
  }, []);

  useEffect(() => {
    if (!api.current) return;
    const nextThrows = throwsRef.current;
    const nextZone = zoneRef.current;
    if (!nextZone || nextThrows.length === 0) {
      api.current.clear();
      return;
    }
    api.current.play(nextThrows, nextZone, Boolean(monsterRef.current));
  }, [throwsKey, zoneReady]);

  return (
    <div
      ref={mountRef}
      className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-300 ${
        fading ? "opacity-0" : "opacity-100"
      }`}
    />
  );
}
