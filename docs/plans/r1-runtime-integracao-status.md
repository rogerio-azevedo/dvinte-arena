# Status da Integração Runtime R1 — Magias Utilitárias / Exploração

**Branch**: `feat/spells-r1-runtime-2612`
**Escopo entregue nesta fatia**: integração real do núcleo de exploração (História Solo + História Co-op em PostgreSQL + adaptador isolado de Mesa GM / Cloud of War), reutilizando integralmente `lib/rules/spells/r1-utility/` sem duplicar contratos nem alterar arquivos compartilhados em conflito com a frente R2.

> **Governança**: nenhuma magia R1 (`detect-magic`, `read-magic`, `purify-food-and-drink`) foi marcada como executável em `runtime-contract.ts` nem promovida em `catalog.ts`/`coverage-matrix.ts` nesta entrega. A promoção permanece bloqueada até a amarração serial pós-R2 + QA de browser em fluxo sintético completo.

---

## 1. O que está integrado e funcional agora

### A. Runtime Real de Exploração (História Solo + base compartilhada Co-op)
- `lib/campaign/exploration/utility-spells-types.ts`: estado persistido (`ExplorationUtilityState`), sessões de concentração de *Detectar Magia*, estado ativo e familiaridade permanente de *Ler Magias*, ledgers selados de *Purificar Alimentos*, pedidos de rolagem pendentes, fila de adjudicação manual e DTO estrito por papel (`ProjectedExplorationUtilityView`).
- `lib/campaign/exploration/utility-spells-catalog.ts`: perfis autoritativos server-side para estágios reais de Valdória (`ch01`, `ch04`, `ch07`, `ch09`, `ch11`, `ch12`), verificação de foco real (`crystal-prism` / `mineral-prism` / `spell-component-pouch`) e leitura estritamente do inventário próprio do conjurador (pergaminhos reais + suprimentos alimentares reais do catálogo `goods.json`, sem criar/simular inventário nem acessar mochilas de terceiros).
- `lib/campaign/exploration/utility-spells.ts`:
  - **Gate OOC / Acampamento / Relógio Oficial**: usa `canPreparePartyOutOfCombat` e exige `save.journeyClock` real (ausência de relógio recusa honestamente sem criar cronômetro falso).
  - **Débito Atômico de Slot + Relógio + Ledger**: consome `HeroVitals.spentPreparedEntryIds` / `spentSpontaneousSlots` (jamais recompõe slots gastos), limpa janelas de preparo pós-descanso (`clearAuthoritativePrepWindows`), registra `recentCasts`, avança `journeyClock` oficial e atualiza efeitos ativos existentes (`advanceHeroVitalsGameTime`).
  - **Detectar Magia**: concentração 1–3 rodadas (+6s/rodada no relógio oficial), barreiras SRD (madeira fina sem LoS vs chumbo bloqueando sem vazar), fog-unexplored oculto do jogador, giro/movimento/avanço de tempo/mudança de cena invalidam o snapshot congelado da 3ª rodada, pedidos de *Identificar Magia* enfileirados sem pré-rolagem nem re-rolagem e dissipação `(D)` sem custo extra.
  - **Ler Magias**: foco prisma obrigatório, validação exata de classe/lista/círculo via `r1-utility` (Paladino círculo 1, nunca 0), leitura de cena ou pergaminho próprio, avanço do relógio oficial por tempo de leitura (250 palavras/min), familiaridade permanente por `(heroId, inscriptionId)`, invariantes estritas (zero aprendizado de magia, zero cópia de grimório, zero Anyspell grátis), runas desconhecidas exigindo confirmação explícita, glifos/símbolos via *Identificar Magia* e pergaminho amaldiçoado encaminhado para adjudicação GM sem vazamento no DTO do jogador.
  - **Purificar Alimentos e Bebidas**: volume real (1 pé cúbico/NC, parcial ou integral), suprimentos reais de cena ou mochila própria, ausência de volume/modelo cai em fluxo manual honesto sem gastar espaço, RM + Vontade `(objeto)` (com 20/1 automáticos exclusivamente no teste de resistência) vinculados a ledger autoritativo selado com débito único de espaço.
- `lib/campaign/exploration/{types,parse,index}.ts`: persistência e hidratação segura no `CampaignSaveV1.exploration.utilitySpells` (sobrevive a reload JSON e snapshot DB).

