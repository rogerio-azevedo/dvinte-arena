# DVinte — Cloud of War e Visão Dinâmica Automatizada (D&D 3.5)

**Status atualizado em 26/12: PARCIAL, checkpoint integrado da rodada 6.** Fundação F0–F2/F3 parcial publicada; blindsense sem revelar posição exata (79e4e36), invisibilidade adjudicada Mesa/História e quebra ofensiva (d796151, 6599849, f127960), supressão de sentidos/luzes ancoradas no Campo Antimagia (de2997c), adjudicação individual de Observar pelo Mestre (5830ef1). Testes de projeção A/B e Postgres descartável aprovados no recorte. Restam pedido/resultado de Observar/Ouvir com custo/checagem real, quadrado suspeito, silêncio/faro, supressão mágica não visual e bloqueio de conjuração, invisibilidade executável somente com contrato seguro em Arena/OFF, homologação 3D real simultânea. Não refazer os checkpoints.

**Plano técnico de desenvolvimento · 23/12/2026 · Base inspecionada: `83a190b`**
Escopo: motor puro de iluminação e sentidos 3.5, projeção autoritativa anti-metagaming no servidor, renderização 3D *Cloud of War* + *Visão no Escuro* no `BoardScene`, controles de direção do Mestre e prévia interativa em `/mesa/acampamento`.

---

## 1. Visão de Produto e Experiência de Mesa

Levar o tabuleiro 3D do DVinte ao nível de VTT tático moderno sem exigir microgerenciamento do Mestre: **o próprio motor D&D 3.5 calcula automaticamente o que cada herói enxerga** a partir da **raça**, **classe/magias**, **fontes de luz equipadas**, **postura na cena** (`watch | awake | sleeping`), **terreno 3D/elevação** e **iluminação do ambiente**.

### Cenário de referência na mesa online (PC + celular)

No preset **Acampamento Noturno na Clareira** (`camp-night`), a fogueira central arde na escuridão da mata:
- **Humano (Visão normal)** de guarda enxerga claramente o círculo iluminado pela fogueira (6 m luz clara + 6 m penumbra) e vê nuvens densas de névoa (*Cloud of War*) cercando a orla da floresta.
- **Elfo (Visão na penumbra)** enxerga o **dobro do alcance** da mesma fogueira em cores normais (12 m clara + 12 m penumbra), avistando movimento entre as árvores muito antes do Humano.
- **Anão ou Meio-orc (Visão no escuro 18 m)** enxerga a fogueira em cores e, **além dela até 18 m na escuridão absoluta**, vê o terreno e eventuais goblins espreitando renderizados em **monocromático frio (preto e branco/prateado)** — fiel ao Livro do Jogador 3.5.
- **Aliado dormindo (`sleeping`)** tem a visão fechada na névoa ao redor do próprio saco de dormir até ser acordado ou alertado.
- **Mestre** sempre vê o tabuleiro completo, pode ativar sobreposição de contorno ou clicar em **“Ver pelos olhos de [Herói]”** para validar exatamente o que cada jogador está enxergando — e pode ajustar iluminação da cena, posicionar luzes ou revelar/ocultar áreas manualmente a qualquer momento.

### Modos configuráveis por campanha (`GmCampaignSettings`)

| Modo | Experiência | Quando usar |
|---|---|---|
| **Desligado (`off`)** | Mapa totalmente visível (comportamento legado padrão). | Mesas rápidas, arenas abertas ou compatibilidade retroativa. |
| **Visão Compartilhada (`party`)** | Cada jogador vê a união da visão de todos os heróis acordados do grupo (ter um Elfo ou Anão ainda abre significativamente mais mapa e revela inimigos no escuro para o grupo). | Mesas táticas/cooperativas com menos atrito de comunicação. |
| **Visão Individual (`individual`)** | Cada jogador vê **exclusivamente** o que o próprio herói enxerga (e sua própria memória de exploração). Inimigos vistos só pelo Anão aparecem apenas na tela do Anão — incentivando comunicação real na mesa! | Máxima imersão, exploração de masmorras e emboscadas noturnas. |

---

## 2. Auditoria da Base (`83a190b`)

| Arquivo | Estado atual inspecionado | Implicação para Cloud of War |
|---|---|---|
| [races.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/data/srd/races.ts) | Define 7 raças (`human`, `dwarf`, `elf`, `gnome`, `half-elf`, `half-orc`, `halfling`) apenas com `traits: string[]`. **Gap real encontrado:** `half-elf` está sem `"Visão na penumbra"` (que possui no PHB 3.5 p. 18). | Adicionar campo estruturado `vision: RaceVisionSpec` em `RaceDef`, corrigir `half-elf` (`lowLightMultiplier: 2`) e manter `traits` sincronizados. |
| [items.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/data/srd/items.ts) | Já possui `torch` (`slot: "goods"`, 1 pc) no catálogo `GOODS`; ainda sem lanternas ou pedra solar. | Associar metadado opcional `lightSource?: LightEmissionSpec` em `CatalogItem` e adicionar `lantern-hooded`, `lantern-bullseye` e `sunrod` na F3. |
| [types.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/rules/types.ts) | `Combatant` já carrega `raceId?`, `classId?`, `activeEffects?`, `conditions`, `position`, `size`. `Condition` possui `sleeping` e `unconscious`, mas ainda não possui `"blinded"`. `ArenaMap` possui `walls: string[]` e `terrainLayout?`. | Adicionar `"blinded"` a `Condition`, metadado opcional `vision?: VisionProfileOverride` em `Combatant` (para monstros SRD/customizados) e `transparentWallCells?: string[]` / `visionWalls?: string[]` em `ArenaMap`. |
| [grid.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/rules/grid.ts) e [terrain.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/rules/terrain.ts) | `grid.ts` tem `distanceFeet` (diagonais 5/10 exatas da 3.5) e `hasLineOfSight` (Bresenham). `terrain.ts` já possui **`traceTerrainRay`** com altura dos olhos (`eyeHeightFeet`), `prone` e volumes sólidos 3D (`TerrainSolid`). | Reaproveitar `distanceFeet` e `traceTerrainRay` diretamente no motor de visão. **Ponto crítico:** separar bloqueio de movimento (`walls`) de oclusão visual (veja §4). |
| [camp-scenery.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/minis/camp-scenery.ts) e [presets.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/game/gm-campaign/presets.ts) | Em `CAMPFIRE_CLEARING_MAP`, `"7,5"` (fogueira central) e props baixos (barris/caixas ~0,7 m) estão em `map.walls`. Os 8 cenários de Valdória também usam `walls` para pilares, muros baixos e barris. | Se todo `wall` bloqueasse visão, a fogueira `"7,5"` projetaria sombra negra sobre o acampamento! Cada preset em `GM_MAP_PRESETS` precisa declarar `defaultAmbientLight`, `defaultLightSources` e quais células são **opacas à visão** vs. apenas obstáculo de movimento. |
| [scene.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/tabletop/scene.ts) | Já modela `HeroSceneStance` (`watch | awake | sleeping`), `EphemeralCueBroadcast`, `CueKind` (`sound | silhouette_pass | prop_twitch | glint | mixed`) e `projectCueForViewer`. | Integrar postura `sleeping` ao fechamento de visão e filtrar `visual` de cues pela linha de visão/alcance do observador (enquanto `sound` continua atravessando a névoa). |
| [projection.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/game/gm-campaign/projection.ts) e [store.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/server/gm-campaign/store.ts) | Já existe projeção estrita por allowlist (`projectCombatForPlayer`, `projectSceneForViewer`, `projectEventsForViewer`) e modo `viewAsPlayer` via `GET .../snapshot?viewAs=player`. Todas as tabelas usam JSONB versionado (`settings`, `scene`, `data`). | Evolução **100% aditiva sem migration destrutiva**: estado de visão/memória cabe nos JSONB versionados com defaults retrocompatíveis. Estender `/snapshot` para `?viewAs=player&asHeroId=<heroId>` (apenas GM). |
| [board-scene.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/minis/board-scene.ts) | Controla `ambientLight`, `hemiLight`, `keyLight`, `campFireFlicker`, `terrainOccluders`, `minis` e loop `requestAnimationFrame`. Sem shader de fog nem pool de luzes móveis ainda. | Adicionar camada modular `CloudOfWarLayer` (`lib/minis/cloud-of-war.ts`) alimentada por `ViewerVisionMap` via `BoardSceneProps`, sem acoplar regras 3.5 ao renderizador. |
| [spells/catalog.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/rules/spells/catalog.ts) | Contém 24 magias táticas de dano/cura/buff; ainda sem magias de luz/sentidos (`light`, `daylight`, `darkness`, `darkvision`, `see-invisibility`). | F3 adiciona essas magias como efeitos estruturados em `ActiveEffect` integrados ao motor de visão. |

