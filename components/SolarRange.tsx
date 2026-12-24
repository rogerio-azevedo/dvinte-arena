"use client";
import { softenBase } from "@/lib/minis/token-base";
import { useEffect, useRef, useState } from "react";
import * as T from "three";
import {
  loadFigure,
  disposeObject,
  type FigureMotion,
} from "@/lib/minis/figure";
import {
  arcaneCharge,
  arcaneFlight,
  arcaneImpact,
  disposeFx,
  SPELL_FLIGHT_MS,
} from "@/lib/minis/fx/arcane";
import {
  poseArrow,
  arrowMs,
  socket,
  SOLAR_DRAW_MS,
  SOLAR_CAST_MS,
} from "@/lib/minis/solar-projectile";
import { elandor } from "@/lib/minis/elandor";
import { kaykitAttackClip } from "@/lib/minis/kaykit";
import { SPELLS } from "@/lib/rules/spells/catalog";

export type RangeProps = {
  tokenId: string;
  weaponId: string;
  shield: boolean;
  classId?: string;
  spells?: string[];
  lighting?: "campfire" | "forge" | "arena";
};
const cast = "Ranged_Magic_Shoot";
export function SolarRange({
  tokenId,
  weaponId,
  shield,
  classId,
  spells,
  lighting = "campfire",
}: RangeProps) {
  const heroSpec = elandor(tokenId);
  const role = classId ?? heroSpec?.role ?? tokenId.split("-")[1];
  const magic = SPELLS.find(
    (s) =>
      s.classes.some((c) => c === role) &&
      (!spells || spells.includes(s.id)) &&
      ["magic-missile", "ray-of-frost", "inflict-light-wounds"].includes(s.id),
  );
  const touch = magic?.rangeFeet === 5;
  const ranged = ["shortbow", "longbow", "light-crossbow"].includes(weaponId);
  const attack = kaykitAttackClip(
    tokenId,
    ranged ? "ranged" : "melee",
    weaponId,
  )!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const command = useRef<(s: string) => void>(() => {});
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState("Preparando alvo…");
  useEffect(() => {
    const el = canvas.current!;
    const renderer = new T.WebGLRenderer({
      canvas: el,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setClearColor(
      lighting === "forge" ? 0x1d130f : lighting === "arena" ? 0x18171d : 0x171315,
    );
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-2, 2, 1, -1, 0.01, 60);
    const sun = new T.DirectionalLight(
      lighting === "forge" ? 0xffbb73 : lighting === "arena" ? 0xfff5dc : 0xffdfab,
      2.15,
    );
    sun.position.set(-3, 6, 4);
    const rim = new T.DirectionalLight(
      lighting === "forge" ? 0xff7733 : lighting === "arena" ? 0x98ccff : 0x8dbce8,
      1.6,
    );
    rim.position.set(3, 2, -3);
    scene.add(sun, rim, new T.HemisphereLight(0xffeddc, 0x827c99, 1.7));
    const grid = new T.GridHelper(12, 12, 0x564739, 0x322e38);
    grid.position.y = -0.06;
    scene.add(grid);
    function base(c: number) {
      const n = new T.Mesh(
        new T.CylinderGeometry(0.43, 0.46, 0.054, 40),
        new T.MeshStandardMaterial({ color: c }),
      );
      softenBase(n, c);
      n.position.y = -0.03;
      scene.add(n);
      return n;
    }
    const left = base(0x235c77),
      right = base(0x943526);
    let gap = 2.85,
      disposed = false;
    let inspecting = true,
      yaw = tokenId.startsWith("solar-ranger-") && ranged ? 0.36 : -0.5;
    function resize() {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      const half = inspecting
        ? Math.max(heroSpec ? 0.76 : 0.62, ((heroSpec ? 0.88 : 0.56) * h) / w)
        : Math.max(heroSpec ? 1.02 : 0.77, ((gap / 2 + (heroSpec ? 0.84 : 0.62)) * h) / w);
      camera.top = half;
      camera.bottom = -half;
      camera.right = (half * w) / h;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(el);

    const fx = new T.Group();
    scene.add(fx);
    function clear() {
      for (const g of [...fx.children]) {
        disposeFx(g);
        fx.remove(g);
      }
    }
    let unbind = () => {};
    Promise.all([
      loadFigure(tokenId, "party", "H", 0.95, { weaponId, shield }),
      loadFigure("orc-arqueiro", "monsters", "O", 0.98),
    ])
      .then(([hero, orc]) => {
        if (disposed) {
          disposeObject(hero);
          disposeObject(orc);
          return;
        }
        scene.add(hero, orc);
        orc.rotation.y = Math.PI;
        let pointer: number | null = null;
        function dragStart(e: PointerEvent) {
          if (!inspecting) return;
          pointer = e.clientX;
          el!.setPointerCapture(e.pointerId);
        }
        function dragMove(e: PointerEvent) {
          if (pointer === null || !inspecting) return;
          yaw += (e.clientX - pointer) * 0.015;
          hero.rotation.y = yaw;
          pointer = e.clientX;
        }
        function dragEnd() {
          pointer = null;
        }
        el.addEventListener("pointerdown", dragStart);
        el.addEventListener("pointermove", dragMove);
        el.addEventListener("lostpointercapture", dragEnd);
        unbind = () => {
          el.removeEventListener("pointerdown", dragStart);
          el.removeEventListener("pointermove", dragMove);
          el.removeEventListener("lostpointercapture", dragEnd);
        };
        const hm = hero.userData.motion as FigureMotion,
          om = orc.userData.motion as FigureMotion;
        if (!hm || !om) {
          setInfo("Modelo indisponível");
          return;
        }
        let t = 0,
          clip = "",
          release = 0,
          impact = 0,
          end = 0,
          hit = false,
          launched = false,
          spell = false,
          arrow = false,
          contact = false;
        let charge: ReturnType<typeof arcaneCharge> | undefined,
          flight: ReturnType<typeof arcaneFlight> | undefined,
          flash: ReturnType<typeof arcaneImpact> | undefined;
        let shaft: T.Group | undefined;
        const to = new T.Vector3(),
          from = new T.Vector3();
        function cue(event: string, ms: number, node = "") {
          const message = [clip, event, Math.round(ms) + " ms", node]
            .filter(Boolean)
            .join(" · ");
          el.dataset.event = message;
          setInfo(
            inspecting
              ? "Arraste para girar"
              : event === "impacto"
                ? "Impacto"
                : event === "lançamento"
                  ? "Em voo"
                  : spell
                    ? "Conjurando"
                    : arrow
                      ? "Puxando a corda"
                      : "Atacando",
          );
        }
        function start(name: string) {
          clear();
          charge = flight = flash = shaft = undefined;
          clip = name;
          t = 0;
          hit = launched = false;
          spell = clip === cast;
          arrow = !spell && clip === attack && ranged;
          contact = spell ? touch : !arrow;
          gap = contact && (spell || name === attack) ? (heroSpec ? 1 : 0.59) : 2.85;
          left.scale.x =
            left.scale.z =
            right.scale.x =
            right.scale.z =
              gap < 1 ? 0.63 : 1;
          inspecting = !(spell || name === attack);
          hero.rotation.y = inspecting ? yaw : 0;
          orc.visible = right.visible = !inspecting;
          if (inspecting) camera.position.set(0, 1.8, 7);
          else camera.position.set(-8, 2.55, 1.7);
          camera.lookAt(0, 0.48, 0);
          left.position.z = hero.position.z = inspecting ? 0 : -gap / 2;
          right.position.z = orc.position.z = gap / 2;
          resize();
          to.set(0, 0.5, orc.position.z);
          hm.play(clip, { restart: true, timeScale: 1 });
          om.play("Idle_A", { restart: true });
          const duration = hm.duration(clip) * 1000;
          release = spell
            ? heroSpec?.spellReleaseMs ?? SOLAR_CAST_MS
            : clip === "Solar_Bow"
              ? SOLAR_DRAW_MS
              : heroSpec && !arrow
                ? heroSpec.impactCueMs
              : arrow
                ? duration * 0.72
                : clip.includes("Slice")
                  ? 250
                  : duration * 0.4;
          impact = contact ? release : Infinity;
          end =
            spell || clip === attack || clip === "Hit_A"
              ? duration + 200
              : Infinity;
          if (spell) {
            charge = arcaneCharge();
            fx.add(charge.group);
          }
          if (arrow) {
            shaft = new T.Group();
            const stick = new T.Mesh(
              new T.CylinderGeometry(0.013, 0.013, 0.51, 7),
              new T.MeshBasicMaterial({ color: 0xffda8a }),
            );
            stick.rotation.x = Math.PI / 2;
            stick.position.z = 0.255;
            const tip = new T.Mesh(
              new T.ConeGeometry(0.041, 0.1, 6),
              new T.MeshBasicMaterial({ color: 0xfffaf1 }),
            );
            tip.rotation.x = Math.PI / 2;
            tip.position.z = 0.55;
            shaft.add(stick, tip);
            fx.add(shaft);
          }
          cue("início", 0);
        }
        command.current = start;
        setReady(true);
        start("Idle_A");
        let last = performance.now();
        renderer.setAnimationLoop((now) => {
          const dt = Math.min(80, Math.max(0, now - last));
          last = now;
          const active = spell || clip === attack;
          const next = t + dt;
          const sample =
            active && !launched && next >= release ? release : next;
          hm.mixer.update((sample - t) / 1000);
          om.mixer.update(dt / 1000);
          if (active && !launched) {
            const origin = socket(
              hero,
              spell ? "Spell_Origin" : "Arrow_Origin",
              new T.Vector3(0, 0.58, hero.position.z + 0.3),
            );
            charge?.update(origin.from, sample / release);
            if (shaft) {
              shaft.visible = sample >= release * 0.33;
              poseArrow(shaft, origin.from, to, 0, 0.6);
            }
            if (sample >= release) {
              launched = true;
              from.copy(origin.from);
              if (charge) {
                fx.remove(charge.group);
                disposeFx(charge.group);
                charge = undefined;
              }
              if (!contact) {
                impact =
                  release + (spell ? SPELL_FLIGHT_MS : arrowMs(from, to));
                if (spell) {
                  flight = arcaneFlight(from, to);
                  fx.add(flight.group);
                }
              }
              end = Math.max(
                end,
                impact + Math.max(420, om.duration("Hit_A") * 1000),
              );
              cue(contact ? "contato" : "lançamento", release, origin.name);
              el.dataset.origin = origin.name;
            }
          }
          hm.mixer.update((next - sample) / 1000);
          t = next;
          if (active && launched && !hit) {
            if (t >= impact) {
              hit = true;
              clear();
              om.playFirst(["Hit_A", "Hit"], { restart: true });
              if (spell) {
                flash = arcaneImpact(to);
                fx.add(flash.group);
              }
              cue("impacto", impact);
            } else {
              const p = (t - release) / (impact - release);
              flight?.update(p);
              if (shaft) {
                poseArrow(shaft, from, to, p, 0.6);
              }
            }
          }
          if (flash) {
            flash.update(Math.min(1, (t - impact) / 280));
            if (t - impact >= 280) {
              clear();
              flash = undefined;
            }
          }
          if (t >= end) start("Idle_A");
          renderer.render(scene, camera);
        });
      })
      .catch(() => {
        if (!disposed) setInfo("Falha ao carregar a cena");
      });
    return () => {
      disposed = true;
      unbind();
      command.current = () => {};
      observer.disconnect();
      renderer.setAnimationLoop(null);
      clear();
      disposeObject(scene);
      renderer.dispose();
    };
  }, [tokenId, weaponId, shield, attack, ranged, touch, lighting, heroSpec]);
  return (
    <div>
      <canvas
        aria-label="Miniatura 3D"
        data-hero-stage-canvas="true"
        className="w-full h-72 cursor-grab touch-pan-y rounded-xl active:cursor-grabbing"
        ref={canvas}
      />
      <p className="mt-2 text-xs text-[#c9af8c]">{info}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {[
          ["Repouso", "Idle_A"],
          ["Andar", "Walking_A"],
          ["Atacar", attack],
          ...(magic ? [[magic.name, cast]] : []),
          ...(heroSpec && heroSpec.weaponId !== "quarterstaff" ? [["Guarda", "Guard"]] : []),
          ["Dano", "Hit_A"],
          ["Queda", "Death_A"],
        ].map(([label, name]) => (
          <button
            key={name}
            disabled={!ready}
            type="button"
            className="rounded-lg border border-[#735337] px-3 py-2 text-sm text-[#eec486] hover:bg-[#432919] disabled:opacity-50"
            onClick={() => command.current(name)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
