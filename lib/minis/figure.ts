import { isPersonal, personalUrl } from "./personal";
import { elandor } from "./elandor";
import { solarRole } from "./solar-roles";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { Team } from "@/lib/rules/types";
import {
  KAYKIT_ANIMATION_URLS,
  isEmbeddedFigure,
  isKaykitFigure,
  kaykitLoadout,
  kaykitWeaponUrl,
  monsterMotionClips,
  resolveMonsterToken,
} from "./kaykit";
import { miniSpec } from "./manifest";

export interface FigureMotion {
  mixer: THREE.AnimationMixer;
  clips: string[];
  play(name: string, options?: { timeScale?: number; restart?: boolean; immediate?: boolean }): boolean;
  playFirst(names: readonly string[], options?: { timeScale?: number; restart?: boolean; immediate?: boolean }): string | null;
  snapToEnd(name: string): boolean;
  snapFirstToEnd(names: readonly string[]): string | null;
  duration(name: string): number;
}

export interface FigureGear {
  weaponId?: string;
  shield?: boolean;
  orb?: boolean;
  alternateShield?: boolean;
}

export const TEAM_COLORS: Record<Team, { body: number; trim: number }> = {
  party: { body: 0x3d7ea6, trim: 0x8ec8ea },
  monsters: { body: 0xa63d3d, trim: 0xe08a7a },
};

const loader = new GLTFLoader();
const cache = new Map<string, Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null>>();
let clipCache: Promise<Map<string, THREE.AnimationClip>> | null = null;

export function invalidatePersonal(id: string) {
  cache.delete(personalUrl(id));
}

async function loadPersonal(url: string) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok || !response.body) throw new Error("Modelo indisponível");
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((path) => {
    if (!path.startsWith("blob:")) throw new Error("Recurso externo");
    return path;
  });
  const gltf = await new GLTFLoader(manager).parseAsync(bytes, "");
  gltf.scene.userData.personalScale = Number(response.headers.get("X-Token-Scale")) || 1;
  gltf.scene.userData.personalYaw = Number(response.headers.get("X-Token-Yaw")) || 0;
  return gltf;
}

function loadGltf(url: string): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null> {
  let pending = cache.get(url);
  if (!pending) {
    pending = (url.startsWith("/api/personal-tokens?") ? loadPersonal(url) : loader.loadAsync(url))
      .then((gltf) => ({ scene: gltf.scene, animations: gltf.animations }))
      .catch(() => { cache.delete(url); return null; });
    cache.set(url, pending);
  }
  return pending;
}

function loadKaykitClips(): Promise<Map<string, THREE.AnimationClip>> {
  if (!clipCache) {
    clipCache = Promise.all(KAYKIT_ANIMATION_URLS.map((url) => loadGltf(url))).then((files) => {
      const clips = new Map<string, THREE.AnimationClip>();
      for (const file of files) {
        for (const clip of file?.animations ?? []) {
          if (clip.name !== "T-Pose") clips.set(clip.name, clip);
        }
      }
      return clips;
    });
  }
  return clipCache;
}

function isLoopingClip(name: string): boolean {
  return (
    name.startsWith("Idle") ||
    name.startsWith("Walk") ||
    name.startsWith("Running") ||
    name === "Sit_Floor_Idle" ||
    name === "Sit_Chair_Idle" ||
    name === "Lie_Idle"
  );
}

