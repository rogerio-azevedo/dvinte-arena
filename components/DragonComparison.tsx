"use client";

import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { getMonster } from "@/lib/data/srd/monsters";
import type { MonsterCatalogEntry } from "@/lib/data/srd/catalog";
import { disposeObject, normalizeModel } from "@/lib/minis/figure";
import { CODEX_DRAGON, OPUS_DRAGON } from "@/lib/minis/kaykit";
import { miniSpec, sizeSpec } from "@/lib/minis/manifest";

const clips = {
  Idle_A: "Repouso",
  Idle_B: "Alerta",
  Walking_A: "Caminhada",
  Running_A: "Corrida",
  Dragon_Bite: "Mordida",
  Dragon_Claw: "Garra",
  Dragon_Tail_Slap: "Golpe de cauda",
  Dragon_Breath: "Sopro de fogo",
  Hit_A: "Dano",
  Dodge_Backward: "Esquiva",
  Death_A: "Queda",
};

const columns = [
  { label: "Neon · padrão da arena", url: "" },
  { label: "Versão Codex", url: CODEX_DRAGON.url },
  { label: "Versão Opus", url: OPUS_DRAGON.url },
];
const field = "rounded-lg border border-[#674729] bg-[#261b14] px-3 py-2 text-sm text-[#f6deb7]";
type Player = { id: string; clip: string; paused: boolean; progress: number };

function mountComparison(canvas: HTMLCanvasElement, player: Player, onStatus: (s: string) => void) {
  const spec = miniSpec(player.id)!;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.setScissorTest(true);
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  camera.position.set(-4.8, 3.9, 9);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minZoom = 0.6;
  controls.maxZoom = 2.5;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.update();
  const key = new T.DirectionalLight(0xfff0dd, 2.35);
  key.position.set(4, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  const rim = new T.DirectionalLight(0xffccad, 2.1);
  rim.position.set(-2, 3, -4);
  scene.add(key, rim, new T.HemisphereLight(0xfff4ea, 0x958ba4, 1.72));
  const base = new T.Mesh(
    new T.CylinderGeometry(1, 1.04, 0.056, 64),
    new T.MeshStandardMaterial({ color: 0x604437 }),
  );
  base.position.y = -0.028;
  base.receiveShadow = true;
  const models = new T.Group();
  scene.add(base, models);
  let grid: T.GridHelper | undefined;
  let disposed = false;
  const size = new T.Vector2();
  let currentId = "",
    squares = 1;
  const resize = () => {
    const { x: width, y: h } = size;
    if (!width || !h) return;
    const height = models.scale.y;
    const span = Math.max(height * 2.45, squares * 1.5);
    camera.right = Math.max(span * 0.5, (height * 0.96 * width) / h);
    camera.left = -camera.right;
    camera.top = (camera.right * h) / width;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
  };
  const setSheet = () => {
    currentId = player.id;
    const { height, baseRadius, gridSquares } = sizeSpec(getMonster(currentId).size);
    squares = gridSquares;
    models.scale.setScalar(height);
    key.shadow.normalBias = 0.012 * height;
    base.scale.set(baseRadius, 1, baseRadius);
    if (grid) {
      scene.remove(grid);
      grid.dispose();
    }
    grid = new T.GridHelper(gridSquares, gridSquares, 0xb48a56, 0xb48a56);
    grid.position.y = -0.059;
    scene.add(grid);
    const targetHeight = height * 0.56;
    camera.position.y += targetHeight - controls.target.y;
    controls.target.y = targetHeight;
    controls.update();
    resize();
  };
  const observer = new ResizeObserver(() => {
    size.set(canvas.clientWidth / 3, canvas.clientHeight);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    resize();
  });
  observer.observe(canvas);

  const loader = new GLTFLoader();
  const load = async (url: string, scale: number) => {
    const gltf = await loader.loadAsync(url);
    if (disposed) {
      disposeObject(gltf.scene);
      return;
    }
    const model = normalizeModel(gltf.scene, scale);
    models.add(model);
    const mixer = new T.AnimationMixer(gltf.scene);
    const actions = new Map(gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)]));
    return { model, mixer, actions };
  };
  const codexSpec = miniSpec(CODEX_DRAGON.id)!;
  const opusSpec = miniSpec(OPUS_DRAGON.id)!;
  void Promise.all([
    load(spec.url, spec.scale),
    load(codexSpec.url, codexSpec.scale),
    load(opusSpec.url, opusSpec.scale),
  ])
    .then((loaded) => {
      if (disposed || loaded.some((item) => !item)) return;
      const trio = loaded as NonNullable<(typeof loaded)[number]>[];
      if (trio.some(({ actions }) => Object.keys(clips).some((name) => !actions.has(name)))) {
        onStatus("Os modelos não têm todas as animações em comum.");
        return;
      }
      onStatus("");
      let previous = "",
        last = performance.now(),
        duration = 1;
      renderer.setAnimationLoop((now) => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (currentId !== player.id) setSheet();
        if (previous !== player.clip) {
          previous = player.clip;
          player.progress = 0;
          duration = 0;
          for (const { mixer, actions } of trio) {
            mixer.stopAllAction();
            const action = actions.get(player.clip)!;
            action.reset().play();
            duration = Math.max(duration, action.getClip().duration);
          }
        }
        if (!player.paused) player.progress = (player.progress + dt / duration) % 1;
        if (!size.x) return;
        // A mesma cena três vezes, com cada clipe na mesma fração da própria duração.
        trio.forEach(({ mixer, actions }, i) => {
          const action = actions.get(player.clip)!;
          action.time = player.progress * action.getClip().duration;
          mixer.update(0);
          for (const item of trio) item.model.visible = item === trio[i];
          renderer.setViewport(i * size.x, 0, size.x, size.y);
          renderer.setScissor(i * size.x, 0, size.x, size.y);
          renderer.render(scene, camera);
        });
      });
    })
    .catch(() => {
      if (!disposed) onStatus("Não foi possível carregar os modelos 3D.");
    });
  return () => {
    disposed = true;
    renderer.setAnimationLoop(null);
    observer.disconnect();
    controls.dispose();
    key.shadow.dispose();
    disposeObject(scene);
    renderer.dispose();
  };
}

