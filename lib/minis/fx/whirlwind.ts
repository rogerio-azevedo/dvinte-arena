import * as THREE from "three";

/** Duração canônica do giro 360° do Ataque Giratório (em ms). */
export const WHIRLWIND_SPIN_DURATION_MS = 680;

export interface WhirlwindArcRadii {
  reachCells: number;
  innerRadius: number;
  outerRadius: number;
}

/**
 * Calcula raios do arco de corte 360° em unidades de mundo Three.js (1 quadrado = 5 pés = 1.0 unidade),
 * acompanhando o alcance real da arma (ex.: 5 pés = 1,5m vs 10 pés = 3m) e o raio do token.
 */
export function whirlwindArcRadii(reachFeet: number, actorRadius: number): WhirlwindArcRadii {
  const safeReach = Number.isFinite(reachFeet) ? Math.max(5, reachFeet) : 5;
  const safeActorRadius = Number.isFinite(actorRadius) ? Math.max(0.25, actorRadius) : 0.36;
  const reachCells = safeReach / 5;
  const outerRadius = Math.max(safeActorRadius + 0.55, safeActorRadius + reachCells);
  const bandWidth = Math.min(0.75, 0.38 + reachCells * 0.14);
  const innerRadius = Math.max(safeActorRadius * 0.72, outerRadius - bandWidth);
  return { reachCells, innerRadius, outerRadius };
}

export interface WhirlwindScheduledTarget {
  targetId: string;
  x: number;
  z: number;
}

export type WhirlwindScheduledImpact<T extends WhirlwindScheduledTarget> = T & {
  /** Fração normalizada [0.08, 0.92] do giro 360° em que o arco cruza o alvo. */
  triggerT: number;
  targetYaw: number;
};

/**
 * Ordena e agenda os instantes de impacto ao longo de uma única revolução horária de 360°
 * (`yaw(t) = startYawRad - 2π * t`), alinhando impacto visual, números flutuantes, PV e quedas.
 */
export function computeWhirlwindImpactSchedule<T extends WhirlwindScheduledTarget>(
  actorPos: { x: number; z: number },
  startYawRad: number,
  targets: readonly T[],
): WhirlwindScheduledImpact<T>[] {
  const fullCircle = Math.PI * 2;
  const scheduled = targets.map((target) => {
    const dx = target.x - actorPos.x;
    const dz = target.z - actorPos.z;
    const targetYaw = dx === 0 && dz === 0 ? startYawRad : Math.atan2(dx, dz);
    const cwDelta = (((startYawRad - targetYaw) % fullCircle) + fullCircle) % fullCircle;
    const rawT = cwDelta / fullCircle;
    const triggerT = 0.08 + rawT * 0.84;
    return { ...target, triggerT, targetYaw };
  });
  return scheduled.sort((a, b) => {
    if (Math.abs(a.triggerT - b.triggerT) > 1e-6) return a.triggerT - b.triggerT;
    return a.targetId.localeCompare(b.targetId);
  });
}

export interface WhirlwindSlashArcHandle {
  group: THREE.Group;
  update(t: number, centerPos: THREE.Vector3, currentYawRad: number, waistOffsetY: number): void;
  dispose(): void;
}

/**
 * Constrói uma faixa crescente no plano XZ com borda frontal em α = 0 (`(0, 0, +r)`, alinhada ao yaw 0)
 * e cauda se dissolvendo atrás no sentido anti-horário (`α ∈ [0, arcSpan]`), de modo que girar
 * `rotation.y = currentYaw` no sentido horário varra exatamente a lâmina com rastro atrás.
 */
function buildSlashRibbonGeometry(
  innerRadius: number,
  outerRadius: number,
  arcSpanRad: number,
  segments: number,
  leadingColor: THREE.Color,
  trailingColor: THREE.Color,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const angle = u * arcSpanRad;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const fade = Math.pow(1 - u, 1.7);

    // Raio interno suaviza perto da cauda para formar uma crescente limpa
    const rIn = innerRadius + (outerRadius - innerRadius) * (u * 0.35);
    const rOut = outerRadius;

    const innerC = trailingColor.clone().lerp(leadingColor, fade * 0.6).multiplyScalar(fade * 0.55);
    const outerC = trailingColor.clone().lerp(leadingColor, fade).multiplyScalar(fade);

    positions.push(rIn * sinA, 0, rIn * cosA);
    colors.push(innerC.r, innerC.g, innerC.b);

    positions.push(rOut * sinA, 0, rOut * cosA);
    colors.push(outerC.r, outerC.g, outerC.b);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createWhirlwindSlashArc(opts: {
  innerRadius: number;
  outerRadius: number;
  hasCrit: boolean;
}): WhirlwindSlashArcHandle {
  const group = new THREE.Group();
  const bladePivot = new THREE.Group();

  const leadingColor = new THREE.Color(opts.hasCrit ? 0xffe49e : 0xf7f1e3);
  const trailingColor = new THREE.Color(opts.hasCrit ? 0xe07a3d : 0xd4a054);

  const ribbonGeo = buildSlashRibbonGeometry(
    opts.innerRadius,
    opts.outerRadius,
    Math.PI * 0.85,
    28,
    leadingColor,
    trailingColor,
  );
  const ribbonMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbon.renderOrder = 8;

  const rimGeo = buildSlashRibbonGeometry(
    Math.max(opts.innerRadius, opts.outerRadius - 0.08),
    opts.outerRadius + 0.02,
    Math.PI * 0.55,
    20,
    new THREE.Color(0xffffff),
    leadingColor,
  );
  const rimMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.y = 0.015;
  rim.renderOrder = 9;

  bladePivot.add(ribbon, rim);

  // Anel discreto no plano do alcance real (1,5m vs 3m) para leitura tática imediata
  const ringGeo = new THREE.RingGeometry(
    Math.max(0.15, opts.outerRadius - 0.045),
    opts.outerRadius + 0.025,
    48,
  );
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: opts.hasCrit ? 0xf0c36a : 0xe8cfa0,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const reachRing = new THREE.Mesh(ringGeo, ringMat);
  reachRing.renderOrder = 7;

  group.add(bladePivot, reachRing);

  return {
    group,
    update(t: number, centerPos: THREE.Vector3, currentYawRad: number, waistOffsetY: number) {
      const envelope =
        t < 0.1 ? t / 0.1 : t > 0.82 ? Math.max(0, (1 - t) / 0.18) : 1;
      group.position.copy(centerPos);
      bladePivot.position.y = waistOffsetY;
      bladePivot.rotation.y = currentYawRad;
      reachRing.position.y = 0.08;
      const pulseScale = 0.96 + 0.04 * Math.sin(t * Math.PI);
      reachRing.scale.setScalar(pulseScale);
      ribbonMat.opacity = 0.92 * envelope;
      rimMat.opacity = 0.95 * envelope;
      ringMat.opacity = 0.45 * envelope;
    },
    dispose() {
      ribbonGeo.dispose();
      ribbonMat.dispose();
      rimGeo.dispose();
      rimMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}
