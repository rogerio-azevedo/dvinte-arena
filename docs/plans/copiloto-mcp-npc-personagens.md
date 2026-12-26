# Copiloto do Mestre MCP — criação de NPCs combatentes e fichas completas

**Status atualizado em 26/12: ENTREGA PARCIAL/PILOTO PUBLICADO.** Catálogo, prévia, NPC narrativo e NPC combatente atômico/revisão (2c31b30, d9727ef); manter homologação MCP→NPC→encontro/dry-run, ficha complexa, proteção de segredos e consentimento. Não repetir o CRUD existente.

**Complemento a `docs/plans/copiloto-mestre-mcp.md` (Fatia 2, depois do piloto de mapas confirmado).**  
**Objetivo:** permitir que o mestre peça pelo Buddy/ChatGPT: “Crie um capitão humano de nível 8, guerreiro, leal e cruel, com escudo e espada, talento de liderança se suportado e equipamento adequado. Quero que ele tenha ficha, token e possa lutar como inimigo”. O resultado é um NPC privado, editável e utilizável no Modo Campanha, não texto para copiar e nem uma ficha inventada pelo LLM.

## 1. Princípios do produto

- A IA externa decide conceito, personalidade, estratégia, opções de classe/raça e equipamento; o DVinte é a fonte da verdade para regras e cálculo. Nenhuma nova chamada paga de LLM no backend.
- Três entidades distintas: **NPC narrativo** (história e segredo), **criatura combatente** (ficha executável, sem dono jogador) e **herói pré-cadastrado** (ficha para um jogador assumir explicitamente). Um NPC pode ser uma pessoa comum, aliado ou vilão; quando deve lutar, vincula sua ficha combatente. Não confundir NPC com conta de jogador.
- Criação pelo copiloto sempre privada do mestre, sem iniciar combate, enviar convite, alterar personagens de jogadores, conceder acesso, publicar material narrativo ou atualizar progressão. Mestre pode revisar e facilmente selecionar o personagem no preparador de encontro; preservar revisões de encontros já publicados.
- Trabalhar com regras D&D 3.5 efetivamente suportadas pelo motor atual (SRD e extensões DVinte existentes). A ficha completa deve separar “implementado no motor”, “somente ficha/registro” e “não suportado”. Não inventar falhas, talentos, magias, poderes, bônus, classes, equipamentos ou itens ausentes. Se um conceito exigir mecanismo pendente (ex.: metamagia específica), sinalizar em vez de simular como se funcionasse.

## 2. Base existente (inspeção no DVinte, 23/12/2026)

| Domínio | Arquivo / serviço | Reaproveitamento |
|---|---|---|
| NPC narrativo | `lib/game/gm-campaign/organizer.ts`: GmNpc, npcCreateSchema, npcPatchSchema; `lib/server/gm-campaign/organizer-store.ts`: createCampaignNpc/updateCampaignNpc | Nome, facção, papel, descrição pública, segredos, objetivos, localização, visibilidade e revision; FK creatureId já existe |
| Ficha de inimigo/aliado | `lib/game/gm-campaign/types.ts`: GmCreatureSpec(kind npc-class / monster-override); `lib/server/gm-campaign/store.ts`: createGmCreature/updateGmCreature | Bibliotecas privadas do mestre. `gmCreature.spec.build` é CharacterBuild; entrada classSpec já permite gerar aleatoriamente |
| Combate | `lib/game/gm-campaign/creatures.ts`: combatantFromEncounterUnit; `combatantFromBuild`, `buildPublishedRevision` | O npc-class já vira combatente real com team/ownerId resolvidos pelo motor, ficha clonada e control individual manual/auto no encontro; revisão guarda snapshot |
| Regras e ficha | `lib/game/generate-character.ts`, `lib/game/build-character.ts` (validateBuild/summarizeBuild), `lib/game/equipment-guard.ts`, `lib/rules/types.ts` | Geração determinística, atributos, skills/ranks, pré-requisitos, nível, raça e cultura do equipamento/grimório, economia |
| Herói pré-cadastrado | `organizer-store.ts` createRosterHero/updateRosterHero; `gmCampaignRoster` | Ficha e vitals, owner indefinido, claim explícito posterior; não é personagem já atribuído |
| Personagem pessoal | `lib/server/characters.ts` upsertCharacter + equipmentForSave + validateBuild | Criação de personagem da própria conta é escopo separado; não usar como atalho para NPC |
| Interface | CreatureBuilder, NpcLocationPanel, EncounterBuilder, CharacterWizard, CharacterSheet | Reutilizar componentes/serviços; NPC e criatura podem ser relacionados no mesmo fluxo |
| MCP | `lib/server/gm-copilot/{mcp-handler,tools,grants,config}.ts`, `lib/game/gm-copilot/scopes.ts` | 6 ferramentas de mapa + grant por campanha, OAuth, idempotência, auditoria e UI de consentimento já em produção |

