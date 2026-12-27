# P5-A1 — Patch Coordenado e Matriz de Conflitos (`lib/rules/companions.ts` e `lib/rules/effective-sheet.ts`)

**Status:** Preparado e validado por `git apply --check` sobre `origin/main` (`b743dd6f`), **NÃO aplicado** no branch `feat/historia-retorno-companheiro-p5a-2712` para manter isolamento total enquanto **Mesa A/B/C** e os **3 worktrees de P6** integram.

**Arquivo de patch:** [p5a1-shared-companions-effective-sheet.patch](file:///Users/rogerio/Projetos/dvinte/dvinte-historia-retorno-companheiro-p5a-2712/docs/plans/patches/p5a1-shared-companions-effective-sheet.patch)

---

## 1. Por que estes dois arquivos compartilhados ficaram de fora do P5-A1 imediato

- **Modo História (Solo e Co-op) JÁ aplica D5 de ponta a ponta hoje** sem alterar `lib/rules/companions.ts` nem `lib/rules/effective-sheet.ts`:
  - `lib/campaign/encounter.ts` (`buildCampaignChapterCombat`) lê `companionReturnState.deathMetadataByCompanionId[comp.id]` e aplica `evaluateCompanionResurrectionPenalty(..., "true-resurrection")` + `applyCompanionDeathPenaltiesToCombatant` ao `Combatant` do companheiro ao entrar na próxima luta (ajustando `hitDiceCount`, `level`, `maxHp`, `hp`, `bab`, `saves`, `abilities.con` e `abilitiesSpec` de veneno `10 + floor(totalHd/2) + conMod` alinhado ao fix de veneno `b743dd6f`).
  - `components/campaign/PartyResourcesPanel.tsx` exibe badges `−N DV (ressurreição)` e `−N Con (ressurreição)` no card do companheiro vivo a partir de `companionReturnState`.
- Aplicar o patch abaixo é necessário **somente na etapa coordenada** (quando Mesa GM A/B/C e P6 concluírem), para que:
  1. **Ficha Viva / Arena / Mesa GM** exibam e calculem `deathLostHd` / `deathLostCon` diretamente dentro de `computeAnimalCompanionSheet` (`lib/rules/companions.ts`);
  2. **Heróis ressuscitados** (P5-B / Arena / Mesa GM) exibam o efeito permanente irreparável `"Perda Permanente por Ressurreição"` e reflitam `deathLostCon` no cálculo de Con/PV dentro de `lib/rules/effective-sheet.ts`.

---

## 2. Matriz de Conflitos e Coordenação

| Arquivo compartilhado | Linhas afetadas no patch (`b743dd6f`) | Risco com veneno (`b743dd6f`) | Risco com Mesa A/B/C | Risco com P6 (3 worktrees) | Ação ao integrar |
| --- | --- | --- | --- | --- | --- |
| `lib/rules/companions.ts` | `183–190` (`CompanionVitals`), `424–575` (`computeAnimalCompanionSheet`), `684–705` (`extractCompanionVitals`) | **Baixo / Compatível** — preserva `scaleCompanionAbilitiesSpec` (`10 + floor(totalHd/2) + conMod`), apenas passando `totalHd` e `abilities.con` já reduzidos pelas perdas permanentes | **Médio** — se Mesa B/C alterar `CompanionVitals` ou `extractCompanionVitals` para novos campos de turno/estado, fazer merge aditivo das propriedades opcionais | **Baixo** — módulos puros P6 não dependem de `CompanionVitals` | Ao aplicar o patch, **sincronizar `lib/campaign/encounter.ts`** (ver seção 3 — evitar dupla subtração!) |
| `lib/rules/effective-sheet.ts` | `888–895` (`hydrateReadOnlyCombatantFromVitals`), `2195–2240` (`buildEffectiveSheetFromCombatant`) | **Baixo** — não toca `poison:` nem `poisonImmune` | **Médio-Alto** — Mesa A/B/C e P6 podem adicionar novos badges/campos de projeção em `buildEffectiveSheetFromCombatant` (próximo à linha 2195) | **Médio** — P6 (magias/efeitos) pode inserir novos blocos em `activeEffects` logo após `resource:negative-levels` | Rebasear após Mesa A/B/C entrar na `main`; o bloco `resource:death-resurrection-loss` é puramente aditivo |

### Arquivos explicitamente preservados (0 diffs no P5-A1)
- `lib/rules/combat/engine.ts` — intocado
- `lib/rules/interactive-rolls/projection.ts` e projeções da Mesa — intocados
- `lib/server/gm-campaign/*` — intocados
- `lib/rules/spells/runtime-contract.ts`, `lib/rules/spells/effects.ts` — intocados
- `lib/rules/types.ts` — intocado (`HeroVitals.deathLostLevels` e `deathLostCon` já existiam na base!)
- `lib/rules/companions.ts` e `lib/rules/effective-sheet.ts` — intocados nesta entrega

---

## 3. Regra Crítica de Transição ao Aplicar o Patch (`encounter.ts` — Anti Dupla Penalidade)

Hoje (P5-A1), `lib/campaign/encounter.ts` chama:
1. `spawnCompanionsForParty` → `computeAnimalCompanionSheet` (que **ainda não** lê `deathLostHd`/`deathLostCon`) → `combatantFromAnimalCompanion`;
2. Depois aplica `applyCompanionDeathPenaltiesToCombatant(compCombatant, penalty)`.

**Quando o patch em `lib/rules/companions.ts` for aplicado:**
- Se `record.vitals.deathLostHd` / `record.vitals.deathLostCon` também passarem a ser gravados no `AnimalCompanionRecord.vitals` (além de `companionReturnState`), **`lib/campaign/encounter.ts` NÃO pode subtrair `deathLostHd`/`deathLostCon` pela segunda vez**.
- Regra recomendada no momento da integração coordenada:
  - Tornar `record.vitals.deathLostHd` / `record.vitals.deathLostCon` a fonte única de penalidade de `computeAnimalCompanionSheet`;
  - Em `lib/campaign/encounter.ts`, ler `deathLostHd`/`deathLostCon` de `companionReturnState` apenas como fallback legado se `record.vitals.deathLostHd` for `undefined`, passando-o para `spawnCompanionsForParty` / `computeAnimalCompanionSheet` e removendo o pós-ajuste duplicado.

---

## 4. Testes Focais Obrigatórios Após Aplicar o Patch Coordenado

Ao aplicar `git apply docs/plans/patches/p5a1-shared-companions-effective-sheet.patch`, adicionar e executar os testes focais abaixo (`--maxWorkers=2`):

1. **`lib/rules/companions.test.ts`** (ou novo bloco em `lib/rules/spells/p5-resurrection/p5-resurrection.test.ts`):
   - Fleshraker (Druida 7, base 6 DV / Con 15 → poison CD `10 + 3 + 2 = 15`) com `vitals: { deathLostHd: 1 }` → `computeAnimalCompanionSheet` retorna `totalHd === 5`, `bab === 3`, `saves.fort === 6`, `abilitiesSpec[poison].effect.saveDc === 14` (`10 + floor(5/2) + 2 = 14`), `warningsPt` contém `"Penalidade permanente de ressurreição ativa"`.
   - Companheiro 1 DV com `vitals: { deathLostCon: 2 }` → `abilities.con` reduzido em 2 (mínimo 1), `saves.fort` e `canonicalMaxHp` reduzidos proporcionalmente.
   - `extractCompanionVitals` preserva `deathLostHd` e `deathLostCon` de `previous` após término de combate (sem zerar nem resetar).
2. **`lib/rules/effective-sheet.test.ts`**:
   - `hydrateReadOnlyCombatantFromVitals` com `vitals.deathLostCon = 2` reduz `combatant.abilities.con` e `combatant.maxHp` (mín. 1) e mantém `combatant.deathLostCon === 2`.
   - `buildEffectiveSheetFromCombatant` com `deathLostLevels = 1` ou `deathLostCon = 2` inclui `activeEffects` contendo `id: "resource:death-resurrection-loss"` com `dispellable: false` e `duration.kind === "permanent"`.
3. **Regressão de imunidade de Restauração (`lib/rules/spells/p1b-healing-dispel.test.ts` / `p5-resurrection.test.ts`)**:
   - Confirmar que *Restauração* e *Restauração Maior* continuam **não** removendo `deathLostLevels`, `deathLostHd` nem `deathLostCon` (D5).
4. **Suíte focal de integração Story/Co-op**:
   ```bash
   npx vitest run \
     lib/rules/companions.test.ts \
     lib/rules/effective-sheet.test.ts \
     lib/rules/spells/p5-resurrection/p5-resurrection.test.ts \
     lib/campaign/companion-return/companion-return.test.ts \
     lib/campaign/companion-return/story-integration.test.ts \
     --maxWorkers=2
   ```
