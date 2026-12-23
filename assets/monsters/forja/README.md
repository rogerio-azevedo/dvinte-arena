# Construtos, golens e elementais

Oito miniaturas originais do DVinte. Geometria, articulações, materiais e animações foram criados em TypeScript com Three.js (MIT). A direção de arte e a escala usam como referência KayKit Adventurers 2.0 e KayKit Character Animations 1.1 de Kay Lousberg (CC0). Os arquivos GLB são autocontidos e usam cores por vértice e detalhes emissivos.

| Modelo | Fichas | Acento do golpe | Contato |
|---|---:|---|---:|
| Guardião de escudo | 1 | Escudada | 550 ms |
| Construto astral | 9 níveis | Golpe em suspensão | 400 ms |
| Golem de pedra | 2 | Martelo com os dois punhos | 710 ms |
| Golem de ferro | 1 | Soco de pistão | 650 ms |
| Elemental do fogo | 7 | Punho em brasa | 360 ms |
| Elemental da água | 7 | Braço de onda | 500 ms |
| Elemental do ar | 7 | Soco duplo | 340 ms |
| Elemental da terra | 7 | Punho de rocha | 660 ms |

A vitrine exibe o exemplar Grande (2×2). A ficha determina o porte, a base e a escala de cada variante no tabuleiro. As 41 fichas mantêm o ataque natural `slam`. Não há alteração de dano, alcance ou regras.

Os clipes `Idle` e `Walk` fecham em ciclo. `Attack` tem contato no meio da duração. `Hit` e `Death` reproduzem a reação ao dano e a queda. Raiz fixa, frente +Z e altura +Y.

Na raiz do projeto, com as dependências instaladas, gere os GLBs em `public/minis/tokens/monsters` e atualize o manifesto com os hashes.

```sh
node --import tsx assets/monsters/forja/build.ts
pnpm exec vitest run lib/minis/forja.test.ts lib/minis/monster-tokens.test.ts
```

Em `/monsters`, selecione uma ficha pelo nome para testar os cinco clipes em seu porte real.
