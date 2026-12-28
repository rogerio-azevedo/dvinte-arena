# DVinte — P6-BUFFS: Lote de Buffs e Debuffs Numéricos de Grupo (27/12/2026)

- **Base publicada:** `origin/main` `cc23cc4272fcd191d32f375fc97f0198e88ae820`
- **Branch / worktree isolada:** `feat/p6-buffs-2712` (`../dvinte-p6-buffs-2712`, `node_modules` compartilhado imutável via symlink)
- **Escopo estrito:** módulos puros + adaptador preciso + testes focais exclusivamente em `lib/rules/spells/p6-mass-buffs/` e este documento em `docs/plans/p6-buffs-2712.md`.
- **Isolamento preservado:** zero alterações em `engine.ts`, `effects.ts`, `types.ts`, `effective-sheet.ts`, `catalog.ts`, `runtime-contract.ts`, `coverage-matrix.ts`, `metamagic.ts`, `effect-duration.ts`, `temporary-hp.ts`, UI, store, CSV ou banco. Selo do compêndio preservado intacto (`reference`).
- **Independência de frentes paralelas:** independente de **P6-DANO** e **P6-DEFESA**; sem sobreposição com P0, P1A/P1B, P2, P3 (transformações), P4, P5 (ressurreição), R1, R2 ou R4.

---

## 1. Auditoria do inventário, rotas atuais e fonte SRD 3.5 local

