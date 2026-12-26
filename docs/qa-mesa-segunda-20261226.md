# Segunda homologação Mesa GM e lobby protegido — 26/12/2026

Base `faca139`. Complementa [a primeira homologação](qa-mesa-treino-20261226.md), sem alterar motor, dados reais ou flags de produção. PostgreSQL descartável loopback 56472, migrations oficiais; servidor Next/Turbopack loopback 3478. Conta, campanha, unidades, heróis e senhas inteiramente sintéticos. A validação da Mesa usa comandos HTTP reais; só a criação inicial do encontro/convite/fichas usa as chamadas de store normais. Não força iniciativa nem modifica combate diretamente no banco.

## Mesa GM — novo smoke HTTP

`scripts/gm-session-resume-e2e.ts`

- [x] GM, dois jogadores e intruso autenticados de forma independente.
- [x] Unidade oculta, notas privadas, rolagem GM secreta e sussurro: ausentes no payload dos jogadores não autorizados; o destinatário do sussurro o recebe. Seed/RNG zerados na projeção. Intruso recebe 404 para snapshot e SSE.
- [x] Dois comandos GM concorrentes na mesma revisão: exatamente um aceito, outro 409, repetição da chave idempotente não duplica o evento.
- [x] Presença real via heartbeat/leave do cliente; opt-in do jogador; lease IA local até retorno. Turnos naturais até a vez do herói (sem forçar DB), GM manual rejeitado por modo incompatível, IA executa turno, retorno revoga lease e devolve controle.
- [x] Pausa mantém CombatState exatamente igual ao anterior; dois novos logins recuperam sessão pausada; jogador recebe 409 e não consegue retomar; GM retoma e CombatState permanece exatamente igual.
- [x] SSE real, recebendo revisão; revogação através da rota HTTP de membros interrompe stream já aberto; novo snapshot/stream retorna 404.

## Lobby — novo smoke Chromium desktop e mobile

`scripts/lobby-protected-resume-e2e.mjs`, dois contextos de navegador independentes:

- [x] Sala protegida existente: a criação da fixture pelo store é necessária porque a flag de criação de novas salas com senha ficou desligada no ambiente de teste.
- [x] Senha incorreta via UI negada e acesso por id retorna 404 antes de ingressar; senha correta libera entrada.
- [x] Reload preserva membership; convidado não pode iniciar (403).
- [x] Ambos selecionam ficha pela UI e marcam pronto; host inicia; ambos entram na mesma Arena PvE.
- [x] Um turno real por HTTP com autorização de actor; non-owner recebe 403.
- [x] Jogador reabre link da sala em execução e volta à mesma Arena, mesma versão e CombatState idêntico ao recebido após o turno.
- [x] 390/1280 sem overflow ou exceções pageerror; 3 screenshots. Indicador Next dev ocultado somente no contexto de teste, pois cobria o botão Estou pronto.

## Regressões

- 8 testes de banco aprovados nas suites de controle de PC ausente, isolamento de ficha e encerramento/reparo de sessão.
- 1 teste MCP sessão/delegação end-to-end aprovado em um banco descartável novo (a primeira tentativa reutilizou uma chave JWT sintética criptografada por outra configuração; novo banco resolveu a fixture, não houve alteração de código de autenticação).
- lint e TypeScript aprovados.
- Nenhuma regressão de produto confirmada nesta rodada. Novos scripts de aceite e documentação apenas.

## Limites e próxima etapa

Esta é homologação local, não um teste do deploy, contas reais ou flags do piloto. A pausa/retomada foi checada em novos logins no mesmo servidor, não após horas reais ou restart do servidor. Uma partida PvE completa, mudança de roster entre encontros no co-op persistente, sigilo de todos os tipos de handouts/assets/cues nas projeções SSR/RSC, intervenções avançadas, direção P2/P3 e homologação de campanha real continuam abertas. A primeira homologação cobre manual lease via UI, Sandbox PvE/PvP e ausência de persistência de XP/loot/ficha. Repetir gate integrado em ambiente piloto antes de marcar todo plano como encerrado.

Comandos para reproduzir, usando os valores de loopback guardados nos scripts e ambiente descartável já migrado:

```sh
npx tsx scripts/gm-session-resume-e2e.ts
NODE_PATH=/caminho/playwright-core/node_modules CHROMIUM=/caminho/chrome QA=/tmp/qa-local node --import tsx scripts/lobby-protected-resume-e2e.mjs
```

Evidências da rodada local: `mesa-qa-segunda-2612-evidencias/` fora da worktree, com logs e screenshots.
