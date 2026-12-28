# Armadura da Forma Dracônica — Progresso Fatia A/B e Plano de Integração Pós-Clasp

**Data:** 27/12/2026  
**Branch:** `feat/armor-dragonshape-2712` (baseada em `origin/main@11d609e1`)  
**Worktree reutilizada:** `~/Projetos/dvinte/dvinte-fleshraker-mm3-2712` (preservando `integration/fleshraker-mesa-2712@11d609e1` e `fix/fleshraker-mm3-2712@6c63b13b`)  
**Plano-mãe de referência:** `git show 7720b483:docs/plans/armor-dragonshape-2712.md` (`plan/armor-dragonshape-2712`)  
**Status atual:** Fatia A/B **pura e isolada** entregue e validada em testes focais. Nenhum arquivo compartilhado de engine/transformation/catalog/economia/store/UI foi editado. **Nenhuma armadura atribuída, equipada nem cobrada de Jardel/Summit** (cor real do item ainda pendente de confirmação).

---

## 1. Resumo da Entrega Atual (Fatia A/B Pura Isolada)

Todos os arquivos residem exclusivamente em `lib/rules/armor-dragonshape/` (zero conflito com a worktree paralela `dvinte-equipamento-forma-selvagem-2612` que finaliza Wild/Wilding Clasp):

| Arquivo | Responsabilidade |
|---|---|
| `lib/rules/armor-dragonshape/types.ts` | Tipos puros de cor (10), família, energia (4), porte (`small`/`medium`), `ArmorDragonshapeItemId`, fonte dedicada `armor-dragonshape`, política de adjudicação, ledger diário por instância, contratos de ativação/retorno/resistência/meld/Metamorfo de Guerra. |
| `lib/rules/armor-dragonshape/catalog.ts` | Constantes mecânicas (*Draconomicon* 3.5 pp. 117–118), 10 variantes reais por cor (`armor-dragonshape-<cor>`), builders compatíveis com `MagicItemEntrySchema`, `CompendiumIndexEntrySchema`, `ResolvedInstanceSnapshot`, `InventoryItemInstanceSchema` e `CatalogItem` (honestamente `support: "reference"`, `non-ogl-supplement-mechanics`), validação estrita contra cor ausente/forjada, dupla soma de `+3`, `charges` destrutivo e herança indevida de `Wild`. |
| `lib/rules/armor-dragonshape/forms.ts` | Allowlist fechada dos **26** dragões verdadeiros Pequenos/Médios do bestiário, mapeados aos tokens `dragao-codex*.glb` existentes e aos clipes permitidos/proibidos (`Dragon_Breath` e `Dragon_Tail_Slap` sempre bloqueados), avaliador estrito de elegibilidade (`evaluateDragonshapeFormEligibility`), listagem com motivo das formas bloqueadas (`listDragonshapeFormsForArmor`) e auditoria pura contra `MONSTERS` (`auditDragonshapeBestiaryAlignment`). |
| `lib/rules/armor-dragonshape/gates.ts` | Política conservadora padrão (`DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY`), filtro estrito Ex/Su/Sp/SQ (`filterDragonshapeFormAbilities` — nunca inventa sopro, talento `Dragon Wild Shape`, magias, imunidades/vulnerabilidades raciais), avaliação de Metamorfo de Guerra Nv 1–5 (`evaluateDragonshapeWarshaperPolicy`), gate dedicado de Multiforme (`evaluateDragonshapeMultimorphGate` — bloqueado por padrão) e gate de meld/Wild/Clasp (`evaluateDragonshapeEquipmentMeldGate`). |
| `lib/rules/armor-dragonshape/resistance.ts` | Avaliação da resistência extraordinária 5 (Ext) da armadura (`resolveArmorDragonshapeEnergyResistance`), separação em Campo Antimagia (`evaluateArmorAcInAntimagicField` — `+3` mágico suprimido, `+3` base e resistência `5 Ext` preservados quando vestida e não fundida) e sobreposição sem empilhamento (`computeEffectiveEnergyResistanceWithArmor`, `Math.max`). |
| `lib/rules/armor-dragonshape/charges.ts` | Ledger diário por `instanceId` (`ArmorDragonshapeDailyChargeLedger`), guard fail-closed por contexto de persistência (`canPersistDragonshapeActivationInContext`), consumo atômico idempotente (`consumeArmorDailyCharge`), recarga restrita exclusivamente a descanso legítimo/novo dia autoritativo (`resetArmorDailyChargesOnLegitimateRest`), transferência preservando estado gasto (`transferArmorChargeRecord`) e sanitizador retrocompatível para saves legados (`sanitizeDragonshapeChargeLedger`). |
| `lib/rules/armor-dragonshape/transformation-contract.ts` | Planejador fail-closed da ativação (`planArmorDragonshapeActivation` — permite ativar mesmo com `wildShapeUsesRemaining === 0`, consome carga só após passar em espaço/footprint, jamais gasta FS normal), relógio de 7h (`tickArmorDragonshapeDuration`, `25.200 s` / `4.200 rodadas`, imune a pause/reload), retorno voluntário/expiração/morte/AMF (`planArmorDragonshapeRevert`) e bloqueio de desequipar/trocar armadura enquanto fundida (`canUnequipOrSwapArmorDuringDragonshape`). |
| `lib/rules/armor-dragonshape/armor-dragonshape.test.ts` | Suíte unitária focal cobrindo 10 variantes, schemas Zod, prova contra dupla soma `+3`/ACP, alinhamento real dos 26 dragões em `MONSTERS` e tokens únicos, todos os gates (FS, companheiro, cor, porte, DV Druida 8 vs nível 13/NC 7, familiaridade, ação, cura, meld, Multiforme, Ex/Su/Sp), resistência 5 Ex + AMF + não-empilhamento, carga diária, idempotência, transferências, recargas ilegítimas, 7h e retorno. |

