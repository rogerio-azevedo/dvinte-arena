# Bestiário Global — Lote 02 (Felinos e Répteis Pré-históricos)

Dez miniaturas 3D próprias e autocontidas em GLB (malhas, cores por vértice RGB8, rig articulado e clipes `Idle`, `Walk`, `Attack`, `Hit` e `Death`), com eixo vertical `+Y` e frente `+Z`, pivô apoiado em `y = 0`.

| Modelo | ID canônico | Porte | ND | Altura | Ataque | Contato |
|---|---|---|---:|---:|---|---:|
| Guepardo | `cheetah` | Médio 1×1 | 2 | 0,72 | `bite` | 430 ms |
| Leopardo | `leopard` | Médio 1×1 | 2 | 0,78 | `bite` / `claw` | 455 ms |
| Leão | `lion` | Grande 2×2 | 3 | 1,18 | `claw` / `bite` | 495 ms |
| Tigre | `tiger` | Grande 2×2 | 4 | 1,24 | `claw` / `bite` | 505 ms |
| Leão atroz | `dire-lion` | Grande 2×2 | 5 | 1,42 | `claw` | 530 ms |
| Tigre atroz | `dire-tiger` | Grande 2×2 | 8 | 1,46 | `claw` | 540 ms |
| Tigre lendário | `legendary-tiger` | Grande 2×2 | 10 | 1,56 | `claw` | 550 ms |
| Deinonychus | `deinonychus` | Médio 1×1 | 3 | 0,92 | `talons` | 470 ms |
| Megaraptor | `megaraptor` | Grande 2×2 | 6 | 1,48 | `talons` | 540 ms |
| Elasmossauro | `elasmosaurus` | Enorme 3×3 | 7 | 1,78 | `bite` | 560 ms |

## Família dos felinos

Os sete felinos deste lote e a forma animal do homem-tigre (`weretiger-tiger-form`, lote 12) compartilham a construção em `feline.ts` e os movimentos de `motion.ts`. Orelhas, mandíbula, patas e cauda são articuladas. Na queda lateral a juba cede ao tocar o chão.

O clipe `Attack` representa o ataque principal. No guepardo e no leopardo, `Contact` acompanha a cabeça e a mandíbula fecha no impacto. Nos leões e tigres, o ponto acompanha a garra dianteira esquerda (`PawFL`). O contato ocorre na metade do clipe. O porte e a altura continuam definidos pelo registro de cada ficha.

## Reprodução dos dois lotes

```sh
node --import tsx assets/monsters/lote02/build.ts
node --import tsx assets/monsters/lote12/build.ts
```
