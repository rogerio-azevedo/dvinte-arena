# Aumentar Pessoa (F3-B): ciclo físico estrito após settlement host

**Gate 28/12:** Checkpoint integrado 94aba9af aprovado para publicação: piloto D1 Força/self Mesa com pedido proprietário/GM, PG integrado e Chrome individual em dois viewports. Plano permanece aberto: outros alvos/classes/hosts, terreno/verticalidade e conjuração defensiva. Consulta mantida fora do escopo comprovado.

## Inventário e origem

F3-A copiado sem alteração do commit 98b67276104efa9c472f9e1a7425e1b6b6a8cb15
(`lib/rules/spells/enlarge-person/contract.ts` e teste): D1 Força de Clérigo,
alvo humanoide pequeno/médio, consentimento explícito, alcance Curto, 1
rodada completa, Fortitude/RM, +2 FOR/−2 DES de tamanho, 1 min/NC, sem PV.
Fonte SRD local `spells.json#enlarge-person` / `spells/spells-d-e.md` pin
c7f30a0ce11a579f75456746f278a4c75f67b4c1. Outras listas, munição/arremesso,
crescimento contido, Permanência, Reduzir Pessoa e dispensa voluntária
não são liberados nesta fatia.

- Força dos Justos já possui snapshot físico, dano/reach efetivos e expiração
  por ActiveEffect; `revertSizeGrowthEffectsOnCombatant` buscava a âncora
  **original** da conjuração, podendo teleportar o jogador.
- A conjuração multi-round existente debita no início, conclui no próximo
  turno e faz testes de Concentração após dano automaticamente. Não possui
  a continuação P3 necessária ao fluxo de interrupção do Aumentar Pessoa.
  Não habilitamos ação cast, registro, UI/host, pergaminhos ou poções sem
  esse contrato de origem/consentimento e recibos manual/RM/Fortitude.
- Testes revelaram ainda `effectiveAbilityBreakdown` ignorava modificadores
  negativos de tamanho; `canMeleeReach` de mapa plano sem terrainLayout usa
  distância entre âncoras, não footprint. Exemplo Grande em x6..7 contra
  alvo x9: 10 pés do footprint, 15 das âncoras; ação faltante apesar do perfil
  de alcance 10. Corrigir separadamente e homologar antes de ingresso.

## B — runtime físico interno

- `applyEnlargePersonAfterHostCompletion` reexecuta settlement F3-A com
  evidência de conclusão/interrupção/RM/Fortitude provinda de host
  **autoritativo**; não pode ser chamada com alegações cliente. Nenhum host
  a invoca por enquanto. Verifica débito exato, nova rodada, NC, alvo/tipo,
  consentimento, alcance, volume e AMF do volume expandido. Recibo
  caster/entry/startRound impede reuso após dispel no mesmo round.
- Usa snapshot compartilhado do tamanho e ActiveEffect (130 rounds/780s no
  exemplo NC13) e alteração física em âncora válida. FOR +2/DES −2, sem
  mutar atributos base, velocidade, HP, MAX HP, cargas ou slots; penalidade
  de DES de tamanho não reduz atributo abaixo de 1. CA/tamanho, ataque,
  dano e alcance são derivados pelo motor; ataque real dentro do alcance 10
  do mapa plano comprovado com dado 1d8→2d6.
- Fim/dispelação e perda do crescimento: encolhe para âncora atual válida
  dentro do footprint atual, 3D e obstáculos; alternativa célula contida
  explicitamente verificada. Nunca volta ao ponto de conjuração. Se nenhuma
  alternativa válida, mantém posição, alcance básico e bloqueia ação/ameaça
  até arbitragem GM; não inventa teleporte, dano, cura ou ação. Correção
  da reversão se aplica também à infraestrutura já existente de Força dos
  Justos; outros efeitos e PV de CON seguem lógica anterior.
- AMF: supressão física (tamanho, atributos, alcance, dado de arma) sem
  cancelar duração; retoma somente ao sair e existir volume válido, não
  reabastece duração; candidato expandido que tocaria o AMF não cresce.
  Reconciliação nas fronteiras de ações do motor. Ainda precisa
  continuidade **por passo/interrupção** de movimento composto, voo,
  ataque de oportunidade e ações com várias subetapas (ex. passagem/saída
  do AMF no meio da investida) antes de ingresso. Não expor como completo.
  Oportunidade de espaço constrito fica arbitragem, sem simular esmagamento.
