# R2 — Dano, Energia Negativa em Massa e Coluna de Chamas (Integração Runtime R2-A + R2-B)

> **ESTADO ATUAL (`feat/spells-r2-runtime-2612`, base P3+HUD `22d9a191`):**
> - **R2-A (`flame-strike`) e R2-B (`inflict-light/moderate/serious/critical-wounds-mass`)** estão **integrados no runtime real** (motor, efeitos, catálogo, P2/P3 rolagens interativas e RM manual, ingress/projeção, IA e `ActionBar`), com **badges honestos preservados** (`inflict-*-wounds-mass` agora `"partial"`: Arena Online homologada em desktop/mobile com os quatro círculos; outras superfícies aguardam QA completo; `flame-strike` permanece `"automated"` com remediação completa SRD 3.5).
> - **`shatter` (Despedaçar) permanece estritamente em Consulta (`reference-only`, NÃO registrado em `SPELLS`/`SPELL_EFFECTS`)** até a modelagem autoritativa de durabilidade/quebra de objetos no host.
> - **R1** segue aguardando Jornada (intocado).

---

## 1. Escopo do lote (5 IDs no runtime + 1 em módulo puro não registrado)

| ID canônico | `namePt` (shard fixado) | Escola / Descritores | Círculos SRD 3.5 | Selo honesto | Estado runtime |
|---|---|---|---|---|---|
| `flame-strike` | `Coluna de Chamas` | Evocação `[fire]` | Clr 5, **Drd 4**, Sol 5, Guerra 5 | `automated` | **Integrado (R2-A)** |
| `inflict-light-wounds-mass` | `Inflict Light Wounds, Mass` | Necromancia | Clr 5, Destruição 5 | `partial` | **Arena Online homologada (R2-B)** |
| `inflict-moderate-wounds-mass` | `Inflict Moderate Wounds, Mass` | Necromancia | Clr 6 | `partial` | **Arena Online homologada (R2-B)** |
| `inflict-serious-wounds-mass` | `Inflict Serious Wounds, Mass` | Necromancia | **Clr 7** *(destaque preparado)* | `partial` | **Arena Online homologada (R2-B)** |
| `inflict-critical-wounds-mass` | `Inflict Critical Wounds, Mass` | Necromancia | Clr 8 | `partial` | **Arena Online homologada (R2-B)** |
| `shatter` | `Despedaçar` | Evocação `[sonic]` | Brd 2, Blk 2, Clr 2, Caos 2, Destruição 2, Feit/Mago 2 | `reference` | **NÃO registrado (Consulta / módulo puro)** |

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

## 3. Delta exato de arquivos compartilhados integrados (R2-A + R2-B)

