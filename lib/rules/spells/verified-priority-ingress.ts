import type { SupportedMode } from "@/lib/data/compendium/schema";
/** Scoped browser evidence from the seven 27/12/2026 priority cohorts. No authorization or engine rule. */
export const PRIORITY_VERIFIED_SPELL_IDS = [
  "magic-fang-greater", "longstrider", "resist-energy", "protection-from-energy",
  "righteous-might", "invisibility-greater",
  "magic-weapon-greater", "magic-fang", "death-ward", "freedom-of-movement",
  "spell-resistance", "mirror-image", "cure-light-wounds-mass",
  "cure-moderate-wounds-mass", "cure-serious-wounds-mass", "cure-critical-wounds-mass",
  "dispel-magic-greater", "spell-immunity", "restoration-lesser", "remove-paralysis", "remove-disease",
  "magic-weapon", "protection-from-evil", "remove-blindness-deafness", "heal-mass",
  "blink", "blur", "displacement", "invisibility",
  "light", "daylight", "darkvision", "see-invisibility", "fly", "obscuring-mist", "fog-cloud", "solid-fog",
  "darkness", "blindness-deafness", "glitterdust", "silence", "sleet-storm", "hold-monster",
  "antimagic-field", "polymorph", "break-enchantment", "charm-person",
  "finger-of-death", "power-word-kill", "draconic-polymorph",
] as const;
export type PriorityVerifiedSpellId = typeof PRIORITY_VERIFIED_SPELL_IDS[number];
export type VerifiedPrioritySurface = "arenaOnline" | "arenaPvp" | "arenaLocal" | "storySolo" | "storyCoop" | "gmMesaCombat";
export const PRIORITY_VERIFIED_INGRESS: Readonly<Record<PriorityVerifiedSpellId, readonly VerifiedPrioritySurface[]>> = {
  "magic-fang-greater": ["arenaOnline", "arenaLocal"],
  longstrider: ["arenaOnline", "arenaLocal", "storySolo", "storyCoop"],
  "resist-energy": ["arenaOnline", "arenaLocal"],
  "protection-from-energy": ["arenaOnline"],
  "righteous-might": ["arenaOnline"],
  "invisibility-greater": ["arenaOnline"],
  "magic-weapon-greater": ["arenaOnline"],
  "magic-fang": ["arenaOnline", "arenaLocal"],
  "death-ward": ["arenaOnline", "arenaLocal"],
  "freedom-of-movement": ["arenaOnline"],
  "spell-resistance": ["arenaOnline"],
  "mirror-image": ["arenaOnline", "arenaLocal"],
  "cure-light-wounds-mass": ["arenaOnline"],
  "cure-moderate-wounds-mass": ["arenaOnline"],
  "cure-serious-wounds-mass": ["arenaOnline"],
  "cure-critical-wounds-mass": ["arenaOnline"],
  "dispel-magic-greater": ["arenaOnline"],
  "spell-immunity": ["arenaOnline"],
  "restoration-lesser": ["arenaOnline"],
  "remove-paralysis": ["arenaOnline", "gmMesaCombat"],
  "remove-disease": ["arenaOnline"],
  "magic-weapon": ["arenaOnline"],
  "protection-from-evil": ["arenaOnline"],
  "remove-blindness-deafness": ["arenaOnline"],
  "heal-mass": ["arenaOnline"],
  "blink": ["arenaOnline"],
  "blur": ["arenaOnline"],
  "displacement": ["arenaOnline"],
  "invisibility": ["arenaPvp"],
  "light": ["arenaOnline"],
  "daylight": ["arenaOnline"],
  "darkvision": ["arenaOnline"],
  "see-invisibility": ["arenaPvp"],
  "fly": ["arenaOnline"],
  "obscuring-mist": ["arenaOnline"],
  "fog-cloud": ["arenaOnline"],
  "solid-fog": ["arenaOnline"],
  "darkness": ["arenaOnline"],
  "blindness-deafness": ["arenaOnline", "arenaPvp"],
  "glitterdust": ["arenaOnline", "arenaPvp"],
  "silence": ["arenaOnline"],
  "sleet-storm": ["arenaOnline"],
  "hold-monster": ["arenaOnline", "arenaPvp"],
  "antimagic-field": ["arenaOnline"],
  "polymorph": ["arenaOnline"],
  "break-enchantment": ["arenaOnline"],
  "charm-person": ["arenaOnline"],
  "finger-of-death": ["arenaPvp"],
  "power-word-kill": ["arenaPvp"],
  "draconic-polymorph": ["arenaPvp"],
};
export function getPriorityVerifiedIngress(spellId: string): readonly VerifiedPrioritySurface[] | null {
  if (!(PRIORITY_VERIFIED_SPELL_IDS as readonly string[]).includes(spellId)) return null;
  return PRIORITY_VERIFIED_INGRESS[spellId as PriorityVerifiedSpellId];
}
/** Strict scopes of the 28/12 real browser and disposable-PG proof. They are
 * narrower than generic older cohorts, and are display metadata only. */