- Bloqueadas interações ainda arbitráveis com Forma Selvagem/Metamorfose
  ou outro crescimento (não duplicar atributos e tamanho; não habilitar
  transições conflitantes).

Evidência: 28/28 testes em 3 suites (contrato F3-A original, lifecycle B,
regressão Força dos Justos/P1A); teste de aplicação em estado real de combate
sintético e ataque pelo motor, expiração, antimagia/clock, reversão, posição
inválida, replay e invariantes de HP/velocidade. TS e lint focais sem erros
(um warning legado do engine). Sem PG/full/build, sem cadastro real,
publicação ou alteração de selo: continua Consulta.

## C — pré-requisitos de ingresso

1. Vincular cast no host seguro com fonte/slot D1 Força atestados, pagamento
   único/CAS e preparação legitimamente escolhida; turno de canalização
   de 1 rodada inteira. Consentimento de alvo e seleção explícitos.
2. P3 para Concentração por dano durante rodada, ameaça/AoO, Fortitude
   e RM em alvos involuntários (própria voluntária e exceção SR de magia
   própria com autorização). Foco/material quando necessário e sem inventar
   sucesso/fracasso. A conclusão não autoriza chamada à API pública de
   settlement com booleanos enviados pelo cliente.
3. Validar alcance por footprint em mapas planos; relógio, suppression por
   etapa, ação composta e continuidade de forma/equipamento; encolher
   seguro e interface de arbitragem para espaço limitado ou save importado
   inválido. Dismissal e reaplicação legítima / ocorrência idempotente.
4. QA de dois jogadores e PG descartável, UI real 1280 e 390, Arena/Story/GM
   isolamento/capacidade/badges antes de promover. Evitar overwrite de
   snapshots de combatantes já materializados.

## C1 — host arcano self restrito, rodada e P3 reais (candidato)

Implementado `beginVerifiedArcaneEnlargeSelfCast`, **entrada privada de
motor**; o adaptador Mesa `lib/server/gm-campaign/enlarge-self-host-store.ts`
oferece captura no início do encontro e validação de origem/identidade
com digest imutável (sem clonar a ficha privada no estado de combate).
A integração à transação real do store/UI ainda é uma tarefa serial;
não existe rota de ação pública, registro genérico ou promoção de badge.

- Somente Mago de classe única (C1 no grimório e ocorrência de preparo
  normal explícita dentro do limite de slots) ou Feiticeiro de classe
  única (magia conhecida e pool C1 escolhido explicitamente), progressão
  arcana verificada, atributo suficiente, bolsa de componentes do snapshot
  ou talento Eschew Materials. SRD exige pó de ferro de custo desprezível
  (material, **não** foco divino/arcano adicional).
- O jogador dono consente apenas a si próprio, humanoide, com contexto de
  Mesa ativo, revisão exata, recibo único, opção host e controle do dono.
  Própria resistência à magia não interfere na própria magia; Fortitude
  pode falhar voluntariamente com consentimento explícito. Sem terceiros,
  sem inventar RM/save de aliado. Captura sourceDigest valida a ficha
  original do encounter; mudanças posteriores não concedem novas magias.
  Adapter rejeita cena oculta/privada, divergência de run/campanha/revisão,
  dono diferente ou origem observada após início.
- Debita ocorrência/pool no início, gasta rodada cheia e cria
  `PendingSpellCast` real, sem efeito físico antes do próximo turno.
  Ameaça no início, silêncio, forma impeditiva, agarrado, voo, surdez,
  Piscar, AMF, espaço ilegal ou preparação ambígua não ingressam nesta
  fatia. A conclusão revalida fonte, débito, NC, round, alvo próprio,
  AMF/silêncio e geometria antes de usar o ciclo B; sem efeito quando
  interrompida e sem reembolso. Deduplicação de início e settlement.
