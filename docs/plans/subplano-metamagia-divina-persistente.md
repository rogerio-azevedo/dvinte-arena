# Subplano — Metamagia Divina, Magia Persistente, Permanência, Anyspell Maior e Pré-buff Auditado

**Status atualizado em 26/12: COMPLEMENTO, não fila paralela.** Pool DMM, preparação normal/de domínio e pré-buffs P0, Anyspell/Anyspell Maior, Poder/Favor Divino, expulsão/repreensão/Expulsão Maior e conversão positiva limitada de cura têm checkpoints no [plano canônico](metamagia-divina-magia-persistente.md). Manter este subplano exclusivamente para Permanência com custo/NC/dissipação/auditoria, pré-buff Sandbox pelo motor legal e demais remanescentes, não duplicar entregas. [Anyspell arquivado](archive/anyspell-preparo-arcano.md).

**Status:** Diagnóstico registrado durante a Fatia C da Ficha Viva (nenhum efeito gratuito concedido; nenhuma ficha real modificada).
**Plano canônico da etapa seguinte:** [metamagia-divina-magia-persistente.md](metamagia-divina-magia-persistente.md) (criado em 25/12/2026 22h28 — cobre DMM Persistente 7 usos + slot normal + 24h, extensão Estender Magia e integração futura com `nightstick-catalogo.md`). O DTO de efeitos/duração da Ficha Viva (`ActiveEffect.metamagic`, `EffectiveDurationInfo.initialLabelPt`, `expiringSoon`, `expiresNextRound`, `isExtended`, `metamagicBadgePt`) já foi alinhado a esse plano para publicação serial sem retrabalho de contrato.
**Motivação:** Uso real de clérigos de nível médio/alto (como o arquétipo do Ramza: Clérigo / Inquisidor da Igreja / Servo Radiante de Pelor / Contemplativo) que combinam *Extend Spell* + *Persistent Spell* + *Divine Metamagic*, além de magias de longa duração, *Permanency* e *Greater Anyspell*.

---

## 1. Diagnóstico do Código Atual (base `2c78319` + Ficha Viva)

| Mecânica | Estado atual no repositório | Lacuna objetiva encontrada |
|---|---|---|
| **Talentos `extend-spell`, `persistent-spell`, `divine-metamagic`** | Declarados em `lib/data/srd/feats.ts` com `effect: "sheet"` (verificado por `lib/data/srd/srd.test.ts`). `CharacterBuild.divineMetamagicFeatId` existe e é exibido na ficha (`CharacterSheet.test.tsx`). | Não existem ações/modificadores no motor de combate (`lib/rules/combat/engine.ts`) nem na preparação de grimório (`lib/server/grimoire.ts`) para aplicar custo metamágico (+1 círculo / +6 círculos) ou pagar com usos de Expulsar/Fascinar Mortos-Vivos. |
| **Reserva diária de Expulsar Mortos-Vivos (`Turn Undead`)** | `summarizeBuild` (`lib/game/build-character.ts`) calcula `turnUndeadPerDay` e `greaterTurningPerDay` (incluindo `Extra Turning` cumulativo e Servo Radiante de Pelor). | `Combatant` e `HeroVitals` (`lib/rules/types.ts`) ainda **não** rastreiam `turnUndeadRemaining` / `greaterTurningRemaining`, impedindo debitar e auditar o gasto de tentativas (1 + ajuste metamágico = 7 usos para Persistente). |
| **Magia Persistente (`Persistent Spell`, 24h)** | A **Ficha Viva** já modela e exibe `durationKind: "hours-24"` e `isPersistentSpell: true` (`lib/rules/effect-duration.ts`, `lib/rules/effective-sheet.ts`), diferenciando rigorosamente **24 horas (86.400s / 14.400 rodadas)** de **Permanente** e decrementando 8h num descanso longo. | Falta o fluxo legal de conjuração/preparação que valida elegibilidade do alcance da magia, debita o slot e as 7 tentativas de Expulsão (via DMM) ou o slot +6 círculos, e grava o `ActiveEffect` auditado. |
| **Permanência (`Permanency`)** | Referenciada no texto do compêndio (`lib/data/compendium/generated/spells.json` — ex.: *Darkvision*, *Arcane Sight*, *Detect Magic*, *Comprehend Languages*, *See Invisibility*). A Ficha Viva já exibe `durationKind: "permanent"` (que sobrevive ao descanso e ao relógio, mas continua dissipável conforme NC). | `permanency` não consta em `SPELL_EFFECTS` (`lib/rules/spells/effects.ts`); não existe comando auditado de campanha/Mestre com tabela SRD de nível mínimo de conjurador, custo de XP e regra específica de dissipação (SRD 3.5 PHB p. 259: apenas conjurador de nível superior ao NC original pode dissipar efeitos permanentes no próprio conjurador). |
| **Anyspell / Anyspell Maior (`anyspell`, `anyspell-greater`)** | Entradas presentes em `lib/data/compendium/generated/spells.json` (Domínio da Magia / *Spell Domain*, *Forgotten Realms Campaign Setting* / *Spell Compendium*) e permitidas em preparação de domínio com aprovação do Mestre em `lib/server/grimoire.ts`. | Não há fluxo executável em `SPELL_EFFECTS` nem resolução de livro de magias arcano / preparação no slot de domínio (3º círculo para arcana até 2º; 6º círculo para arcana até 5º) com tempo de conjuração de 15 minutos e gasto do slot de domínio. |
| **Pré-buff fora de combate (campanha e treino)** | A Ficha Viva exibe fielmente buffs já ativos em `HeroVitals.activeEffects` (Mesa GM fora de combate e Hub de Campanha) e em `Combatant.activeEffects` (combate), **sem** jamais copiar ou inventar buffs gratuitos. | Falta um comando de sessão fora de combate (`cast_out_of_combat` / rotina matinal de buffs na Mesa GM) que debite slots preparados, componentes/usos de Expulsar Mortos-Vivos, registre evento no log de campanha e aplique os `ActiveEffect` reais em `gm_hero.vitals`. |