---

## 3. Regras D&D 3.5 de Luz, Sentidos e Perfil de Visão

Referências D&D 3.5 (SRD/PHB Cap. 8 — *Exploração: Visão e Luz*; Cap. 2 — *Raças*; DMG — *Habilidades Especiais*). **Não misturar regras de 5e** (ex.: na 3.5, Elfos têm *Visão na Penumbra*, não *Darkvision*; *Darkvision* é estritamente preto e branco e não sofre penalidade na escuridão).

### 3.1 Perfis raciais automáticos (`lib/data/srd/races.ts`)

| Raça (`raceId`) | Visão na Penumbra (`lowLightMultiplier`) | Visão no Escuro (`darkvisionFeet`) | Bônus de Observar (`spot`) |
|---|---|---|---|
| `human` | `1` (normal) | `0` | `0` |
| `halfling` | `1` (normal) | `0` | `0` |
| `elf` | `2` (dobra raios de luz) | `0` | `+2` |
| `gnome` | `2` (dobra raios de luz) | `0` | `0` |
| `half-elf` *(correção 3.5)* | `2` (dobra raios de luz) | `0` | `+1` |
| `dwarf` | `1` | `60` pés (12 quadrados) | `0` |
| `half-orc` | `1` | `60` pés (12 quadrados) | `0` |

> **Extensibilidade para Classes, Magias, Itens e Monstros:**
> O perfil efetivo de visão (`VisionProfile`) de qualquer combatente/herói é computado dinamicamente por uma função pura `resolveVisionProfile(subject)` combinando:
> 1. **Base racial** (`getRace(raceId).vision`) ou **qualidades do bestiário SRD** (parsing de `darkvision X ft.`, `low-light vision`, `blindsense X ft.`, `blindsight X ft.` já presentes em `srd-monsters.json`);
> 2. **Condições e postura** (`sleeping`, `unconscious`, `dead`, `blinded` ⇒ visão visual bloqueada; reduz alcance efetivo para `0` pés — exceto `blindsight` para criaturas que a possuam);
> 3. **Efeitos ativos / Magias / Classe** (`ActiveEffect` com `effectSpecId`: `"spell:darkvision"` concede `darkvisionFeet = max(atual, 60)`; `"spell:see-invisibility"` marca `seeInvisibility: true`; habilidades de classe/talentos futuros como *Visão no Escuro* de classes de prestígio ou bônus de *Observar* de Ranger/Ladino).

### 3.2 Níveis de iluminação ambiente da cena

| `AmbientLightLevel` | Descrição D&D 3.5 | Iluminação base de cada célula |
|---|---|---|
| `"bright"` | Dia pleno / salão bem iluminado | Todas as células têm luz clara (`bright`) — fog depende apenas de **Linha de Visão (LOS)** e paredes/relevo. |
| `"dim"` | Luar / crepúsculo / acampamento noturno | Todas as células têm penumbra (`dim`) fora de fontes de luz. Visão normal vê em penumbra com alcance limitado de cena (padrão configurável, ex. 30 pés / 6 quadrados); *Visão na Penumbra* dobra alcance de fontes e vê o luar com nitidez; *Visão no Escuro* vê 60 pés sem penalidade. |
| `"darkness"` | Masmorra / caverna / noite sem lua | Células fora de fontes de luz são escuridão total (`darkness`). Visão normal e *Visão na Penumbra* só enxergam onde houver fonte de luz (ou célula própria = 0 pés); *Visão no Escuro* revela até 60 pés (12 quadrados) em monocromático. |

### 3.3 Tabela de fontes de luz (D&D 3.5 PHB p. 165)

| Fonte (`kind`) | Raio Luz Clara (`brightFeet`) | Raio Penumbra Total (`dimFeet`) | Para Elfo/Gnomo/Meio-elfo (`×2`) | Origem |
|---|---|---|---|---|
| **Fogueira (`campfire`)** | 20 pés (4 quad.) | 40 pés (8 quad.) | 40 pés clara / 80 pés penumbra | Estática no cenário (`camp-night`: `7,5`) |
| **Tocha (`torch`)** | 20 pés (4 quad.) | 40 pés (8 quad.) | 40 / 80 pés | Inventário (`items.ts`) ou estática |
| **Lanterna Coberta (`lantern-hooded`)** | 30 pés (6 quad.) | 60 pés (12 quad.) | 60 / 120 pés | F3 — Inventário |
| **Pedra Solar (`sunrod`)** | 30 pés (6 quad.) | 60 pés (12 quad.) | 60 / 120 pés | F3 — Inventário |
| **Magia *Luz* (`spell-light`)** | 20 pés (4 quad.) | 40 pés (8 quad.) | 40 / 80 pés | F3 — Magia Nv 0 (Mago/Feiticeiro/Clérigo/Bardo) |
| **Magia *Luz do Dia* (`spell-daylight`)** | 60 pés (12 quad.) | 120 pés (24 quad.) | 120 / 240 pés | F3 — Magia Nv 3 |
| **Braseiro / Arandela (`brazier`)** | 15 pés (3 quad.) | 30 pés (6 quad.) | 30 / 60 pés | Estática (masmorras/criptas de Valdória) |

> **Escuridão mágica (F3):** `LightSource` suporta `polarity?: "light" | "darkness"` (padrão `"light"`), permitindo que a magia *Escuridão* rebaixe células em seu raio de 20 pés para penumbra/escuridão seguindo a regra de sobreposição da 3.5.

### 3.4 Matriz de resolução por célula `(Luz × Visão × LOS)`

Para cada célula `c` do grid e observador `o`:
1. Se `o` está cego/dormindo/inconsciente (`blinded` / `sleeping` / `unconscious` / `dead`):
   - Apenas a própria célula de `o` tem `visibility = "visible-dim"` (ou `"explored"` no resto já conhecido); demais células não são visíveis.
2. Verifica **Linha de Visão (LOS)** de `o.position` até `c` (respeitando paredes opacas e `TerrainLayout` 3D).
   - Se **sem LOS**: célula fica `"explored"` (se já foi vista antes na sessão) ou `"unexplored"`.
3. Se **com LOS**, calcula a melhor percepção entre:
   - **Luz efetiva na célula `c`** (multiplicando os raios das fontes de luz por `o.lowLightMultiplier` quando a fonte tem LOS até `c`!):
     - Luz clara (`bright`) ⇒ **`"visible-bright"`** (visão plena em cores, 0% camuflagem).
     - Penumbra (`dim`):
       - Se `o.lowLightMultiplier >= 2` e está dentro do raio de luz multiplicado ou sob luar ⇒ **`"visible-bright"`** (Elfo/Gnomo/Meio-elfo vê com nitidez!).
       - Se `dist(o, c) <= o.darkvisionFeet` ⇒ **`"visible-darkvision"`** (ou `"visible-dim"` com 0% camuflagem; visualmente mesclado sem penalidade).
       - Caso contrário (visão normal em penumbra) ⇒ **`"visible-dim"`** (cores atenuadas/penumbra; 20% camuflagem na F3).
   - **Escuridão total (`darkness`)**:
     - Se `dist(o, c) <= o.darkvisionFeet` ⇒ **`"visible-darkvision"`** (visível em **monocromático frio**, revela inimigos e terreno, 0% camuflagem!).
     - Se `dist(o, c) <= o.blindsightFeet` ⇒ **`"visible-blindsight"`** (revela inimigos mesmo invisíveis/no escuro).
     - Caso contrário ⇒ não visível (`"explored"` se conhecida, senão `"unexplored"`).

---

## 4. Separação Crítica: Bloqueio de Movimento vs. Oclusão Visual

Durante a auditoria de [camp-scenery.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/minis/camp-scenery.ts) e [presets.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/game/gm-campaign/presets.ts), identificamos um erro clássico que quebraria a experiência se ignorado:

- `map.walls` hoje mistura **obstáculos que bloqueiam passos** com **obstáculos que bloqueiam visão**.
- Exemplo real em `CAMPFIRE_CLEARING_MAP`: `"7,5"` está em `walls` porque é a **fogueira** (ninguém pode pisar no fogo), e `"4,4"` / `"11,4"` são barris/caixas de 0,7 m de altura. Um personagem de pé (olhos a 4,5 pés ≈ 1,37 m) **enxerga perfeitamente por cima da fogueira e de um barril!**

### Solução limpa e retrocompatível em `ArenaMap`

1. **Mapas com `TerrainLayout` (ex.: `vertical-arena`):**
   - Já temos `solids` com `bottomFeet` e `topFeet` + `eyeHeightFeet(size, prone)` em [terrain.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/rules/terrain.ts).
   - A visão usa diretamente `traceTerrainRay`! Um caixote de 4 pés não bloqueia a visão de um humano de pé (olhos a 4,5 pés), mas **bloqueia** a visão de um Halfling/Gnomo (olhos a 3,5 pés) ou de quem está caído (`prone`, olhos a 2 pés), e uma torre de 10 pés bloqueia quem está no chão enquanto dá visão panorâmica para o arqueiro no topo!
2. **Mapas planos sem `TerrainLayout`:**
   - Adicionar campo opcional em `ArenaMap`:
     ```ts
     /** Células que bloqueiam movimento (walls) mas NÃO bloqueiam visão/luz (ex.: fogueira, mureta baixa, barril). */
     transparentWalls?: string[];
     /** Opcional: override explícito das células que bloqueiam visão/luz (quando distinto de walls). */
     visionWalls?: string[];
     ```
   - Regra de derivação padrão:
     - Se `map.visionWalls` existe ⇒ usa `new Set(map.visionWalls)`.
     - Senão ⇒ usa `map.walls` menos `map.transparentWalls` (fallback 100% compatível com mapas legados).
   - **Classificação imediata nos presets de `GM_MAP_PRESETS`:**
     - `camp-night`: `transparentWalls: ["7,5", "4,4", "11,4", "4,7", "10,7", "13,8"]` (fogueira, barris, sacos e pedras baixas não tapam a visão); apenas as rochas altas de orla `"2,2"` e `"13,2"` projetam sombra tática! `defaultAmbientLight: "dim"` (ou `"darkness"` com a fogueira `"7,5"` como `campfire` acesa!).
     - `valdoria-ch03-*` (Minas) e `valdoria-ch04-*` (Cripta): colunas e paredes opacas bloqueiam visão (`defaultAmbientLight: "darkness"` com opção de braseiros ou tochas do grupo!).
     - `valdoria-ch02-*` e `arena-*`: `defaultAmbientLight: "bright"` (Mestre pode mudar para noite/escuridão em 1 clique).

---

## 5. Arquitetura do Motor Puro (`lib/rules/vision.ts`)

Módulo 100% puro, determinístico, sem dependência de DOM/Three.js/DB, reutilizável tanto no **servidor** (`projection.ts`) quanto na **prévia local** (`/mesa/acampamento`).

### 5.1 Tipos principais

```ts
export type AmbientLightLevel = "bright" | "dim" | "darkness";
export type FogVisionMode = "off" | "party" | "individual";

export type CellVisionState =
  | "unexplored"
  | "explored"
  | "visible-darkvision"
  | "visible-dim"
  | "visible-bright";

export interface VisionProfile {
  lowLightMultiplier: number; // 1 = normal, 2 = Elfo/Gnomo/Meio-elfo
  darkvisionFeet: number;     // 0 = nenhuma, 60 = Anão/Meio-orc, 120 = dragões/drow
  blindsightFeet: number;     // 0 padrão
  seeInvisibility: boolean;
  blinded: boolean;           // true se sleeping/unconscious/dead/blinded
  maxAmbientDimFeet?: number; // alcance sob luar sem fonte (ex.: 30 pés normal, 60 pés low-light)
}

export interface LightSource {
  id: string;
  label: string;
  kind: "campfire" | "torch" | "lantern-hooded" | "lantern-bullseye" | "sunrod" | "brazier" | "spell-light" | "spell-daylight" | "custom";
  /** Fixa numa célula OU acoplada a um herói/combatente (segue o token automaticamente). */
  anchor: { kind: "cell"; position: Position } | { kind: "actor"; actorId: string };
  brightFeet: number;
  dimFeet: number;
  active: boolean;
  polarity?: "light" | "darkness";
  /** Cor visual sugerida no Three.js (ex.: 0xff8e3c fogo, 0x9fd8ff magia Luz). */
  colorHex?: number;
}

export interface VisionObserver {
  id: string;
  position: Position;
  size: Size;
  prone?: boolean;
  profile: VisionProfile;
}

export interface GmFogOverride {
  /** Células forçadas visíveis pelo Mestre (ex.: cena narrativa). */
  forcedVisible: string[];
  /** Células forçadas ocultas pelo Mestre (ex.: névoa mágica/cortina). */
  forcedHidden: string[];
}

export interface SessionVisionState {
  schemaVersion: 1;
  enabled: boolean;
  mode: FogVisionMode;
  ambientLight: AmbientLightLevel;
  /** Fontes de luz de cena (fogueira, braseiros, tochas no chão ou acesas por heróis). */
  lightSources: LightSource[];
  /**
   * Memória de exploração compacta por chave ("party" ou heroId).
   * Bitset codificado em base64 (1 bit por célula; mapa 40×40 = apenas 200 bytes!).
   */
  exploredByKey: Record<string, string>;
  gmOverride: GmFogOverride;
}
```

### 5.2 Algoritmo e Performance

Para um mapa de `W × H` células (no DVinte: `16×11` = 176 células até no máximo `40×40` = 1.600 células):

1. **Passo 1 — Campo de Luz por Fonte (cacheável enquanto fontes/paredes não mudam):**
   - Para cada `LightSource` ativa com origem `L`:
     - Percorre apenas o bounding box dentro de `maxRadius = dimFeet * maxLowLightMultiplier` (ou calcula `sourceLightDist[cell]` para cada célula com LOS desde `L`).
     - Registra a distância real em pés (`distanceFeet`) de cada fonte alcançável até a célula. Isso permite avaliar com **exatidão** tanto um Humano (`×1`) quanto um Elfo (`×2`) sobre a mesma fonte sem recalcular LOS da fonte duas vezes!
     - **Atenção a paredes:** uma parede opaca que está *na fronteira* da visão (última célula do raio) deve ser **revelada** (para o jogador ver a parede/muro que bloqueia sua visão!), enquanto as células *atrás* da parede ficam bloqueadas. O `hasLineOfSight` de `grid.ts` já ignora a célula de destino `to` — o que dá esse comportamento de graça!
2. **Passo 2 — Campo de Visão por Observador (`computeObserverVision`):**
   - Para cada célula `c` do grid:
     - Testa LOS (`hasVisionLineOfSight(map, observer, c)` — usando `traceTerrainRay` se houver `terrainLayout` ou supercover/Bresenham contra `visionWalls`).
     - Aplica a tabela de resolução (§3.4) considerando `ambientLight`, fontes visíveis multiplicadas por `lowLightMultiplier`, `darkvisionFeet` e `blindsightFeet`.
     - Mescla com `exploredBitset` e `gmOverride`.
3. **Passo 3 — Combinação (Modo `party` vs. `individual`):**
   - Em `individual`: projeta apenas para o(s) observador(es) do viewer.
   - Em `party`: calcula a **união por maior prioridade** (`visible-bright` > `visible-dim` > `visible-darkvision` > `explored` > `unexplored`) de todos os heróis ativos/acordados do grupo.
4. **Orçamento de CPU:**
   - 6 heróis × 3 fontes × 400 células com Bresenham/supercover simples em `Uint8Array` roda em **< 0,8 ms** no Node/V8 (e < 2 ms mesmo em `40×40` com `TerrainLayout`).
   - O bitset de memória (`exploredByKey`) para `16×11` ocupa **22 bytes** (32 chars base64) no JSONB — impacto nulo no Neon Postgres.

---

## 6. Autoridade no Servidor, Anti-Cheat e Projeção Segura

