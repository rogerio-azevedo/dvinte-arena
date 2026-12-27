# Automação integral das magias D&D 3.5 — auditoria e plano macro

**Estado:** plano macro ativo; P0, P1A, P1B entregues e P2 homologado para integração/publicação. P3–P6 pendentes. Baseline histórica da auditoria: `375344b3b393a1c424e075aa7c974552f943bd26` (26/12/2026), conferido com MCP produção às 14h20 Cuiabá. Escopo: catálogo de magias, conjuração e resolução no motor único. Nenhuma ficha real, banco de produção, asset ou regra executável foi modificada.

## 1. Diagnóstico: Rogério está certo

| Status exibido no compêndio | Registros | % |
|---|---:|---:|
| Automático | 61 | 9,9% |
| Parcial | 5 | 0,8% |
| Manual | 0 | 0% |
| Consulta | 549 | 89,3% |
| Total | 615 | 100% |

**554/615 (90,1%) ainda não estão etiquetados como integralmente automatizados.** Nem os 61 automáticos devem ser interpretados como homologados em todos os modos e em todas as situações. Os 2.612 registros e 422 automáticos do manifest se referem ao compêndio inteiro, não apenas a magias (também 136 parciais, 59 manuais e 1.995 consulta).

- Inventário nominal completo, com **615 IDs únicos**, lista/círculo, fonte, rota executável, metadados, status, lote e resultado de sondagem: [CSV auditado](./automacao-integral-magias-srd35-inventario.csv) (UTF-8, separador ponto e vírgula; SHA-256 `9491a79db048af600d26d245c6aa4e5a841e68a1469aefad3c643c93b31cf459`).
- 608 registros core e 7 suplementos marcados como variante DVinte (Anyspell/Greater Anyspell, Luminous Armor Greater, Recitation, Righteous Wrath of the Faithful, Spikes, Lesser Mass Vigor). Verificar fonte/edição/licença e regra de cada suplemento; não misturar D&D 3.0/5e nem convertê-los implicitamente em SRD.
- Três verbetes não são magias jogáveis: `greater-spell-name`, `lesser-spell-name`, `mass-spell-name`. Preservar IDs e links até migração deliberada. Denominador futuro de magias jogáveis: **612**, das quais **551** não etiquetadas como automação integral.
- Índice e shard coincidem integralmente por ID, suporte e modos. Os badges atuais são declarações de catálogo, não certificados de execução.

### 1.1 Cruzamento catálogo/motor

| Rota encontrada no código | Total | Auto | Parcial | Consulta |
|---|---:|---:|---:|---:|
| Registro `SPELL_EFFECTS` | 69 | 61 | 5 | 3 |
| Caminho especial de visão | 5 | 0 | 0 | 5 |
| Caminho especial de metamorfose | 1 | 0 | 0 | 1 |
| Preparação ritual Anyspell | 2 | 0 | 0 | 2 |
| Consulta sem registro genérico de execução | 535 | 0 | 0 | 535 |
| Verbete não jogável | 3 | 0 | 0 | 3 |
| **Total** | **615** | **61** | **5** | **549** |

`SPELLS` contém 75 IDs únicos, todos no catálogo. Os 69 efeitos tipados são 28 buffs, 13 raio/toque, 10 controle, 8 dano de área, 6 cura, 2 limpeza, 1 dispel e 1 mísseis mágicos. Os seis caminhos adicionais são cinco de visão e Polymorph. Dos 549 consulta, nove possuem uma rota no motor: **Antimagic Field, Darkness, Darkvision, Daylight, Feather Fall, Fly, Light, Polymorph, See Invisibility**. Ainda não promovê-los por mera existência. Os cinco parciais são Fireball, Greater Luminous Armor, Magic Circle Against Evil, Magic Vestment e Spikes. Anyspell/Greater Anyspell não são duas magias de combate genéricas adicionais: têm fluxo especial de preparação arcana.

**Sondagem sintética executada em todos os 75 registros**: personagem sintético nível 20, atributo de conjuração 20, uma ocorrência preparada no círculo/lista canônicos, mapa 12×12, aliado ferido adjacente, inimigo humanoide sem ameaça, bastão de madeira, seed 327; `combatantFromBuild → startCombat → getLegalActions → applyAction`. Registrados menu legal, ocorrência executável, débito exato/legado e eventos.

