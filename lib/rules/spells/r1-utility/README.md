# R1 — Magias Utilitárias e de Exploração SRD 3.5 (Camada Pura)

> **Estado:** módulos puros (`r1-utility-pure-v2`) + especificações SRD verificadas + testes unitários/contrato prontos.  
> **Não publicado / não registrado no motor:** `R1_INTEGRATION_STATUS.runtimeRegistered === false` e `catalogPromoted === false`.  
> **Snapshot SRD fixado:** `Revised System Reference Document v3.5` (`OGL-1.0a`, `srd-3.5-v1`), commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`, verificado contra `lib/data/compendium/generated/spells.json`.

## 1. Escopo desta fatia

### Prioridade Ramza / Summit (3 IDs efetivos preparados)
1. **`detect-magic` (Detectar Magia — Clérigo 0 / Druida 0)** — `detect-magic.ts`
   - Cone de 60 pés (fixo), Concentração até `1 min./NC` (D) (`780s` NC 13 / `480s` NC 8), V/S.
   - Progressão estrita por rodadas consecutivas (mínimo `6s` por avanço de rodada):
     - **1ª rodada:** apenas presença ou ausência (`hasMagicalAuras`).
     - **2ª rodada:** número de auras e potência da mais forte (`dim < faint < moderate < strong < overwhelming`).
     - **3ª rodada (snapshot congelado):** congela `snapshotId`, `stateVersion`, `contextVersion`, `hostRevision`, `sliceFingerprint`, posição, direção, relógio, candidatos, ordem, `auraHandle`s (`aura-1`, ...) e `requestId`s vinculados ao `castId`.
   - `resolve-round3-rolls` resolve exclusivamente contra o snapshot congelado: recusa alteração de posição, giro, tempo narrativo, reordenação/mutação de candidatos ou outcomes não selados/reutilizados, avança `stateVersion` (CAS) a cada resolução válida, impede dupla resolução e emite eventos `player` + `gm-only` sempre com `slotCostDelta: 0`.
   - **Projeção selada e anti-vazamento:** exige fatia construída via `createServerAuthorizedDetectMagicSlice` (Symbol privado não serializável em JSON — marcador `projectionOrigin` plano do cliente é recusado), exclui `fog-unexplored` / `inaccessible-inventory` / `gm-secret-concealed` de `playerView` e isola `gmPrivateAudit`.

2. **`read-magic` (Ler Magias — Clérigo 0 / Druida 0)** — `read-magic.ts`
   - Alcance Pessoal, `10 min./NC` (`7800s` NC 13 / `4800s` NC 8), V/S e **Foco obrigatório (`F`: prisma de cristal límpido ou mineral)**.
   - Exige inscrição selada via `createServerAuthorizedInscription` (impede spoof de `accessAuthorized`), respeita `250 palavras/min.`, registra familiaridade pessoal somente para `(casterId, inscriptionId)`.
   - Glifo de Proteção (`CD 13`), Glifo Maior (`CD 16`) e Símbolos (`CD 10 + círculo`) exigem Spellcraft treinado + rolagem autoritativa selada (sem 20/1 automático, uso único e bloqueio de dupla resolução no mesmo cast).
   - **Invariantes imutáveis (`READ_MAGIC_INVARIANTS`):** `grantsLearnedSpell: false`, `grantsSpellbookCopy: false`, `grantsAnyspellEligibility: false`, `substitutesSpellcraft: false`, `grantsScrollUseAuthorization: false`.
   - Runa desconhecida sem confirmação retorna `interaction-required` (`slotCostDelta: 0`); falta de objeto/inscrição ou pergaminho amaldiçoado retorna `gm-adjudication-required` sem vazar maldição na `playerView`.

3. **`purify-food-and-drink` (Purificar Alimentos e Bebidas — Clérigo 0 / Druida 0)** — `purify-food-and-drink.ts`
   - Alcance **fixo 10 pés (3 m)** (não escala com NC), Instantânea, até `1 pé cúbico/NC` (`13 cu. ft.` NC 13 ≈ `104 gal`; `8 cu. ft.` NC 8 ≈ `64 gal`), V/S.
   - Semântica SRD `(object)` para **Vontade anula (objeto)** e **RM: Sim (objeto)**:
     - **20 natural = sucesso automático e 1 natural = falha automática SOMENTE no TR de Vontade (`kind: "save"`)**, jamais na RM (`kind: "spell-resistance"`).
     - Continuação com `slotCostDelta: 0` exige `continuationLedger` selado via `createAuthoritativeSlotDebitLedger` (rejeita flag `isRollContinuation: true` isolada, ledger de outro `castId`, outcomes reutilizados ou cast já finalizado).
   - **Exclusões absolutas (`slotCostDelta: 0`):** criaturas de qualquer tipo (não cura PV nem neutraliza veneno), poções mágicas e objetos não-alimentares; água profana é estragada (`preventsFutureSpoilage: false`).
   - Falta de modelo de item ou volume retorna `gm-adjudication-required` (`slotCostDelta: 0`, sem cast fictício).

### Expansão secundária (módulos puros separados)
4. **`detect-poison` (Detectar Veneno)** — `detect-poison.ts`: alvo selado (`createServerAuthorizedPoisonTarget`), alcance Curto, barreiras SRD, continuação somente via ledger selado, identificação `CD 20` Sabedoria / Ofícios (alquimia) sem 20/1 automático.
5. **`create-water` (Criar Água)** — `create-water.ts`: alcance Curto, `[Água]`, até `2 galões/NC`, dispersão `1×–3×`, proibição absoluta de criar água dentro de criaturas, falta de recipiente gera `gm-adjudication-required`.

## 2. Garantias transversais de integridade (`shared.ts`)

- **Regras SRD 3.5 de 20/1 natural (`validateAuthoritativeRollOutcome`):** sucesso automático no 20 natural e falha automática no 1 natural exclusivamente em `kind === "save"`; `skill`, `ability` (SAB) e `spell-resistance` avaliam estritamente `total >= dc`.
- **Elegibilidade estrita (`validateR1CastEligibility`):** valida lista própria SRD (sem prototype pollution), origem (`prepared` vs `spontaneous`), `preparedCircle` inteiro `0..9` e `>= requiredCircle`; círculo superior, metamagia e slot de domínio exigem `createHostConfirmedCastOrigin` selado pelo servidor.
- **Chaves injetivas (`buildR1IdempotencyKey`):** codificação por tipo + prefixo de comprimento (`r1v2[n](s3:a:b|...)`), matematicamente livre de colisões (`["a:b"] !== ["a_b"]`, `[1] !== ["1"]`), vinculada a `castId`, `preparedOccurrenceId`, `contextVersion`, `hostRevision` e fonte/alvo.
- **Fronteira anti-spoof:** projeções (`createServerAuthorizedDetectMagicSlice`, `createServerAuthorizedInscription`, `createServerAuthorizedPoisonTarget`), outcomes (`createAuthoritativeRollOutcome`), origens (`createHostConfirmedCastOrigin`) e ledgers de débito (`createAuthoritativeSlotDebitLedger`) carregam `Symbol` privado não serializável em JSON.

## 3. Onde ligar após os gates P2, P3 e Jornada (plano de integração futura)

**Nenhuma destas conexões foi feita nesta fatia.** Após aprovação/publicação de P2, P3 e contrato da Jornada, um integrador único deve ligar sequencialmente:

1. **Projeção e névoa (Cloud of War + Mesa GM):** `lib/game/gm-campaign/projection.ts` e `lib/campaign/vision.ts` construindo exclusivamente no servidor os envelopes selados (`createServerAuthorizedDetectMagicSlice`, `createServerAuthorizedInscription`, `createServerAuthorizedPoisonTarget`).
2. **Exploração / História:** `lib/campaign/exploration/types.ts` e `lib/campaign/exploration/resolve.ts` consumindo `dispatchR1UtilityProposal`, validando `hostRevision`/CAS e gravando `knownInscriptionIds` somente por evento confirmado.
3. **Rolagens autoritativas (P2 / P3):** `lib/rules/interactive-rolls/types.ts` emitindo `R1RollRequest` (`dcVisibility: "gm-only"`), selando resultados via `createAuthoritativeRollOutcome`, mantendo ledger de uso único (`createAuthoritativeSlotDebitLedger`) e `consumedOutcomeIds` sob CAS.
4. **Relógio e preparação (Jornada):** `lib/campaign/journey.ts` e `lib/rules/effect-duration.ts` fornecendo `R1AuthoritativeClock` em segundos narrativos e confirmação de preparo/metamagia via `createHostConfirmedCastOrigin`.
5. **Catálogo/UI/PG/MCP (somente após QA E2E):** `lib/rules/spells/runtime-contract.ts` e `lib/rules/spells/coverage-matrix.ts` após testes PG descartável (2 contas, CAS, replay, reload) e navegador desktop/mobile.