A regra de ouro do DVinte ([modo-campanha-mestre.md](file:///Users/rogerio/Projetos/dvinte/dvinte/docs/plans/modo-campanha-mestre.md#L168)) continua absoluta: **o cliente do jogador nunca pode receber dados de inimigos que ele não enxerga**.

### 6.1 Contrato de Projeção (`ViewerVisionProjection`)

Adicionado como campo opcional `vision?: ViewerVisionProjection` em `ProjectedSceneView` e no `encounter` de `PlayerSessionSnapshot` / `GmSessionSnapshot`:

```ts
export interface ViewerVisionProjection {
  enabled: boolean;
  mode: FogVisionMode;
  ambientLight: AmbientLightLevel;
  width: number;
  height: number;
  /**
   * Array compacto de tamanho width * height (índice = y * width + x):
   * 0 = unexplored, 1 = explored, 2 = visible-darkvision, 3 = visible-dim, 4 = visible-bright
   */
  cells: number[];
  /** Fontes de luz cujas áreas iluminam células visíveis ao observador (nunca vaza tocha de inimigo oculto atrás de parede). */
  visibleLightSources: Array<{
    id: string;
    kind: LightSource["kind"];
    position: Position;
    brightFeet: number;
    dimFeet: number;
    colorHex?: number;
  }>;
  /** Resumo exibido no HUD do jogador (ex.: "Visão na Penumbra (×2)" ou "Visão no Escuro 18 m"). */
  observerSummary: {
    heroId: string | null;
    heroName: string | null;
    badges: string[];
    blindedReason?: string; // ex.: "Dormindo"
  };
  /** Apenas GM: resumo dos heróis disponíveis para "Ver pelos olhos de...". */
  gmInspectHeroId?: string | null;
}
```

### 6.2 Filtragem Anti-Metagaming em `projection.ts`

Quando `vision.enabled === true` e `effectiveRole === "player"`:
1. **Unidades visíveis (`visibleEnemyIds`):** um combatente inimigo `e` só entra no `PlayerSessionSnapshot` se **pelo menos uma célula da pegada** (`footprintCells(e.position, e.size)`) tiver estado `>= 2` (`visible-darkvision`, `visible-dim` ou `visible-bright`) na visão do viewer — e não estiver em `hiddenUnits`.
2. **Iniciativa, Log, `lastMove`, `pendingAoo` e `holds`:** reaproveita o mecanismo existente de `hiddenUnitIds` em `projectCombatForPlayer`! Basta passar `effectiveHiddenIds = hiddenUnits ∪ unseenEnemyIds`:
   - Inimigos no escuro não aparecem na barra de iniciativa;
   - Movimentos de inimigos fora da visão não aparecem em `lastMove` nem no `log`;
   - Se um inimigo atira de fora da visão ou entra na visão durante o turno, entra no snapshot apenas no momento em que fica visível (ou revela a origem do disparo conforme regra 3.5).
3. **Estímulos de Percepção (`liveCue` em `scene.ts`):**
   - Estímulos **sonoros** (`kind: "sound"`, ex.: galho quebrando) atravessam normalmente o Cloud of War (pan estéreo vindo da escuridão aumenta muito a tensão!).
   - Estímulos **visuais** (`silhouette_pass`, `bush_rustle`, `glint`) verificam se a célula `origin` (ou `from`/`to`) está visível (ou até +10 pés na borda de penumbra para quem tem *Visão na Penumbra*/*Visão no Escuro*). Se o jogador está dormindo ou sem visão da área, o visual é omitido (mantendo o `soundId` se `kind === "mixed"`).
4. **Solução para o vazamento do “Buraco no Movimento” (anti-cheat avançado):**
   - **Problema:** se `getLegalActions` ou o highlight azul de movimento no cliente calcular caminhos evitando a célula ocupada por um goblin invisível na névoa, o jogador vê um quadrado vazio "inexplicavelmente bloqueado" e descobre onde o inimigo está.
   - **Solução no servidor:**
     - `computeLegalActionsForViewer` calcula ações de movimento legais para o jogador tratando inimigos **não visíveis** como células livres (não bloqueadoras).
     - Na execução de `combat_action` (`type: "move" | "five-foot-step" | "charge"`) no servidor (`store.ts`): o servidor valida passo a passo o caminho real.
     - Se o herói entrar em uma célula onde **revela** um inimigo antes oculto ou tenta pisar na célula ocupada por ele:
       - O movimento **interrompe imediatamente na última célula livre válida** (antes da colisão);
       - A memória de visão é atualizada com a nova posição (revelando o emboscador);
       - Registra no log: `"<Herói> avança na escuridão e se depara subitamente com <Inimigo>!"` (e aplica regras normais de AoO/parada).
5. **Persistência da Memória de Exploração (`exploredByKey`):**
   - Sempre que a sessão avança em `store.ts` (mudança de mapa, `scene_move_hero`, `scene_set_stance`, `scene_alert_party`, `start_encounter`, `combat_action`, `gm_intervene`, `vision_*`), o servidor recalcula a visão atual de cada herói e **acumula (OR lógico no bitset)** as células recém-vistas em `vision.exploredByKey[heroId]` e `vision.exploredByKey["party"]` dentro da mesma transação `FOR UPDATE`.
   - Trocar de mapa (`scene_set_map`) ou iniciar um encontro em outro mapa reseta `exploredByKey` e carrega os defaults de iluminação/fontes daquele preset.
   - Transicionar **da Cena para Encontro no mesmo mapa** (`fromCurrentScene: true`) **preserva** `exploredByKey`, `ambientLight` e `lightSources`!

### 6.3 Evolução do endpoint `/snapshot` para “Ver pelos olhos do Herói”

Em [snapshot/route.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route.ts):
- Aceita `?viewAs=player&asHeroId=<uuid>` (ignorado silenciosamente se o caller não for `gm`, mantendo a segurança intacta).
- Quando o GM escolhe *“Ver como: Lyra (Elfa)”* ou *“Ver como: Thorin (Anão)”*, o servidor executa exatamente a **mesma projeção real** (`projectSessionSnapshot`) que aquele jogador recebe — garantindo zero divergência entre o que o Mestre testa e o que o jogador vê na tela.

---

## 7. Persistência Aditiva e Comandos (Zero Migration Destrutiva)

Como [gm-campaigns.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/db/schema/gm-campaigns.ts) já persiste `gm_campaign.settings`, `gm_session.scene` e `gm_encounter_run.data` em colunas `jsonb` validadas por Zod:

1. **`GmCampaignSettings`** ([types.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/game/gm-campaign/types.ts), [schemas.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/game/gm-campaign/schemas.ts)):
   - Adicionar campos opcionais com defaults retrocompatíveis:
     - `fogOfWarDefaultMode?: FogVisionMode` (default `"off"` em campanhas antigas; `"individual"` ou `"party"` selecionável na criação/configuração).
     - `enforceIlluminationConcealment?: boolean` (default `false` — ativa regra 3.5 de 20%/50% de camuflagem na F3).
2. **`GmSessionSceneState` e `GmEncounterRunData`**:
   - Adicionar campo opcional `vision?: SessionVisionState`. Se ausente em sessões antigas, o engine inicializa com `enabled: false` (zero quebra).
3. **Novos comandos em `GmSessionCommand`** (validados via Zod em [schemas.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/game/gm-campaign/schemas.ts)):
   - **Apenas GM:**
     - `{ type: "vision_configure"; enabled?: boolean; mode?: FogVisionMode; ambientLight?: AmbientLightLevel }`
     - `{ type: "vision_upsert_light"; source: LightSource }` (criar, mover, ligar/desligar ou alterar raio de uma fonte de luz)
     - `{ type: "vision_remove_light"; sourceId: string }`
     - `{ type: "vision_gm_brush"; action: "reveal" | "hide" | "clear-override" | "reset-explored"; cells?: Position[] }`
   - **Jogador (próprio herói) ou GM:**
     - `{ type: "hero_toggle_light"; heroId: string; itemId: "torch" | "lantern-hooded" | "sunrod"; active: boolean }` (verifica se o herói possui o item em `build.bag` ou `gear`; ao acender, cria/ativa a `LightSource` ancorada no `actorId` e registra no log!).

---

## 8. Renderização 3D “Cloud of War” no Three.js

Arquivo dedicado: `lib/minis/cloud-of-war.ts`, conectado ao ciclo de vida do [board-scene.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/minis/board-scene.ts).

### 8.1 Textura GPU de Visibilidade (`DataTexture` + Transição Suave)

- Mantemos dois buffers `Float32Array` de `width × height × 4`: `targetGrid` (estado recebido do snapshot) e `currentGrid` (interpolado suavemente a cada frame com `lerp` exponencial `1 - exp(-dt * 8)` — ~180 ms de abertura orgânica quando o herói caminha!).
- Enviado a cada frame (enquanto interpolando) para um `THREE.DataTexture(width, height, THREE.RGBAFormat, THREE.UnsignedByteType)` com `LinearFilter` (suavização bilinear na GPU):
  - **R (`explored`)**: `0.0` não explorado → `1.0` explorado/visível.
  - **G (`visible`)**: `0.0` fora de visão → `1.0` visível agora.
  - **B (`darkvision`)**: `1.0` quando a célula é vista **exclusivamente** via *Visão no Escuro* (`CellVisionState === 2`), `0.0` caso contrário.
  - **A (`dimFactor`)**: `0.0` luz plena, `0.45` penumbra, `1.0` escuridão/não explorado.
- **Vantagem de performance:** uma textura `16×11` ou `40×40` tem menos de 6 KB; zero recriação de geometria quando o jogador anda!

### 8.2 Camada 1 — Nuvem Volumétrica *Cloud of War* (`ShaderMaterial`)

- Uma malha subdividida (`PlaneGeometry(width + 2, height + 2, width * 2, height * 2)`) flutuando sobre o tabuleiro, com a altura `Y` de cada vértice ajustada a `surfaceWorldY(map, cell) + 0.35` (para a névoa abraçar torres, patamares e caixotes em mapas verticais sem cortar o terreno!).
- Fragment shader GLSL leve:
  - Amostra `uVisionTex` em UV suavizado (com leve *warp* por ruído fBM para que a borda da visão pareça **fumaça/nuvens reais** e nunca uma grade quadrada dura!).
  - Duas camadas de ruído procedural 2D deslizando em velocidades distintas (`uTime`, congelado quando `prefers-reduced-motion`).
  - **Não explorado (`R = 0`)**: nuvem densa azul-carvão/obsidiana (`alpha ≈ 0.94`) com volutas sutis iluminadas nas bordas pela luz ambiente.
  - **Explorado fora de visão (`R = 1, G = 0`)**: véu translúcido frio e escuro (`alpha ≈ 0.52`), permitindo ver a arquitetura do terreno já descoberto sem ofuscar.
  - **Visível (`G = 1`)**: `alpha = 0.0` (totalmente limpo!).
  - `depthWrite: false`, `raycast = () => {}` (nunca bloqueia cliques no tabuleiro!).

### 8.3 Camada 2 — Efeito *Visão no Escuro* (Monocromático 3.5)

Para tornar a diferença entre **Elfo (penumbra colorida)** e **Anão (escuridão em preto e branco)** imediatamente memorável na tela:
- **No terreno/chão:** um plano de pós-tintagem muito leve (`blending` + shader usando o canal `B` da `uVisionTex`) aplica tonalidade fria prateada/dessaturada sobre células em `visible-darkvision`, enquanto áreas sob fogueira/tocha permanecem quentes e saturadas.
- **Nas miniaturas (`Mini` em `board-scene.ts`):** quando o token está numa célula `visible-darkvision` para o viewer atual, aplicamos dessaturação temporária suave + leve emissivo frio nos materiais (reaproveitando o padrão já provado de `applyRageTint` / `clearRageTint` em [rage.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/minis/fx/rage.ts)!) — quando o token entra na luz da fogueira ou tocha, ele ganha cor instantaneamente!

### 8.4 Camada 3 — Iluminação Ambiente Dinâmica e Pool de Luzes Móveis

- Em `BoardScene.rebuildBoard()` ([board-scene.ts](file:///Users/rogerio/Projetos/dvinte/dvinte/lib/minis/board-scene.ts#L549-L563)), substituir o `if (scenery === "camp-night")` fixo por uma tabela parametrizada por `ambientLight`:
  - `"bright"`: iluminação diurna atual (`ambient 0.75`, `key 1.6`).
  - `"dim"`: iluminação lunar/crepúsculo (`ambient 0.38`, `key 0.52`, tons azulados frios).
  - `"darkness"`: iluminação mínima de leitura (`ambient 0.14`, `key 0.18`) — onde fogueiras, tochas e magia *Luz* realmente dominam a cena!
- **Pool limitado de `PointLight` (máx. 4 luzes dinâmicas simultâneas sem `castShadow` extra no mobile):**
  - Prioriza as fontes de luz mais próximas da câmera/herói (fogueira mantém sua luz própria já existente).
  - Tochas acesas acompanham suavemente a posição interpolada do `mini.root` durante a animação de caminhada!

### 8.5 Modo de Visualização do Mestre (GM Overlay)

Quando `viewerRole === "gm"` e `!viewingAsPlayer`:
- O tabuleiro **nunca** fica opaco para o Mestre.
- Seletor rápido no topo da mesa do GM:
  - `Visão Livre (GM)`: sem fog, apenas ícones discretos de fontes de luz.
  - `Contorno da Mesa`: mostra onde está a borda da visão dos jogadores com uma névoa bem translúcida (`maxAlpha: 0.28`), permitindo ao GM saber na hora se o inimigo está no ponto cego do grupo!
  - `Ver como: [Todos / Elfa / Anão / Humano]`: aciona `?viewAs=player&asHeroId=...` e renderiza a experiência exata (100% real, incluindo *Cloud of War* opaco e *Darkvision* monocromática) daquele jogador.

---

## 9. Interface de Usuário (PC + Mobile 390px)

1. **Painel do Mestre ([GmSessionControlPanel.tsx](file:///Users/rogerio/Projetos/dvinte/dvinte/components/gm-campaign/GmSessionControlPanel.tsx)):**
   - Nova sub-aba **`Visão / Luz`** (ao lado de `Direção`, `Intervir`, `Testes`, `Som`):
     - Toggle `Cloud of War` (`Ligado / Desligado`) + seletor `Individual | Compartilhada`;
     - Botões rápidos de iluminação: `☀️ Dia` · `🌙 Penumbra` · `🌑 Escuridão`;
     - Lista de fontes de luz ativas (ligar/apagar fogueira, adicionar braseiro/tocha clicando no mapa);
     - Ferramenta **Pincel do Mestre**: `Revelar células` / `Esconder células` / `Limpar overrides` / `Resetar memória`;
     - Dropdown **“Inspecionar pelos olhos de…”** (lista os heróis da mesa com ícone de sentido: `👁️ Normal`, `🌙 Penumbra ×2`, `⚫ Escuro 18 m`).
2. **HUD do Jogador ([SessionTableClient.tsx](file:///Users/rogerio/Projetos/dvinte/dvinte/components/gm-campaign/SessionTableClient.tsx)):**
   - Badge discreto no canto do tabuleiro mostrando o sentido ativo do herói (ex.: `🌙 Visão na Penumbra (×2)` ou `⚫ Visão no Escuro 18 m` ou `💤 Dormindo — visão fechada`);
   - Botão rápido **`🔥 Acender / Apagar Tocha`** (quando o herói tem tocha/lanterna na mochila), com 1 toque no celular (390px).
3. **Prévia Sandbox (`/mesa/acampamento` — [CampSceneClient.tsx](file:///Users/rogerio/Projetos/dvinte/dvinte/components/tabletop/CampSceneClient.tsx)):**
   - Botões rápidos para testar o Cloud of War localmente **sem precisar logar em campanha**: alternar a câmera entre os olhos do **Humano**, **Elfo** e **Anão**, acender/apagar a fogueira e alternar `Luar` vs. `Escuridão Total`.

---

## 10. Fases de Entrega

### F0 · Fundação de Regras 3.5 e Motor Puro (~2–3 dias úteis)
- **Objetivo:** toda a matemática de luz, visão, sentidos e LOS funcionando e coberta por testes unitários, sem impacto em partidas atuais.
- **Arquivos:**
  - `lib/data/srd/races.ts`: adicionar `vision: RaceVisionSpec`, corrigir `half-elf` (*Visão na penumbra*).
  - `lib/rules/types.ts`: adicionar `"blinded"` a `Condition`, `transparentWalls?`/`visionWalls?` a `ArenaMap`.
  - `lib/rules/vision.ts` *(novo)*: `resolveVisionProfile`, `computeLightField`, `computeObserverVision`, `mergeVisionMaps`, codificação/decodificação de bitset `exploredByKey`, `hasVisionLineOfSight` (2D + delegação a `traceTerrainRay` 3D).
  - `lib/game/gm-campaign/presets.ts`: metadados `transparentWalls`, `defaultAmbientLight` e `defaultLightSources` (fogueira `"7,5"` em `camp-night`, braseiros opcionais nas criptas/minas).
  - `lib/rules/vision.test.ts` *(novo)*: bateria completa de regras 3.5.

### F1 · Renderização 3D “Cloud of War” + Showcase em `/mesa/acampamento` (~3–4 dias úteis)
- **Objetivo:** entregar o impacto visual 3D rapidamente e validar estética, legibilidade e FPS em desktop + celular antes de plugar no multiplayer.
- **Arquivos:**
  - `lib/minis/cloud-of-war.ts` *(novo)*: `CloudOfWarLayer` com `DataTexture` interpolada, `ShaderMaterial` fBM volumétrico respeitando `surfaceWorldY`, suporte a `reducedMotion` e modo translúcido para GM.
  - `lib/minis/board-scene.ts`: prop opcional `vision?: ViewerVisionProjection`, sincronização de iluminação ambiente (`bright | dim | darkness`), dessaturação monocromática em miniaturas sob `visible-darkvision`, pool de `PointLight` dinâmicas.
  - `components/tabletop/CampSceneClient.tsx`: controle local para alternar olhos (Mestre / Humano / Elfo / Anão), acender/apagar fogueira e mudar ambiente na hora.

### F2 · Autoridade no Servidor, Anti-Cheat e Controles do Mestre em `/mesa` (~4–5 dias úteis)
- **Objetivo:** Cloud of War 100% autoritativo online nas campanhas com Mestre, sem vazamento de inimigos ocultos.
- **Arquivos:**
  - `lib/game/gm-campaign/types.ts` e `schemas.ts`: `SessionVisionState`, `ViewerVisionProjection`, extensão aditiva de `GmCampaignSettings` e comandos `vision_*` / `hero_toggle_light`.
  - `lib/game/gm-campaign/projection.ts`: cálculo de `ViewerVisionProjection`, filtragem de `unseenEnemyIds` em `projectCombatForPlayer`, filtragem de `liveCue.visual` em `projectSceneForViewer`, suporte a `inspectHeroId` para o GM.
  - `lib/server/gm-campaign/store.ts`: atualização atômica de `exploredByKey` em movimentos/combate/postura, handlers de comandos `vision_*` e `hero_toggle_light`, e **interrupção por esbarrão (bump-reveal)** quando jogador caminha em direção a inimigo oculto na névoa.
  - `app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route.ts`: query param `?asHeroId=<uuid>` (GM-only).
  - `components/gm-campaign/GmSessionControlPanel.tsx` e `SessionTableClient.tsx`: sub-aba `Visão / Luz`, seletor *"Ver pelos olhos de..."*, pincel GM e botão de tocha do jogador.

### F3 · Fontes Dinâmicas, Magias 3.5 e Camuflagem Tática (~3–4 dias úteis)
- **Objetivo:** aprofundar a integração tática com inventário, grimório e furtividade.
- **Escopo:**
  - Itens de iluminação adicionais em `lib/data/srd/items.ts` (`lantern-hooded`, `lantern-bullseye`, `sunrod`) com ativação via `hero_toggle_light` (incluindo cone direcional para `lantern-bullseye` usando `facing` do token!).
  - Magias em `lib/rules/spells/catalog.ts` e `engine.ts`: `light`, `daylight`, `darkness`, `darkvision`, `see-invisibility` gravando `ActiveEffect` com duração em rodadas.
  - Regra opcional (`enforceIlluminationConcealment`) em `lib/rules/combat/engine.ts`: rolagem d100 de camuflagem **20%** (penumbra contra visão normal) e **50%** (escuridão total contra quem não tem *Darkvision*/*Blindsight*), exibida como `CheckOutcome` no `DiceResultCard`.
  - Integração *Observar vs. Esconder-se* para inimigos furtivos dentro do raio de visão (dando brilho extra a Elfos `+2`, Rangers e Ladinos).

---

## 11. Testes, Auditoria Anti-Vazamento e Critérios de Aceite

### 11.1 Testes unitários (`lib/rules/vision.test.ts`)
- **Raças 3.5 sobre a fogueira (`camp-night`, `ambientLight: "darkness"`):**
  - Humano vê luz clara até 20 pés (4 quad.) e penumbra até 40 pés (8 quad.); célula a 50 pés fica oculta.
  - Elfo e Meio-elfo veem luz clara até 40 pés e penumbra até 80 pés da mesma fogueira.
  - Anão e Meio-orc veem cores na área da fogueira e `visible-darkvision` até 60 pés (12 quad.) em células completamente escuras.
- **Posturas e condições:** herói `sleeping` ou `blinded` não revela células além da própria (mesmo sendo Elfo ou Anão).
- **Fogueira transparente vs. rocha opaca:** célula `"7,5"` (fogueira) não projeta sombra atrás de si; rocha `"2,2"` bloqueia visão atrás dela e permanece visível na face frontal.
- **Verticalidade 3D (`vertical-arena`):** arqueiro no topo da torre (10 pés) enxerga por cima de caixotes de 4 pés; Halfling ou personagem `prone` atrás de caixote de 4 pés tem visão bloqueada.
- **Bitset de memória (`exploredByKey`):** round-trip determinístico, união cumulativa (OR) e reset limpo ao trocar de mapa.

### 11.2 Auditoria negativa de segurança (`lib/game/gm-campaign/gm-campaign.test.ts`)
- **Zero vazamento no JSON do jogador:** com um Goblin posicionado a 55 pés da fogueira na escuridão:
  - Snapshot do **Anão** (a 45 pés do Goblin) inclui o Goblin em `combat.combatants` e `initiative`;
  - Snapshot do **Humano** (na mesma posição) **omite completamente** o Goblin de `combatants`, `initiative`, `enemyVitality`, `log`, `lastMove` e `legalActions`!
- **Sem vazamento no “buraco de movimento”:** o alcance de movimento calculado para o Humano inclui a célula ocupada pelo Goblin oculto; ao tentar caminhar até lá, o servidor para o Humano na célula adjacente anterior e revela o Goblin.
- **Permissão `?asHeroId=`:** jogador tentando passar `?viewAs=player&asHeroId=<outroHerói>` recebe apenas a visão do **próprio** herói (nunca espiona aliados).
- **Cues de percepção:** `camp-shadow-pass` (`silhouette_pass`) fora da visão do Humano não envia `visual` no snapshot dele, mas envia para o Elfo que alcança aquela borda; `camp-twig-snap` (`sound`) continua chegando a ambos os vigias.

### 11.3 Aceite visual e regressão
- Zero regressão em `/campaign`, `/lobby/campanhas`, `/arena/local`, `/arena/[id]` e campanhas `/mesa` existentes com `vision` desligado (`enabled: false`).
- Em viewport mobile (`390×844`) e desktop, transição da névoa suave (~60 FPS no desktop, ≥ 30 FPS no mobile), `prefers-reduced-motion` congela animação das nuvens mantendo o recorte funcional, e o Mestre consegue alternar entre *Visão Livre*, *Contorno* e *Olhos de cada herói* sem recarregar a página.
- Gate obrigatório por fase: `pnpm test`, `pnpm lint`, `npx tsc --noEmit` e `pnpm build`.

---

## 12. Revisão de 26/12/2026 — F0–F3 e reforços prioritários

**Base auditada:** publicação 789b357 + integração core 76ea643. F0/F1/F2 são materialmente implementadas (motor puro de visão e LOS 2D/3D, memória, raster de neblina, fontes móveis, modos GM/grupo/individual, controles de luz e sigilo da projeção). F3 já contém lanternas, cones direcionais, luzes de magias, camuflagem opcional, furtividade e testes do snapshot. O plano inicial não deve ser tratado como quatro fases ainda por implementar.

**Correções desta retomada:**
- [x] Matriz iluminada continua sendo computada pelas fontes reais, mas fonte fora da visão (mesmo quando ilumina terreno visível perto de uma esquina) não envia coordenada/ID ao jogador. Fonte de combatente furtivo/oculto manualmente também não aparece no snapshot; GM continua com sua projeção própria.
- [x] Na visão compartilhada, Observar/Blindsight precisa pertencer a observador que de fato veja a célula do inimigo. O bônus de um herói atrás de parede não se combina com a linha de visão de outro para revelar o alvo.
- [x] Separação Blindsense (percepção às cegas) de Blindsight (visão às cegas): a primeira não concede visão precisa nem ignora camuflagem. Dormindo, morto ou inconsciente não usa blindsight para revelar terreno. Cegueira visual não elimina blindsight real.
- [x] Escuridão (magia, SRD 3.5): penumbra mágica de 20 pés, 20% de camuflagem mesmo contra low-light/darkvision; luz comum e Luz inferior não a dissipam. Luz do Dia neutraliza temporariamente na interseção, restaurando iluminação prevalente. A fonte customizada de Escuridão do GM permanece separada. Blindsight real ignora a camuflagem visual; blindsense não.
- [x] Regressões em visão pura, componentes 3D e snapshot de campanha sintética, inclusive fonte de inimigo furtivo e party com elfa sem LOS. Sem migração, sem modificação de campanha real.

**Ainda pendente:** homologar visualmente desktop/mobile em navegador com dois participantes e cenários 3D com sombra/iluminação mágica; representação visual discreta da presença aproximada por blindsense (não enviar criatura/posição exata indevidamente); suporte de invisibilidade real e sentidos contra ela (o motor ainda não tem condição ativa de invisibilidade completa); dissipar/contra-magia explícita, cobertura física de item de luz e outras magias de níveis superiores; integração de regra de percepção/rolagem com os testes opostos da frente paralela, especialmente o filtro de ataque giratório e ações autoritativas. Não confundir as lacunas de efeitos especiais com defeitos F0–F3 já corrigidos. Nenhuma publicação sem gate integrado.

### QA integrada 26/12 — Ataque Giratório

- Corrigido o descompasso entre projeção e resolução: visão compartilhada não empresta detecção de outro observador atrás de parede, e targetId vindo do cliente não dispensa furtividade. A checagem compara cada observador à sua própria geometria, usa Observar real carregado para a mesa/ensaio e visão às cegas; alvo oculto/inexistente retorna erro genérico sem executar a varredura. Testes de regressão de alvo direto e secundário.
- IA local aplica o conjunto perceptível também à varredura (furtividade usa marcações de detecção e SAB passiva na ausência de perícia de monstro/NPC), e recebe a visão efetiva da sessão; Copiloto MCP restringe alvos secundários ao conjunto permitido pela própria política. Mantém danos incidentais de área/Sopro resolvidos pelo motor real, sem usar informação não percebida na decisão. Restam homologação real multiusuário e auditoria abrangente de todas as demais ações diretas; esta correção não pretende substituir revisão de autorizações genéricas.


**Publicação do checkpoint:** 26/12/2026, 09h27 Cuiabá, commit `77333ed` Vercel Production Ready. Suite integrada 2.442 testes verdes; somente o escopo implementado neste documento foi publicado, pendências seguem abertas.

### Retomada 26/12 — sentidos especiais e sigilo do observador

- [x] Blindsense agora gera apenas um aviso agregado de presença próxima, **sem ID, nome, localização, direção, quantidade ou marcador de alvo**. Não revela célula, ação, log, iniciativa, fonte de luz ou identidade de criatura ocultada. Modo individual restringe ao herói/companheiros do jogador; modo compartilhado une a percepção. O aviso é omitido quando vazio e quando o Mestre esconde manualmente o alvo.
- [x] Blindsight usa alcance 3D da criatura real e linha de efeito física (inclusive barreiras transparentes), sem camuflagem apenas no alcance. Blindsense não remove camuflagem. Sentidos originais de NPC/monstro e companheiro vêm da espécie/template de catálogo, jamais do miniId ou da forma temporária por Forma Selvagem. Cegueira nativa de Grimlock e limos é respeitada somente no perfil sensorial. Referências SRD: [habilidades especiais](https://www.d20srd.org/srd/specialAbilities.htm), [Grimlock](https://www.d20srd.org/srd/monsters/grimlock.htm), [tipo Ooze](https://www.d20srd.org/srd/typesSubtypes.htm).
- [x] Projeção da Mesa, Giratório, IA local e política MCP `combatant_perception` utilizam a mesma detecção precisa por observador. A política autorizada `gm_tactical` permanece livre. Inimigo adjacente mas não percebido não é mostrado no Copiloto pelo simples fato de estar próximo.
- [x] QA visual isolada: dois snapshots sintéticos do servidor, dois visores headless WebGL do HUD real a 1440 e 390 px, ambos com canvas e sem overflow horizontal. Apenas o jogador A com o aliado sensorial viu o aviso; jogador B não. Nenhum ID/nome oculto apareceu no HTML. Rotas e configuração de QA temporárias removidas. Testes do motor confirmam sigilo de fonte mágica, posição, ações, sono, altura, vidro e ocultação manual.
- **Em aberto:** invisibilidade real e término por ataque, efeitos que anulam sentidos (silêncio/odores), sentidos com descrição sem alcance definido, dissipação/cobertura de luz, indicação de token precisamente detectado em altitude acima da célula terrestre oculta e homologação autenticada/DB com dois participantes reais. O aviso agregado é deliberadamente menos específico que a capacidade de localizar a criatura na mesa física; não é uma revelação automática de coordenadas nem uma autorização de ataque.

### Checkpoint — percepção de invisibilidade adjudicada (26/12, trabalho isolado)
- O contrato puro separa invisibilidade de escuridão e de furtividade: os efeitos existentes `spell:invisibility`, `spell:invisibility-greater`, `spell:invisibility-mass` e `spell:invisibility-sphere` ocultam o combatente dos observadores comuns enquanto ativos. Não se infere por aparência/token; efeitos expirados não contam.
- Nos modos de visão ativos da Mesa GM, a perspectiva individual de cada observador decide se o inimigo invisível aparece. Ver o Invisível exige visão/LOS real, Blindsight precisa de alcance e linha de efeito, Blindsense só sinaliza presença agregada. Visão da Verdade usa alcance máximo de 120 pés e respeita sólidos; não anula Esconder-se ou ocultação manual. A união de visões do grupo ocorre depois da percepção individual.
- Compartilham o contrato: projeção GM/jogador, Giratório, IA tática quando visão ativada e Copiloto MCP em percepção do combatente. A camuflagem de ataque usa 50% para invisibilidade não percebida (na configuração de aplicação da camuflagem já existente), não para Blindsight ou Ver o Invisível onde houver visão.
- **Não é liberação da magia de Invisibilidade**: a conjuração continua manual/catalogada (inclusive Anyspell); faltam habilitação end-to-end nas superfícies sem Cloud, ações contra quadrados suspeitos, bônus de ataque invisível/negação DES, quebra por ações hostis da versão comum, casos de detecção Observar/Escutar e supressão antimágica. Não ligar automaticamente às fichas atuais. Visão da Verdade também não ganha conjuração automática neste recorte; efeitos já adjudicados são interpretados sensorialmente.
- Validação isolada: dois snapshots sintéticos em luz plena e escuridão (com e sem detector, grupo e individual), ausência de ID/posição/ação para alvos não detectados, IA/MCP, alcance, paredes, efeitos expirados e camuflagem. Não alterou dados, flags ou sessão real de campanha.

### Checkpoint — invisibilidade adjudicada em ações ofensivas (26/12 · Cloud)
- Mesa GM/dry-run/Copiloto e IA automática, com visão ativa (não OFF) **e aplicação das regras de camuflagem habilitada**, passam a aplicar +2 ao ataque do combatente invisível não percebido. A percepção considerada é a do defensor, não a visão compartilhada do grupo. Perde-se DES positiva e esquiva na CA (normal/toque), inclusive elegibilidade do furtivo; Esquiva Sobrenatural preserva DES. Ver o Invisível ou Blindsight, quando alcançam o alvo, removem a vantagem de invisibilidade. As avaliações usam o estado atual após cada golpe.
- O primeiro ataque de arma/natural válido (até mesmo erro) encerra `spell:invisibility`; o próximo golpe iterativo não recebe bônus. A versão Maior persiste. Magia dirigida a inimigo/área com vítima inimiga que foi efetivamente conjurada também encerra a comum; buff pessoal/aliado não. AoO não é oferecido ao inimigo que não percebe o deslocamento de um invisível (detecção real do reator).
- **Ainda não habilitar as magias na lista do motor.** Arena PvP redige HP/preparação, mas serializa o combatente adversário com ID e coordenadas; Arena Local e modo OFF usam estado aberto. Antes de cadastrar Invisibilidade normal/Maior como conjurações automáticas em qualquer modo, deve existir estado/ações/log projetados e validados contra o observador, regra para células suspeitas e supressão antimágica. Permanecem casos ofensivos especializados (manobras, invocações, artefatos/itens, reações especiais) e ataques mágicos com testes de toque próprios, não via resolvedor de ataque canônico; estes não estão sendo declarados cobertos.
- Teste sintético: erro do primeiro golpe, sequência seguinte, Maior, Ver o Invisível, Esquiva Sobrenatural, AoO, buff e magia hostil, modo OFF retrocompatível. Sem dados reais, sem alterar catálogo, flags ou publicação. O contrato bem delimitado dá um caminho para futura ativação sem risco de vazamento de coordenadas.

### Checkpoint — paridade de percepção do Modo História (26/12)
- História solo e coop via servidor agora usam o mesmo contrato de observador/sentido preciso da Mesa GM. A visão individual é avaliada por herói (inclusive companheiro vinculado), e party une detecções reais, sem emprestar Ver o Invisível ou Observar através de paredes. Em invisibilidade adjudicada, Blindsense só fornece presença agregada; Blindsight e Ver o Invisível respeitam alcance/LOS. IA legada usa a seleção perceptiva canônica.
- O payload da História oculta ID/nome/posição do inimigo, luz mágica ancorada no oculto, origens de ActiveEffects e vínculos, referências secundárias em reações, timeline/lastMove/actionLog, zonas oriundas de ocultos (apenas células visíveis, origem substituída). A grade admite iluminação real, não revela coordenadas da fonte invisível. Aliados continuam visíveis por design.
- O servidor rejeita alvo oculto/desconhecido, sequência com alvo não percebido e hold inválido usando a mesma resposta `denied` antes de executar ou consumir ação, turno, espaço de magia ou modificar save. O resolvedor de História aplica o filtro também ao Giratório, inclusive aos alvos secundários escolhidos pelo motor. O modo OFF conserva o fluxo legado.
- **Não habilita conjuração automática de Invisibilidade**: Arena PvP e modos sem Cloud ainda expõem combatant IDs/posições por design; persistem supressão antimágica, ataques a quadrado suspeito e outros casos já listados. Não altera catálogo, dados reais, configuração ou flags.
- Testes sintéticos de dois jogadores em `projectCoopStateForPlayer`/`transition` reais, luz normal, visão individual/grupo, fonte/replay/efeitos/reação, identidade desconhecida/oculta recusadas sem mutação, e Giratório com invisível adjacente antes/depois de detecção. Sem browser ou banco real.

### Checkpoint — Campo Antimagia e percepção (26/12)
- Emanacão ancorada em `antimagicFieldRadiusFeet` ativo, de fonte viva, aplica alcance físico 3D e linha de efeito (paredes/vidro sólidos bloqueiam; efeito expirado não suprime). A função pura de percepção não altera o cálculo legado de voo/salto.
- Dentro da emanação, as magias existentes de sentido (Visão no Escuro, Ver o Invisível, Visão na Penumbra e Visão da Verdade) deixam de contribuir; invisibilidade adjudicada é suprimida e fontes de Luz/Luz do Dia/Escuridão/Armadura Luminosa geradas por efeito no portador não irradiam. Sentidos raciais/naturais, fontes mundanas e condições físicas permanecem. Ao sair do campo/expirar, os efeitos voltam sem dissipar, regravar ou reiniciar duração. A vantagem ofensiva invisível também é suprimida; durante supressão o efeito comum não é consumido automaticamente pelo recorte.
- Contrato comum na Mesa GM, História, IA, Copiloto MCP, visão memorizada, iluminação e camuflagem. Projeções individuais e compartilhadas continuam ocultando o portador não detectado, inclusive fonte/ID do campo; não acrescenta posição, nome ou aviso de origem. O Mestre continua vendo estado bruto.
- Escopo deliberado: efeitos **ancorados ao combatente dentro** da emanação. Intersecção do campo com luz mágica originada fora dele, fontes de roteiro criadas manualmente, supressão de habilidades sobrenaturais sem metadado de origem, efeitos mágicos não visuais e bloqueio completo de conjuração exigem etapas próprias. Não altera regras de voo/queda nem habilita Invisibilidade como magia executável na Arena/Modo OFF.
- Regresso sintético: observadores A/B na Mesa e História, campo oculto, expiração, paredes, altitude, luz/tocha, Visão no Escuro racial e Blindsight natural, entrada/saída, IA/MCP e invisibilidade ofensiva. Sem dados reais; sem alteração de flags, assets ou publicação.

### Checkpoint — adjudicação individual de Observar na Mesa GM (26/12)
- O controle de Visão → Furtividade agora oferece, para cada criatura furtiva, uma marcação individual por herói/companheiro após teste ativo de Observar resolvido pelos jogadores/Mestre. O comando `vision_set_spotted` é exclusivo do Mestre (não exposto como ferramenta MCP para aprovação automática); o evento de auditoria é `gm-secret`. Não rola dados, não altera CD, não gasta ação e não modifica a ficha/combate.
- O comando valida encontro com Cloud ativo, inimigo realmente presente e furtivo, observador aliado e apto; exige detecção visual/sensorial possível sem penalidade Esconder-se na geometria atual. Não concede X-ray, não ignora invisibilidade sem sentido adequado, campo antimagia, barreira ou ocultação explícita. Revogar a marcação é permitido e não anula uma detecção passiva já válida; remover furtividade global segue opção separada.
- Em visão individual só o próprio observador/herói com vínculo de companheiro recebe a detecção; modo party compartilha a união. Persistência em `spottedByHeroIds` existente, sem migration ou alteração de saves legados. Projeção dos demais mantém segredo de ID, posição, nome, ação e evento. Ao reocultar a unidade o Mestre redefine a CD e limpa marcações.
- Validação: dois snapshots individuais/grupo, companheiro e revogação, paredes, invisibilidade, pincel, comando inválido, JSON do observador não autorizado; clique real no componente (JSDOM) para marcar/revogar. Teste DB local com Postgres descartável isolado e schema migrado verificou autorização, persistência, evento privado, ausência de ID para segundo jogador e combate/revisão sem alteração na tentativa não autorizada.
- **Residual maior:** integrar pedido/resultado de Observar/Ouvir ao custo da ação e checagens opostas automáticas sem revelar alvos, marcações temporárias/lembrança de posição suspeita e regras de silêncio/farolfato. A conjuração automática de Invisibilidade ainda exige que Arena PvP/Local e modo OFF tenham um contrato opt-in de projeção autoritativa com alvo por quadrado aproximado, além de quebra em todas as ações hostis. Não ativar a magia globalmente antes desse marco. Homologação de interface 3D real multiusuário permanece etapa separada.

### Proposta de UX — invisibilidade de personagem jogador (26/12, a validar)

O jogador deseja que o próprio token invisível e a visão do Mestre continuem reconhecíveis (sugestão de semitransparência/badge), enquanto os demais personagens, inclusive aliados sem detecção, não vejam o token. A exceção existente de aliados sempre visíveis não pode revelar invisibilidade efetiva nem ser retirada indiscriminadamente para personagens apenas fora da linha de visão.

- Definir política explícita para visão individual versus compartilhada, sentidos especiais e observador/dono/Mestre; detecção por regra efetiva, não por equipe. Sem transparência cosmética que mantenha inimigo/aliado não detectado no payload.
- Projeção autoritativa deve omitir identidade, posição exata, token, informações de ação/efeito e referências indiretas para não autorizados; pistas aproximadas apenas conforme sentido/custo legítimos. Validar ataque a quadrado suspeito, quebra da invisibilidade e supressão antimágica. O dono e Mestre mantêm seu controle/visão e estilo visual diferenciado; nenhum dado novo em outras perspectivas.
- Não habilitar conjuração automática, Arena PvP/Local ou modo OFF antes de contrato seguro de projeção e seleção autoritativa; preservar políticas atuais até aprovação de regra/UX e gates. Testar GM/dono/aliado observador sem detecção e com sentidos, reconexão, duas perspectivas autenticadas, desktop/390px, logs/replay e risco de metagaming. Esta proposta não está implementada nem aprovada como especificação final.
