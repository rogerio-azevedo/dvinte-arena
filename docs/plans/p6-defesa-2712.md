# DVinte — P6-DEFESA: Proteção, Imunidade e Resistência (Camada Pura)

> **Branch / worktree:** `feat/p6-defesa-2712` (`/Users/rogerio/Projetos/dvinte/dvinte-p6-defesa-2712`)  
> **Base publicada:** `origin/main` (`cc23cc42`)  
> **Snapshot SRD local fixado:** `lib/data/compendium/generated/spells.json` (`Revised System Reference Document v3.5`, OGL-1.0a, commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`)  
> **Governança:** `runtimeRegistered = false`, `catalogPromoted = false`, `modifiesSharedPipelineFiles = false`. Nenhum badge alterado, nenhum arquivo compartilhado editado, nenhum push/deploy.

---

## 1. Auditoria das 15 candidatas e seleção de 12 inéditas (corte 8–12)

Cruzamento executado contra `origin/main` (`cc23cc42`), `lib/rules/spells/runtime-contract.ts`, `p1a-catalog.ts`, `p1b-catalog.ts`, `p2-catalog.ts`, `r1-utility`, `r2-damage`, `r4-divine-words`, `p5-resurrection`, `docs/plans/automacao-integral-magias-srd35-inventario.csv` e `lib/data/compendium/generated/spells.json`.

### 1.1 As 12 inéditas selecionadas (`P6_DEFENSE_SPELL_IDS`)

| # | ID canônico | Nome (SRD / shard) | Listas e círculos (SRD local) | Alcance / Duração / Descritores | Mecanismo principal (RD vs RM / Imunidade) | Status atual |
|---:|---|---|---|---|---|---|
| 1 | `protection-from-arrows` | Protection From Arrows | Sor/Wiz 2 | Toque · `1 h/NC` ou descarga · `[]` · Foco sem PO | **RD 10/mágico** exclusiva contra armas à distância não-mágicas (reserva `10/NC`, máx. `100`); não é RM | `reference` (inédita) |
| 2 | `entropic-shield` | Entropic Shield | Clr 1, Luck 1 | Pessoal · `1 min/NC (D)` · `[]` · V/S | **20% chance de falha** (Abjuração) contra ataques à distância com jogada de ataque (flechas, raios, toque à distância) | `reference` (inédita) |
| 3 | `protection-from-chaos` | Protection From Chaos | Clr 1, Law 1, Pal 1, Sor/Wiz 1 | Toque · `1 min/NC (D)` · `[lawful]` · V/S/M/DF (0 PO) | `+2 deflexão` CA / `+2 resistência` TR vs Caóticos + supressão controle mental + barreira invocadas Caóticas (RM na função 3) | `reference` (inédita) |
| 4 | `protection-from-good` | Protection From Good | Clr 1, Evil 1, Sor/Wiz 1 | Toque · `1 min/NC (D)` · `[evil]` · V/S/M/DF (0 PO) | `+2 deflexão` CA / `+2 resistência` TR vs Bons + supressão controle mental + barreira invocadas Boas (RM na função 3) | `reference` (inédita) |
| 5 | `protection-from-law` | Protection From Law | Chaos 1, Clr 1, Sor/Wiz 1 | Toque · `1 min/NC (D)` · `[chaotic]` · V/S/M/DF (0 PO) | `+2 deflexão` CA / `+2 resistência` TR vs Leais + supressão controle mental + barreira invocadas Leais (RM na função 3) | `reference` (inédita) |
| 6 | `magic-circle-against-chaos` | Magic Circle Against Chaos | Clr 3, Law 3, Pal 3, Sor/Wiz 3 | Toque / Emanação 10 pés · `10 min/NC` · `[lawful]` · 0 PO | Aura externa equivalente a `protection-from-chaos` + barra entrada de invocadas (RM na função 3); modo `inward` bloqueado | `reference` (inédita) |
| 7 | `magic-circle-against-good` | Magic Circle Against Good | Clr 3, Evil 3, Sor/Wiz 3, Assn 3 | Toque / Emanação 10 pés · `10 min/NC` · `[evil]` · 0 PO | Aura externa equivalente a `protection-from-good` + barra entrada de invocadas (RM na função 3); modo `inward` bloqueado | `reference` (inédita) |
| 8 | `magic-circle-against-law` | Magic Circle Against Law | Chaos 3, Clr 3, Sor/Wiz 3 | Toque / Emanação 10 pés · `10 min/NC` · `[chaotic]` · 0 PO | Aura externa equivalente a `protection-from-law` + barra entrada de invocadas (RM na função 3); modo `inward` bloqueado | `reference` (inédita) |
| 9 | `spell-immunity-greater` | Spell Immunity, Greater | Clr 8 | Toque · `10 min/NC` · `[]` · V/S/DF | **RM imbatível** contra `floor(NC/4)` magias nomeadas `<= 8º` círculo com `RM: Sim` (magia/SLA/item-SLA; exclui `Su`/`Ex`); exclusão mútua com `spell-immunity` | `reference` (inédita) |
| 10 | `mind-blank` | Mente em Branco | Protection 8, Sor/Wiz 8 | Curto (`25 + 5×floor(NC/2)` pés) · `24 h` fixas · `[]` · V/S | **Imunidade real** (ignora RM) a `[mind-affecting]`, coleta de informação por adivinhação, vidência (direcionada falha; área oculta o alvo) e `wish`/`miracle`/`limited-wish` mental/info | `reference` (inédita) |
| 11 | `globe-of-invulnerability-lesser` | Globo de Invulnerabilidade Menor | Sor/Wiz 4 | Fixo 10 pés / Esfera imóvel 10 pés · `1 rod/NC (D)` · `[]` · V/S/M (0 PO) | **Exclusão real** (ignora RM) de magias/SLAs/itens `<= 3º` círculo (nível da classe + Elevar Magia; suprime sem dissipar; permite lançar para fora/através; pré-existentes intactas) | `reference` (inédita) |
| 12 | `globe-of-invulnerability` | Globo de Invulnerabilidade | Sor/Wiz 6 | Fixo 10 pés / Esfera imóvel 10 pés* · `1 rod/NC (D)`* · `[]` · V/S/M (0 PO)* | **Exclusão real** (ignora RM) de magias/SLAs/itens `<= 4º` círculo; mesmo contrato de `lesser` (*deriva de parser em `spells.json` corrigida pela regra SRD literal) | `reference` (inédita) |

### 1.2 As 3 candidatas auditadas e excluídas explicitamente

| ID | Categoria de exclusão | Evidência SRD / código |
|---|---|---|
| `spell-immunity` | **Duplicata de P1A** | Já registrada em `P1A_SPELL_IDS`, `SPELL_EFFECTS`, `lib/rules/spells/p1a-rules.ts`, verificada como `partial` na 3ª coorte. P6-DEFESA não a duplica e modela apenas `spell-immunity-greater` com exclusão mútua explícita (`supersedesActiveSpellIds: ["spell-immunity", "spell-immunity-greater"]`). |
| `protection-from-spells` | **Custo obrigatório bloqueado** | SRD exige **Material de 500 PO** (diamante triturado sobre os alvos) **+ Foco de 1.000 PO por criatura protegida** (cada sujeito precisa portar a gema durante toda a duração). Bloqueada sob a mesma política fail-closed de `stoneskin` (250 PO), `shield-other` (2×50 PO), `restoration` (100 PO), `restoration-greater` (500 XP) e `true-seeing` (250 PO). |
| `endure-elements` | **Fora do corte 8–12 (ambiental/Jornada)** | 13ª candidata elegível, sem custo em PO (`Toque`, `24 h`), porém o SRD 3.5 limita seu efeito estritamente a conforto ambiental em temperaturas entre `−50 °F` e `140 °F` sem teste de Fortitude, declarando que **não reduz dano de fogo/frio** nem protege contra perigos de combate. Fica reservada à fatia de clima/Jornada, preservando P6-DEFESA em exatamente 12 magias táticas de proteção, imunidade e resistência. |

---

## 2. Regras SRD 3.5 verificadas e invariantes implementadas (`lib/rules/spells/p6-defenses/`)

### 2.1 Escopo de arquivos criados exclusivamente nesta fatia

- `lib/rules/spells/p6-defenses/types.ts` — contratos puros, tri-state (`TriState`), blocos de estado ausente (`P6MissingStateBlock`) e adjudicação (`P6AdjudicationRequiredOutcome`).
- `lib/rules/spells/p6-defenses/specs.ts` — especificações verificadas das 12 magias (`P6_DEFENSE_SPECS`), aliases locais e auditoria das 3 exclusões (`P6_DEFENSE_EXCLUDED_CANDIDATES`).
- `lib/rules/spells/p6-defenses/shared.ts` — alcance/duração/metamagia, decomposição de alinhamento, distância 3D discreta e `validateP6DefenseCastEligibility` (incluindo restrição de descritor para Clérigo e Divindade).
- `lib/rules/spells/p6-defenses/ranged-defenses.ts` — `protection-from-arrows` e `entropic-shield`.
- `lib/rules/spells/p6-defenses/alignment-wards.ts` — `protection-from-{chaos,good,law}` e `magic-circle-against-{chaos,good,law}`.
- `lib/rules/spells/p6-defenses/spell-immunity-greater.ts` — `spell-immunity-greater`.
- `lib/rules/spells/p6-defenses/mind-blank.ts` — `mind-blank`.
- `lib/rules/spells/p6-defenses/globes.ts` — `globe-of-invulnerability-lesser` e `globe-of-invulnerability`.
- `lib/rules/spells/p6-defenses/adapter-contract.ts` — `P6_DEFENSE_INTEGRATION_STATUS`, `P6_DEFENSE_PIPELINE_RACCORD` e despachante puro `dispatchP6DefenseCommand`.
- `lib/rules/spells/p6-defenses/index.ts` — barrel público da fatia.
- `lib/rules/spells/p6-defenses/p6-defenses.test.ts` — suíte unitária e de invariantes SRD contra o shard real.
- `docs/plans/p6-defesa-2712.md` — este documento.

### 2.2 Distinções críticas SRD 3.5 (RD vs RM, elegibilidade, fonte/stacking e imunidade real)

1. **RD vs RM vs Chance de Falha vs Imunidade Real:**
   - `protection-from-arrows` concede **RD 10/mágico** (não RM), apenas contra armas à distância não-mágicas (`attackKind === "ranged-weapon"` e `isMagicalWeapon === false`). Raios, toques à distância, magias, corpo a corpo e flechas/arcos mágicos não reduzem dano nem drenam a reserva; não concede bypass de RD/mágico nos ataques próprios (`grantsDrBypassOnOwnAttacks: false`).
   - `entropic-shield` concede **20% de chance de falha** como **Abjuração** (não Ilusão): aplica-se a flechas, raios e toques à distância com jogada de ataque; não afeta corpo a corpo nem efeitos sem jogada de ataque (`magic-missile`, `fireball`). **Não é anulada por Visão da Verdade, Ver o Invisível ou Visão às Cegas** (diferente de `blur`/`displacement`).
   - `protection-from-*` / `magic-circle-against-*`: Funções 1 (`+2 deflexão` CA / `+2 resistência` TR vs polo oposto) e 2 (supressão de charme/compulsão de controle contínuo e bloqueio de nova possessão, independente de tendência) **ignoram a RM do inimigo**; já a Função 3 (barreira física contra criaturas invocadas) **sujeita-se à RM** da criatura invocada (exige teste autoritativo de NC quando `SR > 0`).
   - `spell-immunity-greater`: concede **RM imbatível** apenas para magias nomeadas `<= 8º` círculo com `RM: Sim` (cobrindo `spell`, `innate-sla` e `magic-item-sla`, jamais `Su`/`Ex` ou escolas/domínios/grupos).
   - `mind-blank`: **imunidade real** (ignora RM) contra `[mind-affecting]` e coleta de informação por adivinhação, distinguindo vidência direcionada (`foiled-scrying-targeted`) de vidência de área (`area-scrying-works-subject-undetected`), e frustrando `wish`/`miracle`/`limited-wish` apenas em usos mentais/informativos.
   - `globe-of-invulnerability-lesser` / `globe-of-invulnerability`: **exclusão espacial real** (ignora RM, bloqueando inclusive `RM: Não` como `acid-arrow` e `solid-fog`) em esfera **imóvel** de 10 pés para efeitos `<= 3º` / `<= 4º` círculo na classe do conjurador (apenas `Heighten Spell` eleva o círculo avaliado; metamagia comum de espaço maior não fura o globo!). Suprime sem dissipar, permite conjurar para fora/através, preserva magias já ativas antes do globo e aceita `dispel-magic` **direcionado** bloqueando `dispel-magic` **em área**.

2. **Fonte e Stacking:**
   - **RD (`protection-from-arrows`):** sobrepõe sem acumular com outras RDs; se outra RD permanente for maior ou empatar (`>= spellCap`), ela vence e preserva intacta a reserva finita da magia. Estender Magia dobra apenas a duração temporal, nunca o pool (`10/NC`, máx. `100`).
   - **Chance de falha (`entropic-shield`):** sobrepõe sem acumular (`stacked: false`) com `blur` (20%), `displacement` (50%), névoa e invisibilidade; se Visão da Verdade derrubar `displacement`, `entropic-shield` continua garantindo `20%`.
   - **Deflexão / Resistência (`protection-from-*` / `magic-circle-against-*`):** nunca acumula entre si, com `protection-from-evil` / `magic-circle-against-evil`, nem com Anel de Proteção / Manto de Resistência / Escudo da Fé (`delta = max(0, 2 - existing)`).
   - **Imunidade à Magia (`spell-immunity-greater`):** exclusão mútua estrita (`supersedesActiveSpellIds: ["spell-immunity", "spell-immunity-greater"]`) — no máximo 1 ativa por criatura.
   - **Globos sobrepostos (`lesser` + normal):** prevalece o maior teto aplicável (`4`), jamais somando tetos (`3 + 4 = 7` proibido).

---

## 3. Casos bloqueados explicitamente por estado inexistente e fronteiras GM

Nenhum resolver adivinha estado ausente. Os casos abaixo devolvem explicitamente `status: "blocked-missing-state"` (com `missingStateKeys`) ou `status: "adjudication-required"`:

| Magia / Família | Caso bloqueado / adjudicado | Motivo / estado inexistente no runtime atual |
|---|---|---|
| `protection-from-chaos/good/law` & `magic-circle-against-*` | Clérigo/domínio sem `casterAlignment` ou `deityAlignment` (`"unknown"`) | Impossível validar proibição SRD de descritor oposto sem tendência conhecida. |
| `protection-from-arrows` | `attackKind: "unknown"`, `isMagicalWeapon: "unknown"`, ou `otherActiveDrs[].bypassedByThisHit: "unknown"` | Impossível aplicar RD 10/mágico à distância sem arriscar dreno falso da reserva. |
| `entropic-shield` | `attackDistanceKind: "unknown"` ou `requiresAttackRoll: "unknown"` | Impossível distinguir ataque à distância com jogada de ataque de corpo a corpo / autoacerto. |
| `magic-circle-against-chaos/good/law` | **`circleMode: "inward"` (armadilha de Planar Binding)** | Runtime não modela janela de 1 rodada de calling, integridade do círculo de prata, diagrama (`Identificar Magia CD 20`), teste diário de RM nem `dimensional-anchor`. |
| `protection-from-*` & `magic-circle-against-*` | `attackerAlignment` ausente; distância/LoE ausente em emanação; `effectKind: "unknown"` ou `alreadyPossessingBeforeWardCast: "unknown"`; `attackerOriginKind: "unknown"`, `attackerSpellResistance: "unknown"` ou `casterSrCheckTotal` ausente quando `SR > 0` | Runtime atual não garante tendência/subtipos em todos os combatentes, nem distingue `summoned` vs `called`, possessão prévia/nova ou rolagem de RM da barreira física. |
| `spell-immunity-greater` | `incomingProvenance: "unknown"`, `incomingSpellId` ausente ou `incomingAllowsSpellResistance: "unknown"` | Runtime ainda não rotula universalmente `spell` vs `innate-sla` vs `magic-item-sla` vs `Su`/`Ex`. |
| `mind-blank` | `isMindAffecting: "unknown"`, `divinationKind: "unknown"`, ou `wish`/`miracle`/`limited-wish` sem `wishOrMiracleIntent` | Runtime não modela ainda pipeline completo de adivinhação/vidência (P5) nem intenção estruturada de `wish`/`miracle`. |
| `mind-blank` | `divinationKind: "sensory-pierce-concealment"` (`see-invisibility` / `true-seeing`) | Retorna **`adjudication-required`**: divergência clássica SRD/FAQ 3.5 sobre visão mágica de invisibilidade sob Mente em Branco exige ruling explícito do Mestre. |
| `globe-of-invulnerability` / `lesser` | Posição 3D/contenção ausente, `incomingProvenance: "unknown"`, `casterClassSpellLevel` ausente, `alreadyInEffectWhenGlobeCast: "unknown"` sem `incomingCastSequence`, ou `dispelAttempt.mode: "unknown"` | Runtime ainda não persiste zonas imóveis de globo com `castSequence`, círculo de classe separado de espaço metamágico nem modo direcionado vs área de dispel sobre zonas de globo. |

---

## 4. Raccord de Adapter no Pipeline Comum (para integração serial futura — NÃO aplicado nesta fatia)

Todos os pontos abaixo são documentados para o integrador serial pós-revisão; **nenhum arquivo abaixo foi tocado neste lote**:

1. **`lib/rules/types.ts`:**
   - Estender `ActiveEffect.damageReductionEffect` com `scope?: "all" | "ranged-weapons-only"`.
   - Adicionar `ActiveEffect.rangedAttackRollMissChancePercent?: 20` (distinto de `concealmentPercent` / `illusionConcealment`).
   - Generalizar `protectionFromEvil` e `magicCircleAgainstEvilRadiusFeet` para `alignmentWard?: { pole: "chaos" | "evil" | "good" | "law"; radiusFeet: 0 | 10; brokenAgainstActorIds?: string[] }`, mantendo retrocompatibilidade de saves antigos.
   - Adicionar `ActiveEffect.spellImmunityMaxCircle?: 4 | 8`, `ActiveEffect.grantsMindBlank?: boolean`.
   - Estender `CombatZoneKind` com `"globe-of-invulnerability-lesser" | "globe-of-invulnerability"` e campos opcionais `maxExcludedSpellLevel?: 3 | 4`, `castSequence?: number`, `immobile?: boolean`.
   - Em `Combatant` / eventos de ataque: suportar `summonedOrigin?: "summoned" | "called" | "native"`, `alignmentSubtypes?: AlignmentDescriptor[]` e proveniência de habilidade (`spell` | `innate-sla` | `magic-item-sla` | `supernatural` | `extraordinary`).

2. **`lib/rules/spells/canonical-id.ts` & `lib/rules/spells/catalog.ts` & `lib/rules/spells/effects.ts`:**
   - Registrar aliases PT/EN de `P6_DEFENSE_ALIASES` em `canonical-id.ts`.
   - Registrar os 12 `SpellDef` em catálogo dedicado (análogo a `p1a-catalog.ts`) e efeitos declarativos em `effects.ts` somente quando o adapter real estiver ligado e testado E2E.
   - Manter `protection-from-spells` explicitamente em `spellMandatoryResourceBlockReason` (`runtime-contract.ts`) caso venha a receber handler antes do suporte a consumo de gemas/foco (500 PO + 1.000 PO/alvo).

3. **`lib/rules/combat/engine.ts`:**
   - **RD à distância:** no cálculo de RD por ataque, passar `attackKind` e `isMagicalWeapon` para `evaluateProtectionFromArrowsHit` antes de chamar `consumeActiveEffectDrAbsorption`.
   - **Chance de falha:** no cálculo de ataque à distância com jogada de ataque, consultar `evaluateEntropicShieldAttack` junto ao `computeConcealment` (`p2-rules.ts`).
   - **Imunidade à Magia Maior:** ampliar a guarda atual (`spell.id !== "spell-immunity"`, linha 7585) para aceitar `spell-immunity-greater`, delegar validação a `validateGreaterSpellImmunitySelection`, remover efeitos anteriores de `spell-immunity` **e** `spell-immunity-greater` no alvo (exclusão mútua) e consultar `evaluateGreaterSpellImmunityEffect` antes da RM.
   - **Mente em Branco:** consultar `evaluateMindBlankEffect` antes de RM/TR para efeitos `[mind-affecting]` e no futuro hook P5 de adivinhação/vidência.
   - **Globos de Invulnerabilidade:** criar zona imóvel na posição de conjuração com `castSequence` monotônico; no despacho de magias/SLAs direcionadas e em área, consultar `evaluateGlobeEffect` antes de RM/TR/dano (preservando efeitos pré-existentes, conjuração para fora/através e modo targeted vs area em `p1b-combat.ts`).

4. **`lib/rules/stat-breakdowns.ts` & `lib/rules/spells/p2-rules.ts`:**
   - Generalizar `findActiveMagicCircleAgainstEvil` / `magicCircleEvilBonusForCombatant` (corrigindo também LoE, Antimagic Field e ausência de inferência silenciosa de alinhamento em `undead`) para usar `evaluateAlignmentWardBonuses` nos 4 polos.
   - Generalizar `hasProtectionFromEvilMentalSuppression` (`p2-rules.ts`) para consultar `evaluateAlignmentWardMentalControl` nos 4 polos e atualizar `isImmuneToMindAffecting` para considerar `grantsMindBlank`.

5. **`lib/rules/effective-sheet.ts` & `lib/rules/spells/runtime-contract.ts` & `scripts/compendium/parsers/spells.ts`:**
   - Exibir na Ficha Viva escopo `à distância` de `protection-from-arrows`, `20% à distância (abjuração)` de `entropic-shield`, os 4 polos de Proteção/Círculo, `spell-immunity-greater` (<= 8º), `mind-blank` e zona de Globo ativa.
   - Corrigir `scripts/compendium/parsers/spells.ts` para resolver herança de `globe-of-invulnerability` a partir de `globe-of-invulnerability-lesser` (eliminando `range: special` / `duration: special` / `material: false` no shard gerado).
   - Manter selos em `reference` em `runtime-contract.ts` / `coverage-matrix.ts` até conclusão de QA real (Arena Online/Local, Story/GM/MCP conforme superfície) — **sem promover badge por mera existência de módulo puro**.

---

## 5. Lacunas residuais e próximos passos

1. **Parser local de `globe-of-invulnerability`:** `lib/data/compendium/generated/spells.json` registra `range: special`, `targeting: target`, `duration: special` e `material: false`; já mitigado na camada pura (`P6_DEFENSE_SPECS`) e registrado no raccord acima para correção no parser global.
2. **Modo `inward` de Círculo Mágico:** permanece bloqueado até existência de subsistema de Planar Binding / criatura chamada / diagrama CD 20 / integridade do círculo / Âncora Dimensional.
3. **Neutralidade de invocadas no eixo (SRD literal vs simetria com Proteção contra o Mal):** `protection-from-chaos/good/law` no SRD literal mencionam apenas criaturas invocadas do polo oposto (`chaotic`/`good`/`lawful`), diferindo da redação "nongood" de `protection-from-evil`. A camada pura aplica o texto literal e devolve código explícito (`summoned-alignment-neutral-literal-srd`) para eventual ruling de mesa.
4. **Visão mágica vs Mente em Branco:** `see-invisibility` / `true-seeing` retornam `adjudication-required` explicitamente até definição de política de mesa.
5. **Fora do lote (cobertura futura):** `protection-from-spells` aguarda motor de componentes materiais/focos caros (`500 PO` + `1.000 PO`/alvo); `endure-elements` aguarda subsistema de temperatura/clima na Jornada/Exploração.