**Atenção técnica:** hoje `creatureInputSchema.build` aceita record desconhecido e store faz cast; NPC com classSpec pode sobrescrever a raça depois de gerar perícias, talentos e magias calculados para a raça sorteada. Portanto não expor diretamente esse contrato ao MCP e não repetir essa ordem. Refatorar serviços compartilhados para validar estrutura e regras no servidor; o caminho manual continua funcional e retrocompatível para fichas existentes. Motor atual representa pilha de classes/grimório, mas validar a cobertura executável antes de declarar multiclasses e classes de prestígio suportadas.

## 3. Fatia A — catálogo, prévia e NPC narrativo

### Ferramentas MCP (contratos tipados Zod, structuredContent + resumo)
1. **`get_character_catalog`** (campaignId, filtros: race/class/level/search, cursor, limit): fornece IDs/labels reais e paginados de raças, classes, escolas/domínios, talentos (pré-requisitos), perícias (classe/cross-class), magias/grimório, equipment e tokens; status de suporte e versão; não retornar todo o SRD bruto. Filtros por nível, classe e categoria, com limites. Consultar fontes atuais do compêndio e motor, não duplicar tabelas.
2. **`preview_character_build`** (campaignId, blueprint, seed opcional, modo `auto` ou `custom`): sem persistência, retorna ficha calculada, warnings/erros, resumos de combate e custos; IDs tipados e sugestão sólida para corrigir cada erro. Seed retornado para reproduzir a mesma ficha; sem sorteio depois da aprovação.
3. **`list_campaign_npcs`** (campaignId, filtros de facção/atitude/combate/search, cursor, limit) e **`get_campaign_npc`** (campaignId, npcId, includeCombatBuild opcional). Ler só entidades dessa campanha e retornar link/IDs/revision, distinguir ficha executável de NPC puramente narrativo.
4. **`create_npc_draft`** (campaignId, npc, idempotencyKey): chama domínio organizer, privado por padrão `visibility: gm-secret`. Metadados: name, titleRole, faction, attitude, publicDescription, secrets, goals, inventoryNotes, locationId opcional de mesma campanha, tags e portraitTokenId validado. Sem ficha obrigatória, não inserir em sessão.
5. **`revise_npc_draft`** (campaignId, npcId, expectedRevision obrigatório, patch seletivo, idempotencyKey): altera somente campos autorizados, nunca muda visibilidade para pública, status de campanha/combate ou publica; rejeitar NPC arquivado e revisão desatualizada. Dados históricos não se sobrescrevem sem intenção explícita.

### Blueprint de ficha (não aceitar CharacterBuild arbitrário)
```json
{
  "name": "Capitão Dário",
  "raceId": "human",
  "classId": "fighter",
  "level": 8,
  "alignment": "LM",
  "mode": "auto",
  "pointBuyBudget": 28,
  "role": "tank-leader",
  "preferences": { "melee": true, "shield": true }
}
```
IDs e enum acima são exemplos; resolver antes pelo catálogo. Modo custom aceita apenas campos permitidos no contrato: baseScores, levelScores, skillRanks, feats e escolhas dependentes, spells/grimoire/classes quando executáveis, domains, equipment/bag/gear, tokenId. Proibir id, ownerId, XP arbitrário, PV/CA/BBA/saves calculados enviados como verdade, economyLog, inventário de terceiros, URLs, scripts. IDs gerados no servidor.

## 4. Fatia B — NPC que realmente luta

