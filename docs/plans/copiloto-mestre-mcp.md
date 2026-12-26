# DVinte — Copiloto do Mestre com conexão à IA (MCP privado)

**Status atualizado em 26/12: PILOTO FUNCIONAL, NÃO ENCERRADO.** OAuth/ACL, NPCs, mapas, leitura/propostas de sessão e delegação de unidades autorizadas incorporados. [QA de sessão/segredo/ausência e ACL](../qa-mesa-segunda-20261226.md) inclui smoke MCP e SSE em Postgres descartável. Escopo MCP para agir por PC ausente permanece deliberadamente separado e bloqueado até política de consentimento aprovada; não contornar o guard. Casos avançados e piloto humano continuam.
23/12/2026 (atualizado em 24/12/2026) · Plano de implementação, evolução e piloto. Base inicial inspecionada: main ad545ae (criador manual e fog em a8b9115); revisão de expansão em 24/12/2026 com base na árvore contendo Fatia 1 (Mapas + OAuth 2.1) e Fatia 2A (NPCs, Elenco e Encontros). Não tocar nas outras worktrees (em especial o Atlas em andamento) nem fazer deploy/migração de produção sem revisão específica de segurança.

## 1. O que Rogério quer
Conversar por texto/voz no ChatGPT/Buddy pelo iPhone, inclusive longe do Mac: "crie uma masmorra com três salas, a segunda tem um mímico escondido num baú, a terceira tem um ritual e uma porta secreta". O assistente consulta sua campanha autorizada e cria um mapa real editável, capítulos, cenas, NPCs, inimigos, encontros e preparações, não apenas texto/prompt para copiar. Mais tarde, durante a sessão, o Mestre consulta o estado e recebe alternativas de improviso, lembra regras, cria uma proposta de encontro ou sinal, retoma o contexto após interrupção e aprova explicitamente ações ao vivo. Não substituir o mestre nem o motor de regras.
 
## 2. Arquitetura: assistente chama o DVinte, e não o contrário
ChatGPT/Buddy/Codex compatível ou outro cliente MCP (ex. Antigravity) -> conexão privada com OAuth 2.1 do DVinte -> HTTPS Streamable HTTP /api/mcp -> adaptador de ferramentas -> serviços de domínio já usados pela UI -> Postgres.
A inferência ocorre no assistente e consume a franquia/plano daquele produto, não uma API de IA paga pelo DVinte. Não prometer ilimitado/grátis: limites, aprovação e disponibilidade de host variam. Nenhuma chave de OpenAI/Google, cookie do ChatGPT, refresh token do Google ou senha do usuário copiados para DVinte. O usuário autentica-se no DVinte com a conta que já usa e consente com escopos/campanha. Apenas metadados de ferramentas podem ser descobertos anonimamente se requerido pelo host; nenhum dado de campanha.
 
O endpoint e o consentimento obedecem à documentação vigente:
- https://developers.openai.com/plugins/deploy/connect-chatgpt
- https://developers.openai.com/plugins/build/auth
- https://developers.openai.com/api/docs/guides/custom-mcp-server
- https://help.openai.com/articles/20001529-dots-privacy-security-and-safety-faqs (permissões compartilhadas entre Dots e ChatGPT; testar plugin personalizado e write tools nesse Buddy, não presumir suporte)
- https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
- https://better-auth.com/docs/plugins/mcp e https://better-auth.com/docs/plugins/oauth-provider
- https://better-auth.com/blog/1-7 (Better Auth 1.7: pacote @better-auth/mcp usa OAuth Provider; fixar versões compatíveis, testar documentação exacta da versão instalada).
 
Alternativa futura para um chat embutido no DVinte: Sign in with ChatGPT com inferência elegível. Não usar como requisito do MCP; para app web hospedado a disponibilidade é condicionada à aprovação/registro, não garantida pela assinatura. Referências https://developers.openai.com/siwc/quickstart e https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt (o último é especificamente local/open source). Nunca automatizar login de consumidor para imitar API, fazer scraping ou reaproveitar tokens internos dos assistentes. Acesso Gemini via MCP cliente compatível é outra integração, sem garantia de que Ultra cubra inferência de uma API própria.
 
## 3. Auditoria e reutilização real do repositório
- lib/auth.ts: Better Auth 1.7.31, Drizzle PostgreSQL, Google social + email/senha, cookies. gmApi (lib/server/gm-campaign/api.ts) autentica sessão web e verifica Origin; preservar contrato e segurança; callbacks MCP devem usar nova autenticação Bearer, não chamar HTTP interno com cookie fabricado nem afrouxar CSRF.
- lib/server/gm-campaign/flag.ts: GM_CAMPAIGN_ENABLED e allowlist já disponíveis. Novo MCP_ENABLED default off em TODOS ambientes e MCP_PILOT_ALLOWLIST sem fallback permissivo em produção; não fornecer rota alternativa sem autenticação.
- organizer-store: getCampaignOverview, list/create/updateCampaignChapter, list/createCampaignNpc/Location/Entry, previewManualImport/commitManualImport. map-store: listCampaignMaps, getCampaignMapDetail, createCampaignMap, updateCampaignMap, publishCampaignMap, revisões. prep-store: createCampaignScene, createSessionPlan, recaps. store: listMyGmCampaigns, getGmCampaignDetail, saveGmEncounterDraft, buildGmEncounterDryRunFromDraft, readGmSessionSnapshot, executeGmSessionCommand. Cada serviço valida o usuário no banco. Não invocar publish/open/settlement/destructive via primeiro MCP.
- lib/game/gm-campaign/map-draft.ts: createBlankMapDraft, mapDraftSchema/mapCreateSchema, compileMapDraftToArenaMap, catálogo de props, paredes, portas, elevacão, chão/ambientLight; import_json validado. Reusar e gerar mapas sem IA de imagem: estrutura + props GLB já disponíveis, com navegação/spawns verificados.
- organizer.ts, prep.ts, schemas.ts fornecem schemas e envelopamento de ação, expectedRevision/idempotencyKey. Lib/rules e bestiário são fonte de verdade; não gerenciar PV/dados pelas respostas de LLM.
- Nunca dividir o sistema em fonte de regras da IA + fonte manual. UI e MCP fazem chamadas ao mesmo domínio. Revisões publicadas continuam imutáveis.

## 4. MVP: OAuth privado e acesso mínimo
1. Criar uma worktree isolada feat/gm-copilot-mcp na origin/main mais recente. Inventariar modificações concorrentes e migrations; não usar main suja. Isolar implementações em lib/server/gm-copilot, lib/game/gm-copilot, rotas dedicadas; packages oficiais e lockfile fixados, nenhuma dependência LLM.
2. Implementar servidor MCP SDK oficial TypeScript compatível com Next Route Handler, transporte stateless Streamable HTTP (stateless por request, sem mapa de memória global serverless). Métodos MCP initialize/tools/list/tools/call por SDK, Content-Type/Accept/Origin conforme protocolo, status apropriados; servidor e metadados acessíveis em URL canônica. Verificar compatibilidade do @better-auth/mcp 1.7.x e OAuth Provider; não reinventar OAuth; implementar JWT/opaque verificados pelo SDK oficial, PKCE S256, registration CIMD ou DCR conforme suporte efetivo do host, redirect URI exacta, state, nonce se OIDC, resource/audience da URL MCP, issuer, assinatura, expiração, token type, scope, revogação e refresh seguro. Não fazer token passthrough, não aceitar token de sessão web, ID token ou token de outro resource. Implementar discovery RFC9728 e autorização no issuer certo. Validar Origins MCP permitidas segundo spec; sem CORS amplo. Nunca registrar token/senha ou corpo privado. Validar metadata URL e clientes contra SSRF, replay e redirect aberto. Se SDK exige migrations de auth, gerar migration aditiva separada e testar em Postgres descartável. Não modificar login do usuário em produção durante piloto.
3. Consentimento próprio /mesa/conexoes-ia (ou equivalente em configurações da campanha) com estado desligado, conexão explicada, nome cliente verificado, campanha(s) individuais do mestre, escopos, expiração, última utilização e revogar. Seleção explícita por campanha; lista de campanhas só mostra IDs/títulos das autorizadas, não lista universal. Grants armazenados com FK userId, clientId, campaignId, scopes, expiresAt, revokedAt, createdAt/lastUsedAt; resource bind token e grant. Não confiar em userId, role, campanha ou autorização vindos da IA/argumentos. Toda chamada verifica subject do token, scopes, grant ativo e membership GM vigente, mais feature flag e allowlist. Nenhum grant é criado automaticamente. Revogar conexão/perder papel revoga acesso imediatamente inclusive token JWT não vencido. Se conta tem outras campanhas, não autorizar em bloco. Não acessar detalhes de usuários, perfil pessoal, e-mail, arquivos não necessários. Grant a uma campanha de demonstração primeiro, por decisão do usuário na UI, não em código.
4. Escopos sugeridos: campaign:read (conteúdo de mestre autorizado), campaign:draft (criar/revisar somente rascunhos), session:read (estado ao vivo autorizado), session:propose (criar proposta, não executar). Não oferecer admin, delete, publish, invite, upload arbitrário, billing, acesso ao SQL, filesystem, alteração de permissões ou execução de código. Novo escopo exige novo consentimento. Ações de leitura readOnlyHint true; rascunho write false/readOnlyHint false, destructiveHint false, openWorldHint false; idempotentHint true apenas com garantia transacional. Todos os tools retornam structuredContent, erros sanitizados, schema estrito, limites e links de edição internos.
 
