# DVinte · Exploração na Mesa, Formação e Sinais Sensoriais ao Vivo (v2.0)

**Status atualizado em 26/12: PARCIAL/PILOTO.** Exploração 3D, percepção, dados fora de combate, pedidos de teste e handouts, checks-v3; adjudicação individual de Observar (5830ef1) na Mesa e armadilha de flecha física contra CA na História (3b83369) no checkpoint integrado da rodada 6. Restam integração Observar/Ouvir com custo/rolagem, ações sensoriais/armadilhas/charadas, sigilo e consequências persistentes por perícia e homologação narrativa avançada. Não confundir o gate local de combate/retomada com todo o escopo exploratório.

**Status:** revisão completa v2.0 para implementação (substitui a abordagem v1 baseada em cards fora do tabuleiro) · **Base auditada:** `origin/main 0091707`.
**Planos integrados:** [modo-campanha-mestre.md](./modo-campanha-mestre.md) (`/mesa`) e [testes-resistencias-e-opostos.md](./testes-resistencias-e-opostos.md) (taxonomia de testes, resistências e disputas).

---

## 1. Diagnóstico da v1 e mudança de concepção

### O que deu errado na v1 (código atual em `main`)
A primeira entrega (`6a19583`, [CampaignExploration.tsx](../../components/campaign/CampaignExploration.tsx)) construiu **Explorar** e **Percebi algo!** fora do tabuleiro 3D, como caixas de UI embaixo do vídeo/texto narrativo e na tela pós-combate:

1. **Fora da mesa e fora da formação:** o tabuleiro 3D ([ArenaBoard3D.tsx](../../components/ArenaBoard3D.tsx)) hoje só abre quando o combate já começou (`phase === "combat"`). O jogador não está posicionado no mapa nem em vigia — está olhando uma tela estática de prosa/vídeo.
2. **Sensação de botão quebrado:** `"Percebi algo!"` aparece fixo em cenas sem nenhum estímulo (como a chegada do Capítulo 2) e responde *"Nenhuma percepção pôde ser confirmada neste momento"*.
3. **Banner entregando o sinal:** quando o sinal finalmente dispara (apenas em 2 cenas — Cap. 3 `copper-arrival` e Cap. 4 `crypt-riddle`), a v1 imprime uma caixa de texto literal (*"Um breve tilintar metálico ecoou na galeria lateral"*) logo acima do botão que pergunta *"O que você percebeu?"*, quebrando completamente a surpresa e a atenção real do jogador.

### A nova concepção — Na Mesa, na Formação, ao Vivo
O recurso deixa de ser um menu de texto pós-luta e passa a viver **dentro do tabuleiro 3D, com os heróis posicionados em cena**:

> **Exemplo canônico — Acampamento à noite:**
> O grupo entra no mapa 3D de acampamento. Os heróis se posicionam em volta da fogueira; três estão dormindo/descansando e **Kael está de guarda** olhando para a orla da mata.
> - **Sinal sonoro:** o mestre (no Modo Mestre) ou o diretor da cena (no Modo História) dispara um **estalo de galho quebrado** vindo da mata. Se o jogador não diz nada nem reage, **nada acontece — nenhum teste é rolado**. Se ele diz *"eu ouvi um barulho!"* (na mesa/voz ou pelo botão da HUD), aí sim abre o teste de **Ouvir** para quem estava elegível (Kael).
> - **Sinal visual:** o mestre (ou a cena) faz um **vulto de baixa opacidade** cruzar discretamente pela tela/borda das árvores no tabuleiro 3D. **Se o jogador não viu, não faz teste.** Se viu e declarou, testa **Observar** (ou o mestre conduz a investigação ali mesmo na mesa).
> - **Consequência contínua:** se Kael percebe e passa no teste, alerta o grupo **naquele mesmo mapa** (acorda os companheiros, ajusta formação e evita surpresa). Se ninguém percebeu ou falhou, a cena segue e uma eventual emboscada começa **no mesmo tabuleiro, a partir da formação real** em que os tokens estavam.