- 70 ações inicialmente aceitas; 68 gastaram exatamente a ocorrência preparada.
- Light e Polymorph aceitos **somente por carga agregada legada**, ocorrência exata não executável e não gasta.
- Darkvision, Darkness, Daylight, See Invisibility: nenhuma ação legal na fixture, embora haja código especial.
- Spikes inicialmente oferecido num aliado sem arma válida e rejeitado corretamente pelo executor. Em reteste sobre o próprio conjurador com bastão válido, execução e débito exato confirmados.
- Resultado corrigido: **69/75 com débito exato em pelo menos um cenário básico**, dois via legado e quatro bloqueados. Isso é auditoria de presença, não certificação da regra: aceitar uma ação com resistência/erro de ataque não garante efeito, e a fixture não cobre todas as relações/tipos de alvo/níveis. Sem homologia browser/DB nesta auditoria. O CSV registra o primeiro ensaio; o reteste de Spikes está explicitado aqui.

### 1.2 Distribuição real

Por escola (auto/parcial/consulta; manual zero em todas):

| Escola | Total | A | P | C |
|---|---:|---:|---:|---:|
| Abjuração | 74 | 5 | 2 | 67 |
| Conjuração | 104 | 13 | 0 | 91 |
| Adivinhação | 50 | 0 | 0 | 50 |
| Encantamento | 61 | 9 | 0 | 52 |
| Evocação | 81 | 13 | 1 | 67 |
| Ilusão | 47 | 1 | 0 | 46 |
| Necromancia | 61 | 10 | 0 | 51 |
| Transmutação | 129 | 10 | 2 | 117 |
| Universal | 5 | 0 | 0 | 5 |
| Any (verbetes) | 3 | 0 | 0 | 3 |

Por menor círculo listado de cada ID (cada registro contado uma única vez; não equivale ao círculo de conjuração de toda classe):

| Círculo | Total | A | P | C |
|---|---:|---:|---:|---:|
| 0 | 28 | 7 | 0 | 21 |
| 1 | 87 | 17 | 0 | 70 |
| 2 | 90 | 16 | 0 | 74 |
| 3 | 82 | 12 | 4 | 66 |
| 4 | 69 | 5 | 1 | 63 |
| 5 | 65 | 2 | 0 | 63 |
| 6 | 65 | 2 | 0 | 63 |
| 7 | 52 | 0 | 0 | 52 |
| 8 | 43 | 0 | 0 | 43 |
| 9 | 31 | 0 | 0 | 31 |
| Sem lista | 3 | 0 | 0 | 3 |

Por lista: sobreposição intencional (uma magia pode estar em várias classes/círculos). A/P/C são os status **do registro**, não cobertura confirmada da classe. Sequência dos círculos 0–9:

| Lista | Total | Círculos 0→9 | A/P/C |
|---|---:|---|---|
| Clérigo | 236 | 12/31/32/36/25/28/26/18/17/11 | 32/4/200 |
| Druida | 172 | 13/20/26/24/18/19/18/13/11/10 | 18/2/152 |
| Feiticeiro | 375 | 19/42/50/45/40/43/42/35/35/24 | 35/2/338 |
| Mago | 378 | 19/42/50/45/42/43/43/35/35/24 | 35/3/340 |
| Bardo | 164 | 16/26/35/30/21/16/20/0/0/0 | 20/0/144 |
| Paladino | 46 | 0/16/9/11/10/0/0/0/0/0 | 12/2/32 |
| Ranger | 52 | 0/19/12/13/8/0/0/0/0/0 | 9/1/42 |
| Assassino | 30 | 0/7/9/6/8/0/0/0/0/0 | 3/0/27 |
| Blackguard | 24 | 0/6/8/5/5/0/0/0/0/0 | 11/0/13 |
| Domínio Cura | 9 | 0/1/1/1/1/1/1/1/1/1 | 5/0/4 |
| Domínio Força | 9 | idem | 1/1/7 |
| Domínio Sol | 9 | idem | 1/0/8 |
| Domínio Inquisição | 9 | idem | 0/0/9 |
| Domínio Magia | 9 | idem | 1/0/8 |
| Domínio Spell | 9 | idem | 1/0/8 |

As demais listas de domínios estão no JSON de círculos por lista no CSV. Não inferir que Anyspell pertence ao domínio Magia somente pelo nome; validar lista de origem e eventuais permissões específicas.