| # | Arquivo | Alteração exata |
|---|---|---|
| 1 | `lib/rules/spells/r2-damage/runtime-adapter.ts` *(novo)* | Helper modular de runtime: `collectFlameStrikeRuntimeCylinderVictims` (cilindro 3D 10×40 pés, teto + LoE, sem filtro de aliados/self), `inflictMassSingleTargetEligibilityError`, `resolveAndValidateInflictMassTargets` (reusando `validateMultiTargetPairwiseSpread` de P1B) e `resolveR2MassInflictEffect` (1 roll único, vivos/mortos-vivos/construtos/Death Ward/AMF, P2/P3 saves). |
| 2 | `lib/rules/spells/canonical-id.ts` | Aliases `coluna-de-chamas` e os 4 `inflict-*-wounds-mass` (`shatter` permanece fora). |
| 3 | `lib/rules/spells/catalog.ts` | Registra apenas `R2_INFLICT_MASS_SPELLS` (4 IDs com `support: "partial"`); `shatter` explicitamente excluído. |
| 4 | `lib/rules/spells/effects.ts` | Flags `splitFireDivine`, `cylinderHeightFeet: 40`, `affectsAlliesAndSelf: true` em `flame-strike`; nova família `mass-negative-energy` para os 4 IDs de Infligir em Massa. |
| 5 | `lib/rules/spells/runtime-contract.ts` & `coverage-matrix.ts` | Inclui `R2_INFLICT_MASS_IDS` em `PARTIAL_CATALOG_SPELL_IDS` (selo parcial; Arena Online validada), preserva baseline P0 (75/80), atualiza notas de `flame-strike` e registra `R2_INFLICT_MASS_SPELL_COVERAGE_MATRIX`. |
| 6 | `lib/rules/spells/p1b-rules.ts` | Estende `isP1bMultiTargetSpell` / `getP1bMaxTargets` para incluir os 4 IDs de Infligir em Massa (1 alvo/NC, dispersão 30 pés). |
| 7 | `lib/rules/spells/cleric-cure-conversion.ts`, `lib/rules/types.ts`, `lib/game/build-character.ts` | Ação canônica `convert-cleric-inflict`, flag server-derived `clericInflictConversionEnabled` (`turnUndeadMode === "rebuke"` e não Bondoso) e `resolveClericInflictConversion` (somente preparo normal não-domínio/não-Anyspell/não-metamágico `>= círculo`). |
| 8 | `lib/rules/interactive-rolls/types.ts`, `core.ts`, `spell-resistance-adapter.ts`, `combat-runtime.ts` | `splitFireDivine` em `spell-area-save`, `negativeEnergyHealUndead`/`targetedNoTouch` em `spell-damage-save`, `SpellSrCastMetadata` canônica (`effectiveSpellLevel`, `spellSchool`, `spellAbilityOverride`, `preparedEntryId`, `originProgressionId`, `originListId`, `originKind`, `domainRestricted`, `slotCircle`, `viaAnyspell`, `effectiveMetamagic`) persistida em `PendingSpellSrBatch` e na continuação `spell-resistance-check`, `hasPendingCombatResolution`, `hiddenTargetIds`/`actionId`/`stateRevision`, ledger host-only `settledSpellSrBatchIds`, `detectTamperedCombatActionPayload` (incluindo campos de metadados de cast), RM manual P3 para `flame-strike` (incl. aliados e ponto) e `mass-negative-energy`, sem enfileirar prompt observável para alvos ocultos. |
| 9 | `lib/rules/combat/engine.ts` | `hurtFlameStrikeSplit` (passe único de dano/Escudo no Outro + supressão de regeneração apenas se `fireFinal > 0`), 1 roll único em `flame-strike` + cilindro 3D sem exclusão de aliados/self + conjuração em ponto `destination`, `resolveR2MassInflictEffect`, `convert-cleric-inflict`, `resolveEffectiveSpellForSrBatch` (retomada pós-RM com compat read-only para snapshots legados sem gasto duplo), `checkEnd` aguardando `hasPendingCombatResolution` (evita vitória/derrota/advisory prematuros e trata queda simultânea como `party_lost`, sem segundo evento `end` nem ressurreição), `areCombatActionsIdempotentMatch`/`canonicalCombatActionFingerprint`, guarda `detectTamperedCombatActionPayload` e idempotência por `actionId`. |
| 10 | `app/api/arena/[id]/action/route.ts`, `lib/server/gm-campaign/store.ts`, `lib/server/campaign/input.ts`, `lib/server/arena-payload.ts`, `lib/game/gm-campaign/projection.ts`, `lib/game/gm-campaign/pc-control.ts`, `lib/game/gm-copilot/delegation.ts` | Bloqueio fail-closed de campos forjados de host/percepção/outcome/metadados de cast, contrato estrito de retry por `actionId` na Arena (mesma chave+ator+payload devolve recibo 200 inclusive pós-pending/pós-end; payload ou ator divergente devolve 409; ator de outro jogador devolve 403), redação de inimigos ocultos em `arenaPayload` PvP e PvE, suporte a `convert-cleric-inflict` no schema estrito/PC-control/stealth/delegation e redação de `clericInflictConversionEnabled` em projeções. |
| 11 | `lib/ai/tactics.ts` | Pontuação de `flame-strike` consciente de fogo amigo (apenas inimigos percebidos) e `mass-negative-energy` (vivos inimigos sem Death Ward/construto ou mortos-vivos aliados feridos). |
| 12 | `components/arena/ActionBar.tsx`, `components/ArenaClient.tsx`, `components/arena/useTacticalControls.ts`, `components/MultiplayerArena.tsx` | Exibição de círculo real por preparo (ex.: Druida Nv 4), seletor de espaço preparado exato (Normal vs Domínio) preservado em cliques de token, aviso visual de fogo amigo em `flame-strike` sem controle para poupar aliados, envio de `preparedEntryId` no seletor multi-alvo P1B, correção mobile para alvo único em magias em massa, painel de `Conversão espontânea de infligir` exclusivo para Clérigo de Repreensão e geração de `actionId` estável por intenção/versão na Arena multiplayer. |