### B. Servidor História Co-op (PostgreSQL, Owner ACL, CAS, Idempotência, DTO por Viewer)
- `lib/server/campaign/input.ts`: schemas `z.strictObject` para os 7 comandos (`utility-detect-magic-start`, `utility-detect-magic-advance`, `utility-detect-magic-cancel`, `utility-read-magic-start`, `utility-read-magic-evaluate`, `utility-purify-food`, `utility-resolve-roll`), rejeitando qualquer payload adulterado (`naturalD20`, `total`, `dc`, `slotCostDelta`, `projectionOrigin`).
- `lib/server/campaign/rules.ts` e `lib/server/campaign/store.ts`:
  - Autorização por dono (`ownerId === actor`), gate de fase OOC, CAS por revisão e `expectedStateVersion` / `expectedRollVersion`, idempotência por `requestKey` em transação Postgres, expiração de timeout de 10s (`expireExplorationUtilityRolls`) e erros genéricos (`denied`, `conflict`, `invalid`).
  - Projeção por viewer em `projectCoopStateForPlayer` / `sanitizeExplorationForCoopPlayer`: remove `lastGmAudit`, `purifyLedgersByCastId`, `binding`/`seed`, `dc` não público, códigos internos de adjudicação GM e percepções/rolagens privadas de outros jogadores.

### C. Adaptador Isolado de Mesa GM + Cloud of War + Campo Antimagia
- `lib/game/gm-campaign/r1-utility-adapter.ts`:
  - `buildGmSealedDetectMagicSlice`: traduz `ViewerVisionProjection` (`isPositionVisibleInProjection`, células `unexplored` fail-closed) + `visionMagicSuppressedAt` (AMF somente leitura) + segredos GM/inventário alheio diretamente para `createServerAuthorizedDetectMagicSlice`.
  - `buildGmSealedInscriptionFromSceneClue` e `buildGmSealedInscriptionFromOwnedItem`: protege pistas não reveladas (`revealed: false`), cenas `gm-secret` e itens de outros jogadores (`ownerHeroId !== casterHeroId`).
  - `projectGmUtilityEnvelopeForViewer`: gera DTOs separados para `gm` (auditoria completa, CDs secretas, adjudicações, eventos `gm-only`) vs jogador dono vs outro jogador na mesa.

---

## 2. Arquivos compartilhados NÃO alterados (coordenação serial pós-R2)

Para evitar conflito com a frente paralela R2, nenhum dos arquivos abaixo foi tocado neste commit. Abaixo está a necessidade concreta exata para o acoplamento serial quando R2 liberar esses arquivos:

| Arquivo compartilhado (bloqueado por R2) | Necessidade concreta pós-R2 |
|---|---|
| `lib/game/gm-campaign/projection.ts` | Conectar `projectGmUtilityEnvelopeForViewer` e `buildGmSealedDetectMagicSlice` na projeção de sessão GM (expor `utilitySpells` sanitizado por papel `gm` vs `player` dono vs outros jogadores). |
| `lib/server/gm-campaign/store.ts` e `app/api/gm-campaigns/**` | Adicionar comandos transacionais de Mesa GM delegando ao adaptador `r1-utility-adapter.ts` com CAS/revision, relógio da cena GM e persistência na tabela de sessão GM. |
| `lib/rules/interactive-rolls/types.ts` | Opcionalmente unificar os subtipos de rolagem R1 (`spell-resistance-object`, `will-object`, `detect-magic-spellcraft`, `read-magic-glyph`) na união canônica P3 se a UI compartilhar o mesmo modal de rolagem sem adaptador local. |
| `lib/rules/combat/engine.ts` e `lib/game/gm-campaign/engine.ts` | Apenas se/quando *Detectar Magia*, *Ler Magias* ou *Purificar Alimentos* forem habilitados também durante combate tático (atualmente OOC/exploração já usa `advanceHeroVitalsGameTime` somente leitura sem editar `engine.ts`). |
| `components/**/ActionBar*` + UI de Exploração (`components/campaign/**`) | Adicionar controles de interface para acionar os 7 comandos já prontos em `lib/server/campaign/input.ts` e exibir `ProjectedExplorationUtilityView` (concentração 1–3 rodadas, rolagens P3, inscrições acessíveis, suprimentos reais e avisos de fluxo manual), seguido de QA de browser em fluxo sintético real. |
| `lib/rules/spells/catalog.ts`, `effects.ts`, `runtime-contract.ts`, `coverage-matrix.ts` | **Somente após** integração serial completa (incluindo UI + Mesa GM) e QA de browser verde: registrar executabilidade e atualizar selos de suporte/cobertura. |
