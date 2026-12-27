# Fase A — Inventário, Classificação, Allowlist e Gaps (Forma Selvagem e Metamorfose)

**26/12/2026 · Branch `feat/habilidades-forma-selvagem` · Base `main` publicada `7743c514`.**
Documento de entrega da **Fase A (catálogo puro e derivação segura)**. **NÃO é lançamento jogável.** A Fase B (integração de motor, P3, ActionBar, projeções e tipos compartilhados) aguarda coordenação explícita após R1/R2.

---

## 1. Fontes primárias verificadas e fontes ausentes

| Fonte | Disponível em `livros/`? | Uso na Fase A |
|---|---|---|
| `D&D Livro do Jogador 3.5.pdf` (`phb`) | **Sim** | Forma Selvagem (pp. 32–34), Magia Natural (p. 86), Estabilidade quadrúpede (p. 154), Metamorfose (pp. 219–223). |
| `dd-3e-livro-dos-monstros-3-5-v-scanner-devir-biblioteca-elfica.pdf` (`mm`) | **Sim** | Glossário Alterar Forma (p. 307), Agarrar Aprimorado (p. 306), Atropelar (p. 308), Bote (p. 308), Constrição (p. 308), Cura Acelerada (p. 309), Rasgar (p. 316), Regeneração (p. 317), Veneno (p. 317), Sopro (p. 318); fichas de Lobo, Lobo Atroz, Hiena, Urso Negro/Pardo/Polar/Atroz, Leão/Leão Atroz, Leopardo, Tigre/Tigre Atroz, Guepardo, Deinonychus, Megaraptor, Gorila Atroz, Troll, Cobras Constritoras e Víboras, Crocodilos, Elefante, Rinoceronte, Triceratops, Tiranossauro, Ankheg, Chuul, Mímico, Otyugh. |
| `dd-3-5-o-livro-completo-do-guerreiro-digital-sem-bordas-biblioteca-elfica.pdf` (`cw`) | **Sim** | Metamorfo de Guerra / Warshaper (pp. 79–81): Armas Mórficas, Corpo Mórfico, Alcance Mórfico, Cura Mórfica, Multiforme. |
| `lib/data/srd/srd-monsters.json` (OGL 3.5) | **Sim** | Blocos canônicos de 681 criaturas (83 Animais SRD + Fleshraker/Cave Troll em `monsters.ts`) e errata SRD 3.5 (Deinonychus Médio 4 DV; Megaraptor Grande 8 DV; Gorila Atroz Dilacerar 2d6+9). |
| **Monster Manual III (MM III)** | **NÃO encontrado em `livros/`** | Fleshraker (pp. 40–41) e Cave Troll (pp. 177–178): **todos os detalhes não confirmados em contrato prévio permanecem marcados como `pendente de fonte` — nada foi adivinhado ou fabricado.** |

---

## 2. Classificação D&D 3.5 e Allowlist Conservadora (`lib/data/srd/transformation-abilities.ts`)

