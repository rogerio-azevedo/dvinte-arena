# R2 — Módulo Puro de Dano, Energia Negativa em Massa e Coluna de Chamas

> **ESTADO ATUAL — NÃO INTEGRADO EM PRODUÇÃO:**  
> Esta pasta (`lib/rules/spells/r2-damage/`) contém **exclusivamente especificações SRD 3.5, tipos locais (privados do host vs. DTO redigido), resolvers puros, projeção de segurança, fixtures sintéticas e testes determinísticos**.  
> Nenhum arquivo compartilhado (`engine.ts`, `effects.ts`, `catalog.ts`, `runtime-contract.ts`, `coverage-matrix.ts`, `canonical-id.ts`, `types.ts`, `p1b-*`, `ActionBar`, stores, APIs ou fichas reais) foi alterado.  
> **Plano de integração:** **R2-A (`flame-strike` e `inflict-*-wounds-mass`)** poderão ser integrados serialmente após **P3**; **`shatter`** permanece em **Consulta (`reference`)** até homologação completa — **não registrar** nem anunciar disponibilidade agora.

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

## 2. Invariantes arquiteturais e de segurança (endurecidas pós-revisão)

1. **Coluna de Chamas jamais poupa aliados ou o conjurador:** `collectFlameStrikeCylinderTargets` e `resolveFlameStrikePlan` não possuem flag de exclusão de aliados/self — toda criatura viva/morta-viva/constructo dentro do cilindro 3 m × 12 m sofre o efeito SRD. Para UI/aviso de fogo amigo, existe exclusivamente `previewFlameStrikeCylinderForUi` (somente entidades percebidas; nunca filtra o dano real).
2. **Percepção autoritativa obrigatória + privacidade estrita de objetos + falha fechada sem oráculo:** `perception: R2AuthoritativePerceptionContext` (`verifiedByHost: true`, `viewerActorId === actor.id`, `visionRevision`) é obrigatório nos 3 resolvers. Na seleção direta (`shatter` criatura/objeto, `inflict-mass` `targetIds`, `flame-strike` `focusTargetId`), a percepção é checada **antes** de consultar o estado do alvo; **visibilidade do portador jamais implica visibilidade do objeto** — seleção direta de objeto exige o `objectId` explicitamente em `perception.perceivedObjectIds`, retornando erro genérico (`GENERIC_UNPERCEIVED_TARGET_ERROR` / `GENERIC_UNPERCEIVED_OBJECT_ERROR`) sem nome, ID, posição ou distinção entre oculto e inexistente.
3. **Separação estrita `host-private` vs. `viewer-redacted` (`projection.ts`) e indistinguibilidade de área:** resultados brutos (`R2HostPrivateResolutionResult`), requisitos (`R2HostPrivateRollRequirement`) e eventos (`R2HostPrivatePlannedEvent`) carregam `visibility: "host-private"` e **nunca** devem ser serializados diretamente ao cliente de jogador. Use `hasOnlyHiddenPendingRolls`, `projectR2RollRequirementsForViewer` e `projectR2ResolutionForViewer`:
   - **Indistinguibilidade de área em `shatter`:** qualquer conjuração válida de `area-brittle-objects` consome espaço e ação igualmente (`shouldSpendSlot: true`, `shouldSpendAction: true`), quer haja objetos percebidos, ocultos (com ou sem metadado), fora do raio ou nenhum objeto modelado (`objects: []`). Quando nenhum objeto é visível ao jogador, o DTO de jogador é **bit-a-bit idêntico** (`status: "resolved"`, `shouldSpendSlot: true`, `gmAdjudicationRequired: false`, `objectOutcomes: []`, `events: []`), enquanto o GM recebe privadamente os sinais e eventos de adjudicação (`hiddenFromPlayers: true`).
   - **Contrato interno `pending-host`:** quando `hasOnlyHiddenPendingRolls(res, playerPolicy)` é `true` (projetado internamente como `status: "pending-host"`, `requiredRolls: []`), o orquestrador do host **DEVE resolver esses pedidos exclusivamente ocultos antes de publicar o resultado** — jamais enviar estado de espera, banner ou spinner observável que revele a presença de itens ou alvos desconhecidos.
   - Para `"player"`: omite integralmente alvos e objetos ocultos (inclusive objetos ocultos segurados por criatura visível, seus requisitos via `subjectObjectId`, eventos, `gmHiddenOutcomeCount` e sinais de adjudicação exclusivos de objeto oculto), omite bônus de TR de NPCs inimigos e redige CDs/RM quando `hideDcFromPlayers: true`.
   - Para `"gm"`: mantém visibilidade integral, adjudicações privadas, CDs/RM e `gmHiddenOutcomeCount`.