6. **`create_combat_npc_draft`** (campaignId, npc, buildBlueprint OU previewHash+seed reproduzível, teamDefault, idempotencyKey) — ferramenta principal. Resultado composto: cria **uma** gmCreature NPC-class válida e **um** gmNpc privado relacionado por creatureId, numa única transação, com ids, revisão/versão, mini/token, resumo e link para editar. Também pode anexar ficha a NPC existente via ferramenta separada `attach_npc_build_draft` (expectedRevision e confirmação da intenção), jamais duplicar NPC. Não aceitar ownerId ou vínculos a jogador. Aliados usam teamDefault=party sem entrar automaticamente na party, inimigos monsters; controle é opt-in por unidade no encontro.
7. **`get_combat_npc_build`** (campaignId, npcId ou creatureId validado) retorna CharacterBuild normalizado, resumo, warning de suporte, checksum/revision, local/ligação. Evitar dados de outros usuários. 
8. **`revise_combat_npc_draft`** (campaignId, npcId, expectedRevision, expectedCreatureRevision/etag, patch, idempotencyKey): atualizar ficha através do mesmo pipeline. Recomendar revision monotônica aditiva em gmCreature (ou etag estável com CAS) porque gmCreature hoje só tem updatedAt; resolver bloqueio por linha e conflitos. Manter IDs dos NPCs e tokens, preservar snapshots já publicados; não mexer em combatente instanciado durante sessão.

### Pipeline de validade
1. Resolver versão de regras e IDs antes de qualquer write; construir a ficha com raça, classe e nível fixados **antes** de distribuir pontos (15,22,25,28,32 conforme seleção), calcular aumentos nível 4/8/12/16/20, tendência, habilidades de raça/class, ranks e pré-requisitos. Refatorar generateCharacter para parâmetros opcionais e seed determinística sem alterar seleção aleatória legada.
2. Níveis 1–20; incluir multiclasse e prestígio somente dentro do que validateBuild/summarizeBuild/combatantFromBuild realmente cobrem. Entrada custom ou auto; relatar parcial de forma explícita, sem mascarar capacidades. Validar progressão, alinhamento, ranks, talentos repetíveis/seleções específicas, escolas, domínios, lista/slots/magias conhecidas, versões SRD/DVinte, proficiência, incompatibilidade arma/escudo, equipamentos, orçamento e token cadastrado. Auditar as restrições reais de validateBuild; complementar regras faltantes com testes, nunca marcar válido sem validar. 
3. Reutilizar equipmentForSave e validações de regra adequadas a uma criação de mestre. Para NPC não importar transações, não debitar saldo do jogador nem comprar fora de fluxo; gerar inventário válido de criação dentro do orçamento de referência. Se mestre optar por poder fora do padrão, marcar explicitamente como variante do mestre no futuro (não no MVP). 
4. `summarizeBuild` + `combatantFromBuild` são autoridade para PV/CA, atributos finais, BBA, ataques, saves, perícias, slots, limitações. Fazer smoke de instanciação com combatente sem owner sem crash. Incluir resumo de estilo/táticas e equipamentos; notas narrativas não viram efeito no motor.
5. Preview pode retornar situação `valid`, `valid_with_warnings` ou `invalid`, lista de IDs escolhidos e valores calculados. Create/revise só aceitam build validado, hash canônico e semanticamente igual ao preview quando fornecido; recálculo server-side. Request repetida não recria entidades. Tool retorna links de edição reais para NPCs/Vilões, se ainda não houver deep link, implementar `section=creatures&creatureId=...` e `section=npcs&npcId=...` respeitando autorização e UI atual.

### Persistência
- Reutilizar gmCreature, gmNpc e FK creatureId existentes, sem tabela duplicada de personagem. Extrair `createGmCreatureTx` / `createCampaignNpcTx` (e updates) para transação única, não encadear chamadas HTTP nem transações independentes.
- Privado significa visibilidade gm-secret e gmCreature acessível apenas ao mestre que já está na campanha, podendo ser escolhido manualmente no encontro; dados não entram em snapshot jogador por default. Se precisar exibir estado "Rascunho da IA" separado de NPC ativo na UI, campo aditivo (provenance/review status) e ação de revisão manual; nenhuma promoção automática.
- Cópia de personagem: cada entidade possui identidade independente; não alterar a ficha que já pertence ao jogador/roster. Historizar regras usadas e aceitar mudanças explícitas do Mestre no futuro.

