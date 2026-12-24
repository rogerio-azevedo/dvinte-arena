import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ELANDOR } from "../../../lib/minis/elandor";
import { arcaneFlight, arcaneImpact, disposeFx, SPELL_FLIGHT_MS } from "../../../lib/minis/fx/arcane";
import { softenBase } from "../../../lib/minis/token-base";

async function gallery() {
  const loader = new GLTFLoader();
  const assets: string[] = JSON.parse(document.querySelector("#assets")!.textContent!);
  const [general, knight, ...actors] = await Promise.all(
    assets.map((data) => loader.parseAsync(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer, "")),
  );
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-3, 3, 1, -1, 0.01, 50);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  document.querySelector("main")!.append(renderer.domElement);
  const light = new T.DirectionalLight(0xfff0d5, 2.39),
    rim = new T.DirectionalLight(0xbbddff, 2.2);
  light.position.set(-4, 5, 4);
  rim.position.set(2, 4, -3);
  scene.add(light, rim, new T.HemisphereLight(0xf5f8ff, 0x9891ac, 1.86));
  const pieces = [...actors, knight].map(({ scene: model, animations }, i) => {
    const parent = new T.Group(),
      info = ELANDOR[i];
    const box = new T.Box3().setFromObject(model, true);
    model.scale.setScalar((0.9 * (info?.scale ?? 1)) / (box.max.y - box.min.y));
    model.position.y = -box.min.y * model.scale.y;
    const base = new T.Mesh(
      new T.CylinderGeometry(0.43, 0.46, 0.05, 48),
      new T.MeshStandardMaterial({ color: info ? 0x397e9e : 0x93613e }),
    );
    softenBase(base, info ? 0x397e9e : 0x93613e);
    base.position.y = -0.025;
    parent.add(model, base);
    scene.add(parent);
    return { model, parent, mixer: new T.AnimationMixer(model), clips: info ? animations : general.animations };
  });
  const knightPiece = pieces[4];
  const limits: number[] = [];
  let current = -1,
    angle = 0.26,
    mode = "Idle_A",
    view = 0.19,
    start = 0,
    slow = false;
  let flight: ReturnType<typeof arcaneFlight> | undefined, impact: ReturnType<typeof arcaneImpact> | undefined;
  const buttons = document.querySelector("nav")!,
    actions = document.querySelector("footer")!;
  const message = document.querySelector("output")!;
  function button(area: Element, label: string, fn: () => void) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    area.append(b);
  }
  function run(clip: string) {
    start = performance.now();
    mode = clip;
    for (const effect of [flight, impact])
      if (effect) {
        scene.remove(effect.group);
        disposeFx(effect.group);
      }
    flight = impact = undefined;
    for (const [i, p] of pieces.entries()) {
      p.mixer.stopAllAction();
      const c = p.clips.find((c) => c.name === (i === 4 || (current >= 0 && i !== current) ? "Idle_A" : clip))!;
      const a = p.mixer.clipAction(c);
      if (!["Idle_A", "Walking_A"].includes(c.name)) {
        a.setLoop(T.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      limits[i] = a.clampWhenFinished ? c.duration - 0.00001 : Infinity;
      a.play();
    }
    message.textContent =
      current < 0
        ? "Valandil   ·   Malakir   ·   Tharion   ·   Caelum   ·   Cavaleiro"
        : ELANDOR[current].label;
  }
  function choose(i: number) {
    current = i;
    angle = 0.26;
    actions.replaceChildren();
    for (const [name, label] of Object.entries({
      Idle_A: "Repouso",
      Walking_A: "Andar",
      Attack: "Golpear",
      Ranged_Magic_Shoot: "Conjurar",
      Hit_A: "Dano",
      Death_A: "Queda",
      Guard: "Guarda",
    })) {
      if (name === "Guard" && i < 2) continue;
      button(actions, label, () => run(name));
    }
    if (i === 3)
      button(actions, "Trocar escudo", () => {
        const model = pieces[i].model,
          normal = model.getObjectByName("Escudo")!,
          alt = model.getObjectByName("Shield_Alternate")!;
        normal.visible = !normal.visible;
        alt.scale.setScalar(normal.visible ? 0.00001 : 1);
      });
    if (i >= 0)
      for (const name of ["Weapon", "Orb"]) {
        const item = pieces[i].model.getObjectByName(name);
        if (item)
          button(actions, name === "Weapon" ? "Arma" : "Orbe", () => {
            item.visible = !item.visible;
          });
      }
    Array.from(buttons.children).forEach((b, j) => b.setAttribute("aria-pressed", String(j === i + 1)));
    run("Idle_A");
  }
  button(buttons, "Comparar", () => choose(-1));
  ELANDOR.forEach((e, i) => button(buttons, e.label.split(" ")[0], () => choose(i)));
  const controls = document.querySelector("aside")!;
  for (const [label, el] of [
    ["Frente", 0.19],
    ["Isométrica", 0.7],
    ["Topo", 1.37],
  ] as const)
    button(controls, label, () => {
      view = el;
      angle = 0.26;
    });
  button(controls, "Velocidade ½", () => {
    slow = !slow;
    run(mode);
  });
  renderer.domElement.onpointerdown = (e) => renderer.domElement.setPointerCapture(e.pointerId);
  renderer.domElement.onpointermove = (e) => {
    if (renderer.domElement.hasPointerCapture(e.pointerId)) angle += e.movementX * 0.012;
  };
  choose(-1);
  const target = new T.Vector3();
  function draw(now: number) {
    const t = Math.max(0, now - start) * (slow ? 0.5 : 1);
    const info = ELANDOR[current];
    const spell = mode === "Ranged_Magic_Shoot",
      strike = mode === "Attack",
      duel = info && (strike || spell);
    const gap = spell ? 2.7 : 1;
    const { clientWidth: w, clientHeight: h } = renderer.domElement;
    if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w, h, false);
    const half = Math.max(
      current < 0 ? 0.94 : mode === "Death_A" ? 1.16 : strike ? 1.012 : 0.752,
      ((current < 0 ? 3.09 : duel ? gap / 2 + 0.83 : 0.99) * h) / w,
    );
    camera.top = half;
    camera.bottom = -half;
    camera.right = (half * w) / h;
    camera.left = -camera.right;
    camera.position.set(0, 0.467 + 7 * Math.sin(view), 7 * Math.cos(view));
    camera.lookAt(0, 0.467, 0);
    camera.updateProjectionMatrix();
    for (const [i, p] of pieces.entries()) {
      p.parent.visible = current < 0 || i === current || (!!duel && i === 4);
      p.parent.position.x = current < 0 ? (i - 2) * 1.21 : duel ? ((i === 4 ? 1 : -1) * gap) / 2 : 0;
      p.parent.rotation.y = duel ? ((i === 4 ? -1 : 1) * Math.PI) / 2 : angle;
      if (!(i === 4 && impact)) p.mixer.setTime(Math.min(t / 1000, limits[i]));
    }
    if (duel) {
      const p = pieces[current],
        cue = spell ? info.spellReleaseMs : info.impactCueMs;
      target.set(gap / 2, 0.49, 0);
      if (t >= cue && spell && !flight) {
        p.mixer.setTime(cue / 1000);
        const from = p.model.getObjectByName("Spell_Origin")!.getWorldPosition(new T.Vector3());
        p.mixer.setTime(Math.min(t / 1000, limits[current]));
        flight = arcaneFlight(from, target);
        scene.add(flight.group);
        message.textContent = info.label + "  ·  lançamento em " + cue + " ms";
      }
      const elapsed = t - cue - (spell ? SPELL_FLIGHT_MS : 0);
      if (flight) {
        flight.group.visible = elapsed < 0;
        flight.update(Math.min(1, (t - cue) / SPELL_FLIGHT_MS));
      }
      if (elapsed >= 0 && !impact) {
        impact = arcaneImpact(target);
        scene.add(impact.group);
        const hit = knightPiece.clips.find((c) => c.name === "Hit_A")!;
        knightPiece.mixer.stopAllAction();
        knightPiece.mixer.clipAction(hit).setLoop(T.LoopOnce, 1).play();
        message.textContent = info.label + "  ·  impacto em " + (cue + (spell ? SPELL_FLIGHT_MS : 0)) + " ms";
      }
      if (impact) {
        impact.group.visible = elapsed < 280;
        impact.update(Math.min(1, elapsed / 280));
        if (elapsed < 440) knightPiece.mixer.setTime(elapsed / 1000);
        else {
          knightPiece.mixer.clipAction(knightPiece.clips.find((c) => c.name === "Hit_A")!).stop();
          knightPiece.mixer.clipAction(knightPiece.clips.find((c) => c.name === "Idle_A")!).play();
          knightPiece.mixer.setTime((elapsed - 440) / 1000);
        }
      }
    }
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(draw);
}
void gallery();
