# Entrada cooperativa pelo Modo História — 26/12/2026

**Registro histórico:** o seletor atual usa [abas Solo/Cooperativa e listas compactas](qa-story-solo-coop-tabs-20261226.md). O script de QA foi atualizado para esse novo fluxo.

Base `375344b` · mudança exclusivamente de navegação/UX, sem regras/API/persistência novas.

Na tela **Suas partidas** de Valdória (`/campaign`), o destaque **Aventura cooperativa** aparece antes das partidas locais:
- **Começar aventura cooperativa** → `/lobby/campanhas?criar=1`: reaproveita o formulário e toda a autorização existente, prioriza o formulário no desktop e mobile (ordem visual e DOM/tab). O login já preserva o query `criar=1`.
- **Minhas campanhas e convites** → `/lobby/campanhas`: conserva a ordem padrão e o fluxo existente de convite/retomada. O convite direto do anfitrião continua sendo o mecanismo de entrada privada.
- Navegação da cooperativa retorna ao Modo História. Arena continua acessível pelo caminho anterior. Nenhuma lógica de cards/saves locais ou exclusão tocada; não há acesso novo a campanha alheia ou alteração de progressão.

## Gate local

`scripts/story-coop-entry-e2e.mjs`; PostgreSQL descartável no loopback 56476 e Next local 3483, sem produção, dados sintéticos e duas sessões Chromium separadas 1280px/390px.

- [x] Visitante abre Modo História sem login, card e save legado visíveis. Clique real do visitante redireciona para login com `next=/lobby/campanhas?criar=1`. Login sintético via API de autenticação normal (não simula formulário OAuth) e retorno ao destino exato.
- [x] Desktop e mobile chegam ao mesmo formulário existente, com Nova campanha primeiro. Botão de campanhas/convites conserva Minhas campanhas primeiro. Navegação volta a Modo História.
- [x] Host cria campanha, abre sessão, copia link de convite real via clipboard. Convidado usa link, pede entrada, host aprova, convidado aceita/entra; ambos confirmam formação de dois heróis na sessão, revisão 6. ACL: não participante não lê snapshot/SSE, origem inválida 403, payload forjado 400, convidado não encerra sessão.
- [x] Host volta a Modo História, save local legado permanece byte a byte idêntico; abre Minhas campanhas e retoma a mesma sessão/revisão.
- [x] Sete screenshots (desktop/mobile, nova partida, listagem e sessão), sem overflow e zero pageerrors. Conferência visual da tela de entrada em 1280 e 390. Primeira tentativa da fixture teve timeout de compilação Next a frio; novo teste com navegação domcontentloaded e timeout maior passou. Um aviso de hidratação no dev foi causado pelo screenshot do Playwright que ocultava caret durante hidratação (script ajustado para `caret: "initial"`); nenhuma exceção de página.
- [x] 7 testes JSDOM de entrada, saves e seleção coop aprovados; lint dos arquivos alterados aprovado.

Não houve partida completa ou teste de produção aqui; as funcionalidades de combate e persistência já possuem [homologação anterior](qa-coop-restart-20261226.md). Não foram usados personagens reais.

## Reproduzir

Servidor local com segredo QA e migrations oficiais em banco descartável, seguido de:

```sh
export DATABASE_URL=postgresql://lobbyqa@127.0.0.1:56476/lobbyqa
export BETTER_AUTH_URL=http://127.0.0.1:3483
NODE_PATH=/caminho/node_modules CHROMIUM=/caminho/chrome QA=/tmp/qa-local node --import tsx scripts/story-coop-entry-e2e.mjs
```

## Gate de integração — CTA cooperativo e lixeira de saves locais

Em worktree isolada baseada em `375344b`, E2E ampliado executou as duas mudanças juntas. Os asserts reais passaram: em desktop e mobile os CTAs continuam acessíveis; exclusão nomeada cancelada conserva bytes; confirmação elimina apenas o save sintético selecionado, não reaparece após reload; outro save e chave local alheia permanecem inalterados. Depois de criar e ingressar na sessão cooperativa sintética com dois navegadores (revisão 6), excluir outro save local não alterou revisão nem a sessão; retomada via Modo História funcionou, legado preservado byte a byte. Sete capturas, zero pageerrors. Todos os três marcadores PASS foram emitidos; a limpeza `browser.close` permaneceu pendente depois dos asserts e exigiu terminar exclusivamente os processos da fixture, exit 143 de teardown. Banco/servidor descartáveis encerrados. O script agora encerra páginas SSE antes do browser e limita teardown a 15s, reportando erro de limpeza separadamente; não foi repetida a jornada completa após essa mudança de encerramento do harness.
