# Bestiário Global — Lote 01 (Montarias e Ursos)

Dez miniaturas 3D próprias e autocontidas em GLB (malhas, cores por vértice RGB8, rig articulado e clipes `Idle`, `Walk`, `Attack`, `Hit` e `Death`), com eixo vertical `+Y` e frente `+Z`, pivô apoiado em `y = 0`.

| Modelo | ID canônico | Porte | ND | Altura | Ataque | Contato |
|---|---|---|---:|---:|---|---:|
| Cavalo leve | `horse-light` | Grande 2×2 | 1 | 1,38 | `hoof` | 510 ms |
| Cavalo pesado | `horse-heavy` | Grande 2×2 | 1 | 1,48 | `hoof` | 550 ms |
| Mula | `mule` | Grande 2×2 | 1 | 1,28 | `hoof` | 500 ms |
| Cavalo de guerra leve | `warhorse-light` | Grande 2×2 | 1 | 1,44 | `hoof` | 515 ms |
| Cavalo de guerra pesado | `warhorse-heavy` | Grande 2×2 | 2 | 1,56 | `hoof` | 560 ms |
| Urso negro | `bear-black` | Médio 1×1 | 2 | 0,78 | `claw` | 470 ms |
| Urso pardo | `bear-brown` | Grande 2×2 | 4 | 1,28 | `claw` | 520 ms |
| Urso polar | `bear-polar` | Grande 2×2 | 4 | 1,32 | `claw` | 525 ms |
| Urso atroz | `dire-bear` | Grande 2×2 | 7 | 1,48 | `claw` | 545 ms |
| Urso lendário | `legendary-bear` | Grande 2×2 | 9 | 1,58 | `claw` | 560 ms |

## Reprodução

Execute na raiz do projeto com as dependências instaladas:

```sh
node --import tsx assets/monsters/lote01/build.ts
```

## Notas

- Não altera fichas SRD, valores de ND, ataques ou status de suporte executável.
- Equídeos usam ataque de empinada e golpe de cascos dianteiros (`Attack`); ursos erguem-se sobre as patas traseiras para o golpe de garra (`Attack`) com abertura de mandíbula.
- `bear-polar` traz silhueta ártica (pescoço e focinho mais alongados, patas largas); nado específico de combate permanece limitado à ficha existente.
