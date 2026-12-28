# Aumentar Pessoa (F3-B): ciclo físico estrito após settlement host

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
