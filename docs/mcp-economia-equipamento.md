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

Invariante de autorização em toda chamada:
$$\text{Autorização efetiva} = \text{token scopes} \cap \text{oauth\_consent ativo} \cap \text{grant ativo} \cap \text{papel/dono atual} \cap \text{permissão do dono (se GM em herói alheio)}$$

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
1. **Aprovação verificável obrigatória**: o agente/modelo nunca pode passar `confirmed: true` (rejeitado por schema `.strict()`). A confirmação da cesta inteira (1 clique) ocorre exclusivamente na página autenticada `/mesa/conexoes-ia/cesta/[quoteId]` (ou em dois passos: `Aprovar para o assistente executar` → `execute_character_shop_cart`, ou em 1 passo direto: `Aprovar e executar cesta agora`).
2. **Isolamento estrito**: comprar/equipar em `global` nunca modifica `gm_hero`, saves do Modo História ou arenas Sandbox; operar em `gm_hero` nunca altera a ficha global nem outra campanha.
3. **Checkpoint seguro**: combates ativos (Arena ou Mesa) e sessões abertas bloqueiam escrita econômica via MCP (`ACTIVE_COMBAT_BLOCKED` / `ACTIVE_SESSION_BLOCKED`) até o encerramento/checkpoint; alterações valem para a próxima entrada.
4. **Venda segura**: itens equipados nunca são vendidos ou destruídos silenciosamente — é obrigatório desequipar primeiro (`unequip` antes de `sell`). Substituição em slot ocupado (`onSlotConflict: "displace_to_bag"`) devolve o item anterior à mochila e reporta o conflito; `onSlotConflict: "fail"` bloqueia a cesta.
5. **Invariantes não-econômicas**: XP, atributos base, nível, classe, raça, tendência, talentos, perícias, grimório e domínios são validados pré-commit como 100% imutáveis.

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
