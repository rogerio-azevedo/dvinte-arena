"use client";

import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { isPersonal } from "@/lib/minis/personal";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  disposeObject,
  loadFigure,
  type FigureMotion,
} from "@/lib/minis/figure";

import { SolarRange, type RangeProps } from "./SolarRange";
import { getCatalogItem } from "@/lib/data/srd";
import { previewGear } from "@/lib/minis/token-gear";
import { isKaykitHero } from "@/lib/minis/kaykit";

export type StageLighting = "campfire" | "forge" | "arena";

type PreviewProps = RangeProps & {
  choosing?: boolean;
  suggestedBow?: string;
  lighting?: StageLighting;
};

export function TokenPreview(props: PreviewProps) {
  return (
    <Preview
      key={[props.tokenId, props.weaponId, props.shield, props.choosing].join(
        "/",
      )}
      {...props}
    />
  );
}

const clipLabels: Record<string, string> = {
  Idle_A: "Repouso",
  Walking_A: "Andar",
  Running_A: "Correr",
  Attack: "Atacar",
  Melee_2H_Attack_Slice: "Corte lateral",
  Melee_2H_Attack_Chop: "Corte alto",
  Melee_2H_Attack_Stab: "Estocada",
  Melee_Block: "Bloquear",
  Hit_A: "Dano",
  Death_A: "Queda",
};

function Preview({ choosing, suggestedBow, ...props }: PreviewProps) {
  const [showEquipped, setShowEquipped] = useState(false);
  const solar =
    props.tokenId.startsWith("solar-") || props.tokenId.startsWith("elandor-");
  const { native, equipped, differs } = previewGear(
    props.tokenId,
    props.weaponId,
    props.shield,
    suggestedBow,
  );
  const compare = choosing && differs && (solar || isKaykitHero(props.tokenId));
  const gear = compare && !showEquipped ? native : equipped;
  const describe = (id: string, shield: boolean) =>
    (getCatalogItem(id)?.name ?? id) + (shield ? " + escudo" : "");
  return (
    <div className="min-w-0">
      {compare && (
        <div
          className="mb-2 grid grid-cols-2 gap-1 rounded-xl bg-[#0f0c0a] p-1"
          role="group"
          aria-label="Equipamento da prévia"
        >
          {[false, true].map((real) => (
            <button
              key={String(real)}
              type="button"
              aria-pressed={real === showEquipped}
              onClick={() => setShowEquipped(real)}
              className={`rounded-lg border p-2 text-left text-xs ${real === showEquipped ? "border-[#e9ac55] bg-[#422a18] text-[#ffdfa5]" : "border-transparent text-[#c7b296]"}`}
            >
              <strong className="block">
                {real ? "Na ficha" : "Miniatura"}
              </strong>
              {real
                ? describe(props.weaponId, equipped.shield)
                : describe(native.weaponId, native.shield)}
            </button>
          ))}
        </div>
      )}
      {solar ? (
        <SolarRange
          key={gear.weaponId + String(gear.shield)}
          {...props}
          {...gear}
        />
      ) : (
        <OriginalPreview {...props} {...gear} />
      )}
    </div>
  );
}