- Danos reais acumulados durante a canalização disparam **P3 Concentração**
  interativa, CD 10 + dano + círculo, um teste por dano, sem rolagem
  automática antecipada. Pedido owner-and-GM, controle e identidade do
  dono validados; não inclui nome/ID de inimigo causador, não divulga
  continuação privada na projeção. Bloqueia progressão até resolução,
  timeout legítimo segue mesmo recibo, retry/reload não rerrolam.
  Falha cancela magia e mantém débito; sucesso preserva canalização
  até completar rodada. AMF/incapacidade/silêncio interrompem.
- Testes de runtime privado reproduzem preparo Mago, pool Feiticeiro,
  turno inicial/completo, dano por ataque real, prompt P3, owner errado
  recusado, projeção sigilosa, sucesso/falha/timeout, reload/retry, AMF
  pré/mid-cast, recibo único e adaptador de Mesa com fonte capturada e
  recusa de alteração de ficha/cena oculta/outro usuário.
- 54/54 em seis suítes (P3 existente, P0/P1A, F3-A/B/C) e 6/6 F3-C
  após testes finais de interrupção e dono; TS/lint focal sem erros
  (warning legado). Sem PG/full/build/push ou fichas reais.
- **C2 pendente:** integrar captura/opt-in privado no store, transação
  CAS/idempotência/leases e projeção/UI do dono com confirmação; QA
  dois usuários PG/Chrome, fluxo defensivo sob ameaça/AoO, entrada
  durante deslocamento composto/AMF e persistência entre cenas. Não
  admitir outro alvo, domínio de Força ou expansão de regras neste
  piloto arcano até respectivos fluxos comprovados.

## C1-D — integração do domínio Força (base e7f07cf0, 28/12)

Ciclo B e C1 reconciliados com motor atual (alcance por footprints já publicado
não reaplicado). A entrada privada também valida `prep:cleric:1:dom:enlarge-person`
com o contrato de Força C1, domínio efetivo da ficha capturada, progressão divina
única Cleric preparada, material e consentimento próprio. Permite a progressão
multiclasse de prestígio sem transformar uma preparação normal em domínio.
A conclusão exige a mesma ocorrência gasta, progressão e círculo. Teste de
personagem sintético Clérigo 3/Inquisidor 3/Servo 6/Contemplativo 1 prova 130
rodadas, crescimento somente no próximo turno, alcance 10 pés e débito exclusivo
D1, sem consumir pool normal. O teste recusa preparação C1 normal falsificada
e ausência de domínio Força. Focais 17/17 nas três suítes Enlarge Person.
O suporte permanece **Consulta**, sem nova rota ou flag e sem mutar ficha real.

### C2 — próximos passos indispensáveis antes de permitir uso em produção

* Mesa: capturar digest de build/identidade no início do encontro dentro da
  transação oficial, persistir em run privado, sem exibir ao jogador; comando
  explícito do dono e autorização do Mestre antes de iniciar, opt-in por run
  desligado por padrão, CAS/recibo/actionId, rejeição de delegação ou lease
  AI/Copilot, controle atual e consentimento próprio. Publicar somente capacidade
  derivada pelo host em projeção owner-only; sem expor IDs internos/ocultos.
* Formulário deve escolher ocorrência D1 Força ou C1 arcano normal/preparo exato
  conforme classe, confirmando 1 rodada e material, sem sugestões nem fallback.
  Mesa precisa tratar interrupção, cancelamento sem reembolso, pedido de P3
  para dano, silêncio/AMF e ação defensiva/AoO antes da expansão de hosts.
* Alvo terceiro: consentimento explícito ou testes Fortitude/RM reais (P3 e
  resultado persistido) e alcance/linha de efeito no settlement. Não aceitar
  boolean afirmado pelo browser. Revalidar espaço e tamanho (incluindo forma
  animal/efeito de crescimento concorrente), tipo humanoide, clock, estado
  vivo, equipamento e consequências de arma de projétil, dismiss (D) legítimo.
  Geometria AMF durante deslocamento composto e restrição de espaço permanecem
  arbitradas. Não habilitar Story/Arena por usar o mesmo motor; cada host deve
  demonstrar continuidades de recursos e snapshots.
