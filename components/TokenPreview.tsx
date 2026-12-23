"use client";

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

type PreviewProps = RangeProps & { choosing?: boolean; suggestedBow?: string };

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

function Preview({ choosing, suggestedBow, ...props }: PreviewProps) {
  const [showEquipped, setShowEquipped] = useState(false);
  const solar = props.tokenId.startsWith("solar-");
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
}: {
  tokenId: string;
  weaponId: string;
  shield: boolean;
}) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    camera.position.set(0, 0.85, 2.4);
    camera.lookAt(0, 0.55, 0);

    scene.add(new THREE.HemisphereLight(0xf4e4c8, 0x2a1c14, 1.45));
    const key = new THREE.DirectionalLight(0xfff1d6, 1.7);
    key.position.set(1.4, 2.4, 1.8);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x8ec8ea, 0.35);
    fill.position.set(-1.6, 1.2, -1.2);
    scene.add(fill);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 32),
      new THREE.MeshStandardMaterial({ color: 0x1a120e, roughness: 0.9 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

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
        motion?.mixer.update(0);
        loaded.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(loaded);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const dist = Math.max(2.7, size.y * 2.7, size.x * 2.8);
        camera.position.set(0.18, center.y + size.y * 0.04, dist);
        camera.lookAt(0, center.y * 0.92, 0);
      },
    );

    const tick = () => {
      if (disposed) return;
      const dt = clock.getDelta();
      if (figure) {
        figure.rotation.y += dt * 0.55;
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
      if (figure) disposeObject(figure);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [tokenId, weaponId, shield]);

  return (
    <div
      ref={mountRef}
      className="relative h-72 w-full overflow-hidden rounded-xl border border-[#3a2a1c] bg-[#140f0c]"
    />
  );
}
