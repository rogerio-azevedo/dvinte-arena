# Guia Operacional — Compêndio SRD 3.5, Loja Universal, Grimório e IA Tática

Este guia documenta como manter, estender e validar o ecossistema SRD 3.5 do DVinte preservando licença OGL 1.0a, integridade dos saves e isolamento do bundle de cliente.

---

## 1. Arquitetura e Regra de Ouro de Bundle

- **Fonte única gerada (`lib/data/compendium/generated/`):**
  - **17 shards completos** (`weapons.json`, `armors.json`, `shields.json`, `materials.json`, `goods.json`, `potions.json`, `magic-items.json`, `equipment-abilities.json`, `spells.json`, `feats.json`, `skills.json`, `classes.json`, `prestige-classes.json`, `races.json`, `conditions.json`, `rules.json`, `monsters.json`) + `index.json` + `manifest.json`.
  - **Apenas código server-side** (`app/api/**`, `lib/server/**`, `lib/data/compendium/query.ts`, `lib/data/compendium/shards.ts`) pode importar os shards completos.
  - **Componentes cliente (`"use client"`)** NUNCA importam `query.ts` nem `shards.ts`. Eles consomem:
    - APIs paginadas `/api/compendium`, `/api/compendium/[id]`, `/api/compendium/compose`;
    - Helpers leves `lib/data/compendium/display.ts`, `glossary.ts`, `adapters.ts` (que usa apenas `legacy-runtime-subset.json`, com 102 entradas / ~245 KB);
    - Registros enxutos de `lib/data/srd/` (`classes.ts`, `prestige-classes.ts`, `skills`, etc.).

### Verificação obrigatória de isolamento de bundle (após `npm run build`)

```bash
grep -rl "cure-light-wounds-mass\|sphere-of-annihilation" .next/static/chunks/ \
  || echo "BUNDLE_OK: ZERO heavy compendium shards in client chunks!"
```

O comando **deve** imprimir `BUNDLE_OK`. Qualquer arquivo retornado pelo `grep` indica importação acidental de shard pesado no grafo cliente.

---

## 2. Como Reconstruir o Compêndio (`compendium:build`)

O cache local da fonte OGL pinada fica em `.cache/srd-v3.5-md` (ignorado pelo Git) no commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`:

```bash
# Se .cache/srd-v3.5-md ainda não existir na máquina:
git clone https://github.com/olimot/srd-v3.5-md .cache/srd-v3.5-md
git -C .cache/srd-v3.5-md checkout c7f30a0ce11a579f75456746f278a4c75f67b4c1

# Reconstruir os 17 shards, legacy-runtime-subset.json, index.json e manifest.json:
npm run compendium:build
```

O script `scripts/compendium/import-srd.ts`:
1. Verifica o commit exato pinado da fonte upstream;
2. Valida todas as entradas com os schemas Zod 4 (`lib/data/compendium/schema.ts`);
3. Bloqueia qualquer termo de Product Identity (`assertNoProductIdentityLeak`);
4. Valida todas as referências cruzadas (`validateCrossReferences`);
5. Calcula o `contentSha256` determinístico em `manifest.json`.

---

## 3. Como Expandir Conteúdo com Segurança

### A. Novas traduções PT-BR (Ondas futuras)
1. Edite os dicionários em `scripts/compendium/translations/pt-br.ts`.
2. Rode `npm run compendium:build`.
3. Rode `npx vitest run lib/data/compendium/compendium.test.ts` para validar OGL, idempotência e contagens.

### B. Nova magia executável no motor de combate
1. Declare o efeito tipado em `lib/rules/spells/effects.ts` (sempre por família declarativa — **nunca** use `eval` ou parsing de descrição em runtime).
2. Adicione o ID em `PHASE5_SPELL_IDS` (`lib/rules/spells/catalog.ts`), em `LEGACY_ENGINE_SPELLS` (`scripts/compendium/parsers/spells.ts`) com selo honesto (`automated` ou `partial` com `limitationsPt`), e em `LEGACY_RUNTIME_SUBSET_IDS` (`scripts/compendium/import-srd.ts`).
3. Escreva teste determinístico com seed em `lib/rules/combat/` comprovando a execução.
4. Rode `npm run compendium:build` e atualize a contagem esperada em `lib/data/compendium/compendium.test.ts`.

### C. Novo overlay tático de monstro (IA + habilidades especiais)
1. Adicione a entrada curada em `lib/data/srd/monster-abilities-phase5.ts` (com `attacks`, `naturalSlots`, `abilitiesSpec`, `damageImmunities`/`damageVulnerabilities`, `tacticalProfile` e `catalogBadges` honestos).
2. Se introduzir um novo `effect.kind`, implemente a mecânica em `lib/rules/combat/monster-specials.ts` + `engine.ts` e a pontuação correspondente em `lib/ai/tactics.ts`.
3. Rode `npm run compendium:build` (o parser `scripts/compendium/parsers/monsters.ts` atualiza automaticamente `hasCuratedTactics` e o selo de suporte).
4. Garanta que `validateCuratedMonsterOverlays(MONSTERS)` retorne `[]` e adicione teste com seed provando a escolha pela IA (`chooseMonsterAction`).

---

## 4. Políticas de Loja, Itens Não Identificados e Mesa do Mestre

- **Economia (`lib/server/economy.ts`):** toda compra/venda/forja/pergaminho/consumo passa por transação `FOR UPDATE`, optimistic locking (`shopRevision` → HTTP `409`), idempotência (`processedEconomyKeys`), e `writeBuildAndSnapshot` (que **nunca** altera arenas PvP nem históricos finalizados).
- **Política de campanha (`GmShopPolicySettings`):** configurada na aba principal da campanha (`PATCH /api/mesa/[campaignId]`) e convertida server-side por `shopPolicyFromCampaignSettings`. Quando `campaignId` é enviado na compra/venda, o servidor valida membership ativa e aplica teto de PO, bloqueios e loja aberta/fechada.
- **Itens não identificados (`identified: false`):** concedidos pelo mestre via comando `gm_grant_loot` e redigidos automaticamente para jogadores em `lib/game/gm-campaign/loot.ts` + `projection.ts` + `store.ts`. Apenas `gm_identify_item` revela propriedades mágicas e libera venda pelo valor mágico.

---

## 5. Checklist de Validação Completa Antes de Merge

```bash
npm run compendium:build
npx next typegen
npx tsc --noEmit
npm run lint
npx vitest run --maxWorkers=4
npm run build
grep -rl "cure-light-wounds-mass\|sphere-of-annihilation" .next/static/chunks/ || echo "BUNDLE_OK"
```
