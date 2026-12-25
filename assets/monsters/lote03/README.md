# Bestiário Global — Lote 03 (Dinossauros, Tubarões e Serpentes)

Dez miniaturas 3D próprias e autocontidas em GLB (malhas, cores por vértice RGB8, rig articulado e clipes `Idle`, `Walk`, `Attack`, `Hit` e `Death`), com eixo vertical `+Y` e frente `+Z`, pivô apoiado em `y = 0`.

| Modelo | ID canônico | Porte | ND | Altura | Ataque | Contato |
|---|---|---|---:|---:|---|---:|
| Tiranossauro | `tyrannosaurus` | Enorme 3×3 | 8 | 2,28 | `bite` | 580 ms |
| Tricerátops | `triceratops` | Enorme 3×3 | 9 | 1,72 | `gore` | 570 ms |
| Tubarão médio | `shark-medium` | Médio 1×1 | 1 | 0,54 | `bite` | 430 ms |
| Tubarão grande | `shark-large` | Grande 2×2 | 2 | 0,88 | `bite` | 475 ms |
| Tubarão enorme | `shark-huge` | Enorme 3×3 | 4 | 1,34 | `bite` | 530 ms |
| Tubarão atroz | `dire-shark` | Enorme 3×3 | 9 | 1,56 | `bite` | 560 ms |
| Víbora média | `snake-medium-viper` | Médio 1×1 | 1 | 0,62 | `bite` | 420 ms |
| Cobra constritora | `constrictor-snake` | Médio 1×1 | 2 | 0,66 | `bite` | 460 ms |
| Víbora grande | `snake-large-viper` | Grande 2×2 | 2 | 1,04 | `bite` | 480 ms |
| Víbora enorme | `snake-huge-viper` | Enorme 3×3 | 3 | 1,58 | `bite` | 530 ms |

## Reprodução

```sh
node --import tsx assets/monsters/lote03/build.ts
```