| Categoria (`DndAbilityOrigin`) | Concedida por Forma Selvagem (Animal) / Metamorfose? | Exemplos | Política na Fase A |
|---|---|---|---|
| `ex-special-attack` (allowlisted) | **Sim** (MM p. 307 / PHB p. 219) | `trip`, `improved-grab`, `constrict`, `poison`, `pounce` (SRD confirmados), `rend` (Troll / Gorila Atroz) | **Permitida** em `deriveTransformedSpecialAbilities` com mapeamento estrito a `attackIds` canônicos (excluindo `morphic-*`) e cálculo por BBA/FOR/CON/DV/tamanho do **herói**. |
| `ex-special-attack` (data-supported) | **Regra permite, mas sem runtime/UX completos** | `rake`, `powerful-charge`, `trample`, `engulf`, `web`, `adhesive`, `ankheg-spit-acid`, `red-adult-frightful-presence`, `ferocity`, `rage`, `swallow-whole` | **Bloqueada na allowlist padrão** até Fase B (não expor habilidade incompleta/inexistente ao PJ). |
| `ex-special-attack` (`pending-source`) | **Bloqueada até conferência primária MM III** | `fleshraker-leaping-pounce`, `fleshraker-rake`, `cave-troll-dazing-blow`, `cave-troll-rend`, `cave-troll-pounce`, `cave-troll-rake` | **Bloqueada** explicitamente em `PENDING_SOURCE_BLOCKED_SPEC_IDS`. |
| `ex-special-quality` | **NUNCA** | `regeneration` (Troll), `fast-healing` (Cave Troll, Hidra), `scent`, `low-light-vision`, `darkvision`, `blindsense`, `hold-breath`, `sprint` (Guepardo), `ink-cloud`, `jet` | **Sempre negada** (inclusive em `gm-adjudicated` para `regeneration`/`fast-healing`). |
| `supernatural` (Su) | **NUNCA** | `breath-weapon` (Dragões, Lobo Invernal, Górgona, Cão Infernal), `gaze` (Basilisco), `quickness` (Sufocador), `mummy-despair` | **Sempre negada** em Forma Selvagem e Metamorfose. |
| `spell-like` (Sp) | **NUNCA** | Habilidades similares a magia e conjuração inata de monstros | **Sempre negada** em Forma Selvagem e Metamorfose. |
| `physical-trait` | Traço morfológico físico (não `AbilitySpec`) | `stability` (+4 quadrúpede vs Derrubar/Encontrão, PHB p. 154) | Não entra em `abilitiesSpec`; proposto `tripStabilityBonus` em `TransformationBaseSnapshot` na Fase B. |
| `unknown` | **NUNCA** | Qualquer `effect.kind` não listado em `ABILITY_SPEC_KIND_POLICIES` | **Negada por padrão** (allowlist fechada). |

---

## 3. Tabela Nominal — Inventário de Formas, IDs Canônicos, Regras, Status e Gaps