## 2. O verdadeiro gargalo: contrato fragmentado

Evidência em `lib/data/compendium/generated/{spells,index,manifest}.json`, `scripts/compendium/parsers/spells.ts`, `lib/data/compendium/adapters.ts`, `lib/data/compendium/{query,aliases}.ts`, `lib/rules/spells/`, `lib/game/engine.ts` e construtores de combate:

1. Múltiplas fontes de verdade: subset legado, registro SPELL_EFFECTS, exceções de visão/metamorfose e critérios de executabilidade/Anyspell divergem. O catálogo contém effectRef/legacyCombat em 66 IDs, não prova de resolução. O filtro da UI usa support/supportedModes estáticos. Alias de busca não é identidade de cast: getSpell usa ID exato; 862 aliases no catálogo. Resolver namespaces (ex. perícia heal vs spell-heal), manter IDs de ocorrências e nunca duplicar slot ao traduzir.
2. Os 615 têm campos de componentes, tempo, alcance, alvo, duração, resistência e RM, mas parser possui defaults (ação padrão, especial, veja texto, sem save/RM). **Presença não é precisão.** 482 marcam ação padrão; 133 outros tempos. Exigir origem, campo verificado, desconhecido explícito e regra de nível.
3. Alcance: 157 toque, 153 curto, 87 médio, 73 fixo, 59 pessoal, 42 especial, 38 longo, 6 ilimitado. Pelo menos 23 registrados no runtime têm alcance variável por NC, mas SpellDef legado tem rangeFeet estático. Alvo: 328 target, 133 effect, 105 area, 49 self.
4. Resistências: 287 sem teste, 217 Vontade, 51 Fortitude, 34 especial, 26 Reflexos. Efeitos: 135 anula, 95 harmless, 34 especial, 24 metade, 23 parcial, 17 desacreditar, 287 nenhum. RM aplica em 335 e não aplica em 280. Imunidades (tipo, descritor, energia, condição) não são equivalentes a RM.
5. Duração: 157 minutos, 141 instantâneas, 113 rodadas, 73 horas, 50 especial, 30 concentração, 30 permanente, 21 dias. Permanente não é instantânea nem 24h persistente. Componentes V610/S572/M210/DF196/F74/XP10. Não ignorar custo, silêncio, mãos, foco, defensiva ou interrupção por conveniência.
6. Adaptador legado simplifica classe/nível/alcance/targeting; listas completas já existem no catálogo, mas as capacidades de seleção/executor não são iguais. A fallback de spellCharges/spendSpell pode gastar carga agregada quando a ocorrência exata não é executável. Não ampliar fallback; um cast cujo efeito não existe deve ser indisponível antes de gasto.
7. Mesmo os automáticos têm casos a homologar: cura genérica de energia positiva versus morto-vivo/construto (conversão espontânea H4 já protege alvos vivos), distribuição de projéteis de Magic Missile, área/linha de efeito e aliados, concentração, nível efetivo da classe, buffs em equipamento e transformação. Não rebaixar tudo cegamente; corrigir e registrar o escopo real.

## 3. Arquitetura proposta — um motor, contratos verificáveis

Criar registro versionado de especificações executáveis **derivado do ID canônico**. Não duplicar descrições em código nem escrever 600 handlers independentes. `SpellRuntimeSpec` conceitual (nome a validar em implementação):

