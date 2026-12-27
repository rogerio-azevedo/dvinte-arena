# Status da Integração Runtime R1 — Magias Utilitárias / Exploração

**Branch**: `fix/spells-r1-runtime-review-2612` (base `66ee4bdd`)
**Escopo entregue nesta fatia**: correção das 3 regressões da revisão independente de `66ee4bdd` + UI real de exploração para História Solo e História Co-op (sem intersecção com R2) + QA real em Chrome (1280×800 e 390×844) + testes em PostgreSQL descartável com 2 contas.

> **Governança**: nenhuma magia R1 (`detect-magic`, `read-magic`, `purify-food-and-drink`) foi marcada como executável em `runtime-contract.ts` nem promovida em `catalog.ts`/`coverage-matrix.ts`, nem anunciada como plenamente jogável em Mesa GM/combate. A promoção de selos permanece bloqueada até o acoplamento serial pós-R2 da Mesa GM e do registro compartilhado.

---

## 1. Correções das 3 regressões da revisão independente (`66ee4bdd`)

1. **Origem espacial autoritativa do host em *Detectar Magia*** (`input.ts`, `rules.ts`, `utility-spells.ts`):
   - `position` removida de `utility-detect-magic-start` e `utility-detect-magic-advance` (`z.strictObject` rejeita qualquer coordenada client-side antes de debitar slot ou avançar relógio); defesa em profundidade também em `transition(...)` e em `start/advanceExplorationDetectMagic`.
   - `coneFacingDeg` validado apenas como intenção direcional (`[-360, 360]`).
   - Origem espacial derivada exclusivamente do host (`activeCamp.placements` → `postCombat` ator canônico → `profile.defaultCasterPosition`); sem modelo espacial na cena nem posição canônica de ator, encaminha para fluxo manual (`gm-adjudication-required`, `slotCostDelta: 0`, `elapsedDeltaSeconds: 0`).
   - Movimento canônico entre rodadas ou antes de resolver rolagem da 3ª rodada reinicia/invalida o snapshot congelado.

2. **Inventário real reconciliado, zero contaminação inventada e continuação de volume parcial em *Purificar Alimentos*** (`utility-spells-catalog.ts`, `utility-spells.ts`, `utility-spells-types.ts`, `parse.ts`):
   - `listHeroOwnedPurifySupplies` e `listHeroOwnedScrollInscriptions` reconciliam `inventoryInstances` com excedente legado de `bag` por quantidade real, sem duplicar itens (`bag: ["waterskin"]` + 1 instância = 1 item).
   - Água/comida comum em `bag`/`inventoryInstances` sem registro autoritativo de contaminação permanece `contaminationState: "clean-or-unknown"`, `contaminations: undefined` e `modelPresent: false`, caindo em fluxo manual honesto sem gastar espaço nem criar/consumir itens.
   - Contaminação real em suprimento próprio só existe mediante registro autoritativo server-side (`contaminatedOwnSuppliesByKey`), sem mutar `bag`/`inventoryInstances`.
   - Purificação parcial (`remainingUntreatedCubicFeet > 0`) permite nova conjuração legal exatamente sobre o volume restante até zerar (`remainingUntreatedCubicFeet === 0`), acumulando o total purificado e bloqueando tentativas após conclusão integral sem dívida indevida.

3. **Isolamento estrito de `purifiedTargetsByKey` e igualdade de DTO entre jogadores** (`utility-spells.ts`, `utility-spells-types.ts`):
   - `PurifiedSupplyRecord` carrega `scope: "scene-authorized" | "private-own-inventory"` e `ownerUserId`.
   - `sanitizeExplorationUtilityStateForViewer` projeta para `viewerRole === "player"` apenas instâncias privadas do próprio viewer e recursos de cena explicitamente autorizados no catálogo, zerando `actionSeq` interno e mantendo `journal`/`pendingRolls` privados isolados (`audience: "player"`, `visibility: "owner-and-gm"`).
   - Verificada igualdade estrita (`toEqual`) do DTO de outro jogador independentemente de contaminação/purificação de recurso privado, preservando visão integral apenas para `viewerRole === "gm"`.

---

## 2. UI real Story Solo / Story Co-op (sem conflito com R2)

- `components/campaign/ExplorationUtilitySpellsPanel.tsx`: painel responsivo de exploração para *Detectar Magia*, *Ler Magias* e *Purificar Alimentos e Bebidas*, reutilizando `<InteractiveRollPrompt>` somente leitura (sem alterar `lib/rules/interactive-rolls/types.ts`), exibindo relógio oficial da Jornada, seletores de direção do cone (sem coordenadas), inscrições acessíveis/próprias, suprimentos reais com estado honesto (incluindo continuação de volume parcial e fluxo manual), avisos de adjudicação e registro da cena.
- `components/campaign/CampaignExploration.tsx` e `components/coop/Journey.tsx`: montagem integrada para História Solo (`onCommit`) e História Co-op (`onUtilityCommand` → `play(...)`).
- QA em Chrome executado em fluxo sintético real em `1280×800` e `390×844` com 0 erros de console/hidratação e 0 overflow horizontal.

---

## 3. Arquivos compartilhados NÃO alterados (coordenação serial pós-R2)

| Arquivo compartilhado (em uso por R2 / Mesa / MCP) | Necessidade concreta pós-R2 |
|---|---|
| `lib/game/gm-campaign/projection.ts` + `lib/server/gm-campaign/store.ts` + `app/api/gm-campaigns/**` | Conectar o adaptador isolado `lib/game/gm-campaign/r1-utility-adapter.ts` na projeção e nos comandos persistidos da Mesa GM (com relógio da cena GM e CAS). |
| `lib/rules/interactive-rolls/types.ts` | Opcionalmente unificar os subtipos de rolagem R1 na união canônica P3 se desejado remover o adaptador visual local em `ExplorationUtilitySpellsPanel.tsx`. |
| `lib/rules/combat/engine.ts` e `lib/game/gm-campaign/engine.ts` | Somente se/quando utilitárias R1 também forem habilitadas durante combate tático. |
| `components/arena/ActionBar*` + `app/api/arena/**` | Não tocados; fora do escopo de exploração narrativa. |
| `lib/rules/spells/{catalog,effects,runtime-contract,coverage-matrix}.ts` | **Somente após** integração serial da Mesa GM + validação final: registrar executabilidade e atualizar selos de suporte/cobertura. |