* QA PG descartável de duas contas: criação de run com origem capturada,
  domínio Força preparado e slot normal diferente; owner-only, GM opt-in,
  outro jogador/delegação/campanha/cena negados, revisão obsoleta e concorrência,
  actionId idempotente antes/depois reload, débito único no início inclusive
  interrupção, rodada seguinte sem cura/refill, P3 manual e timeout, 130
  rodadas sem clock reset, dispel/AMF/reversão sem teleporte, global inalterado.
  QA Chrome 1280×800 e 390×844 nas rotas reais de Mesa: seleção D1, confirmação,
  estado de conjuração, resolver Concentração, observar FOR/DEX/CA/dano/alcance
  e footprint da Ficha Viva e tabuleiro, reload e expiração. O checkpoint
  atual não oferece rota UI/PG: não simular esta homologação por API de teste.

### C2-A — store staged (sem HTTP/MCP)

A implementação privada faz a captura inicial em `start_encounter` e usa a
transação oficial de `executeGmSessionCommand` (lock, CAS, payload/recibo), por
um wrapper servidor separado e autoridade simbólica privada. Os dois comandos
privados não pertencem ao schema HTTP e o store genérico recusa ambos mesmo
se um caller contornar o parser. Opt-in per-run pelo Mestre exige cena pública,
origem capturada e nenhuma resolução pendente; desativado por padrão no run.
Apenas o jogador ativo, dono, ocorrência D1 exata e consentimento próprio; sem
leases PC/peer, delegação Copilot, participação ausente ou revisão obsoleta.
O status owner-only oferece tentativa sem consultar ameaça/geometria invisível,
não retorna digest/origem/recibos; projeção limpa continuação privada também do
snapshot GM. P3 Concentração manual de dono apenas (sem delegação), timeout
canônico continua. Persistência atualiza vitais pelo host (D1 gasto). Nenhum CTA,
rota HTTP/MCP, flag de produção, migração ou alteração do selo Consulta.

QA: teste focal schema recusa ambos comandos privados e todos payloads fora
do contrato; runtime focais 18 PASS (PG excluído, sem acesso a banco). A suíte
`lib/server/gm-campaign/enlarge-self-staged-db.test.ts` prepara homologação do
store privado com `ENLARGE_SELF_QA_DATABASE_URL=postgresql://...@127.0.0.1/...`
cujo nome deve ser exatamente `dvinte_enlarge_self_qa`, schema já aplicado no
banco descartável. Exige origem capturada e testa opt-in, owner/GM/outro,
CAS/idempotência, dados privados ausentes do snapshot, apenas slot D1 gasto,
rodada completa, crescimento, vitais e ficha global intacta. Não foi executada
no Mac; Cloud fará TS, PG e regressão. Browser ainda indisponível por desenho.

**Bloqueio adicional C2-B:** `applyHeroVitals` em `lib/game/gm-campaign/engine.ts`
restaura `activeEffects` diretamente, sem reaplicar o footprint de Enlarge.
Antes de qualquer rota pública, hidratar a geometria a partir do efeito e
espaço atuais do novo mapa (sem usar posição antiga), preservar clock e gasto,
suprimir/solicitar arbitragem quando espaço/AMF incompatível, tratar expiração
fora do combate e dismiss/cancelamento no host. Testar troca de encontro e
descanso/reload sem tamanho divergente; o cenário staged atual comprova apenas
um encontro e não deve ser publicado como feature. Hosts Arena/Story e alvo
terceiro continuam fora deste recorte.

### C2-B — continuidade entre encontros, staged

A conclusão do D1 próprio no host privado grava recibo interno `(sourceRunId,
castId, entryId)` no efeito. O próximo `start_encounter` consulta apenas runs
finalizadas da MESMA campanha apontadas pelos recibos de heróis efetivos e
confere origem capturada/owner, cast iniciado, settlement de uma rodada,
efeito original presente e slot D1 gasto tanto na origem quanto nos vitais
atuais. NC, duração e snapshot base/elevado/alcance devem coincidir e o tempo
restante não pode superar o da origem. Recibo e continuação privados não são
serializados nos snapshots/efeitos para jogadores ou Mestre.