### Conferência Mecânica Realizada (Draconomicon 3.5 pp. 117–118 + SRD 3.5)

- **Base**: Gibão de Peles (*Hide Armor*) **dragoncraft +3**, sem metal (legal para Druida).
- **Preço**: `23.165 PO` = `2.316.500 PC`; **Peso**: `25 lb`; **NC**: `7º`; **Aura**: Transmutação moderada.
- **CA e penalidades**: `+3` base + `+3` aprimoramento mágico = **`+6` CA total** (separados em `armorStats.armorBonus: 3` e `bonuses: [{ target: "ac", bonusType: "enhancement", amount: 3 }]` para jamais somar `+3` duas vezes); categoria efetiva **Leve** para deslocamento (`30 pés / 20 pés`, mantendo `DES máx. +4` e `falha arcana 20%`); `ACP = -1` (`-3` base reduzido em `2` por *dragoncraft*, já incluindo obra-prima — sem bônus `masterwork` duplicado).
- **Resistência 5 (Ext)**: ácido (`black`, `copper`, `green`); frio (`silver`, `white`); eletricidade (`blue`, `bronze`); fogo (`brass`, `gold`, `red`). Não empilha (`Math.max`), não é bônus em TR, não é RD universal e funciona em Campo Antimagia quando vestida e não fundida.
- **Transformação**: exige habilidade de classe **Forma Selvagem** (não cria FS); **1/dia por instância**, dragão verdadeiro **Pequeno ou Médio da mesma cor**, por até **7 horas** (`25.200 s` / `4.200 rodadas`), **sem consumir usos normais de Forma Selvagem**.

---

## 2. Achados Críticos da Auditoria (Pré-requisitos e Ajustes para a Fase B)

1. **Dependência direta do fix de `adapters.ts` na branch Wild/Clasp (`f876adea`)**:
   - Na `origin/main@11d609e1`, `lib/data/compendium/adapters.ts` (`typedBonusesToLegacyItemBonuses`) omite `{ target: "ac", bonusType: "enhancement" }`.
   - A branch `feat/neon-equipamento-forma-selvagem-2712@f876adea` já corrige esse encaminhamento e protege contra soma dupla em `lib/data/srd/items.ts`.
   - **Ação na integração**: integrar **somente após** Wild/Clasp pousar na `main`, e imediatamente validar que `resolveLoadout` devolve `armorBonus: 6`, `armorEnhancement: 3`, `armorCheck: -1`, `effectiveMaxDex: 4`, `arcaneSpellFailure: 20` e `armor.kind: "light"`.
