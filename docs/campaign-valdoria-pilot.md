# Piloto do Modo História — O Último Sino de Valdória

Este documento descreve a entrega vertical do piloto jogável do **Modo História** e a integração dos **7 GLBs de monstros existentes** no worktree isolado (`feat/campaign-valdoria-pilot`), além do plano de conciliação limpa com a branch `main` (onde corre a trilha paralela de dragões/bestiário).

## Worktree e Isolamento

- **Worktree isolado**: `/Users/rogerio/Projetos/dvinte/dvinte-campaign-pilot`
- **Branch de trabalho**: `feat/campaign-valdoria-pilot` (criada a partir do `HEAD` `3a0f415`, sem commits)
- **Checkout original preservado**: `/Users/rogerio/Projetos/dvinte/dvinte` permaneceu 100% intocado, incluindo os GLBs originais em `assets/monsters/` e o trabalho paralelo dos dragões.
- **Arena intacta**: `MAX_STAGE = 8`, `lib/ai/encounter.ts`, `components/LocalArena.tsx`, `components/MultiplayerArena.tsx`, `proxy.ts`, `MONSTERS` (pool da arena) e schema do banco não foram modificados.

## Contrato de Mídia Pública

O código consome exclusivamente os caminhos públicos abaixo (`lib/campaign/valdoria.ts`):

| Papel | Caminho público | Origem provisória copiada no worktree |
| --- | --- | --- |
| Capa da campanha / pôster do prólogo | `/campaign/valedoria/cover.webp` | `assets/campaign/valedoria/cover.webp` |
| Pôster do Capítulo 1 | `/campaign/valedoria/ch01-poster.webp` | `assets/campaign/valedoria/ch01-poster.webp` |
| Vídeo do prólogo | `/campaign/valedoria/prologue.mp4` | `assets/campaign/valedoria/prologue-animatic.mp4` |
| Vídeo de introdução do Capítulo 1 | `/campaign/valedoria/ch01-intro.mp4` | `assets/campaign/valedoria/ch01-animatic.mp4` |

Para substituir pelas mídias finais produzidas por Buddy, basta trocar os quatro arquivos em `public/campaign/valedoria/` mantendo os nomes públicos acima.

## Lote Integrado dos 7 GLBs de Monstros

Os 7 arquivos GLB de `/Users/rogerio/Projetos/dvinte/dvinte/assets/monsters/` foram copiados sem alteração (SHA-256 idêntico) para `public/minis/tokens/monsters/` do worktree e registrados declarativamente em `lib/minis/monster-tokens.ts`:

| # | Token (`id`) | GLB servido | IDs mapeados (canônico / alias) | Porte & Altura alvo | Clipes reais inspecionados | Comportamento visual / cues |
|---|---|---|---|---|---|---|
| 1 | `lobo-cinzento` | `/minis/tokens/monsters/lobo.glb` | `wolf` | Médio 1×1 (`0,702 u`, quadrúpede) | `Idle`, `Walk`, `Attack`, `Hit`, `Death` | Mordida/bote com cue `380 ms`; sem drift de raiz |
| 2 | `goblin-sucateiro` | `/minis/tokens/monsters/goblin-sucateiro.glb` | `goblin-1st-level-warrior`, `goblin` | Pequeno 1×1 (`0,750 u`) | `Idle`, `Walk`, `Attack`, `Hit`, `Death` | Maça de espinhos (`460 ms`) e escudo. O encontro do Capataz usa a [variante Guarda](../assets/monsters/goblins/README.md) |
| 3 | `kobold-escama-de-cobre` | `/minis/tokens/monsters/kobold.glb` | `kobold-1st-level-warrior`, `kobold` | Pequeno 1×1 (`0,840 u`) | `Idle_A`, `Walking_A`, `Spear_Thrust`, `Hit_A`, `Death_A` | Estocada de lança (`640 ms`) |
| 4 | `orc-guerreiro` | `/minis/tokens/monsters/orc-guerreiro.glb` | `orc-1st-level-warrior`, `orc` | Médio 1×1 (`1,053 u`) | `Idle_A`, `Walking_A`, `Axe_Heavy_Chop`, `Hit_A`, `Death_A` | Quebra-Ferro; machado pesado (`720 ms`); distinto do arqueiro |
| 5 | `orc-arqueiro` | `/minis/tokens/monsters/orc-arqueiro.glb` | `orc-archer` *(ID dedicado)* | Médio 1×1 (`1,035 u`) | `Idle_A`, `Walking_A`, `Ranged_Bow_Draw`, `Ranged_Bow_Release`, `Hit_A`, `Death_A` | Olho-de-Breu; puxada → soltura + flecha real saindo do socket `Arco_de_osso` até o alvo |
| 6 | `morcego-atroz` | `/minis/tokens/monsters/morcego-atroz.glb` | `dire-bat` | Grande 2×2 (`0,567 u` altura, envergadura ~`1,97 u`, elevação `+0,48 u`) | `Idle`, `Walk`, `Attack`, `Hit`, `Death` | Voo visual separado da base no chão sem alterar colisão/regras; mergulho `550 ms`; aterrissa na morte |
| 7 | `ogro-racha-pedra` | `/minis/tokens/monsters/ogro-racha-pedra.glb` | `ogre` | Grande 2×2 (`1,755 u`, ≈ `1,67×` Orc) | `Idle_A`, `Walking_A`, `Club_Heavy_Smash`, `Hit_A`, `Death_A` | Racha-Pedra; golpe pesado de clava (`950 ms`) com micro-shake |

