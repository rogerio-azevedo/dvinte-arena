# Armadura da Forma Dracônica — Checkpoint de Integração Real Pós-Clasp

**Data:** 27/12/2026  
**Branch atual:** `qa/armor-dragonshape-integracao-2712` (sobre candidato Clasp `c79b390b` + cherry-pick limpo do módulo puro `01f12cd6` -> `7850637d`)  
**Worktree reutilizada:** `~/Projetos/dvinte/dvinte-fleshraker-mm3-2712`  
**Refs preservados intactos:** `01f12cd6` (`feat/armor-dragonshape-2712`), `c79b390b` (`qa/wild-clasp-integracao-2712`), `11d609e1` (`origin/main` / `integration/fleshraker-mesa-2712`), `6c63b13b` (`fix/fleshraker-mm3-2712`), `7720b483` (`plan/armor-dragonshape-2712`)  
**Status atual:** **Fatia funcional end-to-end integrada** em Loja/Compêndio/Ficha/Motor/Arena Local + contratos estendidos em Mesa GM, História Solo/Coop, Arena Persistente/Sandbox, Transfers, Progression e CAS. `support` mantido honestamente como `"partial"` (não promovido a `"automated"` antes de build/PG/Chrome). **Nenhuma armadura comprada, equipada nem cobrada de Jardel/Summit** (cor real do item ainda pendente).

---

## 1. O que foi Integrado nesta Entrega (Fatia End-to-End + Contratos Estendidos)

### 1.1 Loja, Compêndio, Economia, Ficha e Resistência 5 (Ext)
- **10 variantes reais por cor** (`armor-dragonshape-black`, `blue`, `brass`, `bronze`, `copper`, `gold`, `green`, `red`, `silver`, `white`):
  - Registradas em `lib/data/compendium/query.ts`, `lib/data/srd/items.ts`, `lib/rules/wild-shape-equipment.ts`, `lib/server/gm-copilot/shop-catalog.ts`, `lib/server/economy.ts` e `components/UniversalShopPanel.tsx` (abas `armors` e `wondrous`, busca PT/EN).
  - Preço canônico: **`23.165 PO` (`2.316.500 PC`)**, peso `25 lb`, Gibão de Peles *dragoncraft +3*: **`+3` base + `+3` aprimoramento = `+6 CA` total** (sempre validado sem soma dupla `+9`), categoria efetiva **Leve** (`30/20 pés`), `DES máx. +4`, `ACP -1`, `ASF 20%`, não metálica (100% legal para Druida).
  - `support: "partial"` em todas as superfícies (Compêndio, Loja, Cesta MCP `simulateCharacterShopCart`, snapshots de instância).
  - Sem `charges`/`maxCharges`/`consumable` destrutivos (`applyEconomyCommand` rejeita `consume`; `sell` limpa qualquer entrada órfã do ledger diário da instância vendida).
  - Não herda propriedade `Wild` (+3) automaticamente e **recusa `Wilding Clasp` no slot `armor`** (Clasp continua funcionando normalmente nos demais slots vestidos, ex. Periapto da Sabedoria +4 no pescoço).
- **Resistência 5 (Ext) ao elemento da cor**:
  - Conectada em `lib/rules/spells/p1a-rules.ts` (`effectiveEnergyResistanceForType`, `collectEffectiveEnergyProtections` e `resolveEnergyDamageWithEffects`) e projetada em `lib/rules/effective-sheet.ts` (`(Ext · Armadura Dracônica)` + notas de supressão quando fundida + carga diária `1/1` ou `0/1`).
  - Sobrepõe por `Math.max` (jamais empilha com *Resistir a Energia* maior nem afeta TR/dano físico/fogo infernal), permanece ativa em Campo Antimagia quando vestida e não fundida, e fica **suprimida enquanto fundida** no padrão conservador.

### 1.2 Transformação REAL End-to-End no Motor e Arena Local
- **Motor (`lib/rules/types.ts`, `lib/rules/transformation.ts`, `lib/rules/combat/engine.ts`, `lib/rules/combat/factory.ts`, `lib/game/build-character.ts`, `lib/rules/warshaper.ts`)**:
  - Fonte separada `sourceKind: "armor-dragonshape"` que **não consome usos normais de Forma Selvagem** (ativa mesmo com `wildShapeUsesRemaining === 0`), exige a habilidade de classe Forma Selvagem e bloqueia companheiros animais.
  - **1/dia por `instanceId`**, duração de **7 horas (`25.200 s` / `4.200 rodadas`)**, consumo atômico somente após passar na checagem de espaço/footprint no grid (falha por falta de espaço **não** gasta carga).
  - **Reconciliação SRD dos 5 dragões Médios** em `lib/data/srd/monster-abilities-phase5.ts` (`red-dragon-wyrmling`, `black-dragon-young`, `white-dragon-young`, `blue-dragon-young`, `green-dragon-young`) com os 2 ataques de asa (`1d4` concussão, secundário `-5`) canônicos do MM 3.5 p. 69, mantendo **zero** sopro, zero `Dragon Wild Shape`, zero `Su`/`Sp`/`Ex` SQ inventados.
  - Reutiliza exclusivamente os tokens 3D `dragao-codex*.glb` existentes (`tokenStatus: "unique"`), voo/manobrabilidade reais e Corpo Mórfico (`+2 PV/DV`, ex. `+26 PV` no nível 13, removido exatamente no retorno/expiração/morte sem drift de PV).
  - **Regras conservadoras padrão aplicadas**: DV ≤ nível de Druida (8 DV para Summit, nunca 13 nem NC 7), familiaridade dracônica exigida, cura inicial `0`, resistência 5 (Ext) suprimida enquanto fundida, Multiforme bloqueado nesta fonte, desequipar/trocar armadura bloqueado enquanto transformado (`lib/game/inventory.ts`), Flashmorph restrito a `"wild-shape"`.
