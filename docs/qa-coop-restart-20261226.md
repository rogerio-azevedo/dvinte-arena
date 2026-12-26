# Terceira homologação — co-op persistente de Valdória e reinicialização real
**Base: `d265bc0` (26/12/2026).** Complementa a [homologação Mesa/Lobby anterior](qa-mesa-segunda-20261226.md). Rodada executada no computador cloud com PostgreSQL genuíno 17.7 descartável, migrations oficiais do zero, Next 16/Turbopack em loopback, cinco contas sintéticas. Nenhuma conexão com produção, alteração de ficha/XP real ou manipulação direta de combate/checkpoint no banco. SQL apenas para verificação e leitura autoritativa; cada comando de jogador foi enviado por HTTP com sua própria conta.

## Resultados observados na execução original

1. A/B/C ingressaram e escolheram três heróis nível 10; ficha global sintética importada por A com ID distinto do clone de campanha. Membro comum não muda roster; intruso recebe 404 no snapshot/SSE. Capítulo 1 completo por 33 comandos HTTP (turnos efetivos, jogadores sintéticos pilotados pela IA de teste, não humanos). Três liquidações, e fechar sessão preservou party, progresso e ficha global.
2. **Reinicialização real:** Next encerrado, PostgreSQL parado graciosamente, seis segundos sem serviços; reabertos com mesmo data directory, novo processo Next e novos logins. Revisão, checkpoint do Cap.1, fichas e recompensas recuperados exatamente. Co-host C abriu nova sessão sem presença do dono.
3. A/C/D escalaram próximo encontro enquanto B ficou ausente. D iniciou no menor nível dos participantes que permanecem (10), XP mínimo desse nível e nenhum registro retroativo. A/C intactos, ficha original de B preservada. B não lê snapshot/SSE antes de entrar na sessão; D não pode encerrar.
4. Cap.2 iniciou com três PCs e checkpoint de três. B entrou durante batalha; tentativa de alterar roster retornou 409, agir por outro herói retornou 404. Vitória por 37 comandos HTTP e três novos registros de liquidação, sem recompensa de B. Após avançar o resultado, co-host mudou roster entre encontros; B voltou com ficha original, e combate seguinte congelou quatro heróis. Recompensas prévias e ficha global permaneceram iguais.
5. **Restart em combate ativo:** Next e PostgreSQL encerrados e reabertos; nova autenticação recuperou mesma sessão, revisão, CombatState integral, party e recompensas. SSE retornou a revisão atual; ação efetiva do dono avançou revisão, replay da mesma chave retornou recibo idêntico, sem duplicar estado ou recompensas. Reteste de SSE imediato também aprovado.
6. `lib/server/campaign/online.test.ts` e `lib/server/campaign/rules.test.ts`: 10 testes passaram. ESLint e TypeScript aprovados (heap Node 4096 MB na cloud).

A execução original gerou commit local cloud `477e119de3f92c5244fc744e8b1578972366f67b`; o disco cloud foi recriado, portanto o teste e este registro foram reconstruídos a partir da execução observada no Mac, sem recuperar raw logs ou credenciais sintéticas do cloud. Não houve correção de código de produto nesta rodada.

## Reproduzir

O script exige URL exata de banco descartável `postgresql://lobbyqa@127.0.0.1:56472/lobbyqa` e Next em `http://127.0.0.1:3478`. Configure `BETTER_AUTH_SECRET` descartável fixo entre reinícios, aplique as migrations, preserve arquivo de estado **fora do repositório** (modo 0600, credenciais exclusivamente sintéticas, sem cookies).

```sh
export DATABASE_URL=postgresql://lobbyqa@127.0.0.1:56472/lobbyqa
export BETTER_AUTH_URL=http://127.0.0.1:3478
export QA_STATE_PATH=/tmp/qa-coop-restart-synthetic.json
node --import tsx scripts/coop-roster-restart-e2e.ts before
# Pare e reinicie os dois serviços no mesmo data directory e secret.
node --import tsx scripts/coop-roster-restart-e2e.ts after
# Pare e reinicie os dois serviços outra vez, durante o combate ativo.
node --import tsx scripts/coop-roster-restart-e2e.ts verify-active
```

A opção `snapshot-active` recaptura um checkpoint ativo da fixture para repetir somente o segundo restart. A cloud exigiu ambas as fases e processos na mesma chamada de shell (namespace de rede isolada); todos os serviços foram parados ao finalizar.

## Limites
Não foi sessão humana de horas nem validação de deploy/flags reais; persistência foi validada com reinícios reais separados por segundos, ações HTTP e estado ativo. Não houve teste visual adicional (rodadas anteriores cobriram desktop/390px, senha, reconnect e Mesa GM). Cap.1 completo, Cap.2 um encontro vencido e próximo iniciado com 4 PCs. Sessões humanas longas, todos os capítulos, capacidade simultânea sob carga real, jornada visual e privacidade de todos os handouts/cues GM/P2/P3 ainda são gates separados.
