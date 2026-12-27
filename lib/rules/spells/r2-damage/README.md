# R2 — Módulo Puro de Dano, Energia Negativa em Massa e Coluna de Chamas

> **ESTADO ATUAL — NÃO INTEGRADO EM PRODUÇÃO:**  
> Esta pasta (`lib/rules/spells/r2-damage/`) contém **exclusivamente especificações SRD 3.5, tipos locais, resolvers puros, fixtures sintéticas e testes determinísticos**.  
> Nenhum arquivo compartilhado (`engine.ts`, `effects.ts`, `catalog.ts`, `runtime-contract.ts`, `coverage-matrix.ts`, `canonical-id.ts`, `types.ts`, `p1b-*`, `ActionBar`, stores, APIs ou fichas reais) foi alterado.  
> **Não anunciar** `shatter`, `inflict-*-wounds-mass` ou a correção de divisão de `flame-strike` como disponíveis ao usuário até que o integrador único acople os adaptadores serialmente após o gate de P2 e conclua a homologação QA.

---

## 1. Escopo entregue nesta fatia (6 IDs canônicos)

| ID canônico | `namePt` (shard fixado) | Escola / Descritores | Círculos SRD 3.5 | Selo honesto | Módulo puro |
|---|---|---|---|---|---|
| `shatter` | `Despedaçar` | Evocação `[sonic]` | Brd 2, Blk 2, Clr 2, Caos 2, Destruição 2, Feit/Mago 2 | `reference` | `shatter.ts` |
| `inflict-light-wounds-mass` | `Inflict Light Wounds, Mass` | Necromancia | Clr 5, Destruição 5 | `reference` | `inflict-mass.ts` |
| `inflict-moderate-wounds-mass` | `Inflict Moderate Wounds, Mass` | Necromancia | Clr 6 | `reference` | `inflict-mass.ts` |
| `inflict-serious-wounds-mass` | `Inflict Serious Wounds, Mass` | Necromancia | **Clr 7** *(destaque preparado)* | `reference` | `inflict-mass.ts` |
| `inflict-critical-wounds-mass` | `Inflict Critical Wounds, Mass` | Necromancia | Clr 8 | `reference` | `inflict-mass.ts` |
| `flame-strike` | `Coluna de Chamas` | Evocação `[fire]` | Clr 5, **Drd 4**, Sol 5, Guerra 5 | `automated` *(remediação pendente)* | `flame-strike.ts` |

### Auditoria de discrepância do parser (`spells.json`, commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`)
No shard atual, `inflict-moderate-wounds-mass`, `inflict-serious-wounds-mass` e `inflict-critical-wounds-mass` remetem erroneamente ao `baseSpellId` de toque (`inflict-*-wounds`) e aparecem com `range: special`, `savingThrow: none` e `spellResistance: false`.  
As especificações em `specs.ts` seguem o texto literal do SRD 3.5 (*"This spell functions like mass inflict light wounds, except..."*):
- **Alcance:** Curto (`25 + 5 × floor(NC/2)` pés)
- **Alvos:** 1 criatura/NC, no máximo 30 pés (9 m) entre quaisquer duas (reusando `validateMultiTargetPairwiseSpread` de `p1b-rules.ts`)
- **Duração:** Instantânea
- **Resistência:** Vontade reduz à metade (`will`, `half`) · **RM:** Sim
- **Dano / Cura (energia negativa):** `1d8` (+25), `2d8` (+30), `3d8` (+35), `4d8` (+40)

---

## 2. Invariantes arquiteturais do módulo puro

