# R4-A — Palavras Divinas SRD 3.5 (Módulo Puro)

Escopo estrito desta fatia (**R4-A**): contrato puro, especificações verificadas em fontes primárias, matriz dos 4 IDs canônicos (`dictum`, `holy-word`, `blasphemy`, `word-of-chaos`), funções puras determinísticas de planejamento/resolução/replay/projeção e suíte de testes unitários em `lib/rules/spells/r4-divine-words/`.

> **Fronteira obrigatória:** este módulo **não** edita nem invoca `engine.ts`, `types.ts`, `catalog.ts`, `effects.ts`, `runtime-contract.ts`, `coverage-matrix.ts`, ActionBar, UI, server, campanha ou banco; **não** promove selos (`support` permanece `reference`); **não** ativa conjuração no motor; **não** usa `Math.random` nem fichas reais de campanha. A integração em combate (**R4-B**) exige coordenação serial futura e **não** inicia nesta fatia.

---

## 1. Fontes Primárias Verificadas e Discrepâncias Auditadas

1. **Revised System Reference Document v3.5 (OGL 1.0a)** — commit pinado `c7f30a0ce11a579f75456746f278a4c75f67b4c1` (`lib/data/compendium/generated/spells.json` e `classes.json`):
   - `spells/spells-d-e.md#dictum`
   - `spells/spells-h-l.md#holy-word`
   - `spells/spells-a-b.md#blasphemy`
   - `spells/spells-t-z.md#word-of-chaos`
   - `basic-rules-and-legal/character-classes-i.md#cleric` (Alinhamento, Domínios e Magias Caóticas/Malignas/Bondosas/Leais)
   - `spells` de referência cruzada: `slow`, `confusion`, `silence`, `death-ward`, `freedom-of-movement`, `dimensional-anchor`.
2. **Player's Handbook 3.5 local (Devir, `D&D Livro do Jogador 3.5.pdf`)** — consultado para tabelas completas de faixas de DV (omitidas na descrição importada do compêndio), dispersão/LoE, RM e domínios:
   - `Blasfêmia` — PDF pp. 181–182 (livro pp. 177–178)
   - `Ditado` (`Dictum`) — PDF p. 201 (livro p. 197)
   - `Palavra do Caos` — PDF p. 230 (livro p. 226)
   - `Palavra Sagrada` — PDF pp. 230–231 (livro pp. 226–227)
   - Clérigo (Alinhamento, Domínios e Magias do Caos/Mal/Bem/Ordem) — PDF pp. 30–31 (livro pp. 28–29)
   - Domínios Bem/Caos/Mal/Ordem (`+1 NC` no descritor correspondente) — PDF pp. 163–165 (livro pp. 159–161)
   - Explosão/Emanação/Dispersão, LoE e RM — PDF pp. 154–156 (livro pp. 150–152)
   - `Âncora Dimensional` — PDF p. 175 (livro p. 171)
   - `Silêncio` — PDF p. 247
3. **Monster Manual 3.5 local (Devir, `dd-3e-livro-dos-monstros-3-5-v-scanner-devir-biblioteca-elfica.pdf`)** — traços oficiais de tipos e subtipos:
   - Tipos `Constructo` (p. 310), `Dragão` (pp. 310–311), `Elemental` (p. 311), `Extra-Planar` (p. 311), `Limo` (p. 315), `Morto-Vivo` (p. 316), `Planta` (p. 317), `Inseto`/Vermin (p. 313).
   - Subtipos `Bem` (p. 309), `Caótico` (p. 309), `Enxame` (pp. 311–312), `Leal` (p. 315), `Mal` (p. 315), `Nativo` (p. 316), `Planar`/Extraplanar (p. 316 — incluindo ausência de subtipo extraplanar em planos transitórios: Astral, Etéreo e Sombras).

### Discrepâncias documentadas entre fontes locais
- **`spells.json` do compêndio**:
  - Omite as tabelas de faixas de DV nas 4 magias (exigiu verificação no PHB 3.5).
  - Registra `savingThrow: { save: "none" }` nas 4 magias, omitindo o teste condicional de **Vontade (-4) apenas para o banimento extraplanar**.
  - Omite `targeting.radiusFeet` em `word-of-chaos` devido ao espaço tipográfico `"40-ft.- radius"` no markdown SRD (confirmado 40 pés / 12 m tanto no texto SRD quanto no PHB p. 230).
  - Inclui `domain:inquisition: 7` em `dictum` (suplemento *Complete Divine* já catalogado no repositório, fora da tabela core do PHB).
