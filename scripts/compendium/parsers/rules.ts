import fs from "node:fs";
import path from "node:path";
import { FEATS } from "@/lib/data/srd/feats";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  SRD_UPSTREAM_SOURCE,
} from "@/lib/data/compendium/legal";
import {
  ConditionEntrySchema,
  FeatEntrySchema,
  RuleEntrySchema,
  SkillEntrySchema,
  type ConditionEntry,
  type FeatEntry,
  type RuleEntry,
  type SkillEntry,
  type SupportLevel,
} from "@/lib/data/compendium/schema";
import { extractBoldDescriptionBlocks, slugify } from "./shared";

const LEGACY_FEATS_BY_ID = new Map(FEATS.map((f) => [f.id, f]));

const EXTRA_FEAT_PT: Readonly<Record<string, { namePt: string; summaryPt: string }>> = {
  "improved-familiar": {
    namePt: "Familiar Aprimorado",
    summaryPt: "Permite invocar familiares especiais mais poderosos conforme o nível de conjurador.",
  },
};

const FEAT_LIMITATIONS_PT: Readonly<Record<string, string>> = {
  "extend-spell":
    "Talento disponível na ficha; aplicação de metamagia em combate na arena fica para mesa.",
  "extra-turning":
    "Tentativas diárias de expulsar calculadas automaticamente na ficha; uso ativo de expulsão fica para mesa.",
  track:
    "Registrado na ficha para validação de pré-requisitos (ex.: Justiciar); o rastreamento por Sobrevivência não é automatizado no motor e fica para mesa.",
};

export function getDvinteVariantFeats(): FeatEntry[] {
  return [
    FeatEntrySchema.parse({
      id: "persistent-spell",
      kind: "feat",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Magia Persistente",
      nameEn: "Persistent Spell",
      aliases: ["persistent spell", "persist spell", "magia persistente"],
      tags: ["talento", "metamagic", "complete-arcane", "dvinte-variant"],
      source: {
        collection: "Variante DVinte (Complete Arcane, p. 81)",
        file: "lib/data/srd/feats.ts",
        anchor: "persistent-spell",
        commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
        license: SRD_UPSTREAM_SOURCE.license,
        oglStatus: "open-game-content",
      },
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt: "Duração de 24 horas em magia pessoal ou de alcance fixo (+6 círculos).",
      descriptionPt:
        "Magia Persistente (Complete Arcane, p. 81). Transforma uma magia de alcance pessoal ou fixo (não instantânea e sem efeito descarregável) em uma magia com duração de 24 horas. Ocupa um espaço de magia 6 círculos acima do círculo original. Pré-requisitos: Estender Magia.",
      support: "partial",
      supportedModes: ["compendium", "sheet", "mesa"],
      limitationsPt:
        "Talento disponível na ficha com validação de pré-requisito; aplicação de metamagia em combate na arena fica para mesa.",
      relatedIds: ["extend-spell", "divine-metamagic"],
      featType: "metamagic",
      fighterBonus: false,
      repeatable: false,
      prerequisitesTextPt: "Estender Magia.",
      prerequisitesTextEn: "Extend Spell.",
      benefitPt:
        "Uma magia persistente passa a ter duração de 24 horas. Aplica-se apenas a magias de alcance pessoal ou fixo (não instantâneas e cujo efeito não seja descarregado). Ocupa um espaço de magia 6 círculos acima do normal.",
      specialPt:
        "Em magias que exigem concentração para detectar presença (como Detectar Magia), não é preciso concentrar-se para perceber a presença básica, apenas para obter informações adicionais.",
    }),
    FeatEntrySchema.parse({
      id: "divine-metamagic",
      kind: "feat",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Metamagia Divina",
      nameEn: "Divine Metamagic",
      aliases: ["divine metamagic", "dmm", "metamagia divina"],
      tags: ["talento", "special", "divino", "complete-divine", "dvinte-variant"],
      source: {
        collection: "Variante DVinte (Complete Divine, p. 80)",
        file: "lib/data/srd/feats.ts",
        anchor: "divine-metamagic",
        commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
        license: SRD_UPSTREAM_SOURCE.license,
        oglStatus: "open-game-content",
      },
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "Gasta tentativas de expulsar/fascinar mortos-vivos para aplicar um talento metamágico escolhido em magias divinas sem elevar o círculo.",
      descriptionPt:
        "Metamagia Divina (Complete Divine, p. 80). Ao escolher este talento, selecione um talento metamágico que você possua. Como ação livre, você pode gastar 1 tentativa de expulsar/fascinar mortos-vivos mais 1 tentativa adicional por círculo de ajuste da metamagia para aplicá-la a uma magia divina sem aumentar o espaço gasto. Pré-requisitos: Expulsar ou fascinar mortos-vivos e possuir o talento metamágico escolhido.",
      support: "partial",
      supportedModes: ["compendium", "sheet", "mesa"],
      limitationsPt:
        "Talento e escolha de metamagia disponíveis na ficha; gasto de tentativas de expulsão e metamagia em combate ficam para mesa.",
      relatedIds: ["extra-turning", "extend-spell", "persistent-spell"],
      featType: "special",
      fighterBonus: false,
      repeatable: true,
      prerequisitesTextPt:
        "Habilidade de expulsar ou fascinar mortos-vivos e possuir o talento metamágico escolhido.",
      prerequisitesTextEn: "Ability to turn or rebuke undead, plus the chosen metamagic feat.",
      benefitPt:
        "Como ação livre, gaste 1 tentativa de expulsar ou fascinar mortos-vivos mais 1 tentativa adicional por círculo de ajuste do talento metamágico escolhido para aplicá-lo a uma magia divina sem alterar o círculo do espaço utilizado.",
      specialPt:
        "Pelas regras de Complete Divine (com errata), aplica-se a um talento metamágico específico que você possua e pode ser escolhido novamente para outro talento metamágico.",
    }),
    FeatEntrySchema.parse({
      id: "natural-bond",
      kind: "feat",
      ruleset: COMPENDIUM_RULESET,
      rulesVersion: COMPENDIUM_RULES_VERSION,
      editionScope: "dvinte-variant",
      namePt: "Vínculo Natural",
      nameEn: "Natural Bond",
      aliases: ["natural bond", "vínculo natural"],
      tags: ["talento", "general", "companheiro-animal", "complete-adventurer", "dvinte-variant"],
      source: {
        collection: "Suplemento D&D 3.5 — Complete Adventurer, p. 111 (regras mecânicas em texto próprio)",
        file: "lib/data/srd/feats.ts",
        anchor: "natural-bond",
        commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
        license: "non-ogl-supplement-mechanics",
        oglStatus: "mechanics-only-non-ogl",
      },
      translation: { status: "reviewed-pt", wave: 1 },
      summaryPt:
        "+3 no nível efetivo de Druida para o companheiro animal (limitado ao nível total do personagem).",
      descriptionPt:
        "Vínculo Natural (Complete Adventurer, p. 111). Soma +3 ao nível efetivo de Druida exclusivamente para determinar Dados de Vida bônus, armadura natural, bônus de Força/Destreza, truques bônus e habilidades especiais do companheiro animal, sem jamais ultrapassar o nível total de personagem (DV). Pré-requisito: habilidade de classe Companheiro Animal (Druida 1º nível ou Ranger 4º nível).",
      support: "automated",
      supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
      effectRef: "feat.natural-bond",
      relatedIds: [],
      featType: "general",
      fighterBonus: false,
      repeatable: false,
      prerequisitesTextPt:
        "Habilidade de classe Companheiro Animal (Druida 1º nível ou Ranger 4º nível).",
      prerequisitesTextEn: "Animal companion class feature.",
      benefitPt:
        "Adicione +3 ao seu nível efetivo de Druida para calcular os benefícios de progressão do companheiro animal (DV bônus, armadura natural, FOR/DES, truques bônus e habilidades especiais), limitado ao seu nível total de personagem.",
      specialPt:
        "Aplicado após o ajuste de nível da espécie escolhida (ex.: Fleshraker −3 com Druida 8 / Metamorfo 5 sobe de nível efetivo 5 para 8, limitado ao total de 13 níveis). Não pode ser escolhido mais de uma vez e não é concedido gratuitamente.",
    }),
  ];
}

