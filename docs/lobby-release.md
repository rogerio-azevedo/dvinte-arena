# Checklist de publicação do lobby para Buddy

**Condição atual: manter criação com senha desligada até comprovar isolamento.** O código em `2f9fb90` já permite senhas e não possui flag. Este checklist pode ser usado separadamente da migração 0005 da campanha.

## Evidência de leitura em 22/12/2026

- O GitHub registrou status Vercel success em [fcba2a8](https://github.com/rogerio-azevedo/dvinte-arena/commit/fcba2a86286e22b6ffbfaa070d2e58223730eda2) e [7cab503](https://github.com/rogerio-azevedo/dvinte-arena/commit/7cab5033693b95630ccf3a4e643f4bc173c1bf04). A consulta de deployments do GitHub retornou zero registros. Isso não identifica o artefato servido em cada domínio.
- O vercel.json só agenda o cron diário. Não há vínculo .vercel nesta worktree nem acesso integrado ao painel. Não foram consultados segredos, banco remoto, logs ou URLs de produção. Permanecem desconhecidos o escopo das credenciais de banco, proteção efetiva, aliases, exceções, URLs antigas e duração das funções.
- A [proteção da Vercel](https://vercel.com/docs/deployment-protection) depende do escopo configurado. Standard Protection exclui domínios de produção. Conferir também [exceções e acessos autorizados](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection) e [variáveis por ambiente](https://vercel.com/docs/environment-variables). Alterar variáveis para builds novos não revoga o acesso de um artefato anterior.

## Risco e ordem

A versão antiga aceita GET por código e POST de entrada ignorando password_hash. Qualquer versão com acesso à mesma base pode inserir a associação que a versão nova considera legítima. O detalhe e o stream antigos também carecem de ACL. Remover o botão, trocar apenas o alias principal ou desligar a criação depois do primeiro uso não corrige associações já feitas.

- [ ] Inventariar projetos, domínios, aliases, URLs imutáveis, previews de branches, rollbacks e exceções. Registrar SHA, ambiente, proteção, identidade de banco e evidência de isolamento por destino, sem valores de variáveis.
- [ ] Separar papéis e bases de teste. Em manutenção, negar versões antigas na borda e revogar o acesso dos papéis antigos ao banco compartilhado, inclusive conexões existentes. Se papéis forem compartilhados, preparar credencial exclusiva da versão corrigida e confirmar os consumidores antes da troca. Conferir acessos por URL direta e integrações de bypass.
- [ ] Sem essa prova, entregar primeiro um patch com flag **server-side** `LOBBY_PASSWORDS_ENABLED` desligada por padrão. Recusar criação com password, ocultar o toggle e manter verificação obrigatória para todo hash existente. Não lançar a lista com promessa de privacidade se APIs antigas puderem ler detalhes. Se não houver patch, manter as rotas vulneráveis em manutenção até o isolamento.
- [ ] Fazer backup, revisar journal e aplicar somente 0004 do checkpoint 1–2 antes do app. Em ambiente isolado validar HTTPS, Origin/Host, SSE superior a 50 s, cron, limites de borda e ausência de segredos em logs. Repetir os testes sintéticos incluindo convite, 429 e duas versões com base de ensaio. O artefato antigo deve estar bloqueado ou sem acesso aos dados do novo.
- [ ] Promover cliente e servidor juntos. Habilitar criação protegida só após os controles acima. Rollback exige versão equivalente que verifica hashes e ACL ou manutenção com bloqueio em TODOS os destinos. Preservar dados e revisar associações suspeitas antes de reabrir. Não retornar à API legada.

## Bloqueio de criação no servidor

`LOBBY_PASSWORDS_ENABLED` ausente mantém o controle oculto e a criação com senha responde 503. O ingresso continua verificando salas já protegidas. A flag só afeta versões que incluem este bloqueio. Mantenha-a desligada até comprovar isolamento de previews, deploys históricos, aliases e rollbacks com acesso ao mesmo banco. Uma API antiga pode ignorar o verificador e inserir participantes pelo código. Desligar a flag novamente não protege registros já criados contra essa API. Bloqueie esses endpoints antes de qualquer reversão e revise as participações.
