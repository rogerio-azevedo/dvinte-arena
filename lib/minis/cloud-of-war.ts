import * as THREE from "three";
import { footprintCells } from "@/lib/rules/terrain";
import type { ArenaMap, Combatant, Position, Size, Team } from "@/lib/rules/types";
import {
  CELL_VISION_CODE,
  type AmbientLightLevel,
  type CellVisionCode,
  type ViewerVisionProjection,
} from "@/lib/rules/vision";
import { surfaceWorldY } from "./terrain-scene";

export interface TokenVisionDisplay {
  visible: boolean;
  darkvisionTinted: boolean;
}

/**
 * Confirma que a projeção de visão corresponde exatamente às dimensões do mapa atual
 * (evita ler índices de outra fase/mapa durante transições).
 */
export function visionMatchesMap(
  vision: Pick<ViewerVisionProjection, "width" | "height" | "cells"> | null | undefined,
  map: Pick<ArenaMap, "width" | "height">,
): boolean {
  return Boolean(
    vision &&
      vision.width === map.width &&
      vision.height === map.height &&
      vision.cells.length === vision.width * vision.height,
  );
}

/**
 * Determina se um combatente já autorizado no DTO pertence ao espectador/equipe visível
 * e nunca deve desaparecer por atraso de animação ou ausência de luz.
 * - Modo `party`: toda a equipe `viewerTeam` (respeita PvP via `viewerTeam`).
 * - Modo `individual`: apenas o próprio herói observador (`observerSummary.heroId`) e seu companheiro.
 * - Inimigos/adversários (`team !== viewerTeam`): nunca retornam `true`.
 */
export function isAuthorizedVisibleAlly(
  combatant: Pick<Combatant, "id" | "team" | "companionMeta">,
  vision: Pick<ViewerVisionProjection, "mode" | "observerSummary">,
  viewerTeam: Team = "party",
): boolean {
  if (combatant.team !== viewerTeam) return false;
  if (vision.mode === "party" || vision.mode === "off") return true;
  if (vision.mode === "individual") {
    const viewerHeroId = vision.observerSummary.heroId;
    if (!viewerHeroId) return false;
    return (
      combatant.id === viewerHeroId ||
      combatant.companionMeta?.ownerCombatantId === viewerHeroId
    );
  }
  return false;
}

/**
 * Retorna o maior `CellVisionCode` (0..4) dentre todas as células da pegada do token.
 */
export function bestFootprintVisionCode(
  vision: Pick<ViewerVisionProjection, "width" | "height" | "cells">,
  position: Position,
  size: Size = "medium",
): CellVisionCode {
  if (vision.cells.length !== vision.width * vision.height) {
    return CELL_VISION_CODE.unexplored;
  }
  let best: CellVisionCode = CELL_VISION_CODE.unexplored;
  for (const cell of footprintCells(position, size)) {
    if (cell.x < 0 || cell.y < 0 || cell.x >= vision.width || cell.y >= vision.height) {
      continue;
    }
    const code = (vision.cells[cell.y * vision.width + cell.x] ?? 0) as CellVisionCode;
    if (code > best) best = code;
  }
  return best;
}

/**
 * Separa claramente visibilidade de ator autorizado, visibilidade celular da pegada e
 * tonalidade monocromática de Visão no Escuro, sem jamais revelar células extras no terreno.
 */
export function resolveTokenVisionDisplay(
  combatant: Pick<Combatant, "id" | "team" | "position" | "size" | "companionMeta">,
  vision: ViewerVisionProjection | null | undefined,
  map: Pick<ArenaMap, "width" | "height">,
  viewerTeam: Team = "party",
  overridePosition?: Position,
): TokenVisionDisplay {
  if (!vision || !vision.enabled || vision.gmTranslucentOverlay) {
    return { visible: true, darkvisionTinted: false };
  }
  const authorizedAlly = isAuthorizedVisibleAlly(combatant, vision, viewerTeam);
  if (!visionMatchesMap(vision, map)) {
    // Falha fechada para inimigos se a projeção pertence a outro mapa; aliados autorizados permanecem visíveis.
    return { visible: authorizedAlly, darkvisionTinted: false };
  }
  const bestCode = bestFootprintVisionCode(
    vision,
    overridePosition ?? combatant.position,
    combatant.size,
  );
  const cellVisible = bestCode >= CELL_VISION_CODE["visible-darkvision"];
  return {
    visible: authorizedAlly || cellVisible,
    darkvisionTinted: cellVisible && bestCode === CELL_VISION_CODE["visible-darkvision"],
  };
}