function OriginalPreview({
  tokenId,
  weaponId,
  shield,
  lighting = "campfire",
}: {
  tokenId: string;
  weaponId: string;
  shield: boolean;
  lighting?: StageLighting;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<FigureMotion | undefined>(undefined);
  const [clips, setClips] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const [rotate, setRotate] = useState(false);
  const spinning = useRef(false);
  const personal = isPersonal(tokenId);
  useEffect(() => {
    function update(e: Event) {
      if ((e as CustomEvent).detail === tokenId) refresh((n) => n + 1);
    }
    window.addEventListener("personal-updated", update);
    return () => window.removeEventListener("personal-updated", update);
  }, [tokenId]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.domElement.dataset.heroStageCanvas = "true";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    camera.position.set(0, 0.85, 2.4);
    camera.lookAt(0, 0.55, 0);

    const palette =
      lighting === "forge"
        ? {
            hemiTop: 0xffd7a8,
            hemiBottom: 0x3b1e10,
            key: 0xff9e54,
            fill: 0x6aa8e8,
            ground: 0x201510,
          }
        : lighting === "arena"
          ? {
              hemiTop: 0xf8f0dc,
              hemiBottom: 0x352a20,
              key: 0xfff8e6,
              fill: 0x9bd2f5,
              ground: 0x1d1915,
            }
          : {
              hemiTop: 0xf4e4c8,
              hemiBottom: 0x2a1c14,
              key: 0xffb96c,
              fill: 0x6b9ac4,
              ground: 0x1a120e,
            };

    scene.add(
      new THREE.HemisphereLight(palette.hemiTop, palette.hemiBottom, 1.45),
    );
    const key = new THREE.DirectionalLight(palette.key, 1.75);
    key.position.set(1.4, 2.4, 1.8);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.DirectionalLight(palette.fill, 0.45);
    fill.position.set(-1.6, 1.2, -1.2);
    scene.add(fill);
    const ember = new THREE.PointLight(
      lighting === "arena" ? 0xffe4b5 : 0xff7b29,
      lighting === "arena" ? 0.4 : 1.4,
      5,
    );
    ember.position.set(0.9, 0.7, 1.2);
    scene.add(ember);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(0.58, 32),
      new THREE.MeshStandardMaterial({
        color: palette.ground,
        roughness: 0.88,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    let reflections: THREE.WebGLRenderTarget | undefined;
    if (personal) {
      const studio = new RoomEnvironment();
      const pmrem = new THREE.PMREMGenerator(renderer);
      reflections = pmrem.fromScene(studio, 0.04);
      scene.environment = reflections.texture;
      scene.environmentIntensity = 0.55;
      studio.dispose();
      pmrem.dispose();
      ground.visible = false;
      const trim = new THREE.MeshBasicMaterial({ color: 0x8ec8ea });
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.443, 0.011, 8, 48),
        trim,
      );
      rim.rotation.x = Math.PI / 2;
      const marker = new THREE.Mesh(
        new THREE.ConeGeometry(0.088, 0.168, 3),
        trim,
      );
      marker.rotation.x = Math.PI / 2;
      marker.position.set(0, 0.03, 0.345);
      scene.add(rim, marker);
      key.intensity = 2.3;
      fill.intensity = 2;
    }

    let figure: THREE.Group | null = null;
    let disposed = false;
    let frame = 0;
    const clock = new THREE.Clock();

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    void loadFigure(tokenId, "party", "??", 0.95, { weaponId, shield }).then(
      (loaded) => {
        if (disposed) {
          disposeObject(loaded);
          return;
        }
        figure = loaded;
        scene.add(loaded);
        const motion = loaded.userData.motion as FigureMotion | undefined;
        if (personal) {
          motionRef.current = motion;
          setFailed(Boolean(loaded.userData.placeholder));
          setClips(
            motion?.clips.filter(
              (c) =>
                c !== "Attack" ||
                !motion.clips.some((x) => x.startsWith("Melee_")),
            ) ?? [],
          );
        }
        motion?.mixer.update(0);
        loaded.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(loaded, personal);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const dist = Math.max(2.7, size.y * 2.7, size.x * 2.8);
        camera.position.set(0.18, center.y + size.y * 0.04, dist);
        camera.lookAt(0, center.y * 0.92, 0);
        if (personal) {
          camera.position.set(
            0.18,
            center.y + 0.39,
            Math.max(2.55, size.y * 2.66, 2.1 / camera.aspect),
          );
          camera.lookAt(0, center.y * 0.94, 0);
        }
      },
    );

    const tick = () => {
      if (disposed) return;
      const dt = clock.getDelta();
      if (lighting !== "arena") {
        const elapsed = clock.elapsedTime;
        ember.intensity =
          1.25 +
          Math.sin(elapsed * 5.2) * 0.18 +
          Math.cos(elapsed * 8.7) * 0.08;
      }
      if (figure) {
        if (!personal || spinning.current) figure.rotation.y += dt * 0.55;
        const motion = figure.userData.motion as FigureMotion | undefined;
        motion?.mixer.update(dt);
      }
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      motionRef.current = undefined;
      disposeObject(scene);
      reflections?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [tokenId, weaponId, shield, lighting, personal, revision]);

  return (
    <>
      <div
        ref={mountRef}
        className="relative h-72 w-full overflow-hidden rounded-xl border border-[#3a2a1c] bg-[#140f0c]"
      />
      {personal &&
        (failed ? (
          <p role="alert">
            Não foi possível exibir o modelo. Confira o arquivo ou substitua o
            token.
          </p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-lg border border-[#745433] px-2 py-1 text-xs"
              onClick={() => {
                spinning.current = !rotate;
                setRotate(!rotate);
              }}
            >
              {rotate ? "Parar giro" : "Girar"}
            </button>
            {clips.map((clip) => (
              <button
                key={clip}
                type="button"
                className="max-w-full break-words rounded-lg border border-[#745433] px-2 py-1 text-xs hover:bg-[#45301c]"
                onClick={() => motionRef.current?.play(clip, { restart: true })}
              >
                {clipLabels[clip] ?? clip.replaceAll("_", " ")}
              </button>
            ))}
          </div>
        ))}
    </>
  );
}
