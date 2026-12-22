# Bestiário 3D · lote 2

Originais em `glbs/`, fontes editáveis em `scripts/` e metadados no `batch2-manifest.json`. A aplicação carrega cópias byte a byte em `public/minis/tokens/monsters/`. O manifesto preserva as medidas de arte; o jogo aplica o porte atual da ficha.

| Miniatura | ID SRD | Porte no jogo | Altura no jogo | Impacto |
|---|---|---|---|---|
| Gárgula | `gargoyle` | Médio, 1×1 | 1,06 u | 834 ms |
| Cubo Gelatinoso | `gelatinous-cube` | Enorme, 3×3 | 2,35 u | 678 ms |
| Gelatina Ocre | `ochre-jelly` | Grande, 2×2 | 0,78 u | 742 ms |

O cubo da arte foi concebido para Grande (2×2, 1,64 u) como no [SRD 3.5 base](https://www.d20srd.org/srd/monsters/ooze.htm). A ficha importada do jogo está Enorme (3×3). Esta integração escala o modelo de acordo com a ficha vigente, deixando colisão, alcance e dados de regras intactos. Uma correção de porte/ruleset é trabalho separado.

Frente +Z, repouso no chão. Cada GLB tem Idle, Walk, Attack, Hit, Death. Na gárgula, Walk anima o voo e Attack faz um mergulho com garras, sem elevação visual extra. Os dois oozes deformam a própria superfície e não deslocam permanentemente a raiz: a translação real pertence ao tabuleiro. A normalização e a câmera usam bounds da pose real somente para os dois modelos com superfície translúcida. A ordem das camadas é declarada no registro de miniaturas.

Da raiz do repositório: `node assets/monsters/batch2/scripts/build-batch2.mjs validate`. Sem argumento, o script regenera só os originais e o manifesto. Não publicar automaticamente uma regeneração: valide no visualizador, sincronize cópias públicas explicitamente e confira os hashes.

Geometrias, materiais, articulações e clipes originais para DVinte Arena. Direção visual inspirada em [KayKit Adventurers 2.0](https://kaylousberg.com/game-assets/characters-adventurers), de Kay Lousberg ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)); nenhuma malha, textura ou animação KayKit foi incorporada aos três GLBs.