export interface SceneLightRigPreset {
  ambientColor: number;
  ambientIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  gridOpacity: number;
}

/**
 * Iluminação global do `BoardScene` modulada pelo nível ambiente de visão (`bright | dim | darkness`).
 */
export function lightRigForAmbient(
  ambientLight: AmbientLightLevel | undefined,
  isCampNightScenery: boolean,
  hasDarkvisionCells = false,
): SceneLightRigPreset {
  const effective: AmbientLightLevel =
    ambientLight ?? (isCampNightScenery ? "dim" : "bright");

  if (effective === "darkness") {
    if (hasDarkvisionCells) {
      // Anão / Meio-orc com Visão no Escuro: iluminação fria monocromática legível nos modelos 3D
      // (áreas não exploradas seguem ocultas pela névoa + culling de cenário fora da visão).
      return {
        ambientColor: 0x7388a6,
        ambientIntensity: 0.42,
        hemiSkyColor: 0x8da6c9,
        hemiGroundColor: 0x1c2330,
        hemiIntensity: 0.34,
        keyColor: 0xa4bddf,
        keyIntensity: 0.56,
        gridOpacity: 0.12,
      };
    }
    return {
      ambientColor: 0x162033,
      ambientIntensity: 0.08,
      hemiSkyColor: 0x22324d,
      hemiGroundColor: 0x050507,
      hemiIntensity: 0.07,
      keyColor: 0x384d70,
      keyIntensity: 0.1,
      gridOpacity: 0.05,
    };
  }
  if (effective === "dim") {
    return {
      ambientColor: 0x52698c,
      ambientIntensity: 0.42,
      hemiSkyColor: 0x6d89b4,
      hemiGroundColor: 0x18130f,
      hemiIntensity: 0.36,
      keyColor: 0x8aa8d6,
      keyIntensity: 0.58,
      gridOpacity: 0.13,
    };
  }
  return {
    ambientColor: 0xf3e9dc,
    ambientIntensity: 0.75,
    hemiSkyColor: 0xfff4e0,
    hemiGroundColor: 0x3a2a1c,
    hemiIntensity: 0.5,
    keyColor: 0xfff1dc,
    keyIntensity: 1.6,
    gridOpacity: 0.28,
  };
}

const DARKVISION_EMISSIVE = 0x3a4f6e;

/**
 * Aplica dessaturação monocromática fria (fiel à Visão no Escuro 3.5 em preto e branco)
 * nas miniaturas vistas exclusivamente via Darkvision.
 */
export function applyDarkvisionTint(
  materials: THREE.MeshStandardMaterial[],
  bases: THREE.Color[],
  hitFlash: number,
): void {
  materials.forEach((material, index) => {
    const base = bases[index];
    if (!base) return;
    const lum = Math.min(1, base.r * 0.299 + base.g * 0.587 + base.b * 0.114);
    const boosted = Math.min(1, lum * 0.88 + 0.16);
    material.color.setRGB(boosted * 0.84, boosted * 0.9, Math.min(1, boosted * 1.04));
    if (hitFlash > 0) return;
    material.emissive.setHex(DARKVISION_EMISSIVE);
    material.emissiveIntensity = 0.34;
  });
}

export function clearDarkvisionTint(
  materials: THREE.MeshStandardMaterial[],
  bases: THREE.Color[],
): void {
  materials.forEach((material, index) => {
    const base = bases[index];
    if (base) material.color.copy(base);
    material.emissive.setRGB(0, 0, 0);
    material.emissiveIntensity = 1;
  });
}

/**
 * Codifica um código discreto `CellVisionCode` (0..4) nos 4 canais RGBA normalizados [0..1]:
 * R = explored (0 unexplored, 1 explored/visible)
 * G = visible  (0 not currently visible, 1 currently visible)
 * B = darkvision (1 exclusivamente Darkvision monocromático, 0 caso contrário)
 * A = dimness  (0 luz clara, 0.5 penumbra, 1 escuridão/fora de visão)
 */
