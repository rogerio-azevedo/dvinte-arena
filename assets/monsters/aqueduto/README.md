# Passagem inundada

As artes do lote 2 (`80cf5b6`) conservam os grupos, deformações de superfície e nomes de clipes usados pela mesa. Todos os materiais e objetos novos são procedurais. O roteiro prevê a Gelatina Ocre em `valdoria-ch09-ochre` e o Cubo em `valdoria-ch09-cube`. A composição e a ocupação do mapa dependem da implementação do capítulo.

| Ficha | Miniatura | Casas | Altura aproximada | Alcance | Contato |
| --- | --- | --- | --- | --- | --- |
| ochre-jelly | gelatina-ocre | Grande 2×2 | 0,78 u | 5 pés | 742 ms |
| gelatinous-cube | cubo-gelatinoso | Enorme 3×3 | 2,35 u | 10 pés | 678 ms |

O Cubo usa a ficha vigente do DVinte. A informação de porte no manifesto acompanha a ficha importada. A borda verde-clara, o fundo escuro e o equipamento em suspensão ajudam a perceber a profundidade. Espada e broquel são detritos visuais. A Gelatina tem contorno rasteiro, bolhas na crista e uma onda assimétrica. O pseudópode se estende apenas durante o ataque. Ambas preservam Idle, Walk, Attack, Hit e Death, sem translação acumulada.

Execute a partir da raiz. O argumento aqueduto regenera só os dois GLBs do capítulo IX. O construtor confere o lote 2, sincroniza as cópias de distribuição e escreve os manifestos e as somas SHA-256.

```sh
node assets/monsters/aqueduto/build.mjs
(cd assets/monsters/batch2/glbs && shasum -a 256 -c ../SHA256SUMS)
node_modules/.bin/vitest run lib/minis/aqueduto.test.ts lib/minis/batch2-token-render.test.ts lib/minis/monster-tokens.test.ts
```

A verificação de geometria usa as camadas transparentes do registro e as posições deformadas de cada vértice durante os clipes. As dimensões de repouso e deslocamento ficam dentro da largura e da profundidade de cada base.
