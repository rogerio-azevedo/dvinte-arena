// Historical entry point. The shared generator owns the geometry and animation.
import { tsImport } from "tsx/esm/api";
const { buildWolf } = await tsImport("../../lobo/rig.ts", import.meta.url);
const { exportGlb } = await tsImport("../../../../scripts/tokens/export.ts", import.meta.url);
const { root, clips } = buildWolf("dire", 512);
await exportGlb(root, clips, process.argv[2] || new URL("lobo-atroz.glb", import.meta.url));