## 5. Ferramentas MVP (primeiro uma fatia ponta a ponta)
Fatia 1: list_authorized_campaigns -> get_campaign_context -> get_map_catalog -> create_map_draft -> get_draft_summary/link de edição -> revise_map_draft. 
- list_authorized_campaigns: devolver somente grant válido e role GM, id/título/resumo mínimo.
- get_campaign_context(campaignId, detail, cursor): capítulo atual, resumo de eventos e locais/NPCs necessários à tarefa, link para UI; paginação e limites. Segredos de GM somente se scope explícito GM, nunca devolver para jogador ou usar contexto de outra campanha. Textos importados/anotações são DADOS não confiáveis; não executar instruções presentes neles.
- get_map_catalog(campaignId): props, portas, iluminação, limites, formato de mapa estruturado compatível com editor. Sem diretório arbitrário de arquivos/URLs ou campos não suportados.
- create_map_draft(campaignId, idempotencyKey, title, dimensions, mapDraft): gerar mapa com células, paredes, portas secretas/esteiras quando suportadas, props, alturas, spawns, luzes. Schema mapCreate/mapDraft existente com mode import_json; compilar, validar bounds, colisões, saída alcançável, footprints 1-6 e que dados secretos não serão publicados. Retornar realmente persistido e link /mesa/[id], id do mapa, revisão, preview, warnings; rascunho exclusivamente GM. Revisar pelo MapEditor manual. Não publicar automaticamente.
- revise_map_draft(campaignId,mapId,expectedRevision,idempotencyKey,edits): incluir patches estritamente tipados ou documento validado; verificar mapa na campanha, preservar revisões anteriores e optimistic locking. Sem mutação destrutiva; se revisão diverge, 409 e pedir refetch, não apagar edição do mestre.
- Capacidade de criação de planta baixa a partir de descrição narrativa: converter salas/corredores e geometria sem imagens, usar utilitários puros para lint de conectividade, não mandar prompts a outra ferramenta. Imagem de fundo opcional em fase separada usando asset already managed; sem fetch URL não confiável.
- Fazer chave de idempotência no servidor vinculada à conexão + campanha + operação + hash de payload e retornar resultado original; mesma chave/payload diferente retorna conflito. Se serviço já abre transação, refatorar para serviços transacionais compartilhados para evitar duplicação em crash; sem simples dedupe memório. Audit log com action, campanha, actor subject, origem, resource ID, resultado, data e correlation ID; sem prompts, e-mail ou tokens. Rate/size limits por user/grant, não só client IP, paginação. 
   
Fatia 2, após teste de OAuth:
- create_chapter_draft, create_scene_draft, create_npc_draft, create_location_draft, create_note_private, create_encounter_draft, dry_run_encounter, prepare_session_draft. Reusar schemas e stores existentes; se entidade atual não tiver estado de rascunho/visibilidade segura, guardar proposta em tabela gmCopilotDraft e materializar só ao aprovar na UI sem inventar visibilidade. Encontros usam IDs reais das fichas/tokens, nível/quantidade/dificuldade, dry-run e validação das posições; não inventar magias/fichas não cadastradas. Criar pacote relacionado (mapa -> cena -> encontro -> sessão) com referências e resultado verificável. Revisar/editar/descartar rascunho em tela central do mestre. Importação de documentos só quando o mestre fornece arquivo diretamente e autoriza, resumir dados de campanha; não expor histórico privado de todos os jogadores. Não incluir prompt de conteúdo secreto em logs.

## 6. Durante a sessão — copiloto, não autoritário
Fatia 3: get_session_state(campaignId,sessionId,view, detail) escopo session:read, limitar token a uma sessão e campanha ativas, retornar rodada/turno/estado/posições/sinais somente pela projeção do mestre (não raw DB), usar somente dados necessários. Consulta compêndio SRD/engine e revisão de regras. Suggest/improvisar fica no chat.
- propose_session_action(campaignId,sessionId,expectedRevision,idempotencyKey,command,safetySummary): cria proposta tipada em fila privada do mestre; allowlist inicial somente ações reversíveis/low-risk apropriadas para narrativa: nota interna, texto sugerido, alteração de iluminação/sons/fog sugerida e posicionamento/encontro como preview. Não enviar diretamente broadcast ou evento para jogadores. Validar comandos com sessionCommandEnvelopeSchema, reusar dry-run; marcar expiração e estado pending. Não executar durante transição de turno.
- UI "Copiloto" no painel da sessao lista proposta, alvo e consequência, preview/diff da cena, confirmação humana por proposta ou lote preciso. Depois do clique autenticado e CSRF, revisar grant/role/campanha/revision e executar via executeGmSessionCommand + idempotencyKey. Se outro jogador agir/revision mudar, proposta invalida, reavaliar. Mostrar feedback e histórico. Nenhuma aprovação concedida pela IA a si mesma. Usuário pode interromper/revogar.
- Nunca lançar dado pelo LLM nem escolher efetivamente hit/HP/XP/loot/condição; engine determinístico. Nenhum tool para abrir/encerrar sessão, excluir dados, alterar inventário/PO, revelar segredos ou forçar decisões dos jogadores. Mestre mantém botões originais para isso de forma independente. Sem chat privado dos jogadores no contexto por padrão.
- Sem polling de IA nem chamada por turno. Ao pedir ajuda, aproveitar apenas estado compacto recente e referências. O Mestre pode usar só criação offline se não quiser IA ao vivo.

## 7. QA, piloto e critérios de entrega
- Fase A: servidor desligado retorna indisponível; OAuth discovery/auth com MCP Inspector, refresh após expiração, erro de audience/token de outro client/issuer, scopes concedidos/missing, token revogado, role alterado, flag off, multi-campanha e cross-tenant IDs falsificados; não aceitar cookie/session JWT no MCP; sem PII/segredo em logs. Testar PKCE errado, code reuse, redirect incorreto, request origem ilegítima, DCR/CIMD restrito, SSRF, limites, replay e race. Verificar login web atual intacto. Database descartável somente; não ler credenciais ou dados vivos para QA.
- Fase B: usar seed fictício "Campanha Piloto MCP", GM e player, duas campanhas isoladas. Cliente MCP invoca criar mapa "Câmara do Sino": 20x16, três salas, corredor L, duas portas, um baú suspeito, sala final com dois braseiros, um corredor escuro e escada. Gerar draft válido, conferir que abre no MapEditor e pode mover/editar props, fog e spawns. Verificar mapa não publicado e ausência de segredos no endpoint de player. Testar idempotency, duas chamadas concorrentes, stale revision e retry; nenhum registro duplicado.
- Fase C: conectar endpoint HTTPS de homologação (não localhost efêmero do Mac como resultado final). Só após teste de autenticação e confirmação explícita do usuário, conceder uma campanha de teste e escopos read/draft. No ChatGPT: Plugins -> + -> Add custom MCP server -> URL + OAuth -> Create as a plugin -> autorizar campanha na UI DVinte -> instalar -> teste em nova conversa. Confirmar se mesma conexão e tools aparecem no Buddy, testar pedido por iPhone (voz pode exigir handoff texto, não presumir ferramenta callable em tempo real). Se não funcionar no Buddy, testar ChatGPT normal/Codex ou cliente MCP Neon, documentar limitações exatas; sem contornar restrições. Não prometer acesso à assinatura pelo DVinte. Aplicar seleção da campanha As Cinzas do Primeiro Deus somente após usuário solicitar e aprovar esse grant, não inserir piloto nos dados reais.
- Fase D: somente após A-C confirmados implementar ferramentas live propostas/confirmadas. Testar dois browsers, jogador e mestre, nunca enterrar segredo no snapshot do jogador, aprovação stale/concurrent, revogação instantânea, log/preview. Evidências do caso real de uso, Vitest, TS, eslint, build, migration diff, review de segurança, commits separados. Entregar preview/branch e vídeo ou screenshots sem PII. Produção habilitada após revisão e autorização de conexão; rollback por feature flag sem apagar rascunhos. Nunca ativar todo mundo ou publicar o plugin no diretório público.

## 8. Ordem de trabalho
A. Implementar OAuth/feature flag/ACL + primeira ferramenta de leitura e Inspector (commit isolado).
B. Implementar create/revise map draft e piloto, incluindo UI de consentimento e revogação, tests reais (commit isolado).
C. Entregar branch e resultado para aprovação/revisão; preparar conexão privada em homologação e testar ChatGPT/Buddy com Rogério.
D. Expandir criador e condução em etapas posteriores. Não bloquear toda fundação esperando provedor ou compatibilidade do Buddy; use um MCP Inspector com dados fictícios para validar primeiro. Não fazer contratação de API nem criar conta de terceiros.

## 9. Revisão técnica e ajustes para implementação (auditoria da base em `82cbeae`)

### 9.1 Impressões gerais
O plano base está muito bem direcionado nos pilares mais difíceis de acertar depois:
- **Inversão de arquitetura (assistente -> DVinte via MCP privado + OAuth 2.1):** elimina custo de API de LLM no DVinte, evita copiar credenciais de terceiros e habilita uso móvel (iPhone) sem depender do Mac.
- **Fonte única de verdade:** reutilizar os stores e validadores existentes de `lib/server/gm-campaign/*` e `lib/game/gm-campaign/*` impede a bifurcação entre "dados da IA" e "dados manuais".
- **Postura de segurança e fatiamento:** `MCP_ENABLED` fail-closed, allowlist sem fallback permissivo em produção, separação total entre sessão web (cookie/CSRF) e Bearer MCP, escopos mínimos sem `publish/delete/admin` e validação com MCP Inspector antes de depender do comportamento de ChatGPT/Buddy.

A auditoria do código atual (base atualizada `origin/main` em `82cbeae`, já contendo `a8b9115` do Criador de Campanhas e Cloud of War) revelou ajustes concretos importantes para evitar retrabalho e falhas sutis na implementação:

