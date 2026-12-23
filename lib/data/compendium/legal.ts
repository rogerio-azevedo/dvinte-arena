export const COMPENDIUM_RULESET = "srd-3.5" as const;
export const COMPENDIUM_RULES_VERSION = "srd-3.5-v1" as const;
export const COMPENDIUM_SCHEMA_VERSION = 1 as const;

export const SRD_UPSTREAM_SOURCE = {
  collection: "Revised System Reference Document v3.5",
  repoUrl: "https://github.com/olimot/srd-v3.5-md",
  htmlUrl: "https://olimot.github.io/srd-v3.5/",
  archiveUrl: "https://archive.org/details/dnd35srd",
  pinnedCommit: "c7f30a0ce11a579f75456746f278a4c75f67b4c1",
  license: "OGL-1.0a" as const,
} as const;

export const OGL_SECTION_15 = [
  "Open Game License v 1.0a Copyright 2000, Wizards of the Coast, Inc.",
  "System Reference Document Copyright 2000-2003, Wizards of the Coast, Inc.; Authors Jonathan Tweet, Monte Cook, Skip Williams, Rich Baker, Andy Collins, David Noonan, Rich Redman, Bruce R. Cordell, John D. Rateliff, Thomas Reid, James Wyatt, based on original material by E. Gary Gygax and Dave Arneson.",
  "DVinte SRD 3.5 Compendium (tradução derivada PT-BR e estruturação de dados), Copyright 2026, DVinte Contributors.",
] as const;

export const OGL_NOTICE_PT =
  "Conteúdo de regras derivado do Revised System Reference Document v3.5 (Open Game Content), licenciado sob a Open Game License v1.0a. Product Identity de terceiros é explicitamente excluída.";

/**
 * Termos designados como Product Identity no SRD 3.5 (Seção 1(e) e Seção 7 da OGL 1.0a).
 * Usados em validações automatizadas para impedir publicação indevida no catálogo aberto.
 */
export const OGL_PRODUCT_IDENTITY_BLOCKLIST = [
  "beholder",
  "gauth",
  "carrion crawler",
  "tanar'ri",
  "baatezu",
  "displacer beast",
  "githyanki",
  "githzerai",
  "mind flayer",
  "illithid",
  "umber hulk",
  "yuan-ti",
  "forgotten realms",
  "faerun",
  "red wizard of thay",
  "lady of pain",
] as const;