export function extractAllFeats(srdDir: string): FeatEntry[] {
  const file = "basic-rules-and-legal/feats.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const sections = md.split(/^### /m).slice(1);
  const entries: FeatEntry[] = [];

  for (const sec of sections) {
    const lines = sec.trim().split(/\r?\n/);
    const header = lines[0]!.trim();
    if (/^(Fighter Bonus Feats|Item Creation Feats|Metamagic Feats|Feat Name)/i.test(header)) {
      continue;
    }

    const typeMatch = header.match(/\[([^\]]+)\]/);
    const nameEn = header.replace(/\s*<small>[\s\S]*?<\/small>/i, "").replace(/\s*\[[^\]]+\]/, "").trim();
    const id = slugify(nameEn);
    const typeLower = (typeMatch?.[1] ?? "general").toLowerCase();
    const featType: FeatEntry["featType"] = typeLower.includes("metamagic")
      ? "metamagic"
      : typeLower.includes("item creation")
        ? "item-creation"
        : typeLower.includes("special")
          ? "special"
          : "general";

    const prereqEn = sec.match(/\*\*Prerequisites?:\*\*\s*(.+)/i)?.[1]?.trim();
    const benefitEn = sec.match(/\*\*Benefit:\*\*\s*([\s\S]*?)(?=\n\*\*(?:Normal|Special):|\n###|$)/i)?.[1]?.replace(/\s+/g, " ").trim();
    const normalEn = sec.match(/\*\*Normal:\*\*\s*([\s\S]*?)(?=\n\*\*(?:Special):|\n###|$)/i)?.[1]?.replace(/\s+/g, " ").trim();
    const specialEn = sec.match(/\*\*Special:\*\*\s*([\s\S]*?)(?=\n###|$)/i)?.[1]?.replace(/\s+/g, " ").trim();
    const fighterBonus = /fighter may select .+ as one of his fighter bonus feats/i.test(specialEn ?? "");
    const repeatable = /can gain this feat multiple times/i.test(specialEn ?? "");

    const legacy = LEGACY_FEATS_BY_ID.get(id);
    const extraPt = EXTRA_FEAT_PT[id];
    const namePt = legacy?.name ?? extraPt?.namePt ?? nameEn;
    const summaryPt = legacy?.summary ?? extraPt?.summaryPt ?? `${namePt} (${featType}).`;

    const support: SupportLevel =
      legacy?.effect === "arena"
        ? "automated"
        : legacy?.effect === "sheet"
          ? "partial"
          : "reference";

    const bodyEn = lines
      .slice(1)
      .join(" ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    entries.push(
      FeatEntrySchema.parse({
        id,
        kind: "feat",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt,
        nameEn,
        aliases: [
          nameEn.toLowerCase(),
          namePt.toLowerCase(),
          ...(legacy?.aliases ?? []).map((a) => a.toLowerCase()),
        ].filter((v, i, arr) => arr.indexOf(v) === i),
        tags: [
          "talento",
          featType,
          ...(fighterBonus ? ["talento-guerreiro"] : []),
          ...(repeatable ? ["repetivel"] : []),
        ],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file,
          anchor: id,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: {
          status: legacy || extraPt ? "reviewed-pt" : "structured-pt",
          wave: 1,
        },
        summaryPt,
        descriptionPt: `${namePt}. ${summaryPt}${prereqEn ? ` Pré-requisitos: ${prereqEn}.` : ""}${fighterBonus ? " Elegível como talento bônus de Guerreiro." : ""}`,
        descriptionEn: bodyEn,
        support,
        supportedModes:
          support === "automated"
            ? ["compendium", "sheet", "arena", "story", "mesa"]
            : support === "partial"
              ? ["compendium", "sheet", "mesa"]
              : ["compendium", "sheet", "mesa"],
        ...(support === "partial"
          ? {
              limitationsPt:
                FEAT_LIMITATIONS_PT[id] ??
                "Bônus aplicado automaticamente na ficha; efeitos situacionais ficam para mesa.",
            }
          : {}),
        ...(support === "automated" ? { effectRef: `feat.${id}` } : {}),
        relatedIds: [],
        featType,
        fighterBonus,
        repeatable: Boolean(legacy?.repeatable || repeatable),
        ...(prereqEn ? { prerequisitesTextEn: prereqEn, prerequisitesTextPt: prereqEn } : {}),
        benefitPt: legacy?.summary ?? extraPt?.summaryPt ?? benefitEn ?? summaryPt,
        ...(normalEn ? { normalPt: normalEn } : {}),
        ...(specialEn ? { specialPt: specialEn } : {}),
      }),
    );
  }

  entries.push(...getDvinteVariantFeats());

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

const SKILL_META_PT: Readonly<
  Record<
    string,
    {
      namePt: string;
      summaryPt: string;
      inSheet: boolean;
      hasSubskills?: boolean;
      armorCheckMultiplier?: 0 | 1 | 2;
    }
  >
> = {
  appraise: { namePt: "Avaliação", summaryPt: "Estima o valor comercial de tesouros, gemas e itens.", inSheet: false },
  balance: { namePt: "Equilíbrio", summaryPt: "Mantém o equilíbrio em superfícies estreitas ou escorregadias.", inSheet: false },
  bluff: { namePt: "Blefar", summaryPt: "Engana ouvintes, cria distrações ou finta em combate.", inSheet: true },
  climb: { namePt: "Escalar", summaryPt: "Escala muros, encostas, cordas e obstáculos verticais.", inSheet: true },
  concentration: { namePt: "Concentração", summaryPt: "Mantém magias sob distração, dano, agarrar ou conjuração defensiva.", inSheet: true },
  craft: { namePt: "Ofícios", summaryPt: "Fabrica armas, armaduras, arcos, alquimia e itens mundanos.", inSheet: false, hasSubskills: true },
  "decipher-script": { namePt: "Decifrar Escrita", summaryPt: "Traduz idiomas antigos, cifras e inscrições desconhecidas.", inSheet: false },
  diplomacy: { namePt: "Diplomacia", summaryPt: "Negocia, convence e melhora a atitude de PdMs.", inSheet: true },
  "disable-device": { namePt: "Operar Mecanismo", summaryPt: "Desarma armadilhas e sabota mecanismos complexos.", inSheet: true },
  disguise: { namePt: "Disfarce", summaryPt: "Altera aparência para se passar por outra pessoa ou criatura.", inSheet: false },
  "escape-artist": { namePt: "Arte da Fuga", summaryPt: "Escapa de amarras, espaços apertados e manobras de agarrar.", inSheet: true },
  forgery: { namePt: "Falsificação", summaryPt: "Cria ou detecta documentos, selos e assinaturas falsas.", inSheet: false },
  "gather-information": { namePt: "Obter Informação", summaryPt: "Coleta boatos, contatos e pistas em cidades e tavernas.", inSheet: false },
  "handle-animal": { namePt: "Adestrar Animais", summaryPt: "Comanda, treina e lida com animais e montarias.", inSheet: false },
  heal: { namePt: "Cura", summaryPt: "Estabiliza moribundos, trata venenos, doenças e ferimentos.", inSheet: true },
  hide: { namePt: "Esconder-se", summaryPt: "Permanece oculto aproveitando cobertura ou camuflagem.", inSheet: true },
  intimidate: { namePt: "Intimidar", summaryPt: "Coage adversários ou abala inimigos em combate.", inSheet: true },
  jump: { namePt: "Saltar", summaryPt: "Salta distâncias horizontais ou verticais.", inSheet: true },
  knowledge: { namePt: "Conhecimento", summaryPt: "Conhecimento acadêmico (Arcano, Masmorras, Natureza, Planos, Religião, etc.).", inSheet: true, hasSubskills: true },
  listen: { namePt: "Ouvir", summaryPt: "Detecta ruídos, passos furtivos e conversas distantes.", inSheet: true },
  "move-silently": { namePt: "Furtividade", summaryPt: "Move-se sem produzir ruído audível.", inSheet: true },
  "open-lock": { namePt: "Abrir Fechaduras", summaryPt: "Destranca fechaduras sem a chave usando instrumentos de ladrão.", inSheet: true },
  perform: { namePt: "Atuação", summaryPt: "Apresentações musicais, oratória, dança e música de bardo.", inSheet: false, hasSubskills: true },
  profession: { namePt: "Profissão", summaryPt: "Exerce um ofício prático e gera renda semanal.", inSheet: false, hasSubskills: true },
  ride: { namePt: "Cavalgar", summaryPt: "Controla montarias em viagem e combate montado.", inSheet: true },
  search: { namePt: "Procurar", summaryPt: "Localiza portas secretas, compartimentos e armadilhas.", inSheet: true },
  "sense-motive": { namePt: "Sentir Motivação", summaryPt: "Percebe mentiras, blefes e encantamentos mentais.", inSheet: true },
  "sleight-of-hand": { namePt: "Prestidigitação", summaryPt: "Esconde pequenos objetos, realiza truques manuais e furtos.", inSheet: false },
  "speak-language": { namePt: "Falar Idioma", summaryPt: "Aprende novos idiomas (1 graduação por idioma, sem teste).", inSheet: false, hasSubskills: true },
  spellcraft: { namePt: "Identificar Magia", summaryPt: "Identifica magias em conjuração, pergaminhos, efeitos e auras.", inSheet: true },
  spot: { namePt: "Observar", summaryPt: "Detecta criaturas escondidas, disfarces e detalhes visuais.", inSheet: true },
  survival: { namePt: "Sobrevivência", summaryPt: "Orienta-se em ermos, encontra alimento e segue rastros.", inSheet: false },
  swim: { namePt: "Natação", summaryPt: "Nada em águas calmas ou agitadas (penalidade de armadura dobrada).", inSheet: true, armorCheckMultiplier: 2 },
  tumble: { namePt: "Acrobacia", summaryPt: "Move-se através de áreas ameaçadas sem provocar AoO e reduz dano de queda.", inSheet: true },
  "use-magic-device": { namePt: "Usar Instrumento Mágico", summaryPt: "Ativa varinhas, pergaminhos e itens mágicos fora da própria classe.", inSheet: false },
  "use-rope": { namePt: "Usar Cordas", summaryPt: "Dá nós firmes, amarra prisioneiros e fixa arpéus.", inSheet: false },
};

const ABILITY_MAP: Record<string, SkillEntry["keyAbility"]> = {
  str: "str",
  dex: "dex",
  con: "con",
  int: "int",
  wis: "wis",
  cha: "cha",
  none: "none",
};

export function extractAllSkills(srdDir: string): SkillEntry[] {
  const files = [
    { rel: "basic-rules-and-legal/skills-i.md", splitRe: /^### /m },
    { rel: "basic-rules-and-legal/skills-ii.md", splitRe: /^## /m },
  ];

  const entries: SkillEntry[] = [];

  for (const { rel, splitRe } of files) {
    const md = fs.readFileSync(path.join(srdDir, rel), "utf8");
    const sections = md.split(splitRe).slice(1);
    for (const sec of sections) {
      const lines = sec.trim().split(/\r?\n/);
      const header = lines[0]!.trim();
      const paren = header.match(/\(([^)]+)\)/);
      if (!paren) continue;
      const nameEn = header.replace(/\s*<small>[\s\S]*?<\/small>/i, "").replace(/\s*\([^)]+\)/, "").trim();
      const id = slugify(nameEn);
      if (!SKILL_META_PT[id]) continue;

      const meta = SKILL_META_PT[id]!;
      const attrs = paren[1]!.toLowerCase();
      const abMatch = attrs.match(/\b(str|dex|con|int|wis|cha|none)\b/);
      const keyAbility = ABILITY_MAP[abMatch?.[1] ?? "none"] ?? "none";
      const trainedOnly = attrs.includes("trained only");
      const armorCheckMultiplier: 0 | 1 | 2 =
        meta.armorCheckMultiplier ?? (attrs.includes("armor check penalty") ? 1 : 0);

      const synergyText = sec.match(/\*\*Synergy:\*\*\s*([^\n]+)/i)?.[1]?.trim();
      const bodyEn = lines
        .slice(1)
        .join(" ")
        .replace(/<table[\s\S]*?<\/table>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      const automatedSkills = new Set(["climb", "concentration", "escape-artist", "heal"]);
      const support: SupportLevel = automatedSkills.has(id)
        ? "automated"
        : meta.inSheet
          ? "partial"
          : "reference";

      entries.push(
        SkillEntrySchema.parse({
          id,
          kind: "skill",
          ruleset: COMPENDIUM_RULESET,
          rulesVersion: COMPENDIUM_RULES_VERSION,
          editionScope: "core",
          namePt: meta.namePt,
          nameEn,
          aliases: [nameEn.toLowerCase(), meta.namePt.toLowerCase()],
          tags: [
            "pericia",
            keyAbility,
            ...(trainedOnly ? ["somente-treinada"] : []),
            ...(armorCheckMultiplier > 0 ? ["penalidade-armadura"] : []),
          ],
          source: {
            collection: SRD_UPSTREAM_SOURCE.collection,
            file: rel,
            anchor: id,
            commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
            license: SRD_UPSTREAM_SOURCE.license,
            oglStatus: "open-game-content",
          },
          translation: { status: "reviewed-pt", wave: 1 },
          summaryPt: meta.summaryPt,
          descriptionPt: `${meta.namePt} (${keyAbility.toUpperCase()}${trainedOnly ? "; somente treinada" : ""}${armorCheckMultiplier === 2 ? "; penalidade de armadura dobrada" : armorCheckMultiplier === 1 ? "; sofre penalidade de armadura" : ""}). ${meta.summaryPt}`,
          descriptionEn: bodyEn,
          support,
          supportedModes: meta.inSheet
            ? ["compendium", "sheet", "arena", "story", "mesa"]
            : ["compendium", "mesa"],
          relatedIds: [],
          keyAbility,
          trainedOnly,
          armorCheckMultiplier,
          hasSubskills: Boolean(meta.hasSubskills),
          synergiesPt: synergyText ? [synergyText] : [],
        }),
      );
    }
  }

  return entries.sort((a, b) => a.id.localeCompare(b.id));
}

const CONDITION_PT_MAP: Readonly<
  Record<string, { namePt: string; engineId?: string; summaryPt: string; effectsPt: string[] }>
> = {
  "ability-damaged": { namePt: "Dano de Atributo", summaryPt: "Redução temporária em um valor de atributo.", effectsPt: ["Recalcula modificadores derivados enquanto durar o dano."] },
  "ability-drained": { namePt: "Dreno de Atributo", summaryPt: "Redução permanente em um valor de atributo até restauração mágica.", effectsPt: ["Exige Restauração ou efeito equivalente para recuperar."] },
  blinded: { namePt: "Cego", summaryPt: "−2 na CA, perde bônus de Destreza na CA, 50% de chance de falha e metade do deslocamento.", effectsPt: ["−2 na CA e sem bônus de Destreza", "Oponentes têm camuflagem total (50% de falha)", "−4 em Procurar e perícias de For/Des"] },
  "blown-away": { namePt: "Arremessado pelo Vento", summaryPt: "Empurrado e derrubado por ventos extremos.", effectsPt: ["Derrubado e deslocado pelo vento; pode sofrer dano de concussão."] },
  checked: { namePt: "Detido", summaryPt: "Impedido de avançar contra vento ou força contrária.", effectsPt: ["Não pode avançar contra a direção do vento."] },
  confused: { namePt: "Confuso", summaryPt: "Age aleatoriamente a cada rodada conforme tabela de confusão.", effectsPt: ["Rola d% no início do turno para determinar comportamento."] },
  cowering: { namePt: "Encolhido", summaryPt: "Paralisado de medo: não age, −2 na CA e perde Destreza na CA.", effectsPt: ["Sem ações", "−2 na CA e perde bônus de Destreza na CA"] },
  dazed: { namePt: "Pasmo", engineId: "dazed", summaryPt: "Não pode realizar ações, mas mantém CA normal.", effectsPt: ["Perde ações na rodada", "Sem penalidade na CA"] },
  dazzled: { namePt: "Ofuscado", summaryPt: "−1 nas jogadas de ataque, Procurar e Observar.", effectsPt: ["−1 em ataques, Procurar e Observar."] },
  dead: { namePt: "Morto", engineId: "dead", summaryPt: "PV em −10 ou menos; personagem fora de combate.", effectsPt: ["Sem ações; exige magia de ressurreição."] },
  deafened: { namePt: "Surdo", summaryPt: "−4 na iniciativa, falha em Ouvir e 20% de falha em magias verbais.", effectsPt: ["−4 em iniciativa", "20% de falha ao conjurar magias com componente verbal"] },
  disabled: { namePt: "Incapacitado", engineId: "disabled", summaryPt: "0 PV: apenas 1 ação padrão ou de movimento por turno.", effectsPt: ["Ação extenuante causa 1 ponto de dano e leva a Morrendo."] },
  dying: { namePt: "Morrendo", engineId: "dying", summaryPt: "Entre −1 e −9 PV: inconsciente e perde 1 PV/rodada até estabilizar.", effectsPt: ["Inconsciente", "10% de chance por rodada de estabilizar (ou teste de Cura CD 15)"] },
  "energy-drained": { namePt: "Energia Drenada", summaryPt: "Recebe níveis negativos (−1 em testes/ataques/resistências e −5 PV por nível).", effectsPt: ["−1 em ataques, testes de resistência, perícias e NC por nível negativo."] },
  entangled: { namePt: "Enredado", engineId: "entangled", summaryPt: "Deslocamento pela metade, −2 em ataque, −4 em Destreza e Concentração para conjurar.", effectsPt: ["Metade do deslocamento, sem corrida ou investida", "−2 em ataque e −4 em Destreza", "Concentração CD 15 + nível da magia para conjurar"] },
  exhausted: { namePt: "Exausto", summaryPt: "Metade do deslocamento, −6 em Força e Destreza; sem corrida ou investida.", effectsPt: ["−6 em Força e Destreza", "Metade do deslocamento"] },
  fascinated: { namePt: "Fascinado", summaryPt: "Hipnotizado observando o efeito; −4 em Observar e Ouvir.", effectsPt: ["Permanece imóvel observando até ameaça óbvia."] },
  fatigued: { namePt: "Fatigado", engineId: "fatigued", summaryPt: "−2 em Força e Destreza; não pode correr nem fazer investida.", effectsPt: ["−2 em Força e Destreza", "Sem corrida ou investida"] },
  "flat-footed": { namePt: "Surpreso", engineId: "flat-footed", summaryPt: "Perde bônus de Destreza na CA e não realiza ataques de oportunidade.", effectsPt: ["Sem bônus de Destreza na CA", "Sem ataques de oportunidade (exceto Reflexos em Combate)"] },
  frightened: { namePt: "Amedrontado", engineId: "frightened", summaryPt: "Foge da fonte do medo e sofre −2 em ataques, resistências e perícias.", effectsPt: ["Deve fugir da fonte do medo", "−2 em ataques, resistências e testes"] },
  grappling: { namePt: "Agarrando", engineId: "grappled", summaryPt: "Engajado em agarrar: sem ameaça, perde Destreza contra terceiros e ações limitadas.", effectsPt: ["Sem área de ameaça", "−4 em ataques com arma leve/natural", "Concentração CD 20 + círculo para conjurar"] },
  helpless: { namePt: "Indefeso", engineId: "helpless", summaryPt: "Destreza efetiva 0 (−5), −4 na CA corpo a corpo e vulnerável a golpe de misericórdia.", effectsPt: ["Des 0 (−5 mod.)", "Vulnerável a Golpe de Misericórdia"] },
  incorporeal: { namePt: "Incorpóreo", summaryPt: "Sem corpo físico; imune a ataques não mágicos e 50% de chance contra magia/armas mágicas.", effectsPt: ["Imune a ataques mundanos e manobras físicas de agarrar/derrubar."] },
  invisible: { namePt: "Invisível", summaryPt: "+2 em ataques, ignora Destreza do alvo na CA e 50% de camuflagem total.", effectsPt: ["+2 no ataque contra criaturas que não podem vê-lo", "Alvo perde bônus de Destreza na CA"] },
  "knocked-down": { namePt: "Derrubado pelo Vento", summaryPt: "Lançado ao chão (Caído) ou empurrado no ar.", effectsPt: ["Fica Caído no solo."] },
  nauseated: { namePt: "Enjoado", summaryPt: "Incapaz de atacar, conjurar ou concentrar; apenas 1 ação de movimento por turno.", effectsPt: ["Apenas 1 ação de movimento por turno."] },
  panicked: { namePt: "Em Pânico", engineId: "panicked", summaryPt: "Larga itens nas mãos, foge em velocidade máxima e sofre −2 em testes.", effectsPt: ["Larga objetos segurados e foge", "−2 em resistências e perícias"] },
  paralyzed: { namePt: "Paralisado", engineId: "paralyzed", summaryPt: "Força e Destreza efetivas 0; indefeso e incapaz de ações físicas.", effectsPt: ["Indefeso (For 0, Des 0)", "Não realiza ações físicas"] },
  petrified: { namePt: "Petrificado", summaryPt: "Transformado em pedra; inconsciente e considerado objeto com dureza 8.", effectsPt: ["Inconsciente; peso multiplicado por 10."] },
  pinned: { namePt: "Imobilizado", engineId: "pinned", summaryPt: "Preso no agarrar: imóvel, −4 na CA e perde bônus de Destreza.", effectsPt: ["Imóvel, −4 na CA e sem Destreza contra terceiros."] },
  prone: { namePt: "Caído", engineId: "prone", summaryPt: "−4 em ataques corpo a corpo, −4 na CA corpo a corpo, +4 na CA contra distância.", effectsPt: ["−4 em ataque corpo a corpo (bestas funcionam à distância)", "−4 CA vs. corpo a corpo; +4 CA vs. distância", "Levantar-se é ação de movimento que provoca AoO"] },
  shaken: { namePt: "Abalado", engineId: "shaken", summaryPt: "−2 nas jogadas de ataque, resistências, perícias e testes de atributo.", effectsPt: ["−2 em ataques, resistências, perícias e testes de atributo."] },
  sickened: { namePt: "Adoentado", summaryPt: "−2 nas jogadas de ataque, dano de arma, resistências e perícias.", effectsPt: ["−2 em ataques, dano, resistências e perícias."] },
  stable: { namePt: "Estável", engineId: "stable", summaryPt: "PV negativos mas sem sangramento ativo; ainda inconsciente.", effectsPt: ["Não perde 1 PV/rodada automaticamente."] },
  staggered: { namePt: "Cambaleante", engineId: "staggered", summaryPt: "Limitado a 1 ação de movimento ou 1 ação padrão por turno.", effectsPt: ["Não pode realizar ações de rodada completa."] },
  stunned: { namePt: "Atordoado", summaryPt: "Larga itens segurados, não age, −2 na CA e perde bônus de Destreza na CA.", effectsPt: ["Larga objetos e perde ações", "−2 na CA e perde Destreza na CA"] },
  turned: { namePt: "Expulso", summaryPt: "Morto-vivo foge do clérigo que o expulsou ou fica encolhido se encurralado.", effectsPt: ["Foge do conjurador por 10 rodadas."] },
  unconscious: { namePt: "Inconsciente", engineId: "unconscious", summaryPt: "Nocauteado e indefeso; não pode agir.", effectsPt: ["Indefeso e sem ações."] },
};

export function extractAllConditionsAndRules(srdDir: string): {
  conditions: ConditionEntry[];
  rules: RuleEntry[];
} {
  const file = "basic-rules-and-legal/special-abilities-and-conditions.md";
  const md = fs.readFileSync(path.join(srdDir, file), "utf8");
  const condSection = md.split(/^## Conditions/m)[1] ?? "";
  const condBlocks = extractBoldDescriptionBlocks(condSection);

  const conditions: ConditionEntry[] = [];
  for (const [slug, block] of condBlocks) {
    const id = `condition-${slug}`;
    const pt = CONDITION_PT_MAP[slug];
    const hasEngine = Boolean(pt?.engineId);
    conditions.push(
      ConditionEntrySchema.parse({
        id,
        kind: "condition",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt: pt?.namePt ?? block.title,
        nameEn: block.title,
        aliases: [slug, block.title.toLowerCase(), (pt?.namePt ?? block.title).toLowerCase()].filter(
          (v, i, arr) => arr.indexOf(v) === i,
        ),
        tags: ["condicao", ...(hasEngine ? ["motor-ativo"] : [])],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file,
          anchor: `conditions#${slug}`,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: { status: pt ? "reviewed-pt" : "structured-pt", wave: 1 },
        summaryPt: pt?.summaryPt ?? `Condição SRD 3.5: ${block.title}.`,
        descriptionPt: pt
          ? `${pt.namePt}: ${pt.summaryPt} ${pt.effectsPt.join(" ")}`
          : `${block.title}: condição oficial do SRD 3.5 (consulte o texto OGL completo).`,
        descriptionEn: block.text,
        support: hasEngine ? "automated" : "reference",
        supportedModes: hasEngine
          ? ["compendium", "sheet", "arena", "story", "mesa"]
          : ["compendium", "mesa"],
        ...(pt?.engineId ? { engineConditionId: pt.engineId, effectRef: `condition.${pt.engineId}` } : {}),
        relatedIds: [],
        mechanicalEffectsPt: pt?.effectsPt ?? [block.title],
      }),
    );
  }

  // 33 Special Abilities rules from Special Abilities section
  const rules: RuleEntry[] = [];
  const saSection = md.split(/^## Special Abilities/m)[1]?.split(/^## Conditions/m)[0] ?? "";
  for (const sec of saSection.split(/^### /m).slice(1)) {
    const lines = sec.trim().split(/\r?\n/);
    const titleEn = lines[0]!.trim();
    const slug = slugify(titleEn);
    const bodyEn = lines
      .slice(1)
      .join(" ")
      .replace(/<table[\s\S]*?<\/table>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    rules.push(
      RuleEntrySchema.parse({
        id: `rule-sa-${slug}`,
        kind: "rule",
        category: "special-ability",
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt: SPECIAL_ABILITY_RULE_PT[slug] ?? titleEn,
        nameEn: titleEn,
        aliases: [slug, titleEn.toLowerCase(), (SPECIAL_ABILITY_RULE_PT[slug] ?? titleEn).toLowerCase()].filter(
          (v, i, arr) => arr.indexOf(v) === i,
        ),
        tags: ["regra", "habilidade-especial"],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file,
          anchor: `special-abilities#${slug}`,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: { status: SPECIAL_ABILITY_RULE_PT[slug] ? "structured-pt" : "structured-pt", wave: 2 },
        summaryPt: `Regra SRD 3.5 de habilidade especial: ${SPECIAL_ABILITY_RULE_PT[slug] ?? titleEn}.`,
        descriptionPt: `Verbete oficial do SRD 3.5 para ${SPECIAL_ABILITY_RULE_PT[slug] ?? titleEn}. Consulte o texto integral de regras abaixo para aplicação na mesa.`,
        descriptionEn: bodyEn,
        support: ["damage-reduction", "evasion-and-improved-evasion", "incorporeality", "paralysis", "spell-resistance"].includes(slug)
          ? "partial"
          : "reference",
        supportedModes: ["compendium", "mesa"],
        relatedIds: [],
      }),
    );
  }

  // Verbetes essenciais de regras gerais PT-BR com fórmulas (Combate, Magia, Economia, Exploração)
  for (const coreRule of CORE_RULES_PT) {
    rules.push(
      RuleEntrySchema.parse({
        id: coreRule.id,
        kind: "rule",
        category: coreRule.category,
        ruleset: COMPENDIUM_RULESET,
        rulesVersion: COMPENDIUM_RULES_VERSION,
        editionScope: "core",
        namePt: coreRule.namePt,
        nameEn: coreRule.nameEn,
        aliases: [coreRule.namePt.toLowerCase(), coreRule.nameEn.toLowerCase(), ...coreRule.aliases],
        tags: ["regra", coreRule.category, ...coreRule.tags],
        source: {
          collection: SRD_UPSTREAM_SOURCE.collection,
          file: coreRule.sourceFile,
          anchor: coreRule.anchor,
          commit: SRD_UPSTREAM_SOURCE.pinnedCommit,
          license: SRD_UPSTREAM_SOURCE.license,
          oglStatus: "open-game-content",
        },
        translation: { status: "reviewed-pt", wave: 1 },
        summaryPt: coreRule.summaryPt,
        descriptionPt: coreRule.descriptionPt,
        support: coreRule.support,
        supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
        relatedIds: [],
        formulaPt: coreRule.formulaPt,
        examplePt: coreRule.examplePt,
      }),
    );
  }

  return {
    conditions: conditions.sort((a, b) => a.id.localeCompare(b.id)),
    rules: rules.sort((a, b) => a.id.localeCompare(b.id)),
  };
}

const SPECIAL_ABILITY_RULE_PT: Readonly<Record<string, string>> = {
  "ability-score-loss": "Perda de Atributo",
  antimagic: "Antimagia",
  "blindsight-and-blindsense": "Percepção às Cegas e Sentido às Cegas",
  "breath-weapon": "Arma de Sopro",
  "charm-and-compulsion": "Encantamento e Compulsão",
  "cold-immunity": "Imunidade a Frio",
  "damage-reduction": "Redução de Dano (RD)",
  darkvision: "Visão no Escuro",
  "death-attacks": "Ataques de Morte",
  disease: "Doença",
  "energy-drain-and-negative-levels": "Dreno de Energia e Níveis Negativos",
  etherealness: "Forma Etérea",
  "evasion-and-improved-evasion": "Evasão e Evasão Aprimorada",
  "fast-healing": "Cura Acelerada",
  fear: "Medo",
  "fire-immunity": "Imunidade a Fogo",
  "gaseous-form": "Forma Gasosa",
  "gaze-attacks": "Ataque Visual (Olhar)",
  incorporeality: "Incorporeidade",
  invisibility: "Invisibilidade",
  "level-loss": "Perda de Nível",
  "low-light-vision": "Visão na Penumbra",
  paralysis: "Paralisia",
  poison: "Veneno",
  polymorph: "Metamorfose",
  psionics: "Psiônica",
  rays: "Raios",
  regeneration: "Regeneração",
  "resistance-to-energy": "Resistência a Energia",
  scent: "Faro",
  "spell-resistance": "Resistência à Magia (RM)",
  tremorsense: "Sentido Sísmico",
  "turn-resistance": "Resistência à Expulsão",
};

const CORE_RULES_PT: {
  id: string;
  category: RuleEntry["category"];
  namePt: string;
  nameEn: string;
  aliases: string[];
  tags: string[];
  sourceFile: string;
  anchor: string;
  summaryPt: string;
  descriptionPt: string;
  formulaPt: string;
  examplePt: string;
  support: SupportLevel;
}[] = [
  {
    id: "rule-bonus-stacking",
    category: "character",
    namePt: "Empilhamento de Bônus",
    nameEn: "Stacking Bonuses",
    aliases: ["acumulo de bonus", "bonus stacking"],
    tags: ["bonus", "ca", "atributos"],
    sourceFile: "basic-rules-and-legal/basics-and-ability-scores.md",
    anchor: "stacking",
    summaryPt: "Bônus do mesmo tipo não se acumulam (vale o maior), exceto esquiva, circunstância e sem tipo.",
    descriptionPt:
      "No SRD 3.5, bônus de tipos diferentes somam-se normalmente (ex.: armadura + escudo + natural + deflexão + esquiva na CA). Bônus do mesmo tipo não se acumulam: prevalece apenas o maior valor (ex.: dois Anéis de Proteção +1 e +3 concedem apenas +3 de deflexão). Exceções que acumulam: bônus de esquiva, a maioria dos bônus de circunstância (fontes distintas) e bônus sem tipo.",
    formulaPt: "Total = Σ(maior bônus de cada tipo) + Σ(bônus de esquiva) + Σ(bônus sem tipo)",
    examplePt: "Anel de Proteção +2 (+2 deflexão) + Escudo da Fé (+2 deflexão) = +2 de deflexão (não +4).",
    support: "automated",
  },
  {
    id: "rule-spell-dc",
    category: "magic",
    namePt: "Classe de Dificuldade (CD) de Magias",
    nameEn: "Spell Saving Throw DC",
    aliases: ["cd de magia", "dificuldade de magia", "spell dc"],
    tags: ["magia", "cd", "resistencia"],
    sourceFile: "spells/magic-overview.md",
    anchor: "saving-throw",
    summaryPt: "CD = 10 + círculo da magia + modificador do atributo-chave + talentos (ex.: Foco em Magia).",
    descriptionPt:
      "Sempre que uma magia permite teste de resistência (Fortitude, Reflexos ou Vontade), o alvo rola 1d20 + seu bônus de resistência contra a CD calculada pelo conjurador. Para conjurar uma magia de círculo N, o conjurador precisa de pelo menos 10 + N no atributo-chave.",
    formulaPt: "CD = 10 + Círculo da Magia + Mod. Atributo-Chave + Bônus de Foco em Magia",
    examplePt: "Feiticeiro com Carisma 20 (+5) e Foco em Magia (Evocação, +1) conjurando Bola de Fogo (3º): CD = 10 + 3 + 5 + 1 = 19.",
    support: "automated",
  },
  {
    id: "rule-concentration",
    category: "magic",
    namePt: "Concentração e Conjuração Defensiva",
    nameEn: "Concentration and Casting Defensively",
    aliases: ["conjurar na defensiva", "concentracao"],
    tags: ["magia", "combate", "aoo"],
    sourceFile: "spells/magic-overview.md",
    anchor: "concentration",
    summaryPt: "Conjurar ameaçado provoca AoO; conjurar na defensiva evita AoO com Concentração CD 15 + círculo.",
    descriptionPt:
      "Conjurar em um quadrado ameaçado provoca Ataque de Oportunidade. O conjurador pode declarar Conjuração Defensiva (teste de Concentração CD 15 + nível da magia) para não provocar AoO; em caso de falha, perde a magia. Agarrado, exige Concentração CD 20 + nível da magia (sem componente somático).",
    formulaPt: "Defensiva: CD = 15 + círculo | Agarrado: CD = 20 + círculo | Dano recebido: CD = 10 + dano + círculo",
    examplePt: "Conjurar Bola de Fogo (3º) na defensiva requer Concentração CD 18.",
    support: "automated",
  },
  {
    id: "rule-aoo",
    category: "combat",
    namePt: "Ataques de Oportunidade (AoO)",
    nameEn: "Attacks of Opportunity",
    aliases: ["ataque de oportunidade", "aoo"],
    tags: ["combate", "movimento"],
    sourceFile: "basic-rules-and-legal/combat-i-basics.md",
    anchor: "attacks-of-opportunity",
    summaryPt: "Sair de quadrado ameaçado ou realizar ações distraídas provoca 1 ataque extra gratuito por rodada.",
    descriptionPt:
      "Cada criatura realiza até 1 Ataque de Oportunidade por rodada (ou 1 + mod. Destreza com Reflexos em Combate). Passo de Ajuste (1,5 m) e Retirada evitam AoO ao sair do quadrado inicial.",
    formulaPt: "Limite por rodada = 1 (ou 1 + máx(0, mod. Des) com Reflexos em Combate)",
    examplePt: "Beber poção, disparar arco ou sair de alcance corpo a corpo sem Passo de Ajuste provoca AoO.",
    support: "automated",
  },
  {
    id: "rule-grapple",
    category: "combat",
    namePt: "Agarrar (Manobra de Combate)",
    nameEn: "Grapple",
    aliases: ["agarrar", "manobra agarrar"],
    tags: ["combate", "manobra"],
    sourceFile: "basic-rules-and-legal/combat-ii-movement-modifiers-and-special-actions.md",
    anchor: "grapple",
    summaryPt: "Ataque de toque + teste oposto de Agarrar (BBA + For + mod. tamanho especial).",
    descriptionPt:
      "Iniciar agarrar provoca AoO (salvo Agarrar Aprimorado ou Agarrar Melhorado). Em seguida, faz-se ataque de toque corpo a corpo e teste oposto de Agarrar. Modificador especial de tamanho: ±4 por categoria (Pequeno −4, Médio 0, Grande +4, Enorme +8).",
    formulaPt: "Teste de Agarrar = 1d20 + BBA + Mod. Força + Mod. Tamanho Especial (±4/cat.) + Bônus",
    examplePt: "Guerreiro Médio BBA +6, For 16 (+3) tem +9 em Agarrar; Ogro Grande (+4) tem +4 de tamanho.",
    support: "automated",
  },
  {
    id: "rule-trip",
    category: "combat",
    namePt: "Derrubar (Manobra de Combate)",
    nameEn: "Trip",
    aliases: ["derrubar", "imobilizacao"],
    tags: ["combate", "manobra"],
    sourceFile: "basic-rules-and-legal/combat-ii-movement-modifiers-and-special-actions.md",
    anchor: "trip",
    summaryPt: "Ataque de toque + teste oposto de Força (ou Destreza do defensor) sem BBA; derrubado fica Caído.",
    descriptionPt:
      "Após ataque de toque corpo a corpo, o atacante faz teste de Força contra Força ou Destreza do defensor (mod. tamanho ±4 por categoria; quadrúpedes e anões somam +4 de estabilidade). Lobos aplicam Derrubar gratuitamente ao acertar a mordida.",
    formulaPt: "Teste de Derrubar = 1d20 + Mod. Força (ou Des do defensor) + Mod. Tamanho (±4/cat.) + Estabilidade",
    examplePt: "Lobo (For +1) acerta mordida e tenta Derrubar sem provocar AoO; Anão defensor soma +4 de estabilidade.",
    support: "automated",
  },
  {
    id: "rule-flanking",
    category: "combat",
    namePt: "Flanquear",
    nameEn: "Flanking",
    aliases: ["flanquear", "flanco"],
    tags: ["combate", "posicionamento"],
    sourceFile: "basic-rules-and-legal/combat-ii-movement-modifiers-and-special-actions.md",
    anchor: "flanking",
    summaryPt: "+2 nos ataques corpo a corpo quando um aliado ameaça o oponente pelo lado oposto.",
    descriptionPt:
      "Quando dois aliados ameaçam um mesmo inimigo em lados opostos (linha entre centros atravessa bordas opostas do alvo), ambos recebem +2 nas jogadas de ataque corpo a corpo e Ladinos habilitam Ataque Furtivo.",
    formulaPt: "Ataque corpo a corpo +2 (habilita Ataque Furtivo se alvo vulnerável)",
    examplePt: "Guerreiro ao norte e Ladino ao sul do Orc garantem +2 de flanco a ambos.",
    support: "automated",
  },
  {
    id: "rule-economy-resale",
    category: "economy",
    namePt: "Economia, Moedas e Revenda de Saque",
    nameEn: "Coins and Selling Loot",
    aliases: ["revenda", "moedas", "po pp pc"],
    tags: ["economia", "loja"],
    sourceFile: "basic-rules-and-legal/equipment.md",
    anchor: "selling-loot",
    summaryPt: "1 PL = 10 PO = 100 PP = 1.000 PC; itens comuns vendem por 50% do preço, mercadorias de troca por 100%.",
    descriptionPt:
      "No DVinte todos os valores monetários são contabilizados no servidor em peças de cobre inteiras (1 PO = 100 PC). Pela regra padrão do SRD 3.5, equipamentos e itens mágicos usados são revendidos por metade do preço de mercado; mercadorias de troca (trade goods) mantêm 100% do valor.",
    formulaPt: "1 PO = 10 PP = 100 PC | Revenda padrão = 50% do preço de mercado",
    examplePt: "Uma Espada longa (15 PO = 1.500 PC) revende por 7 PO 5 PP (750 PC).",
    support: "automated",
  },
];
