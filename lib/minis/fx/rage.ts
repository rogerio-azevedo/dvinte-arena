import * as THREE from "three";

export const RAGE_EMISSIVE = 0xff3b1f;
export const RAGE_TINT = new THREE.Color(0xff6a4a);

export interface RagePulse {
  auraScale: number;
  auraOpacity: number;
  emissiveIntensity: number;
  ringGlow: number;
}

export function isRaging(conditions: readonly string[]): boolean {
  return conditions.includes("raging");
}

export function ragePulse(timeMs: number, reducedMotion: boolean): RagePulse {
  if (reducedMotion) {
    return { auraScale: 1, auraOpacity: 0.52, emissiveIntensity: 0.48, ringGlow: 0.72 };
  }
  const wave = 0.5 + 0.5 * Math.sin(timeMs / 280);
  return {
    auraScale: 0.92 + wave * 0.18,
    auraOpacity: 0.34 + wave * 0.32,
    emissiveIntensity: 0.26 + wave * 0.46,
    ringGlow: 0.42 + wave * 0.46,
  };
}

function haloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível desenhar a aura da fúria.");
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,210,180,.95)");
  gradient.addColorStop(0.28, "rgba(255,70,40,.42)");
  gradient.addColorStop(0.62, "rgba(180,16,12,.16)");
  gradient.addColorStop(1, "rgba(80,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createRageAura(radius: number, height: number): THREE.Group {
  const group = new THREE.Group();
  group.name = "rage-aura";

  const bloom = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTexture(),
      color: RAGE_EMISSIVE,
      opacity: 0.52,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  bloom.name = "rage-bloom";
  bloom.scale.set(radius * 3.4, height * 1.55, 1);
  bloom.position.y = height * 0.52;
  bloom.renderOrder = 2;

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.22, 0.028, 8, 40),
    new THREE.MeshBasicMaterial({
      color: RAGE_EMISSIVE,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  ring.name = "rage-ring";
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.03;

  group.add(bloom, ring);
  return group;
}

export function updateRageAura(group: THREE.Group, pulse: RagePulse): void {
  const bloom = group.getObjectByName("rage-bloom") as THREE.Sprite | undefined;
  const ring = group.getObjectByName("rage-ring") as THREE.Mesh | undefined;
  if (bloom) {
    const baseX = bloom.userData.baseX ?? bloom.scale.x;
    const baseY = bloom.userData.baseY ?? bloom.scale.y;
    bloom.userData.baseX = baseX;
    bloom.userData.baseY = baseY;
    bloom.scale.set(baseX * pulse.auraScale, baseY * pulse.auraScale, 1);
    (bloom.material as THREE.SpriteMaterial).opacity = pulse.auraOpacity;
  }
  if (ring) {
    ring.scale.setScalar(0.96 + pulse.auraScale * 0.08);
    (ring.material as THREE.MeshBasicMaterial).opacity = 0.45 + pulse.ringGlow * 0.45;
  }
}

export function captureRageBaseColors(materials: THREE.MeshStandardMaterial[]): THREE.Color[] {
  return materials.map((material) => material.color.clone());
}

export function applyRageTint(
  materials: THREE.MeshStandardMaterial[],
  bases: THREE.Color[],
  pulse: RagePulse,
  hitFlash: number,
): void {
  materials.forEach((material, index) => {
    const base = bases[index];
    if (!base) return;
    material.color.copy(base).lerp(RAGE_TINT, 0.42);
    if (hitFlash > 0) return;
    material.emissive.setHex(RAGE_EMISSIVE);
    material.emissiveIntensity = pulse.emissiveIntensity;
  });
}

export function clearRageTint(materials: THREE.MeshStandardMaterial[], bases: THREE.Color[]): void {
  materials.forEach((material, index) => {
    const base = bases[index];
    if (base) material.color.copy(base);
    material.emissive.setRGB(0, 0, 0);
    material.emissiveIntensity = 1;
  });
}