---

## 4. Provas entregues agora vs. QA browser serial e limitações honestas

### Comprovado em testes determinísticos focais (`--maxWorkers=2`)
- **Repros externos NO-GO (ambos corrigidos e verdes):**
  - `/tmp/dvinte-r2-druid-sr-repro.mjs`: Druida 8 SAB 20 com `flame-strike` C4 devolve `saveDc: 19`, `saveSpellLevel: 4`, `slotSpent: true` tanto em `sr: 0` quanto após RM manual `sr: 1`.
  - `/tmp/dvinte-r2-friendly-pending-repro.mjs`: último inimigo morre (`-25 PV`) enquanto aliado humano (100 PV) mantém `pending: "save"` com `status: "active"`; após `resolve-roll`, aplica fogo amigo (`hp: 74`) e finaliza exatamente uma vez (`status: "party_won"`).
- **Módulo puro (`r2-damage.test.ts`):** 19/19 testes cobrindo os 6 IDs, privacidade de objetos em `shatter`, indistinguibilidade de área vazia vs oculta, plano congelado e projeções `host-private` vs `viewer-redacted`.
- **Integração runtime real (`r2-runtime-integration.test.tsx` + `arena-action-retry.test.ts`):** 21/21 testes cobrindo:
  - Contrato honesto (`inflict-*-wounds-mass` mantidos `"partial"` após homologação Arena Online; `shatter` estritamente `"reference-only"`/não registrado).
  - **R2-A `flame-strike`:** 1 roll autoritativo, split 50% fogo / 50% divino pós-Reflexos + Evasão + Evasão Aprimorada, imunidade/Proteção/Resistir/vulnerabilidade aplicados só à parcela fogo, passe único de `hurt` para Escudo no Outro (sem duplo arredondamento nem log duplo) e supressão de regeneração só quando `fireFinal > 0`, cilindro 3D 10×40 pés com recorte de teto/LoE, aliados e self jamais poupados, Clérigo NC 13 (normal vs domínio C5) e Druida NC 8 (círculo 4), `Spell Immunity`, P3 RM manual + P2 save humano + timeout 10s + ACL + replay determinístico, e resolução privada de inimigo oculto no cilindro sem espera observável nem vazamento nos DTOs de Campanha, Arena PvP/PvE e Mesa GM.
  - **R2-B `inflict-*-wounds-mass`:** todos os 4 IDs (`1d8+25` a `4d8+40`), multi-alvo P1B com dispersão 30 pés, grupo misto (vivos dano Will metade / morto-vivo aliado cura limitada a `maxHp` / construto / Death Ward / Campo Antimagia), P3 RM manual + P2 Vontade humana com 1 roll único compartilhado, conversão espontânea de infligir restrita exclusivamente a Clérigo de Repreensão (bloqueada em Clérigo de Expulsão, Druida, domínio, círculo inferior e aliado vivo).
  - **Remediação NO-GO #1 (metadados pós-RM):** Druida C4 (`dc: 19`, `spellLevel: 4`), Clérigo normal e domínio C5 (`dc: 21`, `spellLevel: 5`), Anyspell Maior (`arcaneCircle` 3º sobre slot de domínio 6º + SAB), conversão espontânea de Clérigo (círculo nativo da magia convertida, não do slot sacrificado), toque pós-acerto (`Cure` vs morto-vivo com RM sem duplicar ataque nem slot), compatibilidade read-only com snapshot legado sem `effectiveSpellLevel`, redação host-only em `projectInteractiveRollsForViewer` e bloqueio de forja pelo cliente.
  - **Remediação NO-GO #2 (`checkEnd` pós-settlement):** último inimigo morto com save pendente de aliado humano (clique + timeout 10s + reload JSON determinístico), múltiplos humanos pendentes, conjurador solo atingido (sobrevivência → `party_won` vs queda simultânea → `party_lost` sem XP), bloqueio de ações/turnos extras enquanto pendente, exatamente 1 evento `end`, não-ressurreição pós-encerramento e preservação de `endPolicy: "manual-gm"`.
  - **Contrato de retry `actionId` na Arena (`arena-action-retry.test.ts` + `MultiplayerArena.test.tsx`):** mesma chave/ator/payload retorna recibo 200 (inclusive com save pendente ou pós-fim), payload ou ator divergente retorna 409, ator de outro jogador retorna 403, `actionId` em branco retorna 400 e cliente `MultiplayerArena` gera/reutiliza `actionId` estável por intenção/versão.
  - Segurança/Ingress/IA/UI: rejeição de campos forjados (`hostOrigin`, `perception`, `outcome`, `srPreResolvedOutcomes`, `effectiveSpellLevel`, `originKind`), schema estrito `onlineInput`, `resolveCombatActionWithFogBump`, IA consciente de fogo amigo e `ActionBar` desktop/mobile (Ramza Clérigo 13, Summit Druida 8 e Clérigo de Repreensão).