- **PHB PT-BR (Devir) vs Revised SRD 3.5 (`c7f30a0c`)**:
  - `Ditado` (PDF p. 201): imprimiu Área `9 m` mantendo Alcance `12 m`; Revised SRD 3.5 e errata PHB 3.5 unificam **40 pés (12 m)** de alcance e dispersão.
  - `Blasfêmia` (PDF p. 182): imprimiu Alcance `9 m` mantendo Área `12 m`; Revised SRD 3.5 unifica **40 pés (12 m)**.
  - `Palavra Sagrada` (PDF p. 231): imprimiu Cegueira `1d4 rodadas` e `"mais PV que o nível de conjurador"`; Revised SRD 3.5 define **`2d4 rounds`** e **`HD` (DV)** — prevalece o Revised SRD 3.5.

---

## 2. Matriz Comparativa das 4 Palavras Divinas

Todas são **Evocação**, **Componente V**, **1 ação padrão**, **Alcance 40 pés (12 m)**, **Área: dispersão de 40 pés de raio centrada no conjurador** (contorna esquinas, inclui aliados e o próprio conjurador elegível sem autoexclusão), **Duração: Instantânea** (efeitos com durações próprias), **RM: Sim** (1 teste compartilhado por alvo/cast), **Sem descritor `[Morte]`**, **Sem teste de resistência nos efeitos principais**, e **Banimento extraplanar separado** (somente se o conjurador estiver em seu plano natal; independente de audição; **Vontade com penalidade -4** nega **apenas** o banimento; não retorno por no mínimo **24 horas** / 14.400 rodadas / 86.400 s; nunca tratado como morte ou loot).

| Campo | `dictum` (Ditado) | `holy-word` (Palavra Sagrada) | `blasphemy` (Blasfêmia) | `word-of-chaos` (Palavra do Caos) |
|---|---|---|---|---|
| **Descritores** | `[Leal, Sônico]` | `[Bem, Sônico]` | `[Mal, Sônico]` | `[Caótico, Sônico]` |
| **Listas / Domínios (catálogo)** | Clr 7, `domain:law` 7, `domain:inquisition` 7* | Clr 7, `domain:good` 7 | Clr 7, `domain:evil` 7 | Clr 7, `domain:chaos` 7 |
| **Bloqueia clérigo/deus oposto** | Caótico (`CB`, `CN`, `CM`) | Mau (`LM`, `NM`, `CM`) | Bom (`LB`, `NB`, `CB`) | Leal (`LB`, `LN`, `LM`) |
| **Alvos afetados** | Criaturas **não Leais** (ou subtipo `[Caótico]`) | Criaturas **não Boas** (ou subtipo `[Mal]`) | Criaturas **não Más** (ou subtipo `[Bem]`) | Criaturas **não Caóticas** (ou subtipo `[Leal]`) |
| **Audição p/ efeitos principais** | **Não exige** cláusula "ouvir" (surdo fora de Silêncio ainda sofre) | **Exige ouvir** (surdo fica imune ao pacote principal) | **Não exige** cláusula "ouvir" (surdo fora de Silêncio ainda sofre) | **Exige ouvir** (surdo fica imune ao pacote principal) |
| **Faixa `DV > NC`** | Imune a toda a magia (DV + banimento) | Imune a toda a magia (DV + banimento) | Imune a toda a magia (DV + banimento) | Imune a toda a magia (DV + banimento) |
| **Faixa `NC - 1 < DV <= NC`** | **Surdo** (`1d4` rodadas) | **Surdo** (`1d4` rodadas) | **Pasmo** (`1` rodada fixa) | **Surdo** (`1d4` rodadas) |
| **Faixa `<= NC - 1`** *(cumulativo)* | **Lento** (`2d4` rodadas) + Surdo | **Cego** (`2d4` rodadas) + Surdo | **Enfraquecido** (`-2d6 FOR`, `2d4` rodadas) + Pasmo | **Atordoado** (`1` rodada fixa) + Surdo |
| **Faixa `<= NC - 5`** *(cumulativo)* | **Paralisado e Indefeso** (`1d10` minutos) + Lento + Surdo | **Paralisado e Indefeso** (`1d10` minutos) + Cego + Surdo | **Paralisado e Indefeso** (`1d10` minutos) + Enfraquecido + Pasmo | **Confuso** (`1d10` minutos, Encantamento `[Ação Mental]`) + Atordoado + Surdo |
| **Faixa `<= NC - 10`** *(cumulativo)* | **Morto/Destruído** + Paralisado + Lento + Surdo | **Morto/Destruído** + Paralisado + Cego + Surdo | **Morto/Destruído** + Paralisado + Enfraquecido + Pasmo | **Morto/Destruído** + Confuso + Atordoado + Surdo |
| **Badge / Conjuração em R4-A** | `reference` / inativa | `reference` / inativa | `reference` / inativa | `reference` / inativa |

