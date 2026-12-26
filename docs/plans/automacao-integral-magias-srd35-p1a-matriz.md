# Matriz Honesta de Cobertura — Lote P1A (14 Magias Ramza & Summit)

- **Baseline P0 (imutável):** `7583efa` (`feat/spell-automation-p0-2612`)
- **Branch P1A:** `feat/spell-automation-p1a-2612`
- **Contrato de runtime:** `spell-runtime-p1a-v1` (`lib/rules/spells/runtime-contract.ts`, `lib/rules/spells/coverage-matrix.ts`)
- **Fonte canônica verificada:** `lib/data/compendium/generated/spells.json` (SRD 3.5 local fixado `c7f30a0ce11a579f75456746f278a4c75f67b4c1`) + errata oficial PHB 3.5 (02/06/2006) documentada explicitamente quando aplicável (`righteous-might`, consistente com `divine-favor`).
- **Gate de integração:** Pele Rochosa e Escudo no Outro ficam não executáveis em todas as superfícies até validação/consumo de componentes/focos. Os efeitos permanecem implementados e testados isoladamente, sem opção de conjuração gratuita. Passos Longos considera bônus de velocidade já incorporado pelo equipamento na ficha real.

**Política de selos (badge honesty):** **Nenhuma das 14 magias P1A foi promovida para `automated` ou `partial` no compêndio (`spells.json`)** apenas por possuir execução no motor. Todas permanecem honestamente rotuladas `reference` até homologação integral das lacunas residuais listadas abaixo.

## 1. Totais Acumulados (P0 + P1A)

| Indicador | P0 (`7583efa`) | + P1A | Total Atual |
|---|---:|---:|---:|
| Registros auditados na matriz | 80 | +14 | **94** |
| Registros com rota no runtime (`SPELLS`) | 75 | +14 | **89** (87 conjuráveis: 2 bloqueados por recurso obrigatório) |
| `SPELL_EFFECTS` declarativos | 69 | +14 | **83** |
| Selo `automated` no compêndio (`spells.json`) | 61 | 0 | **61** |
| Selo `partial` no compêndio (`spells.json`) | 5 | 0 | **5** |
| Selo `reference` no compêndio com rota runtime | 9 | +14 | **23** |
| Pré-buffs divinos homologados em exploração (`scene_cast_buff`) | 17 | +11 | **28** |

## 2. Matriz Honesta dos 14 IDs do Lote P1A