function attachMotion(
  figure: THREE.Group,
  model: THREE.Object3D,
  clips: Map<string, THREE.AnimationClip>,
  preferredIdle: readonly string[] = ["Idle_A", "Idle"],
  strikes: readonly string[] = [],
): void {
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const [name, clip] of clips) actions.set(name, mixer.clipAction(clip));
  let active: THREE.AnimationAction | undefined;
  // One visible attack per request. Alternate same-duration takes per figure, never globally.
  let strikeIndex = 0;
  const motion: FigureMotion = {
    mixer,
    clips: [...clips.keys()],
    duration(name) {
      return actions.get(name)?.getClip().duration ?? 0;
    },
    play(name, options) {
      const alternate = name === strikes[0];
      const next = actions.get(alternate ? strikes[strikeIndex] : name);
      if (!next) return false;
      if (active === next && next.isRunning() && !options?.restart) return true;
      if (alternate) strikeIndex = (strikeIndex + 1) % strikes.length;
      const immediate = Boolean(options?.immediate);
      if (immediate) {
        mixer.stopAllAction();
      } else {
        active?.fadeOut(0.08);
      }
      next.reset().setEffectiveWeight(1);
      const once = !isLoopingClip(name);
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      next.clampWhenFinished = once;
      const defaultScale = name.startsWith("Walking") ? 1.6 : 1;
      next.setEffectiveTimeScale(options?.timeScale ?? defaultScale);
      if (immediate) {
        next.play();
        mixer.update(0);
      } else {
        next.fadeIn(0.08).play();
      }
      active = next;
      figure.userData.clip = name;
      return true;
    },
    playFirst(names, options) {
      for (const name of names) {
        if (motion.play(name, options)) return name;
      }
      return null;
    },
    snapToEnd(name) {
      const next = actions.get(name);
      if (!next) return false;
      mixer.stopAllAction();
      next.reset();
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
      next.setEffectiveWeight(1);
      next.setEffectiveTimeScale(1);
      next.time = next.getClip().duration;
      next.play();
      active = next;
      figure.userData.clip = name;
      mixer.update(0);
      return true;
    },
    snapFirstToEnd(names) {
      for (const name of names) {
        if (motion.snapToEnd(name)) return name;
      }
      return null;
    },
  };
  figure.userData.motion = motion;
  if (!motion.playFirst(preferredIdle)) {
    const first = motion.clips[0];
    if (first) motion.play(first);
  }
  mixer.update(0);
}

async function attachLoadout(model: THREE.Object3D, miniId: string, gear: FigureGear | undefined, shieldOnly = false): Promise<void> {
  const loadout = kaykitLoadout(miniId, gear?.weaponId, Boolean(gear?.shield));
  if (!loadout) return;
  const hands: Array<["left" | "right", string | null]> = [
    ["left", loadout.left],
    ["right", loadout.right],
  ];
  for (const [hand, prop] of hands) {
    if (!prop || (shieldOnly && hand === "right")) continue;
    const slot =
      model.getObjectByName(hand === "left" ? "handslot.l" : "handslot.r") ??
      model.getObjectByName(hand === "left" ? "handslotl" : "handslotr");
    const file = await loadGltf(kaykitWeaponUrl(prop));
    if (!slot || !file) continue;
    const weapon = file.scene.clone(true);
    weapon.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    slot.add(weapon);
  }
}

export async function loadKaykitProp(url: string): Promise<THREE.Object3D | null> {
  const file = await loadGltf(url);
  return file ? file.scene.clone(true) : null;
}

export function createPawn(team: Team, initials: string): THREE.Group {
  const colors = TEAM_COLORS[team];
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.2, 0.55, 20),
    new THREE.MeshStandardMaterial({ color: colors.body, roughness: 0.55 }),
  );
  body.position.y = 0.275;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 20, 16),
    new THREE.MeshStandardMaterial({ color: colors.trim, roughness: 0.45 }),
  );
  head.position.y = 0.68;
  const label = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: textTexture(initials, "#ffffff"), transparent: true, depthTest: false }),
  );
  label.userData.fallbackTokenCaption = true;
  label.raycast = () => {};
  label.scale.set(0.26, 0.13, 1);
  label.position.set(0, 0.3, 0.2);
  for (const mesh of [body, head]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  group.add(body, head, label);
  return group;
}

export function normalizeModel(
  model: THREE.Object3D,
  targetHeight: number,
  facingOffsetRad = 0,
  alphaLayers?: Readonly<Record<string, number>>,
): THREE.Group {
  const wrapper = new THREE.Group();
  if (facingOffsetRad !== 0) {
    model.rotation.y += facingOffsetRad;
  }
  model.updateMatrixWorld(true);
  // O limite aproximado inclui extremos inativos de morph targets.
  const box = new THREE.Box3().setFromObject(model, Boolean(alphaLayers));
  const size = box.getSize(new THREE.Vector3());
  const scale = size.y > 0 ? targetHeight / size.y : 1;
  model.scale.setScalar(scale);
  model.updateMatrixWorld(true);
  const scaled = new THREE.Box3().setFromObject(model, Boolean(alphaLayers));
  const center = scaled.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= scaled.min.y;
  model.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    // No glTF, o nome original (inclusive espaços) vem em userData.name.
    const authoredName = typeof mesh.userData.name === "string" ? mesh.userData.name : mesh.name;
    const order = alphaLayers?.[authoredName];
    if (order !== undefined) mesh.renderOrder = order;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.castShadow = !alphaLayers || !materials.some((material) => material.transparent);
    mesh.receiveShadow = true;
  });
  wrapper.add(model);
  return wrapper;
}