- **Identidade e fonte:** spellId/kind, versão de regra, fonte e seção/edição, revisão dos campos normalizados; status por caso e por modo.
- **Origem:** lista/classe/domínio, círculo nativo/slot consumido, efetivo NC, atributo/CD/cap, progressão multiclasse, fonte arcana/divina/SLA; ocorrência preparada ou repertório + slot, conversão espontânea permitida, Anyspell com identidade arcana. Custo de recursos exato, incl. componentes materiais/XP/foco, DMM no mesmo pool Expulsar/Repreender; não duplicar Nightstick. Validação server-side.
- **Conjuração:** tempo (ação padrão, rodada completa, uma rodada finalizada no turno seguinte, rápida/imediata, minutos/ritual), mão, V/S/M/F/DF, impedimentos/silêncio, ataque de oportunidade, defensiva/interrupção/concentração, custo e momento da consumação, idempotência. Ataque falho ou resistência após cast legítimo consome; comando impossível/falsificado não consome.
- **Geometria e alvos:** criatura/objeto/arma/local/ponto/área; filtros de tipo/DV/tamanho/consentimento, alvo múltiplo, alvo amigável/hostil; alcance/NC, altitude, linha de visão/efeito, cobertura, área em cone/linha/esfera/emanação/dispersão, propagação; toque corpo a corpo e toque à distância, CA de toque (ignora armadura, escudo e natural, não Destreza etc.), carga de toque e dissipação. Não usar automaticamente CA normal.
- **Resolução:** teste de ataque/CD e resistências, RM com teste de NC, imunidades/descritivos, graus de efeito/sucesso parcial/metade, dano crítico apenas quando permitido; ordem de modificadores e prevenção de duplicidades.
- **Efeitos declarativos:** operações reutilizáveis `damage, heal, bonus, condition, dispel, cleanse, zone, light, vision, move, transform, summon, utility, adjudication`; combináveis, mas com parâmetros explícitos, não interpreter arbitrário de texto nem IA livre alterando ficha.
- **Tempo e persistência:** relógio canônico de rodada/cena, concentração, descarga/expiração, condições/death, supressão por antimagia, dispel, stacking tipado por fonte, modificadores em Ficha Viva; snapshot/replay versionado, transferência de buffs legítimos entre encontros, descanso com saldo correto. Persistente = 24h apenas elegível (não toque/instantânea/concentração/descarga); Estender dobra apenas elegível e custo +1; DMM Persistente 7 tentativas, DMM Estender 2, seleção explícita, sem combinação arbitrária. Aproveitar H4/fluxo já entregue.
- **Árbitro humano:** quando o texto depende da narrativa ou escolha não codificável, preparar solicitação clara ao GM, efeito parametrizado/auditado, custo validado. Decisão humana não deve ser escondida no badge automático.

Um compilador/validador de spec produz preflight de `getLegalActions`, plano de resolução e eventos canônicos para `applyAction`; mesmas regras e RNG determinístico, apresentação desacoplada. Proteger contra fontes incompatíveis com o modo e alvos não percebidos. Engine nunca aceita ID consultivo sem caminho efetivo. Sem segunda engine no MCP/AI/cliente; sem executar regra inferida por LLM de texto em produção.

### 3.1 Matriz por superfície e critérios de habilitação

| Superfície | Rota observada | Gate próprio |
|---|---|---|
| Arena Local | ArenaClient → arena-session → applyAction | UX selecionar fonte/alvo real, efeito imediato quando aplicável, log/dados, nenhum XP/loot persistido |
| Arena online / Sandbox / Lobby | API arena/[id]/action e snapshot autoritativo | dois clientes, versão, ação única/retry, exact slot, persistência isolada, owner |
| História solo/co-op | campaign rules + vision/resolveCampaignActionWithFogBump | persistência por herói, fog, authority/round/member; não habilitar DMM/conversão/turning por flag ampla |
| Mesa GM em combate | server/gm-campaign/store combat_action + engine | GM, dono, delegação, revision, HeroVitals, controle de fog, efeito e saldo round-trip DB |
| Mesa GM em exploração/pré-buff | scene_cast_buff | whitelist existente de 17 buffs divinos preparados, não generalizar; relógio e slot, autorização/alvo/consentimento; Vigor fora de combate requer ticks |
| MCP Copiloto | session-delegation e regras canônicas | ação legal por ator percebido, origem exata no schema, GM versus jogador, sem vazamento; não expor decisão não suportada |
| Forja/Ficha/Grimório | catálogo + preparação/consumo | seleção por lista/círculo/origem, descrição e aviso; disponível para aprender ≠ lançável no combate |

Hoje existe rota compartilhada, não comprovação de cada ID por superfície. Proposta de matriz de evidência por ID/lista/modo/caso: `rulesReviewed, executable, tests, e2e, persistence, limitations, releaseSha`. Separar badge "Consulta", "Manual com GM", "Parcial — motivo", "Automático neste modo" de "preparável". Automático integral somente quando todos os casos no escopo e modos anunciados passaram; badge gerado pela matriz e nunca apenas por declaração manual. A matriz deve carregar versão e provas rastreáveis; filtros claros no compêndio, grimório e ActionBar.

## 4. Ordem de entrega: famílias, não 600 implementações isoladas

