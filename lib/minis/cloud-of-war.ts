import * as THREE from "three";
import type { ArenaMap } from "@/lib/rules/types";
import {
  CELL_VISION_CODE,
  type AmbientLightLevel,
  type CellVisionCode,
  type ViewerVisionProjection,
} from "@/lib/rules/vision";
import { surfaceWorldY } from "./terrain-scene";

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

const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amp * valueNoise(p);
    p = p * 2.04 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return value;
}
`;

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
uniform vec2 uBoardSize;
uniform float uTime;
uniform float uGmTranslucent;
uniform float uEnabled;

${NOISE_GLSL}

void main() {
  if (uEnabled < 0.5) discard;

  vec2 halfTexel = 0.5 / uBoardSize;
  vec2 clampedUv = clamp(vBoardUv, halfTexel, 1.0 - halfTexel);

  // Leve warp orgânico na borda sem engolir células isoladas (1x1)
  float warpA = fbm(vWorldXZ * 0.42 + vec2(uTime * 0.05, -uTime * 0.035));
  float warpB = fbm(vWorldXZ * 0.42 + vec2(-uTime * 0.04, uTime * 0.055) + 9.3);
  vec2 uvOffset = (vec2(warpA, warpB) - 0.5) * (0.34 / uBoardSize);
  vec4 visRaw = texture2D(uVisionTex, clampedUv);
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
  // 1) Visão no escuro (Anão/Meio-orc): tonalidade fria prateada-azulada estilo monocromático 3.5
  vec3 dvColor = vec3(0.50, 0.60, 0.76);
  float dvAlpha = smoothstep(0.25, 0.85, darkvision) * visible * 0.22;

  // 2) Penumbra (luz fraca): escurecimento sutil quente-frio nas bordas da luz
  vec3 dimColor = vec3(0.04, 0.05, 0.09);
  float dimAlpha = visible * (1.0 - darkvision) * smoothstep(0.18, 0.72, dimness) * 0.42;

  // 3) Memória explorada fora da visão atual
  vec3 memColor = vec3(0.04, 0.06, 0.10);
  float memAlpha = explored * (1.0 - visible) * 0.68;

  // 4) Não explorado: blackout total sobre piso, grade e obstáculos baixos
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
uniform vec2 uBoardSize;
uniform float uTime;
uniform float uGmTranslucent;
uniform float uEnabled;

${NOISE_GLSL}

void main() {
  if (uEnabled < 0.5) discard;

  vec2 halfTexel = 0.5 / uBoardSize;
  vec2 clampedUv = clamp(vBoardUv, halfTexel, 1.0 - halfTexel);

  // Camadas de nuvens fBM se deslocando em velocidades diferentes
  vec2 drift1 = vec2(uTime * 0.075, -uTime * 0.045);
  vec2 drift2 = vec2(-uTime * 0.055, uTime * 0.065);
  float n1 = fbm(vWorldXZ * 0.34 + drift1);
  float n2 = fbm(vWorldXZ * 0.62 + drift2 + vec2(n1 * 1.15, -n1 * 0.85));
  float clouds = clamp(n1 * 0.58 + n2 * 0.52, 0.0, 1.0);

  // Distorce suavemente a fronteira da visão sem engolir células isoladas 1x1 (como o próprio herói no breu)
  vec2 edgeWarp = (vec2(n1, n2) - 0.5) * (0.38 / uBoardSize);
  vec4 visRaw = texture2D(uVisionTex, clampedUv);
  vec4 visWarped = texture2D(uVisionTex, clamp(clampedUv + edgeWarp, halfTexel, 1.0 - halfTexel));

  // Fora do tabuleiro jogável, atenua visibilidade para 0 (elimina faixas/corredores esticados na borda!)
  vec2 over = max(vec2(0.0), max(-vBoardUv, vBoardUv - 1.0)) * uBoardSize;
  float outsideDist = length(over);
  float insideBoard = 1.0 - smoothstep(0.0, 2.0, outsideDist);
  float outerFade = 1.0 - smoothstep(10.5, 15.5, outsideDist);

  float explored = max(visWarped.r, visRaw.r * 0.94) * insideBoard;
  float visible = max(visWarped.g, visRaw.g * 0.94) * insideBoard;

  float unexpMask = clamp(1.0 - explored, 0.0, 1.0);
  float memMask = explored * (1.0 - visible);

  // Paleta de Cloud of War: névoa densa e opaca com cristas prateadas sutis
  vec3 deepMist = vec3(0.018, 0.024, 0.042);
  vec3 midCloud = vec3(0.065, 0.088, 0.135);
  vec3 rimWisp = vec3(0.19, 0.25, 0.36);

  float crest = smoothstep(0.35, 0.84, clouds + vLift * 0.45);
  vec3 cloudColor = mix(deepMist, midCloud, smoothstep(0.20, 0.64, clouds));
  cloudColor = mix(cloudColor, rimWisp, crest * 0.48);

  // Borda de transição brilhando levemente onde a luz empurra a névoa
  float frontier = smoothstep(0.08, 0.42, visible) * (1.0 - smoothstep(0.42, 0.78, visible));
  cloudColor += vec3(0.10, 0.11, 0.15) * frontier * clouds;

  // 100% opaco em áreas não exploradas sobre piso/grade; props e árvores fora da visão são ocultados pelo scene culling
  float alphaUnexp = smoothstep(0.06, 0.48, unexpMask) * (0.97 + clouds * 0.03);
  float alphaMem = memMask * (0.18 + clouds * 0.18);
  float rawAlpha = clamp(alphaUnexp + alphaMem, 0.0, 1.0);

  // Dissolve totalmente sobre células visíveis (inclusive célula 1x1 do próprio herói no breu)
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

    // Camada 1: Véu no solo (Darkvision monocromático, penumbra, memória explorada e blackout)
    const veilGeo = new THREE.PlaneGeometry(
      this.width + 24,
      this.height + 24,
      Math.min(72, (this.width + 24) * 2),
      Math.min(72, (this.height + 24) * 2),
    );
    elevatePlaneForMap(veilGeo, map, 0.04);
    veilGeo.rotateX(-Math.PI / 2);

    this.veilMat = new THREE.ShaderMaterial({
      vertexShader: VEIL_VERTEX_SHADER,
      fragmentShader: VEIL_FRAGMENT_SHADER,
      uniforms: {
        uVisionTex: { value: this.texture },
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
      Math.min(84, (this.width + 28) * 2),
      Math.min(84, (this.height + 28) * 2),
    );
    elevatePlaneForMap(cloudGeo, map, 0.14);
    cloudGeo.rotateX(-Math.PI / 2);

    this.cloudMat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
      uniforms: {
        uVisionTex: { value: this.texture },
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
