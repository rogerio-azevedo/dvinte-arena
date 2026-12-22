# Campanha de Valdória pela rede

Etapa 3B local sobre o [núcleo 3A](campaign-save-core.md) em `7b2ec14`, integrado a `18555a8` em `d3a8a96`. O fluxo usa a Arena, o motor, a IA, o roteiro e a progressão existentes. A página solo e seu armazenamento continuam independentes.

## Como jogar no ambiente de validação

1. No lobby, abra **Campanha cooperativa**. Crie uma campanha com nome, apelido, classe, dificuldade e nível inicial. Abra a sessão. Use **Copiar link de convite**.
2. Cada pessoa autenticada abre o link, pede entrada e confirma o código curto com o anfitrião por um canal conhecido. O apelido é autodeclarado. O código ajuda a conferir o pedido. O servidor vincula a autorização à conta e ao UUID completo do pedido. A pessoa aceita o convite, escolhe a classe e entra na sessão.
3. O anfitrião ou coanfitrião marca até seis pessoas na sessão e confirma a formação. Apenas a formação recebe XP e itens ao vencer. Um herói novo recebe o menor nível entre os que permanecem, com XP no piso desse nível e kit inicial. Sem heróis em comum vale o nível inicial da campanha. Ao voltar, um herói existente recupera sua ficha.
4. A administração conduz cenas, escolhas, encontros e tentativas. Cada pessoa só controla seu herói, inclusive nas reações e no inventário. A entrada durante uma luta permite acompanhar. A troca de formação e equipamentos aguarda um intervalo entre encontros. Na derrota o grupo e o plano ficam congelados para a nova tentativa.
5. Use **Grupo** na Arena para voltar aos controles da mesa. **Salvar e encerrar sessão** preserva a última revisão confirmada, inclusive em combate. Ao reabrir, cada participante entra de novo. Recarregar durante uma sessão recupera o estado da conta. A saída de uma aba não transfere o controle.

## Contrato do servidor

- O diretório público continua reservado à Arena. O lobby aponta para `/lobby/campanhas`. Cada sessão de campanha funciona como sala privada e temporária, com identidade distinta da campanha. O link contém somente o ID estável da campanha. Nenhum código de sala pública concede acesso.
- `GET /api/coop` lista os vínculos próprios e convites aprovados vigentes. O convite dura 24 horas e só a conta de destino recebe a chave de aceite. Pedidos ainda sem aprovação não revelam título, sessão ou revisão. `POST /api/coop` cria com chave idempotente.
- `GET /api/coop/[id]` exige aceite e, enquanto a sessão estiver aberta, participação nessa sessão. `POST` recebe pedido de entrada, presença ou comando estrito com sessão, revisão e chave. Better Auth fornece o ator. O servidor verifica origem, limita o corpo a 2 KiB e usa respostas privadas sem cache. Criação e pedidos usam o limite distribuído compartilhado de dez tentativas por conta por janela de cinco minutos. Ações não consomem esse limite.
- Sob bloqueio da campanha, o serviço compara sessão e revisão, revalida poderes e registra uma única vez o comando, a ficha e os pagamentos. A chave repetida com o mesmo conteúdo recupera o recibo. Conflitos devolvem 409 e o cliente relê. O cliente repete uma falha de transporte com a mesma chave. O servidor aceita comandos, nunca snapshots fornecidos pelo navegador.
- `GET /api/coop/[id]/stream` só transmite o número da revisão e sinais de vida. A cada segundo verifica sessão de autenticação, validade, membro e adesão. O stream fecha em até 50 segundos. EventSource reconecta e a tela relê também por temporizador. O prazo real de encerramento da função depende da infraestrutura.
- Presença a cada oito segundos, indicador online por 45 segundos. Após 90 segundos desde o mais recente entre o início da vez e a última atividade do responsável, a administração pode solicitar explicitamente a passagem. O servidor escolhe entre encerrar a vez e recusar a reação e registra quem pediu. A reconexão e essa decisão usam o mesmo bloqueio. Não há personagem pilotado automaticamente por outra conta.

## Evidências locais e reprodução

Usar o [ambiente de teste do lobby](lobby-arena.md#reprodução-local) sem arquivos de configuração reais, com `LOBBY_PASSWORDS_ENABLED` ausente. Aplicar 0000 a 0006 exclusivamente ao banco descartável. A migração 0006 acrescenta cinco colunas anuláveis. Também foi ensaiada sobre 0005 com snapshot sintético do capítulo 2 na revisão 172, comparando igualdade de JSONB e revisão.

- `npm test -- --maxWorkers=3` cobre, entre outros casos, as quatro etapas jogáveis com seis guerreiros de nível 5 em Explorador. O teste passa cada comando pelo validador, restaura o estado a cada transição e verifica 48 pagamentos únicos em oito encontros. Esse percurso é simulado no domínio.
- `node --import ./scripts/lobby-local.mjs --import tsx scripts/campaign-postgres.ts` valida 172 revisões nas três primeiras sessões, A/B/C no capítulo 1, D na sessão seguinte sem retroativo, orçamento maior, reserva E, equipamento, coanfitrião, retomada, concorrência e recibos. A quarta sessão testa passagem de turno com relógios de presença envelhecidos em registros sintéticos.
- Após typegen, TypeScript e build, subir o servidor local da porta 3478 com o adaptador. Executar `node --import tsx scripts/coop-e2e.mjs`. Dois processos Chromium independentes em 1360 e 390 px validam diretório, pedido, aprovação, aceite, elenco, primeiro turno real, bloqueio de ações alheias, sincronização, recarga, nova sessão, repetição concorrente, logout com SSE aberto e preservação de um save solo previamente criado. Não executar cadastros de outros testes simultaneamente.
- Os testes da Arena continuam no roteiro anterior. A fixture local cria registros sintéticos com hash para verificar a entrada em salas pré-existentes. O endpoint público de criação protegida continua bloqueado.

## Antes de publicar

Buddy coordena a integração e a autorização de rollout. Conferir colisões no journal com outras branches, backup restaurável e migrações pendentes em ordem. A entrega completa requer 0004, 0005 e 0006 antes de abrir as rotas. Usar banco e credenciais exclusivos de homologação, bloquear versões antigas, testar HTTPS, origem, cookies, limites, custo de conexões SSE e reconexão no provedor. Manter criação protegida desligada conforme o [checklist de isolamento](lobby-release.md). Em reversão, fechar as rotas afetadas, preservar os dados e retornar a uma versão com ACL equivalente.

Ainda faltam ensaios em telefone físico e redes móveis, partida completa com usuários humanos, validação de carga e isolamento de URLs antigas. A troca de sessão foi imediata, sem aguardar uma noite. A administração pode revogar convites e tirar pessoas da formação. A expulsão permanente de membros já aceitos, transferência de propriedade e anonimização de contas com histórico exigem política própria. Após derrota obrigatória, uma nova tentativa requer que todos os heróis congelados retornem à sessão.