- **UI Arena Local (`components/arena/ActionBar.tsx`, `components/LocalArena.tsx`)**:
  - Seção dedicada `Armadura da Forma Dracônica (<Cor>)` separada de Forma Selvagem normal e Metamorfose, exibindo carga `1/1` ou `0/1 · 7h`, estado da resistência 5 (Ext), aviso das regras conservadoras, formas elegíveis clicáveis com ataques naturais `(sem sopro)` e lista de formas bloqueadas com motivo exato em português.
  - `LocalArena.tsx` habilita persistência isolada (`arena-sandbox`, nunca escreve na economia global), preserva carga gasta entre reload (`sessionStorage`) e avanço de estágio (`nextStage`), e oferece opt-in explícito local para treino de familiaridade (padrão **OFF = conservador**).

### 1.3 Contratos Estendidos (Mesa GM, História, Arena Persistente/Sandbox, CAS e Transfers)
- **Mesa GM (`lib/game/gm-campaign/engine.ts`, `lib/server/gm-campaign/store.ts`)**:
  - `startEncounterFromRevision` injeta `dragonshapePersistence: "gm-campaign"` e `dragonshapeClock`.
  - `extractHeroVitals` / `applyHeroVitalsToCombatant` / `advanceHeroVitalsGameTime` persistem e reidratam `armorDragonshapeCharges` e forma ativa entre encontros/reloads sem recarga indevida.
  - `rest_party` recarrega exclusivamente heróis participantes que concluíram descanso longo legítimo (`long-rest-legitimate` com avanço monotônico de `restEpoch`); heróis ausentes (`absent_excluded`) permanecem intactos.
- **História Solo / Coop (`lib/campaign/encounter.ts`, `lib/campaign/journey-resources.ts`, `lib/campaign/rest.ts`)**:
  - `buildCampaignChapterCombat` habilita `story-solo` / `story-coop` **somente** quando `partyVitals` ou `journeyResourcesVersion` estão ligados; chamadas sem persistência falham fechado (`dragonshapePersistence: undefined`).
  - `parseCanonicalPartyVitals` sanitiza `armorDragonshapeCharges` de forma retrocompatível; `applyCampaignRest` recarrega apenas quando `recharge.dailyResourcesRecharge === true`.
- **Arena Persistente / Sandbox (`lib/server/lobbies.ts`, `lib/server/rewards.ts`, `app/api/arena/[id]/next/route.ts`)**:
  - `lobbies.ts` liga `arena-persistent` ou `arena-sandbox` (deixando **PvP** explicitamente fail-closed).
  - `rewards.ts` e `app/api/arena/[id]/next/route.ts` carregam `armorDragonshapeCharges` e `dragonshapeClock` entre estágios sem recarregar `0/1 -> 1/1` e sem gravar estado de sandbox no casco global `character`.
- **CAS, Transfers e Progression (`lib/server/economy-locks.ts`, `lib/game/trade.ts`, `lib/game/progression.ts`)**:
  - `computeCharacterEconomicStateHash` inclui `armorDragonshapeCharges` sanitizado.
  - `lib/game/trade.ts` bloqueia trade genérico por `itemId` e expõe `transferArmorOfDragonshapeInstance` (bloqueia equipada/transformada; move item + estado gasto `0/1` com `transferredWhileSpent: true`).
  - `lib/game/progression.ts` protege `armor-dragonshape-*` contra remoção destrutiva em `mergeProgress`.

---

## 2. Validação Executada neste Checkpoint (Gates Leves)

Executados na worktree `dvinte-fleshraker-mm3-2712` com `--maxWorkers=1` (sem `next build`, sem PG, sem Chrome — aguardando coordenação para gates pesados com piso > 6 GiB livre):

