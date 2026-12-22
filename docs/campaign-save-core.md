# Campanha persistente de Valdória

O [checkpoint 3B](campaign-online.md) acrescenta o transporte e a mesa jogável. A descrição abaixo registra a base histórica em `7b2ec14`.

## Alcance da etapa 3A

Este incremento fornece um serviço TypeScript interno com persistência e testes no PostgreSQL. Nenhuma rota, tela, flag ou ação do lobby o publica. A campanha local mantém o formato v1, o armazenamento e os componentes atuais. Naquela etapa o lobby ainda exibia **Em breve**. A publicação da Arena usa o [checklist separado](lobby-release.md), sem depender de 0005.

### O que sobrevive ao fim da sala

| Registro | Responsabilidade |
| --- | --- |
| campaign | UUID próprio, proprietário, chave de criação, revisão, roteiro, configuração, escala ordenada, checkpoint e combate em curso. A revisão começa em 1. |
| campaign_member | Convite pendente vinculado a uma conta ou membro aceito, delegação explícita, classe escolhida e ficha exclusiva da campanha. A ficha de ausente fica na mesma linha. |
| campaign_session | UUID temporário, quem abriu, participantes admitidos e datas. Índice parcial limita a uma sessão aberta. A presença aqui significa adesão à sessão, sem detecção de desconexão. |
| campaign_event | Um comando por revisão. Chave única por campanha, ator e pedido. Registra a sessão e o conteúdo da operação sem o token de aceite em claro. |
| campaign_reward | Uma linha por campanha, encontro e herói elegível, com conta, XP e itens recebidos. Identificadores de encontro precisam permanecer únicos no roteiro. |

Não há FK para o lobby ou a ficha global. Encerrar sessão mantém o snapshot inclusive no meio de uma batalha. Na próxima sessão o participante reassume o mesmo herói após entrar. O proprietário permanece dono. O coanfitrião pode abrir a sessão sem o proprietário. Nenhum participante herda poderes por ausência. As FKs de conta preservam histórico e podem bloquear exclusão de usuários. Definir anonimização e transferência antes de liberar o piloto.

### Fluxo e autorização

1. O chamador confiável extrai a identidade da conta do campo user.id da sessão autenticada. Nunca aceitar actorId do corpo. createCampaign usa chave de criação por proprietário. myCampaigns mostra apenas vínculos da conta e convites pendentes não expirados. readCampaign exige aceite e, durante sessão aberta, participação nessa sessão.
2. executeCampaign recebe campanha, sessão esperada ou null, revisão esperada, chave idempotente e comando. A transação bloqueia a campanha, confirma o vínculo, compara o pedido com o evento anterior e verifica revisão e sessão. Replay idêntico retorna recibo da operação sem reaplicá-la. Uma chave reaproveitada para outro pedido ou revisão obsoleta exige ressincronização. Reentrada já registrada não altera a revisão. Ler o estado atual depois do recibo.
3. Somente o proprietário delega. Anfitriões convidam, revogam convites pendentes, abrem e encerram sessões, escolhem a escala e conduzem a história. O UUID de convite é vinculado ao destinatário e vence em 24 horas. O aceite registra a classe e consome o convite. O ingresso na sessão é separado da escala, inclusive durante uma luta.
4. A escala exige de um a seis membros distintos presentes. Quem entra pela primeira vez recebe um kit da classe e o menor nível entre os ativos que permanecem, ou o nível inicial na ausência deles. O XP de criação corresponde ao piso daquele nível. Ausentes não perdem a ficha nem alteram o orçamento. Uma troca exige fim da luta e avanço do resultado até o próximo checkpoint.
5. A camada de regras adapta o progresso ao tipo em memória usado pelas funções puras de storage e journey. O discriminador local-pilot só existe nesse adaptador. A campanha online não chama localStorage, o parser de recuperação local ou a progressão global. O servidor usa o motor existente, a iniciativa, o dono da unidade ou reação, a IA dos monstros e a progressão real. O jogador só altera o equipamento do próprio herói. O cliente nunca fornece um resultado, ficha, valor de prêmio ou snapshot.
6. No início, congelar grupo, plano adaptativo, dificuldade e seed. Retry usa o plano salvo. O orçamento segue a fórmula atual do projeto, baseada em níveis, composição e dificuldade. Não adicionamos um fator novo para valor de equipamentos. Na vitória, as fichas calculadas pelo motor, os recibos de recompensa, o snapshot e o evento são gravados na mesma transação. O livro de recompensas registra o ganho de XP e as adições à mochila. O consumo de itens é aplicado pelo motor.

### Compatibilidade e validação

A migração Drizzle 0005 é aditiva sobre 0004. Testada a partir de banco vazio e de 0004 com sala e usuário sintéticos. Os esquemas exportados coincidiram. Não aplicar 0005 junto com o lançamento do diretório. Antes de integrar, verificar a numeração e o journal.

O formato online 1 guarda roster e progress. O teste de evolução usa um formato 0 sintético com activeUserIds. A leitura converte em memória e o próximo comando válido persiste o formato atual. Não existia um save cooperativo histórico a importar. Versões desconhecidas, perda de vínculo da ficha ou divergência entre checkpoint e combate bloqueiam o acesso sem reset. O serviço ainda precisa de validação completa do contrato HTTP antes de receber dados externos.

Reprodução conforme [ambiente local do lobby](lobby-arena.md#reprodução-local), com banco exclusivo lobbyqa e as migrações até 0005 para a etapa 3A ou até 0006 nesta integração. Iniciar o adaptador local de WebSocket apenas em loopback. Os comandos abaixo reproduzem a validação.

```sh
node --import ./scripts/lobby-local.mjs --import tsx scripts/campaign-postgres.ts
node --import ./scripts/lobby-local.mjs --import tsx scripts/lobby-postgres.ts
npm test
npx next typegen
npx tsc --noEmit
npm run build
```

O exercício de banco usa contas sintéticas, fichas geradas com sementes de teste para repetir resultados e seleção automática de ações legais. As fichas determinísticas são instaladas antes dos encontros, após conferir a geração de D. Não há vitória injetada. A/B/C concluem o primeiro capítulo e avançam à abertura do segundo. C reabre como delegado. D entra no nível 10 sem receber o pagamento anterior. O primeiro combate do capítulo 2 usa quatro heróis. Um quinto participante aguarda sem ficha nem prêmio. A luta é retomada em uma terceira sessão. A troca temporária de B preserva sua ficha. Persistem também a escolha de Mara e a capa equipada. Os testes enviam ações simultâneas, revisões antigas, identidade errada, sessão antiga, convite expirado e substituição de escala em combate.

### Plano original da etapa 3B

- Ligar a sessão de campanha a uma sala temporária com autorização própria e convite direcionado. Implementar transporte autenticado, validação estrita de comandos, limites e respostas privadas. Nunca expor diretamente registros internos ou histórico de comandos.
- Criar sincronização SSE e polling com revalidação de sessão e vínculo, revisão esperada, reconexão e tratamento visível de conflitos. Adicionar presença, pausa por desconexão, decisão registrada de aguardar ou passar turno após prazo e política de revogação de membros aceitos.
- Implementar fluxo jogável separado do hotseat. Validar com navegadores independentes, mudança de dispositivo, coanfitrião, desconexão, duas sessões em dias distintos, novos participantes, loot e retry. Revalidar os contratos adaptativos depois de integrar o capítulo 4. Não habilitar a modalidade antes desse aceite.
