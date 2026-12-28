# DVinte — P7-CONTROLE/DEBUFFS: Módulos Puros, Blueprint de Adaptador e Manifesto de Integração (27/12/2026)

- **Data:** 2026-12-27
- **Base publicada:** `origin/main` (`b7802819f0415168ca993e0f58ecf3b36e432cf1`)
- **Branch / worktree reutilizada:** `feat/p7-control-2712` na worktree existente limpa `/Users/rogerio/Projetos/dvinte/dvinte-p6-buffs-2712` (ref fonte `feat/p6-buffs-2712` `d685bca2` preservada intacta; zero worktrees adicionais criadas)
- **Escopo estrito desta fatia:** exclusivamente `lib/rules/spells/p7-control/` e `docs/plans/p7-control-2712.md`.
- **Isolamento preservado:** zero alterações em `engine.ts`, `types.ts`, `effects.ts`, `catalog.ts`, `runtime-contract.ts`, `coverage-matrix.ts`, `canonical-id.ts`, `ActionBar`, `CSV`, stores, banco, turn skip P0/P5/P6 ou badges em `lib/data/compendium/generated/spells.json` (todos preservados em `reference` até integração serial e QA real).

---

## 1. Auditoria contra SRD Local, Catálogo Atual e P6 (`ad539f3c`)

