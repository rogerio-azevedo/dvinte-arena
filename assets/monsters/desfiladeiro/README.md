# Desfiladeiro

O roteiro do capítulo VII reserva `valdoria-ch07-bats` ao Morcego Atroz e `valdoria-ch07-gargoyles` à Gárgula, com possíveis morcegos de apoio. Na base `dc6800a` os encontros ainda não estão implementados. Os dois IDs canônicos já resolvem a arte pelo registro público.

| Ficha | GLB | Casas | Altura e voo | Impacto |
| --- | --- | --- | --- | --- |
| dire-bat | morcego-atroz.glb | Grande 2×2 | 0,567 u + 0,48 u de elevação visual da mesa | Bite aos 550 ms |
| gargoyle | gargula.glb | Médio 1×1 | 1,06 u com voo embutido no clipe | Claw_L aos 834 ms |

Ambos têm Idle, Walk, Attack, Hit e Death. Walk anima o voo local. As asas da Gárgula se abrem em movimento e voltam a se fechar na queda. A ocupação lógica segue a ficha. O arquivo do morcego inclui na queda a compensação da altura de exibição aplicada pelo jogo. Para visualizar isoladamente, normalizar pela altura do registro e aplicar a elevação antes de tocar Death.

O Morcego Atroz do piloto (`45b8942`) ganhou nova malha e articulações de orelhas, mandíbula e asas, com membranas ligadas no pulso. A Gárgula do lote 2 (`80cf5b6`) preserva a hierarquia articulada e recebe novas feições, placas de ardósia, garras e poses. As superfícies de pedra são agrupadas por articulação. Geometria, materiais e clipes procedurais do DVinte, sem dependências de arte externa.

## Reconstrução e verificação

Da raiz do projeto, gere primeiro a Gárgula. O argumento gargula mantém os dois outros GLBs do lote 2 e executa a validação dos três. A segunda etapa gera o Morcego e sincroniza as cópias de distribuição, o manifesto e as somas de verificação.

```sh
node assets/monsters/batch2/scripts/build-batch2.mjs gargula
node --import tsx assets/monsters/desfiladeiro/build.ts
node assets/monsters/batch2/scripts/build-batch2.mjs validate
(cd assets/monsters/batch2/glbs && shasum -a 256 -c ../SHA256SUMS)
node_modules/.bin/vitest run lib/minis/desfiladeiro.test.ts lib/minis/batch2-token-render.test.ts lib/minis/monster-tokens.test.ts components/MonsterTokenPreview.test.tsx
```

O teste mede a posição dos marcadores de ataque nos GLBs reimportados com a normalização da mesa, a continuidade dos ciclos, a altura de voo e o contato da queda com o chão.