### Princípios inegociáveis
- **Sem "Procurar" genérico em toda sala** e **sem rolagem automática gratuita** que avisa ao jogador que existe algo escondido.
- **Sinal acontece no mundo da mesa (áudio real / efeito visual 3D sutil)**, nunca num banner de texto avisando no modo padrão.
- **Silêncio do jogador = nada acontece:** não reagiu, não viu o vulto ou não ouviu o estalo → nenhum dado é rolado, nenhuma pista é entregue.
- **Posição e postura importam:** quem está de guarda (`watch`) não tem a mesma percepção de quem está dormindo (`sleeping`) perto da fogueira.
- **Sem vazamento de segredo:** um vulto ou som nunca expõe o token real do inimigo, nome, PV, CA ou posição final no cliente do jogador.
- **Sem replay no F5:** recarregar a página ou reconectar depois que o vulto passou não reproduz o estímulo de novo (mesma garantia do combate online).

---

## 2. O que reaproveitar vs. o que substituir na base atual (`0091707`)

| Módulo atual | Destino na v2 |
|---|---|
| `lib/data/srd/classes.ts` (`SKILLS`) e `feats.ts` (`FEATS`) | **Reaproveitar 100%.** Já possuem `listen`, `spot`, `search`, `hide`, `move-silently`, `bluff`, `diplomacy`, `intimidate`, `sense-motive`, `disable-device`, `open-lock`, `knowledge`, `spellcraft` e talentos como `alertness` (+2 Ouvir/Observar), `stealthy`, `investigator`, `persuasive`, `negotiator`. |
| `lib/game/build-character.ts` (`summarizeBuild`) | **Reaproveitar 100%.** Continua sendo a fonte única do bônus real de perícia da ficha. |
| `lib/campaign/exploration/{resolve,parse,types}.ts` | **Evoluir e reaproveitar.** Manter seed determinística, política de tentativas, validação de save V1, diário de exploração e resolução de abordagens sociais (`copper-ronda`). Estender para postura de herói na cena, escopo por destinatário e gatilhos espaciais. |
| `lib/minis/board-scene.ts` + `components/ArenaBoard3D.tsx` | **Expandir.** Adicionar modo de cena fora de iniciativa (formação/posicionamento livre + postura visual) e nova camada `lib/minis/fx/perception-cues.ts` (vulto translúcido, oscilação de prop, cintilação discreta). |
| `lib/rules/combat/engine.ts` (`startCombat`) | **Expandir de forma aditiva.** Aceitar posições herdadas da formação da cena, condição inicial (`prone` para quem dormia) e, em fase posterior, rodada surpresa SRD 3.5 versionada. |
| `components/campaign/CampaignExploration.tsx` | **Refatorar / retirar das telas fora da mesa.** Remover `"Percebi algo!"` e a barra de sinais de telas de vídeo/prosa/pós-combate sem tabuleiro 3D. Mover a interação para a **HUD da mesa 3D**; manter fora da mesa apenas ações puramente narrativas/sociais explícitas quando a cena ainda não tiver tabuleiro (ex.: `copper-ronda`). |

---

## 3. A Cena na Mesa 3D (fora de combate)

O tabuleiro 3D deixa de ser exclusivo da iniciativa e passa a suportar **Modo Cena (Exploração / Formação)** com o mesmo renderizador (`BoardScene`), cenários e miniaturas:

### 3.1 Formação e posturas dos heróis
Na mesa fora de combate, cada herói tem posição `(x, y)`, direção (`facing`) e uma **postura de cena** (`HeroSceneStance`):