| Verificação | Resultado | Detalhes |
|---|---|---|
| **Suítes Armor of Dragonshape** (`armor-dragonshape.test.ts`, `armor-dragonshape-integration.test.ts`, `ActionBarDragonshape.test.tsx`) | **3/3 arquivos · 23/23 testes verdes** | Módulo puro (13), integração end-to-end loja/ficha/motor/Arena/Mesa/História/transfers/cesta MCP (8), UI `ActionBar` jsdom (2). |
| **Regressão Wild/Clasp, Transformação, Compêndio, Loja, Ficha, História** (11 arquivos) | **11/11 arquivos · 89/89 testes verdes** | `wild-shape-equipment`, `transformation`, `warshaper`, `effective-sheet`, `compendium`, `shop-catalog-cart`, `WildShapeEquipmentUi`, `ActionBarWildShape`, `ActionBarCompanion`, `rest`, `journey-resources`. |
| **Regressão Arena, Economia, Inventário, Trade, Mesa GM, PvP** (13 arquivos adicionais) | **13/13 arquivos · 143/143 testes verdes** | `LocalArena`, `gm-campaign`, `arena-session`, `pvp`, `build-character`, `economy`, `inventory`, `progression`, `equipment-guard`, `trade`, `arenas`, `arena-payload`, `lobby-rules`. |
| **ESLint focal** (todos os 35 arquivos tocados/criados) | **0 erros** | Apenas 1 warning pré-existente em linha não alterada (`engine.ts:549`). |
| **TypeScript (`tsc --noEmit`)** | **0 erros nos arquivos tocados/criados** | Apenas os 5 erros pré-existentes de `.next/types` (`RouteContext`/`LayoutProps`) em rotas/layout não tocados por ausência de `next build`. |

---

## 3. Limites Honestos e Pendências antes de Homologação / `support: "automated"`

1. **Gates pesados ainda pendentes de coordenação**:
   - `next build` (produção), testes com Postgres descartável (`*-db.test.ts`, incluindo CAS concorrente em 2 contas MCP), suíte Vitest completa e QA visual em navegador (Desktop 1280 + Mobile 390 com token 3D `dragao-codex*.glb`, voo e Fog of War) ainda **não** foram executados neste checkpoint (aguardando janela serial com disco > 6 GiB).
2. **`support` mantido em `"partial"`**:
   - Nenhuma variante foi promovida para `"automated"` antes da passagem completa dos gates pesados e da confirmação das regras de adjudicação.
3. **Rotas propositalmente fail-closed (bloqueadas por segurança)**:
   - **Arena PvP** (`startPvpCombat`), **Tabletop/Scene** sem ledger de combate, e qualquer chamador de `startCombat` / `buildCampaignChapterCombat` sem `dragonshapePersistence` explícito permanecem bloqueados contra ativação (zero atalhos ou carga efêmera insegura).
4. **Pendências de decisão do Mestre / Jardel (padrões conservadores ativos)**:
   - **Cor real da armadura do Jardel** ainda não confirmada — nenhuma compra, equip ou débito foi realizado em ficha real.
   - Confirmação final da mesa para: teto de DV (`druid-level`), familiaridade (`require-familiar-dragon`), cura inicial (`none`), resistência fundida (`suppressed-while-melded`), Multiforme (`blocked`) e dissipação (`su-like-not-dispellable`).

---

### Retomada do QA — 28/12

- Build de produção e 23 testes focais de regras, integração e ActionBar passaram na worktree `qa/r4-divine-words-integrated-2812`.
- Mesa com PostgreSQL descartável e Chrome 1280/390: personagem sintético transformou pela ActionBar, consumiu uma carga, recebeu o mesmo recibo no replay e manteve forma e carga após recarregar. O GLB respondeu e a decolagem persistiu a 5 pés. Com névoa individual, o NPC ocultado pelo Mestre permaneceu ausente do snapshot do jogador, inclusive após recarregar em voo.
- A suíte MCP de economia passou 11/11 em PostgreSQL descartável. Uma segunda execução substituiu a corrida genérica por duas cotações simultâneas da armadura vermelha na mesma revisão do mesmo dono: uma compra, uma instância, um débito de 2.316.500 PC e `REVISION_CONFLICT` na outra execução.
- A corrida específica entre duas contas MCP distintas e as adjudicações da Mesa registradas acima continuam pendentes. A variante vermelha foi usada apenas na ficha sintética. O selo segue `partial`.

## 4. Plano de Rollback Seguro (Sem Migração SQL)

1. **Kill-switch rápido**: rebaixar `ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT` para `"reference"` e omitir `dragonshapePersistence` nos hosts (ativações ficam bloqueadas fail-closed; qualquer forma ativa pode retornar via `revertTransformationOnCombatant` sem drift de PV).
2. **Rollback por git**: reverter o commit da branch `qa/armor-dragonshape-integracao-2712` voltando ao candidato Clasp `c79b390b` (preservando o módulo isolado em `01f12cd6`). Todos os campos novos (`armorDragonshapeCharges`, `familiarDragonFormIds`, `familiarDragonColors`, metadados em `ActiveTransformation`) são opcionais em JSONB e retrocompatíveis — zero migração SQL reversa necessária.