\* `domain:inquisition` é domínio suplementar presente no catálogo do repositório; exige validação explícita do host quanto à concessão pela divindade/build e não dispensa nenhuma regra clerical.

---

## 3. Regras Críticas Implementadas no Contrato Puro

1. **Autoridade fechada**: `authority` precisa ser `"host-authoritative"`; entradas `"client-untrusted"` são bloqueadas imediatamente.
2. **Alinhamento clerical, divindade e neutralidade**:
   - Oposição ao próprio alinhamento do clérigo **OU** ao da sua divindade bloqueia a conjuração (SRD 3.5 Cleric).
   - **Neutralidade não é oposição automática**: ex., um clérigo `NB` de divindade `NB` (ou `LB`) **não** está em oposição ao descritor `[Leal]` ao conjurar `dictum` pela lista geral Clérigo 7; contudo, **não** pode possuir `domain:law` (domínios de tendência exigem que o próprio clérigo tenha aquela tendência) e **não** dispensa validar divindade (1 passo, regra de Neutro absoluto, posse do domínio) nem progressão de círculo.
   - R4-A **nunca** relaxa a regra global; apenas sinaliza metadado `allowsFutureScopedGmException` nos bloqueios aplicáveis caso uma camada futura de campanha em R4-B+ registre decisão explícita auditada pelo Mestre.
3. **DV reais (inclusive frações e guarda contra `0`)**:
   - Comparação real estrita sem truncar (`Math.floor` proibido): `0.5` DV com `NC = 10` (`NC - 10 = 0`) cai em `<= NC - 5` (não em `<= NC - 10`); com `NC = 11` (`NC - 10 = 1`), `0.5` DV e `1` DV caem em `<= NC - 10`.
   - `hitDice <= 0`, `NaN` ou ausente **nunca** é convertido em abate automático: dispara adjudicação explícita sem gastar espaço nem rolar dados.
4. **Variantes de audição sem unificação artificial**:
   - `holy-word` e `word-of-chaos`: exigem audição no texto SRD/PHB; alvo surdo fica imune ao pacote principal de DV, mas permanece elegível ao banimento extraplanar.
   - `dictum` e `blasphemy`: não exigem audição no texto SRD/PHB; surdez simples não protege; apenas `Silêncio` (barreira sônica) ou imunidade sônica bloqueia o pacote principal. Alvo extraplanar sob `Silêncio` cai em adjudicação explícita devido à tensão textual SRD (`Silêncio` vs "independente de audição").
5. **Imunidades estritas por efeito (sem descritor `[Morte]` inventado)**:
   - `Death Ward` **não** bloqueia `killed` porque nenhuma das 4 magias tem descritor `[Morte]`.
   - `killed` separa explicitamente `living-killed` (criaturas vivas morrem), `undead-destroyed` (mortos-vivos são destruídos) e `requires-adjudication` (Constructo / não vivo e não morto-vivo, ou tipo ausente).
   - `dazed` (`blasphemy`): tipos imunes a `stunned`/`mind-affecting` (Morto-Vivo, Constructo, Elemental, Limo, Planta) **não** são automaticamente imunes a `dazed`.
   - `weakened` (`blasphemy`): incorpóreo / sem Força é imune; Morto-Vivo e Constructo com Força entram em adjudicação explícita (SRD não classifica explicitamente penalidade vs dano físico).
   - `confused` (`word-of-chaos`): explicitamente marcado `mindAffecting: true` e `enchantmentSubEffect: true`; imune para Morto-Vivo, Constructo, Limo, Planta, Inseto/Verme, Irracional e `immuneToMindAffecting`; Enxame adjudicado (exige verificar Inteligência + Mente Coletiva).
   - `paralyzed` (`1d10` minutos): bloqueado por `Freedom of Movement` e tipos Constructo, Dragão, Elemental, Limo, Planta, Morto-Vivo.
   - `slowed` (`dictum`): bloqueado por `Freedom of Movement` (e anota interação com `Haste`).
