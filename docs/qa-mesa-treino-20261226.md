# Homologação Mesa GM, Lobby, Sandbox e Treino Tático — 26/12/2026

Base `d39604d`; PostgreSQL descartável em loopback, migrations oficiais, usuários e heróis sintéticos. Next/Turbopack local e Chromium headless independente (GM + 2 jogadores). Nenhum dado de produção consultado ou alterado. Evidências PNG preservadas fora da worktree em `mesa-qa-2612b-evidencias/`.

## Resultado

- 13 suítes de regressão (50 testes aprovados): vínculo multi-campanha, delegação, lease, recusa de oportunidade, deduplicação, IA/manual, isolamento de ficha, dry-run, reconnect e regras de lobby. As suites opt-in de banco foram rodadas separadamente.
- HTTP do Sandbox com campanha sintética, PvE/PvP, snapshot temporal e recusa de settlement não autorizado. Hash das tabelas oficiais idêntico antes e depois (`5ec9d2234f9497e318ba1e26b237b67632f0974100c25192b24ee30577e0210b`).
- PvP HTTP: 1×1, 2×2, 3×3, turnos humanos, presença/reentrada, ACL e rematch. O estado terminal para testar rematch foi simulado diretamente no banco descartável depois dos turnos reais; não representa uma partida completa.
- PvP no navegador: dois navegadores independentes, entrada pela UI, dois turnos humanos, ação fora do turno recusada e round 2 preservado ao recarregar.
- Mesa GM: vínculo, dois jogadores online, recusa de comando GM sem lease, bloqueio da tomada enquanto online, jogador ausente, concessão de controle manual pela UI, comando GM autorizado, retorno automático e turno reassumido pelo dono. Sem exceções pageerror observadas.
- Desktop 1280px e celular 390px: Arena Local, Treino Tático, Lobby PvP e projeção jogador/GM verificados, 11 screenshots.

## Ajustes

O Treino Tático agora tem CTA e etapa própria, sem cenários de homologação aparentes na seleção normal. Grupo demo explicitamente opt-in; cenários existentes preservados. Impacto por queda continua opcional e desligado por padrão. Treino usa cópia temporária da ficha, equipamentos locais, sem XP/loot persistente, sem progressão para próximo estágio após vitória. Seis testes de interface/engine passaram, incluindo vitória real com lobos e isolamento de alterações de equipamento.

O smoke de PvP comparava equipes antigas após reconexão e novo sorteio. Corrigido para comparar com equipes efetivamente usadas na partida, sem alterar regra de produto.

## Limites

Homologado localmente, não é validação do deploy nem do banco de produção, flags, latência real de internet ou OAuth externo. A homologação foi feita em base isolada antes da integração com outras frentes. Repetir gate após merge; sessão longa integral e múltiplas partidas reais não foram simuladas. O dev Webpack da base falhou por import `node:crypto`; o mesmo checkout funcionou com Turbopack.