export async function loadFigure(
  miniId: string | undefined,
  team: Team,
  initials: string,
  height: number,
  gear?: FigureGear,
): Promise<THREE.Group> {
  const spec = miniSpec(miniId);
  if (spec) {
    const template = await loadGltf(spec.url);
    if (template) {
      const model = SkeletonUtils.clone(template.scene);
      if (isPersonal(miniId)) {
        const figure = new THREE.Group();
        const clips = new Map(template.animations.map(c => [c.name, c]));
        const strike = template.animations.find(c => /^(Melee_.*Attack|Attack|Slash)/i.test(c.name));
        if (strike && !clips.has("Attack")) clips.set("Attack", strike);
        if (clips.size) {
          attachMotion(figure, model, clips);
          // Measure the fully weighted idle pose, never the rig's unposed bind frame.
          const motion = figure.userData.motion as FigureMotion;
          motion.playFirst(["Idle_A", "Idle", motion.clips[0]], { immediate: true, restart: true });
        }
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model, true);
        const h = box.max.y - box.min.y;
        if (!Number.isFinite(h) || h <= 0) return createPawn(team, initials);
        // Preserve the authored pivot between the feet for asymmetric weapons.
        const center = box.getCenter(new THREE.Vector3());
        model.position.y -= box.min.y;
        if (Math.abs(center.x) > h * .35) model.position.x -= center.x;
        if (Math.abs(center.z) > h * .35) model.position.z -= center.z;
        model.traverse(node => {
          if (node instanceof THREE.Mesh) node.castShadow = node.receiveShadow = true;
        });
        const pivot = new THREE.Group();
        pivot.scale.setScalar(height * model.userData.personalScale / h);
        pivot.rotation.y = THREE.MathUtils.degToRad(model.userData.personalYaw);
        pivot.add(model);
        figure.add(pivot);
        figure.userData.placeholder = false;
        figure.userData.url = spec.url;
        return figure;
      }
      const hero = elandor(miniId);
      // Elandor's authored pivot is between the boots. A long blade must not shift it.
      const figure = hero ? new THREE.Group() : normalizeModel(model, height * spec.scale, spec.facingOffsetRad ?? 0, spec.alphaLayers);
      if (hero) {
        const bounds = new THREE.Box3().setFromObject(model, true);
        model.scale.setScalar(height * spec.scale / (bounds.max.y - bounds.min.y));
        model.traverse((node) => {
          if (node instanceof THREE.Mesh) node.castShadow = node.receiveShadow = true;
        });
        figure.add(model);
        const native = !gear?.weaponId || hero.weaponId === gear.weaponId;
        const shield = model.getObjectByName("Escudo");
        const alt = model.getObjectByName("Shield_Alternate");
        const armed = gear?.shield ?? true;
        if (shield) shield.visible = armed && !gear?.alternateShield;
        if (alt) {
          alt.visible = armed && !!gear?.alternateShield;
          if (alt.visible) alt.scale.setScalar(1);
        }
        const orb = model.getObjectByName("Orb");
        if (orb) orb.visible = gear?.orb ?? (native && !gear?.shield);
        if (!native) model.getObjectByName("Weapon")!.visible = false;
        if (!native || (!shield && gear?.shield)) {
          await attachLoadout(model, hero.id, shield ? { ...gear, shield: false } : gear, native);
        }
      }
      figure.userData.placeholder = false;
      figure.userData.url = spec.url;
      figure.userData.elevation = spec.elevation ?? 0;
      if (miniId?.startsWith("solar-") && gear?.weaponId) {
        const role = solarRole(miniId);
        const original = role?.weaponId === gear.weaponId || (role?.id === "ranger" && gear.weaponId === "shortbow");
        const quiver = model.getObjectByName("Aljava");
        if (quiver) quiver.visible = Boolean(original);
        const shield = model.getObjectByName("Escudo");
        if(shield) shield.visible = Boolean(original && gear.shield);
        if(!original || (gear.shield && !shield)){
          const weapon = model.getObjectByName("Weapon");
          if(weapon && !original) weapon.visible=false;
          await attachLoadout(model,miniId,gear,Boolean(original));
        }
      }
      if (isEmbeddedFigure(miniId)) {
        const clips = new Map(template.animations.map((clip) => [clip.name, clip]));
        // Recolored Codex dragons share an orange plume skinned to the muzzle.
        // Keep the socket and pose, suppress only the plume, never mutate cached clips.
        const breath = clips.get("Dragon_Breath");
        const token = resolveMonsterToken(miniId);
        if (breath && token?.breathVisual && (token.breathVisual !== "fire" || token.alternateBreath)) {
          const pose = breath.tracks.filter((track) => track.name !== "Spell_Origin.scale");
          clips.set(breath.name, new THREE.AnimationClip(breath.name, breath.duration, pose));
        }
        const preferredIdle = monsterMotionClips(miniId).idle;
        const attacks = token?.attackClips;
        const strikes = attacks?.meleeVariants ? [attacks.melee, ...attacks.meleeVariants] : [];
        attachMotion(figure, model, clips, preferredIdle, strikes);
      } else if (isKaykitFigure(miniId)) {
        await attachLoadout(model, miniId!, gear);
        attachMotion(figure, model, await loadKaykitClips());
      }
      return figure;
    }
  }
  const pawn = createPawn(team, initials);
  pawn.scale.setScalar(height / 0.85);
  pawn.userData.placeholder = true;
  pawn.userData.elevation = 0;
  return pawn;
}

