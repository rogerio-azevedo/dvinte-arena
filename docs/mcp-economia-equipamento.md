# DVinte — MCP de Economia, Inventário e Equipamento

Documentação técnica, matriz de segurança/suporte e exemplos reais de uso das ferramentas MCP de economia, inventário e equipamento implementadas na branch `feat/mcp-economia-equipamento-2612`.

---

## 1. Matriz de Escopos OAuth 2.1 (Opt-In, Fail-Closed)

Escopos existentes de campanha (`campaign:*`, `session:*`) **nunca** se ampliam automaticamente para economia ou personagens globais. Tokens e grants antigos falham fechado (`403 insufficient_scope`) ao tentar acessar estas ferramentas.

| Escopo | Contexto | Tipo | Grant exigido | O que libera | O que NUNCA libera |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `character:read` | `global` | Leitura | `mcp_character_grant` (por `characterId`, dono real `character.owner_id === sub`) | `search_shop`, `list_my_characters` (globais autorizados), `get_character_inventory`, `preview_character_shop_cart` (somente leitura) | Personagens globais de terceiros (mesmo sendo Mestre), escrita, fichas de campanha |
| `character:shop:write` | `global` | Escrita | `mcp_character_grant` (por `characterId`, dono real) + aprovação verificável em `mcp_shop_cart_quote` | Emissão de `quoteId` aprovável em `preview_character_shop_cart` e execução atômica via `execute_character_shop_cart` | Alterar XP, atributos base, grimório, domínios, talentos, combates/sessões ativas ou fichas de campanha |
| `campaign:shop:read` | `gm_hero` | Leitura | `mcp_campaign_hero_grant` (por `(campaignId, heroId)`) + `gm_member` ativo (+ `gm_hero_shop_permission` ativa se GM agindo em herói de jogador) | `search_shop` (com política da campanha), `list_my_characters` (`gm_hero`), `get_character_inventory`, `preview_character_shop_cart` (somente leitura) | Fichas globais, heróis de outros jogadores sem permissão explícita, rascunhos de `gm_campaign_roster` como ficha viva |
| `campaign:shop:write` | `gm_hero` | Escrita | `mcp_campaign_hero_grant` + campanha `active` + `gm_hero_shop_permission.allow_write` (se GM em herói de jogador) + aprovação verificável | Emissão de `quoteId` aprovável e execução atômica via `execute_character_shop_cart` respeitando `shopPolicy` e teto do dono | Usar `gm_pc_control_lease` (combate) para gastar moeda; alterar ficha global, outras campanhas ou sessões/combates ativos |

Invariante de autorização em toda chamada (validada **antes** de consultar qualquer detalhe da ficha):
$$\text{Autorização efetiva} = \text{token scopes} \cap \text{oauth\_consent.scopes vigentes} \cap \text{grant ativo} \cap \text{papel/dono atual} \cap \text{permissão do dono (se GM em herói alheio)}$$

- **Zero oráculo de existência ou contexto cruzado:** qualquer acesso sem grant, ID inexistente, ID de outra conta, instância Sandbox ou ID de contexto cruzado (`gm_hero` em `global` ou vice-versa) recebe exatamente a mesma resposta uniforme `403 GRANT_NOT_FOUND` sem consultar registros não autorizados.
- **Sincronização de consentimento:** ao estreitar escopos no consentimento OAuth (`/api/mesa/conexoes-ia/consent`), `oauth_consent.scopes` é estreitado imediatamente, grants antigos são podados/revogados para a interseção e cotações de escrita abertas afetadas são canceladas; grants antigos jamais ampliam autorização.

---

## 2. Matriz de Ferramentas MCP