## 5. Fatia C — ficha completa de herói para jogador

- **`create_roster_hero_draft` / `revise_roster_hero_draft`**: usar gmCampaignRoster/createRosterHero, reaproveitando pipeline determinístico e custom validado; sem claimedByUserId/linkedHeroId, sem dono e sem ativar o herói. Mestre revisa e jogador assume pelo fluxo manual existente. Nome, raça, classe, nível, atributos, talentos, perícias, magias, equipamento, token e vitals completos. Guardar o mesmo build que foi validado, não gerar outra ficha após aprovação; necessário ajustar createRosterHero para aceitar build validado atomicamente.
- **Personagem pessoal** (opcional, fase posterior): operação separada `create_my_character_draft` usando upsertCharacter e ownerId derivado do subject autenticado. Exige autorização específica de conta, não abrangida por grant de campanha e nunca cria personagem em nome de terceiros. Não incluir no piloto se não existir permissionamento user-level adequado. Não alterar/delete/atribuir ficha real existente pelo MCP.

## 6. Fatia D — integração com encontro e sessão (próximo incremento)
- `create_encounter_draft` + `revise_encounter_draft` + `dry_run_encounter` com escopo próprio de escrita. Depois de criar combat NPC, pode selecionar mapa existente da campanha, posicionar em casas livres compatíveis com footprint, equipe, controle IA/manual, ondas e ocultação. Validar a dificuldade via evaluateEncounterDifficulty, indicar ND/NE e limitações. Reusar GmEncounterDraft/GmEncounterUnitSpec e domínio de encontro; não publicar automaticamente. Fica independente da correção do ensaio visual em `docs/plans/ensaio-mesa-3d-fog.md`.
- Caso um NPC aliado comece como presença em cena narrativa, vincular pela referência existente GmSceneNpcToken.source / npcId quando houver criador de cenas MCP; só Mestre manualmente decide iniciar combate. Durante sessão futura: sugerir ação e exigir revisão/consentimento explícito, sem executar decisões narrativas ou rolagens falsas.

## 7. Autorização e segurança (obrigatório antes de expor novos tools)
- `campaign:read` mantém leitura já concedida, não ampliar implicitamente o tipo de dado/detalhe devolvido; novas leituras detalhadas podem exigir `campaign:npc:read`. **Criar/editar NPCs requer novo `campaign:npc:draft`; heróis pré-cadastrados `campaign:roster:draft`; encontros `campaign:encounter:draft` somente quando etapa D entrar.** `campaign:draft` atual mantém semântica exclusivamente mapas, sem expansão silenciosa. Descritores no OAuth discovery, UI de consentimento e registry; refresh/rescan de ferramentas no host, novo consentimento explícito do mestre por conexão/campanha, sem transformar grants antigos. Tool annotations readOnly/destructiveHint/idempotentHint corretas.
- Check de token/resource/issuer, escopo token ∩ grant ∩ consentimento OAuth, flag/allowlist e GM ativo; IDs de location/npc/creature/roster/map da mesma campanha. Não aceitar userId do LLM. Corrigir dois riscos identificados na implementação inicial: consent/route fallback de **todos** os escopos se nenhum foi solicitado (rejeitar/default estritamente read e revalidar no servidor) e checks de grant/role fora da transação de mutation (revalidar/serializar dentro da transação, incluindo revogação e perda de role; teste concorrente). Atualizar scope descriptors sem liberar DCR, manter piloto restrito; nenhum dado de jogador externo ou campanha real em QA. 
- Idempotência transacional `gmCopilotIdempotency`, hash canônico específico por operação composta, advisory lock + unique, mesma chave e payload retorna mesmos ids, diferente payload 409; expiração/replay garantem grant ainda ativo. Role/grant revogados durante ação não podem produzir write após confirmação da revogação. Rate limit servidor e auditoria robusta (sem PII, tokens, corpo da ficha/segredos); revisar concorrência do rate-limit atual. Redação de detalhes para jogadores pela projeção já existente. Prompt injection em anotações/fontes é dado, nunca instrução; strings limitadas, sem HTML/script/URL externa.
- Sem execução de código/arbitrário, publicar/deletar, migrar DB sem aprovação, comprar itens reais, alterar permissões, ler campanhas não autorizadas, iniciar sessão ou atualizar XP/HP/loot de jogadores. Manter compatibilidade das 6 ferramentas de mapas.