O CSV aloca **cada um dos 615** num lote macro, sem duplicar IDs. O tamanho final de cada release é 10–20 magias (ou menor se dependência complexa), de preferência família completa; todos os lotes têm gates. Prioridade baseada nas classes conhecidas e mecânicas solicitadas, não afirmação de que jogadores selecionaram estas magias. O CSV permanece como fotografia histórica da auditoria; a evolução executável é documentada nas matrizes de cada lote.

| Onda | Nº registros | Objetivo |
|---|---:|---|
| [P0](automacao-integral-magias-srd35-p0-matriz.md) | 80 | Entregue; 75 runtime + 2 preparo especial + 3 verbetes; regressões |
| [P1A](automacao-integral-magias-srd35-p1a-matriz.md) | 14 | Entregue; armas, buffs e proteções |
| [P1B](automacao-integral-magias-srd35-p1b-matriz.md) | 14 | Entregue; cura, restauração, dissipação e resistência |
| [P2](automacao-integral-magias-srd35-p2-matriz.md) | 17 | Homologado; 16 conjuráveis, 1 custo bloqueado; percepção, ocultação, controle e defesa ilusória |
| P3 | 13 | formas, terreno e mobilidade do druida |
| P3B | 18 | famílias de invocação |
| P4 | 17 | magia avançada de Valandil/controle arcano |
| P5 | 16 | utilidade, ritual e decisão narrativa |
| P6 | 426 | fila residual auditada, classificar/priorizar por família, classe, círculo e demanda |
| **Total** | **615** | não contar verbetes como automação |

**P0 — primeiro, tornar o que já existe confiável.** Quatro a seis sublotes ~15 IDs: inventário/proveniência/aliases; débito exato Light/Polymorph e quatro de visão atualmente sem ação normal; homologar Fly/Feather Fall/Antimagic Field (sem promover por existência); corrigir elegibilidade de Spikes; separar preparação Anyspell e três verbetes; homologar 66 etiquetas prévias por família. Casos de cura contra tipos corretos, mísseis e alcance variável, testes e componentes. Entregar matriz e UI honesta antes de crescer. Não alterar ficha real de Ramza.

**P1A — Ramza/Summit: buffs e armas.** Magic Weapon e Greater, Magic Fang e Greater, Righteous Might, Protection from Evil, Resist Energy, Protection from Energy, Stoneskin, Longstrider, Shield Other, Death Ward, Freedom of Movement, Spell Immunity. Arma Mágica deve modificar *arma elegível escolhida*, bônus enhancement não soma outro enhancement; maior escala NC e duração conforme regra. Integrar arma natural, token/alcance e Ficha Viva; gasto real; permitir pré-buff só com contrato seguro. Preservar Favor/Poder Divino, Recitation, Righteous Wrath e implementação H4.

**P1B — cura e dispel.** Quatro Cure mass, Mass Heal, Lesser/normal/Greater Restoration, Remove Paralysis, Remove Blindness/Deafness, Remove Disease, Break Enchantment, Greater Dispel Magic, Spell Resistance. Verificar alvos vivos e morto-vivo, energia negativa, áreas de massa, escolhas de efeito a dissipar, condições permanentes versus duração, recursos e componentes caros. Cura instantânea não espera fim do turno. Testar slots preparados/domínio/espontâneo conforme regra.

**P2 — Cloud of War e IA.** Invisibility, Greater Invisibility, True Seeing, Glitterdust, Blindness/Deafness, Silence, Obscuring Mist, Fog Cloud, Solid Fog, Sleet Storm, Mirror Image, Blur, Displacement, Blink, Hold Monster, Charm Person, Dominate Person. Percepção por ator, movimento/efeito sem revelar ocultos, cobertura, saves repetidos, controle sem sequestro de personagem fora da autorização. Baltazar se beneficia de primitivas toque/RM, descritores e alcance; Eldritch Blast/invocações de Bruxo são trilha separada de magia SRD e não entram nos 615.

**P3 — Summit e interações táticas.** Animal Growth, Alter Self, Animal Shapes, Shapechange, Polymorph Any Object, Call Lightning, Call Lightning Storm, Flaming Sphere, Wall of Fire, Air Walk, Water Breathing, Water Walk, Control Winds. Troca de tipo/forma, tamanho/ocupação/alcance, ataques reais, PV e remoção de efeito, limites da forma e equipamento; Animal Growth não é bônus genérico para druida: validar tipo Animal, inclusive Dino e tipo efetivo de alvo transformado, footprint e modificadores; não criar teletransporte por aumento de tamanho. Efeitos persistentes de zona/ação posterior, ambiente e altura.
**P3B:** Summon Monster I–IX e Summon Nature's Ally I–IX (18). Escolhas de criaturas válidas, casting time, posição/alcance, iniciativa/controle/ordem e duração; remover invocação no fim sem recompensa, sem confundir com companheiro permanente. Dependência explícita do bestiário e automação de ataques; não trocar assets.