---

## 2. Regras, Fontes Oficiais e Erratas Obrigatórias

1. **Extend Spell (SRD 3.5 / PHB p. 94)**
   - Ajuste: **+1 círculo**. Dobra a duração de magias com duração mensurável (não se aplica a *Instantaneous*, *Concentration* ou *Permanent*).
2. **Persistent Spell (*Complete Arcane* p. 81 + Errata oficial CArc)**
   - Pré-requisito: `Extend Spell`.
   - Ajuste: **+6 círculos**.
   - **Restrição crítica da Errata de *Complete Arcane*:** somente magias de **alcance Pessoal (`Personal`) ou alcance fixo (`Fixed range`)** (ex.: *Divine Favor*, *Righteous Wrath of the Faithful* se fixo/pessoal conforme texto, *Mass Lesser Vigor* apenas se alvo/alcance fixo — **nunca** magias de alcance *Touch* como *Barkskin* / *Bull's Strength* / *Magic Vestment*, nem magias cujo alcance varia com NC como *Curto/Médio/Longo*, salvo uso explícito de *Reach Spell* + regra de mesa aprovada pelo Mestre).
   - **Duração:** exatamente **24 horas** (`86.400s` = `14.400` rodadas), **nunca permanente**. Dissipável normalmente por *Dispel Magic* / *Greater Dispel Magic*.
3. **Divine Metamagic (*Complete Divine* p. 80 + Errata oficial CDiv 2004)**
   - Pré-requisitos: capacidade de Expulsar ou Fascinar Mortos-Vivos + possuir o talento metamágico específico escolhido ao pegar o talento (`divineMetamagicFeatId`).
   - **Errata crítica de *Complete Divine* (2004):** aplica-se **apenas a magias divinas** (não funciona em magias arcanas nem em magias preparadas como arcanas fora de lista divina sem regra explícita).
   - **Custo por conjuração:** `1 + ajuste_de_círculo_do_talento` usos diários de Expulsar/Fascinar Mortos-Vivos (para *Persistent Spell* +6 → **7 tentativas** por magia persistida; para *Extend Spell* +1 → **2 tentativas**).
   - Não aumenta o círculo do slot nem o tempo de conjuração da magia divina.
   - Requer verificação estrita de saldo (`turnUndeadRemaining >= cost`) antes de aplicar; `Nightstick` (*Libris Mortis*) **não** acumula múltiplos bastões segundo *FAQ/Errata* oficial (apenas 1 fonte de bônus nomeado/mesmo item por personagem, salvo house rule explícita do Mestre).
4. **Permanency (SRD 3.5 / PHB p. 259)**
   - Tabela oficial de magias elegíveis (próprio conjurador vs. objeto/área), NC mínimo e custo de XP.
   - Efeitos permanentes em si mesmo só podem ser dissipados por conjurador de nível estritamente maior que o NC do conjurador original (outros alvos seguem teste normal de dissipação).
   - Nunca confundir `durationKind: "permanent"` com `durationKind: "hours-24"`.
5. **Anyspell / Greater Anyspell (*Forgotten Realms Campaign Setting* / *Spell Compendium* p. 14)**
   - Requer Domínio da Magia (*Spell Domain*), grimório/pergaminho arcano de referência, tempo de conjuração de 15 minutos e ocupa o slot de domínio (3º ou 6º círculo) até conjuração ou novo preparo.
   - A magia arcana preparada via *Anyspell* é tratada como magia arcana (sujeita a falha de armadura arcana se aplicável e **não** elegível a *Divine Metamagic* pela errata de *Complete Divine*).

---

## 3. Proposta de Implementação Faseada (Escopo Futuro Separado)

1. **Etapa 1 — Reserva diária de Expulsar Mortos-Vivos (`turnUndeadRemaining` / `greaterTurningRemaining`)**
   - Adicionar contadores aditivos em `Combatant` e `HeroVitals.dailyClassResources` (sem migration SQL — JSONB).
   - Resetar no `rest_party` e exibir na Ficha Viva (`Efeitos` / `Recursos`) com saldo atual/máximo.
2. **Etapa 2 — Metadado de elegibilidade de alcance nas magias executáveis (`rangeKind`)**
   - Declarar `rangeKind: "personal" | "fixed" | "touch" | "close" | "medium" | "long"` em `SPELL_EFFECTS` / catálogo.
   - Validar estritamente `Persistent Spell` (`rangeKind === "personal" || rangeKind === "fixed"` e duração não-instantânea/não-permanente/não-concentração).
3. **Etapa 3 — Conjuração com Metamagia / DMM (em combate e fora de combate na Mesa GM)**
   - Novo payload opcional em `CombatAction` (`cast`: `metamagic?: { featId: "extend-spell" | "persistent-spell"; paidWithDmm?: boolean }`) e comando de cena `cast_out_of_combat` na Mesa GM.
   - Debitar slot preparado/espontâneo + `1 + ajuste` usos de `turnUndeadRemaining` quando `paidWithDmm: true` (verificando posse real de `divine-metamagic` vinculado ao talento e magia divina).
   - Gravar `ActiveEffect` com `durationKind: "hours-24"`, `durationSeconds: 86400`, `remainingSeconds: 86400`, `isPersistentSpell: true`, `dispellable: true` e registrar no log auditável da sessão.
4. **Etapa 4 — Permanência e Anyspell Maior sob auditoria de campanha**
   - Comando de Mestre/campanha para registrar efeito permanente (validando tabela SRD, NC e custo de XP ou aprovação explícita do Mestre) com `durationKind: "permanent"` e regra de dissipação por NC.
   - Suporte explícito a preparo de magia arcana em slot de domínio via *Anyspell* / *Anyspell Maior* respeitando falha arcana e exclusão de DMM.
5. **Etapa 5 — Arena Sandbox / Treino**
   - Caso futuramente se queira opção de "entrar pré-buffado" em treino Sandbox, deverá executar o **mesmo** motor legal de conjuração (gastando slots e tentativas diárias da cópia efêmera de treino), nunca injetando buffs gratuitos nem contaminando `character` ou `gm_hero`.

---

## 4. Garantias Mantidas na Entrega Atual da Ficha Viva

- **Zero buffs gratuitos:** nenhuma magia persistente, permanente ou de *Anyspell* é concedida automaticamente.
- **Fichas reais intactas:** nenhum dado da ficha real do Ramza/Diego ou de campanhas reais foi alterado.
- **Honestidade imediata na UI:** se um efeito já existir legalmente no estado (ex.: aplicado pelo Mestre com `durationKind: "hours-24"` ou `durationKind: "permanent"`), a Ficha Viva exibe corretamente o rótulo distinto (`Persistente 24h` vs `Permanente` vs `Duração indefinida (Mestre)`), aplica as regras 3.5 de acumulação e decrementa o relógio de jogo sem confundi-los.
