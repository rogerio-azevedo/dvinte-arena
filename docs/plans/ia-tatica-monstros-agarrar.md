# DVinte — Inteligência tática dos monstros e manobras de agarrar

**Status atualizado em 26/12: PARCIAL, checkpoint integrado da rodada 6.** Agarrar/soltar, constrição e avaliação de saves; avaliação de áreas/recursos sob percepção (1ac8167), ataques pós-acerto/paralisia/veneno e agarrar percebido (2a114b6), libertação por CD real de Engolfamento/Adesivo/Amarras (55f55e5). Restam inventário das capacidades especiais por ficha, múltiplos agarradores/arrasto, orçamento iterativo, área e posicionamento em terreno complexo, Presença Aterradora completa, duração/segunda dose de veneno, Sono de 1 rodada/interrupção e QA multissuperfície. Não usar LLM como árbitro.
**Proposta de implementação · 22/12/2026 · auditoria de origin/main `fb7ebe2`**

Status inicial (histórico de 22/12): plano, nenhum código alterado. Aplica-se à Arena e à campanha Valdória; ativação gradual.

## 1. O que Rogério observou

Um lobo acerta a mordida, o personagem cai e consegue Levantar; nunca apareceu preso na boca do animal. Um monstro com tentáculos deveria poder prender um herói e golpear outro. A intenção é que o inimigo use a própria ficha e o terreno, não apenas repita o primeiro ataque até morrer. Jogadores devem poder reagir com suas fichas, e ver por que a ação ocorreu.

**Diagnóstico inicial (22/12, histórico):** não havia agarrar implementado. O ataque de derrubar existe (Trip); a ficha SRD do lobo comum **não** lhe concede Improved Grab. Não corrigir isso inventando agarrar automático para todos os lobos. Um alfa autoral que imobiliza pela mordida é possível, desde que tenha uma ficha explícita, regra de tamanho, custo, ND e contrajogo. Não associar habilidade ao GLB ou nome da miniatura.

O objetivo não é usar LLM para jogar. O motor deve enumerar ações legais, avaliar alternativas e escolher deterministicamente uma ação usando as capacidades reais do Combatant. Troca de dificuldade altera tática, orçamento/roster e seleção de ações, não sorte viciada ou aumento invisível de dados.

## 2. Auditoria verificável da base

Leitura de código no objeto Git origin/main `fb7ebe2859c70cab195df167f47a8f009ff27020`, que inclui Cripta sem descanso. A branch main local estava em outro checkpoint; não foi usada como referência para inferir a versão publicada. Não executei uma nova partida de produção nem testes de uma implementação que não existe.

| Área | Implementado | Lacuna |
|---|---|---|
| `lib/data/srd/srd-monsters.json`, `parse-srd-monster.ts:134–250` | Ficha possui campos de ataque/full_attack, special_attacks, special_qualities, alcance e BBA; parser identifica primeiro ataque e flag Trip. | Divide texto por or/and e conserva só primeira opção; `attacks:[attack]`; full attack e especiais conservados como texto. Dano/bonificações secundários, multiplicadores e alcance por apêndice exigem revisão; não inferir regras de todo texto importado. |
| `lib/data/srd/monster-def.ts`, `monsters.ts`, `catalog.ts` | Definições e catálogo, aliases explícitos, alguns monstros customizados. | Não há capacidades estruturadas para agarrar, ácido, adesivo, constrição, paralisia específica de monstro, regeneração, múltiplos membros e respectivos custos. Um texto na ficha não significa suporte executável. |
| `lib/rules/types.ts` e `combat/factory.ts` | AttackProfile tem trip, reachFeet etc.; Combatant possui BBA, atributos, ações usadas, slots e feições; CombatState tem seed, rngState, actionLog, pendingAoo. | Não há condição grappled/pinned nem relação agarrador–vítima; não há ação grapple, escape, constrict/release; falta propagar Escape Artist real. |
| `lib/rules/combat/engine.ts:690+` | Ataque, dano, Trip pós-acerto (linha 903), prone, Levantar, AoO, movimento, flanco, carga, magias, full attack e talentos específicos. | Trip hoje rola d20+BBA+For+SIZE_ATTACK_MOD contra d20+BBA+max(For,Des)+SIZE_ATTACK_MOD, empate favorece atacante. Isso não é a manobra 3.5; usa bônus de tamanho de ataque (pequenos beneficiados) em vez de tamanho de manobra. Trip não codifica limites/estabilidade do alvo. |
| `resolveFullAttack:983+` | Ataques iterativos de BBA sobre um ataque e alvo; Rapid Shot e Whirlwind próprios. | Natural attacks precisam sequência de membros primários/secundários, sem iterativos por BBA; múltiplos alvos não existem como escolha geral. Whirlwind não serve como implementação de tentáculos. |
| `getLegalActions:1873+` | Enumera passos/movimento/atacar, full attack/carga, postura, magias etc. Alcance checado por distanceFeet; grid/ocupação são restritos. | Ações/condições de agarrar faltam; ocupação e distância de criaturas grandes requerem revisão para borda de footprint, aproximação e compartilhamento do espaço. Sem bypass das validações. |
| `lib/ai/tactics.ts` | `chooseMonsterAction` pontua ações legais por INT (mindless, animal, simple, smart). Prioriza atacar, carga, alvo perto ou frágil, flanco, posicionamento, algumas magias (magic-missile/sleep). step/playMonsterTurns aplicam e avançam, limite 40 passos, AoO pendente pausa. | expectedDamage lê attacks[0] (não a ação escolhida), não pontua controle/traits, alcance efetivo, perfil de defesa ou ações especiais. INT baixo força escolher ataque quando disponível. Não é uma IA que usa toda ficha; nenhuma manobra inexistente pode ser escolhida. |
| `lib/data/srd/feats.ts` | Agarrar Aprimorado e Imobilização Aprimorada constam na ficha. | Ambos com effect:none; não prometem seus bônus no motor ainda. |
| `lib/campaign/adaptive.ts` | Escala encontros por nível, quantidade e dificuldade, variantes temáticas. | Revalidar poderes e ND quando habilidades reais entrarem; não copiar capacidade por nível/nome. |
| `lib/campaign/storage.ts`, `lib/server/arenas.ts` | Persistência snapshot/estado, RNG e log; arena persistida. | Novo estado exige versionamento e migração, replay deve preservar versão de regras; servidor coop futura autoridade, não cliente. |
| `components/arena/ActionBar.tsx`, `lib/minis/monster-tokens.ts` | Ações e animações existentes de ataque/movimento/queda; catálogo associa arte à ficha. | Novo HUD de vínculo e escape; clip específico opcional. Não depender de animação para resolver efeito. |