| Postura | Visual na mesa 3D | Efeito nas regras (D&D 3.5) |
|---|---|---|
| `watch` (**De guarda / vigia**) | Token em pé, voltado para a direção escolhida, marcador discreto de vigia (só visível ao grupo/mestre). | Acordado e atento. Recebe estímulos visuais (com linha de visão) e sonoros normalmente; rola **Ouvir/Observar** sem penalidade de sono. Pode **Alertar o grupo**. |
| `awake` (**Acordado / livre**) | Token em pé; pode se mover livremente no mapa para examinar pontos ou conversar. | Recebe estímulos visuais e sonoros conforme alcance/linha de visão. |
| `sleeping` (**Dormindo / descansando**) | Token em repouso/deitado próximo à fogueira ou barraca (reaproveita pose rebaixada/descanso). | **Não recebe estímulos visuais** (vulto nem aparece para esse jogador no modo online com sigilo). Em estímulos sonoros altos, sofre **−10 em Ouvir** (regra SRD 3.5). Se a luta começar sem ser acordado, entra na iniciativa **caído (`prone`)** e sujeito a surpresa. |

- **Movimentação fora de combate:** jogadores (ou o mestre) podem posicionar tokens na grade válida do mapa para montar a formação (ex.: 3 em volta da fogueira marcados como `sleeping`, Kael posicionado na borda norte em `watch`). No Modo Mestre, o mestre pode travar/liberar movimentação livre a qualquer momento.

### 3.2 Transição contínua: Cena → Alerta → Combate
Quando um encontro começa a partir de uma cena na mesa:
1. O mapa 3D **não troca de tela** — os mesmos props, fogueira e posições dos heróis permanecem.
2. As posições reais `(x, y)` dos tokens na formação viram os spawns do grupo em `startCombat` (sem teletransportar todos para um bloco padrão na esquerda).
3. Se o vigia **percebeu e alertou o grupo**, os heróis levantam (`sleeping → awake`), podem fazer um ajuste breve de formação (ou entram em pé) e rolam iniciativa normal.
4. Se **ninguém percebeu** (ou o vigia falhou e não acordou o grupo), os inimigos são revelados na borda da mata e o combate começa com os heróis dormindo ainda `prone` na fogueira (e com rodada surpresa quando ativada na Fase 3).

---

## 4. Estímulos Sensoriais na Mesa (Sonoros e Visuais)

Todo estímulo sensorial é um **Cue efêmero de cena**, separado das entidades reais de combate:

### 4.1 Tipos de estímulo suportados

| Tipo | Como se manifesta na mesa | Exemplo concreto | Perícia associada |
|---|---|---|---|
| **Áudio espacial / in-world** (`sound`) | Reproduz um som curto e natural (arquivo em `public/audio/cues/` + WebAudio com pan estéreo suave relativo à posição na câmera). **Nenhum texto pop-up no modo padrão.** | **Estalo de galho quebrado** vindo da mata norte; rangido abafado de baú; passos leves na folha; tilintar metálico na galeria. | `listen` (Ouvir) |
| **Vulto de baixa opacidade** (`silhouette_pass`) | Silhueta translúcida escura (`opacity` configurável entre `0.10` e `0.25`, padrão `~0.16`) sem nameplate, sem base/anel e sem sombra forte, deslizando brevemente (`1,0–2,2 s`) entre dois pontos/árvores no tabuleiro 3D. | **Vulto passando entre as árvores** perto do acampamento; sombra rápida cruzando o corredor da cripta. | `spot` (Observar) |
| **Micro-alteração de prop / luz** (`prop_twitch` / `glint`) | Movimento curto de folhagem/arbusto, tampa de baú tremendo levemente ou cintilação muito suave numa runa gravada na pedra (duração `0,8–1,5 s`). | Arbusto balançando na borda do acampamento; tampa do baú (Mímico) mexendo; reflexo rápido na inscrição. | `spot` (Observar) / `search` (Procurar após aproximação) |
| **Misto** (`mixed`) | Combina áudio sutil + efeito visual discreto (ex.: estalo + leve tremor no arbusto). | Criatura grande roçando a vegetação. | `listen` ou `spot` |