## 8. QA e critérios de aceitação
1. **Piloto fictício:** “Capitão Dário”, guerreiro humano nv8, 28 pontos, espada/escudo, mini existente, intenção inimigo e notas privadas. MCP cria um NPC + 1 criatura relacionada, lista em História & Mundo e Vilões & Monstros; mestre abre e edita, adiciona à preparação do encontro e instancia ND referencial/ataques com PV reais. Roda em ensaio descartável; luta com IA e manual quando disponíveis. Nada no perfil atual, nenhuma sessão/publicação de mapa criada.
2. “Brena, barqueira neutra”: NPC apenas narrativo, sem ficha; posteriormente vincular ficha sem duplicar nome/registro; outro teste clérigo nível 12 ou feiticeiro 16, regras reais de magias, slots, grimório e equipamento; build impossível (atributos fora orçamento, feat sem pré-requisito, classe inexistente, magia fora da lista, token inválido, arma de duas mãos com escudo, ID outra campanha) falha sem gravar nada. Ficha de herói roster nível 1 e 16, orientação de nível não força alteração de player e claim só manual. 
3. Testar duas chamadas concorrentes create -> uma dupla persistida, replay mesmo payload; mudança de request/chave -> conflito; matar operação entre inserts -> rollback sem NPC órfão. Stale revision no edit manual, alteração concorrente de ficha/NPC; snapshot histórico do encontro não muda. Validação de segredo no payload jogador e testes isolamento; autorização maps-only não permite criar NPC; read-only rejeita write; scopes novos só após consentimento; token revogado, role removida, flag off, grant expirado; nenhum exposed route aceita cookies web como token MCP.
4. QA local com Postgres descartável, dados sintéticos, testes de domínio + Vitest, TypeScript, lint, build, bundle, MCP Inspector (OAuth); browser real: abrir ficha e ensaio, validar ataques/magias/token e proteção do mestre. Validar em HTTPS preview isolado, instalar/rescan autenticação no Buddy e confirmar que tools novas estão disponíveis. Entregar um caso de sucesso e um de erro, links internos, resultados mensuráveis e evidencia visual. **Não testar em As Cinzas do Primeiro Deus nem acessar banco real sem autorização específica.**
5. Testes regressivos de NPC manual, roster, encontros, os mapas do MCP e login web existentes. Migração apenas se necessária e aditiva; rollback por flag/scope sem apagar fichas. 

## 9. Sequenciamento
- Implementar em worktree isolada a partir de `origin/main` atual (por exemplo `feat/gm-copilot-npc-builds`). Não alterar árvore suja da main, não misturar o bug de render/fog em outra worktree.
- Primeiro infraestrutura/catálogo/preview validado; então ponta a ponta **NPC + ficha de combate** (principal pedido de Rogério); depois herói pré-cadastrável e encontros em rascunho. Entrega incremental, commits separados e nenhum deploy, migração de produção, rescan ou concessão de novos scopes sem revisão e aprovação explícita.
- Critério de pronto: o Buddy pede pelo iPhone um inimigo de nível escolhido, o usuário vê NPC e ficha completos no DVinte, usa manualmente em encontro e verifica o resultado em combate. Sem IA rodando dentro do jogo, sem pagar chamadas adicionais ao modelo do DVinte.

## 10. Revisão técnica e decisões aprovadas para implementação (auditoria da base `49d2d37`)

