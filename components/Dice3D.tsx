"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { D20_FACE_TEXTS, shiftUpperValue } from "@/lib/dice3d/d20";
import {
  addDie,
  applyThrow,
  createDefaultThrow,
  createDiceTable,
  DICE_STABLE_FRAMES,
  isBodyStable,
  restoreBody,
  restoreWorld,
  simulateUntilStable,
  snapshotBody,
  snapshotWorld,
  type DiceWorld,
} from "@/lib/dice3d/throw";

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

function copyCannonToMesh(
  mesh: THREE.Mesh,
  body: { position: { x: number; y: number; z: number }; quaternion: { x: number; y: number; z: number; w: number } },
) {
  mesh.position.set(body.position.x, body.position.y, body.position.z);
  mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
}

interface DieView {
  mesh: THREE.Mesh;
  materials: THREE.MeshPhongMaterial[];
}

interface DiceScene {
  throwResult: (result: number) => void;
  reset: () => void;
}

export function Dice3D({ results }: { results: number[] }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<DiceScene | null>(null);
  const thrownCount = useRef(0);
  const resultsKey = results.join(",");

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const width = Math.max(mount.clientWidth, 300);
    const height = Math.max(mount.clientHeight, 300);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 200);
    camera.up.set(0, 0, -1);
    camera.position.set(0, 36, 6);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xf0f5fb, 0.85));
    const key = new THREE.DirectionalLight(0xefdfd5, 1.25);
    key.position.set(-6, 12, 8);
    key.castShadow = true;
    scene.add(key);

    const size = 1.4;
    let session: DiceWorld = createDiceTable();
    const views: DieView[] = [];
    let settled = true;
    let stableCount = 0;
    let frame = 0;

    const syncMeshes = () => {
      views.forEach((view, index) => {
        const body = session.dice[index]?.body;
        if (body) copyCannonToMesh(view.mesh, body);
      });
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
      session = createDiceTable();
      settled = true;
      stableCount = 0;
    };

    const throwResult = (result: number) => {
      const resting = snapshotWorld(session);
      const instance = addDie(session, size);
      const materials = D20_FACE_TEXTS.map(
        (text) =>
          new THREE.MeshPhongMaterial({
            specular: 0x172022,
            color: 0xf0f0f0,
            shininess: 40,
            flatShading: true,
            map: createTextTexture(text, "#ffffff", "#200122", size),
          }),
      );
      const mesh = new THREE.Mesh(instance.die.geometry, materials);
      mesh.castShadow = true;
      scene.add(mesh);
      views.push({ mesh, materials });

      applyThrow(session, createDefaultThrow());
      const start = snapshotBody(instance.body);
      simulateUntilStable(session);
      shiftUpperValue(
        instance.die,
        new THREE.Quaternion(
          instance.body.quaternion.x,
          instance.body.quaternion.y,
          instance.body.quaternion.z,
          instance.body.quaternion.w,
        ),
        result,
      );
      restoreWorld(session, resting);
      restoreBody(instance.body, start);
      syncMeshes();
      settled = false;
      stableCount = 0;
    };

    sceneRef.current = { throwResult, reset: clearDice };

    const animate = () => {
      if (!settled) {
        session.world.step(1 / 60);
        syncMeshes();
        const stable = session.dice.every((instance) => isBodyStable(instance.body));
        stableCount = stable ? stableCount + 1 : 0;
        if (stableCount >= DICE_STABLE_FRAMES) settled = true;
      }
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(animate);
    };
    frame = window.requestAnimationFrame(animate);

    const onResize = () => {
      const nextWidth = Math.max(mount.clientWidth, 300);
      const nextHeight = Math.max(mount.clientHeight, 300);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight);
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
      clearDice();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      thrownCount.current = 0;
    };
  }, []);

  useEffect(() => {
    const diceScene = sceneRef.current;
    if (!diceScene) return;
    if (results.length < thrownCount.current) {
      diceScene.reset();
      thrownCount.current = 0;
    }
    while (thrownCount.current < results.length) {
      diceScene.throwResult(results[thrownCount.current]!);
      thrownCount.current += 1;
    }
  }, [resultsKey]);

  return <div ref={mountRef} className="h-full w-full" />;
}
