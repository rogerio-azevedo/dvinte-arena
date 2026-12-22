import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
export const PROD_ROOT = resolve(THIS_DIR, "../..");
export const GLB_OUT_DIR = resolve(PROD_ROOT, "glbs");
export const PREVIEWS_DIR = resolve(PROD_ROOT, "previews");

/** Fontes CC0 já versionadas no checkout, sem acesso a pastas externas. */
export const REPO_ROOT = resolve(PROD_ROOT, "../../..");
export const KAYKIT_ADVENTURERS_DIR = resolve(REPO_ROOT, "public/minis/KayKit_Adventurers_2.0_FREE");
export const KAYKIT_ANIMATIONS_DIR = resolve(REPO_ROOT, "public/minis/KayKit_Character_Animations_1.1");
export const APPROVED_MONSTERS_DIR = resolve(REPO_ROOT, "assets/monsters");

export const KAYKIT_KNIGHT_GLB = resolve(
  KAYKIT_ADVENTURERS_DIR,
  "Characters/gltf/Knight.glb",
);

export const KAYKIT_RIG_MEDIUM_ANIMS_DIR = resolve(
  KAYKIT_ANIMATIONS_DIR,
  "Animations/gltf/Rig_Medium",
);