2. **5 dragões Médios com overlay curado sem ataques de asa em `lib/data/srd/monster-abilities-phase5.ts`**:
   - `black-dragon-young`, `blue-dragon-young`, `green-dragon-young`, `red-dragon-wyrmling` e `white-dragon-young` possuem `2 Wings` no `fullAttackText` do SRD (MM 3.5 p. 69), mas o overlay de fase 5 atualmente declara apenas mordida + 2 garras (enquanto os demais dragões Médios derivam mordida + 2 garras + 2 asas).
   - **Ação na Fase B**: reconciliar esses 5 overlays para paridade com o SRD (sem jamais liberar sopro/imunidades para formas transformadas).
3. **`armor-hide` no gerador de compêndio**:
   - Em `lib/data/compendium/generated/armors.json`, `armor-hide` ainda aparece com `materialBase: "metal"` (correção para `"leather"` já mapeada no fechamento do Wild/Clasp) e não consta em `LEGACY_ARMOR_IDS` (`lib/data/srd/equipment.ts`). A instância de `Armor of Dragonshape` sempre embute `resolved.armorStats` completo, evitando dependência de fallback legado.
4. **Clipes 3D dos 10 GLBs `dragao-codex*.glb`**:
   - Todos os 26 IDs já possuem `tokenStatus: "unique"`. Na integração de renderização, aplicar estritamente `ALLOWED_DRAGONSHAPE_ANIMATION_CLIPS` e nunca disparar `Dragon_Breath` ou `Dragon_Tail_Slap`.

---

## 3. Pendências de Adjudicação antes da Liberação em Produção

| # | Tema | Padrão Conservador no Módulo | Decisão Pendente |
|---|---|---|---|
| 1 | **Cor do item de Jardel** | Nenhuma cor assumida; 10 variantes suportadas | Confirmar cor real com mestre/jogador antes de qualquer compra/entrega/débito |
| 2 | **Teto de DV** | `druid-level` (Druida 8 para Summit -> 11 formas `<= 8 DV`, ao menos 1 por cor; nunca nível 13 nem NC 7) | Confirmar se permanece `druid-level` ou override explícito do Mestre |
| 3 | **Familiaridade dracônica** | `require-familiar-dragon` | Definir lista de formas/cores familiares ou dispensar para a cor da armadura (`exempt-same-color`) |
| 4 | **Cura na entrada** | `none` (sem cura grátis) | Confirmar se entra sem cura ou com cura de 1 noite de descanso (`wild-shape-rest-heal`) |
| 5 | **Resistência 5 (Ext) fundida** | `suppressed-while-melded` | Confirmar se fica suprimida enquanto a armadura está fundida ou ativa na forma dracônica |
| 6 | **Multiforme (Metamorfo Nv 5)** | `blocked` | Manter bloqueado ou autorizar `same-color-small-medium-only` (sempre sem renovar 7h, sem cura e sem recarga) |
| 7 | **Dissipação** | `su-like-not-dispellable` (AMF sempre suprime forma e `+3` mágico; Ex 5 fica ativa em AMF quando vestida) | Confirmar se `Dispel Magic` direcionado ao item suprime por 1d4 rodadas |

---

## 4. Plano de Integração Serial Pós-Wild/Clasp

**Regra de sequenciamento:** aguardar o merge e QA de `Wild / Wilding Clasp` na `main`; criar branch de integração serial a partir da nova `main`, trazendo `lib/rules/armor-dragonshape/` sem conflitos. **Nenhuma nova migração SQL é necessária** (todos os campos novos são aditivos em snapshots JSONB com sanitização retrocompatível).

### Etapa 1 — Tipos, Catálogo, Loja e Ficha (B1)

