# P6 — Integração Serial (DANO → BUFFS → DEFESA) e Checklist de QA Real

- **Data:** 2026-12-27
- **Branch de integração:** `qa/p6-integracao-2712` (sobre `origin/main` `b743dd6f`)
- **Worktree reutilizada:** `/Users/rogerio/Projetos/dvinte/dvinte-p6-dano-2712` (zero worktrees extras)
- **Branches fonte preservadas sem alteração:**
  - `feat/p6-dano-2712` (`03c07f3b`)
  - `feat/p6-buffs-2712` (`d685bca2`)
  - `feat/p6-defesa-2712` (`f896a637`)
- **Governança de badges:** **zero promoções** em `lib/data/compendium/generated/spells.json` — todos os **31 IDs novos** que conjuram end-to-end mantêm selo honesto `reference` (*Consulta*) até a conclusão do QA serial real pós-build/PG/Chrome.
- **Fronteiras preservadas:** zero diffs em stores/migrações de Mesa (`lib/server/gm-campaign/store.ts`, `prisma/`), Story/resgate ou retorno de companheiro (`lib/campaign/companion-return/*`, `p5-resurrection`). Ajustes em `lib/rules/effective-sheet.ts` feitos de forma estritamente aditiva.

---

## 1. Inventário Consolidado (31 IDs executáveis + 9 `reference` explícitos + 4 excluídos)

Totais de contrato após as 3 fatias:
- `SPELLS`: `124` → **`155`** (`+31`)
- `SPELL_EFFECTS`: `118` → **`149`** (`+31`)
- `ALL_RUNTIME_SPELL_IDS`: `124` → **`155`** (`+31`)
- `ALL_AUDITED_SPELL_IDS`: `129` → **`160`** (`+31`)
- `playableRuntimeCount` / MCP `spellsExecutable`: `119` → **`150`** (`+31`)
- Badges no catálogo (`spells.json`): `automated: 61`, `partial: 56`, `manual: 0`, `reference: 43` (inalterado; `+31` em `reference`).

### 1.1 Fatia P6-DANO — 11 IDs executáveis (`d2a18409`)

| ID canônico | Nome PT | Círculo / Listas principais | Rota / Família | Regras integradas & limitações explícitas |
|---|---|---|---|---|
| `polar-ray` | Raio Polar | Mago/Feit 8 | `ray-or-touch` | Toque à distância, 1d6/NC (teto 25d6) frio, crítico 20/×2, RM Sim, sem TR. |
| `searing-light` | Luz Cegante | Clérigo 3, Sol 3 | `p6-damage` | Toque à distância, dano `magic` escalando por tipo (vivo 1d8/2 NC máx 5d8; morto-vivo 1d6/NC máx 10d6; luz solar 1d8/NC máx 10d8; construto 1d6/2 NC máx 5d6), RM Sim. |
| `shout` | Grito | Bardo 4, Mago/Feit 4 | `p6-damage` | Cone 3D 9 m (atinge aliados, exclui conjurador), 5d6 sônico + surdez 2d6 rodadas, Fortitude parcial (TR humano), Silêncio bloqueia, aviso de fogo amigo no `ActionBar`. |
| `shout-greater` | Grito Maior | Bardo 6, Mago/Feit 8 | `p6-damage` | Cone 3D 18 m, 10d6 sônico + atordoamento 1 rod (respeita imunidade) + surdez 4d6 rodadas, Fortitude parcial (TR humano), Silêncio bloqueia. |
| `sunburst` | Explosão Solar | Druida 8, Mago/Feit 8, Sol 8 | `p6-damage` | Esfera 3D 24 m (inclui aliados e conjurador), 6d6 geral / 1d6/NC (máx 25d6) em mortos-vivos + cegueira permanente, Reflexos parcial (TR humano). Destruição instantânea de mortos-vivos vulneráveis à luz solar aplicada no runtime. |
| `delayed-blast-fireball` | Bola de Fogo Controlável | Mago/Feit 7 | `area-damage` | **Limitação explícita:** detonação imediata (`delayRounds = 0`) apenas — dispersão 3D 6 m, 1d6/NC (teto 20d6) fogo, Reflexos metade (TR humano), RM Sim. Atraso de conta persistente (1–5 rodadas) mantido fora do runtime. |
| `horrid-wilting` | Murchar Horrendo | Mago/Feit 8, Água 8 | `p6-damage` | Multi-alvo Longo (`<= 18 m` par-a-par, contagem ilimitada), vivos apenas (rejeita mortos-vivos/construtos antes do slot), 1d6/NC (1d8/NC em plantas/elementais de água, teto 20 dados), Fortitude metade, RM Sim, **não** bloqueado por Proteção contra a Morte. |
| `harm` | Doença Plena | Clérigo 6, Destruição 6 | `p6-damage` | Toque corpo a corpo, energia negativa `10 × NC` (teto 150), Vontade metade (TR humano), RM Sim; **piso estrito de 1 PV** em vivos; cura mortos-vivos sem exceder PV máx. |
| `inflict-minor-wounds` | Infligir Ferimentos Mínimos | Clérigo 0 | `p6-damage` | Truque de toque corpo a corpo, 1 de dano de energia negativa (Vontade anula, RM Sim) ou cura 1 PV em morto-vivo. |
| `freezing-sphere` | Esfera Congelante | Mago/Feit 6 | `p6-damage` | **Limitação explícita:** modo explosão imediata (`immediate-burst`) apenas — esfera 3D 3 m, 1d6/NC frio (1d8/NC em criaturas de água, teto 15 dados), Reflexos metade, RM Sim. Globo atrasado / congelamento de superfície de água mantidos fora do runtime. |
| `blight` | Praga | Druida 4, Mago/Feit 5 | `p6-damage` | Toque, **Planta apenas** (rejeita não-planta antes de gastar slot), 1d6/NC (teto 15d6), Fortitude metade, RM Sim. |

