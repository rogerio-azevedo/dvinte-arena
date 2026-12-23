# Presença no lobby

Vaga ocupada é inscrição e continua reservada mesmo sem conexão. Online significa que uma aba autenticada da sala registrou um pulso nos últimos 125 segundos. A contagem é de contas, não de abas. Uma aba fechada não faz logout nem altera anfitrião. SSE solicita pulsos em segundo plano; polling e retomada online também recuperam. Aba suspensa pelo sistema, máquina desligada ou perda de conexão fazem o pulso expirar. Um pronto antigo deixa de aparecer e é zerado no primeiro pulso após expirar. O host não pode iniciar se algum inscrito estiver offline.

## Deploy

A migração só adiciona `lobby_player.last_seen_at timestamptz` anulável. Não faz backfill: ninguém está online até abrir a sala. Deploy antigo ignora a coluna. Novo deploy necessita da coluna; aplicar a migração no ambiente alvo antes de promover, usando `npm run db:migrate` depois de validar o journal. Quando integrado após PvP (0007), esta mudança entra como 0008. Nada remove inscrições ou altera saves.