### 4.2 Regra de sigilo por destinatário (`CueAudience`)
Quem recebe o estímulo é definido pela cena ou pelo mestre no momento do disparo:
- `watch_only`: **somente jogadores com herói em `watch`** (ex.: apenas o cliente do jogador que controla Kael ouve o galho ou vê o vulto passar; quem está dormindo na fogueira não vê nem ouve nada!).
- `awake_only`: todos com herói em `watch` ou `awake` (exclui `sleeping`).
- `specific_heroes`: lista explícita escolhida pelo mestre (ex.: só Kael, ou Kael + Lirael).
- `within_radius`: heróis acordados a até *N* células do ponto de origem (com linha de visão para estímulos visuais).
- `all`: todos na mesa (ex.: estrondo alto que pode acordar até quem dorme).

No modo online (`/mesa` e coop), essa filtragem é **server-side**: clientes fora do `CueAudience` **não recebem o evento SSE** do estímulo.

---

## 5. Dois Fluxos de Uso: Modo Mestre (`/mesa`) e Modo História (`/campaign`)

### 5.1 Campanha com Mestre (`/mesa` — fluxo principal ao vivo)
No Modo Mestre, o recurso vira uma **mesa de direção sensorial** para o mestre conduzir cenas como numa mesa presencial/VTT:

1. **Preparação antes da sessão (na cena/encontro):**
   - O mestre escolhe o mapa (ex.: *Acampamento na Clareira*) e define pontos de interesse, fogueira e inimigos escondidos na camada GM.
   - Pode deixar **gatilhos pré-preparados** na cena, cada um com:
     - Nome interno (só GM vê, ex.: *"Lobo pisando em galho — norte"*).
     - Tipo de estímulo (`Estalo de galho`, `Vulto de baixa opacidade`, `Arbusto mexendo`, `Cintilação`, etc.).
     - Origem / trajeto `(from → to)` no mapa e intensidade/opacidade.
     - Destinatários (`watch_only`, `awake_only`, heróis específicos).
     - Perícia e teste vinculados (ex.: `Ouvir CD 13`, `Observar CD 15`, ou futuro teste oposto contra `Furtividade`/`Esconder-se` da criatura vinculada).
   - Além dos pré-preparados, o mestre tem uma **barra rápida de disparo ao vivo** (*Estalo de galho*, *Vulto passando*, *Passos leves*, *Rangido*) para improvisar em qualquer ponto do mapa clicando no tabuleiro.
2. **Durante a cena na mesa:**
   - O mestre narra: *"A fogueira baixa, vocês estão dormindo; Kael está de guarda olhando para a estrada."*
   - Os tokens estão posicionados no mapa 3D com `sleeping` e `watch`.
   - Na hora certa, o mestre clica em **Disparar estímulo** (ex.: **Estalo de galho** ou **Vulto baixa opacidade** para `watch_only`).
   - O cliente do jogador de Kael reproduz o estalo de galho ou faz o vulto translúcido cruzar a periferia do mapa 3D.
3. **O que acontece depois (dois caminhos naturais):**
   - **Jogador não diz nada e não clica:** nada acontece. Nenhum teste é pedido. O mestre vê no painel GM *"Disparado há 20s · nenhuma reação"* e decide seguir a noite ou iniciar a emboscada com vantagem/surpresa.
   - **Jogador reage — falando na chamada/chat (*"Ei, ouvi um barulho!"* / *"Vi um vulto!"*) OU clicando no botão discreto `"Percebi algo!"` na HUD da mesa:**
     - **Via voz/chat:** o mestre clica em **Pedir teste (Ouvir / Observar → Kael)** direto no cartão do estímulo recém-disparado. O pedido de rolagem aparece para Kael (usando o contrato de `CheckRequest` de [testes-resistencias-e-opostos.md](./testes-resistencias-e-opostos.md)).
     - **Via botão `"Percebi algo!"` na HUD:** o botão é neutro (nunca acende nem muda de cor quando há estímulo). O jogador clica e, opcionalmente, indica rapidamente *o que* notou ou clica no ponto do mapa onde viu/ouviu. O mestre recebe um alerta privado instantâneo (*"Kael declarou: ouviu algo (4s após Estalo de galho)"*) e confirma em 1 clique **Liberar teste** (ou o mestre pode deixar o gatilho em modo *auto-liberar teste* quando o jogador acertar o estímulo).