**Mantidos em `reference` em P6-DANO (6 IDs — não inventados):**
- `meteor-swarm`: exige payload dedicado `CombatAction.meteorSpheres` + UI de mira para 4 esferas independentes.
- `flame-blade`, `produce-flame`, `fire-storm`, `sunbeam`, `prismatic-spray`: bloqueados na especificação pura (arma evocada de múltiplas rodadas, cubos contíguos, tabela prismática multi-efeito).

---

### 1.2 Fatia P6-BUFFS — 10 IDs executáveis (`13c3a49f`)

| ID canônico | Nome PT | Círculo / Listas principais | Rota / Família | Regras integradas & limitações explícitas |
|---|---|---|---|---|
| `bears-endurance-mass` | Vigor do Urso em Massa | Clérigo 6, Druida 6, Mago/Feit 6 | `p6-mass-buff` | Multi-alvo `1/NC` (`<= 9 m` par-a-par), +4 melhoria CON (não empilha com cinto/efeito +4), +2 PV/DV reais (não temporários) com **reversão idempotente** (`conBonusHpGranted`) ao expirar/dissipar/morrer; elegível a Estender e `scene_cast_buff` divino. |
| `bulls-strength-mass` | Força do Touro em Massa | Clérigo 6, Druida 6, Mago/Feit 6 | `p6-mass-buff` | Multi-alvo `1/NC` (`<= 9 m`), +4 melhoria FOR sem empilhar, Estender e `scene_cast_buff`. |
| `cats-grace-mass` | Agilidade do Gato em Massa | Bardo 6, Druida 6, Mago/Feit 6 | `p6-mass-buff` | Multi-alvo `1/NC` (`<= 9 m`), +4 melhoria DES sem empilhar, Estender e `scene_cast_buff`. |
| `eagles-splendor-mass` | Esplendor da Águia em Massa | Bardo 6, Clérigo 6, Mago/Feit 6 | `p6-mass-buff` | Multi-alvo `1/NC` (`<= 9 m`), +4 melhoria CAR sem empilhar, Estender e `scene_cast_buff`. |
| `foxs-cunning-mass` | Astúcia da Raposa em Massa | Bardo 6, Mago/Feit 6 | `p6-mass-buff` | Multi-alvo `1/NC` (`<= 9 m`), +4 melhoria INT sem empilhar (não concede perícias retroativas), Estender. |
| `owls-wisdom-mass` | Sabedoria da Coruja em Massa | Clérigo 6, Druida 6, Mago/Feit 6 | `p6-mass-buff` | Multi-alvo `1/NC` (`<= 9 m`), +4 melhoria SAB sem empilhar, Estender e `scene_cast_buff`. |
| `good-hope` | Esperança Renovada | Bardo 3 | `p6-mass-buff` | Multi-alvo `1/NC` (`<= 9 m`), `[Afeta a Mente]`, +2 moral em ataques, TRs, dano de arma, perícias e testes de atributo (não empilha com `heroism` / `heroism-greater`); cancela/dissipa `crushing-despair` ativa. |
| `crushing-despair` | Desespero Esmagador | Bardo 3, Mago/Feit 4 | `p6-control` | Cone 3D 9 m (atinge aliados, exclui conjurador), `[Afeta a Mente]`, Vontade anula (TR humano interativo), RM Sim, −2 penalidade em ataques, TRs, dano de arma, perícias e testes de atributo (**deduplicada cross-caster**), cancela `good-hope`, aviso fogo amigo no `ActionBar`. **Limitação:** contramágica reativa via ação preparada fica ao Mestre. |
| `heroism-greater` | Heroísmo Maior | Bardo 5, Mago/Feit 6 | `p6-mass-buff` | Toque, 1 min/NC, `[Afeta a Mente]`, +4 moral em ataques, TRs e perícias (sobrepõe `good-hope`/`heroism`), **imunidade real a medo** (`grantsFearImmunity`), PV temporários `min(20, NC)` sem dobrar com Estender, refletido na Ficha Viva. |
| `virtue` | Virtude | Clérigo 0, Druida 0, Paladino 1 | `p6-mass-buff` | Toque, 1 min fixo (10 rodadas), +1 PV temporário fixo (não escala por NC nem dobra com Estender), elegível a Estender/DMM e `scene_cast_buff`. |

