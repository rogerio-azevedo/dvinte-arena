# P5-A — Retorno dos Mortos / Magias de Ressurreição SRD 3.5 (Camada Pura)

> **Estado:** módulo puro (`p5-resurrection-pure-v1`) + testes focais prontos em worktree isolada.  
> **Não registrado no motor compartilhado:** `P5_RESURRECTION_INTEGRATION_STATUS.runtimeRegistered === false` e `catalogPromoted === false`.  
> **Snapshot SRD fixado:** `Revised System Reference Document v3.5` (`OGL-1.0a`, `srd-3.5-v1`), commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`.

## Escopo e decisões aplicadas (D1–D5)

- **Tríade canônica:** `raise-dead` (Clérigo 5º, 1 min, 5.000 PO diamantes, 1 dia/NC, corpo inteiro, PV = DV), `resurrection` (Clérigo 7º, 10 min, 10.000 PO diamantes + água benta, 10 anos/NC, porção, PV cheio), `true-resurrection` (Clérigo 9º, 10 min, 25.000 PO diamantes + água benta, sem corpo, sem penalidade).
- **Fronteiras explícitas:** `reincarnate` (Druida 4) mantida como adjudicação manual/GM; `gentle-repose` (Clérigo 2) reservada via `gentleReposeUntilElapsedSeconds`.
- **D1 (Diamantes físicos):** exige gemas físicas (`diamond-*`) somáveis no inventário (pó de diamante rejeitado; ouro não vira diamante fora de templo) ou pergaminho divino íntegro.
- **D4 (Sem inferência silenciosa de mortes legadas):** `assessDeathMetadata` bloqueia ressurreição quando `deathAtElapsedSeconds`, `deathCause` ou `bodyState` estão ausentes; exige `validateLegacyDeathMetadata` com `explicitUserConfirmed: true`.
- **D5 (Perdas mecânicas reais):** `evaluateCompanionResurrectionPenalty` e `evaluateHeroResurrectionPenalty` aplicam `−1 DV / −1 nível` ou `−2 CON` (bloqueando se `CON ≤ 2`), recalculando PV máx., BBA, TRs, CD de veneno e marcando `restorationImmutable: true`.

## Pontos de integração futura (após convergência Veneno / Mesa)

1. `lib/rules/companions.ts` (`CompanionVitals` + `computeAnimalCompanionSheet` + `combatantFromAnimalCompanion`).
2. `lib/rules/effective-sheet.ts` (aplicação mecânica de `deathLostLevels` e `deathLostCon`).
3. `lib/data/compendium/generated/goods.json` e `spells.json` (`CANONICAL_DIAMOND_CATALOG_ITEMS` + `materialCostCp` para `composeScroll`).
4. `lib/campaign/out-of-combat.ts`, `lib/server/campaign/{input,rules,store}.ts` e futura `lib/server/gm-campaign/store.ts`.