4. **Origem canônica estrita (zero fallback legado, autoridade só do host):**
   - Conjuração preparada exige `preparedEntries` não vazio, `preparedEntryId` explícito, `spent === false`, `executable === true` e `casterProgressions` correspondente — **nunca** promove fallback legado `actor.spells`.
   - Domínios concedidos (`grantedDomainIds`), autorização de conversão espontânea de Infligir (`spontaneousInflictAuthorized`) e eventuais overrides canônicos de NC (`canonicalCasterLevelOverride`) só são aceitos dentro de `hostOrigin: R2HostVerifiedOriginContext` (`verifiedByHost: true`), nunca no payload do cliente.
5. **Congelamento de plano e fontes de rolagem por ação/revisão (compatível com P2/P3):**
   - `execution: R2ActionExecutionContext` (`actionId`, `stateRevision`, `appliedActionIds`, `consumedRollSourceIds`, `frozenPlan`) é obrigatório.
   - `needs-rolls` emite `frozenPlan: R2FrozenRollPlan` com `fingerprint` determinístico de `(actionId, stateRevision, spellId, casterId, preparedEntryId, cl, dc, geometria/alvos)` e suporte a `boundRollSourceIds` do P2.
   - A retomada bloqueia deriva de revisão (`PLAN_REVISION_MISMATCH`), deriva de alvos/NC/CD/binding (`FROZEN_PLAN_MISMATCH`), `rollSourceId` duplicado na mesma ação (`DUPLICATE_ROLL_SOURCE`), `rollSourceId` já consumido (`ROLL_SOURCE_ALREADY_CONSUMED`) e aplicação dupla (`DUPLICATE_ACTION`), devolvendo `executionReceipt` para commit CAS atômico no host.
6. **Zero `Math.random()`, zero eventos antes da resolução, zero crítico em dano:** todas as rolagens são injetadas e validadas com `rollSourceId`; `needs-rolls` e falhas retornam `events: []` e `shouldSpendSlot: false`.
7. **Sem inferência por nome ou quebra silenciosa em `shatter`:** sem metadado explícito ou durabilidade modelada, devolve `gm-adjudication` ou `partial` com `applyDestroyMutation: false`.

---

## 3. Tabela exata de integração no dispatcher (pós-P2, integrador único)

Ordem recomendada de acoplamento serial após o gate de **rolagens interativas de saves (P2)** estar publicado em `main`:

| # | Arquivo alvo | Ponto exato / símbolo | O que o integrador deve acoplar a partir de `r2-damage/` |
|---|---|---|---|
| 1 | `lib/rules/spells/canonical-id.ts` | `SPELL_DOMAIN_ALIASES` | Registrar `R2_SPELL_ALIASES`, preservando ausência de colisão com perícias. |
| 2 | `lib/rules/spells/catalog.ts` | `SPELLS`, exports | Adicionar `R2_SPELL_IDS` / `R2_CATALOG_SPELL_DEFS` (`shatter` + 4 `inflict-*-wounds-mass`, todos `support: "reference"`). |
| 3 | `lib/rules/spells/effects.ts` | `SpellEffectFamily`, `SPELL_EFFECTS` | (a) Flag `splitFireDivine?: true` + cilindro 10×40 pés em `flame-strike`; (b) registrar famílias `shatter` e `mass-negative-energy`. |
| 4 | `lib/rules/spells/runtime-contract.ts` | `RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS`, `SPELL_RUNTIME_CONTRACT_VERSION` | Incluir `shatter` e `R2_INFLICT_MASS_IDS` mantendo selo honesto `"reference"` até homologação integral. |
| 5 | `lib/rules/spells/coverage-matrix.ts` | `ALL_SPELL_COVERAGE_MATRIX` | Registrar `R2_PLANNED_COVERAGE_NOTES` e atualizar a nota de `flame-strike` somente após QA comprovado. |
| 6 | `lib/rules/spells/cleric-cure-conversion.ts` *(ou irmão)* | `resolveClericInflictConversion` | Conversão espontânea clerical para `R2_INFLICT_MASS_IDS` **somente** quando servidor confirmar `spontaneousInflictAuthorized`, `turnUndeadMode === "rebuke"` e preparo normal não-domínio/não-Anyspell/não-metamágico `>= círculo`. |
| 7 | `lib/rules/combat/engine.ts` | `getLegalActions` (~L10832–10955) | Montar `perception` autoritativa do host, oferecer `inflict-*-wounds-mass` via P1B + `getInflictMassTargetMenuEligibility`, `shatter` (cristalina + ação GM de objeto) e `flame-strike` com `previewFlameStrikeCylinderForUi` para aviso visual de fogo amigo (sem jamais poupar aliados). |
| 8 | `lib/rules/combat/engine.ts` | `applyAction` (~L13544) e `resolveSpell` (~L6320, ~L7639) | Executar antes dos gates canônicos (CAS `stateRevision`, `actionId`, snapshot congelado do encontro, forma, agarrar/Concentração, AoO ou defensiva `15 + circle`, Antimagia, débito exato de preparo/ação), montar `hostOrigin` e `perception` verificados no servidor, persistir `frozenPlan` no `RollContinuation` do P2/P3 e commitar `executionReceipt` atomicamente no CAS. |
| 9 | `lib/rules/combat/engine.ts` | `hurt()` (~L2107) e commit de `flame-strike` | Consumir `absorptionDeltas` apenas da parcela de fogo, aplicar `energyBreakdown.totalFinal` em **uma única chamada** de dano (`applyDamage` / `Shield Other`) para evitar arredondamento duplo ou dois eventos de transferência de `Escudo no Outro`, e chamar `noteRegenSuppression(..., "fire", fireFinal)` apenas quando `suppressesFireRegeneration === true`. |
| 10 | `lib/rules/interactive-rolls/types.ts`, `combat-runtime.ts` & `projection.ts` | `RollContinuation` e projeção por viewer | Guardar `frozenPlan` + `boundRollSourceIds` + roll único autoritativo no `RollContinuation` (preservando P2 saves e P3 rolagens complementares) e projetar saídas com `projectR2RollRequirementsForViewer` / `projectR2ResolutionForViewer` antes de responder ao cliente. |
| 11 | `components/arena/ActionBar.tsx` | Seletor multi-alvo / aviso AoE | Reusar seletor multi-alvo de P1B para `inflict-*-wounds-mass`, exibir alerta de fogo amigo de `previewFlameStrikeCylinderForUi` em `flame-strike` (sem opção de excluir aliados) e rótulo honesto parcial/GM em `shatter`. |

---

## 4. Provas entregues agora vs. limites e provas ainda obrigatórias no QA serial

