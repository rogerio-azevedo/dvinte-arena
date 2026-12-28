# Doença Plena (Harm): auditoria do piso de PV — 28/12

Base 8337ea99. Fontes: D&D 3.5 FAQ oficial WotC (30/06/2008), p.83:
https://www.d20pfsrd.com/wp-content/uploads/sites/12/2017/01/Main35FAQv06302008.pdf#page=83 .
Livro do Jogador 3.5 p.145, PV temporários perdem-se antes dos reais:
https://www.rpg.korliane.org/DnD/Player/Player%27s%20Handbook.%20Core%20Rulebook%20I%20v.3.5.pdf#page=145 .
Contrato SRD local em lib/rules/spells/p6-damage/specs.ts: Clérigo C6/Destruição D6, toque, Vontade metade, RM sim.

A NC13, 130 de dano bruto, 65 passando Vontade, limitado a deixar ao menos 1 PV real. Alvo com 17 PV e sem reserva perde apenas 16; isso não é bug. Alvo com 200 perde 130 ou 65. A reserva de PV temporários deve absorver antes do piso real: 17 PV + 20 temporários perde 36 se falha no save; antes o motor limitava a 16 e consumia apenas parte da reserva.

A correção é compartilhada pelo plano puro e adapter real, usando saldo absorvível comprovado. Não altera RM, toque, AMF, imunidades, escopo de alvo, custo, críticos, slot ou outros efeitos. Não introduz regra genérica de dano maciço (o FAQ também a discute, mas é outra decisão do Mestre).

Prova focal engine sintético: NC13, ambos resultados Vontade, baixo/alto PV, múltiplas reservas, 1 PV e normal/domínio. Teste PG real em lib/server/gm-campaign/harm-floor-db.test.ts, requer HARM_QA_DATABASE_URL apontando exclusivamente a 127.0.0.1/dvinte_harm_qa. Setup sintético scripts/harm-qa-fixture.ts exige HARM_QA_DISPOSABLE=YES. QA browser separado usa os próprios cliques para conjurar e observar save automático do NPC; não substitui QA real com fixture. Harm P6 atual só solicita rolagem manual a jogadores humanos; NPC controlado pelo GM resolve Vontade automaticamente. Continuação humana é coberta pela focal engine; o browser não simula uma rolagem inexistente. Nenhum banco real. PG/Chrome e gate final ainda pendentes; não modifica badge.
