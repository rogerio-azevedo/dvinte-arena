# Modo História — Solo e Cooperativa, listas compactas (26/12/2026)

Base `244fdc1`, após feedback do Rogério: não misturar Modo História com Campanha livre do Mestre e mostrar saves em lista, não cards.

- `/campaign`: História Solo pública, saves exclusivamente no navegador, lista com nome/capítulo/progresso/dificuldade/grupo/atualização, Continuar e exclusão confirmada. Nova aventura tem CTA próprio e formulário compacto. Não altera o código de persistência, migração ou exclusão dos slots.
- `/campaign?modo=coop`: História Cooperativa no mesmo cabeçalho e navegação. Exige autenticação via proxy apenas nessa seleção; deep link permanece no parâmetro de retorno do login. Lista oficial de aventuras/convites de `/api/coop`, sem buscar snapshots privados ou inventar metadados de capítulo, dificuldade ou heróis que o DTO não fornece. CTA **Nova aventura cooperativa** reutiliza o formulário original em `?modo=coop&nova=1`; entrada por convite permite colar link válido do mesmo serviço (rota e UUID estritos, não navega para origem externa).
- A rota antiga `/lobby/campanhas` e `?criar=1` redireciona para as abas/formulário equivalentes; URLs de sessão/convite `/lobby/campanhas/[id]` ficam idênticas. Volta da sessão para História Cooperativa. Campanhas do Mestre e Arena não alteradas. Nenhuma API, regras, política de associação/convite ou schema novos.

## Testes

Script atualizado `scripts/story-coop-entry-e2e.mjs`, ambiente descartável PostgreSQL 56477 e Next 3484, duas contas independentes Chrome (1280 e 390 px). Nenhuma sessão/conta real.

- [x] Lista local de duas aventuras. Cancelar exclusão preserva bytes; confirmar exclui só alvo, reload mantém exclusão; outro slot e chave alheia intactos.
- [x] CTA solo no mobile cria aventura nova pelo formulário real, retorna à lista e preserva save legado. Abas não misturam slots locais e aventuras online.
- [x] Visitante acessa Solo, clique Coop vai a login com `next=/campaign?modo=coop`; cadastro de fixture pelo endpoint normal e volta ao destino. Aba ativa e conteúdo correto em ambos os tamanhos.
- [x] CTA Nova aventura cooperativa, formulário original e retorno; link histórico `/lobby/campanhas?criar=1` redireciona para formulário idêntico no contexto História. Link externo colado rejeitado sem navegação.
- [x] Host cria aventura e abre sessão, copia convite real; convidado cola link no campo de entrada, pede acesso, host aprova, convidado aceita e entra. Ambos confirmam formação de dois heróis, revisão 6. Acesso de não participante ao snapshot e SSE negado (404); origem inválida 403; payload forjado 400; convidado não encerra sessão.
- [x] Voltar ao Solo, excluir outro save local: revisão da aventura online continua 6, bytes do save legado intactos. Voltar à aba Coop e retomar a mesma aventura/revisão. Convidado volta à lista online e depois ao próprio save solo novo.
- [x] Dez capturas, inspeção visual real desktop/mobile das listas, abas e nova aventura, zero pageerrors ou overflow. Pequeno ajuste final de alinhamento da coluna de ações, limpar campo de convite depois de navegar e tipagem do return redirect não alteram fluxo validado.
- [x] 19 testes JSDOM/fluxos de save/seleção de herói e proxy, lint e typegen/TypeScript. Build otimizado Next 16.5.3 concluído (rotas PPR e middleware).
- [x] Reteste integral contra `next start` local do build: mesmas assertivas E2E aprovadas, capturas finais inspecionadas. O harness usa exclusivamente cookies sintéticos do próprio contexto loopback nas requisições de teste porque APIRequestContext omite cookies Secure via HTTP local; não altera política/servidor/autenticação em produção.

Limites: o login UI/OAuth real não foi efetuado (redirect e autenticação de fixture testados); não entrou em combate ou sessão real de produção. Regras e campanha online possuem [homologação anterior](qa-coop-restart-20261226.md), não foram modificadas.

Reprodução: migrations oficiais no PostgreSQL descartável, Next local em 3484, flags de produção não alteradas.

```sh
export DATABASE_URL=postgresql://lobbyqa@127.0.0.1:56477/lobbyqa
export BETTER_AUTH_URL=http://127.0.0.1:3484
NODE_PATH=/caminho/node_modules CHROMIUM=/caminho/chrome QA=/tmp/qa-local node --import tsx scripts/story-coop-entry-e2e.mjs
```