Já no novo mapa, após todos os posicionamentos materializados e ANTES da
iniciativa, restaura-se somente o efeito canônico e o estado de tamanho/alcance
na célula nova (jamais a anterior). O mapa não é reposicionado para fabricar
espaço e não se concede PV, efeitos alheios ou slot. Espaço insuficiente/AMF
conserva o tempo restante e suprime FOR/DES/tamanho/dano/alcance até geometria
segura. Mudança incompatível de forma exige arbitragem; a intenção do efeito
permanece limitada pelo relógio. Recibo inválido/ausente não bloqueia outros
heróis: efeito finito fica inerte com aviso genérico ao Mestre (sem geométricas
ou IDs ocultos, sem voltar a ativar sozinho); duração corrompida/indefinida não
vira permanente. O snapshot não comprovado não pode reverter/trocar PV, tamanho
ou alcance. Entrada tardia como reforço com este efeito ainda exige arbitragem
até receber o mesmo fluxo verificado de origem e geometria.

Focais 19 PASS, PG descartável 1 skip (Mac sem banco): origem executada de fato,
recusa de campanha/dono/débito/duração divergentes, avanço narrativo de 60s,
120 rodadas restantes no novo mapa, tamanho/reach/stats e D1 intactos, HP
inalterado, new spawn 10,6; prova ausente fica inerte, parede e antimagia
suprimem sem teleporte, reaplicação após liberação, expiração narrativa sem
reset D1. Suíte staged PG agora encerra o primeiro encontro real e inicia
segundo encontro publicado diferente, comprova novo spawn, continuidade,
origem privada e opt-in novamente OFF. Ainda **sem rota pública/CTA**; C2-C
precisa confirmar PG+TS/lint, cancelamento/dismiss explícitos, interações de
AMF no meio de ação composta e arbitragem de reforço. Sem promoção de selo.

### C2-C1 — cancelamento e dispensa `(D)` (staged)

Comandos privados estritos `enlarge_self_cancel` / `enlarge_self_dismiss` usam
mesma autorização simbólica, transação/lock, CAS/replay, ausência de leases,
participação e dono do herói que já protegem D1. O HTTP continua a rejeitar
ambos. Cancelar a canalização mantém a ação/slot gastos e arquiva apenas o
pedido de Concentração correspondente, se existir, sem rolar, consumir RNG ou
cancelar outro pedido. Se houver outra resolução obrigatória, falha fechada.
Dispensa é ação padrão no turno do dono/conjurador, sem AoO, somente efeito
finito comprovado, sem AMF/silêncio e com redução segura na posição atual. Não
reembolsa D1, não recupera PV nem exige religar piloto em novo encontro. Não
aceita instância inválida/efeito de terceiro ou estado de crescimento bloqueado.

21 focais PASS; PG suite preparada para dispensar após a transição real com
opt-in OFF e novo teste após descanso legítimo: conjura, cancela e conserva o
espaço e ação de rodada completa gastos. A unidade testa cancelamento com P3
pendente e ausência de rerrolagem, dispensa, dono incorreto e AMF. Cloud PG/TS
pendentes. C2-C2 movimentação composta/AMF, reforço e CTA ainda não habilitados.

### C2-C2 — geometria/antimagia e reforço tardio (staged, aguarda QA)

Reutiliza o verificador de origem histórica D1 pelo store de participação
(restrito à mesma campanha e às origens apontadas no herói) e reaplica tamanho
antes de inserir reforço, ocupar espaço e posicionar companheiro. Mantém
posição explícita atual, iniciativa/turno de quem estava em combate, relógio e
débito. Origem não comprovada/volume insuficiente continua inerte/suprimido
como C2-B; outros jogadores não são bloqueados. O modificador de iniciativa e
desempate de DES já alterada pelo Enlarge existente são computados no início
de combate/reforço (manual P3 e AI), sem alterar bônus base ou reordenar luta
em andamento.

Caminhada no chão executa a reconciliação AMF a cada passo efetivamente
percorrido quando há efeito staged. Se houver mudança de volume/alcance,
interrompe conservadoramente a rota obsoleta e debita a ação apropriada,
sem ataque de investida extra, sem atravessar células seguintes com geometria
antiga, sem refund ou reposição no mapa; usuário pode replanejar. Isso também
vale para mover a fonte AMF. Intervenção direta do GM reconcilia antes da
persistência. Voo/salto/escalada e demais subetapas com AMF continuam fora da
homologação; **não há CTA ou rota pública**. Ainda precisa validar caminhada
real e reforço end-to-end, cancel/dismiss com relógio/ACL, PG e browser 1280/390.