1. **Zero `Math.random()` e zero rolagem interna:** todas as funções recebem rolagens autoritativas (`R2ProvidedRolls` com `rollSourceId`) e validam tipo de dado, quantidade, faixa `[1..sides]` e d20 `[1..20]`.
2. **Zero eventos antes da resolução:** se faltar qualquer rolagem autoritativa (dano, RM ou TR), o resolver retorna `{ ok: true, status: "needs-rolls", requiredRolls, events: [], shouldSpendSlot: false }`.
3. **Sem motor paralelo / sem mutação de estado:** `state` e `actor` nunca são mutados; os resolvers devolvem um plano determinístico (`outcomes`, `energyAbsorptionDeltas`, `aooContract`, `events`) para o integrador aplicar via primitivas canônicas.
4. **Sem crítico em dano:** nenhuma das 6 magias exige jogada de ataque; `requiresAttackRoll: false` e `allowsCriticalDamage: false`. Em RM (teste de NC), 20/1 natural não é sucesso/falha automática; em TRs (`checks-v3`), 20 natural passa e 1 natural falha automaticamente.
5. **Reuso de P1A/P1B sem alteração:** importa somente leitura `validateMultiTargetPairwiseSpread`, `effectiveSpellResistance`, `activeNegativeLevels` (`p1b-rules.ts`), `hasDeathWardProtection`, `hasSpellImmunityAgainst`, `effectiveEnergyResistanceForType` (`p1a-rules.ts`), `applyReflexDamageWithEvasion` (`checks.ts`), `hasAntimagicSuppressionAt` (`flight.ts`), `canCastSpellInCurrentForm` (`transformation.ts`) e geometria 3D (`terrain.ts`).
6. **Sem inferência por nome ou quebra silenciosa:** `shatter` nunca infere material frágil nem natureza cristalina por `name`/`tokenId`; na ausência de metadados ou suporte a durabilidade, devolve `status: "gm-adjudication"` ou `"partial"` com `applyDestroyMutation: false`.

---

## 3. Tabela exata de integração no dispatcher (pós-P2, integrador único)

Ordem recomendada de acoplamento serial após o gate de **rolagens interativas de saves (P2)** estar publicado em `main`:

| # | Arquivo alvo | Ponto exato / símbolo | O que o integrador deve acoplar a partir de `r2-damage/` |
|---|---|---|---|
| 1 | `lib/rules/spells/canonical-id.ts` | `SPELL_DOMAIN_ALIASES` | Registrar `R2_SPELL_ALIASES` (`despedacar`, `mass-inflict-*-wounds`, `infligir-ferimentos-*-em-massa`, `coluna-de-chamas`), preservando ausência de colisão com perícias. |
| 2 | `lib/rules/spells/catalog.ts` | `SPELLS`, exports | Adicionar `R2_SPELL_IDS` / `R2_CATALOG_SPELL_DEFS` (`shatter` + 4 `inflict-*-wounds-mass`, todos `support: "reference"`). Manter `flame-strike` no catálogo atual. |
| 3 | `lib/rules/spells/effects.ts` | `SpellEffectFamily`, `SPELL_EFFECTS` | (a) Adicionar flag `splitFireDivine?: true` na entrada `flame-strike` (e `shape: "cylinder"`, `heightFeet: 40`); (b) registrar família `shatter` (`kind: "shatter"`) e família `inflict-mass` (`kind: "mass-negative-energy"` com `dice`, `maxCasterBonus`, `spreadFeet: 30`). |
| 4 | `lib/rules/spells/runtime-contract.ts` | `RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS`, `SPELL_RUNTIME_CONTRACT_VERSION` | Incluir `shatter` e os 4 `R2_INFLICT_MASS_IDS` em `RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS` (mantendo selo honesto `"reference"` até homologação integral em todas as superfícies). |
| 5 | `lib/rules/spells/coverage-matrix.ts` | `ALL_SPELL_COVERAGE_MATRIX` | Registrar `R2_PLANNED_COVERAGE_NOTES` e atualizar a nota de `flame-strike` somente após provas reais de divisão fogo/divino e rolagem humana. |
| 6 | `lib/rules/spells/cleric-cure-conversion.ts` *(ou novo módulo irmão)* | `resolveClericInflictConversion` | Expor conversão espontânea clerical para `R2_INFLICT_MASS_IDS` (e single inflict) **estritamente** quando `turnUndeadMode === "rebuke"` e não-Bondoso, sacrificando preparo normal não-domínio/não-Anyspell/não-metamágico de círculo ≥ nativo. |
| 7 | `lib/rules/combat/engine.ts` | `getLegalActions` (~L10832–10955) | (a) `inflict-*-wounds-mass`: reutilizar seleção multi-alvo de P1B + `getInflictMassTargetMenuEligibility` (vivos + mortos-vivos, excluindo mortos/construtos do menu padrão); (b) `shatter`: oferecer criatura explicitamente cristalina em alcance Curto e ação explícita de adjudicação GM para objetos enquanto durabilidade não existir; (c) `flame-strike`: incluir alvos percebidos/ponto de grade e sinalizar aliados no cilindro. |
| 8 | `lib/rules/combat/engine.ts` | `applyAction` (~L13544) e `resolveSpell` (~L6320, ~L7639) | Executar **antes** do resolver R2 os gates canônicos do motor: idempotência `actionId`, snapshot congelado do encontro, `canCastSpellInCurrentForm`, agarrar/Concentração, AoO ou defensiva (`15 + circle`), Campo Antimagia no conjurador e débito exato de preparo/ação (`spendSpell`). Em seguida coletar rolagens autoritativas (ou enfileirar P2 `interactiveRolls`) e chamar `resolveShatterPlan` / `resolveInflictMassPlan` / `resolveFlameStrikePlan`. |
| 9 | `lib/rules/combat/engine.ts` | `hurt()` (~L2107) e commit de `flame-strike` | **Atenção crítica a `Shield Other` e regeneração:** em `flame-strike`, consumir primeiro os `absorptionDeltas` da parcela de fogo (`energyAbsorption`), aplicar `energyBreakdown.totalFinal` em **uma única chamada** de dano (`applyDamage` / `Shield Other`) para evitar arredondamento duplo ou dois eventos de transferência de `Escudo no Outro`, chamar `noteRegenSuppression(state, target, "fire", fireFinal)` **somente** quando `suppressesFireRegeneration === true`, e emitir o único evento `"damage"` com o breakdown fogo + divino. |
| 10 | `lib/rules/interactive-rolls/types.ts` & `combat-runtime.ts` | `RollContinuation` (`spell-area-save`, novos `spell-inflict-mass-save`, `spell-shatter-save`) | Persistir no `RollContinuation` o resultado do **único roll autoritativo** (`rolledDice`, `rawTotal`, `rollSourceId`) e `splitFireDivine: true` para que, ao resolver cada save humano ou por timeout 10s, o motor aplique `applyReflexDamageWithEvasion` -> `splitFlameStrikeDamage` -> `evaluateFlameStrikeEnergyBreakdown` **sem jamais rolar RNG novamente**. |
| 11 | `components/arena/ActionBar.tsx` | Seletor multi-alvo / confirmação AoE | Reutilizar seletor multi-alvo de P1B para `inflict-*-wounds-mass`, exibir alerta visual de fogo amigo em `flame-strike` quando aliados estiverem no cilindro 3 m × 12 m, e exibir rótulo honesto de parcial/GM em `shatter`. |

---

## 4. Provas já entregues vs. provas obrigatórias na integração QA