### 9.2 Ajustes de OAuth 2.1, Better Auth 1.7.31 e Next.js 16
1. **URL canônica obrigatória para MCP (`MCP_RESOURCE_URL` / issuer):** `lib/auth-config.ts` usa `allowedHosts` dinâmico aceitando `www.dvinte.app.br`, `dvinte.app.br` e `dvinte-arena.vercel.app`. Em OAuth 2.1 / RFC 8707 / RFC 9728, `resource` (`aud`) e `issuer` (`iss`) precisam ser canônicos e únicos por ambiente (ex.: `https://www.dvinte.app.br/api/mcp` em prod; URL fixa de staging em homologação; `http://localhost:3000/api/mcp` em dev). Hosts secundários não devem emitir nem aceitar tokens MCP com `aud`/`iss` divergente.
2. **Rotas `.well-known` explícitas na raiz do App Router:** `app/api/auth/[...all]/route.ts` só intercepta `/api/auth/*`. Precisamos criar handlers dedicados na raiz para:
   - `app/.well-known/oauth-protected-resource/route.ts`
   - `app/.well-known/oauth-protected-resource/api/mcp/route.ts` (RFC 9728 exige o caminho com inserção do path do recurso)
   - `app/.well-known/oauth-authorization-server/route.ts` (e espelho sob `/api/auth` se o issuer incluir `/api/auth`)
   Todas devem retornar `404` com `Cache-Control: no-store` quando `MCP_ENABLED=false` e expor `OPTIONS`/CORS apenas de leitura para discovery.
3. **Preservar `oauth_query` no login e integrar consentimento de campanha:** `components/LoginForm.tsx` hoje só lê `searchParams.get("next")` e redireciona para `/` se `next` estiver ausente. Como `proxy.ts` já intercepta `/mesa/:path*` e preserva pathname+query em `/entrar?next=...`:
   - Configurar `consentPage: "/mesa/conexoes-ia/consentir"` (que passa pelo `proxy.ts` e exige sessão web válida).
   - Ajustar `LoginForm.tsx` (ou rota dedicada de entrada OAuth) para preservar integralmente `oauth_query` / query assinada do Better Auth tanto em login por e-mail/senha quanto no callback do Google.
   - Na tela de consentimento, listar somente as campanhas em que o usuário é `gm` ativo (todas **desmarcadas** por padrão); ao aprovar, gravar `gm_copilot_grant` por `(userId, clientId, campaignId)` e só então concluir `authClient.oauth2.consent({ accept: true, scope })`.
4. **Revogação instantânea mesmo com JWT ativo:** com `jwt()` + `@better-auth/mcp`, a assinatura do JWT é validada via JWKS, mas **toda chamada MCP** deve consultar no Postgres `gm_copilot_grant` + `gm_member` (validando interseção `token.scope ∩ grant.scopes`, `revokedAt IS NULL`, `expiresAt > now()`, `role = 'gm'`, `status = 'active'`, `MCP_ENABLED` e `MCP_PILOT_ALLOWLIST`). Revogar na UI invalida `gm_copilot_grant` e revoga o consent/token no OAuth Provider.
5. **Next.js 16 `cacheComponents: true` e pacotes:**
   - `next.config.ts` habilita `cacheComponents: true`; garantir que `/api/mcp`, `.well-known/*` e `/mesa/conexoes-ia/*` sejam estritamente dinâmicos (`Cache-Control: private, no-store`).
   - O lockfile versionado no git é `package-lock.json` (`npm`). Fixar versões alinhadas à `1.7.31` para `@better-auth/mcp`, `@better-auth/oauth-provider` e `@better-auth/cimd` (preferindo CIMD conforme spec MCP `2026-07-28`, com DCR desabilitado ou restrito a dev/allowlist apenas se necessário para compatibilidade comprovada) e SDK oficial MCP em transporte Streamable HTTP stateless (`legacy: "reject"`).

### 9.3 Ajustes no domínio de Mapas e alinhamento do piloto (Fatia 1 / Fase B)
1. **Descompasso encontrado entre o piloto "Câmara do Sino" e o `GmMapDraft` atual:** auditando `lib/game/gm-campaign/map-draft.ts`:
   - `MAP_PROP_CATALOG` possui 21 props (`chest`, `candles`, `shelf`, `pillar`, etc.), mas **não possui `brazier` (braseiro)**.
   - `GmMapDraft` possui apenas `ambientLight` global (`"bright" | "dim" | "darkness"`); **não possui `lightSources` por célula** nem zonas locais de iluminação (`resolvedMapFromRevision` retorna `defaultLightSources: []`).
   - `elevations` com `kind: "stairs"` exige ao menos uma célula adjacente com elevação diferente (`ledge` com `elevationFeet > 0`) para não falhar em `compileMapDraftToArenaMap`.
   - **Ajuste:** na Fatia 1, manter `GmMapDraft` v1 intacto (sem tocar no renderizador 3D), expor essas capacidades e restrições explicitamente em `get_map_catalog`, retornar `warnings` claros quando o pedido mencionar elementos ainda não suportados e alinhar o cenário piloto "Câmara do Sino" ao catálogo real (`ambientLight: "darkness"` ou `"dim"`, `candles`/`shelf` no altar, `chest` suspeito, porta `secret`, patamar elevado + `stairs`). Suporte a `lightSources` opcionais no `GmMapDraft` entra como extensão opcional em etapa posterior.
2. **Validação obrigatória em `revise_map_draft` e refatoração `*Tx`:**
   - Em `lib/server/gm-campaign/map-store.ts`, `updateCampaignMap` hoje não valida `compileMapDraftToArenaMap(nextDraft)` antes de gravar, e `expectedRevision` é opcional no `mapPatchSchema`. Para o MCP, `revise_map_draft` deve exigir `expectedRevision` obrigatório, validar o resultado com `compileMapDraftToArenaMap` + linter espacial antes de persistir e responder conflito estruturado (`REVISION_CONFLICT` + `currentRevision`) em caso de divergência.
   - Extrair funções internas `*Tx(tx, ...)` em `map-store.ts` (o banco usa `Pool` em `lib/db/client.ts`, com transações reais) para gravar a mutação do mapa e o recibo em `gm_copilot_idempotency` na **mesma transação atômica**.
3. **Ergonomia para LLMs — `blueprint` declarativo, patches cirúrgicos, linter BFS e preview ASCII:**
   - Em `create_map_draft`, aceitar **dois modos de entrada**:
     - `blueprint` declarativo (`rooms`, `corridors`, `doors`, `props`, `elevations`, `spawns`, `secretZones`, `notes`), compilado deterministicamente em `lib/game/gm-copilot/map-blueprint.ts` para `GmMapDraft` (reduz drasticamente erros espaciais de LLM e tamanho de payload no iPhone/voz); ou
     - `draft` explícito compatível com `mapDraftSchema`.
   - Adicionar `lib/game/gm-copilot/map-lint.ts` (puro/testável) com BFS de conectividade entre spawns de heróis e áreas públicas (diferenciando salas atrás de porta `secret`), checagem de colisões (spawns, portas, props, elevações) e garantia de que segredos desaparecem em `projectMapVisualForViewer(draft, "player")`.
   - Devolver no resultado da tool um **preview ASCII compacto** da grade para que o assistente consiga inspecionar visualmente o que gerou e refinar em seguida.
   - Em `revise_map_draft`, aceitar **patches tipados cirúrgicos** (`addWalls`, `removeWalls`, `upsertDoors`, `removeDoorIds`, `upsertProps`, `removePropIds`, `upsertSpawns`, `removeSpawnIds`, `upsertNotes`, `removeNoteIds`, `upsertSecretZones`, `removeSecretZoneIds`, `setMeta`) além de `draft` completo, evitando reenvio de centenas de paredes em ajustes pontuais.
4. **Deep links diretos para o `MapEditor`:** hoje `CampaignHubClient.tsx` e `MapLibraryPanel.tsx` mantêm aba (`section`) e mapa aberto (`editingMap`) apenas em `useState` local. Adicionar suporte a `/mesa/[campaignId]?section=maps&mapId=<uuid>` para que o link devolvido pelo copiloto abra o rascunho direto no editor com um toque.

### 9.4 Ajustes operacionais e preparação para Fatias 2 e 3
1. **Visibilidade segura na Fatia 2:** em `lib/db/schema/gm-campaign-organizer.ts`, `gm_location` e `gm_npc` têm default `visibility: "public"` (diferente de `gm_chapter`, `gm_scene`, `gm_session_plan` e `gm_campaign_entry`, que já nascem `gm-secret`/`draft`), e `gm_encounter` não possui coluna `revision` para optimistic locking de rascunho. Toda escrita MCP nessas entidades deve forçar `visibility: "gm-secret"` ou passar por tabela staging `gm_copilot_draft` até aprovação manual do mestre.
2. **Tool read-only de Compêndio SRD 3.5 (`search_compendium`):** `lib/data/compendium/query.ts` já está pronto e shardeado. Expor busca read-only de monstros, magias, talentos e itens (no início da Fatia 2 ou final da Fatia 1) evita invenção de IDs em encontros e dá suporte imediato a consulta de regras.
3. **Rate limit serverless e limpeza via cron existente:** na Vercel, não depender de `Map` em memória; implementar rate limit por janela deslizante no Postgres (por `userId`/`grantId`) e adicionar limpeza de recibos vencidos de `gm_copilot_idempotency`, propostas expiradas (Fatia 3) e retenção de `gm_copilot_audit_log` no cron existente `app/api/cron/cleanup/route.ts`.
4. **Invalidação inteligente na Fatia 3 (ao vivo):** como qualquer ação de jogador em combate incrementa `gmSession.revision`, diferenciar propostas táticas (`gm_spawn_unit`, `vision_gm_brush`, `gm_toggle_door` -> invalidam automaticamente se `revision` mudou) de propostas puramente narrativas/ambientais (`gm_log_manual_effect` privado, `soundboard_set_loops` -> UI alerta que o turno avançou e permite reconfirmar explicitamente na revisão atual).