- **Regressão focal verde (25 arquivos / 318 testes):** `r2-damage`, `r2-runtime-integration`, `arena-action-retry`, `p0-runtime-contract`, `p1a-ramza-summit`, `p1b-healing-dispel`, `p2-cloud-ai-spells`, `p2-interactive-rolls`, `p2-manual-rolls-ingress`, `catalog`, `cleric-cure-conversion`, `domain-metamagic`, `metamagic`, `interactive-rolls`, `p3-complementar`, `arena-payload`, `MultiplayerArena`, `ActionBar`, `ClericCureConversionUi`, `SpellCapabilityBadge`, `R0HonestSpellUx`, `AnyspellUi`, `engine`, `gm-hooks`, `tactics`.

### QA em navegador real a executar na integração serial (após merge de P3)
1. **Desktop (1280–1440px) & Mobile (390px) — Ramza sintético (Clérigo 13):**
   - Selecionar `Coluna de Chamas`: validar seletor de slot exato (`Normal · 5º círc.` vs `Domínio · 5º círc.`), aviso visual âmbar de fogo amigo sem qualquer checkbox/botão para excluir aliados, e débito apenas da entrada escolhida.
   - Selecionar `Inflict Serious Wounds, Mass` (7º círculo): marcar 2+ alvos no seletor multi-alvo P1B (`Conjurar (2/13)`), validar feedback visual e ausência total do painel de conversão espontânea de infligir (Clérigo de Expulsão).
2. **Desktop & Mobile — Summit sintético (Druida 8):**
   - Abrir gaveta de magias e confirmar `Coluna de Chamas` listada em `Nv 4` (círculo Druida), conjuração com CD de 4º círculo e bloqueio em Forma Selvagem sem Magia Natural.
3. **Desktop & Mobile — 2 contas (PvP / Mesa GM com PG descartável):**
   - Testar `Coluna de Chamas` com aliado humano + inimigo com RM + inimigo invisível no cilindro: confirmar banner de RM manual (P3) apenas para o alvo visível, banner de Reflexos humano (P2) com timer 10s e ACL, reload sem perda de estado, retry duplicado com mesmo `actionId` sem duplo débito e zero vazamento/espera para o inimigo invisível.
   - Testar Clérigo de Repreensão convertendo slot normal de 7º círculo em `Inflict Serious Wounds, Mass` multi-alvo via gaveta de magias.

### Limitações honestas mantidas
1. **`shatter` continua Consulta (`reference-only`) e NÃO registrado:** aguarda modelagem autoritativa de durabilidade/PV/quebra de itens equipados e objetos no host.
2. **Selos de `inflict-*-wounds-mass` agora `"partial"`**, após Chrome Arena Online 1280/390 dos quatro círculos, dois usuários sintéticos, três alvos, RM/Vontade, roll compartilhado, slot exato (incluindo C5 domínio e C7 duplicata, outro slot intacto), retry e ACL. Arena Local, História, Mesa e MCP aguardam homologação end-to-end; exploração permanece sujeita à Mesa.
3. **Sem promoção de `Bull's Strength, Mass` ou R1:** permanecem fora de escopo nesta integração.
