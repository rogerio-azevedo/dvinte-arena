# P0 — Matriz real de cobertura, reconciliação de runtime e lotes reutilizáveis (10–20 por família)

**Contrato:** `spell-runtime-p0-v1` · **Baseline:** `244fdc1` (`origin/main`) · **Inventário base preservado:** [automacao-integral-magias-srd35-inventario.csv](./automacao-integral-magias-srd35-inventario.csv) (SHA-256 `9491a79db048af600d26d245c6aa4e5a841e68a1469aefad3c643c93b31cf459`).

## 1. O que P0 entregou no motor e nas superfícies

1. **Contrato único de execução (`lib/rules/spells/runtime-contract.ts`) e identificação canônica (`lib/rules/spells/canonical-id.ts`)**:
   - Unificou o predicado de executabilidade de runtime (`isSpellRuntimeExecutable`, 75 IDs = 69 `SPELL_EFFECTS` + 5 visão/luz + `polymorph`) e o predicado de ação genérica `cast` (`isSpellCastActionExecutable`, 74 IDs — exclui `polymorph`, `anyspell`, `anyspell-greater`, os 3 verbetes de glossário e as 535 entradas de consulta) em `build-character.ts`, `engine.ts`, `anyspell.ts`, `artifact-substitution.ts`, `consumables.ts` e `gm-copilot/`.
   - Preserva namespaces sem duplicar slots: `heal` continua sendo perícia no compêndio global enquanto `canonicalizeSpellId("heal")` → `spell-heal` no domínio de magias; aliases legados/PT-BR (`bola-de-fogo`, `estacas`, `espinhos`, `voo`, `visao-no-escuro`, `metamorfose` etc.) resolvem para o ID canônico único.
   - Separa explicitamente os 2 rituais especiais `anyspell` / `anyspell-greater` (`anyspell-preparation`) e os 3 verbetes não jogáveis `greater-spell-name` / `lesser-spell-name` / `mass-spell-name` (`glossary-entry`).
2. **Débito exato de preparo sem saldo legado**:
   - `combatantFromBuild` deriva `actor.spells` estritamente de `preparedEntries` executáveis e não gastas quando o conjurador preparado possui grimório explícito (`preparedSpells` / `domainPreparedSpells`), eliminando o vazamento de magias padrão de `normalizeSpells`.
   - `spellAvailable`, `spendSpell`, `hasPolymorphSpellAvailable`, `spendPolymorphSpell` e `getLegalActions` nunca caem no saldo legado de `actor.spells` quando `preparedEntries` está presente.
   - `applyAction` aceita `preparedEntryId` explícito em conjurações preparadas normais (além de Anyspell, metamagia preparada, DMM e conversão espontânea clerical H4), rejeitando qualquer tentativa forjada/gasta antes de consumir slot ou ação.
3. **Reconciliação dos 9 registros runtime rotulados `Consulta` (sem promoção indevida de badge)**:
   - **4 antes indisponíveis (`darkvision`, `darkness`, `daylight`, `see-invisibility`)**: agora marcados `executable: true` em `preparedEntries`, com listas/componentes SRD 3.5 completos, execução e débito exato confirmados e integrados a `vision.ts` e supressão por `antimagic-field`.
   - **2 antes presos no saldo legado (`light`, `polymorph`)**: agora debitam exatamente a ocorrência preparada (`preparedEntries[].spent = true`), sem fallback legado; `ActionBar.tsx` reconhece `polymorph` preparado normal (não-Anyspell) com `preparedEntryId` exato.
   - **3 de voo/antimagia (`fly`, `feather-fall`, `antimagic-field`)**: listas SRD completas (incluindo `domain:spell: 8` em `antimagic-field`), alcance variável Curto em `feather-fall` e débito exato confirmados.
   - **Honestidade de selos**: nenhum dos 9 foi promovido a `automated`/`partial` em `spells.json` (permanecem `61 automated / 5 partial / 549 reference = 615`). Corrigidos os três pontos que promoviam badges por mero handler (`grimoire-view.ts`, `artifact-substitution.ts` e `AnyspellDomainSlotCard.tsx`).