Último Mac: 27 focais PASS (incluindo participação e restauração/reforço),
1 fixture de caminhada falhou por AMF já suprimindo o ator antes da entrada
pretendida; ajustado o emissor sintético e adicionada pré-condição fora do
AMF, não retestado no Mac por disco <6 GiB. Cloud deve rerodar e corrigir
qualquer falha sem publicar. Nenhuma nova flag, rota HTTP/MCP ou promoção de
Consulta nesta fatia.

### C2-C2 revisão de débito e fixture PG

A falha `usedMove=false` não era reembolso: `remainingMoveFeet` inclui a ação
padrão ainda convertível e `syncMoveFlag` só marca `usedMove` quando ambas as
faixas de movimento acabaram. Agora a interrupção geométrica debita a faixa da
velocidade **efetiva** (não base), inclusive quando a ação padrão já está sendo
convertida em segundo movimento, sem gastar a padrão se ainda livre. Teste
executa entrada e saída do AMF no mesmo turno, comprovando primeira faixa zero,
padrão ainda livre e depois padrão + movimento esgotados, geometria e D1.
**28 focais PASS, 1 PG skip Mac.** O PG da transição também recebeu posições
explicitamente atribuídas aos heróis pela cena do Mestre (`fromCurrentScene`),
pois a ordem das linhas dos heróis podia trocar os índices de spawn padrão.
Não há alteração em dados reais, sem nova flag ou CTA.

### C2-D — fronteira de ações compostas e reforço PG (staged)

Enquanto o efeito staged de Aumentar Pessoa tiver recibo vivo, voo, escalada,
salto, queda voluntária e passo aéreo do próprio corpo ampliado exigem
arbitragem explícita do Mestre; também o deslocamento composto do emissor de
Campo Antimagia que pode alterar volumes de crescimento. Caminhada no chão
continua com o settlement por célula, e todos os demais atores/combates sem
este recibo mantêm comportamento anterior. O filtro atua tanto nas opções
legais como antes da validação de ação de voo customizada, com mensagem de
arbitragem, sem mutação em ação recusada. Teste unitário isolado 12/12 PASS.

O PG staged foi estendido para o fluxo oficial de participação: encerra luta
com efeito restante, Mestre marca herói ausente, inicia encontro com a
confirmação explícita do herói excluído, resolve iniciativa, reintegra como
reforço tardio pelo `mutateSessionParticipationAsGm` em célula nova 10,8. Prova
a origem real, tempo restante lido dos vitais, D1 gasto, tamanho/alcance e
preservação do ator ativo; em seguida dispensa o efeito sem novo opt-in. O
PG e TS do checkpoint são reservados ao Cloud; não executados no Mac.

**Ainda NO-GO para rota/CTA, portanto sem browser público.** A restrição acima
cobre deslocamentos voluntários compostos, mas a engine realiza reposicionamentos
e superposição de corpos em Agarrar/Mordida Engolfante e resoluções correlatas
(ex.: `combat/engine.ts` trechos de `target.position={...attacker.position}`,
`actor.position={...target.position}` e `victim.position={...dest}`). É preciso
atestação de geometria e reancoragem de crescimento ao encerrar/soltar o vínculo,
inclusive supressão AMF e redução sem sobreposição inválida, sem desabilitar
habilidades normais dos demais combatentes. Também a origem/recibo de carry atual
atesta somente Domínio Força D1; Mago C1 normal e Feiticeiro conhecido ainda têm
contrato privado, mas não carry durável homologado. Conjuração defensiva/AoO,
resistência de terceiro alvo e UI autêntica permanecem pré-requisitos de expansão.
Não se promove selo nem se apresenta botão que não conclua o ciclo correto.


### C2-E — integração de retomada sobre 27d9726a (28/12)

Integração isolada de `14479084`, preservando as novas autoridades/contextos
publicados de Purga de Invisibilidade e Palavras Divinas R4. Enlarge mantém seu
símbolo de autorização e comandos privados; não adicionado ao schema HTTP/MCP.
Snapshot oferece ocorrência D1 apenas no contexto staged, ator/dono exatos,
sem lease/delegação, checks pendentes e campanha autorizada.