| ID Canônico | Nome | Tipo / Porte / DV | Elegibilidade | IDs Canônicos de Ataque | Habilidade / Spec | Origem | Gatilho e Limites | Fórmula do Herói | Fonte | Estado Fase A | Gaps / Fase B |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `wolf` | Lobo | Animal / Médio / 2 DV | FS Drd 5+ / Meta NC 7+ | `bite` | `wolf-trip` (`trip`) | Ex ataque | Pós-acerto `bite`; sem AoO/toque/contra-derrubada; **NÃO** é Agarrar | `1d20 + mod FOR + mod tam` (sem BBA; sem +1 Foco em Arma do monstro) | MM p. 280 | **Executável confirmado** (parcial UX) | Fase B/P3: confirmação opcional do dono e tooltip. |
| `dire-wolf` | Lobo atroz | Animal / Grande / 6 DV | FS Drd 8+ / Meta NC 7+ | `bite` | `dire-wolf-trip` (`trip`) | Ex ataque | Pós-acerto `bite`; Grande (+4); **NÃO** é Agarrar | `1d20 + mod FOR + 4` (sem BBA; sem +1 Foco em Arma do monstro) | MM p. 17 | **Executável confirmado** (parcial UX) | Fase B/P3: confirmação opcional do dono. |
| `hyena` | Hiena | Animal / Médio / 2 DV | FS Drd 5+ / Meta NC 7+ | `bite` | `hyena-trip` (`trip`) | Ex ataque | Pós-acerto `bite`; sem AoO/contra-derrubada | `1d20 + mod FOR + mod tam` (sem BBA) | MM p. 278 | **Executável confirmado** (badge `partial`) | Fase B/P3: UX/tooltip. |
| `cheetah` | Guepardo | Animal / Médio / 3 DV | FS Drd 5+ / Meta NC 7+ | `bite`, `claw-left`, `claw-right` | `cheetah-trip` (`trip`) / `sprint` | Ex ataque / Ex qualidade | Trip em `bite` ou `claw-*`; `sprint` excluído (qualidade) | `1d20 + mod FOR + mod tam` (sem BBA) | MM pp. 277–278 / d20srd | **Parcial / data-supported** (badge `partial`) | Fase B/P3: UX/tooltip. |
| `bear-black` | Urso negro | Animal / Médio / 3 DV | FS Drd 5+ / Meta NC 7+ | `claw-left`, `claw-right`, `bite` | Nenhuma (sem Agarrar) | — | Sem ataques especiais Ext (`Faro` excluído) | BBA + FOR do herói; secundário `-5` | MM p. 285 | **Confirmado negativo** (badge `partial`) | Sem gap de ataque especial. |
| `bear-brown` | Urso pardo | Animal / Grande / 6 DV | FS Drd 8+ / Meta NC 7+ | `claw-left`, `claw-right`, `bite` | `bear-brown-improved-grab` | Ex ataque | **Somente** `claw-left`/`claw-right` (**nunca** `bite`); alvo ≤ Médio; membro `-20` | `1d20 + BBA + mod FOR + 4` | MM pp. 285, 306 | **Parcial / data-supported** (badge `partial`) | Fase B/P3: prompt opcional + seletor membro `-20` na UI. |
| `bear-polar` | Urso polar | Animal / Grande / 8 DV | FS Drd 8+ / Meta NC 8+ | `claw-left`, `claw-right`, `bite` | `bear-polar-improved-grab` | Ex ataque | **Somente** `claw-left`/`claw-right` (**nunca** `bite`); alvo ≤ Médio; membro `-20` | `1d20 + BBA + mod FOR + 4` | MM pp. 285, 306 | **Parcial / data-supported** (badge `partial`) | Fase B/P3: prompt opcional + seletor membro `-20` na UI. |
| `dire-bear` | Urso atroz | Animal / Grande / 12 DV | FS Drd 12+ (negado Drd 8) / Meta NC 12+ | `claw-left`, `claw-right`, `bite` | `dire-bear-improved-grab` | Ex ataque | **Somente** `claw-left`/`claw-right` (**nunca** `bite`); alvo ≤ Médio; membro `-20` | `1d20 + BBA + mod FOR + 4` | MM pp. 19, 306 | **Parcial / data-supported** (badge `partial`) | Fase B/P3: prompt opcional + seletor membro `-20`. |
| `lion` | Leão | Animal / Grande / 5 DV | FS Drd 8+ / Meta NC 7+ | `claw-left`, `claw-right`, `bite` | `lion-pounce`, `lion-improved-grab`, `lion-rake` | Ex ataque | Pounce só em Investida legal; Grab **somente** `bite`; Rake 2×(1d4+0,5×FOR) | BBA/FOR/tamanho do herói | MM pp. 279, 316 | Grab confirmado; Pounce parcial; **Rake data-supported** | Fase B: kind `rake`, máquina de estados Pounce/Rake, badge `lion-rake` permanece `pending`. |
| `dire-lion` | Leão atroz | Animal / Grande / 8 DV | FS Drd 8+ / Meta NC 8+ | `claw-left`, `claw-right`, `bite` | `dire-lion-pounce`, `dire-lion-improved-grab`, `dire-lion-rake` | Ex ataque | Pounce só em Investida; Grab **somente** `bite`; sem +1 Foco em Arma do monstro; Rake 2×(1d6+0,5×FOR) | BBA/FOR/tamanho do herói | MM pp. 16–17, 316 | **Parcial / data-supported** (badges `partial`/`pending`) | Fase B: `rake`, P3 confirm, UI. |
| `leopard` | Leopardo | Animal / Médio / 3 DV | FS Drd 5+ / Meta NC 7+ | `bite`, `claw-left`, `claw-right` | `leopard-pounce`, `leopard-improved-grab`, `leopard-rake` | Ex ataque | Mordida primária; Grab **somente** `bite` (alvo ≤ Pequeno); Rake 2×(1d3+0,5×FOR) | BBA/FOR/tamanho do herói | MM pp. 279–280 | Grab confirmado; Pounce parcial; **Rake data-supported** | Fase B: `rake`, badge `leopard-rake` permanece `pending`. |
| `tiger` | Tigre | Animal / Grande / 6 DV | FS Drd 8+ / Meta NC 7+ | `claw-left`, `claw-right`, `bite` | `tiger-pounce`, `tiger-improved-grab`, `tiger-rake` | Ex ataque | Grab em `claw-left`, `claw-right` **ou** `bite` (MM p. 284); Pounce só em Investida; Rake 2×(1d8+0,5×FOR) | BBA/FOR/tamanho do herói | MM pp. 284, 316 | Grab confirmado; Pounce parcial; **Rake data-supported** | Fase B: `rake`, badge `tiger-rake` permanece `pending`. |
| `dire-tiger` | Tigre atroz | Animal / Grande / 16 DV | FS Drd 16+ / **Negado** em Meta (> 15 DV) | `claw-left`, `claw-right`, `bite` | `dire-tiger-pounce`, `dire-tiger-improved-grab`, `dire-tiger-rake` | Ex ataque | Grab em `claw-left`, `claw-right` ou `bite`; Rake 2×(2d4+0,5×FOR) | BBA/FOR/tamanho do herói | MM pp. 18, 316 | **Parcial / data-supported** (badges `partial`/`pending`) | Fase B: `rake`, UX. |
| `deinonychus` | Deinonychus | Animal / Médio / 4 DV | FS Drd 5+ / Meta NC 7+ | `talons`, `foreclaw-left`, `foreclaw-right`, `bite` | `deinonychus-pounce` | Ex ataque | Pounce só em Investida legal; sem Rasgar/Veneno | BBA/FOR/tamanho do herói | MM p. 74 + errata SRD | **Data-supported** (badge `pending`) | Fase B: validação ponta-a-ponta e UX de investida. |
| `megaraptor` | Megaraptor | Animal / Grande / 8 DV | FS Drd 8+ / Meta NC 8+ | `talons`, `foreclaw-left`, `foreclaw-right`, `bite` | `megaraptor-pounce` | Ex ataque | Pounce só em Investida legal; sem Rasgar/Veneno | BBA/FOR/tamanho do herói | MM p. 75 + errata SRD | **Data-supported** (badge `pending`) | Fase B: validação ponta-a-ponta e UX de investida. |
| `dire-ape` | Gorila atroz | Animal / Grande / 5 DV | FS Drd 8+ / Meta NC 7+ | `claw-left`, `claw-right`, `bite` | `dire-ape-rend` (`rend`) | Ex ataque | Ambas as garras (`claw-left` + `claw-right`) no **mesmo alvo**, **1×/rotina** | `2d6 + floor(1,5 × mod FOR do herói)` | MM p. 16 / SRD | **Parcial / data-supported** (badge `partial`) | Fase B: máquina de estados sob interrupções e UI. |
| `troll` | Troll | Gigante / Grande / 6 DV | **Negado FS** / Meta NC 7+ (alvo 6+ DV) | `claw-left`, `claw-right`, `bite` | `troll-rend` (`rend`) / `troll-regeneration` | Ex ataque / **Ex qualidade** | Rend: ambas garras no **mesmo alvo**, **1×**; **Regeneração 5 EXCLUÍDA em Metamorfose** | `2d6 + floor(1,5 × mod FOR do herói)` | MM pp. 246–247 | Rend parcial; **Regeneração excluída** | Fase B: máquina de estados sob interrupções e UI. |
| `cave-troll` | Troll das Cavernas | Gigante / Grande / 9 DV | **Negado FS** / Meta NC 9+ (alvo 9+ DV) | `claw-left`, `claw-right`, `bite` | `cave-troll-improved-grab` / `rend` / `dazing-blow` / `pounce` / `rake` / `fast-healing` | Ex ataque / **Ex qualidade** | **Cura Acelerada 8 EXCLUÍDA em Metamorfose**; `rend`, `dazing-blow`, `pounce`, `rake` **NÃO fabricados**; escopo do Grab (só garras vs +mordida) mantido sem chute | Grab: BBA/FOR/tam do herói; demais: **pendente de fonte** | **MM III pp. 177–178 (AUSENTE em `livros/`)** | Grab parcial; Cura Acelerada excluída; **demais `pending-source`** | **GAP DE FONTE MM III**: conferir escopo do Grab, gatilho/CD de Dazing Blow, fórmula de Rend, e se Pounce/Rake existem na ficha + Fase B. |
| `hill-giant` | Gigante da Colina | Gigante / Grande / 12 DV | **Negado FS** / Meta NC 12+ (alvo 12+ DV) | `slam-left`, `slam-right` | Nenhuma (sem arma fabricada) | — | **ZERO `greatclub` grátis**: preserva `2 slams` (`1d4`) naturais + equipamento real equipado do herói (`equipmentMelds: false`) | BBA + FOR efetiva do herói; armas reais preservam seu perfil próprio (sem Alcance Mórfico) | MM p. 124 / SRD | **Confirmado (separação manufaturada/natural)** | Sem gap de ataque especial; Fase B revisa UI de rotina mista arma+natural. |
| `ogre` | Ogro | Gigante / Grande / 4 DV | **Negado FS** / Meta NC 7+ (alvo 4+ DV) | `[]` (zero naturais) | Nenhuma (sem arma fabricada) | — | **ZERO `greatclub` grátis**: sem ataques naturais; preserva exclusivamente armas reais equipadas do herói (`equipmentMelds: false`) + eventual 1 slot de Arma Mórfica isolado | BBA + FOR efetiva do herói com equipamento real | MM p. 200 / SRD | **Confirmado (separação manufaturada/natural)** | Sem gap de ataque especial. |
| `fleshraker` | Fleshraker (Dinossauro) | Animal / Médio / 4 DV | FS Drd 5+ / Meta NC 7+ (Companion independente Dino Sauro) | `claw-left`, `claw-right`, `bite`, `tail` | `fleshraker-poison` / `leaping-pounce` / `rake` | Ex ataque | Veneno **somente** em `claw-left`, `claw-right`, `tail` (**NUNCA `bite`** nem `morphic-*`); Leaping Pounce e Rake **NÃO fabricados** | `CD Fort = 10 + floor(DV/2) + mod CON` (Monstro 4 DV = 14; Dino 6 DV = 15; Drd 8 = 16; Drd 8/WS 5 CON 19 = 20) | **MM III pp. 40–41 (AUSENTE em `livros/`)** + MM p. 317 | Veneno inicial confirmado; **Leaping Pounce e Rake `pending-source`** | **GAP DE FONTE MM III**: conferir texto literal de Leaping Pounce (salto/investida/trip/grapple/pin), Rake (dado + veneno) e dano secundário de veneno (1 min) + Fase B. |
| `constrictor-snake` / `-giant` | Cobras constritoras | Animal / Médio 3 DV · Enorme 11 DV | FS Drd 5+ / Drd 15+ · Meta NC 7+ / 11+ | `bite` | `improved-grab`, `constrict` | Ex ataque | Grab na `bite`; Constrição ao vencer Agarrar | `1d3` ou `1d8 + floor(1,5 × mod FOR)` | MM pp. 274, 308 | **Executável confirmado** | Fase B/P3: confirmação do dono e tooltip. |
| `snake-*-viper` (Tiny..Huge) | Víboras | Animal / Miúdo..Enorme | FS Drd 5+/8+/11+/15+ / Meta NC 7+ | `bite` | `viper-*-poison` | Ex ataque | Veneno **somente** em `bite` (nunca `morphic-*`) | `CD Fort = 10 + floor(DV/2) + mod CON` (1d6 Con inicial) | MM pp. 274–275, 317 | Inicial confirmado / `partial` (Small/Tiny) | Fase B: dano secundário 1 min (10 rodadas). |
| `crocodile` / `-giant` | Crocodilos | Animal / Médio 3 DV · Enorme 7 DV | FS Drd 5+ / Drd 15+ · Meta NC 7+ | `bite` | `improved-grab` / `hold-breath` | Ex ataque / Ex qualidade | Grab **somente** `bite`; Prender a Respiração excluído | `1d20 + BBA + mod FOR + mod tam` | MM p. 276 | **Parcial / data-supported** (badge `partial`) | Fase B/P3: UX + ataque alternativo de cauda. |
| `eagle` / `dire-bat` | Águia / Morcego atroz | Animal / Pequeno 1 DV · Grande 4 DV | FS Drd 5+ / Drd 8+ | `talon-left`, `talon-right`, `bite` / `bite` | Voo físico / Sentido Cego (Ex qualidade) | Movimento físico / Ex qualidade | Voo (80 pés médio / 40 pés bom) concedido e revertido; Sentido Cego excluído | BBA/FOR do herói | MM pp. 17, 270 | Voo funcional; Sentido Cego excluído | Sem gap de ataque especial. |
| `five-headed-hydra`, `choker`, `winter-wolf`, `basilisk`, `ankheg` | Formas de Metamorfose não-Animais | Besta Mágica / Aberração | **Negado FS** / Meta NC 7+ | Canônicos por forma | Cura Acel. 15 (Ex qual.), Rapidez (Sob), Sopro (Sob), Olhar (Sob), Cuspir Ácido (Ex ativo) | Ex qual. / Sob / Ex ativo | Todas Ex qualidades e Sob **excluídas**; Ankheg Grab permitido, Cuspir Ácido data-supported | BBA/FOR/CON do herói | MM pp. 22, 160, 215, 318 | Exclusões confirmadas; ativos pendentes | Fase B: habilidades ativas Ext (`ankheg-spit-acid`, `trample`, `web`, `engulf`) com CD dinâmica e UI. |
| `elephant`, `rhinoceros`, `triceratops`, `tyrannosaurus`, `dire-boar`, `wolverine` | Animais com mecânicas ativas/especiais | Animal | Conforme porte/DV (16–18 DV negados em Meta) | Canônicos por forma | `trample`, `powerful-charge`, `swallow-whole`, `ferocity`, `rage` | Ex ataque | Somente catalogados na Fase A (não habilitados como runtime PJ) | Fórmulas registradas no catálogo | MM pp. 16, 75–76, 277, 283 | **Data-supported** | Fase B: novos kinds e ações ativas PJ. |
| `bat-swarm`, `hellhound` | Sentinelas inelegíveis | Enxame / Extraplanar | **Negado FS e Meta** | — | Enxame / Sopro (Sob) | Ex qualidade / Sob | Bloqueados já na validação de elegibilidade | — | PHB p. 219 / MM p. 307 | **Negados confirmados** | Sem gap. |

