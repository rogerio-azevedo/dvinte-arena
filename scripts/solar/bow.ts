import * as T from "three";
import { add, geo, group, mat } from "../tokens/builder";

// Bake the nock and the two string halves in bow space. No runtime IK.
export function bowShot(rig: T.Group, bow: T.Group, clips: T.AnimationClip[]) {
  const nock = group(bow, "Arrow_Origin", [0, 0, -0.32]);
  const halves = [-1, 1].map((s, i) =>
    add(
      bow,
      geo.cyl(0.009, 0.009, 1),
      mat(0xffe4b5),
      [0, s * 0.3125, -0.32],
      [0, 0, 0],
      [1, 0.625, 1],
      "String" + i,
    ),
  );
  const draw = clips.find((c) => c.name === "Ranged_Bow_Draw")!;
  const release = clips.find((c) => c.name === "Ranged_Bow_Release")!;
  const mixer = new T.AnimationMixer(rig);
  const hand = rig.getObjectByName("handslotr")!;
  const data = new Map<string, number[]>();
  const times: number[] = [];
  const objects = [
    ...new Set(
      draw.tracks
        .concat(release.tracks)
        .map((t) => rig.getObjectByName(t.name.split(".")[0])!)
        .filter(Boolean),
    ),
    bow,
    nock,
    ...halves,
  ];
  const home = bow.quaternion.clone();
  for (let i = 0; i <= 80; i++) {
    const t = i / 30;
    times.push(t);
    if (i === 0 || i === 41) {
      mixer.stopAllAction();
      mixer.clipAction(i ? release : draw).play();
    }
    mixer.setTime(Math.min(1.33332, i > 40 ? t - 40 / 30 : t));
    const k =
      T.MathUtils.smoothstep(i, 2, 19) *
      (1 - T.MathUtils.smoothstep(i, 47, 70));
    const upright = bow.parent!.getWorldQuaternion(new T.Quaternion()).invert();
    bow.quaternion.copy(home).slerp(upright, k);
    nock.position
      .set(0, 0, -0.32)
      .lerp(
        bow.worldToLocal(hand.getWorldPosition(new T.Vector3())),
        T.MathUtils.smoothstep(i, 8, 24) *
          (1 - T.MathUtils.smoothstep(i, 40, 42)),
      );
    halves.forEach((h, j) => {
      const end = new T.Vector3(0, j ? 0.625 : -0.625, -0.32);
      h.position.copy(nock.position).lerp(end, 0.5);
      const d = end.sub(nock.position);
      h.scale.y = d.length();
      h.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    });
    for (const obj of objects)
      for (const prop of ["position", "quaternion", "scale"] as const) {
        const key = obj.name + "." + prop;
        if (!data.has(key)) data.set(key, []);
        data.get(key)!.push(...obj[prop].toArray());
      }
  }
  mixer.stopAllAction();
  bow.quaternion.copy(home);
  clips.push(
    new T.AnimationClip(
      "Solar_Bow",
      80 / 30,
      [...data].map(([key, v]) =>
        key.endsWith("quaternion")
          ? new T.QuaternionKeyframeTrack(key, times, v)
          : new T.VectorKeyframeTrack(key, times, v),
      ),
    ).optimize(),
  );
}