1. **`lib/rules/types.ts`**:
   - Estender `TransformationSourceKind` com `"armor-dragonshape"`.
   - Adicionar campos opcionais aditivos em `ActiveTransformation`: `armorInstanceId?: string`, `armorItemId?: string`, `dragonshapeColor?: DragonshapeColor`, `armorResistanceActiveWhileMelded?: boolean`.
   - Adicionar campo opcional aditivo em `HeroVitals`: `armorDragonshapeCharges?: ArmorDragonshapeDailyChargeLedger`.
2. **Catálogo e Compêndio**:
   - Registrar as 10 variantes `armor-dragonshape-<cor>` via `buildArmorOfDragonshapeCompendiumEntry` / `buildArmorOfDragonshapeCatalogItem` em `lib/data/srd/magic-items.ts` e `scripts/compendium/parsers/magic-items.ts`, regenerando `lib/data/compendium/generated/*.json` apenas em janela serial com `compendium:build`.
   - Manter `support: "partial"` durante B–D; promover a `"automated"` apenas após aprovação completa da Fase E.
3. **Loja (`lib/server/gm-copilot/shop-catalog.ts`, `lib/server/shop-cart.ts`)**:
   - Expor as 10 variantes com busca PT/EN, filtro/seletor obrigatório de cor na compra (`2.316.500 PC`), comparação de CA (`+6`), DES máx (`+4`), ACP (`-1`), ASF (`20%`), deslocamento (`30/20`) e resistência `5 (Ext)`.
   - Bloquear compra sem variante de cor canônica, impedir `charges` destrutivo, proibir `Wilding Clasp` no slot `armor` e não herdar `Wild` automaticamente.
   - Em `lib/server/economy-locks.ts`: incluir instâncias e estado do ledger relevante no `computeCharacterEconomicStateHash`.
4. **Ficha e Breakdowns (`lib/rules/effective-sheet.ts`, `lib/rules/stat-breakdowns.ts`, `lib/rules/wild-shape-equipment.ts`, `components/sheet/*`)**:
   - Exibir resistência `5 (Ext)` com estado `Ativa` / `Suprimida (fundida)` / `Inativa (mochila)` e tooltip de origem (separada de TR e RD).
   - Exibir seção/aba dedicada **Forma Dracônica (Armadura)** separada de Forma Selvagem normal, com indicador `1/1` ou `0/1`, texto do próximo reset legítimo, formas elegíveis da cor e motivo explícito de cada forma bloqueada.
   - Bloquear desequipar/trocar armadura na UI e no backend enquanto `activeTransformation.sourceKind === "armor-dragonshape"` (`canUnequipOrSwapArmorDuringDragonshape`).

### Etapa 2 — Motor de Transformação, Resistência, Visibilidade e Vida (B2)

1. **`lib/rules/transformation.ts` e `lib/rules/combat/engine.ts`**:
   - Integrar `planArmorDragonshapeActivation`, `tickArmorDragonshapeDuration` e `planArmorDragonshapeRevert` no pipeline de comandos autoritativos do motor (rejeitando qualquer cor/carga/duração enviada unilateralmente pelo cliente).
   - Reconciliar os 5 dragões Médios em `lib/data/srd/monster-abilities-phase5.ts` (asas do SRD).
   - **Invariantes de Vida (PV)**:
     - CON da forma dracônica nunca altera `maxHp` nem `hp` (errata Alternate Form 3.5).
     - Cura inicial = `0` no padrão conservador (`initialHealPolicy: "none"`).
     - Corpo Mórfico (Metamorfo de Guerra Nv 2): `+2 PV` atuais e máximos por DV (`+26 PV` no nível 13), aplicado uma única vez ao entrar e subtraído exatamente no retorno/expiração/morte (`removeMorphicBodyHpBonus`), sincronizando condições vitais sem drift.
     - Reversão nunca cura, nunca devolve carga diária e nunca mexe em `wildShapeUsesRemaining`.
   - **Resistência Elemental (`lib/rules/spells/p1a-rules.ts`, `lib/rules/spells/r2-damage/shared.ts`)**:
     - Conectar `resolveArmorDragonshapeEnergyResistance` + `computeEffectiveEnergyResistanceWithArmor` na resolução de dano elemental direto e de magias (sobreposição `Math.max`, preservando `Resistir a Energia` maior, mantendo resistência 5 Ex em AMF quando vestida e não fundida).
   - **Visibilidade / Fog of War / Log Público (`lib/rules/combat-vision.ts`, `lib/campaign/vision.ts`, `components/arena/*`, `components/gm-campaign/*`)**:
     - Eventos de ativação, retorno, ataques e banners respeitam a visibilidade/Fog do observador (jogadores não veem transformação de ator oculto pela névoa; nenhum vazamento de inventário entre contas).
     - Mestre visualiza o estado autoritativo completo (instância, carga `0/1`, política de adjudicação ativa e alertas de pendência).
   - **Renderização 3D e Voo**:
     - Reutilizar `dragao-codex*.glb` existentes com `sizeScale("small" | "medium")`, elevação/voo via infraestrutura existente (`lib/rules/flight.ts`) e filtro de clipes (`ALLOWED_DRAGONSHAPE_ANIMATION_CLIPS`).