**Mantidos em `reference` / excluídos em P6-BUFFS:**
- `rage` (`reference`): exige sistema de manutenção ativa de Concentração rodada a rodada + ação voluntária de dispensa `(D)` no motor e na UI.
- `aid` (excluído do lote): já `automated` em `PHASE5_SPELL_IDS`.

---

### 1.3 Fatia P6-DEFESA — 10 IDs executáveis (`61250367`)

| ID canônico | Nome PT | Círculo / Listas principais | Rota / Família | Regras integradas & limitações explícitas |
|---|---|---|---|---|
| `protection-from-arrows` | Proteção contra Flechas | Mago/Feit 2 | `p6-defense` | Toque, 1 h/NC ou descarga, **RD 10/mágico apenas armas à distância não-mágicas** (`scope: "ranged-weapons-only"`, reserva `min(100, 10×NC)`). Corpo a corpo, flechas mágicas e raios não reduzem nem drenam; RD inata `>= 10` vence empate preservando a reserva; descarrega em 0; visível na Ficha Viva. |
| `entropic-shield` | Escudo Entrópico | Clérigo 1, Sorte 1 | `p6-defense` | Pessoal, 1 min/NC (D), **20% de chance de falha por Abjuração** contra ataques à distância com jogada de ataque (arcos, bestas, raios, toque à distância, Rajada Mística). Ignora Visão da Verdade, Ver o Invisível, Visão às Cegas e Tiro Preciso Aprimorado; 0% em corpo a corpo / Mísseis Mágicos; sobrepõe sem somar com Nublar/Deslocamento; elegível a Estender, **Persistente (24 h)** e `scene_cast_buff`. |
| `protection-from-chaos` | Proteção contra o Caos | Clérigo 1, Paladino 1, Mago/Feit 1, Ordem 1 | `p6-defense` | Toque, 1 min/NC, `[Ordem]` (bloqueia Clérigo/divindade Caótica antes do slot), +2 deflexão CA e +2 resistência TR vs Caóticos (sem acumular), suprime controle mental contínuo, elegível a `scene_cast_buff`. **Limitação:** barreira física contra invocadas aguarda P3B. |
| `protection-from-good` | Proteção contra o Bem | Clérigo 1, Mago/Feit 1, Mal 1 | `p6-defense` | Toque, 1 min/NC, `[Mal]` (bloqueia Clérigo/divindade Bondosa antes do slot; Mago LB permitido), +2 deflexão CA e +2 resistência TR vs Bondosos (sem acumular), suprime controle mental contínuo. **Limitação:** barreira física contra invocadas aguarda P3B. |
| `protection-from-law` | Proteção contra a Ordem | Clérigo 1, Mago/Feit 1, Caos 1 | `p6-defense` | Toque, 1 min/NC, `[Caos]` (bloqueia Clérigo/divindade Ordeira antes do slot), +2 deflexão CA e +2 resistência TR vs Ordeiros (sem acumular), suprime controle mental contínuo. **Limitação:** barreira física contra invocadas aguarda P3B. |
| `magic-circle-against-chaos` | Círculo Mágico contra o Caos | Clérigo 3, Paladino 3, Mago/Feit 3, Ordem 3 | `p6-defense` | Toque / emanação 3 m (10 pés) com LoE e AMF, 10 min/NC, `[Ordem]`, +2 deflexão CA e +2 resistência TR vs Caóticos para aliados na aura, suprime controle mental contínuo. **Limitações:** modo invertido (`inward`) e barreira de invocadas aguardam Planar Binding/P3B. |
| `magic-circle-against-good` | Círculo Mágico contra o Bem | Clérigo 3, Mago/Feit 3, Mal 3 | `p6-defense` | Toque / emanação 3 m com LoE e AMF, 10 min/NC, `[Mal]`, +2 deflexão CA e +2 resistência TR vs Bondosos, suprime controle mental contínuo. **Limitações:** modo invertido e barreira de invocadas aguardam Planar Binding/P3B. |
| `magic-circle-against-law` | Círculo Mágico contra a Ordem | Clérigo 3, Mago/Feit 3, Caos 3 | `p6-defense` | Toque / emanação 3 m com LoE e AMF, 10 min/NC, `[Caos]`, +2 deflexão CA e +2 resistência TR vs Ordeiros, suprime controle mental contínuo. **Limitações:** modo invertido e barreira de invocadas aguardam Planar Binding/P3B. |
| `spell-immunity-greater` | Imunidade à Magia Maior | Clérigo 8 | `p6-defense` | Toque, 10 min/NC, RM imbatível contra `floor(NC/4)` magias nomeadas `<= 8º` círculo com RM: Sim; rejeita 9º círculo e RM: Não antes do slot; **exclusão mútua estrita** com `spell-immunity` no mesmo alvo; seletores de UI em `ActionBar` e `SceneBuffPanel`. |
| `mind-blank` | Mente em Branco | Mago/Feit 8, Proteção 8 | `p6-defense` | Curto (`7,5 m + 1,5 m/2 NC`), 24 h fixas (`14400` rodadas), **imunidade real (ignora RM)** contra todos os efeitos `[Afeta a Mente]`, medo e sono; exibido na Ficha Viva (`capabilities.immunitiesPt` e efeitos ativos); elegível a `scene_cast_buff` (Domínio Proteção). **Limitação:** bloqueio de vidência/adivinhação e política `see-invisibility`/`true-seeing` aguardam P5. |

