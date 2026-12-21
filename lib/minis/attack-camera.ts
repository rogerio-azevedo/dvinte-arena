export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface CameraPose {
  position: Point3;
  lookAt: Point3;
}

const ATTACK_DIR = normalize({ x: 0, y: 0.62, z: 0.785 });

function normalize(point: Point3): Point3 {
  const length = Math.hypot(point.x, point.y, point.z) || 1;
  return { x: point.x / length, y: point.y / length, z: point.z / length };
}

export function attackCameraPose(actor: Point3, target: Point3): CameraPose {
  const lookAt = {
    x: (actor.x + target.x) / 2,
    y: 0.55,
    z: (actor.z + target.z) / 2,
  };
  const separation = Math.hypot(target.x - actor.x, target.z - actor.z);
  const distance = Math.min(7.2, Math.max(3.4, 2.8 + separation * 0.7));
  return {
    lookAt,
    position: {
      x: lookAt.x + ATTACK_DIR.x * distance,
      y: lookAt.y + ATTACK_DIR.y * distance,
      z: lookAt.z + ATTACK_DIR.z * distance,
    },
  };
}
