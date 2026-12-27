# DVinte — Plano Prioritário: Retorno de Companheiro Morto no Modo História

**Status:** proposta para revisão e decisões (Etapa 1 — auditoria, decisões e diagnóstico de recursos).  
**Base auditada:** `main` em `86affb7d` (27/12/2026) · SRD 3.5 local fixado no commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1` (`lib/data/compendium/generated/{spells,classes,goods,rules}.json`).  
**Worktree isolada:** `dvinte-plano-retorno-companheiro-2712` (`docs/plano-retorno-companheiro-morto-2712`).  
**Escopo prioritário:** Modo História Solo e Co-op (Valdória).  
**Integrações futuras explícitas:** Mesa GM (`gm_campaign` / `hero_companion`) e fronteira da Arena (Local/Online/PvP/Sandbox).  
**Restrições desta etapa:** nenhum arquivo compartilhado alterado (`lib/rules/combat/engine.ts`, `lib/campaign/out-of-combat.ts`, `lib/rules/types.ts`, `lib/rules/companions.ts`), nenhum build concorrente, nenhum acesso ou alteração a saves/fichas reais de Rogério ou de outros jogadores.

---

## 1. Problema observado e auditoria do código atual

Ao abrir **Preparar grupo** em um save do Modo História com um grupo equivalente a **Summit Porter (Druida), Ramza (Clérigo), Gunther (Guerreiro) e Dino Sauro (Companheiro Animal) marcado como Morto**, o jogador encontra o cartão do companheiro apenas com o rótulo `Morto`, **sem nenhum CTA** e **sem explicação de bloqueio ou caminho legal de retorno**. O descanso (`Acampar e descansar`) **corretamente não ressuscita** o companheiro.

### 1.1 O que já existe e está correto (não regredir)

| Arquivo / função | Comportamento auditado | Veredito |
|---|---|---|
| `lib/campaign/companions.ts` (`syncStoryCompanionsFromCombat`, `restStoryCompanions`, `reconcileStorySaveCompanions`) | Grava morte via `recordAnimalCompanionDeath`, ignora mortos em `restStoryCompanions` e nunca ressuscita nem reinjeta companheiro morto em reload ou troca de cena. | **Correto — preservar.** |
| `lib/campaign/rest.ts` (`applyCompletedJourneyRest`, `heroNaturalHealAmount`) | Bloqueia cura natural e recarga de magias para mortos; não remove morte nem níveis negativos no descanso. | **Correto — preservar.** |
| `lib/campaign/encounter.ts` (`buildCampaignChapterCombat`) | Sob `journeyResourcesVersion === 1`, não injeta companheiro morto no combate e não inventa ressurreição artificial a `1 PV`. | **Correto — preservar.** |
| `lib/rules/spells/runtime-contract.ts` (`spellMandatoryResourceBlockReason`) | Mantém bloqueio fail-closed para magias com componente material/XP obrigatório sem consumo suportado (`stoneskin`, `shield-other`, `restoration`, `restoration-greater`, `true-seeing`). | **Correto — estender no mesmo padrão.** |
| `lib/rules/spells/p1b-healing-dispel.test.tsx` | Garante que *Restauração* e *Restauração Maior* jamais removem `deathLostLevels` ou `deathLostCon`. | **Correto — estender para `deathLostHd` de companheiros.** |

### 1.2 Lacunas e defeitos estruturais encontrados na auditoria

1. **Card morto sem ação nem diagnóstico (`components/campaign/PartyResourcesPanel.tsx` L311–336):** renderiza apenas `🐾 {comp.name} (Companheiro)` e `Morto`, sem CTA, sem causas de bloqueio e sem acesso às rotas legais. Além disso, `describePartyReadinessSummary()` (`lib/campaign/out-of-combat.ts` L1381–1415) percorre somente `heroViews` e omite companheiros mortos do resumo de prontidão.
2. **Alvo morto ausente do contexto fora de combate (`lib/campaign/out-of-combat.ts` L297–345):** `buildOutOfCombatSyntheticState()` filtra companheiros via `getActiveStoryCompanionsForParty()`, que exclui `status !== "active"` e `isCompanionOfficiallyDead(vitals)`. Assim, um companheiro morto nem sequer entra como alvo elegível de inspeção ou ritual.
3. **Unicidade excessiva em `parseStoryCompanions()` (`lib/campaign/companions.ts` L374):** rejeita dois registros com o mesmo par `(ownerEntityId, kind)` **independentemente do status**. Isso **diverge do índice parcial real do PostgreSQL** (`lib/db/schema/companions.ts` L68: `WHERE status IN ('active', 'bonding')`) e hoje **impediria** manter o animal morto arquivado junto ao novo animal vinculado pelo ritual de 24h do Druida!
4. **Modelo incompleto do ritual de 24h (`lib/rules/companions.ts` L719–785):** `recordAnimalCompanionDeath` grava `bondingHoursRemaining: 24` e `canStartNewCompanionBond` verifica apenas `elapsedGameHoursSinceLossOrDismissal < 24` (cooldown passivo após a morte). Pelo SRD 3.5, o Druida não "espera 24h passivamente": ele precisa executar **uma cerimônia de 24 horas ininterruptas de oração**.
5. **Faltam metadados de morte baseados no relógio de jogo (`lib/rules/companions.ts`, `lib/rules/types.ts`):** `CompanionVitals` registra apenas `deathRecordedAt` (ISO de relógio de parede). Faltam:
   - `deathAtElapsedSeconds` (instante no `journeyClock`, obrigatório para validar o limite `1 dia/NC` de *Reviver os Mortos* sem usar tempo de parede);
   - `deathCause` (`"hp-damage" | "death-effect" | "disintegrate" | "turned-undead" | "old-age" | "unknown"`);
   - `bodyState` (`"whole" | "partial" | "destroyed" | "left-behind"`);
   - `deathLostHd` e `deathLostCon` (penalidades permanentes de morte em companheiros);
   - `gentleReposeUntilElapsedSeconds` (gancho futuro para *Repouso Tranquilo*);
   - `replacedByCompanionId` / `replacesCompanionId` (rastreabilidade explícita de substituição).
6. **Penalidades `deathLostLevels` / `deathLostCon` ainda não reduzem atributos/estatísticas em runtime:** `HeroVitals.deathLostLevels` e `HeroVitals.deathLostCon` já são sanitizados e copiados para `Combatant` (`lib/game/gm-campaign/engine.ts` L254–255/535–536, `lib/rules/effective-sheet.ts` L887–888, `lib/campaign/journey-resources.ts` L527–533), **mas nenhuma fórmula em `effective-sheet.ts` nem em `computeAnimalCompanionSheet()` aplica a redução efetiva de DV/nível, PV máx., BBA, TRs, CON ou CD de veneno**. Sem corrigir isso, a penalidade de *Reviver os Mortos* / *Ressurreição* seria apenas cosmética após reload e na próxima luta.
7. **Ausência de componentes materiais caros no catálogo (`lib/data/compendium/generated/goods.json`):** o compêndio possui `holy-water` e `spell-component-pouch` (que, por SRD, **não** contém componentes com custo especificado), mas **não possui diamantes/gemas valoradas** para consumo em magias de 5.000 PO / 10.000 PO / 25.000 PO. Além disso, o Modo História atualmente gera pouquíssimo ouro (`goldCp`) em loot e não possui loja/mercador próprio.

---

## 2. Status da frente P5 (Magias de Utilidade/Ritual) e prevenção de duplicação

Auditoria de `docs/plans/automacao-integral-magias-srd35.md`, `docs/plans/automacao-integral-magias-srd35-inventario.csv`, `docs/plans/magias-execucao-paralela.md`, `docs/plans/magias-rotas-consulta-2612.md`, `lib/rules/spells/` e todas as branches/worktrees ativas:

| Item | Onda no plano mestre | Estado atual em `main` (`86affb7d`) | Branches / worktrees em andamento | Decisão anti-duplicação |
|---|---|---|---|---|
| `raise-dead` (Reviver os Mortos) | `P5-utilidade-adjudicacao` | `reference` · sem handler | Nenhuma | Entra no sublote canônico **P5-A** (`lib/rules/spells/p5-resurrection/`). |
| `resurrection` (Ressurreição) | `P5-utilidade-adjudicacao` | `reference` · sem handler | Nenhuma | Entra no sublote canônico **P5-A** (`lib/rules/spells/p5-resurrection/`). |
| `true-resurrection` (Ressurreição Verdadeira) | `P5-utilidade-adjudicacao` | `reference` · sem handler | Nenhuma | Contrato/spec fechado em **P5-A**; prioridade de UI/QA em 5º e 7º. |
| Demais 12 magias de P5 (`speak-with-dead`, `scrying`, `divination`, `commune`, `teleport`, `time-stop`, `wish`, `miracle`, `gate`, etc.) | `P5-utilidade-adjudicacao` (`detect-magic` já entregue em R1) | `reference` · 0/15 implementadas | Nenhuma | Permanecem em P5-B+ no plano mestre; não inflar escopo desta entrega. |
| `reincarnate` (Druida 4) | `P6-triagem-por-familia` | `reference` · sem handler | Nenhuma | **Não automatizar como retorno idêntico:** cria corpo de outra espécie e exige tabela não-humanoide do Mestre. Fica documentada como adjudicação manual/GM. |
| `gentle-repose` (Clérigo 2 / Feit-Mago 3) | `P6-triagem-por-familia` | `reference` · sem handler | Nenhuma | Reservar campo `gentleReposeUntilElapsedSeconds` no contrato; execução fica para sublote posterior (ou serviço simples de templo de 2º círculo). |

### Coordenação obrigatória com frentes concorrentes

Worktrees ativas que tocam áreas adjacentes e **não devem sofrer conflito nesta etapa**:
- `dvinte-dino-poison-fort-p0-2712` (`fix/dino-poison-fort-p0-2712`) — veneno e Fortitude do Dino (mexe em lógica compartilhada de combate/companheiro/veneno).
- `dvinte-qa-spells-r4-cohorts57-2712` e `dvinte-spells-r4-divine-words-2612` — coortes de magias e R4 (`lib/rules/spells/*`, `lib/rules/types.ts`, `lib/server/gm-campaign/store.ts`).
- `dvinte-mcp-grimorio-downtime-plan-2612` (`feat/mcp-grimoire-hold-guard-b2b-2612`) e `dvinte-equipamento-forma-selvagem-2612`.

**Regra de arquitetura anti-duplicação:** seguir o mesmo padrão comprovado por **R1 (`lib/rules/spells/r1-utility/`)**:
1. Toda regra determinística de ressurreição vive em **um único módulo puro** `lib/rules/spells/p5-resurrection/` (especificações SRD verificadas, validador de elegibilidade, cálculo de custo/tempo/penalidades, gerador de eventos canônicos e contrato de adaptador).
2. O Modo História (`lib/campaign/companion-return.ts`), a Mesa GM futura (`lib/server/gm-campaign/`) e futuras ondas de P5 consomem **esse único módulo**, sem criar uma "segunda engine de ressurreição" dentro de `lib/campaign/` nem editar `lib/rules/combat/engine.ts` ou `lib/campaign/out-of-combat.ts` antes da convergência das frentes de magias/veneno.

---

## 3. Auditoria SRD 3.5 e Especificação dos Três Pilares

### 3.1 Pilar 1 — *Reviver os Mortos* (Clérigo 5º) e *Ressurreição* (Clérigo 7º) via Clérigo

Regras conferidas diretamente em `lib/data/compendium/generated/spells.json` e `rules.json` (`rule-sa-death-attacks`, `rule-sa-level-loss`):

| Atributo SRD 3.5 | `raise-dead` (Reviver os Mortos) | `resurrection` (Ressurreição) | `true-resurrection` (Ressurreição Verdadeira — contrato P5-A) |
|---|---|---|---|
| **Lista / Círculo** | Clérigo **5º** (NC mín. 9, SAB ≥ 15) | Clérigo **7º** (NC mín. 13, SAB ≥ 17) | Clérigo **9º** (NC mín. 17, SAB ≥ 19) |
| **Conversão espontânea de cura** | **Proibida** (não é magia *Cure*). | **Proibida**. | **Proibida**. |
| **Componentes** | V, S, M, DF — **diamantes ≥ 5.000 PO** (consumidos). | V, S, M, DF — **aspersão de água benta + diamantes ≥ 10.000 PO** (consumidos). | V, S, M, DF — **aspersão de água benta + diamantes ≥ 25.000 PO** (consumidos). |
| **Tempo de conjuração (`journeyClock`)** | **1 minuto (`60s`)** | **10 minutos (`600s`)** | **10 minutos (`600s`)** |
| **Alcance / Alvo** | Toque (`5 pés`), 1 criatura morta tocada. | Toque (`5 pés`), pequena porção do corpo na morte. | Toque / identificação inequívoca (sem restos mortais). |
| **Prazo desde a morte** | `≤ 1 dia / NC` (`casterLevel × 86.400s`), descontando *Gentle Repose*. | `≤ 10 anos / NC` (`casterLevel × 10 × 365 × 86.400s`). | `≤ 10 anos / NC`. |
| **Condição do corpo** | **Corpo inteiro obrigatório** (`bodyState === "whole"`). Partes ausentes permanecem ausentes. | **Porção do corpo** (`whole` ou `partial`, inclusive pó de *Desintegrar*). | **Não exige restos** (`whole`, `partial` ou `destroyed`). |
| **Alvos / causas elegíveis** | **Animal (Companheiro Animal) é elegível.** Bloqueia: `death-effect`, transformado em morto-vivo, `old-age`, `Construct`, `Elemental`, `Outsider`, `Undead`. | **Animal é elegível.** Aceita `death-effect` e morto-vivo destruído. Bloqueia: `old-age`, `Construct`, `Elemental`, `Outsider`, `Undead` ativo. | Inclui `Elemental` e `Outsider`. Bloqueia: `old-age`, `Construct`, `Undead` ativo. |
| **Alma disposta / TR / RM** | Alma livre e disposta; se disposta, sem TR e abaixa RM. | Idem. | Idem. |
| **Penalidade permanente (irreparável)** | **−1 nível ou −1 DV**; se 1º nível / 1 DV → **−2 CON** (bloqueia se `CON − 2 ≤ 0`). Irreparável por *Restauração* / *Restauração Maior* / descanso. | **−1 nível ou −1 DV**; se 1º nível / 1 DV → **−2 CON** (bloqueia se `CON − 2 ≤ 0`). Irreparável. | **Nenhuma** perda de nível/DV, CON ou magias. |
| **PV imediatos ao retornar** | **PV = número de DVs atuais** (ex.: 5 DV efetivos → **5 PV**, nunca PV cheio!). | **PV cheios** (`newMaxHp` já recalculado após −1 nível/DV). | **PV cheios**. |
| **Atributos / condições / magias do alvo** | Atributo danificado a 0 sobe para 1; cura veneno normal e doença normal; mantém doença mágica/maldição; equipamento intacto; **50% de chance por magia preparada / espaço restante** de perder cada um (heróis conjuradores, via RNG autoritativo; não se aplica a animal não conjurador). | Saúde e vigor completos; sem perda de 50% de magias (somente ajustes de slots pelo nível perdido). | Saúde e vigor completos; sem perda de magias. |

#### Regras de aplicação da penalidade de −1 DV / −2 CON em Companheiro Animal

- Pelo SRD (`raise-dead` + `rule-sa-level-loss`): *"The subject of the spell loses one level (or 1 Hit Die) when it is raised... If the subject is 1st level, it loses 2 points of Constitution instead"*.
- Em `computeAnimalCompanionSheet(ownerBuild, record)`:
  - `baseTotalHd = baseHd + tier.bonusHd` (ex.: Fleshraker com Druida efetivo 5 → `4 + 2 = 6 DV`).
  - `deathLostHd = Math.max(0, record.vitals.deathLostHd ?? 0)` e `deathLostCon = Math.max(0, record.vitals.deathLostCon ?? 0)`.
  - Se, no momento da ressurreição, `effectiveTotalHdBefore > 1`, incrementa `deathLostHd += 1`. Se `effectiveTotalHdBefore === 1`, verifica `effectiveConBefore - 2 >= 1` (senão **bloqueia a ressurreição** por SRD!) e incrementa `deathLostCon += 2`.
  - `effectiveTotalHd = Math.max(1, baseTotalHd - deathLostHd)` e `effectiveCon = Math.max(1, baseAbilities.con - deathLostCon)`.
  - Recalcular deterministicamente **todos** os derivados do companheiro a partir de `effectiveTotalHd` e `effectiveCon`:
    - `canonicalMaxHp` / `maxHp` (redução proporcional pelos DVs perdidos e novo mod. CON — inclusive se houver `legacyAudit.historicalMaxHp`, subtrair a perda de DV/CON proporcional sem permitir ganho grátis!);
    - `bab = Math.floor(effectiveTotalHd * 0.75)`;
    - `saves`: `fort = 2 + Math.floor(effectiveTotalHd / 2) + conMod`, `ref = 2 + Math.floor(effectiveTotalHd / 2) + dexMod`, `will = Math.floor(effectiveTotalHd / 3) + wisMod`;
    - `abilitiesSpec` (ex.: CD do veneno do Fleshraker = `10 + Math.floor(effectiveTotalHd / 2) + conMod`, garantindo consistência com a frente de veneno!);
    - `maxFeats` / `skillPointsBudget` (exibir aviso se talentos/graduações excederem o novo teto de DV).
  - O `deathLostHd` / `deathLostCon` pertence à **instância individual daquele animal** — persiste em reload, descanso, subida de nível do dono e próximas lutas, e **nunca** é apagado por *Restauração* ou *Restauração Maior*.
- **Pergaminho divino (`scroll`) como fonte alternativa legítima:** se o Clérigo (ou personagem com acesso legal à lista / Usar Instrumento Mágico quando suportado) possuir um pergaminho de *Reviver os Mortos* (preço SRD `6.125 PO`, já embutindo `5.000 PO` de diamantes) ou *Ressurreição* (`12.275 PO`), a conjuração consome **1 carga da instância do pergaminho** sem exigir diamantes extras à parte, aplicando as mesmas regras de tempo de conjuração, NC do pergaminho (teste de NC `CD = CL_scroll + 1` se o NC do usuário for inferior), prazo, corpo e penalidades.
- **Unicidade de companheiro ativo:** se o dono já vinculou um **novo** companheiro ativo via ritual de 24h, reviver o companheiro antigo fica **bloqueado** com explicação explícita (*"Summit já possui outro companheiro animal ativo. Libere o companheiro atual antes de retornar o vínculo anterior."*), evitando dois companheiros ativos simultâneos.

---

### 3.2 Pilar 2 — Substituição do Companheiro Animal pelo Ritual de 24h do Druida (e Ranger 4+)

Texto verificado no SRD 3.5 local (`lib/data/compendium/generated/classes.json` → `druid` / `ranger`):
> *"If a druid releases her companion from service, she may gain a new one by performing a ceremony requiring 24 uninterrupted hours of prayer. This ceremony can also replace an animal companion that has perished."*

#### Regras e invariantes obrigatórias

1. **Identidade estritamente separada — NUNCA fingir que é o mesmo animal:**
   - O companheiro falecido (ex.: `Dino Sauro (Teste)`) **permanece com `status: "dead"`** no registro da campanha, recebendo `replacedByCompanionId: <novoId>` e mantendo `deathRecordedAt` / `deathAtElapsedSeconds`. Ele **nunca** é renomeado, curado, deletado nem reutilizado.
   - O ritual cria um **novo registro `AnimalCompanionRecord`** com:
     - novo `id` determinístico (`story_comp_bond_<hash16>`), nunca igual ao do morto;
     - `replacesCompanionId: <mortoId>`;
     - espécie escolhida pelo jogador dentro de `listEligibleAnimalCompanionSpecies(ownerHero)` (validando `effectiveDruidLevel`, ajuste da espécie e talento `natural-bond` apenas se presente);
     - nome explícito digitado pelo jogador (padrão vazio ou sugestão de espécie, **nunca** autopreenchido com o nome do falecido; se o jogador repetir o nome manualmente, exibir confirmação explícita: *"Este é um novo animal com o mesmo nome, não a ressurreição do companheiro falecido"*);
     - truques treinados e truques bônus escolhidos dentro dos limites SRD (`maxBaseTricks`, `maxBonusTricks`), `bardingArmorId: null` (o equipamento/barding do morto não se teletransporta para o novo animal sem ação explícita), `deathLostHd: 0`, `deathLostCon: 0`, e `vitals` novos com PV cheios do novo animal.
2. **Elegibilidade de classe e ator:**
   - Exige `baseDruidCompanionLevel >= 1` (`druidLevel >= 1` ou `rangerLevel >= 4`).
   - Exige dono vivo e consciente (`canHeroActConsciously`) e ausência de outro companheiro `active` ou `bonding` do mesmo dono (se houver um ativo, exige dispensa explícita prévia).
   - Em Co-op, **exclusivamente** o jogador dono do Druida/Ranger pode iniciar e configurar o ritual.
3. **Cerimônia ativa de 24h ininterruptas no `journeyClock` (`86.400s`):**
   - Bloqueada em combate ativo, combate noturno, ameaça `event_cue`, encontro secundário pendente (`mimic`) ou rolagem pendente.
   - Exige local elegível para permanência de 24h (cena/estágio seguro ou acampamento estável; em ambiente selvagem/hostil, sujeito a verificação de risco/interrupção — **se interrompida por ameaça, a cerimônia falha sem criar o companheiro**, mantendo o tempo já transcorrido no relógio e permitindo retomar um novo ciclo de 24h somente depois de resolvida a ameaça!).
   - **Sem reset gratuito de PV ou slots:**
     - Avançar 24h passa por `advanceJourneyGameTime(save, 86_400, ts, ...)`, ticando e expirando buffs ativos e transformações (ex.: Forma Selvagem, buffs de 24h) de **todo o grupo**, e envelhecendo o prazo de decomposição de qualquer cadáver no grupo.
     - O Druida está em **24h ininterruptas de oração**, portanto **não** recebe cura de repouso completo (`2 PV/nv`), **não** ganha recarga mágica repetida fora de sua janela diária legítima, e **nenhum** outro herói recebe cura/reset automático de slots pelo mero botão do ritual (ver Decisão D3 na §6).
4. **Alinhamento de schema e parsing (`parseStoryCompanions`):**
   - Atualizar a regra de unicidade em `lib/campaign/companions.ts` para espelhar `lib/db/schema/companions.ts` (`WHERE status IN ('active', 'bonding')`): múltiplos registros históricos `dead`/`dismissed` permitidos por `(ownerEntityId, kind)`, mas **no máximo 1** registro `active` ou `bonding` por `(ownerEntityId, kind)`.
   - Corrigir `canStartNewCompanionBond()` em `lib/rules/companions.ts` para diferenciar "pode iniciar cerimônia de 24h" (permitido imediatamente após morte/dispensa se não há `active`/`bonding`) de "pode concluir vínculo" (exige `24h` ininterruptas efetivamente concluídas na cerimônia, nunca tempo ocioso sem cerimônia).

---

### 3.3 Pilar 3 — Serviço Narrativo de Templo / Santuário (Condicional em Valdória)

Regra SRD 3.5 local (`lib/data/compendium/generated/goods.json`):
- `spell-2nd-level`: `CL × 20 PO` → *Gentle Repose* (CL 3): **`60 PO`** (`6.000 cp`).
- `spell-5th-level`: `CL × 50 PO` → *Reviver os Mortos* (CL 9): `450 PO` honorário + `5.000 PO` diamantes = **`5.450 PO`** (`545.000 cp`).
- `spell-7th-level`: `CL × 70 PO` → *Ressurreição* (CL 13): `910 PO` honorário + `10.000 PO` diamantes (+ `25 PO` água benta) = **`10.910–10.935 PO`** (`1.091.000–1.093.500 cp`).
- Se o grupo já possuir diamantes físicos elegíveis no inventário da campanha, paga apenas o honorário do templo (`450 PO` ou `910 PO`) e entrega os diamantes consumidos; se o santuário tiver estoque de componentes (cidade/templo principal), pode pagar o total integral em `goldCp`.

#### Condições explícitas — ZERO teleporte e ZERO revive gratuito

O serviço de templo **só aparece elegível** quando **todas** as condições abaixo são satisfeitas (caso contrário, aparece listado com o motivo exato de bloqueio):

| Condição | Regra em Valdória (auditada nos 12 capítulos) |
|---|---|
| **1. Acesso geográfico e narrativo** | Tabela declarativa `STORY_TEMPLE_ACCESS_BY_CHAPTER` (em novo módulo `lib/campaign/temple-services.ts`): <br>• **Cap. 1–2 (Estrada / Moinho):** retorno rodoviário possível ao Santuário de Valdória (`+4h` a `+6h` ida e volta no `journeyClock`, clérigo NPC **NC 9**, até 5º círculo *Reviver os Mortos*). <br>• **Cap. 3–5 (Minas / Catacumbas / Ponte):** retorno custoso a Valdória (`+12h` a `+24h` ida e volta, bloqueado no meio de combate/cerco da ponte); na Cap. 4 (*Irmã Celina, guardiã dos nomes*), opcionalmente serviço local apenas de baixo círculo (`NC 3–5`, *Gentle Repose* `60 PO`, **não** *Reviver os Mortos*). <br>• **Cap. 6–8 (Mata Antiga / Desfiladeiro / Torre):** viagem longa (`+24h` a `+48h` ida e volta) — *Nilo* no Cap. 6 é curandeiro herbalista, **não** clérigo de 9º nível (não vende *Reviver os Mortos* grátis!). <br>• **Cap. 9–12 (Aquedutos / Cidade Sitiada / Campanário / Fenda do Abismo):** **BLOQUEADO** enquanto a cidade está sob cerco ou o grupo está isolado nos subterrâneos/fenda (sem teleporte mágico para templo!). |
| **2. Tempo de viagem + conjuração vs prazo SRD** | O tempo de deslocamento ida e volta + tempo de conjuração (`1 min` ou `10 min`) é somado ao `journeyClock` **antes** de verificar `elapsedSinceDeath <= CL × 1 dia`. Se a viagem estourar o prazo de `9 dias` (CL 9), *Reviver os Mortos* é bloqueado! |
| **3. Corpo presente e causa elegível** | Mesmas regras SRD do Pilar 1 (`bodyState`, `deathCause`, tipo `Animal`/criatura viva elegível, alma disposta). |
| **4. Pagamento real e auditado** | Debita estritamente de `save.party[i].goldCp` / diamantes de `inventoryInstances` da cópia de História (nunca da ficha global `character`, nunca saldo negativo, nunca fiado). Se faltar ouro, bloqueia informando saldo atual e déficit exato (`"Faltam X PO"`). |
| **5. Sem reset colateral** | Avança `journeyClock` (expirando buffs/transformações durante a viagem), aplica penalidade permanente SRD (`−1 DV` / `−2 CON`, PV inicial `= DV` em *Reviver os Mortos*), e **nunca** recupera PV nem slots gastos dos demais heróis. |

---

## 4. UX do Card Morto em "Preparar grupo" (Solo e Co-op · 1280px e 390px)

### 4.1 Estado do card do companheiro morto (`PartyResourcesPanel.tsx`)

Em vez de apenas `🐾 Dino Sauro (Teste) · Morto`, o card exibirá:
- **Cabeçalho:** `🐾 Dino Sauro (Teste)` · `(Companheiro de Summit Porter)` · badge vermelho **`Morto`** + etiqueta temporal (`há 2h · corpo inteiro` ou `morte registrada em save anterior`).
- **Aviso explícito de descanso:** linha curta informativa: *"Descanso não ressuscita companheiros mortos."*
- **Resumo de prontidão do grupo (`describePartyReadinessSummary`):** passa a incluir companheiros mortos (ex.: `Dino Sauro (Teste) morto · grupo com PV cheios · ...`).
- **CTA único no card (compacto para 390px sem overflow):** botão **`Opções de retorno`** (ou **`Ver motivo de bloqueio`** se todas as 3 rotas estiverem indisponíveis no momento), abrindo o modal/sheet **`Retorno de Companheiro Morto`**.

### 4.2 Modal/Sheet `Retorno de Companheiro Morto` (3 abas/blocos claros)

Cada uma das 3 rotas é sempre exibida com estado explícito (**Disponível** ou **Bloqueada — motivo exato**):

1. **Ressurreição por Clérigo do grupo (`Reviver os Mortos` 5º / `Ressurreição` 7º)**
   - Lista cada conjurador divino elegível do grupo (ex.: Ramza) e a situação real:
     - Se bloqueado por preparo: *"Ramza (Clérigo NC 13) não tem Reviver os Mortos (5º) nem Ressurreição (7º) preparado nem pergaminho válido. Prepare em janela de oração válida ou atualize o preparo da ficha após descanso."*
     - Se bloqueado por componente: *"Exige diamantes no valor de 5.000 PO (ou 10.000 PO + água benta para Ressurreição). Inventário atual: 0 PO em diamantes."*
     - Se bloqueado por prazo/corpo/causa: motivo SRD literal (ex.: *"Prazo de 1 dia/NC expirado (10d > 9d)"* ou *"Morto por efeito de morte — exige Ressurreição (7º)"*).
     - Se bloqueado por ownership em Co-op: *"Apenas o jogador de Ramza pode conjurar esta magia (mediante confirmação de Summit Porter)."*
     - Se **disponível**: seleciona ocorrência exata (`preparedEntryId` ou instância de pergaminho) + diamantes a consumir, exibe resumo honesto das consequências (**tempo `+1 min`/`+10 min`**, **−1 DV permanente** ou **−2 CON**, **PV inicial = DVs atuais** em 5º ou **PV cheio** em 7º) e exige clique explícito em **`Confirmar conjuração`**.

2. **Substituir por novo companheiro — Ritual de 24h do Druida**
   - Banner visual permanente de distinção: **"Novo animal · NÃO ressuscita Dino Sauro (Teste)"**.
   - Se bloqueado: explica o motivo exato (*"Somente Summit Porter (Druida 8) pode realizar a cerimônia"*, *"Indisponível durante combate ou incidente de acampamento"*, *"Em Co-op, aguarda prontidão do grupo para avançar 24h no relógio"*).
   - Se **disponível**: formulário com escolha de espécie elegível (mostrando nível efetivo de Druida e resumo mecânico via `computeAnimalCompanionSheet`), nome do novo animal (alerta se coincidir com o nome do morto), truques dentro do limite SRD, prévia de impacto no relógio (`+24h` + lista de buffs que expirarão durante as 24h, deixando claro que **não reseta PV/slots**) e confirmação explícita **`Iniciar cerimônia de 24h`**.

3. **Serviço narrativo de Templo / Santuário**
   - Mostra o santuário alcançável no capítulo atual (ou bloqueio narrativo explícito em Cap. 9–12 / combate), tempo de viagem ida e volta no `journeyClock`, prazo restante após viagem, custo discriminado (`450 PO honorário + 5.000 PO diamantes = 5.450 PO`), saldo real disponível no grupo e penalidades SRD idênticas ao Pilar 1.
   - Nunca exibe botão de execução se faltar acesso narrativo, prazo, corpo ou ouro/diamantes.

---

## 5. Contratos de Autoridade, Ownership, CAS/Idempotência, Relógio e Persistência

### 5.1 Matriz de Ownership e Consentimento (Solo vs Co-op)

| Ação | Solo (local) | Co-op (servidor autoritativo) |
|---|---|---|
| **Conjurar *Reviver os Mortos* / *Ressurreição*** | Jogador escolhe o Clérigo do grupo e confirma gasto + penalidades. | Somente `actorUserId === clericHero.ownerId` pode disparar a conjuração. Se o companheiro pertence a **outro jogador** (`companion.ownerUserId !== actorUserId`), exigir **consentimento explícito do dono do companheiro** (proposta pendente aceita pelo dono com revisão esperada, evitando impor −1 DV ou conflitar com intenção de ritual de 24h!). |
| **Ritual de 24h do Druida (novo companheiro)** | Jogador confirma pelo Druida/Ranger dono. | Somente `actorUserId === druidHero.ownerId` configura/inicia. Como avança `+24h` no `journeyClock` compartilhado (expirando buffs de colegas!), exige prontidão dos demais jogadores online (`readyUserIds`, com o mesmo fallback de ausência `>45s` já homologado em `lib/server/campaign/store.ts` L820–836). |
| **Serviço de Templo** | Jogador confirma viagem, pagadores do grupo e custo. | Iniciado pelo dono do companheiro (`companion.ownerUserId`); se envolver viagem no relógio, exige prontidão dos colegas online (`>45s` fallback); se debitar ouro/diamantes de outro jogador além do dono, exige autorização explícita daquele jogador (jamais sacar `goldCp` de terceiro sem aceite). |

### 5.2 CAS, Idempotência e Concorrência

- **Co-op (`lib/server/campaign/store.ts`):** novos comandos tipados (`companion-return-resurrect`, `companion-return-propose`, `companion-return-consent`, `companion-return-replace-24h`, `companion-return-temple`) entram no mesmo pipeline transacional de `apply()`:
  - `expectedRevision === row.revision` (CAS estrito → HTTP `409 conflict` em corrida);
  - `requestKey` UUID verificado contra `campaignEvent` (`previous(tx, id, actorId, key, command)`) → retry/duplo clique retorna o mesmo recibo sem gastar slot, diamantes, ouro nem duplicar companheiro;
  - `settledKeys` em `save.journeyResources` impede reaplicação no reducer puro;
  - `parseStoryCompanions(..., { strict: true, requireOwnerUserMatch: true })` revalida invariante de no máximo 1 companheiro `active`/`bonding` por `(ownerEntityId, kind)` antes do `COMMIT`.
- **Solo (`lib/campaign/storage.ts`):** `ledgerKey` determinístico gravado em `journeyResources.settledKeys`, bump monotônico de `save.revision`, escrita atômica no slot local. Nunca escreve em `character` global nem em outros slots locais.

### 5.3 Relógio (`journeyClock`), Reload e Próxima Luta

1. **Captura canônica da morte:** toda gravação de morte de companheiro em combate (`syncStoryCompanionsFromCombat`), acampamento dinâmico (`dynamic-camp.ts`) ou exploração/armadilha registra `deathAtElapsedSeconds = save.journeyClock?.elapsedSeconds ?? 0`, `deathCause` e `bodyState`.
2. **Retrocompatibilidade com saves reais já existentes (ex.: save atual do Rogério):**
   - Ao carregar um save onde um companheiro já tem `status: "dead"` sem `deathAtElapsedSeconds`/`deathCause`/`bodyState`, **nunca** mutar o save em disco silenciosamente nem bloquear artificialmente com "causa desconhecida".
   - O avaliador aplica leitura retrocompatível explícita: `deathCause = "hp-damage"`, `bodyState = "whole"`, `deathAtElapsedSeconds = save.journeyClock?.elapsedSeconds ?? 0`, marcando `legacyDeathMetadataEstimated = true` com nota transparente na UI (*"Morte anterior ao registro de relógio; prazo contado a partir do relógio atual do save"*).
3. **Reload (F5) e Próxima Luta (`buildCampaignChapterCombat`):**
   - **Pós-*Reviver os Mortos* (sem cura adicional):** `status: "active"`, `vitals.currentHp = effectiveTotalHd`, `vitals.deathLostHd = prev + 1`, `vitals.conditions` sem `dead`; reload F5 e próximo combate preservam exatamente esses PV, o novo `maxHp`/BBA/TRs/CD de veneno reduzidos por `deathLostHd`, e os slots/diamantes/pergaminho gastos do Clérigo.
   - **Pós-*Ressurreição*:** `status: "active"`, `vitals.currentHp = newMaxHp`, `vitals.deathLostHd = prev + 1`; reload F5 e próximo combate preservam `newMaxHp`, estatísticas reduzidas e recursos gastos.
   - **Pós-Ritual de 24h:** antigo permanece `status: "dead"` + `replacedByCompanionId` (excluído do combate); novo tem `status: "active"` + `deathLostHd = 0`, entra no próximo combate com novo `id`, novo nome, nova espécie/miniatura/truques e PV próprios; `journeyClock` preservado em `+86.400s` com buffs expirados removidos.
   - **Checkpoint / Defeat Retry:** o checkpoint pré-luta da próxima batalha salva o snapshot pós-retorno (`companionsSnapshot`, `partyVitalsSnapshot`, `journeyClockSnapshot`, `journeyResourcesSnapshot`), garantindo que um `retry` após derrota nunca devolva diamantes/ouro/slots nem apague o retorno já consolidado.

---

## 6. Integração Futura Explícita: Arena e Mesa GM

| Superfície | Contrato de integração futura | Limites e proteções obrigatórias |
|---|---|---|
| **Arena (Local, Online, PvP, Sandbox)** | Mortes durante partidas da Arena continuam **efêmeras** (não gravam `status: "dead"` em `hero_companion`). Companheiros já `dead` na ficha global continuam bloqueados de entrar (`validateArenaCompanionRoster`, `startArenaCombat`, `arena-sandbox/resolver.ts`). | **Não** liberar `raise-dead` (1 min) / `resurrection` (10 min) em combate da Arena nem consumo de diamantes/ouro persistentes na Arena; manter `support` honesto (`reference` ou `partial` restrito a `story` quando homologado). |
| **Mesa GM (`gm_campaign`, `hero_companion`)** | Reutilizará o mesmo módulo puro `lib/rules/spells/p5-resurrection/` + a mesma regra de cerimônia de 24h (`lib/rules/companions.ts`). Comandos futuros dedicados: `gm_cast_resurrection`, `gm_start_companion_bonding`, `gm_complete_companion_bonding`, `gm_temple_resurrection`. | Aproveita o índice parcial já existente `WHERE status IN ('active', 'bonding')` em `hero_companion`, o relógio da mesa e a autoridade do Mestre para arbitrar `bodyState`, alma disposta, *Reincarnate* (com tabela do Mestre) e acesso a templos da campanha. Projeção respeita sigilo (`gmPrivateNotes`). **Copiloto MCP permanece fail-closed** (não gasta diamantes/ouro nem substitui companheiro de PC sem autorização explícita). |
| **Ficha Global (`character`)** | Nunca modificada por morte, ressurreição, substituição ou gasto ocorridos no Modo História. A montagem pendente de `CompanionPanel` na ficha global (backlog de `docs/plans/README.md`) herdará o histórico de companheiros `dead`/`dismissed` + `active` sem duplicar regras. | Isolamento total comprovado em testes PG descartáveis (`character` hash/revisão inalterados antes e depois). |

---

## 7. Diagnóstico de Recursos Necessários e Decisões para Aprovação

### 7.1 Diagnóstico objetivo dos recursos necessários para a implementação

| # | Recurso necessário | Estado atual auditado | O que falta construir | Bloqueante para qual pilar? |
|---|---|---|---|---|
| **R1** | **Módulo puro P5-A (`lib/rules/spells/p5-resurrection/`)** | Inexistente (P5 está 0/16). | Specs verificadas de `raise-dead` (5º), `resurrection` (7º), `true-resurrection` (9º); avaliador de elegibilidade/custos/relógio/penalidades; eventos canônicos e fixtures sintéticas. | Pilar 1 e Pilar 3 (e futura Mesa GM). |
| **R2** | **Catálogo de diamantes/componentes materiais e validação de inventário** | `goods.json` só tem `holy-water` e `spell-component-pouch`; sem diamantes; 5 magias bloqueadas em `spellMandatoryResourceBlockReason`. | Cadastrar itens canônicos de diamantes/componentes (ex.: `diamond-1000gp`, `diamond-5000gp`, `diamond-10000gp`, ou gema valorada somável por `componentTag: "diamond"` + `valueCp`) e suporte de consumo atômico em `inventoryInstances` (respeitando "diamantes totalizando ≥ 5.000 PO"). | Pilar 1 (conjuração direta por Clérigo; pergaminho já tem preço composto, mas também precisa de resolução fora de combate). |
| **R3** | **Metadados de morte em `CompanionVitals` + aplicação mecânica de `deathLostHd` / `deathLostCon`** | `CompanionVitals` só tem `deathRecordedAt` (ISO); `deathLostLevels`/`deathLostCon` existem em `HeroVitals`, mas não alteram cálculo em `effective-sheet.ts`; `computeAnimalCompanionSheet` não tem `deathLostHd`/`deathLostCon`. | Estender `CompanionVitals` (`deathAtElapsedSeconds`, `deathCause`, `bodyState`, `deathLostHd`, `deathLostCon`, `replacedByCompanionId`, `gentleReposeUntilElapsedSeconds`); aplicar reduções reais de DV/PV máx./BBA/TRs/CD veneno em `computeAnimalCompanionSheet` e preparar paridade em `effective-sheet.ts`. | Pilar 1 e Pilar 3 (fidelidade pós-reload e próxima luta). |
| **R4** | **Correção da unicidade histórica e cerimônia 24h em `companions.ts`** | `parseStoryCompanions` proíbe 2 registros do mesmo `(ownerEntityId, kind)` mesmo se um estiver `dead`; `canStartNewCompanionBond` usa cooldown passivo. | Alinhar `parseStoryCompanions` ao índice SQL (`active`/`bonding` único; `dead`/`dismissed` preservados no histórico); modelar cerimônia ativa de 24h ininterruptas integrada ao `journeyClock`. | Pilar 2 (e convivência segura entre Pilar 1 e Pilar 2). |
| **R5** | **Economia/acesso a ouro e santuários no Modo História** | `goldCp` existe na cópia do herói, mas Valdória hoje quase não concede ouro suficiente para `5.450 PO` em capítulos iniciais, não tem loja nem tabela de templos. | Criar tabela declarativa `STORY_TEMPLE_ACCESS_BY_CHAPTER` (`lib/campaign/temple-services.ts`) com tempo de viagem, NC máximo e bloqueios narrativos (cerco/masmorra); usar saldo real `goldCp` + diamantes das cópias do grupo, sem inventar dinheiro nem dar desconto/revive grátis. | Pilar 3 (e diagnóstico honesto no Pilar 1). |
| **R6** | **Convergência das frentes paralelas (Magias R4 / Veneno Dino)** | `fix/dino-poison-fort-p0-2712` e `qa/integration-spells-r4-cohorts57-2712` estão ativas em worktrees irmãs. | Aguardar merge dessas frentes antes de editar `lib/rules/combat/engine.ts`, `lib/campaign/out-of-combat.ts`, `lib/rules/types.ts` e `lib/rules/companions.ts`. | Integração das fatias P5-A1/P5-A2. |

### 7.2 Diagnóstico prático para o cenário sintético equivalente (Summit / Ramza / Gunther / Dino morto)

Sem consultar fichas reais, usando apenas os perfis documentados em `docs/plans/prioridade-magias-ramza-summit.md`:
- **Clérigo NC 13 (perfil Ramza, círculos 0–7):** tem acesso de classe/nível a *Reviver os Mortos* (5º) e *Ressurreição* (7º), **porém** só poderá conjurá-las se (a) preparar a magia em uma janela de oração válida (ou sincronizar preparo após descanso, ou portar pergaminho divino legítimo) **e** (b) possuir diamantes no valor de `5.000 PO` (5º) ou `10.000 PO + água benta` (7º). Sem ambos, a UI explicará exatamente o que falta em vez de esconder o botão ou burlar o custo.
- **Druida 8 / Metamorfo 5 (perfil Summit, círculos 0–4):** não possui *Reviver os Mortos* nem *Ressurreição* na lista de Druida; seu caminho imediato sem depender de `5.000 PO` em diamantes é o **Ritual de 24h do Druida** para vincular um **novo** companheiro animal (assumindo o avanço de `24h` no relógio e a perda definitiva daquele indivíduo específico no histórico).
- **Guerreiro (perfil Gunther):** não conjura nem realiza o ritual druídico; pode apenas escoltar o grupo até um santuário elegível ou contribuir voluntariamente com `goldCp`/diamantes em um serviço de templo autorizado.

### 7.3 Decisões para validação de Rogério antes de iniciar a implementação

| ID | Decisão | Opção recomendada (padrão SRD 3.5) | Alternativa a considerar |
|---|---|---|---|
| **D1** | **Componente material em conjuração pelo Clérigo no Modo História** | **RAW estrito:** exigir item físico `diamond` (somável ≥ 5.000 / 10.000 PO) no inventário da cópia (ou pergaminho divino). Se o grupo estiver em santuário/cidade elegível com `goldCp`, oferecer compra/troca explícita de diamantes no santuário antes da conjuração (com tempo de viagem), nunca conversão mágica no meio da masmorra. | Permitir apenas se o jogador já trouxer diamantes/pergaminho na ficha de entrada (sem compra de diamantes em santuário) — ainda mais restrito. |
| **D2** | **Alcance do Serviço Narrativo de Templo em Valdória** | Habilitar **Templo de Valdória (NC 9, até 5º círculo — *Reviver os Mortos* `5.450 PO` + viagem no relógio)** nos capítulos com retorno viável (Cap. 1–8), *Gentle Repose* (`60 PO`) com Irmã Celina no Cap. 4, e **bloquear explicitamente** nos Cap. 9–12 (isolamento/cerco/abismo). *Ressurreição* (7º, `10.910+ PO`) fica exclusiva de Clérigo PC (ou santuário maior fora do escopo inicial de Valdória). | Adiar Pilar 3 (Serviço de Templo) para segunda onda e lançar primeira onda apenas com Pilar 1 (Clérigo/pergaminho) + Pilar 2 (Ritual 24h do Druida) + diagnóstico completo de bloqueio. |
| **D3** | **Interação do Ritual de 24h do Druida com descanso dos colegas** | **Separação estrita (recomendada):** a cerimônia avança `+24h` no `journeyClock` (expirando buffs/transformações) **sem** conceder cura de descanso nem recarga de slots automaticamente; se o grupo quiser descansar, usa `Acampar e descansar` pelo fluxo canônico (evitando transformar o ritual em reset grátis de grupo). | Oferecer opção explícita de "Acampar enquanto o Druida realiza o ritual (24h)", acoplada ao motor `dynamic-camp.ts` / `rest.ts` (com risco noturno real e cura normal apenas para quem efetivamente dormiu, nunca para o Druida em oração). |
| **D4** | **Mortos legados em saves já existentes (sem `deathAtElapsedSeconds` / `deathCause`)** | **Fallback transparente conservador:** assumir `bodyState: "whole"`, `deathCause: "hp-damage"` e ancorar o relógio de morte no `journeyClock.elapsedSeconds` atual do save, exibindo aviso honesto na UI (permite usar as novas rotas em saves reais preservados sem quebrar retrocompatibilidade nem ressuscitar de graça). | Exigir confirmação única de migração pelo jogador/host antes de habilitar ressurreição em mortos legados. |
| **D5** | **Paridade de penalidades `deathLostLevels` / `deathLostCon` para heróis vs companheiros na Fase 2** | Implementar imediatamente `deathLostHd` / `deathLostCon` em `computeAnimalCompanionSheet` **e** aplicar `deathLostLevels` / `deathLostCon` em `effective-sheet.ts` na mesma fatia P5-A1, para que o motor de P5-A já suporte tanto companheiros quanto heróis mortos sem dívida silenciosa. | Entregar primeiro apenas `deathLostHd`/`deathLostCon` para Companheiro Animal e abrir fatia seguinte para heróis mortos em História. |

---

## 8. Plano de Fatiamento e Ordem de Execução (Pós-Aprovação)

| Fatia | Escopo | Dependências / Restrições | Arquivos previstos (allowlist) |
|---|---|---|---|
| **Etapa 1 (concluída aqui)** | Auditoria, decisões e diagnóstico de recursos. | Zero alterações de runtime; zero build concorrente. | `docs/plans/historia-retorno-companheiro-morto.md` |
| **Fatia P5-A0 (Camada Pura)** | Specs SRD verificadas (`raise-dead`, `resurrection`, `true-resurrection`), avaliador puro de elegibilidade/custos/relógio/penalidades, contrato de cerimônia 24h e testes unitários sintéticos. | Pode iniciar em worktree isolada assim que D1–D5 forem aprovadas; **não** toca `engine.ts` nem `out-of-combat.ts`. | `lib/rules/spells/p5-resurrection/*` (novos arquivos puros + testes) |
| **Fatia P5-A1 (Companheiro + Penalidades + Catálogo)** | Estender `CompanionVitals`, aplicar `deathLostHd`/`deathLostCon` (e `deathLostLevels`/`deathLostCon` se D5 aprovada), alinhar unicidade histórica em `parseStoryCompanions`, adicionar itens canônicos de diamantes/componentes. | **Aguardar merge** de `fix/dino-poison-fort-p0-2712` e R4/magias em `main`. | `lib/rules/companions.ts`, `lib/rules/effective-sheet.ts`, `lib/campaign/companions.ts`, catálogo/economia de componentes, testes focais |
| **Fatia P5-A2 (Motor História Solo/Co-op)** | Integrar execução atômica de Clérigo (preparo/pergaminho), Ritual de 24h e Serviço de Templo (se D2 aprovada) com relógio, CAS, idempotência, ownership e consentimento Co-op. | Depende de P5-A0 + P5-A1. | `lib/campaign/companion-return.ts`, `lib/campaign/temple-services.ts`, `lib/campaign/out-of-combat.ts`, `lib/campaign/storage.ts`, `lib/campaign/journey.ts`, `lib/server/campaign/{input,rules,store}.ts` |
| **Fatia P5-A3 (UI Preparar Grupo — Card Morto)** | Card morto com CTA, modal/sheet das 3 rotas com explicações explícitas de bloqueio, confirmações de gasto/penalidades/24h, prontidão Co-op e responsividade 1280/390. | Depende de P5-A2. | `components/campaign/PartyResourcesPanel.tsx`, `components/campaign/CompanionReturnModal.tsx`, `components/campaign/CampaignClient.tsx`, `components/coop/Journey.tsx` |
| **Fatia P5-A4 (QA e Homologação Sintética)** | Vitest unitário/contrato + PostgreSQL descartável (Co-op 3 contas sintéticas) + Chrome real 1280/390 + reload F5 + próxima luta + regressões Arena/Mesa/Magias/Veneno + registro em `docs/plans/README.md`. | Um único gate final em worktree QA (sem builds concorrentes). | Testes unitários, `*-db.test.ts`, evidências sintéticas |
| **Fatia P5-B (Futura — Mesa GM)** | Conectar `lib/rules/spells/p5-resurrection/` e cerimônia 24h aos comandos da Mesa GM (`gm_campaign` / `hero_companion`) e adjudicação de *Reincarnate* / *Gentle Repose*. | Após homologação de P5-A4 em História. | `lib/game/gm-campaign/*`, `lib/server/gm-campaign/*` |

---

## 9. Critérios de Aceitação (Gates Obrigatórios para Implementação)

Todos os testes e validações devem usar **exclusivamente dados e contas sintéticas**, sem ler nem modificar saves reais de Rogério ou fichas globais em produção.

### 9.1 Regras SRD 3.5 — Clérigo (Pilar 1)
- [ ] *Reviver os Mortos* exige círculo Clérigo 5º (NC ≥ 9, SAB ≥ 15), bloqueia conversão espontânea de cura, consome exatamente 1 ocorrência preparada (`preparedEntryId`) ou 1 instância de pergaminho divino válido, consome diamantes ≥ `5.000 PO` (na conjuração direta) e avança o `journeyClock` em exatos `60s`.
- [ ] *Ressurreição* exige círculo Clérigo 7º (NC ≥ 13, SAB ≥ 17), consome exatamente 1 preparo ou pergaminho, consome diamantes ≥ `10.000 PO` + água benta e avança o `journeyClock` em exatos `600s`.
- [ ] Bloqueios fail-closed sem gastar slot nem componente: falta de diamantes, prazo `> 1 dia/NC` em *Reviver os Mortos*, corpo não inteiro (`partial`/`destroyed`/`left-behind`) em *Reviver os Mortos*, morte por `death-effect` ou `turned-undead` em *Reviver os Mortos*, `old-age`, tipos `Construct`/`Elemental`/`Outsider`/`Undead`, ou criatura 1 DV com `CON ≤ 2`.
- [ ] Penalidade real aplicada e persistida: companheiro com `> 1 DV` recebe `deathLostHd += 1` (recalculando PV máx., BBA, Fort/Ref/Von e CD do veneno); companheiro com `1 DV` recebe `deathLostCon += 2`. *Restauração*, *Restauração Maior* e descanso jamais apagam `deathLostHd`/`deathLostCon`.
- [ ] Estado imediato fiel ao SRD: após *Reviver os Mortos*, o companheiro retorna com `currentHp === effectiveTotalHd` (não PV cheio), veneno/doença comuns limpos; após *Ressurreição*, retorna com `currentHp === newMaxHp` (já sob o novo DV reduzido).
- [ ] Conjurador não tem nenhum outro slot/PV resetado ao executar a magia; buffs pré-existentes ticam corretamente pelos `+60s`/`+600s` avançados.

### 9.2 Ritual de 24h do Druida (Pilar 2)
- [ ] Exclusivo para Druida 1+ (ou Ranger 4+) vivo e consciente, sem outro companheiro `active`/`bonding`.
- [ ] Cria **nova entidade** (`id` distinto, `replacesCompanionId` preenchido, `deathLostHd = 0`, `deathLostCon = 0`, espécie elegível e truques dentro dos tetos SRD) e mantém o falecido **arquivado como `status: "dead"`** com `replacedByCompanionId` (jamais finge ser o mesmo animal).
- [ ] Avança `journeyClock` em exatos `+86.400s` (24h), expirando buffs e transformações de todo o grupo corretamente, envelhecendo prazos de morte existentes e **sem** conceder cura de descanso nem reset gratuito de slots/PV.
- [ ] Bloqueado durante combate ativo, acampamento em ameaça/combate noturno ou rolagens pendentes; se interrompido por ameaça, não cria o companheiro e preserva o tempo decorrido.
- [ ] Após substituição concluída, tentativa de reviver o antigo companheiro é bloqueada enquanto o novo permanecer ativo (invariante de no máximo 1 companheiro ativo por dono).

### 9.3 Serviço Narrativo de Templo (Pilar 3, se habilitado em D2)
- [ ] Bloqueado sem exceção em capítulos/estágios sem acesso narrativo (ex.: Cap. 9–12 sob isolamento/cerco/abismo) e durante combates/incidentes (zero teleporte).
- [ ] Cobra integralmente o preço SRD (`CL × nível × 10 PO` + componentes: `5.450 PO` para *Reviver os Mortos* CL 9, ou `450 PO` + diamantes do grupo), bloqueando com déficit exato se faltar saldo real (zero revive gratuito).
- [ ] Soma tempo de viagem ida e volta + tempo de conjuração no `journeyClock` **antes** de validar o prazo `1 dia/NC`, expira buffs durante a viagem, aplica penalidade SRD integral e não reseta PV/slots dos demais heróis.

### 9.4 UX do Card Morto (Solo e Co-op · Desktop 1280px e Mobile 390px)
- [ ] No cenário sintético (Druida + Clérigo + Guerreiro + Companheiro marcado `Morto`), o card morto exibe status temporal, aviso de que descanso não ressuscita e CTA `Opções de retorno`.
- [ ] Todas as 3 rotas exibem disponibilidade real ou motivo exato de bloqueio em português claro; zero botões falsos ou ações silenciosamente quebradas.
- [ ] Zero overflow horizontal em `390×844` (`scrollWidth <= 390`), zero erros de console e zero requisições HTTP `>= 400` indevidas.

### 9.5 Ownership, CAS, Idempotência, Reload e Próxima Luta
- [ ] **Co-op ACL (PostgreSQL descartável, 3 contas sintéticas):** não-dono do Clérigo recebe `403 denied` ao tentar conjurar; não-dono do Druida recebe `403 denied` ao tentar ritual de 24h; conjuração de Clérigo sobre companheiro de outro jogador exige consentimento do dono do companheiro; avanços de `+24h`/viagem respeitam prontidão online (fallback `>45s`).
- [ ] **CAS e idempotência:** requisição com `expectedRevision` obsoleta retorna `409 conflict` sem efeito; retry com mesma `requestKey` retorna o mesmo recibo sem duplo gasto de slot/diamantes/ouro, sem duplo avanço no relógio e sem duplicar companheiros.
- [ ] **Reload (F5) e próxima luta:** tanto em Solo quanto em Co-op, recarregar a página e iniciar o encontro seguinte comprova que:
  - companheiro revivido por *Reviver os Mortos* entra com `PV = DV` (se não curado), `deathLostHd = 1` refletido em `maxHp`/BBA/TRs/veneno, e Clérigo sem slot/diamantes gastos;
  - companheiro substituído por Ritual 24h entra como a nova criatura enquanto o falecido permanece `dead` fora do combate;
  - ficha global (`character`) e outros saves locais permanecem 100% intactos (hash/revisão idênticos).
- [ ] **Regressão de fronteiras:** descanso (`rest.ts`) continua sem ressuscitar mortos; Arena permanece isolada (sem morte permanente nem ressurreição em combate); `docs/plans/README.md` atualizado somente no checkpoint de integração comprovado.

---

## 10. Decisões Aprovadas (D1–D5) e Checkpoint da Fatia Isolada P5-A0 + UI Isolada (27/12/2026)

Executado na worktree isolada `dvinte-historia-retorno-companheiro-p5a-2712` (`feat/historia-retorno-companheiro-p5a-2712`, base `origin/main` `cc23cc42` + plano `ee79d8e4`), sem alterar arquivos compartilhados de engine/projection/store/out-of-combat e sem build concorrente.

### Decisões ratificadas por Rogério

| ID | Decisão ratificada | Implementação nesta fatia isolada |
|---|---|---|
| **D1** | **Diamantes físicos obrigatórios** | `lib/rules/spells/p5-resurrection/components.ts` valida exclusivamente gemas físicas `diamond-*` somáveis (rejeita pó de diamante, bolsa de componentes e ouro solto fora de templo) ou pergaminho divino com validação de custo material; `executeSanctuaryDiamondPurchase` permite compra explícita de diamantes em santuários elegíveis com viagem no relógio. |
| **D2** | **Serviço narrativo em templos elegíveis na história** | `lib/campaign/companion-return/temple-services.ts` implementa `STORY_TEMPLE_ACCESS_BY_CHAPTER` para os 12 capítulos de Valdória (Cap. 1–8 com viagem ida e volta somada ao `journeyClock` antes de testar `1 dia/NC`, CL 9 *Reviver os Mortos* `5.450 PO` ou `450 PO + diamantes`, Cap. 4 Irmã Celina *Repouso Tranquilo* `60 PO`; Cap. 9–12 bloqueados sem teleporte). |
| **D3** | **Ritual de 24h do Druida separado do descanso** | `lib/campaign/companion-return/druid-ritual.ts` cria novo `AnimalCompanionRecord` com `id` distinto, preserva o falecido arquivado (`status: "dead"` + `replacedByCompanionId`), avança `+86.400s` (expirando buffs/transformações) sem chamar `rest.ts` nem resetar PV/slots, e modela interrupção de cerimônia sem criar animal. |
| **D4** | **NÃO atribuir causa/tempo a mortos legados silenciosamente** | Revisão aplicada sobre o rascunho anterior: `assessDeathMetadata` bloqueia fail-closed (`legacy-death-metadata-unverified`) ressurreição por Clérigo e serviço de templo quando `deathAtElapsedSeconds`, `deathCause` ou `bodyState` faltam; `validateLegacyDeathMetadata` e `applyStoryLegacyDeathValidation` exigem `explicitUserConfirmed: true` via UI explícita (`CompanionReturnModal`), mantendo saves reais intactos até confirmação. |
| **D5** | **Perdas mecânicas reais previstas (companheiros e heróis)** | `lib/rules/spells/p5-resurrection/penalties.ts` calcula e aplica `deathLostHd`/`deathLostCon` (PV máx., BBA, TRs, CD do veneno de Fleshraker `10 + floor(DV/2) + CON`, bloqueio `CON ≤ 2` em 1 DV) e `deathLostLevels`/`deathLostCon` de heróis (incluindo perda determinística de 50% de magias em *Reviver os Mortos* e imunidade à *Restauração*). |

### Entregáveis desta fatia (zero arquivos compartilhados tocados)

- **Camada pura P5-A:** `lib/rules/spells/p5-resurrection/{types,specs,components,penalties,resurrection,index}.ts`, `README.md`, `p5-resurrection.test.ts`.
- **Camada pura História:** `lib/campaign/companion-return/{types,temple-services,druid-ritual,evaluator,fixtures,index}.ts`, `companion-return.test.ts`.
- **UI isolada (Preparar grupo):** `components/campaign/DeadCompanionCard.tsx`, `components/campaign/CompanionReturnModal.tsx`, `components/campaign/CompanionReturnUi.test.tsx`.

### Riscos e pontos de integração mapeados para a próxima fatia (pós-convergência Veneno / Mesa)

1. **`composeScroll` (`lib/data/compendium/compose.ts` L567) vs `spells.json`:** `raise-dead`, `resurrection` e `true-resurrection` ainda não têm `materialCostCp` preenchido em `lib/data/compendium/generated/spells.json`; hoje `scroll-buy` subprecificaria o pergaminho de *Reviver os Mortos* (`1.125 PO` em vez de `6.125 PO`). O validador puro já protege contra isso (`strictScrollMaterialIntegrity: true`), mas o importador/catálogo precisa preencher `materialCostCp` antes de liberar compra de pergaminhos de ressurreição na loja.
2. **Conflito evitado com veneno/Dino (`fix/dino-poison-fort-p0-2712`):** `lib/rules/companions.ts` não foi alterado nesta fatia; no acoplamento P5-A1, conectar `computeCompanionStatsWithDeathPenalties` a `computeAnimalCompanionSheet` garantindo que a fórmula de CD do veneno (`10 + floor(totalHd/2) + conMod`) permaneça única com a correção do veneno.
3. **Unicidade em `parseStoryCompanions` (`lib/campaign/companions.ts` L374):** atualmente rejeita 2 registros do mesmo `(ownerEntityId, kind)` mesmo se um estiver `dead`; alinhar na fatia P5-A1 ao contrato validado por `validateHistoricalStoryCompanions` (igual ao índice SQL `WHERE status IN ('active', 'bonding')`).
4. **Persistência em `CampaignSaveV1` / `CompanionVitals` / Co-op Store:** adicionar o campo aditivo opcional `deathMetadata` (ou campos diretos em `CompanionVitals`) + comandos CAS/idempotentes em `lib/server/campaign/{input,rules,store}.ts` e montar `DeadCompanionCard` + `CompanionReturnModal` em `components/campaign/PartyResourcesPanel.tsx`.

---

## 11. Checkpoint P5-A1 — Integração Story Mode (Solo + Co-op) e Correção de Economia (27/12/2026)

Executado na **mesma worktree/branch** `dvinte-historia-retorno-companheiro-p5a-2712` (`feat/historia-retorno-companheiro-p5a-2712`), convergido de forma fast-forward-safe sobre `origin/main` (`b743dd6f`, com o fix de veneno), preservando literalmente os commits `648462f4` e `38711378` e mantendo `main`, outros branches e todos os saves reais intocados.

### Entregas integradas em P5-A1
1. **Catálogo de diamantes físicos e correção de preço de pergaminhos (D1):**
   - `lib/data/compendium/compose.ts`: `VERIFIED_SCROLL_MATERIAL_COSTS_CP`, `VERIFIED_SCROLL_XP_COSTS` e `resolveScrollMaterialAndXpCosts` corrigem `composeScroll` (`scroll-buy` e `previewComposedPurchase`) para embutir custos materiais/XP SRD (`raise-dead` `6.125 PO`, `resurrection` `12.275 PO`, `true-resurrection` `28.825 PO`, `restoration-greater` `4.775 PO`, etc.) **sem** alterar `spells.json`/`manifest.json` e **sem** promover badges `support: "reference"` de magias não integradas ao combate.
   - `lib/server/economy.ts`: `resolveCommercialItem` expõe diamantes físicos (`diamond-500gp..25000gp`) e pó de diamante (`diamond-dust-100gp/250gp`) como `tradeGood` a 100% do valor.
2. **Persistência Story, parser de histórico, encontro seguinte e prontidão:**
   - `lib/campaign/types.ts`: campos opcionais aditivos `companionReturnState` em `CampaignSaveV1` e `companionReturnStateSnapshot` em `CampaignCheckpoint`.
   - `lib/campaign/companions.ts`: `parseStoryCompanions` passa a aplicar unicidade apenas para `status IN ('active', 'bonding')`, preservando companheiros falecidos/dispensados no histórico após F5 (D3).
   - `lib/campaign/encounter.ts`: `buildCampaignChapterCombat` aplica `deathLostHd`/`deathLostCon` de `companionReturnState` ao `Combatant` do companheiro na próxima luta (ajustando `hp`, `maxHp`, `hitDiceCount`, `bab`, `saves`, `abilities.con` e CD de veneno `10 + floor(totalHd/2) + conMod` alinhado a `b743dd6f`, sem tocar `lib/rules/companions.ts`).
   - `lib/campaign/storage.ts`, `lib/campaign/journey.ts` e `lib/campaign/out-of-combat.ts`: round-trip F5, preservação em checkpoint/retry, registro de mortes frescas (`recordFreshStoryCompanionDeaths`, preservando D4 para mortos legados) e inclusão de companheiros mortos no resumo de prontidão.
3. **Co-op Server (Zod + CAS + Idempotência + Ownership/Consentimento/Prontidão):**
   - `lib/server/campaign/{input,rules,store}.ts`: 7 comandos estritos (`companion-return-validate-legacy`, `companion-return-coop-consent`, `companion-return-coop-ready`, `companion-return-cleric-resurrect`, `companion-return-temple-service`, `companion-return-buy-diamond`, `companion-return-druid-ritual`), `restore` estrito, sanitização em `projectCoopStateForPlayer`, presença online `45_000ms` e sincronização de `saveRevision` sob CAS (`expectedRevision`) + `requestKey` idempotente.
4. **UI integrada (Preparar grupo Solo e Co-op):**
   - `components/campaign/PartyResourcesPanel.tsx` monta `DeadCompanionCard` + `CompanionReturnModal` (incluindo badges de penalidade D5 em vivos ressuscitados, seleção de diamante/comprador e botões Co-op de consentimento e prontidão de relógio), plugados em `CampaignClient.tsx`, `CampaignJourneyPanel.tsx`, `PostCombatBar.tsx`, `CampaignEndOverlay.tsx`, `DynamicCampPanel.tsx`, `components/coop/Journey.tsx` e `components/coop/Table.tsx`.
5. **Patch coordenado para arquivos compartilhados (NÃO aplicado neste branch):**
   - [p5a1-shared-companions-effective-sheet.patch](file:///Users/rogerio/Projetos/dvinte/dvinte-historia-retorno-companheiro-p5a-2712/docs/plans/patches/p5a1-shared-companions-effective-sheet.patch) (validado por `git apply --check` sobre `b743dd6f`) e matriz de conflitos em [p5a1-shared-integration-conflicts.md](file:///Users/rogerio/Projetos/dvinte/dvinte-historia-retorno-companheiro-p5a-2712/docs/plans/patches/p5a1-shared-integration-conflicts.md).
   - Zero alterações em `engine.ts`, projeções compartilhadas, `gm-campaign/*`, `runtime-contract.ts`, `effects.ts`, `lib/rules/types.ts`, `lib/rules/companions.ts` ou `lib/rules/effective-sheet.ts`.

### Pendências para o Gate Serial (quando liberado)
- Aplicar o patch coordenado em `lib/rules/companions.ts` + `lib/rules/effective-sheet.ts` após convergência de Mesa A/B/C e P6 (removendo dupla subtração em `encounter.ts` conforme guia do patch).
- Rodar verificação em PostgreSQL descartável (3 contas sintéticas Co-op ACL/CAS/idempotência) + Chrome desktop `1280px` e mobile `390px` + `next build` no gate serial único.
- Hook complementar opcional de `recordFreshStoryCompanionDeaths` em mortes ocorridas em combates noturnos de `dynamic-camp.ts` / `post-combat-mimic.ts` (fora de combates principais já cobertos em `storage.ts` e `journey.ts`).

---

## 12. Checkpoint QA Pré-Gate Serial — Merge `d388e129`, Matriz 3 Contas e Bloqueios Objetivos (27/12/2026)

- **Convergência preservando histórico:** merge `4ad88425` de `d388e129` (`origin/main` — hotfix WebP posters do Cap. 6) em `feat/historia-retorno-companheiro-p5a-2712` sem conflitos e preservando integralmente `648462f4`, `38711378`, `76ca08af` e `da741b1f`.
- **QA leve e regressões aprovados (`--maxWorkers=2`, 100% sintético, 0 saves reais tocados):**
  - **19 arquivos ativos (142/142 testes passando)** + `companion-return-db.test.ts` (2 testes pulados com segurança sem `COMPANION_RETURN_QA_DATABASE_URL`):
    - Inclui regressão completa do Cap. 6 (`ch06.test.ts` 8/8 + `CampaignCh06Journey.test.tsx` 17/17);
    - Inclui matriz 3 contas sintéticas em `lib/campaign/companion-return/story-integration.test.ts` (7/7): ACL de P3 (`denied` em 6 comandos sobre Dino/Ramza), bloqueio anti-roubo de ouro de P3, invalidação de consentimento obsoleto por CAS (`saveRevision`), prontidão acumulada de 3 jogadores online (`[p2, p3]`) para ritual 24h e viagem ao templo, idempotência por `ledgerKey`, prova de que `rest.ts` (`night-8h`/`bed-rest-24h`) nunca ressuscita morto nem limpa `deathLostHd`, Cap. 4 *Repouso Tranquilo* (`60 PO`), Templo com diamantes próprios (`450 PO`) e hash SHA-256 provando imutabilidade das fichas de entrada.
- **Suíte Postgres descartável pronta para o gate serial:** `lib/server/campaign/companion-return-db.test.ts` (guarda estrita loopback via `COMPANION_RETURN_QA_DATABASE_URL`, 3 contas reais via Better Auth + HTTP `/api/coop` + Drizzle + hash SHA-256 de `schema.character` antes/depois + presença 45s + ACL 403 + CAS 409 + idempotência `campaignEvent` + reload + `start` próxima luta).
- **Bloqueios objetivos observados no gate serial (fila respeitada, sem iniciar PG/Chrome/build concorrente):**
  1. **Gate PG/Vitest ocupado por `mesa-abc`:** `postgres` (`PID 51474`, `-D /tmp/dvinte-qa-pg-mesa-abc`, porta `56495`) e `vitest run --maxWorkers=4` (`PID 55602` / `55715` em `dvinte-qa-dino-poison-p0-2712`) em execução ativa.
  2. **Hotfix HUD visual ainda não publicado em `origin/main`:** `origin/main` segue em `d388e129`; pendente publicação para merge cirúrgico apenas dos avisos em `CampaignClient.tsx` / `components/coop/Table.tsx` preservando `companion-return`.
  3. **Disco disponível (`7.4 GiB`):** acima do piso de `6 GiB` para PG descartável (`< 80 MB`), mas apertado para um `next build` isolado nesta worktree (`.next` em `../dvinte` ocupa `1.7 GiB`, o que levaria a margem a ~`5.7 GiB < 6 GiB` se executado sem liberação prévia).

---

## 13. Homologação Serial Completa — Merge HUD `b7802819`, PG Descartável 3 Contas, Chrome Real Solo/Co-op e `next build` (27/12/2026)

Executado na mesma worktree `dvinte-historia-retorno-companheiro-p5a-2712` (`feat/historia-retorno-companheiro-p5a-2712`) após a conclusão limpa do gate da Mesa (`PID 51474` e porta `3495` encerrados; disco sempre `> 6 GiB`, sem remover caches de outras frentes, sem push/deploy e sem tocar saves reais).

### Convergência com produção (`b7802819`)
- Merge limpo `4e7b10e6` de `origin/main` (`b7802819` — hotfix HUD `CombatGrimoireNoticeBanner` sem sobreposição), preservando integralmente todos os ganchos `companionReturnActions` / `soloCompanionReturnActions` / `buildCoopCompanionReturnActions`.
- Regressão HUD aprovada (`CombatHudStack.test.tsx` 7/7 — desktop `2048×1055`, `1280×720` e mobile `390×844`).

### 2 bugs reais de UX Co-op descobertos e corrigidos pelo Chrome multi-navegador
1. **`lib/campaign/companion-return/temple-services.ts` (`canBuyPhysicalDiamonds`):** com colegas online no `presence`, `coop-travel-readiness-required` nos `globalBlocks` ocultava o botão **Comprar diamante (5.000 PO)** na aba Templo para o Clérigo (P2). Corrigido para permitir a exibição da compra física com ouro próprio do comprador.
2. **`lib/rules/spells/p5-resurrection/resurrection.ts` (`evaluateClericResurrection`):** ao avaliar o Clérigo de P2 sob a sessão de P1 (dono do companheiro), `owner-consent-required` só era incluído quando `companionOwnerUserId !== actingUserId`, ocultando o botão **Conceder consentimento do dono** justamente para P1. Corrigido para também exigir/exibir `owner-consent-required` quando `casterOwnerId !== companionOwnerUserId`.

### Evidências do Gate Serial Aprovado
- **Postgres 15 descartável (`127.0.0.1:56496/dvinte_p5_dino_qa` + `drizzle-kit migrate`):**
  - `lib/server/campaign/companion-return-db.test.ts` (**2/2 passando**): 3 contas sintéticas reais via Better Auth (`Summit`, `Ramza`, `Gunther`), ACL `denied` (HTTP `404` anti-enumeração do `coopApi`), CAS `409`, idempotência `campaignEvent` por `key`, D4 explícito, compra de diamante `5.000 PO`, consentimento + *Reviver os Mortos*, presença online `45s` + prontidão 3 jogadores no Ritual 24h, reload do Postgres, `start` na próxima luta (`5 PV / 5 DV / BBA 3 / Veneno CD 14`, Gunther mantido em `62 PV`) e hash SHA-256 idêntico em `schema.character`.
- **Build de produção + TypeScript global:**
  - `npm run build` (Next.js 16.5.3 Turbopack): compilado com sucesso, **60/60 páginas**, `0` erros.
  - `npx tsc --noEmit --incremental false`: `0` erros em todo o repositório.
  - `npx eslint`: `0` erros, `0` warnings.
- **Chrome real (`next start -H 127.0.0.1 -p 3496`, 0 erros de console, 0 `pageerror`, 0 HTTP `>= 400`):**
  - **Solo Clérigo (Desktop `1280×800` + Mobile `390×844`):** `scrollWidth <= innerWidth` em desktop (`1280/1280`), card mobile (`390/390`) e modal mobile (`390/390`); validação D4 -> compra diamante `5.000 PO` -> *Reviver os Mortos* -> F5 reload -> próxima luta com Dino em `5 PV / 5 DV / BBA 3 / Veneno CD 14` e Gunther em `62 PV`.
  - **Solo Ritual 24h (Mobile `390×844`):** `scrollWidth 390 / innerWidth 390`, arquiva Dino morto (`Substituído por Fenrir Chrome`) e cria novo companheiro distinto.
  - **Co-op 3 contas (2 navegadores Chrome autenticados simultâneos, Desktop `1280×800` + Mobile `390×844`):** `scrollWidth` `1280/1280` e `390/390`; P1 valida D4 -> P2 compra diamante `5.000 PO` -> P1 concede consentimento do dono -> P2 conjura *Reviver os Mortos* -> F5 reload P1 -> `Iniciar combate` com Dino em `5 PV / 5 DV / Veneno CD 14`.
- **Teardown limpo:** servidor QA porta `3496` e PG descartável porta `56496` encerrados e removidos de `/tmp`.