| Ferramenta | Modo | Escopos aceitos | Contextos | Comportamento principal |
| :--- | :--- | :--- | :--- | :--- |
| `search_shop` | Leitura | `character:read` ou `campaign:shop:read` ou `campaign:read` | Catálogo canônico (+ política opcional de `campaignId`) | Busca na fonte canônica da Loja/Compêndio (todos os níveis `+2/+4/+6`, armas, armaduras, escudos, maravilhosos, anéis, varinhas, poções, bens, materiais e propriedades de Forja), preços em PO/PC, slot, `support` real, comportamento na Forma Selvagem e prévia determinística de Forja/Pergaminho |
| `get_character_catalog(category="equipment")` | Leitura | `campaign:read` | Catálogo canônico | Atualizado para consultar a mesma fonte canônica da Loja (corrige o subconjunto legado que só exibia Sabedoria +2) |
| `list_my_characters` | Leitura | `character:read` e/ou `campaign:shop:read` | `global` e `gm_hero` estritamente separados | Retorna `globalCharacters` (apenas do próprio principal autorizados) e `campaignHeroes` (próprios ou GM com `gm_hero_shop_permission`), com ID, nome, saldo, revisão esperada e status de escrita |
| `get_character_inventory` | Leitura | `character:read` (`global`) ou `campaign:shop:read` (`gm_hero`) | Obrigatório `contextType` + `characterId` (`+ campaignId` se `gm_hero`) | Retorna slots equipados, `slotlessGear`, instâncias da mochila (cargas, valor de revenda), saldo, `expectedRevision`, efeitos atuais, `shopPolicy`, status de combate/sessão ativa e ledger recente |
| `preview_character_shop_cart` | Leitura / Prévia | Leitura ou Escrita do contexto | `global` ou `gm_hero` (sem alterar banco de fichas) | Simula cesta completa (`buy`, `compose-buy`, `scroll-buy`, `sell`, `equip`, `unequip`), orçamento máximo em PO, conflitos de slot, saldo/estatísticas antes→depois e limitações. Se válida e com escrita liberada, emite `quoteId`, `previewHash`, `expiresAt` e link `/mesa/conexoes-ia/cesta/[quoteId]` |
| `execute_character_shop_cart` | Escrita atômica | `character:shop:write` (`global`) ou `campaign:shop:write` (`gm_hero`) | `global` ou `gm_hero` | Executa a cesta inteira em transação única tudo-ou-nada SOMENTE após aprovação verificável do usuário no DVinte (`status = 'approved'`), com `FOR UPDATE`, `pg_advisory_xact_lock`, idempotência, CAS/revisão, detecção de drift de preço/política e bloqueio em combate/sessão ativa |

---

## 3. Matriz de Suporte Real e Limitações Honestas

| Exemplo canônico | ID canônico | Preço oficial | Slot | `support` | Comportamento real no DVinte |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Periapto da Sabedoria +2 / +4 / +6 | `periapt-wisdom-2` / `4` / `6` | 4.000 / 16.000 / 36.000 PO | `neck` | `automated` | Bônus de aprimoramento em SAB aplicado automaticamente na ficha e combate; **funde-se na Forma Selvagem** (inativo enquanto transformado) |
| Manto do Carisma +2 / +4 / +6 | `cloak-charisma-2` / `4` / `6` | 4.000 / 16.000 / 36.000 PO | `shoulders` | `automated` | Bônus de aprimoramento em CAR aplicado automaticamente; **funde-se na Forma Selvagem** |
| Nightstick (Bastão Noturno) | `nightstick` | 7.500 PO | `slotless` | `partial` | +4 tentativas/dia de expulsar/fascinar mortos-vivos enquanto em posse para quem já possui a habilidade; **sem stacking automático** de múltiplas cópias (exige arbitragem do Mestre); **funde-se na Forma Selvagem** |
| Peitoral de Couro de Dragão | `breastplate--mat-dragonhide` | 700 PO | `armor` | `automated` | Não metálica (compatível com Druida); comprável diretamente ou via `compose-buy` |
| Propriedade `Wild` (+3) | `ability-prot-wild` | Forja (`+3` equiv. sobre armadura/escudo `+1`) | `forge-ability` | `reference` | **Não automatizada no motor**: preço de forja segue SRD 3.5, mas no motor atual todo equipamento ainda mescla em Forma Selvagem; preservação de CA exige arbitragem manual do Mestre |
| Tome of Understanding +1..+5 | `tome-of-understanding-1`..`5` | 27.500..137.500 PO | `slotless` | `reference` | **Somente referência**: não aplica bônus inerente permanente em atributos base automaticamente |