Testes existentes: `parse-srd-monster.test.ts` verifica trip só na criatura com habilidade; `engine.test.ts:1945+` testa queda, levantar, movimento interrompido e AoO; `lib/ai/tactics.test.ts` cobre escolhas táticas atuais; `lib/ai/ai.test.ts` cobre turnos. Não demonstram agarrar, pois ação e estado ainda não existem.

### Referência de regras (D&D 3.5, não 5e/Pathfinder)
Usar o SRD oficial 3.5 reproduzido em [Special Attacks](https://www.d20srd.org/srd/combat/specialAttacks.htm), [Special Abilities](https://www.d20srd.org/srd/specialAbilities.htm), [Feats](https://www.d20srd.org/srd/feats.htm), [Animals](https://www.d20srd.org/srd/monsters/animals.htm) e as descrições específicas. O detalhe de raça/espécie tem prioridade sobre regra genérica. Não reproduzir textos integrais; normalizar apenas valores e comportamento.

## 3. Regras de manobra, primeiro construir o fundamento

### Derrubar (Trip)
- Teste oposto de Força do atacante contra melhor modificador de Força/Destreza do defensor, sem BBA. Modificador de tamanho da manobra +4 por categoria acima de Médio / −4 abaixo. Defender com mais de duas pernas/estabilidade recebe bônus apropriado. Alvo no máximo uma categoria maior que atacante; imunidades reais e anatomia. Empates conforme regra de opposed checks: melhor modificador, persistindo empate nova rolagem determinística.
- Lobo/Dire Wolf após mordida acertar pode tentar trip sem novo ataque de toque, sem AoO extra e sem contra-derrubada após falha. Não tratar todo ataque natural como trip; não testar se já caído ou inválido. Ataque Trip voluntário: toque corpo a corpo e AoO quando cabível, possível contramanobra; implementar depois do pós-acerto.
- Levantar segue ação de movimento, pode provocar AoO. Estar caído não é estar agarrado. Corrigir fórmula em rulesVersion nova, com testes de ambos os tamanhos, não recalcular combates em curso.

### Agarrar comum (Grapple)
- Sequência do SRD: tentativa substitui ataque disponível, AoO do alvo salvo exceção; dano no AoO impede início; ataque de toque; teste oposto; sucesso estabelece vínculo e dano desarmado; deve entrar no espaço do alvo para manter, respeitando regra especializada de ocupação. Não teleportar por paredes ou ocupar terceira unidade. Alvo duas ou mais categorias maior impede a retenção comum. Regra explícita para movimento/alcance/impedimentos.
- Modificador = BBA + mod.For + tamanhoManobra + bônus de talento/raça/efeito. TamanhoManobra Fino −16, Diminuto −12, Miúdo −8, Pequeno −4, Médio 0, Grande +4, Enorme +8, Imenso +12, Colossal +16. Não usar bônus do ataque normal nem bônus automático de Destreza.
- Exemplo personagem BBA +3, For 16 (+3), Médio, sem talento = +6. Monstro Grande BBA +5, For 18 (+4) = +13. Herói rola 18+6=24; monstro 10+13=23; herói vence. Não é teste de resistência, nem disputa dano/CA; d20 de ambos com log e empate definido. Não declarar 1/20 auto falha/sucesso num opposed check.
- Agarrar Aprimorado adiciona +4 aos checks de grapple, também na defesa, remove AoO do início. Não é a mesma habilidade que Improved Grab (Agarrar Aprimorado, talento vs Agarrar Melhorado, habilidade de criatura; rótulos UI distinguir).
- Preso: não se movimenta livremente, sem ameaçar área, perde Des na CA contra terceiros conforme SRD; opções de combate internas limitadas, armas leves/naturais/desarmadas aplicam restrições/penalidades, magia somente quando requisitos componentes/concentração permitirem. Implementar bloqueio real da ação no motor, não só botão oculto. Pin (imobilização completa) distinto de grapple: não incluir até ter ação, duração e escape reais.

### Libertar-se, manutenção e soltura
- Na própria vez, botão **Soltar-se** oferece teste oposto de agarrar (substitui ataque disponível, com penalidades iterativas quando cabíveis) ou Arte da Fuga (Escape Artist) se suportada pela ficha, ação padrão. Arte da Fuga não aparece como skill ativa no catálogo atual: cadastrar com Destreza, penalidade de armadura, ranks/feats reais antes de disponibilizar. Não usar DES puro fingindo perícia.
- Vitória remove vínculo escolhido e posiciona em local livre legal; se múltiplos agarradores no mesmo grupo aplicar oposição exigida pelo SRD, não escapar de todos com teste indevido. Falha gasta ação e mantém estado, sem reroll grátis. Log exibe dado, bônus, total e resultado dos dois.
- Largar voluntariamente conforme regras, sem bônus de dano extra. Relação termina em morte/incapacidade que impossibilita manter, remoção de membro ou combate encerrado; ambos os lados e grid atualizados atomicamente. Não liberar automaticamente ao final da rodada.
- Dano/Pin/mover preso são ações diferentes. Se motor atual tem apenas flags padrão/movimento/full-round, fase inicial usa uma tentativa no ataque padrão e só libera o conjunto de iterativos quando existir orçamento de ataque ordenado; documentar limite de compatibilidade, nunca mostrar suporte completo antes de implementar.

### Improved Grab, membro livre e constrição
- Em acerto do ataque autorizado (mordida específica, garra ou tentáculo), dano normal; tentativa grátis de estabelecer vínculo, sem toque nem AoO. Por padrão alvo ao menos uma categoria menor que monstro; fichas com exceções declaram limite (Choker, por exemplo, pode prender alvo Grande ou menor).
- Modo normal: ambos em grapple. Modo membro: monstro segura unicamente com o membro usado, aceita −20 nos testes de agarrar aplicáveis e não ganha condição global de agarrado. Pode usar somente membros/ataques restantes, adversários dentro do alcance, e orçamento real da ação. Não conceder novo ataque padrão grátis por segurar.
- Constrict: causa dano segundo definição do special quando vence o teste apropriado (incluindo estabelecimento quando previsto); não é dano automático por turno, nem em todo erro/escape. Sem Constrict, sucessivas manobras de dano seguem ataque que iniciou retenção segundo descrição. Registrar separar dano do acerto e dano da constrição; nunca duplicar por animação ou reavaliação tática.
- Como na 3.5, Improved Grab puxa vítima para espaço da criatura. Arquitetura precisa restrição de sobreposição por vínculo (ver seção 4). Enquanto isso não estiver validado, não disponibilizar Improved Grab com alcance de 10/20/30 pés nem multi-membro na produção.
- Propriedades de espécie refinam detalhes: tentáculos de Choker bloqueiam componente verbal; Otyugh e Chuul têm outras habilidades; não inferir automaticamente a partir de nome. Um tentáculo ocupado não ataca outro alvo, outro tentáculo pode. Se não há trait/outra parte/ataque restante, não pode. Agarrar por boca impede nova mordida daquela boca até soltura; a criatura só pode agir nas opções realmente legais.

## 4. Modelo e arquitetura

Adicionar estruturas tipadas, inicialmente opcionais para leitura de saves antigos. IDs canônicos da ficha, nunca do token. Definições imutáveis e verificadas em catálogo curado. Exemplo de contrato (nomes indicativos; sem cópia cega):

```ts
type NaturalSlot = { id: string; attackId: string; role: "primary"|"secondary" };
type AbilitySpec = {
  id: string;
  trigger: "on-hit"|"active"|"on-grapple-check"|"passive";
  attackIds?: string[];
  cost: "free-on-hit"|"attack-slot"|"standard"|"move"|"full-round";
  target: { maxRelativeSize?: number; maxAbsoluteSize?: Size; reachFeet?: number };
  effect: { kind: "trip"|"improved-grab"|"constrict"|"adhesive"|"save-effect";
            memberHoldAllowed?: boolean; damage?: string; checkBonus?: number };
  uses?: { max: number; refresh: "encounter"|"rest" };
  cooldownRounds?: number; // apenas ficha autoral ou regra que de fato o prevê
};
type Hold = {
  id: string; grapplerId: string; targetId: string;
  mode: "normal"|"member"|"adhesive"; sourceAbilityId: string;
  memberId?: string; initiatingAttackId: string;
  anchor: Position; roundStarted: number;
};
type CombatRuleVersion = "legacy-v1"|"tactics-v2";
```

Guardar `holds[]`, slots ocupados derivados, `abilityState` para usos, `rulesVersion`, log de resolução e action IDs no CombatState. Evitar duplicar condição e relação de forma divergente: derivar grappled do vínculo, no modo membro somente vítima; restrições de arma/magia, ameaças/AoO, movimento, CA e efeitos leem a mesma fonte. Testar remoção e validação a cada ação. Um membro não pode ter duas retenções simultaneamente; vítima fora de combate não é alvo útil. Escopar início a 1 retenção normal e uma vítima por membro; não implementar multiagarrador completo antes de testes de grupo.

- Ações novas: `grapple-start`, `grapple-escape` (method grapple/skill), `grapple-damage`, `grapple-release`, `grapple-move` e, mais tarde, `pin`. Trigger on-hit usa resolução já atômica, opção de intenção definida na ação quando necessária (AI escolhe normal/member/off); não expor endpoint de rolar novamente. Evento com holdId, checks, actor/target, source; `getLegalActions` + `applyAction` validam a mesma legalidade.
- `AttackProfile` precisa preservar dano/tipo/crit/bonificações e alcance por arma/membro. Separar bonus racial/ficha de modificadores calculados; evitar contar BBA/Força/size duas vezes quando usa total publicado. Full attack deve usar `sequence[]` de attackId/slot/targetId, em ordem, cada membro só uma vez e alvo revalidado antes de cada ataque. Ataques naturais não ganham iterativos por BBA; arma manufaturada pode ter iterativos e ataques naturais secundários quando ficha comprovar. Ao cair primeiro alvo, nova seleção determinística só para slots remanescentes e legalmente alcançáveis. PCs mantêm estilos atuais.
- Revisar alcance por borda de footprint vs centro, LoS, obstáculos, movimento legal. Relações autorizam compartilhamento de espaço entre partes do grapple; terceira unidade não atravessa/ocupa células bloqueadas. Reservar ponto de saída legal e resolver determinísticamente; evitar estado sem saída em corredor. Em MVP não arrastar, atravessar parede, mover dois alvos nem criar hits remotos; recusar ação se colocação/saída impossível, documentar limitação. Depois implementar movimento agarrado com teste apropriado.
- Ficha de monstro: overlay curado por canonical ID em `lib/data/srd/monster-abilities.ts`; parser de texto continua informativo. Propagar capacidades/slots pelo factory e variantes de campanha; catálogo mostra badge **Executável** / **Em implementação**. Validar IDs, referências, condições, custos e versão em inicialização/teste; nenhum trait genérico ativado por regex. Módulo `lib/rules/combat/maneuvers.ts` puro e testável, sem React, rede ou IA.

## 5. IA: escolher ações pela criatura, não rodízio artificial

A IA não precisa alternar ataque simples/especial só para parecer aleatória: se habilidade é on-hit, ela ocorre conforme regra; se é acionável, compete pelo orçamento e contexto. Pipeline:

1. Pegar snapshot e ações legais; avaliar apenas o turno atual, pendência AoO e regrasVersion; construir candidatos de alvos/ataques/manobras a partir de recursos.
2. Estimar probabilidade de acerto e checks opostos sem consumir RNG; dano médio da ação escolhida, economia de ação, chance de controle * valor do alvo, exposição e risco de AoO; considerar cobertura, distância real, imunidades/condições observáveis e aliados. Nunca consultar d20 futuro ou inventário oculto.
3. Aplicar perfil por espécie (matilha, guarda, bruto, perseguidor, atirador, conjurador, controlador). INT e dificuldade modulam bônus de pontuação/visão de uma jogada, não ignoram legalidade.
4. Priorizar escapes quando preso, defender se necessário; não agarrar inconsciente/morto/já dominado se não houver motivo, evitar controle redundante. Não usar habilidade de dano zero sem valor, nem recursão/swap infinito. Ociosidade/end-turn é permitido.
5. Escolher um candidato com tie-break estável por score → tipo/id alvo/ataque/slot. Opcional diversidade seeded separada da sequência de dados (só empate real). Recalcular após resolução, respeitar `usedStandard/Move/FullRound`, ataque restante e recursos. Limite de passos e detector de estado sem progresso; erro registrado e passar turno, nunca retry grátis.
6. Registrar em log de debug de teste score/fatores e razão; UI só transmite razão narrativa relevante (preparando mordida, tentáculo ocupado), sem revelar estatística secreta indevida.

**Dificuldades**: Explorador escolhe alternativas eficazes porém evita concentração de controle e flanco coordenado; Aventureiro usa especiais normais e escape; Heroico usa prioridade de alvo, terreno, conservação de recursos e controle cooperativo; Pesadelo usa combinações legais de ataques, proteção de conjurador e membro livre. Todas obedecem a mesma ficha/regras. Sem desacelerar/boost oculto de rolagem, sem cooldown artificial de habilidades naturais; anti-spam significa ações legais, valor marginal decrescente para controle repetido, telegraph e oportunidade de resposta, não negar regra D&D. Recursos finitos seguem slots reais; mana só em sistemas que definam mana; cooldown só se definido na habilidade. Inteligência animal não lê ficha do inimigo e não faz plano sobrenatural.

### Caso demonstrativo de dois alvos
Arena sintética com dois heróis A/B e um controlador com dois tentáculos de alcance documentado. Usar exemplo de Otyugh ou fixture de criatura Large com Improved Grab, não conceder poderes ao lobo.
- Turno X: tentáculo A acerta herói A, dano normal. IA opta por membro (−20); teste surge no log. Se vence, A é puxado para espaço legal, fica preso; se perde, não há hold.
- Com full attack legal declarado (sem movimento que consuma ação), tentáculo B livre pode golpear B se estiver ao alcance e houver slot ainda disponível. Se só ataque padrão foi gasto, turno acaba: B será candidato no turno seguinte. Se vínculo normal foi escolhido, ambos presos e outros ataques/ameaças obedecem às restrições; não há passe livre para B.
- Próprio turno A: escolhe Soltar-se e vence/perde teste; B pode lutar, ajudar quando ação real de ajuda/intervenção existir, ou afastar-se. Sem ação genérica de “cortar tentáculo” até regra de membro específica.
- Turno X+1: pode usar slot livre para B ou executar manutenção/dano em A quando permitido. Relação de A só acaba por regra, não pela troca de target. Membro A não ataca B. Constrict ocorre uma vez por resolução válida, independente da animação. Se X morre, ambos os vínculos são resolvidos e UI volta ao normal.

## 6. Matriz de criaturas e fases de suporte

Não alterar ND/ficha automaticamente, verificar fontes e balanceamento. IDs abaixo devem ser conferidos no catálogo em testes; nomes das linhas foram encontrados em JSON na base auditada.

| Criatura | Ficha 3.5 | Hoje | Entrega sugerida |
|---|---|---|---|
| Wolf / Dire Wolf | Bite + Trip | Trip executável, fórmula a corrigir | A: matilha, trip correto, evitar derrubar caído. Alfa autoral separado só com ND/limites explícitos; se tiver boca prendendo, ela fica ocupada. |
| Mimic | Adhesive, Crush, ND4 Large | Slam; GLB adulto existe; especial só texto | B2: adesão própria, não Improved Grab genérico, solvente/força e regras de ficha; manter revelação de Cripta. Não registrar versão jovem só porque arte permite footprint menor. |
| Constrictor Snake | Bite, Improved Grab, Constrict (ND2) | Texto, ataque único | B: modelo normal de agarrar e dano, bom fixture; não afirmar arte disponível. Regras de alvo da criatura verificadas. |
| Ochre Jelly | Slam, Acid, Constrict, Improved Grab (ND5) | Token existente, só ataque básico/qualidades parciais | B: primeiro candidato visual para hold+constrict com acid verificado; não implementar split sem sistema próprio. |
| Choker | 2 tentáculos, Constrict, Improved Grab e Quickness (ND2) | Texto, primeiro ataque | C: limite absoluto Grande, +4 racial, componente verbal e ação extra Quickness apenas se regra específica implementada; não ativar parcialmente por regex. |
| Otyugh | Tentáculos, mordida; disease, Improved Grab, Constrict (ND4) | Texto | C: múltiplos membros reais, alcance específico, teste dois alvos; disease posterior e arte dedicada/fallback. |
| Chuul / Giant Octopus | Garra/tentáculos, grab e constrict, exceções/transferências (ND7/8) | Texto | C/D: multi-membro, paralisia/transferência específicas, aquático quando aplicável; não incluir ficha inteira na arena terrestre sem suporte. |
| Ghoul | Paralysis, ghoul fever (ND1) | Bite básico | D: saves reais, imunidades e duração; claws no full attack, doença fora de escopo inicial. |
| Aranha monstruosa grande | Poison, web (ND2) | Bite básico | D: web/entangle reais com escape, veneno e saves; não usar grapple genérico para teia. |
| Cubo gelatinoso | Acid, engulf, paralysis (ND3) | Slam, token | D: engulf/ocupação e save específicos; não chamar de agarrar. |
| Gárgula / Orc / Hobgoblin / Goblin / Kobold | Natural full attack ou opções arma/arremesso | Primeiro ataque | A/C: combinar posicionamento e opções reais de ficha, não dar machado ou arco só porque miniatura carrega. |
| Troll / Espectro | Rend/Regeneration ou Incorporeal/Energy Drain | Texto/parcial | D: efeitos próprios; incorpóreo não pode ser agarrado por corpo físico, não aplicar Trip sem capacidade. Não simular drain/perda de nível só no HUD. |
| Dragões | Sopro, garras/mordida etc. | Texto/ataques parciais | D: alcance/área, recarga e saves explicitamente por ficha; efeitos indisponíveis não entram na IA. |

Fontes específicas: [Mimic](https://www.d20srd.org/srd/monsters/mimic.htm), [Ooze](https://www.d20srd.org/srd/monsters/ooze.htm), [Choker](https://www.d20srd.org/srd/monsters/choker.htm), [Otyugh](https://www.d20srd.org/srd/monsters/otyugh.htm), [Chuul](https://www.d20srd.org/srd/monsters/chuul.htm). Cada implementação abre a descrição canônica e transcreve valores em tipos/testes; ficha compacta do JSON não basta para exceções.

## 7. Feedback de jogo e acessibilidade

- Antes do ataque, destaque do alvo e animação/áudio de preparação. A intenção pode mostrar “A criatura tenta agarrar!” apenas quando anunciou a ação, sem confirmar resultado antes dos dados; não atrasar motor por vídeo/clip. Ações especiais reconhecíveis, um pequeno selo na ficha e tooltip de custo e efeito.
- Quando preso, token recebe indicador de laço/ícone e tooltip “Agarrado por X — membro Y”; ligação visual opcional e contorno distinguível sem depender de cor. Carta do herói mostra opções legais: Soltar-se (oposto), Arte da Fuga se disponível, Ataque permitido, Largar se controlador. Exibir ação consumida e motivo dos botões desabilitados. Manter Levantar para prone; não ressignificar o botão.
- Log: ACERTOS, teste oposto, efeito, dano. Exemplo “Tentáculo direito prendeu Aldric (25 × 21). Aldric tenta libertar-se (26 × 23). Livre.” Dados 3D representam rolagens já resolvidas, não segundo RNG. Falha é legível, não permanente sem chance de resposta. Não esconder unidade no chão do monstro: offset visual dentro de espaço legal, destaque e câmera; clique pode selecionar ambas.
- Renderizar primeiro com clip de ataque/hit/idle, ícone e vínculo; novos clips Grab/Hold/Release adicionados no catálogo de arte se existirem. Ausência de clip/socket/GLB não muda acerto, custo, restrição ou seleção. Transição de prender/soltar, morte e troca de alvo cancelam animação antiga. Não mover lógica de combate para Three.js. Desktop/mobile, teclado, leitor de tela, reduced-motion, sem piscadas rápidas.
- Ficha do bestiário indica por habilidade se executável, até completar escopo. Testar que a mesma habilidade do mesmo monstro se comporta igual em arena e campanha, salvo variante autoral explicitamente identificada.

## 8. Persistência, fairness e multiplayer

- Fixar `rulesVersion` no início de cada encontro. Snapshot legado sem versão equivale a legacy-v1, holds vazios; não reprocessar log antigo nem alterar RNG, condições, XP, inventário, resultados dos capítulos ou desafios concluídos. Ao iniciar novo encontro sob opt-in, criar tactics-v2 com versões do catálogo de habilidade e tática fixadas. Save em combate comprova round, actor, RNG, holds e slots; migração nunca reinicia a luta sem aviso/decisão.
- Replay `seed + actionLog + rulesVersion + catalogRevision`: mesma rolagem e mesmos efeitos; replay do legado executa regra antiga, não novo cálculo de Trip. Para v2, decisões IA armazenadas como ações com IDs; atualização de pesos não altera replay. Teste round-trip serialização e reload no meio de retenção/ataques sequenciais. `storage.ts` valida referências existentes, modo/slot, round/ação; snapshot corrompido vai para diagnóstico/restauração suportada, nunca conceder recompensa.
- Arena já possui estado persistido e coop de campanha ainda em evolução; não introduzir DB/migração global ou outro protocolo nesta fase. Quando houver servidor cooperativo autoritativo, cliente envia intenção com actorId/targetId/actionId/expectedRevision; servidor resolve autorização, turno, economia, seed e escolha IA, aplica atomicamente, retorna snapshot ou eventos delta. Membro/ownership, SSE privado, dedupe por actionId e versão (conflito responde snapshot), sem RNG de cliente; desconexão durante AoO/escape precisa resolução prevista sem duplicar. Retomada deve mostrar vínculo e ação restante.
- Limite de rollouts por rulesVersion/opt-in de encontro, kill switch para novos encontros; desativar não remove hold de luta em curso. Preservar saves v2 e fallback legado; rollback de deploy precisa leitor que reconheça v2 ou bloqueie com orientação, jamais descartar estado silenciosamente.
- Telemetria interna agregada de build/teste ou opt-in: escolhas por criatura/ND, taxa de sucesso, rodadas preso, ações rejeitadas, turnos sem progresso, concentração de controle, tempo de combate/CPU. Sem dados privados de jogadores nem gravação real durante QA.

## 9. Sequenciamento implementável

### A — Primeiro checkpoint (Trip correto + IA por ataque real)
1. Congelar fixture/replay legado e adicionar rulesVersion para novos combates.
2. Extrair checks manobra, calibrar Trip do lobo e imunidades; logar ambos os dados/bonus.
3. Curar pequena tabela de perfis táticos: Wolf/Dire Wolf matilha, goblin/guarda soldado, bruto/atirador e mindless; corrigir dano esperado por ataqueId, avaliar proximidade/alcance sem ações inventadas. Melhorar flanco/posição e seleção de ataque somente se modelo suporta. Testar e revisar baseline do lobo antes de avançar.
4. Catálogo badges de suporte; máscara legado. Demo sintética com wolf, personagem caído, levantar, wolf sem hold. Não publicar como “agarrar já funciona”.

### B — Agarrar básico e contraponto efetivo
1. Relação única normal, legalidade, ataque de toque/AoO e opposed check, escape por grapple, soltura, restrições, occupancy e logs; implementar feats/racial explícitos e Arte da Fuga real. Sem pin ou multi-limb até validar.
2. Bônus/tamanho/posicionamento, incapacitação, save/replay, HUD; fixture normal (personagem e monstro), teste com alvo grande e corredor.
3. B2: Improved Grab normal + Constrict em 1–2 fichas curadas, uma delas com token presente (Gelatina Ocre). Adesivo do Mímico em incremento próprio depois de validar regra; optar por textura/ícone, não presumir que é constrição. Reavaliar ND e encontros de Cripta; não mexer em saves já iniciados.
4. Habilitar só novos encontros controlados (laboratório e depois opt-in campanha/arena). Testar solo e grupo antes de mover a flag padrão.

### C — Membros múltiplos e full attack natural
1. Slots/sequence/targets, regras de secundários, custo e alcance por membro. Preservar full attack PCs e estilos.
2. Membro-hold (−20), alvos independentes, persistência de múltiplos vínculos, posição compartilhada, saída e limpeza. Testes com dois heróis e tentáculos.
3. Uma ficha de controlador tornada totalmente executável no subconjunto anunciado; se Choker, tratar Quickness e bônus racial explícitos; se Otyugh, controle e doença com status parcial até fase D. Se não houver modelo, fallback legal, arte independente.
4. Só então combinar agarrar A / atacar B (não liberar como promessa de B). Aprovado visualmente e com replay.
5. Melhorar IA tática por dificuldades, sem novos poderes, métricas de fairness. Hotseat e arena recebem mesmas regras opt-in.

### D — Extensões individuais
Pin, arrastar, ajuda entre aliados, teia, veneno, paralisia, ácido, engulf, regeneração, ataques em área, voo, efeitos/incorporeidade, rend e poderes de boss. Um poder por checkpoint com fonte, implementação, adversários e testes. Evitar expandir parser inteiro e IA ao mesmo tempo. Talentos/skills correspondentes evoluem com motor. Revisar encontros e economia sem recompensas novas automáticas. Coop server-authoritative separado, após estabilizar motor comum.

## 10. Critérios de aceitação e testes (entrega deve ser jogável)

**Unidade / regras**
- d20+BBA+For+tamanhoManobra e +4 Improved Grapple corretos; grande vs pequeno, empate e empate repetido, ausência de 1 ou 20 automático; Trip não inclui BBA; quadrúpede recebe estabilidade e tamanho inverso corrigido; lobo nunca ganha hold por regex.
- Ataque comum falha no toque/AoO danoso, não entra no espaço se teste falha, não consome ação duas vezes. Alvo grande demais/fora de alcance/obstáculo/incorpóreo inválido; limite de membro e posição, sem inventar atravessamento.
- Improved Grab ausente nunca dispara; hit elegível dispara uma vez, miss não; modo normal restringe ambos, modo membro aplica −20 e restringe apenas vítima; membro ocupado não pode reutilizar, outro livre só com slot válido.
- Constrict apenas check autorizado vencedor, dano não duplica em reload/AoO. Escapar falha consome ação, vitória libera vínculo e espaço; Escape Artist tem rank/penalidade/bonus reais. Ataque/feitiço ilegal negado pelo engine mesmo com chamada manual.
- Soltura/morte/fuga/acabou combate limpam vínculos corretamente; save inválido não deixa token preso sem ator. Oponente agarra segundo alvo sem limpar primeiro laço, ou falha por slot ocupação; sem alvo teleportado, overlap indevido, perda de ação de outro herói.
- Full attack natural não recebe ataques extras por BBA; move + full attack inválido salvo regra explícita; humano iterativo/rapid shot/whirlwind intactos.
- Parser não transforma texto de skill em poder, regra específica de monstro prevalece, aliases preservam definição, variante adaptativa retém somente capacidades autorizadas.
- IA escolhe legal sempre; esperado usa attackId; não repete habilidade impossível/sem recurso, nem alvo já controlado quando alvo útil existe; baixo INT ainda animal; magias respeitam slots; empate determinístico; turnos terminam e AoO pendente respeitado.
- Save legado ch01–04 e arena/replay conservam versão, açãoLog, XP/loot/inventário e RNG; v2 reload com A agarrado/B livre, retomar com ação parcial/multi-slot; retry de checkpoint recria seed e regrasVersion corretamente.
- Teste combinatório: quatro dificuldades × níveis 1,3,10,20 × 1,2,4,6 heróis × seeds fixas; verificar invariant/probabilidade/economia e conclusão, não exigir vitória de todos. Avaliar cenários de perda repetida de turno, possíveis soft locks, alcance e desempenho; recalibrar tática/ND antes de liberar.

**Integração UI e browser (fixtures sintéticas, sem usuário/DB real)**
1. /campaign, encontro lobo: bite→trip possível, HUD Levantar, d20 correto em log e nenhum botão Soltar-se falso. Carregar save anterior e preservar estado.
2. Arena de teste, Grab normal: acerto, relação e restrições. Falha de escape não pode repetir no mesmo orçamento; próxima tentativa bem-sucedida retorna opções. Testar atacar alguém fora do vínculo por cliente malicioso.
3. Controlador com A/B: A preso e B é atacado pelo membro livre em full attack válido; validar animation cue/log, A continua preso; custo, dano e slots corretos, morte/soltura encerra vínculo. Repetir se ataque falhar, sem ação sobrando, alcance fora, ambos presos normalmente.
4. Mímico com modelo e fallback, revelação opcional da cripta não torna obrigatório o confronto; se habilidade adesiva ainda não disponível, ficha explica não implementada.
5. Desktop/mobile 390px, teclado, acessibilidade, reduced-motion, token/GLB ausente; HUD, tooltip, botões e log, sem sobrepor painel. Não exigir vídeo novo para provar regra.
6. Simular refresh entre ataque e ação/escape, resolver mesmo fixture; futura coop simular duas intenções concorrentes/idempotência e reconexão (não afirmar suporte agora).
7. Rodar npm test, TypeScript, build e regressões atuais. Revisar diff isolado e main/preview, sem deploy automático. Só publicar checkpoint após aceitação de regra, teste de navegação e autorização da coordenação.

## 11. Decisões propostas para Rogério

1. O lobo comum continua derrubando conforme SRD corrigido. Variante Alfa com agarrar é uma decisão de design posterior (não simplesmente trocar token ou alterar todos os lobos).
2. Primeira demonstração real: herói prisioneiro de um monstro que tem Improved Grab/constrict, capaz de soltar-se com ficha. Em paralelo manter a tática de matilha.
3. Segunda demonstração real: controlador com dois apêndices, mantém A e ataca B de modo legal. Isso é o que diferencia combate com inteligência do mero ataque repetitivo.
4. Usar checkpoints pequenos e conservar campanhas existentes, com badge honesto de suporte do catálogo. Implementar A/B antes de C; se queremos mostrar o tentáculo já na próxima fase, usar fixture isolado C sem alterar o combate de produção enquanto B não estiver validado.

**Fora de escopo:** LLM como árbitro, substituir motor D&D, inventar poderes de todas as fichas, ajustar arte automaticamente, mudar banco de clientes, transformar modo de dificuldade em vantagem oculta, publicar ou iniciar implementação neste documento. Este plano pode ser entregue ao Neon/Codex para auditoria e execução por fases.

## Checkpoint de implementação 26/12/2026 — avaliação determinística de resistências
Base: release integrada dos quatro recursos (`76ea643`), sem alteração no motor autoritativo ou dados de jogadores. Agarrar, Arte da Fuga, imobilizar, membro ocupado, constrição e as capacidades especiais já presentes em checks-v3 foram confirmadas no código e na suíte. Esta etapa melhora as escolhas, não adiciona habilidade sem ficha.

- Sopro: estima dano esperado por alvo **percebido**, considerando Fort/Ref/Vont efetivos, sucesso parcial, Evasão/Evasão Aprimorada, valor de condição e dano esperado aos aliados. Uma vítima oculta não aumenta a pontuação de uma direção; o motor permanece livre para resolver todos os alvos reais na área.
- Olhar do basilisco: usa tipo de resistência/CD e imunidades estruturadas da própria habilidade, incluindo modificadores ativos, sem usar mera Fortitude base.
- Sono: evita alvos imunes no checks-v3, vítimas acima do orçamento implementado pelo motor, e considera Vontade efetiva e bônus de foco em escola. A estimativa é conservadora por alvo; planejamento exato de orçamento coletivo/área e DV reais de criaturas fica como continuação (o resolver atual usa aproximação por PV máximo).
- A pontuação não roda dados nem altera snapshot. Ações seguem getLegalActions e filtros de percepção/lease existentes.
- Próximas fatias: aplicar avaliação esperada aos demais feitiços, revisar custo/condições de cada habilidade e desenvolver cenários de múltiplos oponentes, imunidades e economia de turno. Não declarar testes de navegador/mesa real concluídos só pela suíte.


**Publicação do checkpoint:** 26/12/2026, 09h27 Cuiabá, commit `77333ed` Vercel Production Ready. Suite integrada 2.442 testes verdes; somente o escopo implementado neste documento foi publicado, pendências seguem abertas.

## Checkpoint 26/12/2026 — controle de área e resistência à magia na IA

Base `d39604d`, pós-release 77333ed. A IA agora estima utilidade de magias de controle por geometria de área compartilhada com o motor, filtrando vítimas somente pelos IDs percebidos antes da avaliação. Sono usa a distribuição exata de orçamento remanescente (sem RNG), Perdição/Medo/Imobilizar Pessoa/Lentidão/Teia e efeitos similares usam a resistência e critérios de elegibilidade do efeito; evita investir em alvos já afetados e considera a RM. Presença Aterradora usa a chance de falha de Vontade com visão/alcance do motor, imunidades e medo já ativo, sem conceder poderes inexistentes. O motor continua sendo o único responsável por executar a ação, gastar recursos e rolar dados.

Validação sintética: 3+3 DV estimados não cabem simultaneamente em orçamento 4, enquanto 1+3 cabem; variar defesa de inimigo oculto não altera score; RM intransponível reduz a utilidade a zero; Imobilizar Pessoa respeita tipo humanoide/efeitos prévios; dragão vermelho adulto real executa a habilidade, registra save, recarrega snapshot e não pode repetir a ação gasta. Nenhuma mutação de estado pela avaliação.

**Limites de regras existentes, não alterados por esta fatia:** o motor usa aproximação de DV por PV máximo e debita Sono apenas na falha; a projeção acompanha esse algoritmo existente, não anuncia implementação fiel do SRD. O SRD 3.5 exige DV reais, baixa DV primeiro e empate por distância ao centro, exclui inconscientes e aplica capacidade total por atingidos. Presença Aterradora de dragão deveria disparar nas ações prescritas, respeitar DV e imunidade de 24 h após save; o motor atual a trata como ação disponível. Esses dois fundamentos devem ser corrigidos versionadamente, com tipo/traços de criatura (ex.: imunidade dos dragões ao sono) e migração/replay próprios. Fontes: [Sono](https://www.d20srd.org/srd/spells/sleep.htm), [dragões](https://www.d20srd.org/srd/monsters/dragonTrue.htm), [tipos de criatura](https://www.d20srd.org/srd/typesSubtypes.htm). Falta homologação de UI real e P2 de prompts serializáveis.

### Fatia seguinte — Sono com orçamento SRD de Dados de Vida (26/12/2026)
Implementada em branch isolada sobre `faca139`. A nova marca `sleepAllocationVersion: "srd-hd-v1"` é gravada somente em novos encontros de Arena normal/Treino Tático/PvP, História e Mesa GM. Saves/replays sem marca mantêm o algoritmo anterior e não são recalculados. DV vêm do nível total do PC, total de DV do companheiro, ou expressão de dados da ficha de monstro (frações e múltiplos dados). Templates humano guerreiro/adepto goblin autorais têm um DV de classe explicitado; variantes de História não elevam DV implicitamente por PV/ND.

Alocação: criaturas na explosão de 3 m com linha de efeito (inclusive aliados) são ordenadas por DV crescente, distância ao centro e ID como desempate estável. Inconscientes, constructos e mortos-vivos são excluídos pelo SRD. Para o restante, a seleção é fixa antes de resolver a resistência à magia, imunidade e Vontade: sucesso de save, RM ou imunidade élfica/dracônica/vegetal etc. não transfere DV a outro alvo. A regra não inventa DV se a origem não informa (ex.: psicristal vinculado ao nível de um mestre desconhecido). A IA usa exatamente esse alocador apenas com inimigos percebidos e aliados conhecidos, penaliza atingir aliados e não rola RNG. O servidor aplica a área a todas as criaturas válidas, inclusive as que a IA não percebeu; a projeção de Mesa não expõe o novo dado de DV de inimigos.

Testes: parsing fracionário/composto, ficha PC 13, alocação ordenada, aliado, parede, imunidade sem RNG, RM/save sem realocação, score sem dados ocultos, Arena normal/Treino e sigilo da Mesa, versão retida em JSON/replay. A duração existente é mantida. **Limites:** tempo de conjuração de uma rodada do Sono, centro em célula livre, despertar voluntário por ação padrão e DV de criaturas sem fonte vinculada ainda não estão implementados nesta fatia. Presença Aterradora e P2 interatividade continuam abertas. Referência: [SRD 3.5, Sono](https://www.d20srd.org/srd/spells/sleep.htm).

### Despertar do Sono (26/12/2026, rodada 3)
Nova ação legal de auxílio para aliado adormecido por Sono, adjacente, consumindo padrão; IA inteligente pode priorizá-la e delegação respeita categoria Defesa. Dano letal/não letal no motor acorda vítima sem eliminar outras causas de inconsciência. Versão de estado nova preserva o runtime anterior. Testes de UI e motor incluídos; a próxima fatia do Sono (conjuração de uma rodada, interrupção/concentração, célula livre e alcance) permanece detalhada no plano de resistências.

### Pós-acerto inteligente e sigilo de membros livres (26/12/2026, rodada 4)
A IA não usa mais um bônus fixo de veneno: a utilidade depende do ataque explicitado no AbilitySpec, chance do acerto, resistência real (Fortitude dinâmica, naturais 1/20, imunidades, Círculo Mágico aplicável) e magnitude do dano de atributo. O Fleshraker considera exclusivamente garras e cauda, não sua mordida, conforme ficha existente (MM III p.40). Não valoriza dano de atributo contra alvo imune ou sem aquele atributo. Em checks-v3, efeitos pós-acerto com SaveSpec (por exemplo, paralisia do Carniçal ou do Cubo) avaliam CD, tipo/raça, Movimentação Livre e condições já presentes; uma sequência natural usa chance marginal de aplicar pela primeira vez em vez de contar repetidamente a mesma incapacitação. A estimativa não rola RNG, não concede novos ataques e não muda as capacidades do motor. Em versões legadas sem execução do efeito a IA não o pontua.

Corrigido vazamento tático: incentivo a prender com membro livre (-20) era calculado pelo total de inimigos reais ainda lutando, mesmo escondidos. Agora só conta outros inimigos percebidos, fornecidos pela avaliação da ação. Testes determinísticos com Carniçal/Fleshraker executam ataques reais e confirmam log do save; imunidade élfica, Movimentação Livre, Fortitude alta, imunidade a veneno/dano de atributo, regra legada e alteração de defesa/posição de inimigo oculto. Nenhuma alteração em engine, dados, UI, tokens ou estado real. Pendências: duração/segunda dose de veneno, ações/opções especiais ainda não executáveis, Sono com 1 rodada e P2 prompts interativos.

- O Cubo Gelatinoso também passou a ponderar Engolfar pelo Reflexo real, ácido existente e Fortitude da paralisia, sem adivinhar ocupação oculta da casa de fuga. A regressão original preserva preferência por Engolfar contra alvo de Reflexos baixos; defesa alta ou Movimentação Livre reduzem o valor esperado.

### Checkpoint 26/12 — libertação por CD
A IA agora pontua corretamente a saída de Engolfamento, Adesivo e Amarras conforme a CD usada pelo resolvedor. Compara Força e Arte da Fuga quando ambas são legais, sem bônus de perícia inventado e sem consumo de RNG. Um teste por CD admite 0% e 100% de sucesso: naturais 1/20 não são especiais; uma tentativa desesperada de prisioneiro tem prioridade mínima, não uma probabilidade falsa. CDs de Engolfamento e Adesivo derivam do mesmo trait/vínculo no motor e na IA; não modifica a resolução nem cria habilidades. As restrições de percepção do planejador continuam valendo; não autoriza seleção de inimigo oculto. Testes de Engolfamento, adesivo e algemas executam a ação real e conferem CD, bônus, vínculo e custo.

**Para concluir o plano:** inventário de capacidades pendentes do bestiário por ficha (incluindo agarrões prolongados e efeitos especiais), cobertura de múltiplos agarradores/arrasto e orçamento iterativo, planejamento de área e posicionamento para terreno complicado, Presença Aterradora (gatilho, DV e imunidade 24h), Sono (1 rodada e interrupção), e QA multissuperfície. Não equiparar IA heurística a implementação completa do SRD.