QA local: 55/55 focais (Enlarge, matriz Ramza, Purga e R4); Next typegen e
TypeScript sem erros; 2/2 testes PG em banco dedicado (fonte D1, CAS, rejeição
de outro dono/GM, 1 rodada, carga da forma no encontro real seguinte,
reinforcement, dispensa, cancelamento, slot gasto e ficha global intacta);
regressão PG Purga 1/1 e R4 4/4 em novos bancos descartáveis locais. Suite completa 3.779 aprovados, 153 skips (486 arquivos aprovados). Ainda
**NO-GO para rota/CTA pública** no escopo C2-D (geometria de vínculo
agarrar/engolfar, transições de ações compostas, supersessão AMF; UI e browser
não exercitáveis sem ingresso). Nenhuma alteração de ficha real nem deploy.


### C2-F — ingresso autenticado Mesa e geometria vinculada (28/12)

Candidato de integração, **Mesa GM com mapa aberto somente**. Novo painel
de Aumentar Pessoa no desktop e no Mobile/Mesa. O dono pode solicitar o slot
D1 Força, cancelamento/dispensa de seu próprio efeito; o Mestre autenticado
aprova/recusa no mesmo CAS. Pedido em si não gasta e não consulta ameaças,
AMF, mapa ou outros atores; outro jogador não vê o ID. O servidor valida
origem canônica do encontro, hash da ficha ativa travada, identidade e leases,
turno, ação de rodada completa, saco de componentes e estado; recusas não
alteram recursos. Sem novos campos confiáveis fornecidos pelo cliente. A
conjuração é pessoal, 1 rodada inteira, com duração 1 min/NC; continuidade
pelo recibo/verificador C2. Não abre cast genérico ou consulta global.

A geometria de vínculo agarrar/adesivo/engolfado só permite sobreposição
de corpos com vínculo legítimo, na mesma âncora e altura; AMF/redução não
teleporta para sair do agarrão. Reativação respeita envelope do corpo e
não ignora terceiros. Saída/entrada de agarrão staged considera o footprint
3D mesmo no mapa plano; saída de engolfamento usa a mesma malha adjacente
estrita. Se deslocamento forçado ou soltura não deixa volume legal, marca
arbitragem e não permite ações a partir da posição inconsistente; apenas
a nova localização real legal ou desobstrução resolve o marcador. Ações
compostas verticais, conjuração defensiva/AoO, receptores terceiros, demais
classes/hosts e cenas com fog/terrain permanecem sem suporte público.
Em vez de considerar todas as interações homologadas, o piloto mantém
fronteira explícita e permite adjudicação manual.

Provas: 32 focais (incluindo três novos cenários de vínculo, supressão e
deslocamento forçado; matriz Ramza, componentes desktop/mobile); TSC e lint
focais OK; suite completa 3.785 PASS (152 skips, 487 arquivos); PG 2/2 com pedido/recusa, aprovação GM/ACL/CAS, ciclo completo,
carry/dispensa e interrupção, sem mudar ficha global. Chrome real
Turbopack local (1280 e 390), duas campanhas sintéticas, três contas cada,
Ramza multiclasses Clérigo3/Inquisidor3/Servo6/Contemplativo1 NB com
exceção individual do próprio GM (nenhum relaxamento global), dois cliques
públicos de pedido+aprovação nas páginas oficiais. Prova de 1 slot D1,
tamanho médio durante cast, grande após rodada legítima com alcance 10 ft,
recarga e replay idempotente; ler fichas globais sintéticas por SQL confirmou
ambas intactas. Resolução de turnos por comandos oficiais; não foram cliques
de final de turno no browser. Seis screenshots locais, sem overflow.
Runner de Chrome original emitiu PASS nas duas resoluções, mas encerrou
por SIGTERM de limpeza devido a handles SSE; bancos/servidor parados e
credenciais descartadas. Harness agora inclui teardown limitado e prova
global SQL, sem credenciais no código. Não é GO de produção ampla:
porta pública é só Mesa GM, merece revisão serial antes de deploy e selo
deve permanecer honesto Consulta fora desse contexto.
