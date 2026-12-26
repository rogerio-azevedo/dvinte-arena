# Esqueleto da Vigília

Miniatura original do DVinte para a galeria e o arquivo funerário do capítulo 4. O modelo usa a Forja local para gerar malhas, materiais por vértice e articulações rígidas. KayKit Skeletons 1.1 Free, de Kay Lousberg (CC0), serviu de referência estética.

O identificador `human-warrior-skeleton` mantém o porte Médio, 1×1, com altura visual de 1,02 u. O escudo gira em torno da empunhadura esquerda, a mão direita leva a cimitarra e os olhos se apagam durante a queda.

| Clipe | Duração | Movimento |
| --- | --- | --- |
| Idle | 2 s | Observação e movimento da mandíbula |
| Walk | 1 s | Passada alternada sem deslocar a raiz |
| Attack | 1 s | Corte com cimitarra, contato em 420 ms |
| Claw | 1 s | Garra esquerda com escudo de lado, contato em 420 ms |
| Hit | 0,48 s | Recuo do tronco |
| Death | 1,22 s | Queda e extinção da luz dos olhos |

A ficha possui apenas a cimitarra. O clipe de garra continua disponível para inspeção. A arte não altera ações, atributos ou encontros.

## Reprodução

Execute na raiz do projeto para atualizar o GLB servido e sua entrada em `assets/monsters/batch5/SHA256SUMS`.

```sh
node --import tsx assets/monsters/batch5/scripts/vigilia.ts
node_modules/.bin/vitest run lib/minis/vigilia.test.ts lib/campaign/ch04.test.ts
```

O gerador anterior `build-esqueleto-da-vigilia.mjs` permanece como referência histórica.
