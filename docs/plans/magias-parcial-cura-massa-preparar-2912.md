# Preparar grupo na História — cura em massa com seleção explícita

Base produção `f65b82f0`. Lacuna reproduzida na superfície **fora de
combate**: o motor P1B e a rota Story já aceitam `targetIds`, mas a
interface Preparar grupo sempre renderizava um único select e enviava
apenas `targetId`. O preparo ou a conversão de Cura em Massa acabava
curando somente o aliado selecionado, mesmo com vários feridos.
Não é prova de que a queixa anterior do Diego ocorreu neste host
específico; o fluxo dentro do combate já tem seletor distinto.

## Entrega estreita
- Curas em massa P1B (leve/moderada/grave/crítica e Cura Completa em
  Massa), preparadas/espontâneas conforme disponibilidade; conversão
  clerical que já era legal pelo motor. Escolha explícita sem
  selecionar automaticamente o grupo, seleção de um ou mais alvos,
  contador, confirmação dos nomes e um único preparo/slot/6 segundos.
- Modelo de opções derivado do estado sintético já usado pelo host,
  do NC efetivo (progressão do preparo/conversão), limite P1B e limite
  de 24 do DTO. Relação par-a-par só de aliados elegíveis, de acordo
  com a distância do motor. O executor continua sendo a autoridade
  para posição, alvos, RM, slot, ACL e validação. Sem ler/inferir alvos
  ocultos. Desabilita alvo incompatível ou excedente; confirmação de
  revisão antiga exige nova seleção. As conversões após as primeiras
  oito não ficam mais escondidas permanentemente.
- Não amplia Vigor/Círculo Vigoroso em exploração: o relógio atual
  expira efeitos mas não liquida cura acelerada ao longo do tempo;
  essa interação exige plano cronológico separado (sem cura grátis).
  Não muda P3/rolagem de combate, metamagia, flags, DDL, fichas reais
  ou selos de cobertura.

## Evidência local
34/34 focais (quatro suítes): UI real de Preparar grupo usa C7
Cura Grave em Massa e conversão C5 de Coluna de Chamas em Cura Leve
em Massa, dois alvos + terceiro excluído, confirmação explícita,
consumo exato, 6s, ledger uma conjuração, reload local conserva
PV e slot gasto, repetição rejeitada, revisão obsoleta bloqueada.
Pós-combate: posições do tabuleiro real hidratadas (dois aliados
legalmente no alcance do conjurador, mas incompatíveis entre si),
alvo desconhecido/duplicado/fora de dispersão rejeitado sem alteração,
owner ACL de cooperativo, PV sincronizados no tabuleiro e vitais.
Regressão P1B e DMM existentes.

## Gate restante
Typegen/TypeScript integral e ESLint focal PASS (0 erros/avisos). Antes de publicação, full/build integrado,
PG descartável real com dois jogadores Story Coop e retry
idempotente de mesmo requestKey, rejeição de revisão/dono errado e
global intacta. Chrome local/Coop 1280/390, abertura de Preparar
grupo, seleção de dois, exclusão do terceiro, confirmação/novo snapshot
e reload. Provar RM/P3 (quando disponível no host) separadamente;
a cura fora de combate permanece usando a arbitragem existente.
Selo Parcial preservado até gate de todas as superfícies. Sem deploy.