### Já comprovado nesta fatia pura (`r2-damage.test.ts`, Vitest focal `--maxWorkers=2`)
- Conferência exata dos 6 IDs contra `lib/data/compendium/generated/spells.json` + auditoria explícita das discrepâncias do parser de `inflict-moderate/serious/critical-wounds-mass`.
- Origem/progressão/círculo/CD/NC: Clérigo sintético NC 13 (5º/7º), Druida sintético NC 8 (4º círculo em `flame-strike`, bloqueio de `shatter`/Inflict/5º+, Forma Selvagem com e sem Magia Natural), Clérigo Repreensão NC 13/15/45 (caps +25/+30/+35/+40 e conversão espontânea autorizada vs bloqueada em Clérigo Turn/domínio), Clérigo NC 3, níveis negativos, Anyspell arcano em `shatter`, WIS insuficiente, preparo gasto.
- `shatter`: todos os 3 casos SRD (área 5 pés 1 lb/NC + materiais frágeis + atendido RM/Vontade + não fere criaturas; objeto único 10 lb/NC + mágico + não-sólido + parcial GM quando `durabilityModeled: false`; criatura cristalina cap 10d6 sônico + Fortitude metade inclusive em constructo cristalino + RM/Imunidade à Magia/resistência sônica/Silêncio + bloqueio de criatura não-cristalina + GM adjudication sem inferência por nome).
- `inflict-*-wounds-mass`: reuso de `validateMultiTargetPairwiseSpread` (2D e 3D ≤ 30 pés), alcance Curto, seleção múltipla mista (vivos, mortos-vivos sem sobrecura, construtos imunes, Death Ward/Soulfire, AMF), 1 roll autoritativo compartilhado, 1 evento por alvo, bloqueio de cura arbitrária em aliado vivo, 20/1 natural em Vontade.
- `flame-strike`: 1 roll autoritativo sem duplicação RNG, conservação exata `fire + divine === postSaveTotal` em ímpares/pares, imunidade/Proteção contra Energia (descarrega antes de Resistir)/Resistir/vulnerabilidade aplicados **somente** à metade fogo com metade divina intacta, Evasão (armadura leve vs bloqueada em armadura pesada) e Evasão Aprimorada, RM (sem 20 natural auto-pass) + Imunidade à Magia (Druida 4 ≤ 4º), cilindro 10 pés × 40 pés com altitude 3D e teto baixo, fogo amigo em aliados, alvo furtivo na área vs bloqueio de foco não percebido.
- Segurança: spy provando zero chamadas a `Math.random()`, zero eventos em `needs-rolls`, rejeição de payloads de rolagem inválidos, idempotência/anti-retry por `actionId`, contrato de AoO/Antimagia sem duplicação e imutabilidade profunda de `state`.

### Provas que ainda FALTAM (obrigatórias no QA de integração pós-P2)
1. **Débito real de ação e slot em `engine.ts` (`getLegalActions` + `applyAction`):** provar que ação inválida não consome ação padrão nem `preparedEntry`, que cast legítimo resistido por RM consome exatamente 1 ocorrência (sem fallback legado) e que `combatSnapshot` em andamento não sofre drift ao editar a ficha global.
2. **Fluxo interativo humano de rolagens (P2):** provar em combate real a emissão do pedido de rolagem para o dono do alvo, resolução manual + fallback de 10s, múltiplos alvos em `flame-strike` e `inflict-serious-wounds-mass`, e replay determinístico 100% idêntico.
3. **Persistência PostgreSQL descartável (CAS / idempotência / 2 contas):** provar `expectedRevision` / retry de rede sem dano duplo, persistência de PV/consumo de `Protection from Energy` e projeção de visão/Fog (alvo não percebido atingido por `flame-strike` não vaza nome/posição indevidamente ao jogador).
4. **Navegador real (desktop 1280–1440px e mobile 390px):** fluxo completo Personagens → Grimório/preparo → Arena Local / História → ActionBar → seleção de alvo(s) → rolagem interativa → log de combate → Ficha Viva → recarga/turno sem erros de console.

---

## 5. Limitações conhecidas e itens explicitamente fora desta fatia

- **Durabilidade/quebra de itens em `shatter`:** o motor DVinte não modela PV/dureza/quebra de equipamentos equipados ou objetos de cena. Na integração inicial, `shatter` deve entrar com **selo parcial/consulta**, executando automaticamente criatura cristalina (quando metadado explícito existir) e entregando resolução parcial + adjudicação explícita do Mestre para objetos, sem destruir armas/escudos silenciosamente.
- **Metadado de criatura cristalina:** o catálogo atual de monstros não carrega um campo booleano `crystalline` em todas as fichas; até essa taxonomia existir, criaturas sem metadado explícito caem em adjudicação GM em vez de heurística por nome.
- **Família `Bull's Strength, Mass` e buffs de atributo em massa:** mantidos **fora** desta fatia conforme `docs/plans/magias-r2-dano-energia-negativa.md` — só devem ser iniciados após R2 principal e coordenação do pipeline de bônus/stacking.
