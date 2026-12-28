# Manto do Deslocamento Maior — piloto Mesa GM

Checkpoint candidato após `03dca095` (Arena Coop Sandbox). **NO-GO para cobertura plena.** Sem deploy, migration, escrita em dados de jogadores ou habilitação automática.

## Contrato piloto

- Flag de servidor `GM_MAJOR_CLOAK_PILOT_ENABLED` OFF por padrão; Mestre deve marcar explicitamente a opção de piloto ao iniciar o encontro. UI informa que o piloto preserva saldo e não recarrega automaticamente.
- Somente portador PC com instância física equipada canônica única. O dono autenticado usa a ação padrão; o Mestre, colega, IA, peer lease ou MCP não podem consumir a reserva diretamente. O engine exige prova exclusiva do host com ator e run exatos, não campos declarados pelo cliente.
- Histórico durável dos `gm_encounter_run` com receipts do mesmo contexto da campanha, selecionado dentro da transação de `start_encounter`, que já trava economia da campanha. Outro run com ledger ainda ativo/pausado bloqueia o piloto. Históricos divergentes, identidade incorreta ou fork de receipts falham fechados. Instância transferida conserva seus receipts; novo run desativa aura e nunca devolve rodadas.
- Revisão da sessão, envelope idempotente e identidade do run impedem retries atrasados em novo encontro. O registro do encontro e sua revisão comitam juntos, sem alterar dados globais. O Manto segue o runtime SRD existente: 50% pós-CA, supressão adequada, orçamento máximo de 15 rodadas no intervalo do portador.
- Projeção exata só para dono real ou GM; o log público da Mesa e a projeção dos demais não contêm saldo. Não duplicar contador em snapshot delegado.
- A Mesa tem relógio de exploração local à sessão e `spellRestEpoch`, mas isso não prova uma fronteira diária global da campanha. Portanto, o piloto tem um único epoch **sem rollover**; não recarrega por descanso de 8h, sessão nova, rematch, encerramento ou reimportação. Não usar essa limitação como regra final: o próximo contrato deve oferecer dia autoritativo, inclusive transferência, continuidade de calendário, restauração e manutenção. Se o flag do piloto for desligado no meio de encontro, não se aceita novo comando, mas efeitos previamente legitimamente ativados continuam consumindo seus intervalos até expiração/desativação.

## QA

- PG15 descartável local dvinte_mesa_cloak_qa (migrations vigentes), três contas sintéticas BetterAuth, transações reais de sessão e iniciativa, opt-in GM, flag OFF rejeitada, autorização proprietário, aplicação direta sem prova recusada, retry idempotente, projeções, novo encontro com saldo preservado após descanso de 8h, comando de run antigo rejeitado com turno válido, segundo uso e nova sessão mantendo ambos os receipts, ficha global intacta: 1/1.
- 26 focais em quatro suítes de UI/controle e runtime, incluindo ação real do SessionTableClient em jsdom com 3D mockado; 1/1 contrato adicional com transferência da instância e histórico divergente/run pausado. TSC e lint focal sem erros (warning preexistente `living`).
- Falta Chrome real 2 contas desktop/mobile, integração serial e full regressão após merge. A Arena Coop Sandbox anterior teve 3.762 testes completos aprovados e PG próprio 1/1.
- Continua fora do escopo: diária real da Mesa, Arena Multiplayer global/PvP, Story Solo/Coop e d100 manual P3. Não promover badge nem anunciar fim de todos os encantamentos.