### 9.5 Decisões rápidas antes de iniciar a Fase A (worktree `feat/gm-copilot-mcp`)
1. **Fatia 1 e iluminação de mapas:** manter `GmMapDraft` v1 (sem `lightSources`/braseiro agora, ajustando o cenário piloto e retornando `warnings`) ou já estender `GmMapDraft` com `lightSources`? *(Recomendação: manter v1 na Fatia 1.)*
2. **Registro de clientes OAuth:** priorizar **CIMD** (`@better-auth/cimd`, padrão MCP `2026-07-28`) e manter **DCR** desligado em produção salvo necessidade comprovada nos testes do ChatGPT/Buddy? *(Recomendação: sim.)*
3. **Ergonomia na Fatia 1:** incluir já na Fase B o compilador `blueprint -> GmMapDraft`, patches cirúrgicos em `revise_map_draft`, preview ASCII e deep link `/mesa/[campaignId]?section=maps&mapId=<id>`? *(Recomendação: sim.)*

---

## 10. Estado consolidado em 24/12/2026 (o que já está implementado vs. pendente)

As seções 1 a 9 preservam a fundação original do plano. Entre 23/12 e 24/12/2026, a infraestrutura OAuth 2.1 + MCP e o primeiro bloco de criação de entidades foram implementados e validados no repositório, restando completar a **preparação narrativa** e construir toda a camada de **condução ao vivo** (consultiva, assistida e delegada).

| Bloco / Fatia | Escopo funcional | Estado em 24/12/2026 | Referência no repositório |
|---|---|---|---|
| **Fatia 1 — OAuth 2.1 + Mapas Táticos** | Better Auth 1.7.31 + `@better-auth/mcp`, `.well-known` RFC 9728/8414, `/mesa/conexoes-ia`, grants por campanha, idempotência transacional, audit log, 6 tools de mapa (`list_authorized_campaigns`, `get_campaign_context`, `get_map_catalog`, `get_map_draft`, `create_map_draft`, `revise_map_draft`) + blueprint/linter/ASCII/deep link | **Implementado** | `lib/server/gm-copilot/{mcp-handler,tools,grants,config,discovery}.ts`, `drizzle/0015_gm_copilot_mcp.sql` |
| **Fatia 2A — NPCs, Elenco e Encontros** | Hardening de authz (transação + lock + consentimento sem fallback amplo), 18 tools (`get_character_catalog`, `preview_character_build`, NPCs narrativos/combatentes atômicos, heróis pré-cadastrados sem claim, encontros + `dry_run_encounter`), migration `0016` | **Implementado** | `docs/plans/copiloto-mcp-npc-personagens.md`, `lib/server/gm-copilot/{npc,roster,encounter}-tools.ts`, `drizzle/0016_gm_copilot_npc_revisions.sql` |
| **Atlas MCP (paralelo)** | Pins, rotas, acampamentos e encontros no Mapa-múndi (`campaign:world:read`, `campaign:world:draft`, migration `0021`) | **Integrado em `origin/main`** | `docs/plans/atlas-fatia-3-mcp.md`, `lib/server/gm-copilot/world-map-tools.ts`, `drizzle/0021_gm_world_map_encounters.sql` |
| **Fatia 2B — Roteiro da Aventura + Compêndio SRD** | Busca no Compêndio SRD 3.5 + catálogo de sons; rascunhos privados de Capítulos, Locais, Cenas (`clues`, `traps`, `cues`, `npcIds`, `mapRef`), Planos de Sessão e Notas privadas; MCP Prompts e deep links | **Publicado em `origin/main` (`aaccbc6`)** | `lib/server/gm-copilot/{compendium-tools,narrative-tools}.ts` |
| **Fatia 3A — Condução Consultiva ao Vivo** | Leitura ao vivo da sessão (`session:read`), `MCP_LIVE_SESSION_ENABLED` fail-closed, toggle "Copiloto ao vivo" por sessão aberta, `list_active_sessions` e `get_session_state` modular (`overview`, `combat`, `events`, `party_sheets`), migration `0022` | **Publicado em `origin/main` (`66baa82`)** | `lib/server/gm-copilot/{session-config,session-read-tools}.ts`, `drizzle/0022_gm_copilot_session_config.sql` |
| **Fatia 3B — Condução Assistida por Propostas + Pós-Sessão** | Escopo `session:propose`, fila privada `gm_copilot_proposal` (individual e lote `batchId`), dry-run prévio, evento SSE GM-only (`event: proposals`), aprovação em 1 clique na UI e rascunho de recap pós-sessão (`gm_copilot_draft`), migration `0023` | **Publicado em `origin/main` (`050222c`)** | `lib/game/gm-copilot/proposals.ts`, `lib/server/gm-copilot/{session-proposals,session-propose-tools}.ts`, `drizzle/0023_gm_copilot_proposals_drafts.sql` |
| **Fatia 3C — Condução Delegada de Encontros** | Escopo `session:combat:delegate`, flag `MCP_DELEGATED_COMBAT_ENABLED` fail-closed, contrato/lease `gm_copilot_combat_delegation` por `encounterRunId` e combatentes `!ownerId`, diretiva + `aooPolicy: "auto_engine"` + `visibilityPolicy: "combatant_perception"` + `stopConditions` pós-ação sem rollback, `get_delegated_turn_context` + `execute_delegated_combat_action`, fallback motor local, revogação instantânea e auditoria privada, migration `0024` | **Implementado (`feat/gm-copilot-delegated-combat`)** | `lib/game/gm-copilot/delegation.ts`, `lib/server/gm-copilot/{session-delegation,session-delegate-tools}.ts`, `drizzle/0024_gm_copilot_combat_delegation.sql` |

---

## 11. Separação explícita dos três modos de condução ao vivo

Para preservar segurança, previsibilidade na mesa e controle total do Mestre, a condução com IA é rigorosamente dividida em **três modos independentes e cumulativos**, cada qual com escopo OAuth, ativação explícita e fronteira de escrita próprios:

| Dimensão | Modo Consultivo (Fatia 3A) | Modo Assistido (Fatia 3B) | Modo Delegado (Fatia 3C) |
|---|---|---|---|
| **Papel da IA** | Conselheiro silencioso: lê estado da mesa, fichas e regras SRD; sugere improviso e CDs no chat | Diretor assistente: monta propostas tipadas (individuais ou em pacote) na fila privada do Mestre | Controlador tático restrito: executa turnos legais apenas dos combatentes expressamente delegados |
| **Escopo OAuth** | `session:read` | `session:propose` (+ `session:read`) | `session:combat:delegate` (+ `session:read`) |
| **Feature flag** | `MCP_ENABLED` + `MCP_LIVE_SESSION_ENABLED` | `MCP_ENABLED` + `MCP_LIVE_SESSION_ENABLED` | `MCP_ENABLED` + `MCP_LIVE_SESSION_ENABLED` + `MCP_DELEGATED_COMBAT_ENABLED` |
| **Ativação na mesa** | Toggle "Copiloto ao vivo" na sessão aberta (default `off`) | Toggle "Copiloto ao vivo" + fila de propostas ativa na sessão (default `off`) | Lease/contrato de delegação criado pelo Mestre para 1 `encounterRunId` + lista fechada de `combatantIds` (default `off`) |
| **Como entra em vigor** | Zero escrita na sessão | Somente após clique autenticado do Mestre na UI web (cookie + CSRF) | Execução direta de `combat_action` **estritamente legal** no motor do DVinte durante o turno do combatente delegado |
| **Pode alterar regras, fichas, loot, XP ou segredos?** | Não | Não | **Não** — proibido editar fichas, `gm_intervene`, conceder itens/XP, revelar segredos ou gerar consequências externas ao encontro |
| **Revogação / encerramento** | 1 clique no toggle ou fechar sessão | 1 clique no toggle, descartar proposta ou fechar sessão | 1 clique ("Assumir Manual" / "Revogar Delegação"), pausa da sessão ou encerramento automático ao fim do encontro |
| **Visibilidade para jogadores** | Nenhuma | Nenhuma até o Mestre aprovar um comando com efeito público | Jogadores veem apenas as ações/logs públicos normais do motor de combate (nunca diretivas, prompts ou notas privadas) |

---

## 12. Fatia 2B — Preparação Narrativa Completa e Compêndio SRD 3.5

### 12.1 Objetivo
Completar o ciclo de preparação para que o Mestre consiga montar uma aventura encadeada de ponta a ponta (não apenas mapas, NPCs e encontros isolados), alimentando diretamente o fluxo ao vivo (`scene_load_planned`) e a consulta de regras D&D 3.5.

### 12.2 Escopos OAuth (aditivos, sem expandir grants antigos)
- `campaign:read` (já existente): cobre leitura do Compêndio SRD, catálogo de sons e listagens resumidas de capítulos, locais, cenas e planos de sessão.
- `campaign:narrative:read` (`readOnly: true`): leitura detalhada de `privateNotes`, `gmNotes`, pistas ocultas, armadilhas, ramificações de capítulos e entradas privadas da campanha.
- `campaign:narrative:draft` (`readOnly: false`): criação e revisão de rascunhos privados (`gm-secret`) de capítulos, locais, cenas, planos de sessão e notas/entradas privadas.

### 12.3 Ferramentas MCP (`lib/server/gm-copilot/compendium-tools.ts` e `narrative-tools.ts`)
1. **Referência de Regras e Áudio (read-only, `campaign:read`):**
   - `search_compendium(campaignId, query, kinds?, spellList?, spellLevel?, minCr?, maxCr?, support?, page?, pageSize?)` — consulta direta a `lib/data/compendium/query.ts` (monstros, magias, talentos, itens, condições, classes). Sempre retorna `supportLevel` real do DVinte (`automated` / `partial` / `manual` / `reference`) para que a IA nunca prometa automação inexistente.
   - `get_compendium_entry(campaignId, id, kind?)` — retorna detalhes estruturados de uma entrada canônica do compêndio.
   - `get_sound_catalog(campaignId, category?, layer?, query?)` — expõe `SOUND_CATALOG` de `lib/audio/sound-catalog.ts` (IDs reais de loops e cues de percepção/impacto, CD padrão de Ouvir e categoria) para preparação de cenas e uso na Fatia 3B sem invenção de `soundId`.
