# Presença no lobby

Online significa que uma aba autenticada da sala registrou presença nos últimos 125 segundos (inicializada ao criar, entrar ou abrir revanche, e renovada por heartbeat). A contagem é de contas, não de abas. SSE solicita pulsos em segundo plano; polling e retomada online também recuperam.

Quando um jogador perde conexão e o pulso expira em uma sala aberta (`open`), sua inscrição expirada é removida automaticamente. Se restarem outros jogadores ativos, o posto de anfitrião é transferido ao próximo por ordem de chegada quando necessário (e times PvP / prontidão são redefinidos). Se nenhum jogador ativo restar — ou quando o último participante clica em Sair — a sala aberta vazia é apagada do banco. Criar ou entrar em outra sala aberta também remove o jogador da sala aberta anterior, apagando-a caso fique vazia. Salas em andamento (`running`) preservam seus participantes durante o combate.

## Deploy

A coluna `lobby_player.last_seen_at timestamptz` (migração 0008) já é utilizada sem necessidade de nova migração de schema. Salas abertas antigas sem presença ativa são removidas automaticamente na leitura da lista ou no cron de limpeza.