Fontes primárias auditadas:
- **SRD 3.5 local fixado:** `lib/data/compendium/generated/spells.json`, `conditions.json` e `rules.json` (`Revised System Reference Document v3.5`, commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`, OGL 1.0a).
- **Inventário global:** `docs/plans/automacao-integral-magias-srd35-inventario.csv`.
- **Runtime atual (`origin/main` `b7802819`):** `lib/rules/spells/catalog.ts` (`124` rotas), `effects.ts` (`118`), `runtime-contract.ts`, `coverage-matrix.ts`.
- **Integração serial P6 (`qa/p6-integracao-2712` `ad539f3c`):** os **31 IDs** integrados (`11 DANO + 10 BUFFS + 10 DEFESA`), os 9 `reference`-only e os 4 excluídos.

**Resultado da auditoria das 15 candidatas de referência:**
- **0/15** colidem com `origin/main` (`b7802819`) ou com os 31 IDs de `qa/p6-integracao-2712` (`ad539f3c`). Todas estão em `support: "reference"` no compêndio local.
- **12/15** foram entregues como módulos puros determinísticos testáveis (`P7_CONTROL_SPELL_IDS`), cobrindo compulsão/sono/paralisia, medo/maldição, fadiga/exaustão, penalidade mental vs dano real de atributo e níveis negativos temporários.
- **3/15** (`ghoul-touch`, `eyebite`, `symbol-of-pain`) foram explicitamente classificadas como **bloqueadas/adiadas** em `blocked-specials.ts` por exigirem subsistemas ou custos obrigatórios ainda ausentes — sem inventar automação artificial nem contornar custos de 1.000 PO.

---

## 2. Matriz dos 12 IDs Inéditos Entregues (`P7_CONTROL_SPELL_IDS`)

| # | ID canônico | Nome PT / EN | Escola / Descritores | Listas SRD 3.5 | Alcance / Área / Alvo 3D | TR (humano) / RM | Duração / Recuperação | Regras-chave & Contraste Dano vs Penalidade | Selo |
|---:|---|---|---|---|---|---|---|---|---|
| 1 | `deep-slumber` | Sono Profundo / *Deep Slumber* | Encantamento (Compulsão) `[Afeta a Mente]` | Asn 3, Brd 3, Feit 3, Mago 3 | Curto · Explosão 3D 3 m (10 DV) | Vontade anula / RM Sim | 1 min/NC · Dano ou ação padrão Ajuda desperta | 1 rodada completa (`completesNextTurn`); menor DV → mais próximo 3D; elfos/dragões/`mind-blank` consomem orçamento de 10 DV sem realocar; aviso fogo amigo. | `reference` |
| 2 | `hold-animal` | Imobilizar Animal / *Hold Animal* | Encantamento (Compulsão) `[Afeta a Mente]` | Drd 2, Rgr 2, Dom:Animal 2 | Médio · 1 Animal estrito | Vontade anula + TR repetido rodada completa/turno / RM Sim | 1 rod/NC `(D)` · Dissipar / Remover Paralisia / dispensa | Rejeita não-animal antes do slot (inclusive Druida humanoide em Forma Selvagem); aplica `paralyzed`; respeita Movimentação Livre. | `reference` |
| 3 | `hideous-laughter` | Gargalhada Histérica / *Hideous Laughter* | Encantamento (Compulsão) `[Afeta a Mente]` | Brd 1, Feit 2, Mago 2 | Curto · 1 criatura (INT ≥ 3) | Vontade anula (**+4 se tipo diferente do conjurador**) / RM Sim | 1 rod/NC · Dissipar / Quebrar Encantamento | Imune se INT ≤ 2; cai `prone` e perde ações **sem ficar `helpless` nem usar `dazed`**. | `reference` |
| 4 | `halt-undead` | Imobilizar Mortos-Vivos / *Halt Undead* | Necromancia | Feit 3, Mago 3 | Médio · Até 3 mortos-vivos (≤ 9 m 3D entre si) | **Sem mente: sem TR** · Inteligente: Vontade anula / RM Sim | 1 rod/NC · **Quebra imediata ao ser atacado ou sofrer dano** | Atravessa imunidade genérica de morto-vivo a paralisia; sem TR repetido por turno; respeita Movimentação Livre. | `reference` |
| 5 | `scare` | Assustar / *Scare* | Necromancia `[Medo, Afeta a Mente]` | Brd 2, Feit 2, Mago 2 | Médio · 1 vivo/3 NC (≤ 9 m 3D entre si; `< 6 DV`) | Vontade parcial / RM Sim | Falha: `frightened` 1 rod/NC · Sucesso: `shaken` 1 rod | Escalada de medo SRD (`shaken→frightened→panicked`, penalidade permanece −2); `>= 6 DV` imune; respeita `heroism-greater`/Paladino/Olho da Tempestade. | `reference` |
| 6 | `bestow-curse` | Rogar Maldição / *Bestow Curse* | Necromancia | Clr 3, Feit 4, Mago 4 | Toque (ataque toque CaC) · 1 criatura | Vontade anula / RM Sim | **Permanente** (`dispellable: false`, `isCurse: true`) | 3 modos canônicos: **−6 atributo (penalidade piso 1, não dano)**; −4 ataques/TRs/perícias/testes; 50% sem ação/turno (d100 injetado). Modos distintos coexistem; maldição customizada exige GM. | `reference` |
| 7 | `ray-of-exhaustion` | Raio da Exaustão / *Ray of Exhaustion* | Necromancia | Feit 3, Mago 3 | Curto · Raio (toque distância, `canCrit: false`) | Fortitude parcial / RM Sim | 1 min/NC (encerra ao expirar, preservando fadiga prévia) | Falha → `exhausted`; sucesso → `fatigued`; **já `fatigued` vira `exhausted` mesmo passando no TR**; já `exhausted` → sem efeito. | `reference` |
| 8 | `waves-of-fatigue` | Ondas de Fadiga / *Waves of Fatigue* | Necromancia *(energia negativa)* | Feit 5, Mago 5 | Fixo · Cone 3D 9 m (atinge aliados, exclui conjurador) | **Nenhum**\* / RM Sim | **Instantânea** (não dissipável; 8 h descanso ou Restauração/Cura) | **Energia negativa → bloqueada por Proteção contra a Morte / Soulfire**; aplica `fatigued` em vivos; **não** escala `fatigued → exhausted`. | `reference` |
| 9 | `waves-of-exhaustion` | Ondas de Exaustão / *Waves of Exhaustion* | Necromancia *(energia negativa)* | Feit 7, Mago 7 | Fixo · Cone 3D 18 m (atinge aliados, exclui conjurador) | **Nenhum**\* / RM Sim | **Instantânea** (não dissipável; 1 h descanso ou Restauração Menor → `fatigued`; Restauração/Cura limpa) | **Energia negativa → bloqueada por Proteção contra a Morte / Soulfire**; promove `fatigued → exhausted` sem acumular −2 com −6; sem efeito em já `exhausted`. | `reference` |
| 10 | `touch-of-idiocy` | Toque da Idiotice / *Touch of Idiocy* | Encantamento (Compulsão) `[Afeta a Mente]` | Feit 2, Mago 2 | Toque (toque CaC, `canCrit: false`) · 1 criatura viva | **Nenhum**\* / RM Sim | 10 min/NC · Dissipar ou Restauração Menor/Normal/Maior | **PENALIDADE 1d6 em INT, SAB e CAR (piso estrito 1 — NÃO é dano de atributo)**; não empilha consigo mesma; calcula círculos de conjuração bloqueados (`stat < 10 + círculo`). | `reference` |
| 11 | `chill-touch` | Toque Macabro / *Chill Touch* | Necromancia *(energia negativa)* | Feit 1, Mago 1 | Toque (toque CaC, crítico ×2; até 1 toque/NC) | Vivos: Fort anula só FOR · Mortos-vivos: Vontade anula fuga / RM Sim | Instantânea (fuga de morto-vivo: `1d4 + NC` rodadas) | **Vivos:** `1d6` energia negativa (sem TR) + **1 DANO REAL DE FOR** (pode zerar FOR → `paralyzed` + `helpless`; persiste pós-combate!). **Mortos-vivos:** 0 dano, foge `panicked`. Bloqueada por Proteção contra a Morte. | `reference` |
| 12 | `enervation` | Drenar Temporário / *Enervation* | Necromancia *(energia negativa)* | Feit 4, Mago 4 | Curto · Raio (toque distância, crítico ×2 em vivos) | Nenhum / RM Sim | Instantânea · Níveis negativos duram `min(15, NC)` h (sem dreno permanente); morto-vivo +PV temp 1 h | **Vivos:** `1d4` níveis negativos acumuláveis (`2d4` crítico), −1 testes/TRs/NC, −5 PV/nível, morte imediata se `>= DV`, sinaliza escolha de slot se ambíguo. **Mortos-vivos:** `1d4 × 5` PV temp por 1 h (não dobra em crítico). Bloqueada por Proteção contra a Morte. | `reference` |

### 2.1 Discrepâncias do parser local SRD (`spells.json`) identificadas (\*)
Em `lib/data/compendium/generated/spells.json`, as 3 magias com `"Saving Throw: No"` (`touch-of-idiocy`, `waves-of-fatigue`, `waves-of-exhaustion`) foram parseadas como `savingThrow: { save: "special", effect: "special", textPt: "No" }`. A camada pura (`P7_CONTROL_SPECS`) trata corretamente `save.kind = "none"` e documenta cada discrepância em `parserDiscrepancy` para futura correção do parser global.

### 2.2 As 3 Candidatas Explicitamente Bloqueadas/Adiadas (`blocked-specials.ts`)
1. **`ghoul-touch` (*Toque do Carniçal*):** exige condição compartilhada `sickened` (inexistente em `Condition` / `checks.ts` / `stat-breakdowns.ts` / `effective-sheet.ts`), aura móvel de fedor 3 m ancorada na vítima com TR de Fortitude na entrada/permanência e remoção cruzada por `neutralize-poison`.
2. **`eyebite` (*Olhar Macabro*):** exige `sickened` + `comatose` (coma catatônico distinto de sono, sem imunidade élfica e indespertável sem dissipação) + ação de movimento sustentada de retargeting (`1 rod/3 NC`) + re-escalada visual `shaken → panicked` por `10 min/NC`.
3. **`symbol-of-pain` (*Símbolo da Dor*):** exige **componente material caro de 1.000 PO** (bloqueio obrigatório fail-closed), conjuração ritual de **10 minutos**, entidade persistente de armadilha mágica com gatilhos configuráveis, Buscar/Operar Mecanismo CD 30 exclusivo de Ladino e temporizador pós-saída de 1 hora.

---

## 3. Arquitetura Entregue em `lib/rules/spells/p7-control/`

| Arquivo | Responsabilidade |
|---|---|
| `types.ts` | Contratos puros, 12 IDs canônicos + 3 bloqueados, specs, requests, plano congelado, propostas de penalidade vs dano vs níveis negativos, pool de cargas e DTOs de projeção. |
| `specs.ts` | Especificações SRD 3.5 verificadas (`P7_CONTROL_SPECS`), bloqueadas (`P7_BLOCKED_SPECIAL_SPECS`), aliases PT/EN (`P7_CONTROL_ALIASES`) e rascunho pronto de `SpellDef[]` (`P7_CATALOG_SPELL_DEFS`, todos `reference`). |
| `blocked-specials.ts` | Rejeição fail-closed explícita para `ghoul-touch`, `eyebite` e `symbol-of-pain` sem gastar slot/ação. |
| `immunities-and-consent.ts` | Avaliador completo de imunidades negativas SRD 3.5 (tipo de criatura, `[Afeta a Mente]`, `mind-blank`, sono élfico/dragão, medo, paralisia/`freedom-of-movement`, fadiga/exaustão, energia negativa/`death-ward`, dano de atributo, INT ≤ 2, `< 6 DV`, RM imbatível, AMF) e guarda fail-closed de consentimento PvP/arbitragem GM para controle sobre PCs (`evaluateP7PcControlPolicy`). |
| `targeting-and-slots.ts` | Validação exata de slot (`preparedEntryId` sem fallback legado, espontâneo + aumento para rodada completa com metamagia, Anyspell / Anyspell Maior bloqueando DMM, consumíveis), impedimentos (Silêncio, AMF, Fúria, Forma Selvagem sem Magia Natural, Surdez 20%), alcance 3D, LoE 3D, cones 3D (±45° vertical, aviso de fogo amigo), explosão 3D 10 DV (`deep-slumber`), dispersão par-a-par 3D ≤ 30 pés e erro genérico anti-oráculo (`P7_GENERIC_UNPERCEIVED_TARGET_ERROR`). |
| `effects-and-recovery.ts` | Agenda de duração, contraste explícito Penalidade (piso 1 + círculos de conjuração bloqueados) vs Dano de Atributo (zera FOR → `paralyzed` + `helpless`), motor de transição Fadiga/Exaustão, escalada de Medo SRD 3.5, níveis negativos de `enervation` + PV temp em mortos-vivos, pool de toques de `chill-touch`, d100 determinístico de `bestow-curse` (50% sem ação), quebra de `halt-undead`, TR repetido de `hold-animal`, despertar de `deep-slumber` e matriz unificada de recuperação (`evaluateP7RecoveryAction`). |
| `projection.ts` | Projeções `gm` vs `player` com redação total de inimigos ocultos (IDs, nomes, rolagens, desfechos, eventos, `hasOnlyHiddenPendingRolls` e omissão do orçamento de 10 DV de `deep-slumber` quando houver alvo oculto) e redação opcional de CD/RM/CA de toque. |
| `runtime-adapter.ts` | Governança (`P7_CONTROL_INTEGRATION_STATUS`), manifesto serial (`P7_SERIAL_INTEGRATION_MANIFEST`), `preflightP7ControlCast`, `planP7ControlCast` (zero `Math.random()`, `replayFingerprint`), `resolveP7ControlCast` (rolagens autoritativas injetadas) e simulador imutável `applyP7ControlResolutionToCombatState`. |
| `index.ts` | Barrel público do módulo `p7-control`. |
| `p7-control.test.ts` | Suíte Vitest focal determinística cobrindo paridade SRD, zero duplicação, todas as 12 magias + 3 bloqueadas, dano vs penalidade, sobreposição, recuperação, consentimento PvP/PC, TR humano e anti-vazamento. |

---

## 4. Garantias Críticas de Regras, Consentimento e Privacidade

1. **Controle mental de outros jogadores e recusa a automação inventada:**
   - Qualquer magia de compulsão/medo/maldição lançada por um PC contra o PC de outro jogador (PvP) falha fechada com `PC_MENTAL_CONTROL_CONSENT_REQUIRED` salvo `consentedTargetPcIds` explícito do jogador alvo ou `gmAuthorizedPvpControl: true`.
   - Em qualquer conjuração sobre PC real (`ownerId` ou `kind === "pc"`), `ownerId` é **sempre preservado intacto**, o TR emite `requiresHumanPlayerRoll: true` (nunca pré-rolado silenciosamente) e efeitos comportamentais (`frightened`/`panicked`) emitem `behavioralNoticePt` sem sequestrar movimentação por IA.
   - Modos não suportados (maldição customizada em `bestow-curse`, contramágica reativa contra `remove-curse`, escolha ambígua de magia preparada removida por `enervation`) são explicitamente sinalizados como `requiresGmArbitration` / escolha do jogador.
2. **Dano de atributo vs Penalidade:**
   - **Penalidade (`touch-of-idiocy`, `bestow-curse` −6):** `isAbilityDamage: false`, `minimumScoreFloor: 1` (jamais reduz a 0, jamais causa paralisia/inconsciência por atributo zerado; não empilha com a mesma magia; removível por Dissipar [exceto maldição] ou Restauração Menor).
   - **Dano de atributo (`chill-touch` 1 FOR, 2 em crítico):** `isAbilityDamage: true`, `canReduceToZero: true` (pode zerar FOR → `paralyzed` + `helpless`; duração Instantânea não dissipável; persiste após combate até descanso/Restauração; respeita `immuneToAbilityDamage` e `death-ward`).
3. **Zero vazamento de inimigo oculto:**
   - Seleção direta de alvo não percebido retorna `P7_GENERIC_UNPERCEIVED_TARGET_ERROR` (idêntico byte-a-byte a ID inexistente).
   - Áreas (`deep-slumber`, `waves-of-fatigue`, `waves-of-exhaustion`) resolvem inimigos ocultos no host sem vazar presença, RM, TR, eventos ou orçamento restante de 10 DV ao jogador (`hasOnlyHiddenPendingRolls: true`).

---

## 5. Manifesto Cirúrgico para Integração Serial Futura

Exportado executavelmente em `P7_SERIAL_INTEGRATION_MANIFEST` (`runtime-adapter.ts`):
1. `lib/rules/spells/canonical-id.ts`: registrar `P7_CONTROL_ALIASES` (12 IDs).
2. `lib/rules/spells/catalog.ts` & `effects.ts`: adicionar `P7_CATALOG_SPELL_DEFS` (`support: "reference"`) e discriminante `p7ControlMechanic`.
3. `lib/rules/types.ts` & `conditions.ts`: checar `spell:hideous-laughter` em `canAct()` (sem `helpless`/`dazed`), adicionar `chillTouchCharges` opcional em `Combatant` e hook de quebra de `spell:halt-undead` ao sofrer ataque ou dano.
4. `lib/rules/ability-breakdown.ts` & `checks.ts` & `stat-breakdowns.ts`: piso estrito 1 para `spell:touch-of-idiocy` e `spell:bestow-curse:ability-*`, não-empilhamento de `touch-of-idiocy` e aplicação de −4 de `spell:bestow-curse:rolls-penalty` em perícias/testes de atributo.
5. `lib/rules/sleep-allocation.ts`: incluir `spell:deep-slumber` em `hasMagicalSleep` e `awakenMagicalSleep`.
6. `lib/rules/effective-sheet.ts`: refletir penalidade/bloqueio de círculos de `touch-of-idiocy`, modos de `bestow-curse` (não dissipável), `hideous-laughter`, `halt-undead`, `ray-of-exhaustion` e níveis negativos temporários de `enervation`.
7. `lib/rules/spells/metamagic.ts` & `runtime-contract.ts` & `coverage-matrix.ts`: habilitar `extend-spell` nas 7 elegíveis, manter `persistent-spell` fail-closed nas 12 e manter todos os 12 IDs em `reference` até QA real (Arena/Mesa/PG/Chrome).
8. `lib/rules/combat/engine.ts` & `lib/rules/interactive-rolls/combat-runtime.ts` & `ActionBar`: ligar `planP7ControlCast` / `resolveP7ControlCast` / `projectP7PlanForViewer`, seletor dos 3 modos de `bestow-curse`, chip de fogo amigo em `waves-*`/`deep-slumber`, gate de consentimento PvP e rolagem d100 por turno da maldição de 50%.

---

## 6. Limitações Honestas Mantidas

- **Não integrado ao runtime compartilhado nesta fatia paralela** (`runtimeRegistered: false`, `catalogPromoted: false`, selo `reference` preservado).
- **`chill-touch` cargas 2..NC:** o pool puro está implementado e testado (`P7ChillTouchChargePool`), mas o disparo de toques subsequentes em turnos futuros depende do campo opcional no `Combatant` durante a integração serial.
- **Maldição customizada (`bestow-curse`), contramágica reativa (`bestow-curse` ↔ `remove-curse`), fuga manual de PC assustado/apavorado e seleção de slot preparado perdido em `enervation`:** mantidos sob arbitragem do Mestre / escolha explícita do jogador, sem automação artificial.
- **Bloqueadas mantidas fora do lote:** `ghoul-touch`, `eyebite` e `symbol-of-pain`.

---

## 7. Gates Executados nesta Fatia (sem build/PG/Chrome concorrentes)

- **Vitest focal (`--maxWorkers=2`):** `npx vitest run --maxWorkers=2 lib/rules/spells/p7-control/p7-control.test.ts` — **17/17 testes aprovados**.
- **Regressão focal vizinha (`--maxWorkers=2`):** `lib/rules/spells/catalog.test.ts`, `lib/rules/sleep-allocation.test.ts`, `lib/rules/conditions.test.ts` — **16/16 testes aprovados** (total **33/33**).
- **ESLint focal (`--max-warnings 0`):** `npx eslint --max-warnings 0 lib/rules/spells/p7-control/` — **0 erros, 0 avisos**.
- **TypeScript (`npx tsc --noEmit`):** **0 erros** em `lib/rules/spells/p7-control/` (restam exclusivamente os 5 erros transitórios pré-existentes de `RouteContext`/`LayoutProps` ausentes sem `.next/types`, idênticos ao baseline sem `next build`).
- **Não executados por diretriz paralela:** `next build`, PostgreSQL, Chrome/E2E, push e deploy.


## 8. Integração serial A — Imobilizar Animal

Base P6 homologada `ea4a4346`; fonte pura P7 preservada em `e5e4d2ed`. Registrada somente `hold-animal`, com efeito, alias, débito e identificadores próprios. Reúso da continuação P2 de Imobilizar Monstro: animal estrito (tipo, não aparência), resistência à magia, Vontade inicial e repetição como ação de rodada completa, imunidade mental, Movimentação Livre, duração 1 rod/NC, Estender dobra rodadas e segundos (ocorrência exata). Autorização de Mestre para controle de PC de outro jogador; sem transferência de titularidade. A ausência de opção para dispensar voluntariamente (D) segue explicitamente pendente. Magia Persistente não elegível. Não alteradas as regras das magias P0/P6.

Gates desta fatia: 93 focais (8 suítes P0/P1A/P1B/P2/P7), 5/5 específicos após inclusão do teste de Estender e repetição; TS/lint focais aprovados. Sem browser/PG/build, selo Consulta mantido. Total após esta fatia: 156 rotas registradas, 151 executáveis, 5 bloqueios históricos; demais 11 P7 ainda não registrados. A publicação exige QA real separada.

## 9. Integração serial B — Gargalhada Histérica

Conjurável por host P2/rolagens canônicas. Condição própria `laughing`, sem marcação de `dazed`, `stunned` ou `helpless`; postura `prone` é mudança independente e não termina ao expirar/dissipar. Vontade +4 somente quando tipos conhecidos diferentes, INT≤2 imune, RM e imunidade mental respeitadas, Estender por duração canônica. TR humano pendente com bônus congelado, autorização PvP/Mestre; titularidade intacta. Skip de turno mantém a contagem dos efeitos e não antecipa vitória. Condição mostrada na iniciativa, mesa, token e ficha efetiva. Conjuração sobre alvo em modo de voo deliberadamente bloqueada antes de gasto até resolução da queda específica; sem inventar desfecho.

Gates: 115/115 em 11 suítes focais, TypeScript focal PASS, lint 0 erros (1 aviso preexistente de `living` em engine). Sem Chrome/PG/build. 157 rotas registradas, 152 executáveis; ambas P7 permanecem Consulta e precisam homologação de ingresso real.

### B.1 — Persistência de herói
Roundtrip Mesa e História preserva `laughing` somente com efeito cronometrado válido, e avanço de 24 s remove a condição após quatro rodadas sem alterar postura no contexto da Mesa. 27/27 focais (P7B + jornada e campanha), TSC/lint focais PASS. Companheiros persistidos sem activeEffects continuam dependentes de uma fatia de duração própria; não foram alterados.

## 10. Integração serial C — Ondas de Fadiga e Ondas de Exaustão

Efeito novo discriminado sem campo de TR fictício. Cone host 3D 30/60 pés, alcance tridimensional e linha de efeito, direção por ponto ou alvo percebido, excluindo somente conjurador. Não aceita direção nula (conjuração estritamente vertical sem deslocamento horizontal ainda não suportada). Afeta aliados, com aviso visível; imunidades e Proteção contra a Morte/Soulfire, mortos-vivos, construtos e ausência de CON. RM manual P3 para alvos percebidos, sem expor identidade oculta; snapshot congelado e idempotência, sem TR. Condições são instantâneas, não ActiveEffects: fadiga não escala por repetição, exaustão substitui fadiga. Companheiro exausto agora preservado no reload e recuperação natural de 8h passa a fatigado, segundo descanso elimina fadiga; não muda PV/XP ou morte. Magias P7A/B seguem RM síncrona herdada de P2 (TR humano), sem promessa de RM manual até homologação própria.

Gates: 95/95 8 suites focais, incluindo projeção, P7 puro, P0/P1/P2 e companion/rest; TSC focal PASS, lint 0 erros/1 aviso anterior (`living`). 159 registros / 154 executáveis; quatro P7 permanecem Consulta. Sem build/PG/Chrome e nenhuma publicação.

## 11. Gate de integração serial P7 A/B/C

Integrado sobre main `d81c2aad` (MCP e golpe manual) sem conflitos. Nomes de apresentação do catálogo seguem exclusivamente fonte do compêndio; aliases PT registradas e rótulos de efeito mantidos. Auditoria atualizada para 159 rotas / 154 executáveis. Novos registros continuam com selo Consulta, sem promessa global: esta homologação provou as superfícies abaixo, não Arena Online/PvP ou História Cooperativa em navegador, nem RM interativa dos dois controles P2, dispensa voluntária ou quedas não suportadas.

- Vitest completo depois de estabilizar dependências locais e reconciliar auditoria: 421 suítes PASS, **3284 testes PASS**, 113 skips exclusivos de DB.
- PostgreSQL loopback UTC descartável: 6/6 regressões reais P0/P1A/P1B/P2/P6/P7. Novo teste P7 usa Mesa, quatro casts, débitos exatos, CAS/idempotência, imunidade/visibilidade e global intocada.
- TypeScript standalone, Next 16.5.3 Turbopack production build, lint 0 erros / 28 avisos anteriores.
- Chrome real Next: **24/24** (4 magias × 3 superfícies × desktop 1280 / mobile 390): Arena Local, História Solo e Mesa GM combate. Seleção explícita de segundo slot; condição real; recarga; cone sem TR, RM jogador visível e aviso de aliados. Mesa: inimigo oculto não aparece na projeção antes/depois. Fixture sintética isolada, nada em contas reais. Evidência mantida na pasta de QA `dvinte-p7-final-2712-evidencias` (scripts, logs e screenshots).
- Primeiro full interrompido pela troca de symlink de dependências para clone APFS durante testes (React/WebGL duplicados); todos os checks foram reexecutados no ambiente estável, sem ignorar falhas.

## 12. Pós-P8 — Raio da Exaustão / Assustar: prontidão do host

Base `6e140d30`; análise da branch `feat/p7-next-2712`. Os quatro P7 publicados permanecem os únicos IDs P7 ligados ao motor. Não criar entradas executáveis para simular suporte: as duas magias abaixo continuam **Consulta**, assim como os outros seis IDs P7 sem host. Compêndio 616, 162 rotas / 157 executáveis, sem alteração.

### Raio da Exaustão (prioridade primeiro)

A resolução pura já distingue acerto de toque à distância (inclui nat 1/20, sem multiplicador por crítico), RM, Fortitude parcial (sucesso = fadiga; falha = exaustão), condição prévia e duração 1 min/NC. Regressão adicionada: acerto/erro, RM resistente, TR parcial e falho, falta de rolagem exigida sem mutação, PV intactos, débito único da simulação, duração 50 rodadas / 300 s em NC5, expiração preserva condições independentes (teste anterior). O simulador não é o host de produção e não prova idempotência autoritativa.

**Bloqueios verificados no host:**

- `lib/rules/combat/engine.ts`, ramo `ray-or-touch`: o `AttackProfile` sintético passa por `resolveAttack`, cujo caminho de dano/crítico e gatilhos de golpe não é uma primitiva de acerto sem dano. `spell-damage-save` atual (ramo `applyCondition`) assume TR que **anula**, não um resultado que aplica uma de duas condições. Não basta registrar a magia com `onSave: "half"`/dano zero: produz semântica inadequada e/ou dano fictício.
- `lib/rules/condition-clock.ts` só aceita âncoras de condições `deafened`, `blinded`, `dazed`, `stunned`, `paralyzed` e rejeita outros campos. Hoje `untrackedConditionClaims` só protege sobreposição posterior se houver âncora. Acrescentar `fatigued/exhausted` à lista sem alterar os fluxos de descanso, dissipação, remoção/restauração, P7 waves e projeção pode apagar condição independente ou torná-la permanente.
- `lib/rules/ability-breakdown.ts` já usa a maior penalidade de FOR/DES (−6 **ou** −2); não é necessário duplicar os modificadores. A origem de cada condição, contudo, ainda precisa ser conservada em todas as transições, inclusive uma exaustão instantânea recebida durante efeito temporário, e expiração enquanto outro efeito de fadiga ainda está vigente.

Fatia serial proposta, antes de disponibilizar no Grimório:
1. Host de acerto de toque sem dano: mesmos cálculos, LoE 3D, alcance, cover, camuflagem/imagens, proibição de dano/crit/gatilhos de arma; ataque autoritativo com mesmo slot/CAS que conjuração normal. Ataque errado não gera RM/TR nem aplica condição. Validar permissões e origem do slot antes do débito. Sem modificações na execução de raios de dano legados.
2. Continuação tipada P3 `RayExhaustion` que congela a ocorrência (NC, círculo, escola, alvo, eventual Estender), requer RM quando aplicável e então Fortitude; não antecipar RNG nem efeito. Alvo já fatigado torna-se exausto mesmo se passar; alvo já exausto não recebe novo efeito. Falha por RM não gera TR. Recarregar/repetir/timeout não debitam nem resolvem duas vezes. Nenhum ID/efeito/resultado de alvo oculto na projeção de outro jogador.
3. Subtipo de condição temporária com relógio e provenance canônicos; teste de transições concorrentes: fadiga prévia bruta ou temporária + raio; nova fadiga/exaustão de Fúria/waves após raio; fontes temporárias diversas; expirar/dissipar apenas a fonte, restauração legítima remove ou rebaixa sem resurrectar condições; redução pelo descanso somente de fontes elegíveis. Não acumular −2/−6, nem permitir rest curar antes da expiração por eliminar o vetor errado. Persistência Mesa/História com tempo de jogo real e companion, sem cruzar ficha global; snapshots antigos continuam invariáveis.
4. Ingress normal/domínio (se autorizado pela lista), preparado/espontâneo, metamagia Estender e Anyspell por ocorrência. Testes reais Arena Local/Online, Mesa, História Solo/Co-op com P3 e casos ocultos, validação de slot e replay. Ficha e painel exibem condição e relógio correto. Somente após gate promover o suporte por superfície, não automaticamente.

### Assustar

Reúso do motor P1B de seleção múltipla exige nova rota dedicada: 1 criatura viva a cada 3 NC, cada alvo a menos de 6 DV (não inferir DV de PV), todos a no máximo 30 pés entre si, alcance médio, LoE, RM e Vontade parcial independentes, duração 1 rod/NC (passou = 1 rodada). O genérico `control` em `engine.ts` foca `targetId`/área e não aceita essa seleção exata. Além disso a projeção de `evaluateFearEscalation` no simulador substitui condições anteriores ao escalar; não é seguro no host deixar expiração apagar medo de outra fonte. Necessário calcular estágio efetivo de medo a partir de fontes independentes (penalidade única), permitir fuga/encurralado do alvo conforme regra, consentimento de PC e manter IA/UI/privacidade. Não habilitar versão de alvo único limitando a regra sem acordo.

### Outros seis P7 restantes

- `deep-slumber` / `halt-undead`: contrato de conjuração/continuação e quebra já documentado no plano de sono/imobilização mortos-vivos (não duplicar).
- `bestow-curse`: escolha explícita de modo, permanente e não dissipável, inação por turno autoritativa, remover maldição; sem motor de inação e escolha não é magia completa.
- `touch-of-idiocy`: depende da mesma primitiva de toque sem dano e bloqueio de círculos/preparações pelo atributo efetivo, sem converter penalidade em dano.
- `chill-touch`: toque múltiplo por NC e cargas em turnos subsequentes, casos mortos-vivos e dano efetivo de atributo, medo e persistência; sem conjunto completo não expor.
- `enervation`: níveis negativos temporários, supressão de círculos/slot escolhido e escalada correta até morte por DV, críticos/RM e recuperação; não substituir por simples dano.

**Próximo passo de alto retorno:** solver canônico de acerto sem dano e continuação P3 parcial, depois provenance e relógio da única condição de Raio. Separar os commits/revisões; manter Assustar e demais consulta até respectivos contratos. Sem alteração de engine/UI/registro/badges nesta revisão.

### 12.1. Checkpoints técnicos A/B (sem ingresso)

- **A** (`b9b59b52`): primitiva interna `resolveNonDamagingSpellRay`, usando o mesmo pipeline autoritativo de ataque à distância até a resolução de CA de toque, LoE 3D, alcance, imagem espelhada, Blink e camuflagem. O resultado não depende de um evento `hit` intermediário (pode ser frustrado depois). Encerra antes de dano, crítico, riders e ataques extras. Nenhum tipo de ação, entrada de catálogo ou CTA novo. O chamador futuro é responsável pela política de alvo, slot, turno, autorização, percepção e reação à conjuração; não é API pública. Alvos que o motor legado considera não atacáveis (por exemplo, moribundos) ainda não têm cobertura desta primitiva. 104/104 focais, incluindo regressões do engine.
- **B**: `ray-exhaustion-continuation.ts` congela no host uma ocorrência normal de C3 ou convencional Estender C4 (CD continua no círculo nativo), NC/DC, alvo, identidade de ação, RM exigida e duas possíveis âncoras, antes de rolagem pendente. Máquina pura `touch → sr (se aplicável) → fort → settled`, rejeita prova fora de ordem e não produz dano nem gera RNG. Âncora de condição ampliada **apenas** para efeito `spell:ray-of-exhaustion` fatigue/exhaustion; teste de reaplicação idempotente do ID, fonte independente anterior/posterior, expiração no turno do conjurador e transição destacada para tempo de jogo. O objeto é privado do host e não deve ser aceito do cliente nem projetado. Não consome slot, não resolve P3 nem torna a magia executável sozinho: integrar depois ao CAS/ledger existente, autorização, RNG e projeção; provar mutações atômicas, recuperação, imunidades, casos ocultos, dispels/descanso/companions e os hosts reais antes de abrir o ingresso. Anyspell também requer contrato de ocorrência específico, ainda bloqueado. Nenhuma alteração nas regras das quatro magias P7 publicadas.

### 12.2. Fatia C — piloto de host Mesa GM (não publicado)

Conectado ao `applyAction` real **somente em combate Mesa GM (`endPolicy=manual-gm`) com P3 habilitado**, Mago preparado C3 normal ou C4 Estender convencional. Ocorrência explícita obrigatória, sem fallback quando omitida. Sem suporte de Anyspell, espontâneos, armas/itens de magia substitutivos, alvo aliado/moribundo, conjuração sob armadura com chance de falha arcana, Arena ou História neste piloto. Não há promoção de selo. O catálogo registra 163 rotas (158 com execução em algum contexto, 168 IDs auditados), mantendo 616 magias e os selos públicos; o catálogo MCP geral permanece 157 executáveis e descreve o Raio como `sheet-only` com nota de piloto Mesa.

A validação da ação mantém autorização, alcance/LoE e alvo percebido antes de débito; o pipeline de conjuração gasta apenas a ocorrência. Toque sem dano antes de RM, sem confirmação de crítico; P3 oferece RM ao conjurador e somente após êxito a Fortitude ao alvo. NPCs/IA usam o resolver canônico no mesmo estágio. Continuação privada persistida no tipo P3, sem pre-roll de RM/Fortitude; resolução e timeout passam pelo mesmo arquivo de pedidos, e a projeção descarta o conteúdo privado. Mudanças de condição, ocorrência ou alvo incompatíveis cancelam a continuação sem RNG/efeito. Âncora de iniciativa e metadados Estender próprios; prova de retirada por dissipação e evolução do relógio preservando fonte independente.

Regressões sintéticas reais: `ray-exhaustion-runtime.test.ts` (8 casos) cobre débito/slots C3+C4, CD nativa, sequência e RNG, RM falha, save parcial e exaustão prévia, reload JSON e idempotência, timeout, tentativa sem slot/oculta/ator forjado, cancelamento por estado obsoleto, projeção da origem oculta, persistência/expiração/descanso/dissipação e consulta do catálogo MCP. O teste de Remover Efeitos utiliza uma dissipação com rolagem sintética suficiente (não altera a política de Dissipar existente). Nenhum teste usa ficha real.

**GO focal do piloto, NO-GO para promoção ampla ou publicação sem gate serial real.** Ainda faltam PostgreSQL real descartável e navegador com dois usuários (seleção explícita e autorização do host/store, Desktop/Mobile, recarga durante SR/Fortitude), roll logs/efeitos ocultos em Mesa real, fixtures de restauração, imunidades adicionais e supressão da fadiga mágica temporária ao entrar em Campo Antimagia após a conjuração. Desvincular e reativar o relógio com companions e evolução de efeitos ainda deve ser homologado pela frente correspondente. Não habilitar outros hosts nem prometer execução via MCP antes desses gates. Assustar permanece sem rota.


### 12.3. Antimagia: claims do Raio no host

Apenas âncoras válidas de Raio recebem supressão dinâmica nos pontos canônicos de movimento terrestre/aéreo, início de turno e settlement. Dentro de Campo Antimagia, a condição exclusivamente mágica deixa de atuar, mas seu relógio segue; ao sair retorna somente se a âncora ainda existe. Condição independente de fadiga/exaustão — inclusive adquirida enquanto a mágica está suprimida — permanece e não é apagada por dissipação/expiração. Não se remove a âncora para simular supressão ou se aplica novo débito/rolagem. Testes do motor com entrada/saída real por ações de movimento, duração/ID idênticos, e expiração durante supressão preservando claim independente. 50/50 focais, lint 0 erros (1 aviso anterior); runtime restrito à Mesa, sem promoção ou publicação. O campo foi povoado por fixture sintética; teste PostgreSQL/browser e adjudicação fora da Mesa continuam pendentes.


### 12.4. Recuperação sem transformar magia temporária em fadiga indefinida

O settlement canônico de Restauração Menor converte a âncora exhausted do Raio em fatigued na mesma ocorrência, com duração/NC/id/relógio originais, em vez de introduzir fadiga comum indefinida. Se havia exaustão independente, sua fadiga residual comum segue existente mesmo depois da expiração mágica; uma segunda Restauração Menor remove a fadiga e sua âncora integralmente, sem reativar ao sair da antimagia. Sem Raio, o comportamento P1B legado permanece. Teste de settlement com/sem claim independente, espelho de vitais, expiração e segundo tratamento; regressões P1B continuam passando (28/28 focais, TS focal e lint 0 erros). A prova do novo cruzamento em Mesa PostgreSQL/browser ainda é pendente; não promove o selo.

### 12.5. Imunidades e projeção completa da Mesa

A imunidade por ausência explícita de Constituição considera a regra de não-atributo e Fortitude danosa. Morto-vivo, construto, ausência de CON, Imunidade à Magia e alvo já exausto não ganham novo efeito nem pedidos RM/Fortitude após o acerto, embora a ocorrência seja gasta uma vez. A projeção real da Mesa (NPC conjurador oculto, PC alvo controlado) conserva a condição aplicada e não revela ID/nome do conjurador ou conteúdo privado da continuação, antes e depois do pedido. 34/34 focais P7, 12/12 finais de runtime, lint 0 erros. Sem mudança de badge ou publicação.

## 13. Próxima família após gate do Raio: Toque da Idiotice (contrato antes do host)

Priorizar Toque da Idiotice (C2 Mago/Feiticeiro, 10 min/NC, RM, nenhum TR; Estender C3) porque reaproveita o acerto sem dano do Raio e o checkpoint RM P3 sem introduzir um segundo motor. Ainda **Consulta**. A fonte SRD fixada e a especificação P7 já estão no repositório. Não usar o fluxo antigo de dano zero, que pode disparar crítico, armas e dano fantasma. Não declarar o piloto como disponível enquanto falhar qualquer gate abaixo.

1. **Acerto:** estender a primitiva interna de acerto sem dano para toque corpo a corpo, com alcance real/LoE e CA toque; não simular ray ranged, não conceder ataque extra, não criar carga persistente de toque até existir contrato canônico de hold charge. Consentimento/adjudicação quando afeta controle de PC conforme política do host. Exige preparação/slot exato e gasto uma vez, reação/Concentração antes do ataque. Inicialmente Mesa GM/Mago preparado C2/C3 sem falha arcana nem Anyspell; demais hosts fail-closed e motivo explícito. A magia não requer teste de Vontade/Fortitude; imunidade mental ou RM impedem a penalidade.
2. **Provenance dinâmica de penalidades:** o simulador P7 atual calcula maior valor, substitui todos os IDs anteriores e avalia impacto sobre score já reduzido — isso pode reiniciar a duração da aplicação mais forte e somar a penalidade no preview. Não é equivalente à regra real. O motor efetivo atual soma penalidades de efeito e só aplica piso 1 especial a Raio do Enfraquecimento. Novo contrato precisa registrar ocorrências independentes (1d6 único para INT/SAB/CAR), calcular apenas a maior ativa por alvo, com duração de cada uma e retorno à menor ao expirar/dissipar a maior. Piso 1 para penalidade mágica enquanto atributo não zerou por dano/dreno real; sem curar dano/dreno, sem reduzir atributos físicos, sem alterar build global. Antimagia suspende contribuição e mantém os relógios; Lesser Restoration remove a penalidade mágica elegível sem converter em perda/dano. Ficha efetiva deve mostrar contribuição aplicada x suprimida.
3. **Conjuração:** UI de ficha efetiva já mostra se score atual suporta círculo, mas o host genérico de cast não aplica esse gate universal. Não habilitar Toque da Idiotice até getLegalActions **e** validação autoritativa pré-gasto usarem o mesmo calculador por progressão real e círculo exigido. Respeitar nível nativo versus slot ocupado e metamagia, domínio, origem Anyspell e tabelas multiclasse; não confundir com DMM ou CL temporário. Não marcar magia bloqueada como gasta e não retirar do grimório. Recalcular a cada turno/mudança de efeito, não congelar capacidade perdida. Preservar permissões, revalidação de atraso e projeção.
4. **QA:** toque errado não gera RM nem 1d6, toque em alvo imune não abre rolagem falsa; RM manual do conjurador, replay/timeout sem duplo gasto, efeito 10min/NC/C3 estendido, menor e maior coexistem sem somar nem renovar a mais forte, dissipar a forte restaura a fraca, passagem de tempo/descanso, AMF entrada/saída, cura, dano/dreno real, dois conjuradores de progressões diferentes, tentativa de conjurar com atributo insuficiente não produz RNG nem gasto (inclusive payload forjado e restauração legítima libera novamente). PG Mesa real e desktop/mobile antes de qualquer badge por superfície.

**Ordem posterior:** Drenar Temporário (Enervation) compartilha acerto ranged-touch e RM, mas não reutiliza efeito sem crítico indiscriminadamente: 1d4 níveis negativos com crítico, PV temporários para mortos-vivos, fontes com relógios independentes 1h/NC (máx.15h), supressão de espaços sem apagar preparo, escolha humana para maior círculo quando houver alternativas, morte por DV reais, recuperação legítima e proteção Death Ward. Precisa contrato de ledger de níveis negativos (o número escalar atual não representa fonte/expiração/slot escolhido) antes de runtime. Assustar continua após a máquina de medo por fontes/estágio e seletor multi-alvo verificado; não fazer versão de alvo único. Nenhum trabalho destes conflita com companion nem anuncia conjuração nova enquanto o Raio aguarda homologação.

### QA combinada 28/12 (pendente)
- Ray preserva escopo Mesa; o receipt pendente da própria Concentração defensiva é excluído exclusivamente da visão de leitura da âncora quando conjurador, alvo, magia e ocorrência gasta coincidem. Fila real inalterada; outras pendências ainda bloqueiam. Regressão sintética cobre Concentração → RM → Fortitude → repetição sem novo gasto/efeito.
- Guarda de alvo preciso no menu e antes do débito usa a mesma percepção canônica das demais magias direcionadas. Nenhum selo foi promovido. Homologação PostgreSQL/Chrome e testes integrados ainda não executados.

### 13-A. Toque da Idiotice — checkpoint puro (não ingressa em combate)

Novo módulo touch-idiocy-contract.ts: validação host-only restrita a Mesa GM P3, Mago preparado C2 ou Estender C3, ocorrência específica, requisito nativo INT12, CL efetivo, alcance/toque corpo a corpo/LoE, consentimento e percepção comprovados pela autoridade, sem ASF neste recorte. Nenhum roll, débito, CTA ou projeção no módulo. A família ainda é Consulta.

- Continuação selada: toque melee sem dano/crit, miss terminal; imunidade mental/Imunidade à Magia terminal, RM antes da única face d6, nenhum TR. Prova de toque não aceita ranged nem damage/crit. Roll IDs únicos e castActionId, rejeição de stale e terminal. O host futuro deve conferir ocorrência já debitada e roll originário em estado atual. Não expor readiness diferenciada de alvo oculto/immune.
- Ocorrência independente conserva a face 1–6 e identidade exata, fonte, alvo, slot, 600s × NC (x2 Estender), proveniência oculta e duração. Ledger separado (não usa abilityBonus de ActiveEffect, que hoje somaria incorretamente). Cálculo puro usa atributos efetivos dos demais efeitos, dano e dreno do motor canônico, aplica apenas maior magnitude ativa, piso1 somente quando atributo já era positivo, mantém zero real. AMF suspende todos sem alterar tempo, expiração/dissipação de uma fonte revela a seguinte. Próprio elapsed por ocorrência vem do host; relógio de condição existente é restrito a condição-only e não serve para este bônus. Tombstones/receipts duráveis por castActionId impedem reapplicação após expiração, exigidos no host; não basta comparar o array vivo.
- Gate de círculo por atributo efetivo >=10+nível efetivo da magia, não círculo de slot elevado por Estender. Usar o mesmo gate em legal actions/UI e ingressos autoritativos antes de RNG/débito; preparação permanece na ficha enquanto efeito ativo. Reavaliar em DMM, Anyspell, domínio e multiclasse conforme fonte real. Não aplicar globalmente esta função sem resolver os demais progressions.
- Fase B: extensão do ataque sem dano do Raio para kind touch e CA toque melee (não reutilizar ranged touch, não gerar dano 0 com triggers de crítico/arma, sem hold-charge fictício). P3 de acerto/RM/1d6 + timeout e CAS, source visibility e target ACL, version gate para snapshots antigos. Fase C: integrar ledger aos efetivos e relógios de combate/jornada, recovery/dispel/AMF, suppression labels e gates de círculos. Fase D: caso PG descartável real com dono e Mestre, 1280/390, replay sem duplo débito, testa endpoints de todas as superfícies e promoção somente então.

### 13-B/C candidato runtime piloto Mesa (não homologado em produção)
- Rota real de toque melee sem dano, crit, gasto de smite ou triggers de dano/arma, usando cálculo CA toque do motor (sem bônus Point Blank a melee). Mesa manual-gm + P3, Mago preparado C2 normal ou C3 Estender exato, sem ASF e sem DMM/Anyspell. Alvo apenas monster NPC sem owner ou companheiro; não habilita PvP/controle PC. Concentração defensiva P3, seguida de toque e RM P3; só então face d6 autoritativa. Receipt atual de concentração é omitido da visão read-only de âncora somente quando ação/actor/target/slot coincidem, sem alterar fila e sem ignorar outros pendentes. Replay de RM não repete RNG.
- ActiveEffect independente por castId com relógio caster-initiative/tempo de jogo, exatamente três penalidades iguais e nenhum estado extra (validação de shape restrita a este ID). Ability breakdown separa o maior valor ativo, mostra demais suprimidos, calcula depois de outras perdas preservando piso1 e zero de dano/dreno real. AMF sinaliza supressão sem apagar duração. Restauração Menor reutiliza regra de penalidade mágica existente. O gate de conjuração no actor penalizado usa atributo de progressão e nível efetivo de spell (não círculo ocupado por Estender), tanto lista legal quanto execução autoritativa; request defensivo stale é cancelado/recusado antes de RNG. Não altera fichas globais.
- Catálogo permanece Consulta. Há 1 rota registrada adicional no universo auditado; não equivale a magia globalmente automatizada. Arena, História e PC alvo não têm CTA legal neste recorte; fontes de Anyspell, consumíveis, substituição de artefato e MCP de conta excluídas. Não simula hold charge, familiar/descarga diferida ou consentimento PvP. Ainda exige PG descartável/Chrome Mesa real, QA de transformações, outros ingressos de progressão/itens e revisão integrada com checkpoint Neon, antes de publicar/promover.

### Integração 28/12 — Toque
Candidato integrado sobre pacote final 5c47/afdc/a6bcff12. NPC-only Mesa P3 mantém (C2/C3 Estender), sem alterar a classificação de PV de NPC de classe aliado: não é alvo hostil deste piloto. Guardas precisas de percepção/LoE e seleção de ocorrência exata, consumíveis e artefatos bloqueados antes de gasto. Consulta preservada; contagens esperadas 174 runtime / 179 auditadas / 169 executáveis no motor, MCP global 165. Testes Cloud e PG ainda necessários.

### 14-A. Enervação / Drenar Temporário — contrato puro

Fonte SRD spells/spells-d-e.md (enervation) e regra energy drain / negative levels do mesmo commit SRD. C4 Mago/Feiticeiro, V/S, padrão, raio de toque à distância, alcance Curto, RM sim, nenhum TR; duração instantânea, efeitos negativos 1h por NC até 15h. Não Estender/Persistente. Cada nível dá −1 ataque/TR/perícia/teste de atributo/nível efetivo e −5 PV, cumulativo. Morte quando total >= DV reais. Sem Fortitude após 24h, sem perda permanente de nível, não concede PV temporários ao conjurador. Crítico confirmado pode dobrar níveis negativos (não dano de PV); morto-vivo recebe 1d4×5 PV temporários 1h, não dobra neste ramo; Proteção contra a Morte/Soulfire, Imunidade à Magia e construtos bloqueiam conforme P7 existente. Após a aplicação instantânea, não tratar níveis negativos como buff dissipável nem suprimi-los por antimagia; AMF na aquisição impede efeito, recuperação é natural/Restoration legítima.

- Novo contrato host-only em enervation-contract.ts: Mesa P3, Mago preparado C4 normal exato, atributo INT14, alcance Curto/LoE, preparo sem ASF e fonte/percepção verificadas. Raio sem HP damage, crítico somente por confirmação do host, RM antes de 1d4, etapas terminais miss/immune/resisted. DV confiáveis obrigatórios em vivo; não estimar DV de PV/ND. Nenhuma legal action/roll/debito/HP/registry neste módulo.
- Ledger de cada nível negativo, IDs por cast e índice, source, target, CL e relógio em segundos. Stack entre ocorrências, retirada por IDs e recibos de Restoration, sem dreno definitivo, sem TR de expiração; replay exige tombstone persistente. Total canônico considera níveis de outras fontes pela autoridade, não soma ao scalar que já inclui estes. Retorna proposta de morte, nunca ressuscita depois da expiração. O motor futuro reaproveita syncNegativeLevelHpShift para PV uma vez, precisa preservar natureza/tempo das outras fontes.
- **Recibo de slot diário separado de nível negativo:** regra SRD geral de energia negativa diz perder acesso ao maior círculo atualmente disponível como se tivesse conjurado; se empate o jogador escolhe. A preparação continua no grimório, mas não pode ser usada. Expirar/restaurar o nível negativo não reabastece o slot dessa época (não é spellbook removido nem refund). O próximo preparo/recarga legítima enquanto ainda há negativos recebe um slot a menos no círculo máximo por nível. Seleção e débito devem considerar todas as progressões, ocorrência normal/domínio/Anyspell/espaços espontâneos, círculo efetivamente disponível, sem contar duas vezes os já gastos. O contrato escolhe entre IDs canônicos fornecidos pelo host sem adivinhar; para capacidades do próximo preparo, use lista de capacidades e recibos próprios com regra de escolha equivalente. Não abrir uma segunda macro de recarga.
- Fase B: primitiva ray sem dano HP, P3 confirmação de crítico e RM/1d4, nenhum on-hit de arma/dano/crit multiplicador de PV. CAS/ACL/timeout, ID da conjuração, exact slot C4 fonte e tato de ocultos. Caster/target não precisam ter mesmo owner; P3 de perda de slot somente vítima/GM, não ao atacante. Após resolver montante e antes de commit final, escolhas de ocorrência perdidas e recarga com saldo validado, rejeitar stale, se derrota legitima morte sem reanimar por cura de atributo. Ramo undead usa tempHp source existente e regra de não acumular/expiração da fonte. Fase C: persistência de ledger/tombstone (combat/Story/Mesa) e integração aos checks, nível efetivo progressões, PV e morte/Restoration. Reaproveitar o scalar atual somente como projeção calculada; não editar builds globais. Fase D: QA real PG, Chrome desktop/mobile, dois users, caster C4, miss/RM, wards, críticos, undead, HD fracionário/ausente, multiple levels e escolhas no highest circle, sem RNG em replay, expire sem devolver slots, preparação reduzida somente quando necessário, 15h cap, sem 24h Fortitude. Continuar Consulta até gates.

### 14-B1. Correções do núcleo de combate (sem CTA Enervação)

- Raio não danoso com confirmação crítica explícita: reutiliza as jogadas canônicas de ameaça, CA de toque, imunidade e fortificação, para entregar apenas `hit/criticalConfirmed`. Encerra antes de PV, dano, riders e ataques extras, sem consumir slot por conta própria. Raio da Exaustão e Toque da Idiotice continuam sem crit. Camuflagem que impede entrega também impede confirmação. 14/14 testes da primitiva e do contrato.
- Auditoria encontrou divergência: TR e NC já reduzem o scalar `negativeLevels`; HUD de ataque também, mas ataque real e preview de sequência não. Correção aplica uma única redução ao bônus de ataque (mostrada no log), não reduz BBA, iterativos, CA ou dano. Bônus canônicos de Derrubar, Agarrar, Arte da Fuga e Concentração também deduzem a quantidade sem duplicar a regra de TR/NC. Helper escalar comum sem dependência circular. Não altera snapshot global, classe, talentos ou slot. 31/31 focais, TSC e lint sem erros (1 aviso prévio).
- Ainda requer revisão serial de replays que contêm níveis negativos antigos, outros testes de atributo/perícia e dano de spell adapters fora deste pipeline, além de ledger, epoch de slot, relógio e restauração. Nenhuma rota pública habilitada por esta fatia.