**Mantidos em `reference` / excluídos em P6-DEFESA:**
- `globe-of-invulnerability-lesser` e `globe-of-invulnerability` (`reference`): exigem ledger monotônico `castSequence` em `CombatState`/`ActiveEffect`, rastreio de círculo nativo Heighten Spell, regras de dissipação direcionada vs área em `p1b-combat.ts` e correção do parser local de `spells.json` para `globe-of-invulnerability`.
- `spell-immunity` (excluído do lote): já `partial` em P1A.
- `protection-from-spells` (excluído): custo material obrigatório de 500 PO + foco de 1.000 PO por alvo.
- `endure-elements` (excluído): clima/jornada fora de combate tático.

---

## 2. Fila de Gates Pesados (executar APÓS autorização da fila de build pós-Mesa/Story)

> **Pré-condição obrigatória:** verificar `df -h .` >= `6.0 GiB` livres antes de cada etapa pesada e não rodar `next build`, PostgreSQL e Chrome simultaneamente.

- [ ] **Gate 1 — Espaço em disco:** `df -h .` (>= 6 GiB livres).
- [ ] **Gate 2 — Build de produção Next.js:** `npm run build` (gera `.next/types` e valida SSR/App Router/RSC sem erros).
- [ ] **Gate 3 — TypeScript global pós-build:** `npx tsc --noEmit` (deve retornar **0 erros**, eliminando os 5 erros transitórios de `RouteContext`/`LayoutProps` ausentes sem `.next/types`).
- [ ] **Gate 4 — Suíte completa Vitest controlada:** `npx vitest run --maxWorkers=4`.
- [ ] **Gate 5 — PostgreSQL descartável (2 contas, CAS/retry/reload):**
  - [ ] Persistir e recarregar (F5) personagem com preparos P6 (`preparedEntries` + `domainPreparedSpells`) sem drift nem gasto duplicado em double-click/CAS.
  - [ ] Persistir `activeEffects` com `conBonusHpGranted` (`bears-endurance-mass`), `damageReductionEffect.remainingAbsorption` + `scope` (`protection-from-arrows`), `alignmentWard`, `rangedAttackRollMissChancePercent`, `spellImmunitySpellIds` (`spell-immunity-greater`) e `grantsMindBlank`.
  - [ ] Validar projeção de cliente oponente/espectador: zero vazamento de buffs/preparos privados, alvos ocultos em cones/explosões ou resultados de RM/TR redigidos.

