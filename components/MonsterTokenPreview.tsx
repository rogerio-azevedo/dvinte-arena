"use client";

import {softenBase} from "@/lib/minis/token-base";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { disposeObject, loadFigure, type FigureMotion } from "@/lib/minis/figure";
import { disposeFx } from "@/lib/minis/fx/arcane";
import {
  BREATHS,
  type BreathVisual,
  BREATH_DURATION_MS,
  BREATH_RELEASE_MS,
  dragonBreathCharge,
  dragonBreathImpact,
  dragonBreathJet,
} from "@/lib/minis/fx/fire-breath";
import { monsterMotionClips, resolveMonsterToken } from "@/lib/minis/kaykit";
import { baseRadius, sizeGridSquares, sizeScale, sizeSpec } from "@/lib/minis/manifest";
import type { Size } from "@/lib/rules/types";

const BASE_HEIGHT = 0.08;

const CLIP_LABELS: Record<string, string> = {
  Disguise: "Disfarce",
  Reveal: "Revelar",
  Idle_A: "Parado",
  Idle: "Parado",
  Idle_B: "Rugido",
  Walking_A: "Andar",
  Walk: "Andar",
  Running_A: "Investida",
  Attack: "Ataque",
  Claw_Right: "Pinça direita",
  Tentacle_Right: "Tentáculo direito",
  Otyugh_Bite: "Mordida",
  Inspect_Bite: "Mordida · inspeção",
  Inspect_Strands: "Filamentos · inspeção",
  Spear_Thrust: "Estocada",
  Axe_Heavy_Chop: "Golpe de Machado",
  Sword_Shield_Slash: "Corte de Espada",
  Claw_Swipe: "Garra direita",
  Ghoul_Left: "Garra esquerda",
  Ghoul_Bite: "Mordida",
  Ranged_Bow_Draw: "Puxar Arco",
  Ranged_Bow_Release: "Disparo",
  Club_Heavy_Smash: "Golpe de Clava",
  Dragon_Bite: "Mordida",
  Dragon_Claw: "Garras",
  Dragon_Tail_Slap: "Cauda",
  Dragon_Breath: "Sopro",
  Hit_A: "Dano",
  Hit: "Dano",
  Dodge_Backward: "Esquiva",
  Death_A: "Morte",
  Death: "Morte",
  Melee_1H_Attack_Slice_Horizontal: "Corte 1M",
  Melee_1H_Attack_Stab: "Estocada",
};

const DRAGON_CLIP_ORDER = Object.keys(CLIP_LABELS);
const GENERIC_CLIP_ORDER = [
  "Idle_A",
  "Walking_A",
  "Running_A",
  "Melee_1H_Attack_Slice_Horizontal",
  "Hit_A",
  "Dodge_Backward",
  "Death_A",
];

function clipLabel(name: string): string {
  return CLIP_LABELS[name] ?? name.replace(/_/g, " ");
}

function isLoopingClip(name: string): boolean {
  return name.startsWith("Idle") || name.startsWith("Walk") || name.startsWith("Running");
}