export const FLOAT_TEXT_MIN_WIDTH = 256;
export const FLOAT_TEXT_HEIGHT = 128;
const FLOAT_TEXT_PAD = 16;
const FLOAT_TEXT_BASE_HEIGHT_SCALE = 0.6;

export function floatTextWidth(textWidth: number, minWidth = FLOAT_TEXT_MIN_WIDTH): number {
  return Math.max(minWidth, Math.ceil(textWidth + FLOAT_TEXT_PAD * 2));
}

export function floatSpriteScale(
  canvasWidth: number,
  canvasHeight: number,
  scale: number,
): { width: number; height: number } {
  const height = FLOAT_TEXT_BASE_HEIGHT_SCALE * scale;
  return { width: height * (canvasWidth / canvasHeight), height };
}

export function textTexture(
  text: string,
  color: string,
  options: { background?: string; font?: string; width?: number; height?: number } = {},
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const height = options.height ?? FLOAT_TEXT_HEIGHT;
  const font = options.font ?? `bold ${Math.floor(height * 0.6)}px Arial`;
  ctx.font = font;
  canvas.width = floatTextWidth(ctx.measureText(text).width, options.width ?? FLOAT_TEXT_MIN_WIDTH);
  canvas.height = height;
  if (options.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(0,0,0,0.85)";
  ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function ringTexture(text: string, team: Team, raging = false): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = raging ? "#6d140f" : team === "party" ? "#e9e2d0" : "#efe3cf";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (text) {
    ctx.font = "bold 40px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = raging ? "#ffd2c4" : "#b3261e";
    const copies = 4;
    for (let i = 0; i < copies; i++) {
      ctx.fillText(text, (canvas.width / copies) * (i + 0.5), canvas.height / 2 + 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

export function healthColor(hp: number, maxHp: number): string {
  const ratio = maxHp <= 0 ? 0 : hp / maxHp;
  if (ratio > 0.6) return "#4ade80";
  if (ratio > 0.3) return "#fbbf24";
  return "#ef4444";
}

export function showsHpNumbers(
  team: Team,
  options: boolean | { showEnemyHpNumbers?: boolean; viewerTeam?: Team } = false,
): boolean {
  if (typeof options === "boolean") {
    return team === "party" || options;
  }
  const viewerTeam = options.viewerTeam ?? "party";
  return team === viewerTeam || Boolean(options.showEnemyHpNumbers);
}

export function statusHpLabel(hp: number, maxHp: number): string {
  return `${Math.max(0, hp)}/${maxHp}`;
}

export const STATUS_PLATE_MIN_WIDTH = 256;
const STATUS_PLATE_PAD = 16;
const STATUS_PLATE_BASE_SCALE = 1.3;

const TOKEN_LEVEL_SUFFIX = /\s+de\s+\d+[º°]\s+n[íi]vel\b/gi;

export function tokenStatusLabel(name: string): string {
  return name.replace(TOKEN_LEVEL_SUFFIX, "").replace(/\s{2,}/g, " ").trim();
}

export function statusPlateWidth(textWidth: number): number {
  return Math.max(STATUS_PLATE_MIN_WIDTH, Math.ceil(textWidth + STATUS_PLATE_PAD * 2));
}

export function statusSpriteWidth(canvasWidth: number): number {
  return canvasWidth * (STATUS_PLATE_BASE_SCALE / STATUS_PLATE_MIN_WIDTH);
}

export function statusSpriteHeight(canvasHeight: number): number {
  return canvasHeight * (0.28 / 56);
}

export function statusTexture(
  combatant: {
    name: string;
    hp: number;
    maxHp: number;
    team: Team;
  },
  options?: { showEnemyHpNumbers?: boolean; viewerTeam?: Team; altitudeLabel?: string },
): THREE.CanvasTexture {
  const viewerTeam = options?.viewerTeam ?? "party";
  const showBar = showsHpNumbers(combatant.team, {
    showEnemyHpNumbers: options?.showEnemyHpNumbers,
    viewerTeam,
  });
  const altLabel = options?.altitudeLabel?.trim() || "";
  const altHeaderH = altLabel ? 42 : 0;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const label = tokenStatusLabel(combatant.name);
  ctx.font = "bold 34px Arial";
  const nameWidth = ctx.measureText(label).width;
  ctx.font = "bold 24px Arial";
  const altWidth = altLabel ? ctx.measureText(altLabel).width + 32 : 0;
  canvas.width = statusPlateWidth(Math.max(nameWidth, altWidth));
  canvas.height = (showBar ? 112 : 56) + altHeaderH;
  const cx = canvas.width / 2;

  if (altLabel) {
    const pillW = Math.min(canvas.width - 16, Math.max(104, Math.ceil(altWidth)));
    const pillX = cx - pillW / 2;
    const pillY = 4;
    const pillH = 34;
    ctx.fillStyle = "rgba(12, 74, 110, 0.92)";
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 14);
    ctx.fill();
    ctx.stroke();
    ctx.font = "bold 24px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e0f2fe";
    ctx.fillText(altLabel, cx, pillY + pillH / 2 + 1);
  }

  ctx.font = "bold 34px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(0,0,0,0.9)";
  ctx.strokeText(label, cx, altHeaderH + 26);
  ctx.fillStyle = combatant.team === viewerTeam ? "#cfe8f7" : "#f7d2cb";
  ctx.fillText(label, cx, altHeaderH + 26);
  if (showBar) {
    const barW = 200;
    const barX = (canvas.width - barW) / 2;
    const barY = altHeaderH + 54;
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(barX, barY, barW, 42);
    const ratio = combatant.maxHp > 0 ? Math.max(0, combatant.hp) / combatant.maxHp : 0;
    ctx.fillStyle = healthColor(combatant.hp, combatant.maxHp);
    ctx.fillRect(barX + 3, barY + 3, (barW - 6) * Math.min(1, ratio), 36);
    ctx.font = "bold 26px Arial";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    const hp = statusHpLabel(combatant.hp, combatant.maxHp);
    ctx.strokeText(hp, cx, barY + 21);
    ctx.fillStyle = "#111827";
    ctx.fillText(hp, cx, barY + 21);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function disposeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = (child as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    const materials = Array.isArray(material) ? material : material ? [material] : [];
    for (const mat of materials) {
      const mapped = mat as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
      mapped.map?.dispose();
      mat.dispose();
    }
  });
}
