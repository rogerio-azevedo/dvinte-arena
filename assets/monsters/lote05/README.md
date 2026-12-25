# Bestiário Global — Lote 05 (Feras Atrozes, Elefante, Canídeos e Raia-manta)

Dez miniaturas 3D próprias e autocontidas em GLB (malhas, cores por vértice RGB8, rig articulado e clipes `Idle`, `Walk`, `Attack`, `Hit` e `Death`), com eixo vertical `+Y` e frente `+Z`, pivô apoiado em `y = 0`.

| Modelo | ID canônico | Porte | ND | Altura | Ataque | Contato |
|---|---|---|---:|---:|---|---:|
| Símio atroz | `dire-ape` | Grande 2×2 | 3 | 1,62 | `claw` | 520 ms |
| Texugo atroz | `dire-badger` | Médio 1×1 | 2 | 0,62 | `claw` | 445 ms |
| Javali atroz | `dire-boar` | Grande 2×2 | 4 | 1,24 | `gore` | 525 ms |
| Doninha atroz | `dire-weasel` | Médio 1×1 | 2 | 0,54 | `bite` | 415 ms |
| Carcaju atroz | `dire-wolverine` | Grande 2×2 | 4 | 1,06 | `claw` | 495 ms |
| Cão de montaria | `dog-riding` | Médio 1×1 | 1 | 0,78 | `bite` | 445 ms |
| Elefante | `elephant` | Enorme 3×3 | 7 | 2,18 | `gore` | 590 ms |
| Hiena | `hyena` | Médio 1×1 | 1 | 0,76 | `bite` | 440 ms |
| Lagarto monitor | `lizard-monitor` | Médio 1×1 | 2 | 0,52 | `bite` | 455 ms |
| Raia-manta | `manta-ray` | Grande 2×2 | 1 | 0,56 | `ram` | 480 ms |

## Reprodução

```sh
node --import tsx assets/monsters/lote05/build.ts
```