export const NIGHT_VERIFIED_SPELL_IDS = ["finger-of-death", "power-word-kill", "draconic-polymorph"] as const;
export function isNightVerifiedSpellId(spellId:string):boolean {
  return (NIGHT_VERIFIED_SPELL_IDS as readonly string[]).includes(spellId);
}
export function nightVerifiedSupportedModes(spellId:string):SupportedMode[]|null {
  if(!isNightVerifiedSpellId(spellId))return null;
  return spellId==="draconic-polymorph"?["compendium","sheet","arena","mesa"]:["compendium","sheet","arena"];
}
export function priorityVerifiedLimitationsPt(spellId: string): string | null {
  if(spellId==="finger-of-death")return "Suporte parcial: Arena Online PvP (Chrome mobile 390), conjuração real, teste de Fortitude manual pelo dono do alvo e gasto exato preservado após recarregar. Motor comum testado; não comprova História, Mesa, exploração, MCP, pergaminhos, varinhas ou outras fontes de item.";
  if(spellId==="power-word-kill")return "Suporte parcial: Arena Online PvP (Chrome mobile 390), morte de alvo elegível sem TR e gasto exato preservado após recarregar. Motor comum testado; não comprova História, Mesa, exploração, MCP, pergaminhos, varinhas ou outras fontes de item.";
  if(spellId==="draconic-polymorph")return "Suporte parcial: Arena Online PvP (Chrome desktop 1280 e mobile 390), rota comprovada pela preparação de Anyspell Maior no espaço de domínio do 6º círculo a partir de pergaminho arcano, com transformação pessoal em Troll de Guerra, FOR 39/CON 31, espaço gasto e forma preservada após recarregar. A preparação foi feita por fixture no navegador, sem ritual pela interface. PostgreSQL descartável provou ritual, persistência e ACL na Mesa GM, e persistência/projeção na Arena PvP. Não é ativação direta do pergaminho. Preparos arcanos diretos, outras formas e demais modos/rotas ainda exigem homologação.";
  const surfaces = getPriorityVerifiedIngress(spellId);
  if (!surfaces) return null;
  const local = surfaces.includes("arenaLocal") ? ", Arena Local" : "";
  const story = surfaces.includes("storySolo") ? ", História Solo/Co-op (mobile)" : "";
  const mesa = surfaces.includes("gmMesaCombat") ? ", Mesa GM (desktop/mobile)" : "";
  const instantaneous = ["cure-light-wounds-mass", "cure-moderate-wounds-mass", "cure-serious-wounds-mass", "cure-critical-wounds-mass", "dispel-magic-greater", "remove-paralysis", "remove-disease", "remove-blindness-deafness", "heal-mass"].includes(spellId);
  const note = spellId === "dispel-magic-greater"
    ? " Modos direcionado/área validados com testes de dissipação automáticos autoritativos; rolagem manual individual P3 ainda não homologada."
    : spellId === "restoration-lesser"
      ? " Três rodadas completas consecutivas verificadas, efeito no início da quarta e débito único."
      : spellId === "remove-disease"
        ? " Doença normal verificada; doenças especiais e testes de NC ainda exigem homologação."
        : spellId === "remove-paralysis"
          ? " Um alvo paralisado/lento verificado na Arena Online; Mesa GM: dois alvos, C2 exato, novo TR P3 do próprio jogador (+4 resistência não cumulativa), manual e timeout após reload. Quatro alvos (+2) em regressão de motor; efeitos sem CD/tipo original exigem arbitragem. Outros hosts, 3–4 alvos em navegador e condições especiais pendentes."
          : spellId === "spell-immunity"
            ? " Seleção de Imobilizar Pessoa verificada; múltiplas imunidades e interação com outras magias ainda exigem homologação."
            : spellId === "invisibility"
              ? " Projeção PvP verificada para oponente sem detecção: sem ID, ficha, posição ou turno revelado; encerrar invisibilidade por ataque hostil ainda não homologado neste fluxo real."
              : spellId === "heal-mass"
                ? " C9 NC20 verificado, cura viva e morto-vivo limitado a 1 PV, preserva dreno/níveis negativos. Demais superfícies/variantes pendentes."
                : spellId === "remove-blindness-deafness"
                  ? " Seleção de cegueira verificada preservando surdez; regeneração de órgãos não abrangida."
                  : spellId === "light" || spellId === "daylight"
                    ? " Fonte luminosa em aliado portador verificada (6/12 m ou 18/36 m); objetos separados e interação completa de dissipar/contramágica ainda pendentes."
                    : spellId === "darkvision"
                      ? " Perfil de Visão no Escuro de 18 m aplicado ao aliado; cenários completos de iluminação ainda exigem homologação."
                      : spellId === "see-invisibility"
                        ? " PvP: oponente invisível inicialmente oculto passa a aparecer ao conjurador, camuflagem por invisibilidade 50%→0%; outras variantes pendentes."
                        : spellId === "fly"
                          ? " Voo concedido ao aliado com 18 m/manobrabilidade boa; deslocamento vertical e expiração em variadas cargas/cenários não foram exercitados neste smoke."
                          : ["obscuring-mist", "fog-cloud", "solid-fog"].includes(spellId)
                            ? " Zona na posição do conjurador, raio 6 m, duração e camuflagem 20% a 1,5 m/50% além verificadas; posições remotas, interação completa de dissipar/fogo e travessia ainda exigem homologação."
                            : spellId === "darkness"
                              ? " Fonte mágica de penumbra de 6 m em aliado portador; contramágica/dissipação e objetos soltos não homologados."
                              : spellId === "blindness-deafness"
                                ? " Escolha Surdez permanente verificada com Fortitude automática de NPC e rolagem manual P3 pelo dono PC; Cegueira e outras variantes não homologadas neste smoke."
                                : spellId === "glitterdust"
                                  ? " Delineação e −40 Esconder-se mesmo se Vontade de NPC passa; rolagem manual P3 pelo dono PC homologada; alvo inicialmente invisível não exercitado neste smoke."
                                  : spellId === "silence"
                                    ? " Zona em ponto estacionário na posição atual, 6 m/1 min por NC, silêncio efetivo; criatura alvo, resistência e variantes não homologadas."
                                    : spellId === "sleet-storm"
                                      ? " Zona de 12 m, bloqueio de visão/camuflagem 50% mesmo adjacente; deslocamento/Equilíbrio, chamas e ponto remoto não homologados."
                                      : spellId === "hold-monster"
                                        ? " NPC e PC PvP: paralisia, TR Vontade P3 manual pelo dono e resistência repetida no turno do alvo confirmados; imunidades e outras superfícies exigem homologação."
                                        : spellId === "antimagic-field"
                                          ? " Campo pessoal de 3 m verificado: aliado com Voo sofre queda, fonte mágica continua armazenada e disponibilidade volta ao sair do campo por movimento normal. Não equivale à supressão integral de todos os efeitos/itens."
                                          : spellId === "polymorph"
                                            ? " Rota especializada de transformação pessoal (Mago C4, não cast genérico): Troll das Cavernas, atributos, ataques naturais, duração e retorno à forma natural homologados; variantes Anyspell/alvo tocado não homologadas nesta coorte."
                                            : spellId === "break-enchantment"
                                              ? " Dez rodadas completas consecutivas e único slot, efeito no início da 11ª: remove encantamento e maldição elegíveis, preserva 6º não dissipável, abjuração e buff próprio, teste NC com teto +15. Interrupção e múltiplos alvos não homologados nesta prova."
                                              : spellId === "charm-person"
                                                ? " Somente humanoide NPC em Arena Online: Vontade automática e efeito de amizade/decisão tática verificados; não autoriza controle de PC, que permanece sujeito a consentimento/adjudicação."
                                                : "";
  return `Suporte parcial: conjuração, espaço e ${instantaneous ? "efeito instantâneo" : "efeito/duração"} verificados em Arena Online${surfaces.includes("arenaPvp") ? surfaces.includes("arenaOnline") ? " (PvE/PvP)" : " PvP" : ""} (desktop/mobile)${local}${story}${mesa}. Não equivale à automação integral: demais superfícies e variantes SRD ainda exigem homologação.${note}`;
}