### Etapa 3 — Snapshots (Casco/Campanha/Arena), CAS, Transfers e Carga Diária (C)

| Superfície / Snapshot | Armazenamento da Carga Diária (`instanceId`) | Guarda de Concorrência / CAS | Regra de Reset / Isolamento |
|---|---|---|---|
| **Casco / Ficha Global** (`characters`, Forja, Loja) | Instância imutável em `inventoryInstances` (sem `charges` destrutivo); sem ativação direta no casco | `revision` + `shopRevision` + `checkMcpCharacterActiveStateTx` | Nunca altera retroativamente snapshots de sessões/saves ativos |
| **Mesa GM** (`gm_hero`, `gmSession`, `gmEncounterRun`) | `HeroVitals.armorDragonshapeCharges` + `ActiveTransformation` no estado autoritativo da sessão | `gmSession.revision` CAS + `idempotencyKey` no comando | Recarrega apenas em descanso longo autorizado do Mestre (`restEpoch` monotônico) e somente para heróis presentes que completaram o descanso |
| **História Solo / Coop** (`CampaignSaveV1`, `journey-resources.ts`) | Ledger em `journeyResources` / `HeroVitals` por `instanceId` + `JourneyClockState` (`day`, `elapsedSeconds`, `restEpoch`) | `save.revision` CAS + `idempotencyKey` | Avança 7h continuamente entre encontros/viagens; recarrega apenas em descanso legítimo (`long-rest-legitimate`) ou virada autoritativa de dia (`new-game-day-authoritative`) |
| **Arena Persistente** (`arena`, `rewards.ts`, `progression.ts`) | Ledger no snapshot persistente da arena; **excluir** `armor-dragonshape-*` de `usedItemInstances` destrutivos em `progression.ts` | `arena` revision/lock + `idempotencyKey` no comando e no settlement | Não recarrega ao trocar de estágio/combate, recarregar página ou reconectar; preserva carga gasta entre encontros do mesmo dia |
| **Arena Sandbox / Local** | Snapshot isolado (`isIsolatedSandbox: true`, `writesGlobalEconomy: false`) | Lock local de turno / snapshot | Treino isolado apenas; **jamais** escreve na ficha/economia global. Rotas locais sem ledger seguro permanecem bloqueadas (`canPersistDragonshapeActivationInContext` fail-closed) |

**Regras obrigatórias de Transferência (`lib/server/trades.ts`, `lib/game/gm-campaign/loot.ts`, `lib/server/shop-cart.ts`):**
- Bloquear trade, venda, descarte ou troca de armadura enquanto a transformação dracônica daquela instância estiver ativa.
- Ao transferir/trocar a armadura entre personagens (ou transferir entre mochila/tesouro/herói), invocar `transferArmorChargeRecord` na mesma transação CAS para mover o registro de `instanceId`: se estava `0/1`, o destinatário recebe `0/1` com `transferredWhileSpent: true`.
- Recompra/devolução da mesma instância preserva o ledger gasto; venda comum (`50%`) remove a instância antiga, e compra nova legítima (`23.165 PO` cheios) emite nova `instanceId` distinta com `1/1`.
- Companheiros animais permanecem 100% isolados (não compartilham inventário, carga nem transformação).