---

## 3. Checklist de QA Serial Real em Chrome (Desktop `1280×800` + Mobile `390×844`)

### 3.1 Grimório, Compêndio & MCP
- [ ] Buscar por nome PT e EN os 31 IDs novos no Grimório/Compêndio; confirmar todos exibem selo honesto **`Consulta`** (nenhum promovido indevidamente).
- [ ] Confirmar preparo por círculo exato e slot de domínio (ex.: `sunburst` Sol 8, `horrid-wilting` Água 8, `mind-blank` Proteção 8, `entropic-shield` Sorte 1).
- [ ] Confirmar que os 9 IDs `reference`-only (`meteor-swarm`, 5 especiais DANO, `rage`, 2 Globos) **não** aparecem como conjuráveis na `ActionBar` nem em `SceneBuffPanel`.

### 3.2 Arena Local & Arena Online (2 contas: Conjurador + Alvo Humano)

#### Frente DANO (11 IDs)
- [ ] `polar-ray` e `searing-light`: toque à distância + prompt manual de RM (P3) + dano diferenciado de `searing-light` em morto-vivo vs vivo.
- [ ] `shout` e `shout-greater`: chip de aviso de fogo amigo visível no `ActionBar` (desktop + mobile 390 sem quebra de layout); cone 3D atinge aliado à frente e poupa conjurador; prompt humano de Fortitude (P2); Silêncio bloqueia conjuração/dano sônico.
- [ ] `sunburst`, `delayed-blast-fireball` (imediata) e `freezing-sphere` (imediata): chip de aviso de fogo amigo visível; esfera/dispersão 3D inclui aliados e conjurador; prompt humano de Reflexos; `sunburst` cega permanentemente em falha.
- [ ] `horrid-wilting`: seleção multi-alvo (`<= 18 m` par-a-par); rejeita morto-vivo/construto sem gastar slot; causa `d8` em planta/elemental de água e **ignora** Proteção contra a Morte.
- [ ] `harm` e `inflict-minor-wounds`: `harm` nunca reduz vivo abaixo de 1 PV e cura morto-vivo sem ultrapassar `maxHp`; `inflict-minor-wounds` gasta truque exato.
- [ ] `blight`: rejeita humanoide antes do slot; executa normalmente em Planta com prompt de Fortitude.

#### Frente BUFFS (10 IDs)
- [ ] `bears-endurance-mass` + os outros 5 `*-mass`: seleção multi-alvo `1/NC`, rejeita par `> 9 m` sem gastar slot; `bears-endurance-mass` soma `+2 PV/DV` reais (não PV temp), não empilha com cinto `+4 CON` e reverte PV com segurança ao expirar ou ser dissipada.
- [ ] `good-hope`: aplica `+2 moral` em ataques, TRs, dano e perícias; cancela `crushing-despair` ativa.
- [ ] `crushing-despair`: chip de aviso de fogo amigo no `ActionBar`; cone 9 m dispara prompt humano de Vontade em aliado no cone; cancela `good-hope`; dois conjuradores lançando `crushing-despair` mantêm exatamente `−2` (nunca `−4`).
- [ ] `heroism-greater` e `virtue`: `heroism-greater` respeita teto de 20 PV temporários (sem dobrar com Estender), imunidade real a medo e `+4 moral` sem empilhar com `good-hope`; `virtue` concede `+1 PV` temporário fixo por 10 rodadas.

