import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
const bundle = await build({
  entryPoints: ["assets/heroes/elandor/gallery.ts"],
  bundle: true,
  minify: true,
  write: false,
});
const files = [
  "public/minis/KayKit_Character_Animations_1.1/Animations/gltf/Rig_Medium/Rig_Medium_General.glb",
  "public/minis/KayKit_Adventurers_2.0_FREE/Characters/gltf/Knight.glb",
  ...JSON.parse(readFileSync("assets/heroes/elandor/manifest.json")).map((x) => x.file),
];
writeFileSync(
  process.argv[2] || "/tmp/elandor.html",
  `<!doctype html><html lang="pt-BR"><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><title>Elandor · DVinte</title><style>
body{margin:0;color:#ffdd9b;background:#0c1220;font:16px system-ui;text-align:center;display:flex;flex-direction:column;height:100dvh}
nav,footer,aside{display:flex;gap:5px;justify-content:center;flex-wrap:wrap;margin:8px}
button{color:#e5e9f8;background:#1e2a40;padding:9px 14px;border:1px solid #364764;border-radius:6px;cursor:pointer}
button:hover,button[aria-pressed=true]{background:#ffd390;color:#141927}
main{flex:1;min-height:140px;background:radial-gradient(ellipse at 50% 75%,#40516a,#111a2d 89%)}
canvas{width:100%;height:100%;touch-action:none;display:block;cursor:grab}
output{padding:12px 0;font-size:17px;font-weight:600;letter-spacing:.04em}
small{color:#b3c1d6;margin-bottom:14px}
</style><nav></nav><main></main><output>Preparando a vitrine…</output><footer></footer><aside></aside><small>Arraste para girar. Selecione um herói para testar contra o cavaleiro.</small><script type="application/json" id=assets>${JSON.stringify(files.map((f) => readFileSync(f).toString("base64")))}</script><script>${bundle.outputFiles[0].text.replaceAll("</script", "<\\/script")}</script></html>`,
);