4. **Spikes, casos de cura/energia negativa e alcance variável por NC**:
   - **`spikes`**: pré-validação compartilhada (`spellTargetEligibilityError`) impede `getLegalActions` de oferecer alvos sem arma corpo a corpo de madeira; tentativa forjada falha com mensagem clara (`/madeira/i`) sem gastar preparo; `ActionBar` informa motivo real de indisponibilidade. Também pré-valida tendência Bondosa em `luminous-armor-greater` e NC 4+ em `magic-vestment`.
   - **Curas (`cure-minor/light/moderate/serious/critical-wounds`, `spell-heal`) e Infligir (`inflict-light/moderate/serious/critical-wounds`)**:
     - Curas em aliados exigem criatura viva (`isLivingCureTarget`): bloqueiam aliados mortos-vivos, construtos e mortos em `getLegalActions` e `applyAction`.
     - Curas regulares em morto-vivo inimigo adjacente aplicam toque corpo a corpo + RM + Vontade metade em energia positiva; `spell-heal` respeita o limite SRD 3.5 de nunca reduzir PV de morto-vivo abaixo de 1. Conversão espontânea clerical H4 permanece estritamente em aliados vivos.
     - `inflict-*` aplica energia negativa: dano em vivos, cura em mortos-vivos e imunidade de construtos.
   - **Alcance variável por NC (23 magias P0)**: `SpellRangeSpec` + `computeSpellRangeFeet` / `effectiveSpellRangeFeet` aplicados a `getLegalActions`, `resolveItem` (pergaminhos/varinhas usando NC do item), `validateExecutableSubstitutionTarget`, `resolveSpellEffect` e `getSpellOverlay`:
     - Curto (`25 + 5 × floor(NC/2)` pés): 12 magias (`acid-splash`, `cause-fear`, `daze`, `disrupt-undead`, `feather-fall`, `haste`, `ray-of-enfeeblement`, `ray-of-frost`, `remove-fear`, `scorching-ray`, `slow`, `sound-burst`).
     - Médio (`100 + 10 × NC` pés): 6 magias (`dispel-magic`, `flame-strike`, `hold-person`, `magic-missile`, `sleep`, `web`).
     - Longo (`400 + 40 × NC` pés): 5 magias (`acid-arrow`, `chain-lightning`, `entangle`, `fireball`, `ice-storm`).

## 2. Matriz real de cobertura P0 (80 registros auditados)

Fonte versionada no código: [coverage-matrix.ts](../../lib/rules/spells/coverage-matrix.ts).

| Grupo P0 | Qtd | Selo no Compêndio | Executável no Motor | Débito Exato | Arena Local / Online / História / Mesa Combate / MCP | Mesa Exploração (`scene_cast_buff`) | Grimório |
|---|---:|---|---:|---:|---|---|---|
| `SPELL_EFFECTS` homologadas | 61 | `automated` | 61/61 | 61/61 | `automated` | `automated` (16 da whitelist) / `reference` (45) | `automated` |
| `SPELL_EFFECTS` parciais (`fireball`, `luminous-armor-greater`, `magic-circle-against-evil`, `magic-vestment`, `spikes`) | 5 | `partial` | 5/5 | 5/5 | `partial` | `partial` (`magic-vestment`) / `reference` (4) | `automated` |
| 9 runtime não promovidos (`antimagic-field`, `darkness`, `darkvision`, `daylight`, `feather-fall`, `fly`, `light`, `polymorph`, `see-invisibility`) | 9 | `reference` (não promovido) | 9/9 | 9/9 | `partial` (rota runtime ativa, pendente homologação integral) | `reference` | `automated` |
| Preparação ritual Anyspell (`anyspell`, `anyspell-greater`) | 2 | `reference` | 0/2 (ritual, não `cast`) | 2/2 (ritual) | `not-applicable` | `automated` (ritual 15 min) | `automated` |
| Verbetes não jogáveis (`greater/lesser/mass-spell-name`) | 3 | `reference` | 0/3 | n/a | `not-applicable` | `not-applicable` | `not-applicable` |
| **Total P0** | **80** | **61 A / 5 P / 14 C** | **75/75 jogáveis** | **75/75** | — | **17 whitelist + 2 rituais** | — |