6. **RM compartilhada e Banimento separado**:
   - 1 único teste de RM por alvo/cast (`1d20 + NC + penetração >= RM`), governando pacote principal e banimento; sem falha automática no 1 natural e sem sucesso automático no 20 natural (regra SRD de teste de NC).
   - Banimento exige conjurador em seu plano natal, plano atual não transitório e alvo extraplanar; teste de **Vontade com penalidade -4** (1 natural falha sempre, 20 natural passa sempre) anula **somente** o banimento, nunca os efeitos principais de DV.
7. **Dados ausentes = adjudicação sem gastar/rolar**:
   - Qualquer dado crítico ausente (NC, círculo, tendência, divindade, DV, tipo quando exigido pela faixa, LoE/distância, audição nas variantes auditivas, plano/extraplanar, CD quando há banimento, RM) produz `status: "requires-adjudication"`, `mustNotSpendResources: true` e `phasePlan` vazio (zero rolagens antecipadas).
8. **Projeção sem vazamento (alvo desconhecido / Fog of War)**:
   - `projectDivineWordProposalForAudience` e `projectDivineWordResolutionForAudience` omitem completamente alvos não percebidos (`knownToCaster: false`) para jogadores (sem ID, nome, contagem ou existência) e redigem DV, tendência, faixa e RM de alvos com ficha não divulgada.

---

## 4. Exemplos Sintéticos (Sem Fichas Reais)

### Exemplo 1 — Clérigo sintético `NB` de divindade `NB` conjurando `dictum` (Lista Clérigo 7, NC 14)
- **Validação clerical**: `NB` não é oposto a `[Leal]` (neutralidade no eixo Ordem/Caos não é oposição) e divindade `NB` também não é oposta → conjuração **legal** pela lista `cleric: 7` (mas **bloqueada** se tentasse via `domain:law`, pois `domain:law` exige clérigo Leal).
- **Autoavaliação do conjurador (0 pés)**: sendo `NB` (não Leal), o próprio conjurador **não é autoexcluído**; se tiver 14 DV e NC 14, cai na faixa `eq-cl-band` e fica **Surdo** (`1d4` rodadas).
- **Aliado sintético `CN` a 15 pés (9 DV, humanoide, sem RM)**: sofre cumulativamente **Paralisado e Indefeso** (`1d10` min) + **Lento** (`2d4` rodadas) + **Surdo** (`1d4` rodadas).
- **Demônio sintético `CM` extraplanar a 30 pés (12 DV, RM 22, Plano Abissal, conjurador no Plano Material)**:
  - Fase 1: 1 teste de RM (`1d20 + 14 >= 22`).
  - Se passar RM: sofre **Lento** (`2d4` rodadas) + **Surdo** (`1d4` rodadas) sem save **E** faz Fase 2 **Vontade (-4)** contra CD 21 apenas para evitar banimento de 24h. Se passar na Vontade (-4), permanece no plano mas **continua Lento e Surdo**.

### Exemplo 2 — Alvo surdo extraplanar sob `holy-word` (NC 15, Plano Material)
- Criatura sintética `LM` extraplanar de 10 DV, surda (`isDeafened: true`), sem RM:
  - Pacote principal de DV (`Paralisado`, `Cego`, `Surdo`): **bloqueado por audição** (`holy-word` exige ouvir).
  - Banimento extraplanar: **aplicável** (independente de audição); exige teste de **Vontade (-4)**. Se falhar, é banida por 24h (`countsAsDeath: false`, `dropsLoot: false`).

---

## 5. Lacunas Reais para a Futura Integração R4-B (Coordenação Serial)

Nenhuma destas primitivas foi alterada ou simulada em R4-A; todas permanecem abertas para a futura fatia R4-B após estabilização de R1/R2/Forma Selvagem/P3:

1. **Modelo planar e estado de banimento**: `CombatState`/`Combatant` não possuem `currentPlaneId`, `homePlaneId`, `currentPlaneIsTransitive`, subtipo `extraplanar` estruturado nem estado de criatura banida com relógio de 24h separado de `dead`/loot/XP.
2. **Gate de alinhamento clerical/divindade/domínio no runtime**: `getLegalActions` e `build-character` ainda não bloqueiam conjuração de magias de descritor oposto à tendência do clérigo ou da divindade, nem validam `domain:inquisition` contra concessão explícita de campanha/GM.
3. **Cobertura completa de DV reais e tipos/subtipos**: `Combatant.hitDiceCount` é opcional em fichas/monstros existentes e nem todos os blocos de monstros expõem `subtypes` de tendência (`[Lawful]`/`[Chaotic]`/`[Good]`/`[Evil]`) e `incorporeal`/`mindless`/`sightless` de forma uniforme.
4. **Geometria de Dispersão (`spread`) contornando esquinas**: o motor precisa de cálculo de distância de dispersão (path-spread 40 pés) distinto de LoS/explosão linear e garantindo inclusão de aliados e do próprio conjurador.
5. **Orquestração P3 interativa multifase + idempotência**: integrar `phase1SpellResistance` → `phase2BanishmentWillSaves` → `phase3VariableRolls` com consumo atômico único de slot, sem pré-rolagem quando houver adjudicação.
6. **Primitivas de efeitos ainda ausentes ou parciais**:
   - `weakened` (`blasphemy`): penalidade temporária `-2d6 FOR` por `2d4` rodadas + tratamento de `FOR 0` (indefeso).
   - `confused` (`word-of-chaos`): tabela comportamental por rodada da magia `confusion` (1d10 min).
   - `slowed` (`dictum`): duração variável `2d4` rodadas + contramágica/dissipação com `haste`.
   - Condições cronometradas variáveis em minutos (`1d10` minutos = `10..100` rodadas / `60..600` s) em `ActiveEffect` / relógio de turno.
7. **Correções de catálogo pendentes (fora do escopo R4-A)**: `spells.json` precisa futuramente corrigir `targeting.radiusFeet: 40` em `word-of-chaos` e `savingThrow` condicional nas 4 entradas (somente quando a pipeline do compêndio for tocada em fatia apropriada).
8. **Projeção Fog of War / Mesa + PG 2 contas + Chrome QA**: acoplar `projectDivineWord*ForAudience` na projeção de servidor, testar CAS/retry em Postgres descartável e validar fluxo completo antes de qualquer promoção de selo.

## 6. Revisão independente (contrato puro, sem GO de runtime)

- A RM própria nunca se aplica à própria magia (SRD Spell Resistance); a identidade e os dados do autoalvo vêm exclusivamente do snapshot canônico do conjurador, mesmo que uma entrada redundante tente contradizê-los. O alvo externo não pode obter privilégio de autoalvo por rótulo.
- Surdez de conjurador com componente V exige checagem de falha verbal de 20%; sem fase autoritativa de recurso/rolagem, fica em adjudicação antes de gastar. Estado não confirmado também exige adjudicação. Não se sorteia na projeção e não se presume sucesso.
- A Vontade de banimento precisa de bônus real congelado no plano. Não aceitar override no resultado do dado. Fingerprint verificado antes da resolução detecta drift da proposta: é verificação de consistência, **não** credencial/assinatura ou autorização de cliente. Runtime R4-B deverá construir, guardar e autenticar o plano e outcomes no host, sem expor propostas brutas, receber dados apenas via P3 e fazer CAS/idempotência.
- Status agregado, quantidade e progresso de alvos ocultos não são expostos. Percepção ausente é desconhecida. Observador precisa de mapa de percepção próprio, nunca o do conjurador; se ausente, zero alvos. Propostas de jogador mostram rótulos/dados conhecidos, status constante host-managed. Resolução pura é ainda não aplicada: para jogadores permanece host-managed, sem efeitos/alvos confirmados; somente projeção do estado comprometido em R4-B poderá mostrar observações reais. Isso impede diferenças pré-settlement decorrentes de um alvo oculto que causa adjudicação.
- Testes de regressão cobrem identidade/auto-RM, equivalência com e sem alvo oculto, observador, falha V, bônus de Vontade congelado, adulteração de proposta e override rejeitado. Nada foi registrado no motor.
