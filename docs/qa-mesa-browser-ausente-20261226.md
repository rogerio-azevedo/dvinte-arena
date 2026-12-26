# Homologação browser — IA de jogador ausente, devolução e SSE (26/12/2026)
Base `9ebc61a` em worktree isolada, PostgreSQL descartável 56474, Next/Turbopack 3481, três contas sintéticas/contextos Chromium independentes (GM 1280px, dois jogadores 390px). Migrations oficiais do zero. Nenhuma conexão com produção, nenhuma edição de iniciativa/turno no banco. Fixtures de convite, encontro e opt-in criadas por store/API normal; ações de controle e retorno efetivamente pelo navegador. Complementa as homologações anteriores de Mesa/Lobby e coop.

## Regressão encontrada e corrigida

O SSE de presença invalida a projeção sem necessariamente avançar a revisão do combate. O cursor de **apresentação** descartava como duplicado o snapshot completo de mesma revisão. Assim o backend já confirmava jogador ausente, mas a UI GM continuava com o botão Assumir temporariamente desabilitado até uma reconexão periódica do SSE (cerca de 50 s na reprodução inicial).

Correção mínima em `SessionTableClient`: quando o cursor descarta duplicata de mesma revisão, atualizar somente metadados voláteis autenticados de membros/presença/preferências, leases e avisos da mesma perspectiva/run; conservar o objeto de combate e o epoch de apresentação. Revisão antiga e perspectiva diferente não sobrescrevem o snapshot atual. Nenhuma mudança de autorização, motor ou regra.

O teste focal com o código original **falhou como esperado** ao aguardar botão habilitado ao receber evento de presença da mesma revisão. O código corrigido aprovou 13 testes nas suites SessionTableClient e campaign-presentation, inclusive ida e volta online/ausente/online sem reset ou replay. Browser depois do fix registrou atualização em **1173 ms**, mesma revisão de combate e sem precisar esperar reconexão.

## Browser aprovado
- Dois jogadores online e SSE ativos; não permite substituir PC online.
- Saída física da página gera pagehide/leave, confirmação de ausência e botão de takeover disponível na mesma revisão em 1173 ms.
- GM concede Automático — IA local, Até o jogador retornar, via modal real. IA executa turno natural; repetir request idempotente da UI retorna mesmo recibo e CombatState exatamente igual.
- Segundo jogador fica offline/reconecta; SSE abre outra conexão e snapshot recebe revisão atual.
- Jogador que saiu retorna à mesa; lease é automaticamente recuperado pelo dono, estado de combate preservado. Comando antigo do GM retorna 409; nova IA sem concessão após retorno é recusada (400).
- Avançando turnos naturais, dono volta à iniciativa original e encerra seu turno pela ActionBar mobile real. Replay da request do dono não duplica ação.
- GM pausa usando UI, os três browsers recarregam, GM retoma pela UI; CombatState permanece idêntico.
- Sem pageerror/overflow; quatro screenshots preservados em pasta de evidência fora da worktree. ESLint e TypeScript aprovados.

## Reproduzir
`scripts/gm-browser-absent-ai-e2e.mjs`, com PostgreSQL real exclusivamente descartável e guard de URL, browser headless. Exportar:
```sh
export DATABASE_URL=postgresql://lobbyqa@127.0.0.1:56474/lobbyqa
export BETTER_AUTH_URL=http://127.0.0.1:3481
export GM_CAMPAIGN_ENABLED=true GM_PC_TEMPORARY_CONTROL_ENABLED=true
export CHROMIUM=/caminho/chrome
export QA=/tmp/qa-mesa-browser
node --import tsx scripts/gm-browser-absent-ai-e2e.mjs
```
Configurar secret de QA, aplicar migrations, iniciar Next local correspondente, disponibilizar playwright-core via NODE_PATH. Aguardar compilação inicial. Não confundir estes resultados com testes de deploy, contas reais, partidas longas ou piloto; flags e demais gates P2/P3 continuam separados.
