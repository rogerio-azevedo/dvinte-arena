# Homologação local PvP Sandbox 3×3, partida completa e revanche — 26/12/2026

Base `83b10e3`. Complementa as quatro rodadas anteriores, sem alterar motor, dados reais ou flags de produção. PostgreSQL descartável loopback 56475, migrations oficiais; servidor Next local em 3482. Sete identidades sintéticas (seis participantes e GM separado), fichas nível 1 geradas pelo gerador normal, nenhum registro real.

## Gate reproduzível

`scripts/pvp-sandbox-3v3-browser-e2e.mjs`

- [x] Seis contextos Chromium independentes, cookies separados; todos ingressam na mesma sala via navegador.
- [x] Host escolhe herói autorizado da campanha, cinco restantes escolhem fichas globais, UI seleciona Sandbox misto; notas privadas não aparecem no catálogo, tentativa de selecionar herói alheio retorna 404.
- [x] Host ativa PvP, sorteia por nível, três azuis/três vermelhos; todos os seis confirmam pronto via UI. Não anfitrião recebe 403 na tentativa de start. Todos navegam para a mesma Arena.
- [x] Seis combatentes, três por time, seis builds temporárias `sbx_`; HP adversário projetado sem valores reais para as duas perspectivas e tentativa de controlar outro combatente recebe 403.
- [x] Primeiro turno real encerrado pelo botão da Arena na conta do dono, versão avança. As ações restantes são escolhidas por política tática do cliente QA e enviadas via HTTP autenticado de cada proprietário, não por IA de produção, sem forçar o encerramento, iniciativa, dano ou resultado no banco.
- [x] Partida encerrou naturalmente em `party_won`, rodada 4, 32 comandos legais incluindo o primeiro via UI. Nenhuma recompensa; endpoints de recompensa, próxima fase, equipamento e comércio retornaram 409; tentativa de salvar build Sandbox como global recebeu 403.
- [x] Hash SHA-256 do conjunto de fichas oficiais, characterProgress, gmHero e gmCampaign idêntico antes e após a partida e revanche: `3810fd57b228599bc52767320c40415a13ec533d87f02e2551648f7ecd87722c`. Inclui XP/itens: nenhum vazamento de progressão.
- [x] Vitória após reload em desktop 1280 e mobile 390 mostra explicitamente que PvP não concede XP, ouro nem itens. Não anfitrião recebe 403 na revanche; host abre revanche por botão real. Mesmo código de sala, seis participantes, times intactos, arena anterior desvinculada e ready limpo.
- [x] Sem overflow nos seis checkpoints visuais e sem exceções pageerror. Um único Chromium com seis contextos; após entrar na Arena, páginas 3D não necessárias foram fechadas para poupar memória, preservando sessão HTTP delas. A primeira tentativa do harness tinha espera de resposta desacoplada do clique; corrigida com espera/ativação do botão e Promise.all. Reteste confirmou clique real; sem regressão de produto comprovada.

## Escopo e pendências

Homologação local integrada: não equivale a seis humanos jogando todos os turnos no navegador, teste de rede externa, deploy produção nem homologação de uma campanha real. As rodadas anteriores confirmaram lobby com senha existente/retorno, coop com roster 3→4 entre encontros, ausência/reassumir/pausa/restart real e SSE, por dados descartáveis. Os planos completos continuam ativos para piloto/flags por ambiente, criação de sala protegida com flag habilitada, testes humanos de longa duração e demais itens P2/P3 ainda não testados. Não repetir implementação das bases já entregues.

Reprodução com banco descartável migrado, servidor local correspondente, flags `GM_CAMPAIGN_ENABLED=true GM_HERO_BINDING_ENABLED=true ARENA_CAMPAIGN_SANDBOX_ENABLED=true` apenas na fixture:

```sh
export DATABASE_URL=postgresql://lobbyqa@127.0.0.1:56475/lobbyqa
export BETTER_AUTH_URL=http://127.0.0.1:3482
NODE_PATH=/caminho/node_modules CHROMIUM=/caminho/chrome QA=/tmp/qa-local node --import tsx scripts/pvp-sandbox-3v3-browser-e2e.mjs
```