### Limitações e Salvaguardas Explícitas
1. **Aprovação verificável obrigatória e vínculo integral de estado econômico:** o agente/modelo nunca pode passar `confirmed: true` (rejeitado por schema `.strict()`). A cotação (`previewHash` + `summaryJson.economicStateHash`) vincula saldo, instâncias, cargas, slots, equipamento, mochila, política, preços e revisões. Qualquer alteração vinda de rotas web (`/api/characters/[id]/shop`, `/api/characters/[id]/equipment`, `/api/mesa/[campaignId]/hero/shop`, `/equipment`, `/transfer`) ou do banco invalida a cotação imediatamente no `GET /api/mesa/conexoes-ia/cesta/[quoteId]` e no commit de aprovação/execução (`status = 'stale'`, HTTP `409`), exigindo nova prévia e nova aprovação — mesmo com preços de catálogo iguais.
2. **Isolamento estrito:** comprar/equipar em `global` nunca modifica `gm_hero`, saves do Modo História ou arenas Sandbox; operar em `gm_hero` nunca altera a ficha global nem outra campanha.
3. **Checkpoint seguro sem limites prematuros e coordenação transacional:** `checkActiveStateForShopTx` filtra diretamente no SQL (sem `.limit()` antes do casamento por personagem/contexto) sobre TODAS as arenas persistentes ativas, TODAS as campanhas/sessões/combates abertos do Modo História Coop (incluindo heróis clonados via `companionSources` e `campaign_event`) e TODAS as sessões/encontros ativos da Mesa (`gm_session` / `gm_encounter_run`). O início de combate/sessão (Lobby/Arena, História Coop e Mesa) coordena transacionalmente via lock Tier 2 com a execução de loja (`ACTIVE_COMBAT_BLOCKED` / `ACTIVE_SESSION_BLOCKED`).
4. **Hierarquia global única de locks (zero deadlocks AB-BA):** todas as APIs de consentimento, grants, revogação, permissão de herói, aprovação, execução, loja web, equipamento web, transferência e início de combate seguem a mesma ordem estrita definida em [economy-locks.ts](file:///Users/rogerio/Projetos/dvinte/dvinte-mcp-economia-2612/lib/server/economy-locks.ts): `Tier 1 (MCP Auth principal/client) → Tier 2 (Target global/gm_campaign ordenado) → Tier 3 (oauth_consent) → Tier 4 (grants) → Tier 5 (gm_hero_shop_permission) → Tier 6 (mcp_shop_cart_quote) → Tier 7 (character/gm_hero) → Tier 8 (idempotency/artifacts/auditoria)`.
5. **Venda segura:** itens equipados nunca são vendidos ou destruídos silenciosamente — é obrigatório desequipar primeiro (`unequip` antes de `sell`). Substituição em slot ocupado (`onSlotConflict: "displace_to_bag"`) devolve o item anterior à mochila e reporta o conflito; `onSlotConflict: "fail"` bloqueia a cesta.
6. **Invariantes não-econômicas:** XP, atributos base, nível, classe, raça, tendência, talentos, perícias, grimório e domínios são validados pré-commit como 100% imutáveis.

---

## 4. Exemplos Reais de Chamadas MCP (`tools/call`)

### 4.1 Consultar Loja canônica (`search_shop`)
```json
{
  "name": "search_shop",
  "arguments": {
    "query": "sabedoria",
    "sort": "price-asc",
    "page": 1,
    "pageSize": 10
  }
}
```

### 4.2 Listar personagens separados por contexto (`list_my_characters`)
```json
{
  "name": "list_my_characters",
  "arguments": {
    "contextType": "all"
  }
}
```

### 4.3 Consultar inventário e revisão (`get_character_inventory`)
```json
{
  "name": "get_character_inventory",
  "arguments": {
    "contextType": "global",
    "characterId": "<id-da-copia-de-teste>"
  }
}
```

### 4.4 Gerar prévia de cesta com orçamento em PO (`preview_character_shop_cart`)
```json
{
  "name": "preview_character_shop_cart",
  "arguments": {
    "contextType": "global",
    "characterId": "<id-da-copia-de-teste>",
    "expectedRevision": 0,
    "maxBudgetGp": 95700,
    "onSlotConflict": "displace_to_bag",
    "operations": [
      { "action": "buy", "itemId": "periapt-wisdom-6", "quantity": 1, "equipAfterBuy": true },
      { "action": "buy", "itemId": "cloak-charisma-6", "quantity": 1, "equipAfterBuy": true },
      { "action": "buy", "itemId": "nightstick", "quantity": 1, "equipAfterBuy": false }
    ]
  }
}
```

### 4.5 Executar cesta após aprovação do usuário em `/mesa/conexoes-ia/cesta/[quoteId]` (`execute_character_shop_cart`)
```json
{
  "name": "execute_character_shop_cart",
  "arguments": {
    "quoteId": "<uuid-retornado-na-previa>",
    "previewHash": "<sha256-retornado-na-previa>",
    "idempotencyKey": "cart-summit-copy-20261226-01",
    "contextType": "global",
    "characterId": "<id-da-copia-de-teste>",
    "expectedRevision": 0
  }
}
```

## 5. Revisão independente de concorrência e privacidade

- Alterações de política/status da campanha e revogação de membro usam o mesmo lock econômico de execução. O servidor não aplica a cesta em paralelo a arquivamento/alteração de política ou retirada do jogador.
- Heróis de terceiros só aparecem em consentimento, inventário e prévias se o dono continuar membro ativo e autorizar leitura/escrita explicitamente ao Mestre. A permissão "nenhuma" não equivale a leitura.
- Links antigos não concedem acesso perpétuo: a inspeção da cesta e o replay web exigem propriedade/vínculo vigente e, quando delegado, permissão explícita atual. Autorizações antigas continuam revogáveis, mas nomes atuais e cestas de fichas indisponíveis ficam ocultos. Histórico de recibo próprio permanece disponível quando a conta ainda possui a ficha e o vínculo necessário.
- Testes de regressão sintéticos verificam o bloqueio determinístico da edição de política sob lock, a resposta uniforme após saída do jogador, a remoção do título novo da campanha e a impossibilidade de executar uma cotação previamente aprovada em herói de jogador revogado.