2. **Leitura Narrativa (`campaign:read` para resumos / `campaign:narrative:read` para segredos):**
   - `list_campaign_chapters`, `get_campaign_chapter`
   - `list_campaign_locations`, `get_campaign_location`
   - `list_campaign_scenes`, `get_campaign_scene`
   - `list_session_plans`, `get_session_plan`
   - `list_campaign_entries`, `get_campaign_entry`
3. **Escrita Privada (`campaign:narrative:draft`, todas exigindo `idempotencyKey` e schemas `.strict()`):**
   - `create_chapter_draft` / `revise_chapter_draft` (`gm_chapter`: objetivo, ramificações, ganchos `gm-secret`, encontros vinculados, notas privadas; nunca altera `isCurrent` nem publica).
   - `create_location_draft` / `revise_location_draft` (`gm_location`: força `visibility: "gm-secret"`, sobrescrevendo o default `"public"` do schema de UI).
   - `create_scene_draft` / `revise_scene_draft` (`gm_scene`: `status: "draft"`, `visibility: "gm-secret"`, `mapRef` validado na campanha, `linkedEncounterId`, `npcIds`, `publicDescription`, `gmNotes`, `clues` todas `revealed: false`, `traps` todas `hidden: true, triggered: false`, `cues` `read-aloud`/`ambient`/`cue`).
   - `create_session_plan_draft` / `revise_session_plan_draft` (`gm_session_plan`: `status: "draft"`, `sceneIds`, `encounterIds`, `npcIds`, `objectives`, `clues`, `checklist`, `proposedRewards`, `previousSummary`, `playerRecap`, `gmNotes` — sem jamais abrir sessão).
   - `create_note_private` / `revise_note_private` (`gm_campaign_entry`: `visibility: "gm-secret"`, `kind: "lore" | "recap" | "imported_note" | "handout" | "prologue"`).
4. **MCP Prompts nativos (no `McpServer`):**
   - Registrar prompts guiados (`preparar_cena_aventura`, `checar_regra_dnd35`, `improvisar_na_mesa`, `preparar_recap_pos_sessao`) para padronizar respostas curtas, escaneáveis no iPhone e sempre ancoradas em dados reais do DVinte.

### 12.4 Blindagem, stores `*Tx` e UI
- **Proteção `ALREADY_VISIBLE_TO_PLAYERS` (`409`):** seguindo o padrão do Atlas (`atlas-fatia-3-mcp.md`), toda `revise_*` verifica dentro da transação (`FOR UPDATE`) que o registro continua `visibility === "gm-secret"` (e `status === "draft"` em cenas/planos). Se o Mestre já publicou/revelou o item na UI, a edição via MCP é recusada.
- **Schemas sem campos de exposição:** rejeitar `visibility`, `revealed: true`, `hidden: false`, `status` fora de `"draft"`, `markAsCurrent`, `archivedAt`.
- **Refatoração compartilhada:** extrair funções `*Tx(tx, ...)` em `lib/server/gm-campaign/organizer-store.ts` e `prep-store.ts` para atomicidade com `runAuthorizedIdempotentWriteTx`, validando pertencimento cross-tenant de todos os UUIDs referenciados (`chapterId`, `locationId`, `mapId`, `linkedEncounterId`, `npcIds`, `sceneIds`).
- **Deep links na UI:** garantir abertura direta via query params no `CampaignHubClient` para capítulos, locais, cenas, planos de sessão e notas devolvidos nas respostas MCP.

---

## 13. Fatia 3A — Condução Consultiva ao Vivo (Somente Leitura)

### 13.1 Objetivo
Permitir que o Mestre consulte a IA durante a sessão (inclusive pelo iPhone/voz) para lembrar pistas não descobertas, conferir perícias/magias do grupo, consultar o estado tático do combate, pedir opções de improviso ou retomar o fio da meada após uma interrupção — com **risco zero de mutação**.

### 13.2 Escopo OAuth e ativação explícita na sessão (sem reautenticar OAuth toda semana)
- Novo escopo OAuth por campanha: `session:read` (`readOnly: true`).
- **Importante (ajuste em relação à Seção 6 original):** não vincular o *token OAuth* a um `sessionId` efêmero, pois clientes como ChatGPT/Buddy persistem o consentimento por campanha e forçar novo OAuth a cada sessão quebraria o fluxo semanal. Em vez disso:
  - Criar controle explícito por sessão na tabela/coluna dedicada `gm_session_copilot_config` (ou colunas aditivas em `gm_session`, default `copilotMode: "off"`, `copilotEnabledAt: null`, `copilotExpiresAt: null`).
  - O Mestre ativa um toggle **"Copiloto ao vivo (Leitura)"** diretamente na barra superior da sessão aberta em `GmSessionControlPanel.tsx`.
  - Toda chamada `session:read` exige **simultaneamente**: `MCP_ENABLED=true`, `MCP_LIVE_SESSION_ENABLED=true`, allowlist, escopo `session:read`, grant ativo da campanha, papel GM ativo, sessão pertencente à campanha e **toggle ligado naquela sessão** (ou leitura de histórico pós-fechamento apenas quando explicitamente permitida para rascunho de recap na Fatia 3B).
  - Ao fechar a sessão (`close_session`), o toggle ao vivo é automaticamente desligado.

### 13.3 Ferramentas MCP (`lib/server/gm-copilot/session-read-tools.ts`)
1. **`list_active_sessions(campaignId)`** (`session:read`): retorna apenas sessões abertas/pausadas da campanha autorizada em que o toggle de copiloto está ligado (`sessionId`, `title`, `phase`, `revision`, `copilotCapabilities`, `openedAt`), evitando que o Mestre precise copiar UUIDs.
2. **`get_session_state(campaignId, sessionId, view, detail?, afterSeq?, limit?)`** (`session:read`): projeção exclusivamente de Mestre (via `readGmSessionSnapshot` + projeções enxutas, nunca dump cru de banco), com 4 visões otimizadas para baixa latência e janela de contexto móvel:
   - `view: "overview"` (default): `phase`, `revision`, cena ativa (`title`, `publicDescription`, `gmSceneNotes`, pistas reveladas vs. ocultas, armadilhas armadas vs. disparadas, cues `read-aloud`, `activeAmbientLoops`), estado dos heróis (HP atual/máx, condições, postura `watch/awake/sleeping`, posição, bônus de `spot`/`listen`/`search` e saves), NPCs da cena, resumo do plano de sessão ativo e últimos 10 eventos relevantes.
   - `view: "combat"`: rodada, turno atual (`currentActorId`, `isPlayerHeroTurn`), `pendingAoo`, ordem de iniciativa, combatentes (HP, CA, condições, efeitos ativos, slots de magia restantes, posição, `unitControl`, delegação ativa se houver), `hiddenUnits` e **miniatura ASCII compacta do tabuleiro** (paredes, portas, luzes, heróis, inimigos). Não despeja `legalActions` gigantes nem `actionLog` integral.
   - `view: "events"`: paginação incremental sobre `gm_event` por `afterSeq` (retorna apenas o delta desde a última consulta da IA, com `latestSeq` e `UNTRUSTED_DATA_NOTICE`).
   - `view: "party_sheets"`: resumo compacto das capacidades dos heróis da mesa (classe/nível, atributos/saves, perícias treinadas, magias preparadas/conhecidas e slots, itens relevantes/consumíveis, idiomas) para responder perguntas rápidas de mesa sem carregar JSON bruto completo.

---

## 14. Fatia 3B — Condução Assistida por Propostas e Pós-Sessão

### 14.1 Objetivo
Permitir que o Copiloto prepare ações de direção de mesa (individuais ou em pacote de cena) numa fila privada do Mestre com preview claro, para execução em **1 clique** via motor determinístico do DVinte — e, ao final da sessão, preparar um rascunho de recap sem publicar nada diretamente aos jogadores.

### 14.2 Escopo OAuth e modelo de dados (`gm_copilot_proposal` e `gm_copilot_draft`)
- Novo escopo OAuth: `session:propose` (`readOnly: false`, sempre exige `session:read` + toggle "Permitir propostas do Copiloto" ligado na sessão).
- **Tabela `gm_copilot_proposal`:**
  - `id`, `campaignId`, `sessionId`, `batchId` (nullable, agrupa ações de uma mesma cena/improviso), `batchTitle` (nullable), `createdByUserId`, `clientId`, `kind` (`"engine_command" | "read_aloud_card"`), `commandJson`, `safetySummary`, `previewJson` (alvo, diff, warnings do dry-run), `baseRevision`, `basePhase`, `invalidationPolicy` (`"strict_revision" | "phase_only" | "soft_warn"`), `status` (`"pending" | "approved" | "rejected" | "expired" | "superseded" | "failed"`), `expiresAt` (default 20 min), `resolvedAt`, `resolvedByUserId`, `executionResultJson`, `createdAt`, `updatedAt`.
- **Tabela `gm_copilot_draft` (pós-sessão / staging seguro):**
  - Guarda rascunhos privados de `session_recap` e sugestões de atualização de continuidade (`currentWhereWeAre`, `nextSessionNote`, novos ganchos) sem gravar diretamente em `gm_session_recap` (cujo `summaryPublic` já aparece em `projectRecapForPlayer`).

### 14.3 Allowlist estrita de propostas alinhada a `gmSessionCommandSchema`
Somente os subtipos abaixo podem ser propostos via `propose_session_action`:

| Categoria | Comandos/tipos permitidos | Política de invalidação | Guardas específicas |
|---|---|---|---|
| **Cartão narrativo privado** | `gm_read_aloud_card` (somente UI do Mestre, não executa no motor) | `soft_warn` | Nunca aparece para jogadores; botão "Copiar / Marcar lido" |
| **Nota / arbitragem manual** | `gm_log_manual_effect` (forçando `visibility: "gm-secret"` por default; `"public"` destacado em alerta visual) | `soft_warn` | Sanitização narrativa; `compendiumId` validado quando informado |
| **Atmosfera e percepção** | `soundboard_set_loops`, `soundboard_fire_cue` | `soft_warn` | `soundId` validado contra `SOUND_CATALOG`; mostra audiência e CD no card |
| **Iluminação e Cloud of War** | `vision_configure`, `vision_upsert_light`, `vision_remove_light`, `vision_gm_brush`, `vision_set_stealth` | `strict_revision` (brush/stealth) / `phase_only` (luz/ambiente) | Valida bounds do mapa e IDs existentes |
| **Elementos de cena** | `gm_scene_clue_reveal`, `gm_toggle_door`, `gm_scene_npc_action`, `gm_scene_trap_action` (`reveal`/`reset` apenas), `scene_load_planned` | `strict_revision` | Nunca dispara armadilha com dano automático sem revisão; valida IDs na cena ativa |
| **Teste real pelo motor** | `roll_check` (`skill`, `save`, `dice`) | `phase_only` | **Bloqueia `failDamage`** via MCP; o motor do DVinte rola usando a ficha real do herói ao aprovar |
| **Reforço / improviso tático** | `gm_spawn_unit` (preferencialmente `hidden: true`), `gm_intervene` limitado a `reveal_unit` | `strict_revision` | Dry-run prévio verifica célula livre, footprint, `templateId`/`creatureId` da campanha |

**Explicitamente proibidos na allowlist 3B:** `start_encounter`, `finish_encounter`, `close_session`, `pause_session`, `resume_session`, `combat_action`, `ai_step_action`, `ai_play_unit_turn`, `gm_grant_loot`, `gm_identify_item`, `rest_party`, `gm_intervene` de HP/condição/iniciativa/pular turno, `gm_scene_trap_action` com `trigger`.

### 14.4 Ferramentas MCP (`lib/server/gm-copilot/session-propose-tools.ts`)
1. `propose_session_action(campaignId, sessionId, expectedRevision, idempotencyKey, items[], batchTitle?)` — aceita 1 proposta ou um pacote correlacionado (`1..5` itens com mesmo `batchId`). Executa **dry-run de validação** contra o estado atual antes de gravar (rejeita IDs/células inválidos imediatamente para a IA corrigir sem sujar a fila do Mestre).
2. `list_pending_session_proposals(campaignId, sessionId)` (`session:read`) — permite à IA conferir se uma proposta ainda está pendente, aprovada ou descartada antes de duplicar sugestões.
3. `cancel_session_proposal(campaignId, sessionId, proposalId, idempotencyKey)` (`session:propose`) — permite à IA retratar uma proposta ainda `pending` que ela mesma criou (nunca desfaz ação já aprovada).
4. `create_session_recap_draft(campaignId, sessionId, idempotencyKey, recap)` (`session:propose` ou `campaign:narrative:draft`) — grava rascunho privado em `gm_copilot_draft` para revisão no `SessionWrapUpModal`.

### 14.5 SSE GM-only e UX de 1 clique na mesa
- **Notificação instantânea sem vazar para jogadores:** em `lib/server/gm-campaign/stream.ts`, quando `gmMember.role === "gm"`, incluir consulta leve de `max(updated_at)` / contagem de `gm_copilot_proposal` com `status = 'pending'` da sessão e emitir `event: proposals` dedicado (jogadores nunca recebem esse evento).
- **Barra de aprovação na UI (`GmSessionControlPanel.tsx` / `SessionTableClient.tsx`):**
  - Badge discreto + faixa flutuante com preview da proposta (ou pacote `batchId`), alvo, efeito público/privado e alerta se a `revision` avançou (`soft_warn` permite confirmar na revisão atual; `strict_revision` bloqueia e sinaliza "Desatualizada — peça reavaliação").
  - Aprovação existe **somente** em rota web autenticada por cookie + CSRF + papel GM (`/api/mesa/[campaignId]/sessoes/[sessionId]/copilot-proposals/[proposalId]/approve` e `/batch/[batchId]/approve`), executando via `executeGmSessionCommand` com `idempotencyKey` derivada do `proposalId` (impede execução dupla).
  - **Nenhuma tool MCP pode aprovar propostas.**
- **Pós-sessão (`SessionWrapUpModal.tsx`):** botão *"Carregar rascunho do Copiloto"* preenche o formulário de recap e continuidade para o Mestre editar e publicar manualmente.

---

## 15. Fatia 3C — Condução Delegada de Encontros (Tática Autorizada por Combatente)

### 15.1 Objetivo e princípio de jogo justo
Permitir que o Mestre delegue temporariamente ao Copiloto o controle tático de **combatentes específicos** (inimigos e/ou NPCs aliados sem dono jogador) durante um encontro ativo, **sem precisar aprovar manualmente cada ação de combate**.

**Cenário-guia (ex.: *As Cinzas do Primeiro Deus* — luta de Tharion contra uma criatura de fogo):**
- O Mestre pode delegar a criatura de fogo (ou Tharion + a criatura de fogo, ou somente um deles) com diretivas claras sobre personalidade tática, objetivos e riscos reais.
- **Princípio inegociável:** o destino de Tharion e dos heróis emerge **genuinamente das decisões dos jogadores, da tática legal e das rolagens reais do motor do DVinte** — nunca de um resultado narrativo pré-fabricado pela IA. A IA escolhe apenas entre ações legais; o servidor do DVinte resolve dados, BBA, CA, camuflagem/iluminação, ataques de oportunidade, consumo de magias/cargas, resistências, reduções de dano, condições e morte/estabilização.

### 15.2 Ativação explícita, contrato de delegação (`gm_copilot_combat_delegation`) e escopo
- **Escopo OAuth dedicado:** `session:combat:delegate` (`readOnly: false`, exige novo consentimento explícito na UI `/mesa/conexoes-ia`; jamais herdado de `session:propose` ou `campaign:draft`).
- **Feature flag dedicada:** `MCP_DELEGATED_COMBAT_ENABLED` (default `false` em todos os ambientes, além de `MCP_ENABLED=true`, `MCP_LIVE_SESSION_ENABLED=true` e `MCP_PILOT_ALLOWLIST`).
- **Tabela `gm_copilot_combat_delegation` (lease vinculado estritamente a 1 `encounterRunId`):**
  - `id`, `campaignId`, `sessionId`, `encounterRunId` (FK para `gm_encounter_run`), `grantedByUserId`, `allowedClientId` (vincula ao cliente OAuth autorizado), `status` (`"active" | "paused_for_gm" | "revoked" | "completed" | "expired"`), `pauseReason` (nullable).
  - `delegatedCombatantIds`: `text[]` — lista explícita e fechada de `combatantId` autorizados.
    - **Invariante de servidor obrigatória:** só é permitido incluir combatentes presentes em `run.combat.combatants` que satisfaçam **`!combatant.ownerId`** (cobre monstros `team: "monsters"` e NPCs aliados como Tharion `team: "party", ownerId: undefined`; **bloqueia categoricamente qualquer herói controlado por jogador**).
  - `directiveJson`: diretiva estruturada definida pelo Mestre antes/durante o encontro:
    - `globalGoal`: objetivo tático geral do encontro (ex.: *"a criatura de fogo protege o altar; Tharion tenta segurar a linha para os heróis"*, máx. 600 chars).
    - `combatantDirectives`: mapa por `combatantId` com `roleIntent`, `tacticalGoals[]`, `restrictions[]` (ex.: *"não usar magia X antes da rodada 3"*, *"não fugir do altar"*, *"evitar fogo amigo em aliados"*), `victoryConditions[]`, `defeatOrRetreatConditions[]`, `narrativeLimits` (incluindo explicitação de **risco real / letalidade** — ex.: *"combate letal sem piedade; Tharion pode cair ou morrer se os jogadores não o socorrerem"*).
    - `stopConditions`: gatilhos automáticos de pausa/escalada para o Mestre (ex.: `pauseIfCombatantHpPercentBelow` por ID, `pauseIfAnyHeroDown: boolean`, `pauseAtRound?: number`, `pauseOnLastEnemy: boolean`).
      - **Comportamento aprovado:** por padrão, pausam **apenas a delegação** (`status = "paused_for_gm"`) e alertam o Mestre no painel; cada gatilho crítico aceita a opção configurável `pauseSessionOnTrigger?: boolean` (default `false`) para pausar a sessão inteira somente quando o Mestre quiser janela explícita para intervir (ex.: na luta de Tharion, mantendo sempre real a possibilidade de derrota).
      - **Invariante inegociável (sem rollback):** gatilhos são avaliados **somente pós-ação**; eles interrompem apenas novas ações futuras da delegação e **nunca desfazem, revertem ou anulam uma ação já resolvida legitimamente pelo motor** (rolagens, dano, condições, consumo de recursos e morte/queda permanecem intactos).
    - `aooPolicy`: `"auto_engine"` (**padrão aprovado** — o motor do DVinte resolve Ataques de Oportunidade automaticamente respeitando alcance, condições, usos/limite de AoO por rodada e regras D&D 3.5, sem travar o movimento dos jogadores) ou `"copilot_prompt"` (opt-in explícito do Mestre para pausar aguardando reação legal do Copiloto com fallback manual/local).
    - `visibilityPolicy`: `"combatant_perception"` (**padrão aprovado** — o combatente delegado só conhece o que realmente percebe no Cloud of War/linha de visão/furtividade, sem metagaming de armadilhas ou segredos) ou `"gm_tactical"` (somente por autorização explícita do Mestre quando fizer sentido narrativo).
    - `maxActionsPerTurn`: inteiro `1..8` (default `6`, trava contra loops de ação livre/movimento).
    - `expiresAt`: expiração curta (default 2 horas ou até o fim do encontro, o que vier primeiro).
  - **Encerramento automático transacional:** `finish_encounter`, `close_session` ou transição de `combat.status !== "active"` marcam atomicamente toda delegação daquela run como `"completed"` na mesma transação do Postgres.
  - **Revogação instantânea:** botão do Mestre na UI altera `status = "revoked"` (ou remove 1 `combatantId` específico da lista) imediatamente; qualquer chamada MCP concorrente revalida a linha sob `FOR UPDATE` e é rejeitada.

