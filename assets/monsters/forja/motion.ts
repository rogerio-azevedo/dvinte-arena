import * as T from "three";
import type { Rig } from "./build";

const { PI, sin, cos } = Math;
const tau = 2 * PI;
const ramp = (x: number) => T.MathUtils.smoothstep(x, 0, 1);
function peak(u: number, l: number, p: number, r: number) {
  return ramp((u - l) / (p - l)) * (1 - ramp((u - p) / (r - p)));
}
export function animate(rig: Rig, cue: number) {
  const { id, root, head, chest, orbit, trail, sparks, limbs } = rig;
  const shield = id === "shield-guardian",
    earth = id === "earth-elemental",
    iron = id === "iron-golem",
    stone = id === "stone-golem",
    astral = id === "astral-construct",
    air = id === "air-elemental",
    fire = id === "fire-elemental",
    water = id === "water-elemental";
  const fluid = fire || water || air,
    walking = !fluid && !astral;
  const guard = root.getObjectByName("Aegis");
  const origins = sparks.map((p) => p.position.clone());
  function pose(name: string, t: number) {
    const idle = name === "Idle",
      walk = name === "Walk",
      attack = name === "Attack",
      death = name === "Death";
    const u = idle || walk ? t * tau : 0;
    const draw = attack ? peak(t, 0, 0.27, 0.474) : 0;
    const strike = attack ? peak(t, 0.29, 0.5, 0.81) : 0;
    // Let contact land before the gauntlet or shield starts descending.
    const follow = attack ? peak(t, shield || astral ? 0.545 : 0.496, 0.645, 0.97) : 0;
    const hurt = name === "Hit" ? peak(t, 0, 0.305, 1) : 0;
    const fall = death ? ramp((t - 0.14) / 0.767) : 0;
    const buckle = death ? peak(t, 0.08, 0.32, 0.626) : 0;
    const lift = walk && walking ? 0.047 * sin(u * 2) : 0;
    const bob = lift + (walking ? 0.016 : 0.067) * sin(u);
    const angle = shield ? -0.33 : earth ? -0.19 : water ? -0.44 : 0.33;
    chest.position.set(
      (walk ? 0.06 * sin(u) : 0) + hurt * 0.13,
      1.16 +
        bob -
        0.112 * draw +
        0.055 * strike -
        0.132 * follow -
        0.07 * hurt -
        0.125 * buckle -
        fall * (walking ? 0.807 : 0.983),
      0.44 * strike -
        0.158 * draw +
        0.172 * follow -
        0.135 * hurt +
        0.256 * fall,
    );
    chest.rotation.set(
      -0.128 * draw +
        0.157 * strike +
        0.179 * follow -
        0.215 * hurt +
        (fluid ? 0.316 : 1.33) * fall,
      angle * (strike - draw) + 0.043 * sin(u),
      0.061 * sin(u) + hurt * 0.14 + fall * 0.151,
    );
    chest.scale.set(1, 1 - (fluid ? 0.864 : astral ? 0.71 : 0) * fall, 1);
    head.rotation.set(
      0.067 * sin(u) -
        0.183 * draw +
        0.13 * strike -
        0.189 * hurt +
        fall * 0.242,
      -0.144 * sin(u) + draw * 0.17,
      0,
    );
    orbit.rotation.set(0, astral ? 0 : u, astral ? 0.096 * sin(u) : 0);
    trail.position.y = (air ? 0.115 : 0.006) * fall;
    trail.rotation.y = air ? -u * 2 : u;
    trail.scale.set(1 + 0.258 * fall, 1 - 0.95 * fall, 1 + 0.258 * fall);
    for (let j = 0; j < sparks.length; j++) {
      const n = sparks[j],
        p = origins[j],
        phase = u + (tau * j) / sparks.length;
      n.position.copy(p);
      if (iron) {
        n.position.y += 0.099 + 0.093 * sin(phase);
        n.position.x += 0.041 * cos(phase);
        n.scale.setScalar(
          (0.72 + 0.28 * sin(phase) + 0.4 * draw) * (1 - 0.9 * fall),
        );
      } else if (fire && n.name.startsWith("Flame")) {
        n.rotation.z = 0.182 * sin(phase + j);
        n.scale.y = 1 + 0.115 * sin(phase + j) + strike * 0.323;
      } else {
        const r = 0.493 + 0.162 * sin(phase * 3) + 0.189 * strike;
        n.position.set(
          r * sin(j * 2.39),
          -0.182 + 0.584 * sin(phase),
          r * cos(j * 2.39),
        );
        n.scale.setScalar((0.677 + 0.323 * cos(phase * 2)) * (1 - 0.95 * fall));
      }
    }
    for (const { arm, fore, leg, calf, foot, s } of limbs) {
      const swing = walk ? s * sin(u) : 0;
      const knee = walk ? Math.max(0, -s * cos(u)) : 0;
      leg.rotation.x =
        -0.416 * swing - 0.349 * knee - (walking ? 0.616 : 0.208) * fall;
      calf.rotation.x = 0.687 * knee + fall * 1.557;
      foot.rotation.x = -(leg.rotation.x + calf.rotation.x) + 0.142 * knee;
      // Counter-rotate the feet and solve hip height from the two segments.
      leg.position.y =
        0.121 +
        0.296 * cos(leg.rotation.x) +
        0.273 * cos(leg.rotation.x + calf.rotation.x) +
        0.106 * knee;
      if (astral) {
        leg.rotation.x = 0.23 + 0.133 * sin(u + s);
        calf.rotation.x = 0.19;
        leg.position.y = 0.831 + bob + 0.078 * s * sin(u);
        leg.scale.y = calf.scale.y = 1 - 0.818 * fall;
        leg.position.y -= 0.637 * fall;
      }
      const active = stone || air || (shield || water ? s === 1 : s === -1);
      const block = shield && s === 1;
      const ready = block ? -0.34 : -0.129;
      let shoulder =
        ready + (walking ? 0.376 : 0.173) * swing + 0.06 * sin(u + s);
      let elbow = block ? -0.472 : -0.171;
      let spread = 0.122 * s;
      if (active) {
        const overhead = stone || earth;
        shoulder +=
          (overhead ? -2.32 : 0.68) * draw +
          (-1.404 - ready) * strike -
          0.528 * follow;
        elbow -= draw * (overhead ? 0.34 : 1.055) + 0.061 * strike;
        spread += s * ((overhead ? 0.185 : 0.545) * draw + 0.166 * follow);
      } else {
        shoulder += -0.825 * draw + 0.42 * strike;
        elbow -= 0.441 * draw;
      }
      arm.rotation.set(
        shoulder + 0.327 * hurt - 0.887 * fall,
        0,
        spread + s * (0.395 * hurt + 0.623 * fall),
      );
      fore.rotation.x = elbow + 0.127 * fall;
      if (block && guard) {
        guard.rotation.x =
          -0.82 * (arm.rotation.x + fore.rotation.x) * (1 - fall);
        guard.position.z = 0.06 * strike;
      }
      fore.scale.y = 1 + strike * (active && fluid ? 0.36 : 0);
    }
    if (death || attack) {
      const minY = new T.Box3().setFromObject(chest, true).min.y;
      chest.position.y += Math.max(0, (air ? 0.114 : 0.014) - minY);
    }
  }
  pose("Idle", 0);
  const nodes: T.Group[] = [];
  root.traverse((n) => {
    if (n instanceof T.Group && n !== root && !n.name.endsWith("Light"))
      nodes.push(n);
  });
  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries({
    Idle: 2.68,
    Walk: walking ? 1.18 : 1.53,
    Attack: cue * 0.002,
    Hit: 0.528,
    Death: 1.49,
  })) {
    const data = new Map<string, number[]>(),
      times: number[] = [],
      frames = Math.ceil(duration * 15) * 2;
    for (let i = 0; i <= frames; i++) {
      pose(name, i / frames);
      times.push((duration * i) / frames);
      for (const n of nodes)
        for (const prop of ["position", "quaternion", "scale"] as const) {
          const key = n.name + "." + prop;
          if (!data.has(key)) data.set(key, []);
          data.get(key)!.push(...n[prop].toArray());
        }
    }
    pose("Idle", 0);
    const tracks: T.KeyframeTrack[] = [];
    for (const [key, v] of data) {
      const [node, prop] = key.split(".");
      const bind = root
        .getObjectByName(node)!
        [prop as "position" | "quaternion" | "scale"].toArray();
      if (v.every((x, i) => Math.abs(x - bind[i % bind.length]) < 1e-6))
        continue;
      tracks.push(
        prop === "quaternion"
          ? new T.QuaternionKeyframeTrack(key, times, v)
          : new T.VectorKeyframeTrack(key, times, v),
      );
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return clips;
}