function buildTacticalGrid(gridExtent: number, monsterSquares: number): THREE.Group {
  const group = new THREE.Group();
  const half = gridExtent / 2;

  // Piso escuro de mesa tática
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(gridExtent, gridExtent),
    new THREE.MeshStandardMaterial({ color: 0x1b130e, roughness: 0.94 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Linhas de grade 1×1 (= 1,5 m / 5 pés por casa)
  const points: number[] = [];
  for (let i = -half; i <= half; i += 1) {
    points.push(i, 0.004, -half, i, 0.004, half);
    points.push(-half, 0.004, i, half, 0.004, i);
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  group.add(
    new THREE.LineSegments(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0x7a5c3e, transparent: true, opacity: 0.35 }),
    ),
  );

  // Destaque exato das casas ocupadas pelo tamanho do monstro (1×1, 2×2, 3×3, 4×4 ou 6×6)
  const footprint = new THREE.Mesh(
    new THREE.PlaneGeometry(monsterSquares, monsterSquares),
    new THREE.MeshBasicMaterial({
      color: 0xa63d3d,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  footprint.rotation.x = -Math.PI / 2;
  footprint.position.y = 0.007;
  group.add(footprint);

  const footprintEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.PlaneGeometry(monsterSquares, monsterSquares)),
    new THREE.LineBasicMaterial({ color: 0xe08a7a, transparent: true, opacity: 0.85 }),
  );
  footprintEdges.rotation.x = -Math.PI / 2;
  footprintEdges.position.y = 0.01;
  group.add(footprintEdges);

  return group;
}

function buildTokenBase(radius: number, accentHex: number): THREE.Group {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.04, BASE_HEIGHT, 40),
    new THREE.MeshStandardMaterial({ color: 0x121010, roughness: 0.38, metalness: 0.14 }),
  );
  disc.position.y = BASE_HEIGHT / 2;
  softenBase(disc);
  disc.receiveShadow = true;

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.03, Math.max(0.018, radius * 0.025), 8, 48),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.28,
      roughness: 0.45,
    }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.025;

  const facing = new THREE.Mesh(
    new THREE.ConeGeometry(Math.min(0.18, radius * 0.18), Math.min(0.32, radius * 0.32), 3),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.35,
      roughness: 0.45,
    }),
  );
  facing.rotation.x = Math.PI / 2;
  facing.position.set(0, BASE_HEIGHT + 0.025, radius * 0.82);

  group.add(disc, rim, facing);
  return group;
}