4. **Resultado na mesa:**
   - **Sucesso no teste:** Kael recebe a informação configurada (ex.: marcador sutil de direção no mapa, ou revelação do token oculto se o mestre autorizar) e ganha a ação **"Alertar o grupo"**, acordando os aliados no tabuleiro.
   - **Falha no teste:** mensagem neutra (*"Você apura os sentidos na direção da mata, mas não distingue nada concreto na escuridão."*). O jogador não ganha revelação gratuita — mas continua livre no roleplay para decidir se acorda o grupo por desconfiança ou permanece em vigia.

### 5.2 Modo História (`/campaign` — solo e cooperativo sem mestre humano)
No Modo História, não há mestre ouvindo por voz, então a própria mesa 3D atua como diretor da cena:

1. **Onde aparece:** **apenas dentro da HUD de cenas jogáveis no tabuleiro 3D** (acampamento, aproximação de galeria, sala de cripta). **Nunca** nas telas de vídeo/prosa ou encerramento de capítulo sem tabuleiro.
2. **Estímulo real, sem spoiler:** enquanto o grupo está posicionado na mesa 3D (ajustando formação/vigia ou examinando o cenário), o diretor dispara o estalo de galho ou o vulto translúcido no cenário 3D — **sem caixa de texto anunciando o estímulo** no modo padrão.
3. **Reação do jogador:**
   - Se o jogador **não clicar** em `"Percebi algo!"` dentro da janela da cena (ex.: 20–30 s), **nada acontece** e nenhum teste é rolado. A aventura continua normalmente (pistas essenciais da história nunca ficam bloqueadas por um sinal perdido).
   - Se clicar em `"Percebi algo!"` **sem sinal ativo**, feedback discreto e neutro (*"Nada fora do comum se destacou."*) com cooldown leve anti-spam (`1,5 s`), sem rolar dado nem vazar segredos.
   - Se clicar **com sinal ativo**, abre confirmação rápida do estímulo (ex.: escolher o que notou — *Estalo de galho / Vulto passando / Som metálico / Vento* — ou clicar na direção no mapa). Confirmado o estímulo, o jogador rola **Ouvir/Observar** com o herói elegível na cena (quem está em `watch`/`awake`, aplicando bônus real de `summarizeBuild` e penalidade se aplicável).
4. **Exploração voluntária continua existindo — mas na mesa:** objetos explicitamente visíveis ou citados pela narrativa (inscrição, porta trancada, guarda com quem conversar/Blefar, marcas na carroça) são clicáveis **no próprio cenário 3D** (com lista textual equivalente no painel **Explorar** da HUD para teclado/mobile).

---

## 6. Acessibilidade sem quebrar a imersão

O erro da v1 foi forçar um texto-spoiler para **todos** os jogadores o tempo todo. Na v2, acessibilidade é **preferência pessoal opt-in** (desligada por padrão):

- **Sem acessibilidade ligada (padrão de mesa):** experiência sensorial pura — o jogador realmente precisa ouvir o estalo ou ver o vulto de baixa opacidade passar no 3D.
- **Legendas ambientais (opt-in — para quem joga sem áudio / deficiência auditiva):** um ticker discreto na borda da mesa descreve sons do ambiente **misturando ruídos normais de atmosfera com o estímulo real** (ex.: *"a fogueira estala suavemente"*, *"vento agita as copas"*, *"um galho seco estala ao norte"*), com a mesma tipografia e sem destaque/ícone de segredo. Assim, quem joga sem som ainda precisa prestar atenção, sem perder o direito à mecânica.
- **Modo assistido visual / leitor de tela (opt-in — para baixa visão ou movimento reduzido):** substitui o vulto translúcido em movimento por descrição acessível equivalente no `aria-live` da cena e permite confirmação sem depender de acuidade visual ou velocidade de clique.
- No **Modo Mestre**, o painel do GM indica discretamente se algum jogador usa legendas ambientais/modo assistido para que o mestre possa calibrar sua narração com justiça.

