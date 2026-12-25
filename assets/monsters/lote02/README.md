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
| Deinonychus | `deinonychus` | Grande 2×2 | 3 | 1,28 | `talons` | 470 ms |
| Megaraptor | `megaraptor` | Enorme 3×3 | 6 | 1,98 | `talons` | 540 ms |
| Elasmossauro | `elasmosaurus` | Enorme 3×3 | 7 | 1,78 | `bite` | 560 ms |

## Reprodução

```sh
node --import tsx assets/monsters/lote02/build.ts
```