#### Frente DEFESA (10 IDs)
- [ ] `protection-from-arrows`: reduz 10 de dano e drena reserva (máx. 100) apenas em flecha não-mágica; espada corpo a corpo, flecha +1 e `polar-ray` passam intactos sem drenar; RD inata `>= 10` preserva a reserva; descarga automática em 0.
- [ ] `entropic-shield`: 20% de falha em arco e raio mesmo contra atacante com Visão da Verdade/Blindsight; 0% em corpo a corpo e Mísseis Mágicos; sobrepõe sem somar com Deslocamento (50%).
- [ ] 6 Proteções & Círculos de Tendência (`chaos`/`good`/`law`): Clérigo/divindade de tendência oposta bloqueado antes de gastar slot; Mago LB permitido em `protection-from-good`; `+2` deflexão CA e `+2` resistência TR só contra o polo correspondente e sem acumular com Anel de Proteção +2 / Capa de Resistência +2; aura 3 m dos Círculos respeita LoE e AMF; supressão de controle mental ativa.
- [ ] `spell-immunity-greater`: seletor `<select>` no `ActionBar` (desktop + mobile 390) exibe opções até 8º círculo; bloqueia `horrid-wilting`/`polar-ray`/`harm` com RM imbatível; rejeita 9º círculo e RM: Não sem gastar slot; substitui `spell-immunity` (4º) mutuamente.
- [ ] `mind-blank`: alcance Curto, 24 h fixas; bloqueia `dominate-person`, `hold-monster`, `crushing-despair`, `fear` e `sleep` ignorando RM; não bloqueia `fireball`.

### 3.3 Ficha Viva (`EffectiveSheet`) & Mesa/Exploração (`SceneBuffPanel`)
- [ ] Ficha Viva exibe corretamente: `+4/+2/−2` moral/penalidade em perícias, imunidade a medo (`Heroísmo Maior`), `"Mente em Branco"` em imunidades e efeitos ativos, `[apenas armas à distância não-mágicas]` com reserva restante em `protection-from-arrows` e notas de proteções/círculos de tendência.
- [ ] Em Mesa/Exploração (`SceneBuffPanel`), conjurar pré-buffs divinos seguros: `bears-endurance-mass` (e demais `*-mass` divinos), `virtue`, `entropic-shield` (normal e **Persistente 24 h via DMM**), proteções/círculos divinos, `spell-immunity-greater` (botões `≤ 8º círculo, RM: Sim`) e `mind-blank` (Domínio Proteção), confirmando débito de preparo e persistência após reload.
- [ ] Verificar layout mobile `390×844` sem overflow horizontal nem sobreposição de botões/chips em `ActionBar` e `SceneBuffPanel`.

---

## 4. Regra de Promoção Honesta de Badges (pós-QA)

Só atualizar `support` em `lib/data/compendium/generated/spells.json` após concluir os itens aplicáveis da Seção 2 e Seção 3 com prova real:
- Candidatos a **`automated`** após prova real completa: `polar-ray`, `searing-light`, `shout`, `shout-greater`, `sunburst`, `horrid-wilting`, `harm`, `inflict-minor-wounds`, `blight`, os 6 `*-mass`, `good-hope`, `heroism-greater`, `virtue`, `protection-from-arrows`, `entropic-shield`, `spell-immunity-greater`.
- Candidatos a **`partial`** (por limitações explícitas documentadas): `delayed-blast-fireball` (imediata apenas), `freezing-sphere` (explosão imediata apenas), `crushing-despair` (contramágica reativa manual), 6 proteções/círculos de tendência (barreira P3B / modo invertido ausentes), `mind-blank` (vidência/adivinhação P5 ausente).
- Permanecem **`reference`**: `meteor-swarm`, `flame-blade`, `produce-flame`, `fire-storm`, `sunbeam`, `prismatic-spray`, `rage`, `globe-of-invulnerability-lesser`, `globe-of-invulnerability`.