---

## 7. Contratos técnicos, render 3D e segurança

### 7.1 Novos tipos de domínio (`lib/tabletop/scene-types.ts` ou evolução de `lib/campaign/exploration/types.ts`)

```ts
export type HeroSceneStance = "watch" | "awake" | "sleeping";

export type CueKind = "sound" | "silhouette_pass" | "prop_twitch" | "glint" | "mixed";

export type CueAudience =
  | { kind: "watch_only" }
  | { kind: "awake_only" }
  | { kind: "all" }
  | { kind: "specific_heroes"; heroIds: string[] }
  | { kind: "within_radius"; radiusCells: number; requireLos?: boolean };

export interface TableHeroPlacement {
  heroId: string;
  position: { x: number; y: number };
  facing: number; // radianos
  stance: HeroSceneStance;
}

/** Definição autoritativa (catálogo ou banco do mestre — nunca enviada inteira ao jogador). */
export interface SceneCueSpec {
  id: string;
  version: 1;
  labelInternal: string; // apenas GM / catálogo
  kind: CueKind;
  soundId?: "twig-snap" | "wood-creak" | "metal-clink" | "footsteps-leaves";
  visual?: {
    effect: "silhouette_pass" | "bush_rustle" | "chest_twitch" | "rune_glint";
    from: { x: number; y: number };
    to?: { x: number; y: number };
    opacity?: number; // ex.: 0.12–0.22 para vulto
    durationMs: number; // ex.: 1400–2200
    silhouettePreset?: "small" | "medium" | "quadruped";
  };
  origin: { x: number; y: number };
  audience: CueAudience;
  eligibleSkills: ("listen" | "spot" | "search")[];
  checkSpec?: {
    kind: "dc";
    base: number;
    applyDistancePenalty?: boolean;
    applySleepingPenalty?: boolean; // -10 SRD 3.5 em Ouvir
  } | {
    kind: "opposed";
    hiddenUnitId: string; // resolvido server-side contra hide / move-silently
  };
  noticeWindowMs: number;
  autoRequestCheckOnConfirm?: boolean; // Modo História = true; Modo Mestre = opcional (padrão false: GM decide)
  accessibleAmbientText: string; // usado apenas com legendas ambientais/acessibilidade opt-in
}

/** Payload público efêmero enviado via SSE apenas aos clientes elegíveis. */
export interface EphemeralCueBroadcast {
  cueOccurrenceId: string;
  firedAt: number;
  kind: CueKind;
  soundId?: SceneCueSpec["soundId"];
  visual?: SceneCueSpec["visual"];
  origin: { x: number; y: number };
  /** Preenchido apenas se o viewer tiver acessibilidade opt-in ativa. */
  accessibleAmbientText?: string;
}
```

### 7.2 Renderização 3D (`lib/minis/board-scene.ts` + `lib/minis/fx/perception-cues.ts`)
- **Modo Cena no `BoardScene`:**
  - Aceita um modo `sceneMode: "combat" | "exploration"` (ou adapter leve `TableSceneProps` sobre `BoardScene`), ocultando barras de turno/iniciativa quando em `"exploration"`, exibindo marcador suave de postura (`watch` / `sleeping`) e permitindo arrastar/clicar células válidas para formar o grupo.
  - Iluminação noturna de acampamento (luz quente pontual tremulante na fogueira central + ambiente azulado escuro nas bordas da mata), aproveitando o pipeline Three.js já existente.
- **Vulto de baixa opacidade (`silhouette_pass`):**
  - Malha/silhueta simples escura (`THREE.MeshBasicMaterial` ou `MeshStandardMaterial` escuro, `transparent: true`, `depthWrite: false`, `opacity` com curva suave `0 → targetOpacity → 0`, ex. pico `0.16`) percorrendo a trajetória `from → to` fora da área iluminada da fogueira.
  - Descartado completamente da cena Three.js ao término (`disposeObject`); nunca entra em `combat.combatants`, nunca ganha anel de seleção, hover ou `TokenScreenRect`.