### Pendências e dívida residual explícita de P0 (antes de qualquer promoção de badge)

1. **`feather-fall`**: hoje opera como ação padrão em 1 aliado (alcance Curto por NC); para promoção a `automated` exige ação livre/imediata reativa à queda e múltiplos alvos Médios ou menores até 6 m entre si.
2. **`light` / `darkness` / `daylight`**: hoje ancoram no combatente com iluminação/camuflagem/sobreposição em `vision.ts`; faltam alvo em objeto tocado e regra SRD de contraposição/dissipação mútua por círculo de magia de luz/escuridão.
3. **`see-invisibility` / `darkvision`**: falta modelagem de plano Etéreo (para `see-invisibility`) e testes de Vontade/RM em alvo involuntário + homologação E2E de todas as superfícies.
4. **`antimagic-field`**: suprime magias, voo mágico e luzes mágicas na emanação de 3 m; falta suprimir itens mágicos (armas/armaduras/acessórios), impedir conjuração dentro do campo e tratar criaturas invocadas.
5. **`fly` / `polymorph`**: `fly` precisa homologação de alvo involuntário e transferência completa entre cenas; `polymorph` precisa cobertura de alvo aliado voluntário no fluxo UI de `ActionBar`, regras completas de equipamento/DV e conjuração sob ameaça.
6. **Nuances em automáticos existentes**: divisão de projéteis de `magic-missile` entre múltiplos alvos na mesma ação; divisão 50% dano divino não-fogo em `flame-strike`; avaliação de componentes materiais caros/XP/foco e interrupção por dano em conjuração comum fora de defensiva.
7. **Observações menores de UI coletadas no QA de navegador (fora do contrato de regras P0)**: contador compacto de slots no rodapé da HUD local continua exibindo `actor.spellSlots` estático para conjuradores preparados (enquanto o seletor de Magias e `preparedEntries` debitam corretamente); filtro `Buffs/Positivos` na Ficha Viva não contabiliza efeitos de percepção (aparecem corretamente em `Todos` e `Longos/Perm.`); botão superior `"Voltar à seleção"` tem leve recorte no último caractere em 390px.
8. **Saldo residual do catálogo**: `535` magias jogáveis ainda em `reference` (sem registro genérico), organizadas abaixo em lotes reutilizáveis de 10–20 por família.

## 3. Lotes reutilizáveis de 10–20 por família (Ramza / Summit primeiro)

Todos os **535 registros jogáveis restantes** (fora os 80 de P0) estão particionados sem duplicação em ondas de 10–20 magias por primitiva/família:

### Ondas prioritárias (Ramza / Summit / Cloud of War / Valandil / Exploração — 109 magias em 7 lotes)