### Já comprovado nesta fatia pura (`r2-damage.test.ts`, Vitest focal `--maxWorkers=2`)
- Conferência dos 6 IDs contra `spells.json` + auditoria das discrepâncias do parser em `inflict-moderate/serious/critical-wounds-mass`.
- Origem canônica estrita: rejeição de fallback legado `actor.spells`, exigência de `preparedEntryId` executável não gasto, domínios/conversão espontânea/override NC exclusivos via `hostOrigin` (`verifiedByHost: true`), Clérigo NC13 (5º/7º), Druida NC8 (4º em `flame-strike`, bloqueio de `shatter`/Inflict/5º+, Forma Selvagem com/sem Magia Natural), Clérigo Repreensão NC13/15/45 (caps +25/+30/+35/+40), níveis negativos e Anyspell.
- `flame-strike`: impossibilidade de poupar aliados ou o próprio conjurador (mesmo com injeção runtime de `includeAllies: false`), `previewFlameStrikeCylinderForUi` sem revelar ocultos, 1 roll autoritativo sem duplicação RNG, divisão exata fogo/divino, mitigação/imunidade/Proteção/Resistir/vulnerabilidade apenas sobre fogo, Evasão/Aprimorada/armadura pesada/indefeso, RM sem auto-20/1 + Imunidade à Magia, cilindro 3D com teto.
- Percepção obrigatória, indistinguibilidade de área & redação (`projection.ts`): falha fechada sem percepção verificada, erro genérico idêntico para alvo/objeto oculto vs inexistente, privacidade estrita de objetos em `shatter` (portador visível não implica item visível), indistinguibilidade bit-a-bit no DTO de jogador entre área vazia (`objects: []`), objeto oculto sem metadado, objeto oculto modelado completo (resolvido no host antes de publicar via contrato interno `pending-host`/`hasOnlyHiddenPendingRolls`), objeto oculto fora da área e área com objeto realmente percebido (com ou sem oculto acompanhante), incluindo custos uniformes (`shouldSpendSlot: true`) e projeção `"player"` vs `"gm"`.
- Congelamento de plano & anti-replay: fluxo 2 fases com `frozenPlan` + `boundRollSourceIds`, bloqueio de `PLAN_REVISION_MISMATCH`, `FROZEN_PLAN_MISMATCH`, `DUPLICATE_ROLL_SOURCE`, `ROLL_SOURCE_ALREADY_CONSUMED` e `DUPLICATE_ACTION` com `executionReceipt`.
- `shatter` (3 casos + adjudicação GM) e `inflict-*-wounds-mass` (4 IDs, reuso P1B 30 pés 2D/3D, grupo misto, anti-cura arbitrária, 1 evento/alvo, zero `Math.random`, imutabilidade profunda).

### Limites atuais e provas que ainda FALTAM (obrigatórias no QA serial pós-P2)
1. **R2 não está registrado no motor nem na UI:** `catalog.ts`, `effects.ts`, `runtime-contract.ts`, `coverage-matrix.ts`, `engine.ts` e `ActionBar.tsx` seguem inalterados; nada do R2 é conjurável pelo jogador hoje.
2. **Durabilidade/quebra de itens e taxonomia cristalina:** o motor DVinte ainda não modela PV/dureza/quebra de itens equipados nem flag booleana `crystalline` no bestiário completo; `shatter` em objetos ou criaturas sem metadado explícito segue em resolução parcial/adjudicação GM.
3. **Integridade de integração no servidor (a provar no QA):** construção real de `perception` e `hostOrigin` no servidor (nunca aceitos do payload HTTP), débito atômico de ação/slot no snapshot do encontro (`getLegalActions` + `applyAction`), persistência real de `frozenPlan`/`consumedRollSourceIds`/`appliedActionIds` no estado + PostgreSQL descartável com CAS/2 contas/retry, fluxo interativo humano P2/P3 (timeout 10s + replay) e E2E em navegador real (1280–1440px e 390px).
4. **Fora de escopo:** `Bull's Strength, Mass` e família de buffs de atributo em massa continuam adiados para após a integração principal de R2 e coordenação do pipeline de bônus.