| # | ID Canônico | Alcance SRD 3.5 | Duração | Metamagia (Estender / Persistente) | Pré-buff Exploração | Selo Catálogo | Cobertura Runtime Verificada | Lacunas / Decisões Documentadas |
|---:|---|---|---|---|---|---|---|---|
| 1 | `magic-weapon` | Toque (1,5 m) | 1 min/NC | Estender ✅ · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | +1 melhoria em arma manufaturada escolhida (ou golpe desarmado de Monge), supera RD/mágico, não acumula com melhoria nem obra-prima (+1 ataque) | Arma solta no chão; promoção de badge pendente |
| 2 | `magic-weapon-greater` | Curto (`25 + 5×⌊NC/2⌋`) | 1 hora/NC | Estender ✅ · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | +1/4 NC (máx. +5, exige NC 4+) em arma manufaturada/Monge, supera RD/mágico, alcance variável | Lote de 50 projéteis individuais com perda ao disparar; promoção pendente |
| 3 | `magic-fang` | Toque (1,5 m) | 1 min/NC | Estender ✅ · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | +1 melhoria em arma natural escolhida de criatura viva (Forma Selvagem, Metamorfose e Dino/Companheiro), supera RD/mágico | Interação com *Permanency*; promoção pendente |
| 4 | `magic-fang-greater` | Curto (`25 + 5×⌊NC/2⌋`) | 1 hora/NC | Estender ✅ · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | +1/4 NC (máx. +5) em 1 arma natural OU +1 em todas as armas naturais (qualquer NC), incl. Forma Selvagem e Dino | Interação com *Permanency*; promoção pendente |
| 5 | `righteous-might` | Pessoal (0 m) | 1 rodada/NC | Estender ✅ · Persistente ✅ (DMM 7) | ❌ (restrita a combate) | `reference` | Errata PHB 3.5 (02/06/2006, p. 273): +1 tamanho (espaço/alcance/dado de arma sem teletransporte se contido), +4 FOR/+2 CON (tamanho, acumula com melhoria), +2 AN (melhoria), RD 3/6/9 mal/bem, reversão limpa | Teste de Força para romper recinto; pré-buff fora de combate; decisão editorial SRD pré-errata (+8/+4/+4, RD 5/10/15) vs errata PHB 3.5 |
| 6 | `protection-from-evil` | Toque (1,5 m) | 1 min/NC | Estender ✅ · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | Alvo único (sem aura 3 m), +2 deflexão e +2 resistência vs Malignos sem acumular com Círculo Mágico/Anel/Manto, descritor `[Bem]` | Barreira contra contato corporal de invocados (depende P3B); controle mental contínuo completo (depende P2) |
| 7 | `resist-energy` | Toque (1,5 m) | 10 min/NC | Estender ✅ · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | Resistência 10/20 (NC 7)/30 (NC 11+) nos 5 tipos, múltiplas energias simultâneas, sobrepõe sem somar, respeita Proteção contra Energia antes | Proteção ambiental específica de equipamento solto fica ao Mestre |
| 8 | `protection-from-energy` | Toque (1,5 m) | 10 min/NC ou descarga | Estender ✅ (tempo ×2, teto inalterado) · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | Absorve 12×NC (máx. 120) nos 5 tipos antes de Resistir a Energia, descarga automática ao zerar, saldo persistido em `HeroVitals` | Homologação completa de superfícies antes de promover badge |
| 9 | `stoneskin` | Toque (1,5 m) | 10 min/NC ou descarga | Estender ✅ (tempo ×2, teto inalterado) · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | RD 10/adamante com reserva 10×NC (máx. 150), não soma com outra RD superior, não drena contra adamante, descarga automática | Consumo automático do componente material (250 PO pó de diamante) não é debitado do inventário |
| 10 | `longstrider` | Pessoal (0 m) | 1 hora/NC | Estender ✅ · Persistente ✅ (DMM 7) | ✅ (`scene_cast_buff`) | `reference` | +3 m (+10 pés) melhoria estritamente terrestre (nunca acelera voo/escalada), não acumula com melhoria de velocidade | Propagação automática de `equipmentSpeedBonus` em `build-character.ts` coordenada após merge do loadout paralelo |
| 11 | `shield-other` | Curto (`25 + 5×⌊NC/2⌋`) | 1 hora/NC | Estender ✅ · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | Exige outro aliado voluntário (rejeita si mesmo), +1 deflexão/+1 resistência sem acumular, divide dano de PV enquanto vivo e no alcance Curto, encerra ao sair do alcance ou morrer | Par de anéis de platina (50 PO cada, Foco) não é verificado automaticamente no inventário |
| 12 | `death-ward` | Toque (1,5 m) | 1 min/NC | Estender ✅ · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | Alvo vivo, imunidade a efeitos/magias de morte, dreno de energia e energia negativa (incl. `inflict-*`), preserva níveis negativos prévios | Cobertura integral de dreno de níveis de monstros/P4 antes de promover badge |
| 13 | `freedom-of-movement` | Pessoal ou Toque (1,5 m) | 10 min/NC | Estender ✅ · Persistente ❌ (conservador) | ✅ (`scene_cast_buff`) | `reference` | Alvo próprio ou aliado tocado, ignora/suprime paralisia, enredamento, lentidão e terreno difícil, sucesso automático para resistir e escapar de agarrar/imobilizar | Combate subaquático fica ao Mestre; Persistente bloqueada conservadoramente por alcance Pessoal-ou-Toque |
| 14 | `spell-immunity` | Toque (1,5 m) | 10 min/NC | Estender ✅ · Persistente ❌ | ✅ (`scene_cast_buff`) | `reference` | Até `⌊NC/4⌋` magias especificadas (≤ 4º círculo e RM: Sim), RM imbatível, máx. 1 ativa (substitui anterior), rejeita círculo 5+ e RM: Não | Habilidades similares a magia de itens/monstros sem ID canônico de magia ficam ao Mestre |

## 3. Evidências de Teste do Lote P1A

- Regras, combinações, stacking, Dino/Wild Shape, metamagia, Fog, Ficha Viva e UI: `lib/rules/spells/p1a-ramza-summit.test.tsx`
- Persistência em PostgreSQL descartável (Arena Online/Sandbox, Mesa GM combate, `scene_cast_buff` exploração, `HeroVitals` com reservas decrescentes, descanso longo e isolamento): `lib/server/gm-campaign/p1a-spells-db.test.ts`
- Regressão P0 preservada: `lib/rules/spells/p0-runtime-contract.test.tsx`, `lib/server/gm-campaign/p0-spells-db.test.ts`, `lib/data/compendium/compendium.test.ts`