export function MonsterTokenPreview({
  monsterId,
  name,
  size,
  tokenStatus,
  tokenLabel,
}: {
  monsterId: string;
  name: string;
  size: Size;
  tokenStatus?: "unique" | "generic" | "missing";
  tokenLabel?: string;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [clips, setClips] = useState<string[]>([]);
  const [activeClip, setActiveClip] = useState<string>("Idle_A");
  const [showReference, setShowReference] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [loadingModel, setLoadingModel] = useState(true);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const monsterTok = resolveMonsterToken(monsterId);
  const resolvedTokenStatus: "unique" | "generic" | "missing" =
    tokenStatus ?? (monsterTok ? "unique" : "generic");
  const isMissingModel = resolvedTokenStatus === "missing";

  const [activeBreathType, setActiveBreathType] = useState<BreathVisual>();
  const playClipRef = useRef<((clipName: string, visual?: BreathVisual) => void) | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  const zoomStepRef = useRef<((factor: number) => void) | null>(null);
  const autoRotateRef = useRef(autoRotate);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    if (isMissingModel) return;
    const mount = mountRef.current;
    if (!mount) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const squares = sizeGridSquares(size);
    const radius = baseRadius(size);
    const targetHeight = sizeScale(size);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      const frameId = requestAnimationFrame(() => {
        setWebglUnavailable(true);
        setLoadingModel(false);
      });
      return () => cancelAnimationFrame(frameId);
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.cursor = "grab";
    renderer.domElement.style.touchAction = "none";
    mount.appendChild(renderer.domElement);

    const onContextLost = (event: Event) => {
      event.preventDefault();
      setWebglUnavailable(true);
      setLoadingModel(false);
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);

    scene.add(new THREE.HemisphereLight(0xfff0d4, 0x261912, 1.35));
    const key = new THREE.DirectionalLight(0xfff1d6, 1.85);
    const lightDist = Math.max(4, squares * 1.8);
    key.position.set(lightDist * 0.75, lightDist * 1.4, lightDist * 0.9);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const shadowBound = Math.max(3, squares * 1.4);
    key.shadow.camera.left = -shadowBound;
    key.shadow.camera.right = shadowBound;
    key.shadow.camera.top = shadowBound;
    key.shadow.camera.bottom = -shadowBound;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = lightDist * 4;
    key.shadow.bias = -0.0005;
    scene.add(key);

    const rimLight = new THREE.DirectionalLight(0x8ec8ea, 0.55);
    rimLight.position.set(-lightDist, lightDist * 0.7, -lightDist);
    scene.add(rimLight);

    const warmBounce = new THREE.DirectionalLight(0xff8c42, 0.35);
    warmBounce.position.set(0, 1.2, lightDist);
    scene.add(warmBounce);

    const gridExtent = Math.max(6, Math.ceil((squares + 4) / 2) * 2);
    const floorGroup = buildTacticalGrid(gridExtent, squares);
    scene.add(floorGroup);

    const monsterRoot = new THREE.Group();
    const monsterBase = buildTokenBase(radius, 0xe08a7a);
    const monsterFacing = -Math.PI / 2; // face reference to the left
    monsterBase.rotation.y = monsterFacing;
    monsterRoot.add(monsterBase);
    scene.add(monsterRoot);

    const refRoot = new THREE.Group();
    const refOffsetX = -(squares / 2 + 0.85);
    refRoot.position.set(refOffsetX, 0, 0);
    if (showReference) {
      refRoot.add(buildTokenBase(baseRadius("medium"), 0x8ec8ea));
      // Destaque 1×1 da casa do herói de referência
      const refCell = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)),
        new THREE.LineBasicMaterial({ color: 0x8ec8ea, transparent: true, opacity: 0.65 }),
      );
      refCell.rotation.x = -Math.PI / 2;
      refCell.position.y = 0.01;
      refRoot.add(refCell);
      scene.add(refRoot);
    }

    const fxGroup = new THREE.Group();
    scene.add(fxGroup);

    // Controle de órbita da câmera
    const defaultYaw = monsterTok?.previewYaw ?? 0.18;
    const defaultPitch = Math.PI / 6; // 30° tabletop perspective
    const defaultTarget = new THREE.Vector3(showReference ? refOffsetX * 0.16 : 0, targetHeight * 0.48, 0);
    let defaultDistance = Math.max(3.2, targetHeight * 2.55, squares * 1.45 + (showReference ? 1.0 : 0.4));

    let yaw = defaultYaw;
    let pitch = defaultPitch;
    let distance = defaultDistance;
    const target = defaultTarget.clone();
    let breathFrame = 0;

    const applyCamera = () => {
      const cosP = Math.cos(pitch);
      // Make room for the jet without losing the user's orbit or zoom.
      const fit = Math.max(1, 1.38 / camera.aspect);
      const viewDistance = distance * fit * (1 + breathFrame * 0.4);
      target.x = defaultTarget.x - breathFrame * targetHeight * 0.65;
      camera.position.set(
        target.x + Math.sin(yaw) * cosP * viewDistance,
        target.y + Math.sin(pitch) * viewDistance,
        target.z + Math.cos(yaw) * cosP * viewDistance,
      );
      camera.lookAt(target);
    };
    applyCamera();

    resetViewRef.current = () => {
      autoRotateRef.current = false;
      setAutoRotate(false);
      yaw = defaultYaw;
      pitch = defaultPitch;
      distance = defaultDistance;
      target.copy(defaultTarget);
      applyCamera();
    };

    zoomStepRef.current = (factor: number) => {
      distance = THREE.MathUtils.clamp(
        distance * factor,
        Math.max(1.4, targetHeight * 0.9),
        Math.max(18, defaultDistance * 2.4),
      );
      applyCamera();
    };

    let dragging: { x: number; y: number } | null = null;
    const canvas = renderer.domElement;
    const onPointerDown = (event: PointerEvent) => {
      dragging = { x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = "grabbing";
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      const dx = event.clientX - dragging.x;
      const dy = event.clientY - dragging.y;
      dragging = { x: event.clientX, y: event.clientY };
      yaw -= dx * 0.01;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.008, 0.08, 1.32);
      applyCamera();
    };
    const onPointerUp = (event: PointerEvent) => {
      dragging = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      canvas.style.cursor = "grab";
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      distance = THREE.MathUtils.clamp(
        distance * (1 + event.deltaY * 0.0012),
        Math.max(1.4, targetHeight * 0.9),
        Math.max(18, defaultDistance * 2.4),
      );
      applyCamera();
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      applyCamera();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    let monsterFigure: THREE.Group | null = null;
    let refFigure: THREE.Group | null = null;
    let disposed = false;
    let frame = 0;
    let idleAfter = 0;
    let manualClipActive = !prefersReducedMotion;
    let activeBreath:
      | {
          elapsed: number;
          releaseMs: number;
          visual: BreathVisual;
          aim: THREE.Vector3 | null;
          charge: ReturnType<typeof dragonBreathCharge>;
          jet: ReturnType<typeof dragonBreathJet> | null;
          impact: ReturnType<typeof dragonBreathImpact> | null;
          impactStarted: number;
          scaleFactor: number;
        }
      | null = null;

    const clearBreath = () => {
      if (!activeBreath) return;
      fxGroup.remove(activeBreath.charge.group);
      disposeFx(activeBreath.charge.group);
      if (activeBreath.jet) {
        fxGroup.remove(activeBreath.jet.group);
        disposeFx(activeBreath.jet.group);
      }
      if (activeBreath.impact) {
        fxGroup.remove(activeBreath.impact.group);
        disposeFx(activeBreath.impact.group);
      }
      activeBreath = null;
    };

    const breathOrigin = (): THREE.Vector3 => {
      if (monsterFigure) {
        const node = monsterFigure.getObjectByName("Spell_Origin");
        if (node) {
          const world = new THREE.Vector3();
          node.getWorldPosition(world);
          return world;
        }
      }
      return new THREE.Vector3(-radius * 0.7, BASE_HEIGHT + targetHeight * 0.62, 0);
    };

    const triggerClip = (clipName: string, visual = monsterTok?.breathVisual) => {
      if (!monsterFigure) return;
      const motion = monsterFigure.userData.motion as FigureMotion | undefined;
      if (!motion) return;
      if (!motion.play(clipName, { timeScale: 1, restart: true })) return;
      manualClipActive = true;
      idleAfter = 0;
      clearBreath();
      setActiveClip(clipName);

      if (clipName === "Dragon_Breath" && visual) {
        setActiveBreathType(visual);
        const scaleFactor = Math.max(0.75, Math.min(2.6, targetHeight / 1.35));
        const charge = dragonBreathCharge(visual, scaleFactor);
        fxGroup.add(charge.group);
        activeBreath = {
          visual,
          aim: null,
          elapsed: 0,
          releaseMs: monsterTok?.breathReleaseMs ?? BREATH_RELEASE_MS,
          charge,
          jet: null,
          impact: null,
          impactStarted: 0,
          scaleFactor,
        };
      }

      if (
        !isLoopingClip(clipName) &&
        !clipName.startsWith("Death") &&
        clipName !== monsterTok?.inspection?.disguise
      ) {
        idleAfter = Math.max(0.6, motion.duration(clipName) + 0.18);
      }
    };
    playClipRef.current = triggerClip;

    void loadFigure(monsterId, "monsters", name.slice(0, 2).toUpperCase(), targetHeight).then(
      (loaded) => {
        if (disposed) {
          disposeObject(loaded);
          return;
        }
        loaded.position.y = BASE_HEIGHT + (monsterTok?.elevation ?? 0);
        loaded.rotation.y = monsterFacing;
        monsterFigure = loaded;
        monsterRoot.add(loaded);
        const motion = loaded.userData.motion as FigureMotion | undefined;
        motion?.mixer.update(0);
        loaded.updateMatrixWorld(true);

        const available = motion?.clips ?? [];
        const order = monsterTok ? DRAGON_CLIP_ORDER : GENERIC_CLIP_ORDER;
        const list = order.filter((clip) => available.includes(clip));
        setClips(list.length > 0 ? list : available.slice(0, 8));
        const idleClips = monsterMotionClips(monsterId).idle;
        const initialIdle = idleClips.find((clip) => available.includes(clip)) ?? available[0] ?? "Idle_A";
        setActiveClip(initialIdle);
        setLoadingModel(false);

        const box = new THREE.Box3().setFromObject(monsterRoot, Boolean(monsterTok?.alphaLayers));
        const dim = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        // Some inspection animations (like the mimic's raised lid) are taller
        // than the loaded idle frame. Frame their full visual height here only.
        const framingHeight = monsterTok?.inspection?.framingHeight ?? 0;
        const left = showReference ? Math.min(box.min.x, refOffsetX - 0.55) : box.min.x;
        const right = box.max.x;
        defaultTarget.set(
          (left + right) / 2,
          Math.max(center.y * 0.9, framingHeight * 0.47),
          center.z,
        );
        target.copy(defaultTarget);
        defaultDistance = Math.max(
          3.1,
          Math.max(dim.y, framingHeight) * 2.55,
          dim.x * 1.65 + (showReference ? 1.4 : 0.4),
          (right - left) * 1.28,
          squares * 1.55,
        );
        // A three-quarter view brings the reference knight closer to the camera.
        if (showReference && monsterTok?.previewYaw !== undefined) {
          defaultDistance *= 1 + 0.24 * Math.abs(Math.sin(defaultYaw));
        }
        distance = defaultDistance;
        applyCamera();
      },
    ).catch(() => {
      if (!disposed) setLoadingModel(false);
    });

    if (showReference) {
      void loadFigure("knight", "party", "H", sizeScale("medium"), {
        weaponId: "longsword",
        shield: true,
      }).then((loaded) => {
        if (disposed) {
          disposeObject(loaded);
          return;
        }
        loaded.position.y = BASE_HEIGHT;
        loaded.rotation.y = Math.PI / 2; // KayKit forward +Z points toward the monster on +X
        refFigure = loaded;
        refRoot.add(loaded);
        const motion = loaded.userData.motion as FigureMotion | undefined;
        motion?.mixer.update(0);
      });
    }

    let lastFrame = performance.now();
    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.max(0, Math.min(0.1, (now - lastFrame) / 1000));
      lastFrame = now;
      if (autoRotateRef.current && !dragging && !prefersReducedMotion) yaw += dt * 0.28;
      breathFrame = THREE.MathUtils.damp(breathFrame, activeBreath ? 1 : 0, 6, dt);
      applyCamera();
      if (monsterFigure && (!prefersReducedMotion || manualClipActive)) {
        const motion = monsterFigure.userData.motion as FigureMotion | undefined;
        motion?.mixer.update(dt);
        if (idleAfter > 0) {
          idleAfter -= dt;
          if (idleAfter <= 0) {
            const played = motion?.playFirst(monsterMotionClips(monsterId).idle);
            if (played) setActiveClip(played);
            if (prefersReducedMotion) {
              motion?.mixer.update(0);
              manualClipActive = false;
            }
          }
        }
      }
      if (refFigure && !prefersReducedMotion) {
        const motion = refFigure.userData.motion as FigureMotion | undefined;
        motion?.mixer.update(dt);
      }
      if (activeBreath) {
        activeBreath.elapsed += dt * 1000;
        const elapsed = activeBreath.elapsed;
        const origin = breathOrigin();
        if (elapsed < activeBreath.releaseMs) {
          activeBreath.charge.update(origin, elapsed / Math.max(1, activeBreath.releaseMs));
        } else {
          activeBreath.charge.group.visible = false;
          const jetElapsed = elapsed - activeBreath.releaseMs;
          const jetT = jetElapsed / BREATH_DURATION_MS;
          const aim = activeBreath.aim ??= origin
            .clone()
            .add(new THREE.Vector3(-Math.max(1.6, targetHeight * 1.35), -targetHeight * 0.28, 0));
          aim.y = Math.max(0.18, aim.y);
          if (!activeBreath.jet) {
            activeBreath.jet = dragonBreathJet(activeBreath.visual, origin, aim, activeBreath.scaleFactor);
            fxGroup.add(activeBreath.jet.group);
          }
          if (jetT <= 1) {
            activeBreath.jet.update(jetT, origin);
          } else {
            activeBreath.jet.group.visible = false;
            if (!activeBreath.impact) {
              activeBreath.impact = dragonBreathImpact(activeBreath.visual, aim, activeBreath.scaleFactor);
              activeBreath.impactStarted = elapsed;
              fxGroup.add(activeBreath.impact.group);
            }
            const impactT = (elapsed - activeBreath.impactStarted) / 320;
            if (impactT <= 1) {
              activeBreath.impact.update(impactT);
            } else {
              clearBreath();
            }
          }
        }
      }
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      playClipRef.current = null;
      resetViewRef.current = null;
      zoomStepRef.current = null;
      clearBreath();
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      key.shadow.dispose();
      disposeObject(floorGroup);
      disposeObject(monsterRoot);
      disposeObject(refRoot);
      disposeFx(fxGroup);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [monsterId, name, size, showReference, monsterTok, isMissingModel]);

  const spec = sizeSpec(size);
  const actions = clips.flatMap((clip) => {
    const visual = clip === "Dragon_Breath" ? monsterTok?.breathVisual : undefined;
    const primary = { clip, visual };
    return visual && monsterTok?.alternateBreath
      ? [primary, { clip, visual: monsterTok.alternateBreath }]
      : [primary];
  });

  if (isMissingModel || webglUnavailable) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-[#3a2a1c] bg-[#140f0c] p-6 text-sm text-[#cbb69a]"
      >
        <div className="font-semibold text-[#f3e6d0]">
          {isMissingModel
            ? "Sem modelo 3D cadastrado para esta criatura"
            : "Visualização 3D indisponível neste navegador (WebGL desativado)"}
        </div>
        <p className="mt-1.5 text-xs leading-5 text-[#9b866e]">
          {isMissingModel
            ? "Esta criatura ainda não possui arquivo GLB no registro oficial. Em combate, ela usa um peão tático respeitando exatamente seu porte na grade, e toda a ficha e regras permanecem acessíveis."
            : "Não foi possível inicializar o contexto WebGL neste dispositivo. Você pode continuar consultando normalmente a ficha completa, atributos, ataques e habilidades nas outras abas."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-lg border border-[#4a3522] bg-[#1a120d] px-2.5 py-1 text-[#f3e6d0]">
            Porte: {spec.labelPt} · {spec.spaceLabel}
          </span>
          <span className="rounded-lg border border-[#3a2a1c] bg-[#1a120d] px-2.5 py-1 text-[#b9a48a]">
            Base Ø {(spec.baseRadius * 2).toFixed(2)} u · Altura {spec.height.toFixed(2)} u
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="w-full overflow-hidden rounded-2xl border border-[#3a2a1c] bg-gradient-to-b from-[#1a120d] via-[#140e0b] to-[#0f0a08]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className={`rounded-lg border px-2.5 py-1 font-medium ${
                resolvedTokenStatus === "unique"
                  ? "border-[#a67c37] bg-[#362414]/90 text-[#f5cf82]"
                  : "border-[#4a3a2a] bg-[#221812]/90 text-[#cbb69a]"
              }`}
            >
              {resolvedTokenStatus === "unique"
                ? `Modelo próprio${monsterTok?.label || tokenLabel ? ` · ${monsterTok?.label ?? tokenLabel}` : ""}`
                : "Modelo genérico (KayKit)"}
            </span>
            <span className="rounded-lg border border-[#4a3522] bg-[#1a120d]/85 px-2.5 py-1 text-[#f3e6d0]">
              {spec.labelPt} · {spec.spaceLabel}
            </span>
            <span className="hidden rounded-lg border border-[#3a2a1c] bg-[#1a120d]/80 px-2.5 py-1 text-[#b9a48a] sm:inline">
              Base Ø {(spec.baseRadius * 2).toFixed(2)} u · Altura {spec.height.toFixed(2)} u
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={showReference}
              onClick={() => setShowReference((prev) => !prev)}
              className={`rounded-lg border px-2.5 py-1 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                showReference
                  ? "border-[#4b7da0] bg-[#1a2c3a]/90 text-[#bfe0f7]"
                  : "border-[#3a2a1c] bg-[#1a120d]/85 text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              {showReference ? "Comparar Cavaleiro: ON" : "Comparar Cavaleiro: OFF"}
            </button>
            <button
              type="button"
              aria-label="Aproximar câmera"
              onClick={() => zoomStepRef.current?.(0.84)}
              className="rounded-lg border border-[#3a2a1c] bg-[#1a120d]/85 px-2 py-1 text-xs text-[#b9a48a] transition hover:border-[#6a4c2e] hover:text-[#f3e6d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            >
              +
            </button>
            <button
              type="button"
              aria-label="Afastar câmera"
              onClick={() => zoomStepRef.current?.(1.18)}
              className="rounded-lg border border-[#3a2a1c] bg-[#1a120d]/85 px-2 py-1 text-xs text-[#b9a48a] transition hover:border-[#6a4c2e] hover:text-[#f3e6d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            >
              −
            </button>
            <button
              type="button"
              aria-pressed={autoRotate}
              onClick={() => setAutoRotate((prev) => !prev)}
              className={`rounded-lg border px-2.5 py-1 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                autoRotate
                  ? "border-[#a67c37] bg-[#2a1d11]/90 text-[#f0c36a]"
                  : "border-[#3a2a1c] bg-[#1a120d]/85 text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              {autoRotate ? "Girar: ON" : "Girar: OFF"}
            </button>
            <button
              type="button"
              onClick={() => resetViewRef.current?.()}
              className="rounded-lg border border-[#3a2a1c] bg-[#1a120d]/85 px-2.5 py-1 text-xs text-[#b9a48a] transition hover:border-[#6a4c2e] hover:text-[#f3e6d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="relative">
          <div ref={mountRef} className="aspect-[1.45] max-h-[25rem] w-full" />
          {loadingModel && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#140e0b]/60 text-xs text-[#cbb69a]">
              Carregando miniatura 3D de {name}...
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[#2a1f16] px-3 py-2.5 text-[11px] text-[#9b866e]">
          <span>Arraste para girar · Scroll ou +/− para zoom · 1 casa = 1,5 m (5 pés)</span>
          {showReference ? (
            <span className="text-[#8ec8ea]">Escala real vs Cavaleiro KayKit Médio (1×1)</span>
          ) : null}
        </div>
      </div>

      {resolvedTokenStatus === "generic" && (
        <p className="rounded-xl border border-[#4a3a2a] bg-[#1a120d] px-3 py-2 text-xs leading-5 text-[#cbb69a]">
          <strong className="text-[#f0c36a]">Modelo genérico:</strong> esta criatura ainda não possui
          GLB próprio; a prévia usa o esqueleto KayKit preservando exatamente o tamanho{" "}
          <strong>{spec.labelPt}</strong> ({spec.gridSquares}×{spec.gridSquares} na grade).
        </p>
      )}

      {clips.length > 0 ? (
        <div className="rounded-2xl border border-[#3a2a1c] bg-[#1a120d] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#b9a48a]">
            <span className="font-medium text-[#d4a054]">Animações disponíveis ({actions.length})</span>
            <span>
              Clipe ativo:{" "}
              {activeClip === "Dragon_Breath" && activeBreathType
                ? BREATHS[activeBreathType].label
                : clipLabel(activeClip)}
            </span>
          </div>
          {clips.includes("Inspect_Strands") && (
            <p className="mb-2 text-xs text-[#b9a48a]">
              A ficha usa toque à distância. A mordida e a extensão dos filamentos são demonstrações visuais, sem arrastar o alvo.
            </p>
          )}
          {monsterTok?.inspection && (
            <p className="mb-2 text-xs text-[#b9a48a]">
              Disfarce e revelação são apenas animações de inspeção visual. Não alteram o combate.
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {actions.map(({ clip, visual }) => {
              const selected = activeClip === clip && (!visual || visual === activeBreathType);
              const isBreath = Boolean(visual);
              return (
                <button
                  key={visual ?? clip}
                  aria-pressed={selected}
                  type="button"
                  onClick={() => playClipRef.current?.(clip, visual)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                    selected
                      ? isBreath
                        ? "border-[#ff7b29] bg-[#591b0c] text-[#ffe0a3]"
                        : "border-[#d4a054] bg-[#362414] text-[#f7dca8]"
                      : isBreath
                        ? "border-[#6b2d18] bg-[#2a140d] text-[#f2a679] hover:border-[#d95d24]"
                        : "border-[#3a2a1c] bg-[#221812] text-[#cbb69a] hover:border-[#6a4c2e] hover:text-[#f3e6d0]"
                  }`}
                >
                  {visual ? "Sopro · " + BREATHS[visual].label : clipLabel(clip)}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
