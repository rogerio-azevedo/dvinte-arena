# Magias Parciais — Remover Paralisia P3 (29/12)

Base pública `d383dd0e`. Auditoria rápida dos selos: 618 no catálogo,
61 Automatizadas, **64 Parciais**, 493 Consulta. O objetivo não é inflar
selos; as rotas prioritárias de Ramza/Summit ainda exigem variantes e
homologação por host. O recorte escolhido corrige um defeito observável
de agência, com o mesmo motor de combate e sem piloto/DDL novo.

| Magia/família | Limite de partida | Próximo recorte |
|---|---|---|
| Remover Paralisia | 1 alvo homologado Online; TR 2–4 automático mesmo em PC | P3 individual por efeito, Mesa comprovada nesta etapa |
| Cura em Massa (C5–8/C9) | seleção explícita Online, Story Coop PG prévio | ampliar QA Mesa/Story, RM e inimigos, não refazer handler |
| Dissipar Magia Maior | teste de NC automático, interação de objetos/contramágica pendente | P3, identidade de objeto |
| Armadura Luminosa Maior | armadura/brilho e sacrifício no combate; relógio e antimagia incompletos | supressão/ciclo, sem remover custo |
| Vestimenta Mágica/Espinhos | peça equipada/arma de madeira, objetos avulsos e RD dupla incompletos | escolha de instância e regras específicas |
| Resistência à Magia | efeito e pré-buff, baixar voluntariamente ainda pendente | ação de baixar RM e janela de duração |
| Círculos/defesas | aura/defesa existente; geometria, controle contínuo e barreira | completar sem fingir nova invocação |

## Alteração comprovada

- Em combate com P3 habilitado, Remover Paralisia em 2–4 criaturas
  abre novo TR para cada efeito elegível com CD e tipo original
  conhecidos. O próprio dono rola (ou timeout configurado); IA segue
  RNG canônico. Nenhuma rolagem anterior em silêncio. O bônus de
  resistência é +4 para dois, +2 para três/quatro, líquido sem acumular
  com resistência existente. Contexto da origem (magia/habilidade,
  escola/descritor e proteção do alinhamento quando identificado).
- Slot preparado C2 exato gasto uma vez; pedidos canônicos com
  identidade do efeito, reaproveitam timer, ACL, projeção e journal
  P3 existentes. Reload, retry e cancelamento de efeito removido
  não repetem dado/débito; alvos fora da seleção intactos. Sucesso
  encerra apenas o efeito testado, conserva causas concorrentes e
  paralisia por FOR/DES zero. Não consome ação/turno de quem recebe
  a magia. A regra automática de um alvo continua sem novo TR.
- P3 sem CD/tipo original conhecido exige arbitragem explícita em
  vez de inventar CD 15; não restaura atributo zero. Antimagia na
  criatura impede o efeito. Combate legado sem P3 conserva contrato
  anterior (inclusive replay sem P3).
- Não é prova de todos os casos: 3–4 alvos cobertos no motor, Mesa
  real para dois alvos, demais superfícies ainda requerem Chrome/PG;
  condições sem testemunho original e combinações especiais manuais.
  Selo permanece **Parcial**, agora metadata explicita Mesa.

## Gates

- 33 focais em 3 suítes, incluindo P1B, P3 e matriz; **4.167 testes em
  526 suítes** no Vitest completo, 198 testes/83 suítes conditional skips;
  typegen/TSC integral, lint 0 erros/32 warnings conhecidos.
- PostgreSQL descartável loopback 44 migrações, cenário Mesa com dois
  donos e GM: pedido/slot exato, GM e colega negados ao rolar pelo dono,
  replay idempotente, alvo excluído, fichas globais byte-equivalentes.
- Chrome real Next START desktop 1280 e mobile 390: **2/2** Mesa
  (seleção real de C2 #2 e 2 alvos, terceiro não selecionado; caster
  lento e aliado paralisado com efeitos sintéticos estruturados).
  Desktop narrativa sem prazo, cada jogador clicou Rolar d20; mobile
  timer 10s, reload e timeout real. Resultado de cada TR correspondeu
  ao efeito, sem duplicar resolução. Sem pageerrors/overflow.
  Fixture de condição inicial inserida apenas no banco descartável,
  não prova a conjuração original de Lentidão/Imobilizar neste ensaio.
- Next build verde dessa implementação antes do ajuste de metadados
  pós-Chrome; matriz/TSC/lint/full reexecutados posteriormente.
  PG/Next/fixtures encerrados. Nenhuma alteração em produção, flags,
  fichas reais ou Drizzle. Sem push/deploy.
