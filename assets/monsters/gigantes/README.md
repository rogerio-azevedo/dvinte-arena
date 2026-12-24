# Gigantes de Elathar

Os quatro IDs usavam o modelo genérico em `53f0d5e`. O catálogo `lib/minis/gigantes.ts` liga cada GLB à sua ficha original. Todos são Grandes, ocupam 2×2 casas e têm alcance de 10 pés. A altura visual em unidades de cena considera a silhueta completa, incluindo elmo e cabelo. A base é desenhada pela cena, sem disco no GLB.

| Ficha | ID | ND | Altura | Arma | Gesto e impacto |
| --- | --- | ---: | ---: | --- | --- |
| Gigante das colinas | `hill-giant` | 7 | 1,62 | `greatclub` | Pancada vertical com clava de carvalho, 660 ms |
| Gigante da pedra | `stone-giant` | 8 | 1,84 | `greatclub` | Varredura lateral com clava pétrea, 590 ms |
| Gigante do gelo | `frost-giant` | 9 | 1,87 | `greataxe` | Corte diagonal com machado de duas mãos, 620 ms |
| Gigante do fogo | `fire-giant` | 10 | 1,76 | `greatsword` | Corte ascendente de espada grande, 540 ms |

A ficha executável de cada gigante contém um único ataque corpo a corpo. Os modelos não possuem arremesso de rocha, projétil, origem de disparo ou efeito elemental. As variantes de licantropo e o jarl do gelo mantêm o mapeamento anterior.

## Construção e movimento

O tronco largo, a ombreira assimétrica e os dentes separam o gigante das colinas da silhueta esguia do gigante da pedra, com pele mineral e colar turquesa. O gigante do gelo usa peles, barba trançada e elmo com chifres. O gigante do fogo tem cabelo em mechas de cobre, barba ruiva e couraça em placas.

Cada GLB contém geometria facetada com cores de vértice e articulações locais. As duas mãos pertencem ao nó `Grip` da arma. O gerador resolve os cotovelos a partir das posições dos ombros e pulsos e calcula a flexão dos joelhos a partir dos pés. O ponto `Contact` registra a extremidade de impacto. `Idle` e `Walk` fecham o ciclo. `Attack` alcança a extensão máxima na metade do clipe, `Hit` recua e volta à guarda e `Death` termina de costas no chão. O nó `Root` permanece fixo.

## Reprodução

Na raiz do DVinte, com as dependências do lockfile instaladas, execute os comandos abaixo. A geração usa as primitivas de `assets/monsters/forja/sculpt.ts` e o exportador de `scripts/tokens/export.ts`. Os GLBs ficam em `public/minis/tokens/monsters/`. O arquivo `manifest.json` registra bytes, SHA-256, escala e durações em segundos.

```sh
node --import tsx assets/monsters/gigantes/build.ts
node_modules/.bin/vitest run --maxWorkers=2 --testTimeout=30000 lib/minis/gigantes.test.ts lib/minis/monster-tokens.test.ts lib/minis/kaykit.test.ts components/MonsterCatalog.test.tsx components/MonsterTokenShowcase.test.tsx
node_modules/.bin/vitest run --maxWorkers=2 --testTimeout=30000
node_modules/.bin/tsc --noEmit --incremental false
npm run lint
npm run build
```

## Créditos e licenças

Modelagem, articulações, movimentos e código originais do DVinte sob os termos do projeto. KayKit Adventurers 2.0 e KayKit Character Animations 1.1, de Kay Lousberg (CC0 1.0), serviram como referências de proporção, leitura e cadência. Os GLBs não incorporam malhas nem clipes dos pacotes. Three.js, GLTFExporter e BufferGeometryUtils usam a licença MIT.

## Validação

- Duas gerações reproduziram o mesmo manifesto e os mesmos hashes. Os testes carregam cada arquivo e conferem identidade, porte, arma, ausência de disparo, clipes, empunhadura, apoio e instante de impacto em 49 amostras por animação.
- Para revisar em `/monsters`, selecione as quatro fichas na ordem da tabela e volte à primeira. Compare os discos com o cavaleiro 1×1. Acione Parado, Andar, Ataque, Dano e Morte. Na vitrine integrada, use Atacar e confira o tempo de impacto correspondente.
- O Chromium de testes carregou os quatro GLBs no build local de produção com hashes idênticos ao manifesto. A troca direta até o gigante do fogo e de volta ao das colinas não requisitou o esqueleto genérico. A inspeção com cavaleiro, as cinco ações e os quatro tempos de impacto passaram. Nesta base do lote, o catálogo exibiu 682 fichas, 208 próprias, 474 genéricas e nenhuma sem modelo.
- Os quatro arquivos somam 2.938.592 bytes. Passaram os 53 testes focados e 1.181 na suíte completa. Onze testes de outros módulos foram pulados por dependerem de banco de QA. TypeScript e build passaram. O ESLint não encontrou problemas nos arquivos alterados e reportou 35 avisos externos ao lote, sem erros. A validação foi feita no bestiário local, sem partida de campanha, migração ou publicação.