| Lote | Qtd | Foco / Beneficiário principal | Famílias e primitivas reutilizáveis | IDs canônicos |
|---|---:|---|---|---|
| **P1A** | 14 | **Ramza & Summit** — armas, buffs e proteções | Buff em arma elegível (enhancement sem empilhar, arma natural), redução de dano/energia, proteção contra alinhamento/morte/movimento | `magic-weapon`, `magic-weapon-greater`, `magic-fang`, `magic-fang-greater`, `righteous-might`, `protection-from-evil`, `resist-energy`, `protection-from-energy`, `stoneskin`, `longstrider`, `shield-other`, `death-ward`, `freedom-of-movement`, `spell-immunity` |
| **P1B** | 14 | **Ramza & Summit** — cura em massa, restauração e dispel | Cura/energia positiva em massa (vivos vs mortos-vivos), limpeza de condições permanentes/dano/dreno, dispel maior e RM | `cure-light-wounds-mass`, `cure-moderate-wounds-mass`, `cure-serious-wounds-mass`, `cure-critical-wounds-mass`, `heal-mass`, `restoration-lesser`, `restoration`, `restoration-greater`, `remove-paralysis`, `remove-blindness-deafness`, `remove-disease`, `break-enchantment`, `dispel-magic-greater`, `spell-resistance` |
| **P2** | 17 | **Cloud of War, IA & tática** | Percepção por ator, invisibilidade/visão verdadeira, nuvens/zonas de camuflagem, silêncio, imagens ilusórias e controle mental com autoridade | `invisibility`, `invisibility-greater`, `true-seeing`, `glitterdust`, `blindness-deafness`, `silence`, `obscuring-mist`, `fog-cloud`, `solid-fog`, `sleet-storm`, `mirror-image`, `blur`, `displacement`, `blink`, `hold-monster`, `charm-person`, `dominate-person` |
| **P3** | 13 | **Summit** — formas, terreno e mobilidade | Crescimento de animal (tipo Animal/Dino/footprint sem teleporte), formas alternativas/transformação, zonas persistentes e mobilidade 3D/aquática | `animal-growth`, `alter-self`, `animal-shapes`, `shapechange`, `polymorph-any-object`, `call-lightning`, `call-lightning-storm`, `flaming-sphere`, `wall-of-fire`, `air-walk`, `water-breathing`, `water-walk`, `control-winds` |
| **P3B** | 18 | **Summit & conjuradores** — invocações | `Summon Monster I–IX` (9) e `Summon Nature's Ally I–IX` (9) — 2 sublotes de 9 (criaturas elegíveis do bestiário, tempo 1 rodada completa, expiração sem loot/XP) | `summon-monster-i..ix`, `summon-natures-ally-i..ix` |
| **P4** | 17 | **Valandil** — círculos altos e controle arcano | Níveis negativos, desintegração, ondas de fadiga/exaustão, paredes de força/pedra, zonas letais, bloqueio dimensional, redirecionamento e banimento | `enervation`, `ray-of-exhaustion`, `disintegrate`, `waves-of-fatigue`, `waves-of-exhaustion`, `wall-of-force`, `wall-of-stone`, `acid-fog`, `forcecage`, `maze`, `dimensional-anchor`, `dimension-door`, `spell-turning`, `globe-of-invulnerability-lesser`, `globe-of-invulnerability`, `banishment`, `dismissal` |
| **P5** | 16 | **Exploração, ritual e árbitro GM** | Determinístico (custo/tempo/alvos) + solicitação auditada ao GM para segredos, ressurreição, teleporte narrativo, `time-stop`, `wish`/`miracle`/`gate` | `detect-magic`, `detect-thoughts`, `scrying`, `scrying-greater`, `divination`, `commune`, `speak-with-dead`, `teleport`, `teleport-greater`, `time-stop`, `wish`, `miracle`, `gate`, `raise-dead`, `resurrection`, `true-resurrection` |

### Fila P6 decomposta em lotes reutilizáveis de 10–20 por família (426 magias → ~28 lotes)

Ordenada priorizando listas divinas (Clérigo/Druida: Ramza/Summit) antes das arcanas/especialistas, agrupando primitivas compartilhadas:

| Código | Família | Qtd | Sublotes (10–20) | Exemplos de primitivas / magias |
|---|---|---:|---:|---|
| **P6-F03** | Alinhamento e auras divinas | 27 | 2 (14 + 13) | `align-weapon`, `bless-weapon`, `holy-smite`, `chaos-hammer`, `holy-aura`, `cloak-of-chaos`, `blasphemy`, `dictum` |
| **P6-F04** | Cura, limpeza e recuperação extra | 9 | 1 (9) | `delay-poison`, `remove-curse`, `regenerate`, `heroes-feast`, `goodberry`, `status`, `atonement` |
| **P6-F02** | Variantes em Massa (atributos/controle) | 13 | 1 (13) | `bulls-strength-mass`, `bears-endurance-mass`, `cats-grace-mass`, `eagles-splendor-mass`, `foxs-cunning-mass`, `owls-wisdom-mass`, `enlarge-person-mass`, `hold-person-mass` |
| **P6-F01** | Necromancia de dano/morte/infligir em massa | 12 | 1 (12) | `inflict-light/moderate/serious/critical-wounds-mass`, `harm`, `slay-living`, `destruction`, `finger-of-death`, `circle-of-death` |
| **P6-F07** | Abjuração e proteções divinas | 17 | 1–2 (17) | `endure-elements`, `entropic-shield`, `antilife-shell`, `antiplant-shell`, `dimensional-lock` |
| **P6-F11** | Transmutação: buffs e armas divinas | 25 | 2 (13 + 12) | `disrupting-weapon`, `shillelagh`, `barkskin`-adjacentes, `plant-growth`, `changestaff`, `animate-objects` |
| **P6-F05** | Evocação: dano e energia divina | 32 | 2 (16 + 16) | `blade-barrier`, `searing-light`, `sunbeam`, `sunburst`, `fire-storm`, `chill-metal`, `consecrate` |
| **P6-F09** | Conjuração: criação e zonas | 33 | 2–3 (16 + 17) | `black-tentacles`, `cloudkill`, `stinking-cloud`, `creeping-doom`, `grease`, `glitter`-adjacentes |
| **P6-F06** | Evocação: dano e energia arcana | 27 | 2 (14 + 13) | `delayed-blast-fireball`, `meteor-swarm`, `polar-ray`, `prismatic-spray`, `bigby`/mãos, `contingency` |
| **P6-F08** | Abjuração e proteções arcanas | 13 | 1 (13) | `alarm`, `arcane-lock`, `hold-portal`, `protection-from-arrows`, `freedom`, `guards-and-wards` |
| **P6-F12** | Transmutação: buffs e mobilidade arcana | 18 | 1 (18) | `expeditious-retreat`, `gaseous-form`, `enlarge-person`, `reduce-person`, `keen-edge`, `telekinesis` |
| **P6-F13** | Transmutação: controle e terreno | 35 | 2 (18 + 17) | `baleful-polymorph`, `flesh-to-stone`, `stone-to-flesh`, `slow`-adjacentes, `transmute-rock-to-mud`, `reverse-gravity` |
| **P6-F16** | Necromancia: debuffs e mortos-vivos | 32 | 2 (16 + 16) | `bestow-curse`, `contagion`, `chill-touch`, `ghoul-touch`, `animate-dead`, `control-undead`, `blight` |
| **P6-F14** | Encantamento: compulsão e controle | 42 | 3 (14 + 14 + 14) | `command`, `command-greater`, `confusion`, `hold-animal`, `suggestion`, `crushing-despair`, `good-hope`, `feeblemind` |
| **P6-F15** | Ilusão: defesa e enganação (misto tático/GM) | 39 | 2–3 (13 + 13 + 13) | `phantasmal-killer`, `weird`, `shadow-conjuration`, `greater-shadow-evocation`, `silent-image`, `disguise-self` |
| **P6-F10** | Conjuração: teleporte e utilidade | 7 | 1 (7) | `plane-shift`, `refuge`, `teleport-object`, `teleportation-circle`, `transport-via-plants` |
| **P6-F17** | Adivinhação, detecção e arbitragem GM | 41 | 3 (14 + 14 + 13) | `arcane-sight`, `analyze-dweomer`, `detect-evil/good/law/chaos`, `see`/`locate`, maioria com contrato manual/GM explícito |
| **P6-F18** | Universal e rituais GM | 4 | 1 (4) | `arcane-mark`, `limited-wish`, `permanency`, `prestidigitation` |
| **Total P6** | **18 famílias** | **426** | **~28 lotes** | **100% dos 615 registros classificados (`80 P0 + 109 P1A–P5 + 426 P6 = 615`)** |