export default function DragonComparison({
  dragons,
  initialId,
  onClose,
}: {
  dragons: MonsterCatalogEntry[];
  initialId: string;
  onClose: () => void;
}) {
  const [id, setId] = useState(initialId);
  const entry = dragons.find((d) => d.id === id)!;
  const size = sizeSpec(entry.size);
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<Player>({ id: initialId, clip: "Idle_A", paused: false, progress: 0 });
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState("Carregando os três modelos…");
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  useEffect(() => {
    try {
      return mountComparison(canvas.current!, player.current, setStatus);
    } catch {
      queueMicrotask(() => setStatus("A comparação precisa de WebGL no navegador."));
    }
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      aria-labelledby="compare-title"
      className="m-auto max-h-[94dvh] w-[min(96vw,1280px)] rounded-2xl border border-[#674729] bg-[#180f0b] p-4 text-[#f6deb7] backdrop:bg-black/80 md:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="compare-title" className="text-xl text-[#efbd77]">
          Comparar dragões vermelhos
        </h2>
        <button className={field} onClick={() => dialog.current?.close()}>
          Fechar
        </button>
      </div>
      <div className="my-4 flex flex-wrap items-center gap-3">
        <select
          aria-label="Ficha do dragão"
          className={field + " max-w-full"}
          value={id}
          onChange={(e) => {
            player.current.id = e.target.value;
            setId(e.target.value);
          }}
        >
          {dragons.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <span className="text-sm text-[#cdb597]">
          {size.labelPt} · {size.spaceLabel} · ND {entry.cr} · {entry.hp} PV
        </span>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-[#483122] bg-[#241a17]">
        <div className="grid grid-cols-3 divide-x divide-[#483122] border-b border-[#483122] bg-[#302019] text-center text-sm font-medium">
          {columns.map((column) => (
            <span key={column.label} className="py-2">
              {column.label}
            </span>
          ))}
        </div>
        <canvas
          ref={canvas}
          aria-label="Três dragões vermelhos na escala da ficha"
          className="block h-[clamp(190px,36vw,390px)] w-full cursor-grab active:cursor-grabbing"
        />
        <div className="pointer-events-none absolute inset-y-0 left-1/3 border-l border-[#483122]" />
        <div className="pointer-events-none absolute inset-y-0 left-2/3 border-l border-[#483122]" />
        {status && (
          <p role="status" className="absolute inset-x-0 top-1/2 text-center text-sm">
            {status}
          </p>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select
          aria-label="Animação dos dragões"
          className={field}
          onChange={(e) => {
            player.current.clip = e.target.value;
            player.current.paused = false;
            setPaused(false);
          }}
        >
          {Object.entries(clips).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <button
          className={field}
          onClick={() => {
            player.current.paused = !paused;
            setPaused(!paused);
          }}
        >
          {paused ? "Retomar" : "Pausar"}
        </button>
        <button
          className={field}
          onClick={() => {
            player.current.progress = 0;
          }}
        >
          Reiniciar
        </button>
        <a className="ml-auto text-sm text-[#efbd77] underline underline-offset-4" download href={CODEX_DRAGON.url}>
          Baixar GLB Codex
        </a>
        <a className="text-sm text-[#efbd77] underline underline-offset-4" download href={OPUS_DRAGON.url}>
          Baixar GLB Opus
        </a>
      </div>
      <p className="mt-3 text-xs text-[#b9a48a]">
        Arraste para girar os três modelos. Use a roda do mouse ou dois dedos para ajustar o zoom.
      </p>
    </dialog>
  );
}