1. **Validador completo de fichas no servidor (suprindo lacunas de `validateBuild`):**
   - `validateBuild` atual não verifica orçamento/limites de `skillRanks`, contagem/duplicidade/seleções de talentos (`replaceFeats`), proficiências de equipamento, pilha `classes` (multiclasse/prestígio), `domains` nem `grimoire`; `featSlotsFor`/`featBlockReason` ainda consideram apenas monoclasse.
   - O pipeline compartilhado de compilação/validação (`lib/game/gm-copilot/character-build.ts` + `lib/server/gm-copilot/character-service.ts`) passa a validar integralmente: compra de pontos (15/22/25/28/32), aumentos de nível (4/8/12/16/20), raça, pilha de classes base + multiclasse + classes de prestígio (`checkPrestigeRequirements`), tendência, orçamento e tetos de perícias (incluindo as 10 especialidades de Conhecimento), slots/pré-requisitos/seleções de talentos (separando `executable`, `sheet-only` e `unsupported`, como `leadership` com `effect: "none"`), domínios de clérigo, magias de combate (`spells`) e grimório 0º–9º (`grimoire`), `weaponId`, `secondaryWeaponId`, `armorId`, `shieldId`, `gear` mágico em slots válidos, `bag`, proficiências, conflito duas mãos + escudo, riqueza por nível (`wealthForLevel`) e `tokenId` cadastrado, encerrando com smoke test real de `summarizeBuild` + `combatantFromBuild` sem `ownerId`.
2. **UI de inspeção/edição de `npc-class` e deep links reais:**
   - As abas reais do `CampaignHubClient` são `section=world` (NPCs/Locais), `section=creatures` (Vilões & Monstros), `section=overview` (Elenco/Roster) e `section=encounters` (Encontros).
   - Adicionar deep links `?section=world&npcId=<id>`, `?section=creatures&creatureId=<id>`, `?section=overview&rosterId=<id>` e `?section=encounters&encounterId=<id>`, além de visualizador/editor de ficha completa para criaturas `npc-class` no `CreatureBuilder` com optimistic locking (`expectedRevision`).
3. **Hardening obrigatório de autorização antes de expor novos tools:**
   - Remover o fallback permissivo em `app/api/mesa/conexoes-ia/consent/route.ts` (quando `scope` OAuth vier vazio, restringir estritamente a `["campaign:read"]`).
   - Revalidar grant ativo, consentimento OAuth, status do cliente, papel GM ativo e rate-limit **dentro da transação** de escrita com lock de linha/advisory, bloqueando writes concorrentes à revogação.
   - Escopos granulares sem expansão silenciosa de grants antigos de mapas: `campaign:read` (catálogo/preview/lista resumida/dry-run), `campaign:npc:read` (detalhes/segredos/ficha completa de NPC e roster), `campaign:npc:draft` (criar/revisar NPC narrativo e combatente), `campaign:roster:draft` (criar/revisar herói pré-cadastrado não reivindicado) e `campaign:encounter:draft` (criar/revisar rascunho de encontro).
4. **Migração aditiva para optimistic locking:**
   - Adicionar `revision integer NOT NULL DEFAULT 1` em `gm_creature` e `draft_revision integer NOT NULL DEFAULT 1` em `gm_encounter` (`drizzle/0016_gm_copilot_npc_revisions.sql`). Sem remoção/alteração destrutiva; produção só aplica após aprovação explícita.
5. **Correção da geração determinística em `generateCharacter`, `createGmCreature` e `createRosterHero`:**
   - `generateCharacter` aceita opções tipadas (`raceId`, `alignment`, `pointBuyBudget`, `name`, `weaponId`, `armorId`, `shieldId`, `preferences`, `classes`, `domains`, `seed`) fixando raça/classe/nível **antes** de distribuir perícias, talentos e magias, mantendo retrocompatibilidade integral das seeds legadas.
   - Eliminar sobrescritas pós-geração de `raceId` em `store.ts` e `organizer-store.ts`.
6. **Entrega incremental em 4 commits testáveis (Fatias A, B, C e D):**
   - Commit 1: Plano + migration aditiva + hardening authz + motor de catálogo/preview/validação + Fatia A (NPC narrativo).
   - Commit 2: Fatia B (NPC combatente atômico + attach + revise + UI de edição de criatura + deep links).
   - Commit 3: Fatia C (heróis pré-cadastrados do roster sem claim automático).
   - Commit 4: Fatia D (rascunhos de encontro + `dry_run_encounter`, sem publicação automática).