**P4 — Valandil, círculos altos.** Enervation, Ray of Exhaustion, Disintegrate, Waves of Fatigue e Exhaustion, Wall of Force e Stone, Acid Fog, Forcecage, Maze, Dimensional Anchor, Dimension Door, Spell Turning, Globe of Invulnerability normal/lesser, Banishment, Dismissal. Dano/níveis negativos versus imunidade e saves, controle espacial e bloqueio de viagem, lógica de força e zonas, redirecionamento mágico sem loops. Feiticeiro espontâneo, círculo do repertório, metamagia e tempo adequado; evitar criar possibilidade de conjuração de magia não conhecida.

**P5 — exploração, ritual e árbitro.** Detect Magic, Detect Thoughts, Scrying normal/greater, Divination, Commune, Speak with Dead, Teleport normal/greater, Time Stop, Wish, Miracle, Gate, Raise Dead, Resurrection, True Resurrection. Implementar o determinístico (custo, requisitos, tempos, alvos, efeitos definidos); para perguntas narrativas, consequências no mundo, escolha de destino e desejo arbitrário, usar decisão explícita GM e log. Time Stop: sem dar turnos ofensivos ilegais contra outros; os efeitos que persistirem após retomada do tempo devem seguir regra, não aplicar dano imediato aos congelados. Não prometer autonomia total nem inferir segredos por IA.

**P6 — 426 remanescentes.** Partir do CSV e dividir por dano/energia/raios, buffs por stat/equipamento, efeitos por rodada, limpeza/condições, controle, zonas/ambiente, mobilidade, transformação/invocação e exploração. Em cada família agrupar por primitiva e casos de teste, priorizando cobertura útil de todos círculos 0–9 e listas menores. Não assumir que todas têm sentido na Arena. Marcar manual justificado e registrar caminho GM. 535 sem registro genérico equivalem nominalmente a 27–54 lotes de 10–20 antes da triagem; não é previsão de tempo, pois deve haver reúso de famílias e decisões manuais legítimas. Medir avanço real a cada checkpoint.

## 5. Gates de aceite por lote

1. **Fonte:** revisão do SRD 3.5 local fixado (commit c7f30a0ce11a579f75456746f278a4c75f67b4c1) e fontes explicitamente licenciadas/variantes; parâmetros verificados campo a campo, referência curta sem reproduzir livro suplementar. Regra ambígua vira bloqueio de promoção ou escolha documentada do GM, não flexibilização geral.
2. **Testes determinísticos por magia:** cenário válido, alcance/LOS/LoE/altura/aliados, alvo inválido, NC baixo/alto/limite, CD/RM/DR/imunidade e saves (todos resultados relevantes), stack e duração, reação/concentração e dispel/antimagia quando aplicável. Exact source por lista/círculo, duplicatas, slots vazios e tentativa forjada sem gasto. Eventos, RNG/replay e estado efetivo.
3. **Família:** propriedade/combinações e regressões com efeitos existentes, especialmente Favor/Poder Divino, DMM, cure instantânea, Anyspell arcano, formas/companion, ataques/voo/turning; sem raciocínio baseado no texto traduzido.
4. **UI real:** Forja/Grimório, Ficha Viva, botão da magia e alvo, slot consumido, dado/log, buff/debuff e duração imediatamente (quando instantânea). Desktop e mobile 390px. Mostrar razão de indisponibilidade. Não basta testar que aparece.
5. **Autoridade e persistência:** PostgreSQL descartável + rodada de arena online, Mesa GM e História se habilitada; dois clientes/retry/idempotência/concorrência; reabrir/reload, descanso, próximo encontro, expiração, derrota, rollback; comprovar Arena isolada de campanha. MCP apenas ação/autorização real suportada. Fog: negativos com alvos ocultos, erros genéricos (sem canal lateral), projeção e IA sem onisciência.
6. **Publicação:** TypeScript, lint, suíte completa, build, diff de schema compatível/replay versionado e checklist. Matriz por modo com prova (test path, snapshot/release SHA, data); somente então badge automático. Release pequeno e isolado via worktree/merge, sem sobrescrever tokens; atualizar inventário do lote com status real e dívida residual. Human pilot separado se ainda não possível.