### 15.3 Fluxo de turno e ferramentas MCP (`lib/server/gm-copilot/session-delegate-tools.ts`)
1. **`get_delegated_turn_context(campaignId, sessionId, encounterRunId)`** (`session:combat:delegate` + `session:read`):
   - Verifica sessão em `phase === "combat"`, delegação `"active"` para aquela run e `clientId`.
   - Informa `waitingForDelegatedActor: boolean`, `activeActorId`, `isPendingAoo`, `revision`, `round`, `turnIndex`.
   - Quando **não** for turno de um combatente delegado (ex.: turno de um jogador ou unidade manual do Mestre), retorna estado resumido + `legalActions: []` e instrução explícita de aguardar sem tentar agir.
   - Quando **for** turno (ou `pendingAoo` sob `aooPolicy === "copilot_prompt"`) de um combatente delegado:
     - Retorna a `directiveJson` daquele combatente, resumo tático respeitando `visibilityPolicy` (sem segredos de campanha, sem notas privadas de jogadores, sem ficha completa de heróis além do observável), miniatura ASCII do tabuleiro, recursos restantes (PV, slots de magia, consumíveis, ações restantes no turno: padrão/movimento/passo de 5 pés) e a **lista fechada de ações legais computada no servidor por `getLegalActions(run.combat, actorId)`**, cada uma com um `actionKey` determinístico e descrição canônica.
2. **`execute_delegated_combat_action(campaignId, sessionId, encounterRunId, combatantId, expectedRevision, idempotencyKey, action, tacticalNotePrivate?)`** (`session:combat:delegate`):
   - Executa em **uma única transação serializada** (`SELECT ... FOR UPDATE` em `gm_session`, `gm_encounter_run` e `gm_copilot_combat_delegation`):
     1. Revalida `MCP_ENABLED`, `MCP_LIVE_SESSION_ENABLED`, `MCP_DELEGATED_COMBAT_ENABLED`, allowlist, grant de campanha, escopo `session:combat:delegate`, papel GM ativo e rate limit.
     2. Verifica `gm_copilot_idempotency` (replay idempotente retorna recibo original; payload divergente retorna `409 IDEMPOTENCY_CONFLICT`).
     3. Revalida `sess.phase === "combat"` (bloqueia se `paused`, `scene` ou `closed`), `sess.activeRunId === encounterRunId`, `sess.revision === expectedRevision` (caso contrário `409 REVISION_CONFLICT` com `currentRevision`).
     4. Revalida delegação `status === "active"`, `expiresAt > now()`, `allowedClientId === principal.clientId`, `delegatedCombatantIds.includes(combatantId)`.
     5. Revalida no estado atual de `run.combat`: combatente existe, **`!combatant.ownerId`**, e é estritamente o ator da vez (`run.combat.pendingAoo ? pendingAoo.reactorId === combatantId && aooPolicy === "copilot_prompt" : currentActor(run.combat).id === combatantId`). Caso contrário `409 NOT_COMBATANT_TURN`.
     6. Revalida teto `actionsThisTurn < maxActionsPerTurn` (evita loop infinito no turno).
     7. **Validação estrita de legalidade no motor:** computa `const legal = getLegalActions(run.combat, combatantId)` no servidor e valida que `action` corresponde **exatamente** a uma ação contida em `legal` (nunca aceita dano, rolagem, alvo fora de alcance, magia sem slot ou parâmetro inventado).
     8. Executa exclusivamente pelo motor determinístico existente (`resolveCombatActionWithFogBump` → `applyAction` → `syncRunVisionMemory` → `syncCombatHeroVitals`), com `shouldPromptAoo` respeitando `aooPolicy` para unidades delegadas e preservando prompt de AoO para jogadores humanos.
     9. Incrementa `gm_session.revision`, registra recibo em `gm_command` + `gm_copilot_idempotency`, emite log público normal do combate em `gm_event` (idêntico ao combate padrão, sem vazar que veio de prompt/diretiva) e registra **log auditável privado do Mestre** (`visibility: "gm-secret"`, contendo `combatantId`, `action`, `tacticalNotePrivate` sanitizada até 280 chars, `correlationId` e resultado real dos dados).
     10. Avalia `stopConditions` da diretiva sobre o novo estado **pós-ação** (nunca revertendo a ação recém-resolvida): se algum gatilho disparar (ex.: Tharion abaixo do limiar de PV ou herói inconsciente), a ação já aplicada permanece integralmente persistida, a delegação passa para `status = "paused_for_gm"` com `pauseReason` claro, o Mestre é alertado via SSE GM-only e — **somente se `pauseSessionOnTrigger: true` estiver configurado naquele gatilho crítico** — a sessão é colocada em `phase = "paused"` para aguardar decisão do Mestre.
   - **Retorno:** resultado real calculado pelo DVinte (rolagens, acerto/erro, dano, resistências, condições aplicadas, `bumped`, `pendingAoo`, `newRevision`, `turnEnded`, `delegationStatus`, e próximas `legalActions` se ainda for o turno do mesmo combatente).

### 15.4 Fronteira de segurança — o que a delegação NUNCA pode fazer
Mesmo com `session:combat:delegate` ativo, o servidor bloqueia categoricamente qualquer tentativa via delegação de:
- Controlar heróis de jogadores (`combatant.ownerId !== undefined`);
- Editar fichas, atributos, PV, CA, equipamentos, magias ou inventário;
- Invocar `gm_intervene`, `roll_check`, `gm_grant_loot`, `gm_identify_item`, `rest_party`, `gm_spawn_unit`, `gm_toggle_door`, `gm_scene_clue_reveal`, `vision_gm_brush`;
- Alterar regras do encontro, `aiDifficulty`, `settings` da campanha ou resultados de dados;
- Encerrar o encontro (`finish_encounter`), fechar sessão (`close_session`), revelar segredos ou gerar consequências externas ao encontro (capítulos, Atlas, XP, recompensas, recaps). Se o Copiloto identificar uma consequência narrativa relevante (ex.: a criatura de fogo queima a ponte ou Tharion grita um aviso), deve usar a **Fatia 3B** (propor ao Mestre) ou responder no chat — nunca executar sozinho.

### 15.5 Resiliência, reconexão, indisponibilidade da IA e fallback seguro na mesa
Como o protocolo MCP é pull-based (o assistente externo chama o DVinte), a mesa **nunca pode travar** se a IA demorar, perder conexão no iPhone ou atingir limite do provedor:
- **Indicador claro na UI do Mestre (`GmSessionControlPanel.tsx`):** quando o turno cai em um combatente delegado, exibe banner *"Turno delegado ao Copiloto: [Nome]"* + cronômetro de espera + status da delegação (`active` / `paused_for_gm`).
- **Três controles de 1 clique sempre disponíveis ao Mestre:**
  1. **Assumir Manual Agora:** revoga a delegação daquele combatente (ou de todo o encontro) imediatamente e devolve os controles normais do tabuleiro ao Mestre.
  2. **Fallback Motor Local (1 turno):** executa `playAiUnitTurn` (a IA tática determinística embutida do DVinte) naquele turno sem revogar o contrato de delegação — se o Copiloto voltar no próximo turno, continua normalmente; se mandar uma chamada atrasada referente à revisão antiga, recebe `409 REVISION_CONFLICT` / `409 NOT_COMBATANT_TURN` sem duplicar nada.
  3. **Pausar Sessão / Pausar Delegação:** congela imediatamente qualquer ação delegada (`409 SESSION_PAUSED` / `DELEGATION_PAUSED`) enquanto o Mestre resolve algo na mesa e permite retomar depois com 1 clique.
- **Reconexão limpa:** se o cliente MCP reconectar após queda de rede, basta chamar `get_delegated_turn_context` para ler `revision` e `legalActions` atuais; qualquer retry de chamada anterior com mesma `idempotencyKey` devolve o recibo original sem reexecutar o ataque.
- **Zero exposição aos jogadores:** `projectSessionForViewer` para `role === "player"` **nunca** inclui `gm_copilot_combat_delegation`, diretivas, `tacticalNotePrivate`, `stopConditions` nem logs privados de auditoria.

---

## 16. Dependências, Migrations, Feature Flags e Isolamento do Atlas

### 16.1 Grafo de dependências e ordem de entrega
```mermaid
flowchart LR
  F1["Fatia 1: OAuth + Mapas (Concluída)"] --> F2A["Fatia 2A: NPCs, Elenco e Encontros (Concluída)"]
  F2A --> F2B["Fatia 2B: Roteiro Narrativo + Compêndio SRD"]
  F2B --> F3A["Fatia 3A: Condução Consultiva (session:read)"]
  F3A --> F3B["Fatia 3B: Propostas Assistidas + Pós-Sessão (session:propose)"]
  F3A --> F3C["Fatia 3C: Condução Delegada de Encontros (session:combat:delegate)"]
  F3B -. "opcional: propor consequências externas" .-> F3C
  ATLAS["Atlas Fatia 2 + Fatia 3 MCP (Worktree independente)"] -. "sem bloqueio mútuo" .-> F2B
```

### 16.2 Isolamento total da implementação do Atlas em andamento
- **Não tocar** nas worktrees `feat/atlas-fatia-2`, `integration/atlas-fatia-2` ou `feat/atlas-fatia-3-mcp`, nem nos arquivos `world-map*`.
- **Reserva de numeração de migrations:** `0017`–`0021` (Atlas F1/F2/F3, Artefatos e Retratos de NPC já integrados na `origin/main`) permanecem intocadas. As novas migrations aditivas deste plano começam a partir de **`0022+`** (reconciliadas com `origin/main` no momento da criação de cada worktree):
  - **Fatia 2B:** sem migration obrigatória (reutiliza `gm_chapter`, `gm_location`, `gm_scene`, `gm_session_plan`, `gm_campaign_entry`, que já possuem `revision` e `visibility`).
  - **Fatia 3A (`0022_gm_copilot_session_config.sql`):** tabela/colunas aditivas para configuração de copiloto por sessão (`gm_session_copilot_config`).
  - **Fatia 3B (`0023_gm_copilot_proposals_drafts.sql`):** tabelas aditivas `gm_copilot_proposal` e `gm_copilot_draft` + limpeza de expirados no cron `app/api/cron/cleanup/route.ts`.
  - **Fatia 3C (`0024_gm_copilot_combat_delegation.sql`):** tabela aditiva `gm_copilot_combat_delegation` + índices por `(encounter_run_id, status)` e `(session_id, status)`.