---

## 4. Contrato Puro de Cálculo Dinâmico no Gatilho e Separação de Armas (Pré-Requisitos da Fase B)

### 4.1 Cálculo dinâmico no gatilho (sem congelar CD/dano na entrada da forma)
- **Funções puras prontas na Fase A** ([transformation-abilities.ts](file:///Users/rogerio/Projetos/dvinte/dvinte-habilidades-forma-selvagem-2612/lib/data/srd/transformation-abilities.ts), reexportadas em [transformation.ts](file:///Users/rogerio/Projetos/dvinte/dvinte-habilidades-forma-selvagem-2612/lib/rules/transformation.ts)):
  - `resolveTransformedActorTriggerMetrics(actor)`: consulta `effectiveAbilityBreakdown` para FOR/CON/DES no **instante atual** (respeitando empilhamento D&D 3.5: forma + Corpo Mórfico sem tipo + maior melhoria entre gear não-mesclado e magias como *Vigor do Urso*/*Força do Touro* + bônus de tamanho como *Força dos Justos* + condições/penalidades − dano/dreno de atributo), preservando **PV reais** e **DV reais** do herói e isolando estritamente **Companheiros Animais** (`companionMeta` usa DV animais e buffs próprios, nunca Warshaper/estatísticas do dono).
  - `resolveTransformedAbilitySpecAtTrigger(spec, actor, opts?)`: função pura, sem mutação, que recalcula no instante do gatilho `poison` (`10 + floor(DV/2) + mod CON efetivo`), `rend` (`baseDice + floor(1,5 × mod FOR efetivo)`), `constrict` (`baseDice + floor(mult × mod FOR efetivo)`), `trample` (`10 + floor(DV/2) + mod FOR efetivo`), além dos bônus vivos de `trip` e `improved-grab`, devolvendo `resolvedSpec`, `changedFromStoredSpec` e `provenance` completa (`identityKind`, `hdProvenance`, `formulaTextPt`, `abilityContributions`, `preservedRealHp`, `preservedRealHd`).
  - `resolveTransformedAbilitiesAtTrigger(actor, opts?)` e `refreshTransformedAbilitiesForActor(actor, monster?)`: avaliação em lote e sincronização pura de `actor.abilitiesSpec`.
- **Entrada na forma já usa FOR/CON efetivos**: `applyActiveFormDerivedStats` resolve `effectiveAbilityScoreFast(actor, "str" | "con")` ao entrar na forma (ex.: Druida 8 com *Vigor do Urso* +4 CON já ativo entrando em Fleshraker obtém CON base 15, CON efetiva 19, **veneno CD 18**).
- **Limitação verificável que a Fase B precisa conectar em `engine.ts` (não editado na Fase A):**
  - Se um buff/debuff/dano de atributo (ex.: *Vigor do Urso*, *Força do Touro*, *Força dos Justos*, *Raio do Enfraquecimento*) for **aplicado ou expirar após o ator já estar transformado**, `engine.ts` ainda lê `spec.effect.saveDc` / `spec.effect.damage` armazenados em `actor.abilitiesSpec` nos pontos `tryPostHitPoison`, `applyConstrictDamage` e `recordNaturalRendProgress`.
  - **O que a Fase B deve fazer em `engine.ts`**: chamar `resolveTransformedAbilitySpecAtTrigger(spec, attacker)` **no momento exato do disparo** de veneno, constrição, dilacerar e atropelar (e/ou sincronizar tooltips/projeções via `resolveTransformedAbilitiesAtTrigger`), eliminando qualquer congelamento de CD/dano entre entrada na forma e resolução em combate.

### 4.2 Separação de armas manufaturadas vs naturais e equipamento real autorizado
- **Parsing conservador (`classifySrdAttackOrigin`, `isLegitimateNaturalAttackName`, `deriveTransformedAttacks`)**:
  - Avalia todas as alternativas (`or` / `; or`) de `fullAttackText`, filtra segmentos `ranged` / `melee touch` e rejeita armas manufaturadas/mágicas/obra-prima (`greatclub`, `greatsword`, `greataxe`, `longsword`, `morningstar`, `dagger`, `club`, `trident`, `spear`, `javelin`, `rock`, `bow`, `crossbow`, `+N`, `masterwork`, placeholder `Attack`).
  - Preserva integralmente ataques naturais legítimos: Gigantes (`hill-giant`, `fire-giant`, `frost-giant`, `stone-giant`, `cloud-giant`, `storm-giant`) derivam **`slam-left` / `slam-right`**; `centaur` deriva **`hoof-left` / `hoof-right`**; `minotaur` deriva **`gore`**; `lizardfolk` / `troglodyte` / `werebear-hybrid-form` derivam **`claw-left` / `claw-right` / `bite`**; `sahuagin` deriva **`talon-left` / `talon-right` / `bite`**; `athach` / `drider` derivam **`bite`**; `medusa` deriva **`snakes`**; `satyr` deriva **`head-butt`**.
  - Formas sem ataques naturais físicos (`ogre`, `ogre-mage`, `orc`, `bugbear`, `gnoll`, `goblin`, `hobgoblin`, `ettin`, `elf`, `dwarf`, `dryad`, `nymph`, `pixie`, `bat`, `toad`, `human-warrior`) derivam **`[]`** — zero armas grátis fabricadas.
- **Preservação de equipamento real autorizado (`composeTransformedCombatantAttacks`)**:
  - Quando `equipmentMelds === false` (Metamorfose em Gigante / Humanoide / Fada / Humanoide Monstruoso), armas reais não-naturais do herói (`baseSnapshot.attacks` com `kind !== "natural"`) são preservadas em `actor.attacks` (com alcance corpo a corpo ajustado ao alcance da forma, **sem** Alcance Mórfico de Warshaper e sem mutar `baseSnapshot`), fora de `actor.naturalSlots` e fora dos `attackIds` de habilidades naturais.
  - Quando `equipmentMelds === true` (Forma Selvagem ou Metamorfose não-humanoide), todo equipamento equipado é fundido (`actor.attacks` contém exclusivamente ataques naturais + eventual único slot de Arma Mórfica), restaurando intacto na reversão.
  - `selectMorphicWeaponOnCombatant` (`lib/rules/warshaper.ts`) mantém o teto explícito de 1 slot mórfico isolado sem apagar armas reais preservadas em formas não-mescladas.

---

## 5. Capacidades somente `data-supported` vs o que exige Fase B / P3

### Somente `data-supported` na Fase A (não promovidas a executáveis)
1. **Rasgar (`rake`)** — Leão, Leão Atroz, Leopardo, Tigre, Tigre Atroz (confirmados MM I) e Fleshraker / Cave Troll (pendentes MM III).
2. **Bote Saltador (`leaping-pounce`)** — Fleshraker (pendente de fonte MM III pp. 40–41 + máquina de estados Fase B).
3. **Golpe Atordoante (`dazing-blow`)**, **Dilacerar (`4d6+13`)**, **Bote** e **Rasgar** do Cave Troll — pendentes de fonte MM III pp. 177–178 + Fase B.
4. **Dano secundário de Veneno (1 minuto / 10 rodadas)** — Víboras, Fleshraker, Aranhas Monstruosas, Ettercap, Serpe.
5. **Ataques especiais Ext ativos / ainda sem exposição PJ na ActionBar**: `trample` (Elefante/Triceratops/Górgona), `powerful-charge` (Rinoceronte/Minotauro/Triceratops), `engulf` (Cubo Gelatinoso), `web` (Aranhas/Ettercap), `adhesive` (Mímico), `ankheg-spit-acid`, `red-adult-frightful-presence`, `ferocity`, `rage`, `swallow-whole`.
6. **Estabilidade quadrúpede em transformação (`tripStabilityBonus`)** — depende de campo aditivo no `TransformationBaseSnapshot`.

### O que a Fase B + P3 precisará implementar (após coordenação com R1/R2)
- **Confirmação opcional pós-acerto (P3 pending rolls / prompt do dono)** para `trip` e `improved-grab` (incluindo escolha normal vs modo membro `-20`), com RNG canônico, CAS/replay, timeout padrão e sem vazamento de entidades ocultas.
- **Máquina de estados determinística por rodada/ator/alvo** para `pounce` + `rake` (somente em investida legal ou iniciando turno já agarrado, jamais na 1ª rodada de agarrão comum) e `rend` (interrupções por morte, movimento, condição, concentração ou reversão; sem duplicar veneno/garras).
- **Dano secundário de veneno** agendado após 10 rodadas (1 min de tempo de jogo) respeitando imunidades e cura de veneno.
- **UI/Projeções**: rótulos por ataque no `ActionBar` + tooltip de gatilho/CD derivada/condição de indisponibilidade sem vazar alvo oculto; projeções GM/PC coerentes.
- **Auditoria MM III** antes de habilitar qualquer regra individual de Fleshraker (`leaping-pounce`, `rake`, dano secundário) e Cave Troll (`dazing-blow`, `rend`, `pounce`, `rake`, escopo de arma do `improved-grab`).

---

## 6. Proposta de Contrato de Tipos Compartilhados para a Fase B (NÃO editado na Fase A)

> Conforme restrição de coordenação com R1/R2, `lib/rules/types.ts` **não foi modificado** na Fase A. Segue a proposta exata de extensões aditivas para a Fase B:

1. **`AbilitySpec["effect"]["kind"]`** (extensão aditiva):
   - Adicionar `"rake" | "dazing-blow" | "leaping-pounce"` (além de `"ferocity" | "rage" | "swallow-whole"` quando entrarem em escopo).
2. **`AbilitySpec`** (metadados opcionais aditivos):
   - `abilityOrigin?: "ex-special-attack" | "ex-special-quality" | "supernatural" | "spell-like" | "physical-trait";`
   - `noCounterTrip?: boolean;` (para `trip` de lobo/hiena/guepardo: se falhar, oponente não pode contra-derrubar).
   - `rakeAttacks?: { count: number; damageDice: string; strMultiplier: number; damageType: DamageType; appliesPoisonSpecId?: string };`
   - `effect.secondaryAbilityDamageDice?: string;` e `effect.secondaryDelayRounds?: number;` (para dano secundário de veneno após 10 rodadas).
   - `effect.saveDcFormula?: { base: 10; hdDivisor: 2; ability: Ability };` e `effect.damageStrMultiplier?: number;` (para recalcular CD/dano dinamicamente no motor mesmo após buffs em combate como *Força do Touro* / *Vigor do Urso*).
3. **`TransformationBaseSnapshot`** (extensão aditiva):
   - `tripStabilityBonus?: number;` (para aplicar +4 de estabilidade quadrúpede em formas quadrúpedes e restaurar exatamente o valor original na reversão — ex.: preservando +4 inato de Anão).
4. **Arquivos que a Fase B precisará tocar após coordenação**:
   - `lib/rules/types.ts`
   - `lib/rules/combat/engine.ts`
   - `lib/rules/combat/maneuvers.ts`
   - `lib/rules/combat/monster-specials.ts`
   - `lib/rules/interactive-rolls/types.ts` e `lib/rules/interactive-rolls/combat-runtime.ts`
   - `components/combat/ActionBar.tsx` (e tooltips de ataque)
   - `lib/game/gm-campaign/projection.ts`
   - `lib/ai/tactics.ts` (somente capacidades realmente disponíveis/com spec)