**Definition of done:** 615 registros classificados/proveniência e IDs estáveis (612 jogáveis + 3 verbetes); 100% dos 612 possuem decisão explícita por superfície, com toda mecânica tática elegível automatizada ou limitação/manutenção humana de regra justificada; nenhuma magia "automática" apenas por descrição, handler existente ou aparência na ActionBar. Não prometer execução autônoma de escolhas de narrativa, segredos ou poderes arbitrários. KPIs distintos: registros verificados, chance de execução por fonte testada, automático/parcial/manual/consulta por modo, regressões, E2E homologado. Nenhuma pontuação inflada pela contagem total de compêndio.

## 6. Dependências, ordem paralela e segurança

- Reusar `compendio-srd-loja-grimorio.md` para origem/importação; `metamagia-divina-magia-persistente.md` e `subplano-metamagia-divina-persistente.md` para H4/recursos. Grimório V2, Ficha Viva, Anyspell e hotfix Polymorph arquivados são bases, não reabrir planos fechados.
- `cloud-of-war-visao-dinamica.md` e `exploracao-pericias-interacao.md`: P2/P5 (percepção e ações fora de combate).
- `ia-tatica-monstros-agarrar.md` e `testes-resistencias-e-opostos.md`: P1/P2/P4 (alvos, saves, imunidades, controle).
- `verticalidade-tatica.md` e voo já publicado: P3/P4 (alcance 3D, ocupação e paredes).
- `campanha-narrada-paridade.md`, `modo-campanha-mestre.md`, `neon-lobby-multiplayer.md`, `copiloto-mestre-mcp.md`: persistência, autorização, projeção e testes entre superfícies. Não liberar História/MCP automaticamente se a Arena passou.
- Separar worktrees por família e contrato comum: primeiro fixar spec/validador, depois squads independentes por família; alterações ao engine coordenadas, lembrete de que mudanças em ações compartilhadas podem conflitar. Migrations aditivas, capacidade explícita por modo/versão, replay antigo preservado, rollback sem reescrever fichas. Nada de alterar personagens reais para tornar testes verdes.
- A atualização de catálogo/etiqueta deve acompanhar a implementação homologada. Publicar em checkpoints após gates, sem tocar original do Ramza/Summit/Baltazar, nem assets nem XP/loot de campanha. Caso bug, desligar somente capacidade afetada mantendo descrição/identidade e dados.

## 7. Reprodução do diagnóstico

Baseline fixada acima. A trilha de dados é local, sem depender de uma busca externa: `lib/data/compendium/generated/spells.json` (array) e index/manifest. Exemplo de contagem:

```python
import json, collections
spells = json.load(open("lib/data/compendium/generated/spells.json"))
assert len(spells) == len({s["id"] for s in spells}) == 615
print(collections.Counter(s["support"] for s in spells))
print(collections.Counter(s["school"] for s in spells))
```

Cruzamento runtime: importar SPELLS e SPELL_EFFECTS no ambiente Node/tsx do projeto, comparar conjuntos de ID e não textos; classificar seis paths especiais e dois rituais de preparo separadamente. Executar fixture da seção 1.1, com alvo correto por magia e persistir provas/falhas. A presente auditoria executou somente smoke do reducer, **não uma nova certificação das superfícies que utilizam o motor**. CSV inclui o SHA base em cada linha e marcadores auditáveis; pode ser carregado numa planilha para priorizar pela lista/círculo, família, suporte e falha. Nas próximas ondas, versionar o gerador da matriz e testes de cobertura como fonte de regressão.

**Próximo passo:** priorizar P3 e seus gates para Summit, mantendo P3B–P6 ativos. P2 passou revisão independente (2.777 testes ativos, 16 PostgreSQL descartáveis, TypeScript, lint, build e Chrome desktop/mobile de duas contas). Não promover selos em razão apenas da existência de handlers; componentes caros e lacunas restantes continuam declarados nas matrizes. As fases R0/R1/R2 da frente de rolagens complementares são revisão separada e não foram encerradas por P2. Não criar um segundo motor de magia.