### Etapa 4 — MCP e UX Integrada (D + E)

1. **MCP (`lib/server/gm-copilot/economy-tools.ts`, `shop-cart.ts`, `mcp-character-active-state.ts`)**:
   - Incluir descoberta das 10 variantes no catálogo MCP com preview/approve/execute, ACL por conta, OAuth grants, `expectedRevision` e sanitização de logs.
   - Rejeitar `itemId` sem cor, variante adulterada, revisão stale e acesso a personagem de outra conta (403/negação sem vazar inventário).
   - Manter transformação via MCP indisponível fora de contexto autorizado de combate/sessão; jamais prometer escrita em História Solo local não observável pelo servidor.
2. **UX Desktop (1280) e Mobile (390)**:
   - Reutilizar ActionBar, modal de transformação e renderer 3D nas 3 superfícies (Arena, História, Mesa GM) sem bloquear toque/zoom ou reduzir fonte.
   - Exibir claramente fontes distintas (Forma Selvagem normal vs Armadura da Forma Dracônica), forma normal, forma ativa e estado pós-retorno.

### Etapa 5 — QA Serial Final (antes de promover `support: "automated"` ou fazer deploy)

- Rodar em janela serial com disco livre **> 6 GiB**, `maxWorkers=1` inicialmente e depois suíte integrada, PG descartável com 2 contas reais sintéticas (sem jamais tocar o banco real de Rogério/Jardel) e navegador desktop/mobile:
  1. Matriz cor × porte × DV × familiaridade × sem Forma Selvagem × companheiro.
  2. Uso diário independente (`wildShapeUsesRemaining === 0` ativa sem erro; FS normal intacta), replay com mesma `idempotencyKey`, falha por falta de espaço sem gastar carga.
  3. 7h (`25.200 s`), avanço entre combates, pause/reload sem drift, retorno voluntário, morte, AMF (suprime forma e `+3` mágico, mantém `+3` base e resistência 5 Ex quando vestida e não fundida).
  4. Resistência 5 (Ext) contra dano direto e magias, não empilhamento com `Resist Energy 20` / resistência inata maior, integração com Wild/Clasp nos demais slots.
  5. Voo + mordida/garras/asas reais, zero sopro/Su/Sp/Ex-SQ, PV com e sem Corpo Mórfico (`+26` entrada / `-26` saída exatos).
  6. Transferência/trade/venda/recompra/re-equip, load/reload/reconexão, descanso legítimo vs interrompido/curto, isolamento de snapshots (Global vs GM vs Story vs Sandbox) e ACL/CAS MCP em 2 contas.

---

## 5. Plano de Rollback Seguro

1. **Rollback desta Fatia A/B isolada**:
   - Reverter apenas o commit de `feat/armor-dragonshape-2712` (remove `lib/rules/armor-dragonshape/` e este documento). Impacto zero em produção, catálogo, runtime, UI ou banco de dados.
2. **Rollback após integração serial (Fases B–E) — sem perda de dados nem migração reversa**:
   - **Sem DDL destrutivo**: como o plano não introduz migrações SQL (apenas campos opcionais em JSONB), não existe necessidade de `DROP COLUMN` ou downgrade de schema.
   - **Nível 1 (Kill-switch de ativação / downgrade para `reference`)**:
     - Rebaixar `support` das 10 variantes para `"reference"` e bloquear o handler `"armor-dragonshape"` no motor/loja/MCP.
     - Qualquer personagem já com uma forma `"armor-dragonshape"` ativa em snapshot pode ser revertido com segurança via `revertTransformationOnCombatant` / `planArmorDragonshapeRevert` para `baseSnapshot` (preservando PV/dano real, removendo `morphicBodyHpBonus` exatamente e mantendo a instância no inventário sem perder PO).
   - **Nível 2 (Reversão de commit de integração)**:
     - Reverter o(s) merge commit(s) da integração serial. Saves/sessões que eventualmente contenham `armorDragonshapeCharges` em JSONB continuam desserializando sem erro (campo opcional ignorado / sanitizado), e nenhuma ficha real de Jardel/Rogério terá sido alterada antes de homologação e confirmação explícita da cor.
