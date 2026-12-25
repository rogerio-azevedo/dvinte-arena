# Bestiário Global — Lote 04 (Fauna Terrestre, Marinha e Enxame)

Dez miniaturas 3D próprias e autocontidas em GLB (malhas, cores por vértice RGB8, rig articulado e clipes `Idle`, `Walk`, `Attack`, `Hit` e `Death`), com eixo vertical `+Y` e frente `+Z`, pivô apoiado em `y = 0`.

| Modelo | ID canônico | Porte | ND | Altura | Ataque | Contato |
|---|---|---|---:|---:|---|---:|
| Cobra constritora gigante | `constrictor-snake-giant` | Enorme 3×3 | 5 | 1,62 | `bite` | 530 ms |
| Símio | `ape` | Grande 2×2 | 2 | 1,44 | `claws` | 495 ms |
| Baleia de barbatana | `baleen-whale` | Imenso 4×4 | 6 | 1,56 | `tail-slap` | 590 ms |
| Enxame de morcegos | `bat-swarm` | Diminuto (< 1×1) | 2 | 0,64 | `attack` | 430 ms |
| Bisão | `bison` | Grande 2×2 | 2 | 1,38 | `gore` | 530 ms |
| Javali | `boar` | Médio 1×1 | 2 | 0,68 | `gore` | 455 ms |
| Cachalote | `cachalot-whale` | Imenso 4×4 | 7 | 1,66 | `bite` | 600 ms |
| Camelo | `camel` | Grande 2×2 | 1 | 1,54 | `bite` | 515 ms |
| Crocodilo | `crocodile` | Médio 1×1 | 2 | 0,48 | `bite` | 460 ms |
| Crocodilo gigante | `crocodile-giant` | Enorme 3×3 | 4 | 0,96 | `bite` | 540 ms |

## Reprodução

```sh
node --import tsx assets/monsters/lote04/build.ts
```
