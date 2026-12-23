# Presença no lobby e na arena

Online significa que uma aba autenticada da sala ou da arena registrou presença nos últimos 125 segundos (inicializada ao criar, entrar, abrir revanche ou abrir a arena, e renovada por heartbeat). A contagem é de contas, não de abas. SSE solicita pulsos em segundo plano tanto no lobby quanto na arena; polling e retomada online também recuperam.

Quando um jogador perde conexão e o pulso expira em uma sala aberta (`open`), sua inscrição expirada é removida automaticamente. Se restarem outros jogadores ativos, o posto de anfitrião é transferido ao próximo por ordem de chegada quando necessário (e times PvP / prontidão são redefinidos). Se nenhum jogador ativo restar — ou quando o último participante clica em Sair — a sala aberta vazia é apagada do banco. Criar ou entrar em outra sala aberta também remove o jogador da sala aberta anterior, apagando-a caso fique vazia.

Salas já iniciadas (`running`) preservam seus participantes, o combate e a etapa/onda atual para que o grupo possa parar e continuar depois. A presença real dentro de `/arena/[id]` é renovada por `POST /api/lobby/[id]/presence` e limpa imediatamente (`{ active: false }`) ao sair ou fechar a aba:
- Quando há pelo menos 1 jogador dentro da arena, a sala aparece como **Em andamento** com a contagem real (`online/grupo na arena`).
- Quando 0 jogadores estão dentro e a arena ainda pode continuar, ela aparece como **Pausada** preservando a etapa atual (`Etapa X/8`), com botão **Continuar** para participantes.
- Quando a arena cooperativa termina (derrota ou vitória na etapa final com recompensa já liquidada) e fica vazia, aparece como **Encerrada**.
- Quem criou a sala (`hostId`) pode excluí-la a qualquer momento pelo botão **Excluir** (`DELETE /api/lobby/code/[code]` ou `DELETE /api/lobby/[id]`), removendo a sala e a arena associada sem afetar o XP/saque já salvo nos personagens.

## Deploy

A coluna `lobby_player.last_seen_at timestamptz` (migração 0008) já é utilizada sem necessidade de nova migração de schema. Salas abertas antigas sem presença ativa são removidas automaticamente na leitura da lista ou no cron de limpeza.