- **Áudio de estímulos (`lib/audio/scene-cues.ts`):**
  - Pré-carrega efeitos curtos reais em `public/audio/cues/` (ou síntese WebAudio realista de estalo seco/rangido como fallback) usando `StereoPannerNode` calculado pela projeção da célula `origin` na câmera atual.
  - Se o navegador bloquear autoplay antes de interação, respeita silenciosamente sem erro (na entrada da cena o jogador já interagiu com a tela/formação, liberando o `AudioContext`).

### 7.3 Segurança, sigilo e rede (alinhado a `modo-campanha-mestre.md` e `testes-resistencias-e-opostos.md`)
- **Allowlist rigorosa na projeção:** o DTO público do jogador na cena nunca contém `hiddenUnits`, `labelInternal`, `checkSpec.base`, `correctOptionId` nem lista de cues preparados pelo mestre.
- **Entrega efêmera sem catch-up replay:** `EphemeralCueBroadcast` tem TTL curto (ex.: `5 s` para reprodução visual/sonora); se o cliente reconectar ou der F5 depois disso, o vulto ou som **não toca novamente**.
- **Declaração idempotente e auditada:** cada clique em `"Percebi algo!"` grava no servidor/save apenas `{ cueOccurrenceId?, participantId, heroId, declaredAt, clickedCell?, guessedStimulus? }`. Sem cue ativo dentro da janela, retorna resposta neutra sem vazar se há inimigos ocultos no mapa.
- **Rolagem autoritativa:** quando o mestre clica em *Pedir teste* (ou o Modo História autoriza após confirmação), a resolução passa pelo contrato `CheckRequest` / `CheckOutcome` de [testes-resistencias-e-opostos.md](./testes-resistencias-e-opostos.md), com `summarizeBuild` real, modificadores transparentes (ex.: `Ouvir +6`, ou `-10 Dormindo`), seed determinística e log único sem reroll por refresh.

---

## 8. Fases de entrega

### Fase 0 — Limpeza imediata no `/campaign` atual (pequena, sem risco)
- Remover o botão `"Percebi algo!"`, checkboxes de sinal e barra de percepção das telas **sem tabuleiro 3D** (`StoryVideoPlayer`, cenas de prosa pura e `chapter_complete`).
- Preservar intactos o diário de exploração, o parser de save V1 e as ações voluntárias legítimas onde já agregam valor (ex.: abordagem social na ronda opcional do Cap. 3 `copper-ronda`).
- Resultado imediato: acaba a sensação de "botão que nunca faz nada" nas telas de vídeo/texto.

### Fase 1 — Prova vertical: Acampamento na Mesa 3D (Modo História / Sandbox)
- Adicionar suporte a **Modo Cena / Formação** no `BoardScene` + `ArenaBoard3D` (posicionar heróis no mapa 3D fora de combate, definir quem está em `watch` vs. `sleeping` perto da fogueira).
- Criar preset de cenário 3D **Acampamento na Clareira** (fogueira com luz quente, troncos/tendas, orla de árvores escura ao redor).
- Criar `lib/minis/fx/perception-cues.ts` e `lib/audio/scene-cues.ts` com os dois estímulos-piloto:
  1. **Estalo de galho quebrado** (som real direcional, sem banner).
  2. **Vulto de baixa opacidade** passando entre as árvores na borda da cena 3D.
- Colocar botão neutro **"Percebi algo!"** na HUD da mesa 3D (só durante cena ativa), ligado à postura do herói (`watch` / `awake`) e ao teste real de **Ouvir / Observar**.
- Implementar transição contínua **Formação do Acampamento → Combate no mesmo mapa** (preservando posições reais dos heróis e deixando `prone` quem não foi acordado).
- Incluir um modo de teste/prévia rápido (ou cena jogável no piloto) para validar o ritmo, opacidade do vulto e volume do estalo diretamente no navegador.