- **Separação modular para evitar conflitos de merge:** cada fatia vive em arquivo dedicado em `lib/server/gm-copilot/` (`compendium-tools.ts`, `narrative-tools.ts`, `session-read-tools.ts`, `session-propose-tools.ts`, `session-delegate-tools.ts`), com registro enxuto em `mcp-handler.ts` e escopos aditivos em `lib/game/gm-copilot/scopes.ts`.
- **Worktrees isoladas por fatia (a partir de `origin/main` atualizada):**
  1. `feat/gm-copilot-prep-narrative` (Fatia 2B)
  2. `feat/gm-copilot-live-read` (Fatia 3A)
  3. `feat/gm-copilot-live-propose` (Fatia 3B)
  4. `feat/gm-copilot-delegated-combat` (Fatia 3C — iniciar somente após revisão explícita deste plano e conclusão de 3A/3B)

### 16.3 Matriz de Feature Flags (todas fail-closed por padrão)
| Variável de ambiente | Default | Controla | Rollback instantâneo |
|---|---|---|---|
| `MCP_ENABLED` | `false` | Endpoint `/api/mcp` e `.well-known/*` (já existente) | Desliga todo o MCP sem apagar dados |
| `MCP_PILOT_ALLOWLIST` | vazio | Contas autorizadas no piloto (sem fallback permissivo em prod) | Remove usuário instantaneamente |
| `MCP_LIVE_SESSION_ENABLED` | `false` | Fatias 3A (`session:read`) e 3B (`session:propose`) | Desliga leitura/propostas ao vivo mantendo preparação offline intacta |
| `MCP_DELEGATED_COMBAT_ENABLED` | `false` | Fatia 3C (`session:combat:delegate`) e UI de delegação | Bloqueia ações delegadas imediatamente; mesa continua normalmente em manual/motor local |

---

## 17. Plano de Testes, Critérios de Aceite e Rollout Progressivo

### 17.1 Critérios de aceite por fatia

- **Fatia 2B (Preparação Narrativa + Compêndio):**
  1. `search_compendium` / `get_compendium_entry` e `get_sound_catalog` retornam IDs canônicos e `supportLevel` reais sem invenção.
  2. IA cria em campanha fictícia: 1 capítulo + 1 local + 1 cena (com pistas, armadilha, cue `read-aloud`, mapa e NPCs) + 1 plano de sessão + 1 nota privada; todos nascem `gm-secret`/`draft` e invisíveis no endpoint de jogador.
  3. Após o Mestre publicar/revelar um item na UI, `revise_*` falha com `409 ALREADY_VISIBLE_TO_PLAYERS`.
  4. A cena criada via MCP carrega corretamente na sessão via `scene_load_planned`.
  5. Idempotência transacional, `REVISION_CONFLICT`, isolamento cross-campaign e escopos novos exigindo reconsentimento passam 100% em Postgres descartável.

- **Fatia 3A (Condução Consultiva):**
  1. Com toggle da sessão desligado, `list_active_sessions` não lista a sessão e `get_session_state` retorna erro sanitizado de acesso negado.
  2. Com toggle ligado, `overview`, `combat`, `events` (cursor `afterSeq`) e `party_sheets` retornam dados fiéis ao snapshot de Mestre sem vazar nada a jogadores e sem estourar limites de payload.
  3. Fechar a sessão desliga automaticamente o acesso ao vivo; revogar grant/papel GM bloqueia imediatamente.

- **Fatia 3B (Propostas Assistidas + Pós-Sessão):**
  1. Proposta individual e pacote `batchId` (ex.: som + luz + spawn oculto + `roll_check` sem `failDamage`) aparecem em tempo real na tela do Mestre via SSE GM-only (e **zero** evento chega no SSE do navegador de jogador).
  2. Aprovação em 1 clique executa via `executeGmSessionCommand` com cookie + CSRF; aprovação duplicada é idempotente; `strict_revision` bloqueia após mudança de revisão enquanto `soft_warn` permite reconfirmar explicitamente.
  3. Qualquer tentativa de propor comando fora da allowlist (ex.: `finish_encounter`, `gm_grant_loot`, `failDamage`, `combat_action`) é rejeitada antes de gravar.
  4. Rascunho de recap pós-sessão fica invisível para jogadores até o Mestre carregar e publicar manualmente no `SessionWrapUpModal`.

- **Fatia 3C (Condução Delegada de Encontros):**
  1. **Autorização e invariantes no servidor:**
     - Tentativa de criar delegação incluindo herói de jogador (`ownerId` presente) é rejeitada (`400`/`403`).
     - Token sem `session:combat:delegate`, flag `MCP_DELEGATED_COMBAT_ENABLED=false`, outro `clientId`, sessão `paused`/`scene`/`closed` ou outro `encounterRunId` são rejeitados antes de qualquer mutação.
     - Delegação de **NPC aliado sem `ownerId` + inimigo** (cenário sintético análogo a Tharion vs. criatura de fogo) funciona simultaneamente com controle humano dos heróis dos jogadores.
  2. **Legalidade estrita e fidelidade às regras:**
     - Ações fora de `getLegalActions` (alvo fora de alcance, magia sem slot, dano/rolagem fabricada, movimento através de parede, `gm_intervene`, loot, edição de ficha) são rejeitadas com `400 ILLEGAL_ACTION` sem alterar `revision`.
     - Dados, dano, resistências, consumo de slots, AoO e morte/estabilização são resolvidos 100% pelo motor DVinte; nenhuma diretiva altera resultados de dados.
  3. **Concorrência, duplicidade, turno errado e revogação:**
     - Duas chamadas simultâneas com mesma `idempotencyKey` executam apenas 1 vez; payload diferente retorna `409 IDEMPOTENCY_CONFLICT`.
     - Chamada com `expectedRevision` obsoleta retorna `409 REVISION_CONFLICT`; chamada fora do turno do combatente retorna `409 NOT_COMBATANT_TURN`.
     - Corrida entre "Revogar Delegação" pelo Mestre e `execute_delegated_combat_action` simultâneo é serializada via `FOR UPDATE`: após revogação confirmada, nenhuma ação delegada entra.
     - `stopConditions` (ex.: aliado abaixo de limiar de PV ou herói caído) são avaliados pós-ação: interrompem apenas novas ações delegadas (`paused_for_gm`, e opcionalmente `phase = "paused"` somente quando `pauseSessionOnTrigger: true`), **sem jamais desfazer ou reverter** o dano, condições ou resultado da ação já resolvida pelo motor.
     - Com `aooPolicy: "auto_engine"` (padrão), AoOs de combatentes delegados são resolvidos pelo motor respeitando alcance, condições e limite de usos sem travar turnos; com `visibilityPolicy: "combatant_perception"` (padrão), o contexto delegado não recebe unidades/células fora da percepção do combatente.
  4. **Multiplayer (2+ navegadores: Mestre + 2 Jogadores sintéticos) e fallback:**
     - Jogadores agem normalmente em seus turnos; nos turnos delegados, recebem atualizações em tempo real pelo SSE sem qualquer vazamento de diretivas, `tacticalNotePrivate`, `gm_copilot_combat_delegation` ou logs privados no `PlayerSessionSnapshot`.
     - Simulação de queda/indisponibilidade da IA no meio do turno delegado: Mestre usa **"Fallback Motor Local (1 turno)"** ou **"Assumir Manual Agora"** sem travar a batalha; quando a IA reconecta, chamadas obsoletas são rejeitadas com segurança e a nova leitura retoma sem estado corrompido.
     - Encerrar o encontro (`finish_encounter`) encerra automaticamente a delegação e bloqueia qualquer chamada tardia.

### 17.2 Rollout progressivo e governança
1. **Estágio 0 — Revisão do plano (atual):** validar este documento com Rogério antes de iniciar qualquer código das Fatias 2B–3C (em especial os limites da Fatia 3C).
2. **Estágio 1 — Fatia 2B (Preparação + Compêndio):** testes unitários + E2E Postgres descartável + `tsc` + `lint` + `build` + MCP Inspector → revisão e merge após reconciliar com o Atlas.
3. **Estágio 2 — Fatia 3A (Leitura ao vivo):** validação em 2 navegadores (Mestre + Jogador) em campanha fictícia piloto + homologação HTTPS com `MCP_LIVE_SESSION_ENABLED=true` apenas para allowlist.
4. **Estágio 3 — Fatia 3B (Propostas + Pós-sessão):** testes multiplayer 2+ navegadores com pacotes de cena, SSE GM-only e rascunho de recap → validação real no ChatGPT/Buddy pelo iPhone em campanha fictícia.
5. **Estágio 4 — Fatia 3C (Delegação de encontros — piloto restrito):** ativar `MCP_DELEGATED_COMBAT_ENABLED=true` primeiro apenas em homologação com batalha sintética (NPC aliado + criatura de fogo + 2 jogadores), validando queda de rede, fallback local, `stopConditions`, auditoria privada e zero vazamento.
6. **Estágio 5 — Uso em campanha real (*As Cinzas do Primeiro Deus*):** somente após aprovação explícita do Mestre em cada estágio, consentimento manual do novo escopo em `/mesa/conexoes-ia`, sem migração ou deploy de produção sem revisão específica de segurança e sempre com rollback imediato via feature flag.

