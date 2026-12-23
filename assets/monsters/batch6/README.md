# Bestiário do DVinte · lote 6

Cinco criaturas ligadas aos IDs canônicos das fichas SRD. Os nomes de ambiente são rótulos de arte e não definem encontros. Cada arquivo em `public/minis/tokens/monsters` traz geometria, material, articulações e cinco clipes autocontidos. As cores são atributos dos vértices. A geometria de cada parte rígida é agrupada por articulação.

| Miniatura | ID | ND | Base | Altura em casas | Ataque | Contato |
|---|---|---:|---|---:|---|---:|
| Worg da Mata | worg | 2 | 1×1 | 0,78 | Bote com mordida | 420 ms |
| Ankheg dos Túneis | ankheg | 3 | 2×2 | 1,26 | Pinças e mordida | 510 ms |
| Grifo das Escarpas | griffon | 4 | 2×2 | 1,57 | Golpe de bico | 480 ms |
| Basilisco das Ruínas | basilisk | 5 | 1×1 | 0,61 | Mordida baixa | 440 ms |
| Mantícora do Desfiladeiro | manticore | 5 | 2×2 | 1,63 | Garra dianteira | 550 ms |

Idle e Walk são ciclos. Attack tem contato na metade do clipe, sincronizado por impactCueMs na cena. Hit reage ao dano e Death encerra na pose caída. O tabuleiro desloca a raiz. Os pés alternam a sustentação, e as asas e a cauda usam articulações próprias. O voo do Grifo e da Mantícora inclui partida e pouso em Walk. As áreas de ocupação usam a ficha, independentemente da silhueta. A ficha executável da Mantícora contém apenas garra. Os espinhos não lançam projéteis. Nenhuma habilidade especial foi adicionada.

## Reprodução

Na raiz da worktree, com as dependências do projeto instaladas, execute os comandos abaixo. O gerador lê o registro do lote em lib/minis/monster-tokens.ts. O manifesto inclui os hashes SHA-256, os tamanhos e as durações.

```sh
node --import tsx assets/monsters/batch6/build.ts
node_modules/.bin/vitest run lib/minis/batch6.test.ts lib/minis/monster-tokens.test.ts
```

Para a inspeção visual, abra /monsters, selecione a ficha na tabela e compare com o herói 1×1. Use o catálogo integrado para trocar de criatura, mover, atacar, reagir e cair.

## Créditos

Arte, malhas, materiais, rig e animações originais do projeto DVinte. KayKit Adventurers 2.0 e KayKit Character Animations 1.1 de Kay Lousberg, CC0 1.0, serviram como referências de estilo, cadência e escala. Os cinco modelos não incorporam malhas nem clipes desses pacotes. O gerador usa Three.js e GLTFExporter, sob licença MIT, e o exportador local do DVinte.