**Regras preservadas**:
- O modelo 3D não altera atributos, dano, alcance ou colisão de nenhuma ficha SRD.
- `orc-guerreiro` (`orc-1st-level-warrior`, `orc`) e `orc-arqueiro` (`orc-archer`, `orc-arqueiro`) nunca compartilham o mesmo ID.
- Monstros sem token próprio continuam usando `Skeleton_Minion.glb` (e falhas de carregamento fazem fallback seguro para o peão geométrico sem quebrar a cena).

## Como Conciliar Posteriormente com o Manifest da `main` (Dragões e Bestiário)

Para integrar este worktree com a trilha paralela de dragões/bestiário em `main` **sem sobrescrever nem destruir nenhum trabalho**:

1. **Registro de tokens (`lib/minis/monster-tokens.ts` + `lib/minis/kaykit.ts`)**:
   - Os 7 tokens da campanha vivem isolados em `lib/minis/monster-tokens.ts` (`CAMPAIGN_MONSTER_TOKENS`), com o tipo `MonsterToken` desenhado como superconjunto compatível do `MonsterToken` da `main` (mantendo `id`, `label`, `url`, `kind`, `scale`, `attack`, `attackClips`, `breathReleaseMs`, `breathVisual`, `monsterIds`).
   - Na conciliação, basta manter `redDragon`, `CODEX_DRAGON` e `OPUS_DRAGON` da `main` e concatenar:
     `export const MONSTER_TOKENS: MonsterToken[] = [redDragon, CODEX_DRAGON, OPUS_DRAGON, ...CAMPAIGN_MONSTER_TOKENS];`
2. **Manifest e tamanhos (`lib/minis/manifest.ts`)**:
   - A `main` introduz `SIZE_SPECS` (com `large.height = 1.5`, `baseRadius = 0.88`). Ao mesclar `manifest.ts`, preservar `SIZE_SPECS` da `main`, manter os campos opcionais `elevation` e `facingOffsetRad` em `MiniSpec` e ajustar `scale` dos tokens `large` da campanha proporcionalmente à nova `sizeScale("large")` (`1.5`) para manter as alturas visuais alvo (`ogro-racha-pedra`: `1.755 / 1.5 = 1.17`; `morcego-atroz`: `0.567 / 1.5 = 0.378`).
3. **Motor de animação (`lib/minis/figure.ts` e `lib/minis/board-scene.ts`)**:
   - Manter `playFireBreath` e `floatSpriteScale` da `main` junto com os recursos adicionados neste worktree: `isLoopingClip` (incluindo `"Walk"`), `playFirst` / `snapToEnd` (pose de morte preservada em reload), `elevation` (voo do morcego separado da base), `impactCueMs` (sincronização de mordida/mergulho/golpe pesado) e `Ranged_Bow_Draw` → `Ranged_Bow_Release` + `projectileSocket` (`Arco_de_osso`).
4. **Catálogo (`components/MonsterCatalog.tsx`)**:
   - A `main` tem sua própria UI expandida de bestiário (`MonsterCatalog.tsx` + `MonsterTokenPreview.tsx` + `DragonComparison.tsx`). Ao mesclar, preferir a estrutura de catálogo da `main` (que já lê `MONSTER_TOKENS` / `resolveMonsterToken`) e aproveitar ou aposentar `MonsterTokenShowcase.tsx` conforme a direção de UI escolhida para `/monsters`.
5. **Persistência e Capítulos 2–12**:
   - Todos os 12 capítulos de *O Último Sino de Valdória* permanecem declarados em `lib/campaign/valdoria.ts` (somente Cap. 1 jogável agora). Os modelos da fila de produção de Buddy (hobgoblin, carniçal, aranha, gárgula, cubo gelatinoso, geleia ocre, zumbi, espectro, sineiro corrompido, guardião de bronze, Guardião do Abismo) entram como novos itens em `lib/minis/monster-tokens.ts` à medida que forem entregues.