export function encodeCellVisionRgba(code: CellVisionCode): [number, number, number, number] {
  switch (code) {
    case CELL_VISION_CODE["visible-bright"]:
      return [1, 1, 0, 0];
    case CELL_VISION_CODE["visible-dim"]:
      return [1, 1, 0, 0.52];
    case CELL_VISION_CODE["visible-darkvision"]:
      return [1, 1, 1, 0.25];
    case CELL_VISION_CODE.explored:
      return [1, 0, 0, 0.85];
    case CELL_VISION_CODE.unexplored:
    default:
      return [0, 0, 0, 1];
  }
}

const NOISE_TEX_SIZE = 128;
let sharedNoiseTex: THREE.DataTexture | null = null;

function periodicHash(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function periodicValueNoise(u: number, v: number, period: number, seed: number): number {
  const fx = u * period;
  const fy = v * period;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const ux = tx * tx * (3 - 2 * tx);
  const uy = ty * ty * (3 - 2 * ty);
  const a = periodicHash(ix, iy, period, seed);
  const b = periodicHash(ix + 1, iy, period, seed);
  const c = periodicHash(ix, iy + 1, period, seed);
  const d = periodicHash(ix + 1, iy + 1, period, seed);
  const ab = a + (b - a) * ux;
  const cd = c + (d - c) * ux;
  return ab + (cd - ab) * uy;
}

function periodicFbm(u: number, v: number, basePeriod: number, seed: number): number {
  let value = 0;
  let amp = 0.5;
  let period = basePeriod;
  let norm = 0;
  for (let i = 0; i < 4; i += 1) {
    value += amp * periodicValueNoise(u, v, period, seed + i * 19.3);
    norm += amp;
    period *= 2;
    amp *= 0.5;
  }
  return value / norm;
}

/**
 * Gera (uma única vez) uma textura tileável RGBA 128x128 com fBM pré-assado,
 * substituindo 16 avaliações procedurais por pixel na GPU por 2 lookups de textura.
 */
function getSharedCloudNoiseTexture(): THREE.DataTexture {
  if (sharedNoiseTex) return sharedNoiseTex;
  const data = new Uint8Array(NOISE_TEX_SIZE * NOISE_TEX_SIZE * 4);
  for (let y = 0; y < NOISE_TEX_SIZE; y += 1) {
    const v = y / NOISE_TEX_SIZE;
    for (let x = 0; x < NOISE_TEX_SIZE; x += 1) {
      const u = x / NOISE_TEX_SIZE;
      const idx = (y * NOISE_TEX_SIZE + x) * 4;
      data[idx] = Math.round(periodicFbm(u, v, 4, 1.1) * 255);
      data[idx + 1] = Math.round(periodicFbm(u, v, 8, 7.7) * 255);
      data[idx + 2] = Math.round(periodicFbm(u, v, 6, 13.3) * 255);
      data[idx + 3] = Math.round(periodicFbm(u, v, 6, 29.9) * 255);
    }
  }
  const tex = new THREE.DataTexture(
    data,
    NOISE_TEX_SIZE,
    NOISE_TEX_SIZE,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  sharedNoiseTex = tex;
  return tex;
}

const VEIL_VERTEX_SHADER = /* glsl */ `
varying vec2 vWorldXZ;
varying vec2 vBoardUv;
uniform vec2 uBoardSize;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldXZ = worldPos.xz;
  vBoardUv = vec2(
    (worldPos.x + uBoardSize.x * 0.5) / uBoardSize.x,
    (worldPos.z + uBoardSize.y * 0.5) / uBoardSize.y
  );
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const VEIL_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vWorldXZ;
varying vec2 vBoardUv;

uniform sampler2D uVisionTex;
uniform sampler2D uNoiseTex;
uniform vec2 uBoardSize;
uniform float uTime;
uniform float uGmTranslucent;
uniform float uEnabled;

void main() {
  if (uEnabled < 0.5) discard;

  vec2 halfTexel = 0.5 / uBoardSize;
  vec2 clampedUv = clamp(vBoardUv, halfTexel, 1.0 - halfTexel);
  vec4 visRaw = texture2D(uVisionTex, clampedUv);

  // Saída rápida em células totalmente iluminadas e visíveis sem darkvision
  if (visRaw.g > 0.99 && visRaw.b < 0.01 && visRaw.a < 0.02 &&
      vBoardUv.x > 0.0 && vBoardUv.x < 1.0 && vBoardUv.y > 0.0 && vBoardUv.y < 1.0) {
    discard;
  }

  // Leve warp orgânico na borda via lookup rápido na textura pré-assada
  vec2 noiseSample = texture2D(uNoiseTex, vWorldXZ * 0.065 + vec2(uTime * 0.008, -uTime * 0.006)).ba;
  vec2 uvOffset = (noiseSample - 0.5) * (0.34 / uBoardSize);
  vec4 visWarped = texture2D(uVisionTex, clamp(clampedUv + uvOffset, halfTexel, 1.0 - halfTexel));

  // Atenua suavemente além da borda do tabuleiro para nunca vazar faixas/corredores fora do grid
  vec2 over = max(vec2(0.0), max(-vBoardUv, vBoardUv - 1.0)) * uBoardSize;
  float outsideDist = length(over);
  float insideBoard = 1.0 - smoothstep(0.0, 2.0, outsideDist);
  float edgeFade = 1.0 - smoothstep(10.5, 15.0, outsideDist);

  float explored = max(visWarped.r, visRaw.r * 0.92) * insideBoard;
  float visible = max(visWarped.g, visRaw.g * 0.92) * insideBoard;
  float darkvision = max(visWarped.b, visRaw.b) * insideBoard;
  float dimness = mix(visWarped.a, 1.0, 1.0 - insideBoard);

  // Cores do véu no solo:
  vec3 dvColor = vec3(0.50, 0.60, 0.76);
  float dvAlpha = smoothstep(0.25, 0.85, darkvision) * visible * 0.22;

  vec3 dimColor = vec3(0.04, 0.05, 0.09);
  float dimAlpha = visible * (1.0 - darkvision) * smoothstep(0.18, 0.72, dimness) * 0.42;

  vec3 memColor = vec3(0.04, 0.06, 0.10);
  float memAlpha = explored * (1.0 - visible) * 0.68;

  vec3 unexpColor = vec3(0.015, 0.02, 0.035);
  float unexpAlpha = (1.0 - explored) * 0.99;

  vec3 color = unexpColor * unexpAlpha + memColor * memAlpha + dimColor * dimAlpha + dvColor * dvAlpha;
  float totalAlpha = clamp(unexpAlpha + memAlpha + dimAlpha + dvAlpha, 0.0, 0.995);

  if (totalAlpha > 0.001) {
    color /= totalAlpha;
  }

  float gmScale = mix(1.0, 0.34, uGmTranslucent);
  float finalAlpha = totalAlpha * gmScale * edgeFade;
  if (finalAlpha < 0.01) discard;

  gl_FragColor = vec4(color, finalAlpha);
}
`;

const CLOUD_VERTEX_SHADER = /* glsl */ `
varying vec2 vWorldXZ;
varying vec2 vBoardUv;
varying float vLift;
uniform vec2 uBoardSize;
uniform float uTime;
uniform float uReducedMotion;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  float wave = uReducedMotion > 0.5
    ? 0.0
    : sin(worldPos.x * 0.55 + uTime * 0.5) * cos(worldPos.z * 0.55 - uTime * 0.42) * 0.09;
  worldPos.y += wave;
  vWorldXZ = worldPos.xz;
  vLift = wave;
  vBoardUv = vec2(
    (worldPos.x + uBoardSize.x * 0.5) / uBoardSize.x,
    (worldPos.z + uBoardSize.y * 0.5) / uBoardSize.y
  );
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vWorldXZ;
varying vec2 vBoardUv;
varying float vLift;

uniform sampler2D uVisionTex;
uniform sampler2D uNoiseTex;
uniform vec2 uBoardSize;
uniform float uTime;
uniform float uGmTranslucent;
uniform float uEnabled;

void main() {
  if (uEnabled < 0.5) discard;

  vec2 halfTexel = 0.5 / uBoardSize;
  vec2 clampedUv = clamp(vBoardUv, halfTexel, 1.0 - halfTexel);
  vec4 visRaw = texture2D(uVisionTex, clampedUv);

  // Saída rápida sobre o núcleo de áreas totalmente visíveis
  if (visRaw.g > 0.98 &&
      vBoardUv.x > 0.02 && vBoardUv.x < 0.98 && vBoardUv.y > 0.02 && vBoardUv.y < 0.98) {
    discard;
  }

  // 2 lookups rápidos na textura tileável de fBM em vez de 16 loops procedurais por pixel
  vec2 drift1 = vec2(uTime * 0.012, -uTime * 0.007);
  vec2 drift2 = vec2(-uTime * 0.009, uTime * 0.011);
  vec4 s1 = texture2D(uNoiseTex, vWorldXZ * 0.055 + drift1);
  vec4 s2 = texture2D(uNoiseTex, vWorldXZ * 0.095 + drift2 + vec2(s1.r * 0.14, -s1.r * 0.11));
  float n1 = s1.r;
  float n2 = s2.g;
  float clouds = clamp(n1 * 0.58 + n2 * 0.52, 0.0, 1.0);

  vec2 edgeWarp = (vec2(n1, n2) - 0.5) * (0.38 / uBoardSize);
  vec4 visWarped = texture2D(uVisionTex, clamp(clampedUv + edgeWarp, halfTexel, 1.0 - halfTexel));

  vec2 over = max(vec2(0.0), max(-vBoardUv, vBoardUv - 1.0)) * uBoardSize;
  float outsideDist = length(over);
  float insideBoard = 1.0 - smoothstep(0.0, 2.0, outsideDist);
  float outerFade = 1.0 - smoothstep(10.5, 15.5, outsideDist);

  float explored = max(visWarped.r, visRaw.r * 0.94) * insideBoard;
  float visible = max(visWarped.g, visRaw.g * 0.94) * insideBoard;

  float unexpMask = clamp(1.0 - explored, 0.0, 1.0);
  float memMask = explored * (1.0 - visible);

  vec3 deepMist = vec3(0.018, 0.024, 0.042);
  vec3 midCloud = vec3(0.065, 0.088, 0.135);
  vec3 rimWisp = vec3(0.19, 0.25, 0.36);

  float crest = smoothstep(0.35, 0.84, clouds + vLift * 0.45);
  vec3 cloudColor = mix(deepMist, midCloud, smoothstep(0.20, 0.64, clouds));
  cloudColor = mix(cloudColor, rimWisp, crest * 0.48);

  float frontier = smoothstep(0.08, 0.42, visible) * (1.0 - smoothstep(0.42, 0.78, visible));
  cloudColor += vec3(0.10, 0.11, 0.15) * frontier * clouds;

  float alphaUnexp = smoothstep(0.06, 0.48, unexpMask) * (0.97 + clouds * 0.03);
  float alphaMem = memMask * (0.18 + clouds * 0.18);
  float rawAlpha = clamp(alphaUnexp + alphaMem, 0.0, 1.0);

  rawAlpha *= (1.0 - smoothstep(0.32, 0.74, visible));

  float gmScale = mix(1.0, 0.28, uGmTranslucent);
  float finalAlpha = rawAlpha * gmScale * outerFade;
  if (finalAlpha < 0.012) discard;

  gl_FragColor = vec4(cloudColor, finalAlpha);
}
`;

function elevatePlaneForMap(
  geometry: THREE.PlaneGeometry,
  map: ArenaMap,
  baseY: number,
): void {
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const localX = pos.getX(i);
    const localY = pos.getY(i);
    // Após rotateX(-PI/2): worldX = localX, worldZ = -localY
    const worldX = localX;
    const worldZ = -localY;
    const cellX = THREE.MathUtils.clamp(Math.floor(worldX + map.width / 2), 0, map.width - 1);
    const cellY = THREE.MathUtils.clamp(Math.floor(worldZ + map.height / 2), 0, map.height - 1);
    const elev = surfaceWorldY(map, { x: cellX, y: cellY });
    // Antes de rotateX(-PI/2), o eixo local +Z se torna +Y no mundo
    pos.setZ(i, elev + baseY);
  }
  pos.needsUpdate = true;
}

/**
 * Camada 3D de Cloud of War + Visão no Escuro para o `BoardScene`.
 * Usa uma `DataTexture` interpolada na CPU (lerp suave) e dois `ShaderMaterial` leves na GPU.
 */
export class CloudOfWarLayer {
  readonly group = new THREE.Group();
  private width: number;
  private height: number;
  private reducedMotion: boolean;
  private enabled = false;
  private primed = false;
  private texBytes: Uint8Array;
  private currentRgba: Float32Array;
  private targetRgba: Float32Array;
  private texture: THREE.DataTexture;
  private veilMesh: THREE.Mesh;
  private cloudMesh: THREE.Mesh;
  private veilMat: THREE.ShaderMaterial;
  private cloudMat: THREE.ShaderMaterial;
  private elapsed = 0;

  constructor(map: ArenaMap, reducedMotion = false) {
    this.width = map.width;
    this.height = map.height;
    this.reducedMotion = reducedMotion;
    this.group.name = "cloud-of-war";

    const len = this.width * this.height * 4;
    this.texBytes = new Uint8Array(len);
    this.currentRgba = new Float32Array(len);
    this.targetRgba = new Float32Array(len);
    for (let i = 0; i < len; i += 4) {
      this.currentRgba[i] = 1;
      this.currentRgba[i + 1] = 1;
      this.currentRgba[i + 2] = 0;
      this.currentRgba[i + 3] = 0;
      this.targetRgba[i] = 1;
      this.targetRgba[i + 1] = 1;
      this.targetRgba[i + 2] = 0;
      this.targetRgba[i + 3] = 0;
      this.texBytes[i] = 255;
      this.texBytes[i + 1] = 255;
      this.texBytes[i + 2] = 0;
      this.texBytes[i + 3] = 0;
    }

    this.texture = new THREE.DataTexture(
      this.texBytes,
      this.width,
      this.height,
      THREE.RGBAFormat,
      THREE.UnsignedByteType,
    );
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.flipY = false;
    this.texture.needsUpdate = true;

    const boardSize = new THREE.Vector2(this.width, this.height);
    const noiseTex = getSharedCloudNoiseTexture();
    const hasElevation = Boolean(map.terrainLayout);

    // Camada 1: Véu no solo (Darkvision monocromático, penumbra, memória explorada e blackout)
    const veilGeo = new THREE.PlaneGeometry(
      this.width + 24,
      this.height + 24,
      hasElevation ? Math.min(56, this.width + 24) : Math.min(28, this.width + 12),
      hasElevation ? Math.min(56, this.height + 24) : Math.min(28, this.height + 12),
    );
    if (hasElevation) elevatePlaneForMap(veilGeo, map, 0.04);
    else veilGeo.translate(0, 0, 0.04);
    veilGeo.rotateX(-Math.PI / 2);

    this.veilMat = new THREE.ShaderMaterial({
      vertexShader: VEIL_VERTEX_SHADER,
      fragmentShader: VEIL_FRAGMENT_SHADER,
      uniforms: {
        uVisionTex: { value: this.texture },
        uNoiseTex: { value: noiseTex },
        uBoardSize: { value: boardSize },
        uTime: { value: 0 },
        uGmTranslucent: { value: 0 },
        uEnabled: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    this.veilMesh = new THREE.Mesh(veilGeo, this.veilMat);
    this.veilMesh.renderOrder = 3;
    this.veilMesh.raycast = () => {};

    // Camada 2: Nuvens volumétricas (Cloud of War) rente ao relevo (sem paralaxe)
    // com depthTest: true para que a cabeça/torso do herói visível fique sempre na frente da névoa!
    const cloudGeo = new THREE.PlaneGeometry(
      this.width + 28,
      this.height + 28,
      hasElevation ? Math.min(60, this.width + 28) : Math.min(32, this.width + 14),
      hasElevation ? Math.min(60, this.height + 28) : Math.min(32, this.height + 14),
    );
    if (hasElevation) elevatePlaneForMap(cloudGeo, map, 0.14);
    else cloudGeo.translate(0, 0, 0.14);
    cloudGeo.rotateX(-Math.PI / 2);

    this.cloudMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
      uniforms: {
        uVisionTex: { value: this.texture },
        uNoiseTex: { value: noiseTex },
        uBoardSize: { value: boardSize },
        uTime: { value: 0 },
        uGmTranslucent: { value: 0 },
        uEnabled: { value: 0 },
        uReducedMotion: { value: reducedMotion ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    this.cloudMesh = new THREE.Mesh(cloudGeo, this.cloudMat);
    this.cloudMesh.renderOrder = 4;
    this.cloudMesh.raycast = () => {};

    this.group.add(this.veilMesh, this.cloudMesh);
    this.group.visible = false;
  }

  matchesDimensions(width: number, height: number): boolean {
    return this.width === width && this.height === height;
  }

  /**
   * Atualiza o mapa alvo de visão. Faz snap imediato na primeira carga ou em `reducedMotion`,
   * e interpola organicamente quando o herói caminha.
   */
  sync(projection: ViewerVisionProjection | null | undefined, snap = false): void {
    const active = Boolean(
      projection &&
        projection.enabled &&
        projection.width === this.width &&
        projection.height === this.height &&
        projection.cells.length === this.width * this.height,
    );

    this.enabled = active;
    this.group.visible = active;
    const enabledVal = active ? 1 : 0;
    this.veilMat.uniforms.uEnabled!.value = enabledVal;
    this.cloudMat.uniforms.uEnabled!.value = enabledVal;

    if (!active || !projection) {
      this.primed = false;
      return;
    }

    const gmOverlay = projection.gmTranslucentOverlay ? 1 : 0;
    this.veilMat.uniforms.uGmTranslucent!.value = gmOverlay;
    this.cloudMat.uniforms.uGmTranslucent!.value = gmOverlay;

    const total = this.width * this.height;
    for (let i = 0; i < total; i += 1) {
      const [r, g, b, a] = encodeCellVisionRgba(projection.cells[i]!);
      const base = i * 4;
      this.targetRgba[base] = r;
      this.targetRgba[base + 1] = g;
      this.targetRgba[base + 2] = b;
      this.targetRgba[base + 3] = a;
    }

    if (snap || !this.primed || this.reducedMotion) {
      this.currentRgba.set(this.targetRgba);
      this.flushTexture();
      this.primed = true;
    }
  }

  /**
   * Avança a animação das nuvens e a interpolação suave da textura a cada frame.
   */
  step(dt: number): void {
    if (!this.enabled) return;

    if (!this.reducedMotion) {
      this.elapsed += dt;
      this.veilMat.uniforms.uTime!.value = this.elapsed;
      this.cloudMat.uniforms.uTime!.value = this.elapsed;
    }

    const rate = this.reducedMotion ? 1 : Math.min(1, 1 - Math.exp(-dt * 9.5));
    let dirty = false;
    for (let i = 0; i < this.currentRgba.length; i += 1) {
      const cur = this.currentRgba[i]!;
      const tgt = this.targetRgba[i]!;
      const diff = tgt - cur;
      if (Math.abs(diff) > 0.002) {
        this.currentRgba[i] = cur + diff * rate;
        dirty = true;
      } else if (cur !== tgt) {
        this.currentRgba[i] = tgt;
        dirty = true;
      }
    }

    if (dirty) {
      this.flushTexture();
    }
  }

  getTextureBytes(): Readonly<Uint8Array> {
    return this.texBytes;
  }

  dispose(): void {
    this.veilMesh.geometry.dispose();
    this.cloudMesh.geometry.dispose();
    this.veilMat.dispose();
    this.cloudMat.dispose();
    this.texture.dispose();
    this.group.clear();
  }

  private flushTexture(): void {
    for (let i = 0; i < this.texBytes.length; i += 1) {
      this.texBytes[i] = Math.round(THREE.MathUtils.clamp(this.currentRgba[i]!, 0, 1) * 255);
    }
    this.texture.needsUpdate = true;
  }
}