### Fase 2 — Integração nativa no Modo Mestre (`/mesa`)
- Integrar com o domínio `gm_session` / `gm_scene` de [modo-campanha-mestre.md](./modo-campanha-mestre.md):
  - Preparação de cena de exploração/acampamento (formação inicial, pontos de vigia, gatilhos preparados).
  - **Painel de Estímulos do Mestre:** 1 clique para disparar *Estalo de galho*, *Vulto de baixa opacidade* (escolhendo origem/trajeto e opacidade) ou *Micro-movimento de prop*, escolhendo audiência (`watch_only`, `awake_only`, jogador específico).
  - **Fluxo de reação ao vivo:**
    - Silêncio → nada acontece.
    - Jogador fala na voz/chat → mestre dispara **Pedir Ouvir / Observar (herói)** em 1 clique.
    - Jogador clica em **"Percebi algo!"** → notificação privada ao GM com tempo decorrido e opção de pedir teste.
  - Projeção estrita por jogador no SSE (quem dorme não recebe vulto/som filtrado).

### Fase 3 — Profundidade D&D 3.5 e migração de cenas de Valdória
- **Rodada surpresa SRD 3.5** versionada em `lib/rules/combat/engine.ts` para emboscadas não percebidas na formação.
- **Testes opostos reais** (`Ouvir` vs. `Furtividade`, `Observar` vs. `Esconder-se`) usando bônus SRD das criaturas escondidas e modificador de distância (`−1` por 3 m / 2 células).
- **Objetos clicáveis na mesa 3D** para exploração voluntária (carroça, inscrição da cripta, baú/Mímico no Cap. 4 com tremor sutil antes da revelação) e **legendas ambientais opt-in** para acessibilidade.

---

## 9. Critérios de aceite da v2

| Cenário | Comportamento obrigatório |
|---|---|
| Tela de vídeo/prosa sem tabuleiro | Não exibe `"Percebi algo!"` solto nem mensagem de erro/vazio ao clicar. |
| Acampamento com Kael de guarda e 3 dormindo | Heróis aparecem em formação real no mapa 3D (fogueira + orla da mata), com postura `watch` e `sleeping` visíveis e persistidas. |
| Mestre/cena dispara **Estalo de galho** e jogador fica quieto | Som toca para audiência elegível; nenhum texto entrega o segredo; **nenhum teste é rolado**; cena segue normalmente. |
| Mestre/cena dispara **Vulto de baixa opacidade** e jogador não vê | Silhueta translúcida cruza o 3D uma única vez (`~1,5 s`), some e é descartada; **não aparece no DOM/combatants**; F5 não dá replay; sem clique/fala do jogador, **não há teste**. |
| Jogador reage ("ouvi um barulho!" / clica `"Percebi algo!"`) | No Modo Mestre, GM recebe aviso ou pede teste direto; no Modo História, confirma o estímulo e rola `Ouvir`/`Observar` com bônus real de `summarizeBuild` (e `−10` se dormindo). |
| Sucesso no teste do vigia | Revela pista/direção (ou unidade autorizada pelo GM) e permite **Alertar o grupo**, acordando aliados e liberando ajuste de formação antes da iniciativa. |
| Falha no teste do vigia | Não entrega a criatura oculta; feedback neutro (*"nada conclusivo na escuridão"*); jogador ainda pode escolher acordar o grupo por roleplay. |
| Emboscada sem aviso | Combate inicia **no mesmo mapa 3D**, mantendo as posições exatas da formação; heróis dormindo começam `prone`. |
| Sigilo online (`/mesa`) | Jogador com herói `sleeping` não recebe `EphemeralCueBroadcast` de estímulo `watch_only` no SSE nem consegue inspecionar inimigos ocultos no payload. |
| Acessibilidade (opt-in) | Com *Legendas ambientais* ou *Modo assistido* ativados nas preferências pessoais, jogador sem som ou com baixa visão recebe estímulo equivalente sem quebrar o sigilo dos demais. |