Auditado contra o snapshot SRD 3.5 local fixado (`lib/data/compendium/generated/spells.json`, commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`), `lib/rules/spells/catalog.ts`, `lib/rules/spells/effects.ts`, `lib/rules/spells/runtime-contract.ts`, `lib/rules/spells/coverage-matrix.ts` e `docs/plans/automacao-integral-magias-srd35-inventario.csv`.

### 1.1 Exclusão verificada (já funcional no motor)
- **`aid` (`Ajuda`) — EXCLUÍDA:** já está registrada e ativa em `PHASE5_SPELL_IDS` (`catalog.ts`), `SPELL_EFFECTS` (`effects.ts`), `coverage-matrix.ts`, `temporary-hp.ts`, `effect-duration.ts`, `metamagic.ts` (`SCENE_BUFFS`), `effective-sheet.ts` e `engine.ts` (selo `automated`). O preflight de P6-BUFFS rejeita `aid` explicitamente com `EXCLUDED_ALREADY_FUNCTIONAL`.
- Contrapartes de alvo único já funcionais igualmente excluídas: `bears-endurance`, `bulls-strength`, `cats-grace`, `eagles-splendor`, `foxs-cunning`, `owls-wisdom`, `heroism`, `bless`, `bane`, `prayer`, `resistance`, `haste`, `slow`, `divine-favor`, `divine-power`, `recitation`, `righteous-wrath-of-the-faithful`, `vigor-mass-lesser`.

### 1.2 Os 11 IDs realmente inéditos entregues em P6-BUFFS
Todos os **11 IDs** abaixo constam no inventário como `P6-triagem-por-familia`, `sem-registro-generico`, selo `reference`, sem qualquer registro em `SPELLS`, `SPELL_EFFECTS` ou `ALL_RUNTIME_SPELL_IDS`:

| # | ID canônico | Nome PT / EN | Escola / Descritores | Listas e círculos SRD 3.5 | Alcance / Alvo ou Área | Duração / Clock | Resistência / RM | Efeito numérico SRD 3.5 | Estender / Persistente | Selo |
|---:|---|---|---|---|---|---|---|---|---|---|
| 1 | `bears-endurance-mass` | Vigor do Urso em Massa / *Bear’s Endurance, Mass* | Transmutação | Clr 6, Drd 6, Feit 6, Mago 6 | Curto · 1 criat./NC (≤ 9 m entre si) | 1 min/NC (`10×NC` rod.) | Vontade anula (inof.) / RM Sim (inof.)\* | +4 melhoria CON (+2 PV/DV reais, não PV temp; sem efeito sem CON) | Sim (DMM Clr/Drd) / Não | `reference` |
| 2 | `bulls-strength-mass` | Força do Touro em Massa / *Bull’s Strength, Mass* | Transmutação | Clr 6, Drd 6, Feit 6, Mago 6 | Curto · 1 criat./NC (≤ 9 m entre si) | 1 min/NC (`10×NC` rod.) | Vontade anula (inof.) / RM Sim (inof.) | +4 melhoria FOR | Sim (DMM Clr/Drd) / Não | `reference` |
| 3 | `cats-grace-mass` | Agilidade do Gato em Massa / *Cat’s Grace, Mass* | Transmutação | Brd 6, Drd 6, Feit 6, Mago 6 | Curto · 1 criat./NC (≤ 9 m entre si) | 1 min/NC (`10×NC` rod.) | Vontade anula (inof.) / RM Sim | +4 melhoria DES (CA respeita `maxDex`, Reflexos +2) | Sim (DMM Drd) / Não | `reference` |
| 4 | `eagles-splendor-mass` | Esplendor da Águia em Massa / *Eagle’s Splendor, Mass* | Transmutação | Brd 6, Clr 6, Feit 6, Mago 6 | Curto · 1 criat./NC (≤ 9 m entre si) | 1 min/NC (`10×NC` rod.) | Vontade anula (inof.) / RM Sim | +4 melhoria CAR (eleva CD sem conceder espaços bônus) | Sim (DMM Clr) / Não | `reference` |
| 5 | `foxs-cunning-mass` | Astúcia da Raposa em Massa / *Fox’s Cunning, Mass* | Transmutação | Brd 6, Feit 6, Mago 6 | Curto · 1 criat./NC (≤ 9 m entre si) | 1 min/NC (`10×NC` rod.) | Vontade anula (inof.) / RM Sim | +4 melhoria INT (eleva CD sem espaços nem pontos de perícia extras) | Sim (sem DMM) / Não | `reference` |
| 6 | `owls-wisdom-mass` | Sabedoria da Coruja em Massa / *Owl’s Wisdom, Mass* | Transmutação | Clr 6, Drd 6, Feit 6, Mago 6 | Curto · 1 criat./NC (≤ 9 m entre si) | 1 min/NC (`10×NC` rod.) | Vontade anula (inof.) / RM Sim | +4 melhoria SAB (eleva Vontade e CD sem espaços bônus) | Sim (DMM Clr/Drd) / Não | `reference` |
| 7 | `good-hope` | Esperança Renovada / *Good Hope* | Encantamento (Compulsão) `[mind-affecting]` | **Brd 3** | Médio · 1 criat. viva/NC (≤ 9 m entre si) | 1 min/NC (`10×NC` rod.) | Vontade anula (inof.) / RM Sim (inof.) | +2 moral em ataques, TRs, dano de arma, perícias e testes de atributo; contramágica/dissipa `crushing-despair` | Sim (sem DMM) / Não | `reference` |
| 8 | `crushing-despair` | Desespero Esmagador / *Crushing Despair* | Encantamento (Compulsão) `[mind-affecting]` | Brd 3, Feit 4, Mago 4 | Fixo 9 m · Cone de 9 m (não poupa aliados) | 1 min/NC (`10×NC` rod.) | Vontade anula / RM Sim | −2 penalidade em ataques, TRs, dano de arma, perícias e testes de atributo; contramágica/dissipa `good-hope` | Sim (sem DMM) / Não | `reference` |
| 9 | `heroism-greater` | Heroísmo Maior / *Heroism, Greater* | Encantamento (Compulsão) `[mind-affecting]` | Brd 5, Feit 6, Mago 6 | Toque · 1 criatura tocada | **1 min/NC** (`10×NC` rod.) | Vontade anula (inof.) / RM Sim (inof.) | +4 moral em ataques, TRs e perícias (não dano/atributo); imunidade a medo; PV temp = NC (máx. 20) | Sim (sem DMM) / Não | `reference` |
| 10 | `rage` | Fúria (Magia) / *Rage* | Encantamento (Compulsão) `[mind-affecting]` | Brd 2, Feit 3, Mago 3 | Médio · 1 criat. viva voluntária / 3 NC (≤ 9 m entre si) | **Concentração + 1 rod/NC (D)** | Nenhum / RM Sim | +2 moral FOR e CON (+1 PV/DV reais), +1 moral Vontade (só Vontade), −2 CA, restrições de fúria bárbara **sem fadiga ao terminar** | **Não** (Concentração) / Não | `reference` |
| 11 | `virtue` | Virtude / *Virtue* | Transmutação | Clr 0, Drd 0, Pal 1 | Toque · 1 criatura tocada | **1 min fixo** (`10` rod.) | Fortitude anula (inof.) / RM Sim (inof.) | +1 PV temporário (não escala por NC; não dobra com Estender) | Sim (DMM Clr/Drd/Pal) / Não | `reference` |

### 1.3 Achados específicos da auditoria SRD local
1. **Discrepância de parser em `bears-endurance-mass` (\*):** no shard `spells.json`, o texto `"Mass bear ’s endurance works like bear ’s endurance..."` (espaço antes do apóstrofo) impediu o parser de associar `baseSpellId: "bears-endurance"`, deixando erroneamente `duration: special`, `savingThrow: none`, `spellResistance: false` e `components.divineFocus: false`. Em `specs.ts`, a especificação preserva a herança literal SRD 3.5 de `bears-endurance` e documenta formalmente a discrepância em `parserDiscrepancy`.
2. **`virtue` pré-listada em `effect-duration.ts`:** `"spell:virtue"` já constava em `TEMP_HP_EFFECT_SPEC_IDS` (`lib/rules/effect-duration.ts:14`), mas a magia não existia em `catalog.ts`, `effects.ts` nem `engine.ts`.
3. **`rage` magia vs. Fúria Bárbara:** `engine.ts` possuía exclusivamente a ação de classe do Bárbaro (`type: "rage"`, condição `"raging"` com +4 FOR/+4 CON/+2 Vontade e fadiga), nunca a magia SRD 3.5 `rage` (Bardo 2 / Feiticeiro-Mago 3). O módulo P6-BUFFS garante separação estrita sem jamais injetar a condição `"raging"` do Bárbaro.

---

## 2. Arquitetura entregue exclusivamente em `lib/rules/spells/p6-mass-buffs/`

| Arquivo | Responsabilidade |
|---|---|
| `types.ts` | Contratos puros, 11 IDs canônicos + exclusão explícita de `aid`, specs SRD, tipos de origem de slot, percepção, duração/concentração, empilhamento, plano congelado, resolução e projeção por audiência. |
| `specs.ts` | Especificações SRD 3.5 verificadas campo a campo (`P6_MASS_BUFF_SPECS`), aliases locais (`P6_MASS_BUFF_ALIASES`) e rascunho pronto de `SpellDef[]` (`P6_CATALOG_SPELL_DEFS`, todos com `support: "reference"`). |
| `slot-metamagic.ts` | Validação de espaço exato preparado (`preparedEntryId`, zero fallback legado para `actor.spells`), espontâneo (`spellSlots`, aumento para rodada completa com metamagia), `Anyspell`/`Anyspell Maior`, Estender/Persistente/DMM, cálculo de NC/CD e impedimentos de conjuração (Silêncio, Campo Antimagia, Forma Selvagem sem Magia Natural, Fúria ativa e gate de Surdez 20% sem pré-rolagem). |
| `targeting.ts` | Escalonamento de alcance via `computeSpellRangeFeet`, limite de alvos (`1/NC`, `floor(NC/3)` em `rage`, `1` em toque), dispersão 3D par-a-par `≤ 30 pés` via `validateMultiTargetPairwiseSpread`, cone 3D de 30 pés em `crushing-despair` (jamais poupando aliados no cone), filtros de tipo/vontade/CON/imunidade mental/AMF/RM/Imunidade à Magia e privacidade de percepção (`P6_GENERIC_UNPERCEIVED_TARGET_ERROR`). |
| `clock-and-effects.ts` | Agenda de duração (`6s/rodada`), construtor de `ActiveEffect` 100% compatível com `lib/rules/types.ts`, PV temporários determinísticos (`min(20, NC)` e `1` fixo), cálculo e reversão idempotente de PV derivados de CON (`isTemporaryHp: false`), cancelamento/dissipação mútua (`good-hope` ↔ `crushing-despair`), ciclo de vida em duas fases da concentração de `rage` (`Concentração` → `+1 rod/NC` → fim sem fadiga; dispensa `(D)`) e ticks de rodada/tempo de jogo. |
| `stacking-and-sheet.ts` | Avaliador SRD 3.5 de empilhamento por tipo (`enhancement`, `size`, `morale`, `luck`, `untyped` e deduplicação cross-caster de mesma magia penalizadora), verificação de imunidade a medo (`heroism-greater`), restrições de perícias e ações da magia `rage`, e ponte somente leitura `projectP6LiveSheetBridge` chamando o `projectEffectiveSheetView` real. |
| `runtime-adapter.ts` | Governança (`P6_MASS_BUFFS_INTEGRATION_STATUS`), manifesto para integrador serial (`P6_SERIAL_INTEGRATION_MANIFEST`), `preflightP6MassBuffCast`, `planP6MassBuffCast` (determinístico com `replayFingerprint`, zero `Math.random()`), `resolveP6MassBuffCast` (consumindo rolagens autoritativas injetadas), projeções `player`/`gm` sem vazamento lateral e simulador imutável `applyP6ResolutionToCombatState`. |
| `index.ts` | Barrel público do pacote `p6-mass-buffs`. |
| `p6-mass-buffs.test.ts` | Suíte focal determinística cobrindo paridade SRD 3.5, todas as 11 magias, exclusão de `aid`, empilhamento, relógio/concentração, slots exatos, Anyspell, metamagia/DMM, Ficha Viva e privacidade. |

---

## 3. Regras críticas e garantias implementadas

1. **Tipo de bônus e não empilhamento (SRD 3.5):**
   - Os 6 buffs em massa usam `enhancement` (não empilham com equipamento, contrapartes individuais ou `divine-power` +6 FOR; empilham com `size` de `righteous-might` e `morale` de `rage`).
   - `good-hope` (+2 moral) e `heroism-greater` (+4 moral) não empilham entre si nem com `heroism`/`bless`/`aid` nos eixos comuns, mas compõem corretamente nos eixos exclusivos (`heroism-greater` + `good-hope` = +4 ataque/TR/perícias e +2 dano de arma/testes de atributo) e empilham com `luck` (`prayer`).
   - `crushing-despair` (−2) empilha com penalidades de outras magias (`bane`, `prayer:debuff`), mas **nunca empilha consigo mesma** mesmo se conjurada por dois conjuradores distintos (mantém −2 e preserva a maior duração restante).
   - `rage` (+2 moral FOR/CON, +1 moral **somente** Vontade, −2 CA): não empilha moral com Fúria Bárbara (+4/+4/+2 prevalece) e não duplica −2 na CA quando sobreposta à condição `raging`.
2. **PV derivados de CON vs. PV temporários:**
   - `bears-endurance-mass` e `rage` calculam apenas o ganho **líquido** de modificador de CON após o melhor bônus pré-existente do mesmo tipo e aplicam/revertem `Δmod × DV` como PV reais (`isTemporaryHp: false`, podendo derrubar criatura ferida ao expirar). Criaturas sem CON (`construct`/`undead`/`hasNoConScore`) recebem 0.
   - `heroism-greater` concede `min(20, NC)` PV temporários (evitando o risco de `tempHpPerCasterLevel` sem teto em `engine.ts`) e `virtue` concede exatamente `1` PV temporário. Ambos operam via `grantTemporaryHp` / `absorbTemporaryHp` / `reconcileTemporaryHpSources` (mesma fonte não soma; fontes distintas somam em ordem cronológica).
3. **Contramágica e dissipação mútua (`good-hope` ↔ `crushing-despair`):**
   - Implementado o cancelamento mútuo SRD 3.5 FAQ: quando uma magia atinge alvo já sob a oposta (no caso de `crushing-despair`, somente após superar RM e o alvo falhar em Vontade), ambas se cancelam naquele alvo, enquanto outros alvos sem a oposta no mesmo lançamento recebem o efeito normalmente.
4. **Duração, relógio e concentração (`rage`):**
   - `1 min/NC` (`10×NC` rodadas, `60×NC` s), `virtue` `1 min` fixo (`10` rodadas, `60` s).
   - `rage` opera em duas fases: `concentrating` (`durationKind: "concentration"`) → `endP6RageConcentration` transiciona para `lingering` (`durationKind: "rounds"`, `NC` rodadas) → expiração limpa sem jamais aplicar `"fatigued"`; dispensa voluntária `(D)` encerra imediatamente sem fadiga; descanso longo encerra concentração sem fadiga.
5. **Slot exato, metamagia e privacidade:**
   - Preparados exigem `preparedEntryId` exato sem fallback legado; duplicatas debitam exclusivamente a ocorrência escolhida; `Anyspell Maior` aceita apenas arcanas ≤ 5º círculo (`crushing-despair` Mago 4, `rage` Mago 3) e bloqueia DMM.
   - `extend-spell` dobra duração nos 10 elegíveis sem dobrar bônus nem PV temporários, aumenta tempo espontâneo para rodada completa e bloqueia `rage` (Concentração). `persistent-spell` falha fechado nos 11. DMM Estender (2 Expulsar) aceita apenas preparo divino nas listas elegíveis.
   - Seleção direta de alvo não percebido retorna erro genérico indistinguível de alvo inexistente; `crushing-despair` em cone sobre alvo oculto projeta `hasOnlyHiddenPendingRolls: true` e redige alvo/eventos do DTO de jogador mantendo verdade integral ao GM.

---

## 4. Contrato para o integrador serial e limitações honestas

Os módulos puros e o adaptador estão prontos em `lib/rules/spells/p6-mass-buffs/`, **mas ainda não estão ligados ao runtime compartilhado** (governança intencional da execução paralela). Para ativar o lote com segurança, o integrador serial deverá conectar os seguintes pontos (também exportados em `P6_SERIAL_INTEGRATION_MANIFEST`):

1. **`lib/rules/types.ts`, `lib/rules/ability-breakdown.ts`, `lib/rules/checks.ts`, `lib/rules/stat-breakdowns.ts`:**
   - Suporte a bônus `morale` de atributo (`abilityMoraleBonus`) para `rage` (+2 FOR/+2 CON sem colidir com `enhancement`), bônus isolado em Vontade (`willSaveBonus`) para `rage` (+1 moral só em Vontade), `grantsFearImmunity` para `heroism-greater`, deduplicação cross-caster de penalidade da mesma magia (`crushing-despair`) e guarda para não duplicar −2 CA entre `spell:rage` e `condition:raging`.
2. **`lib/rules/effect-duration.ts` e `lib/rules/ability-damage.ts`:**
   - Incluir `"spell:heroism-greater"` em `TEMP_HP_EFFECT_SPEC_IDS` (`"spell:virtue"` já consta) e conectar o ajuste reversível de PV por aumento temporário de CON (`bears-endurance-mass` e `rage`).
3. **`lib/rules/effective-sheet.ts`:**
   - Estender `buildEffectiveSkills` e `capabilities.immunitiesPt` para reconhecer `spell:good-hope` (+2 moral), `spell:heroism-greater` (+4 moral + imunidade a medo) e `spell:crushing-despair` (−2), além de testes de atributo genéricos.
4. **`lib/rules/spells/catalog.ts`, `canonical-id.ts`, `effects.ts`, `metamagic.ts`, `runtime-contract.ts`, `coverage-matrix.ts` e `lib/rules/combat/engine.ts`:**
   - Registrar os 11 IDs mantendo `support: "reference"` até QA real; aplicar teto `tempHpMaxCl` (20) em `tempHpPerCasterLevel` e suporte a `tempHpFlat` (`1` em `virtue`); conectar multi-alvo explícito (`targetIds` com `<= 30 pés`), cone sem poupar aliados (`crushing-despair`), ação de manter/encerrar/dispensar concentração de `rage` e cancelamento mútuo `good-hope` ↔ `crushing-despair`.

### Limitações honestas mantidas
- **Contramágica reativa fora de turno** (`good-hope` ↔ `crushing-despair` via ação preparada) permanece sob arbitragem do Mestre; a dissipação ativa em alvos já afetados está automatizada no módulo puro.
- **Pré-buff em exploração (`scene_cast_buff`):** apenas as 6 divinas seguras (`bears/bulls/cats/eagles/owls-mass`, `virtue`) são candidatas futuras após integração; arcanas puras (`foxs-cunning-mass`, `good-hope`, `heroism-greater`), cone ofensivo (`crushing-despair`) e concentração restritiva (`rage`) permanecem fora de `scene_cast_buff`.
- **Badges intactos:** todos os 11 IDs mantêm `reference` até integração serial, suíte completa, PG descartável e QA real em navegador (desktop/mobile) por superfície.

---

## 5. Gates executados nesta fatia

- **Vitest focal (`--maxWorkers=2`):** `npx vitest run --maxWorkers=2 lib/rules/spells/p6-mass-buffs/p6-mass-buffs.test.ts` — **18/18 testes aprovados**.
- **Regressão focal de contratos vizinhos (`--maxWorkers=2`):** `catalog.test.ts`, `metamagic.test.ts`, `effect-duration.test.ts`, `effective-sheet.test.ts` (confirmando zero impacto em módulos compartilhados).
- **ESLint focal (`--max-warnings 0`):** `npx eslint --max-warnings 0 lib/rules/spells/p6-mass-buffs/` — **0 erros, 0 avisos**.
- **TypeScript (`tsc --noEmit`):** validado sem erros de tipagem.
- **Não executados por diretriz de frente paralela:** build completo (`next build`), PostgreSQL, Chrome/E2E, push e deploy (reservados ao integrador serial).
