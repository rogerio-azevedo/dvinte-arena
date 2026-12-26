# Upgrade visual — Formas Selvagens do Druida (Codex Astra)

**Arquivado em 26/12/2026 — Lote de 76 formas integralmente auditado e incorporado à main: f045b4c (66 refeitas, 10 preservadas; 53 do Summit: 44 refeitas, 9 preservadas). Evidência [CSV e previews](../wildshape/audit.csv) permanece no caminho original para preservar o script verify.ts. Não confundir com expansão mecânica de transformação ou companion.** O restante é histórico da execução.
25/12/2026 · execução independente do hotfix do companion e do lote final do bestiário.
Objetivo: elevar qualidade visual de todas as formas selvagens disponíveis no motor, sem alterar regras, IDs, tamanhos, trocas de forma, animações ou o Dino independente.

## Inventário real
O resolvedor `listEligibleTransformationForms(actor, "wild-shape")` em lib/rules/transformation.ts retornou 53 formas no perfil Druida 8/Metamorfo de Guerra 5 (nível total 13), e 76 no Druida 20, sem filtro artificial. Todas foram marcadas unique, mas qualidade visual não equivale a cobertura. Usar essa função para reconstruir a lista na base atual; não usar todos os monstros animal indiscriminadamente. Priorizar formas do Summit e opções que o Rogério citou: urso polar, águia. Nenhuma mudança de fichas ou dados privados é necessária.

**Primeiro lote sugerido:** bear-polar, eagle, bear-brown, bear-black, dire-bear, dire-lion, tiger, dire-wolf, fleshraker, megaraptor (verifique se já são Codex premium; se sim, manter e antecipar próximas formas).
**53 Summit:** fleshraker, megaraptor, deinonychus, bear-brown, bear-polar, dire-wolf, dire-lion, tiger, wolf, bear-black, eagle, dire-boar, dire-ape, octopus-giant, rhinoceros, shark-large, bison, dire-wolverine, lion, warhorse-heavy, dire-bat, manta-ray, ape, camel, wolverine, warhorse-light, horse-light, horse-heavy, constrictor-snake, crocodile, dire-weasel, cheetah, boar, lizard-monitor, leopard, squid, mule, dire-badger, shark-medium, snake-large-viper, porpoise, donkey, dog-riding, hyena, octopus, pony, pony-war, snake-medium-viper, baboon, dog, dire-rat, badger, snake-small-viper.
**23 adicionais Druida20:** legendary-bear, tyrannosaurus, dire-shark, dire-tiger, triceratops, squid-giant, dire-bear, constrictor-snake-giant, elephant, elasmosaurus, shark-huge, orca, crocodile-giant, snake-huge-viper, owl, hawk, monkey, weasel, cat, lizard, raven, rat, snake-tiny-viper.
Este inventário representa as formas que o aplicativo expõe hoje, não uma declaração de implementação completa de toda a Forma Selvagem 3.5.

## Execução em lotes
1. Worktree dedicada em branch a partir de origin/main atualizado. Não tocar main, worktrees dos agentes, dados reais ou feature flags. Preservar assets Codex/Astra anteriores, identificar origem por git log e scripts/manifest. Audit com id, autor/origem, hash, qualidade antes→depois, decisão manter/refazer e preview.
2. Fazer 2 primeiros (urso polar e águia) assim que auditados; capturas realistas em pose, escala e iluminação iguais antes/depois. Se já premium, documentar a decisão e selecionar outras duas para comparação. Modelo com anatomia crível, proporções, silhueta, materiais trabalhados e animações naturais, sem look caixa/primitivos. Seguir qualidade dos upgrades Codex de lobos/felinos/goblins. Não reutilizar um corpo genérico indiscriminadamente, manter diferenciação visível por espécie/tamanho.
3. Continuar em lotes de até 10, commits separados, IDs e caminhos GLB existentes, materiais/rig/escala/origem de token estáveis, animações exigidas pelo runtime (idle, walk, attack, hit, death e outras quando aplicáveis), animação de voo da águia sem mudar regra de altitude. Validar mudança dinâmica, não trocar ataques/estatísticas, nenhuma mudança na mecânica. Fleshraker distinto de fleshraker-dino; preservar Dino próprio e original dos jogadores.
4. Verificar GLB magic, comprimento, carregamento, scale/bounds, animações, materiais e texturas, visual de frente/lado/3D em fundo similar ao jogo. Registrar qualidade e screenshots; nenhum asset já melhorado pelo Codex pode ser rebaixado. Verificar catálogos/manifest apenas se necessário, sem alterar itens/feats/spells. Executar testes de registro, transformation e build, testes visuais reais ou preview da metamorfose.
5. Entregar lote por lote em commits locais e previews; avisar Buddy para coordenar publicação serializada sem competir com companion/Pele de Árvore nem bestiário. Não push/deploy por conta própria. Encerrar apenas após auditoria das 76 (upgraded ou premium preservado) e confirmação de produção dos lotes aprovados.


## Execução local a partir de 030a005

O [inventário](../wildshape/audit.csv) registra o último commit de cada GLB na base, o autor Git e os hashes. A autoria Git é comum aos vários lotes. A identificação dos trabalhos anteriores considera também o histórico dos rigs. Os [modelos preservados](../wildshape/preserved.png) são os lobos 4221116, felinos 8e3984c, Fleshraker e8fb391 (crista, cauda e garras com ataques próprios) e o morcego atroz 45b8942, do piloto de Valdória, com membranas e mergulho específico. Dino Sauro fica fora do inventário.

### Lote A · seis modelos
[Polar e águia em três ângulos](../wildshape/first.png) e [outros quatro ursos](../wildshape/bears.png). Capturas do GLTFLoader em Idle no tempo zero. O par principal usa câmera fixa por espécie. A malha passou de peças facetadas para contornos contínuos de tronco e focinho, dedos e garras separados e asas com penas sobrepostas. Mantidos os cinco clipes, alturas e pontos de impacto. A águia tem defasagem nas pontas das asas. A queda dos ursos com chifres foi ajustada após o teste de altura. Testes Vitest dos lotes 01/34, registro e transformação passaram, incluindo as duas trocas e reversões via applyAction. Sem publicar.

- [Lote 02 · 3 modelos](../wildshape/02.png) — Diferencia as penas caudais e os traços dos raptores e refina o elasmossauro.

- [Lote 05 · 10 modelos](../wildshape/05.png) — Refina as feras atrozes, a musculatura dos canídeos, a raia e o elefante.

- [Lote 04 · 7 modelos](../wildshape/04.png) — Refaz as espiras da constritora gigante e os volumes de seis animais terrestres.

- [Lote 03 · 10 modelos](../wildshape/03.png) — Modela espiras contínuas, pele dos tubarões e perfis dos dinossauros.

- [Lote 06 · 7 modelos](../wildshape/06.png) — Aplica pigmentação aos cefalópodes e refina orca, rinoceronte e carcaju.

- [Lote 01 · 5 modelos](../wildshape/01.png) — Refina a musculatura das montarias e ajusta a proteção do cavalo de guerra.

- [Lote 34 · 8 modelos](../wildshape/34.png) — Detalha a plumagem do falcão e os volumes de sete animais pequenos.

- [Lote 35 · 9 modelos](../wildshape/35.png) — Diferencia asas de coruja e corvo, serpentes, pôneis e outros animais.

- [Lote 36 · 1 modelo](../wildshape/36.png) — Refina o corpo e as patas da doninha.

### Verificação local

O resolvedor e o CSV coincidiram por ID nos dois perfis. Das 53 formas do Summit, 44 receberam alterações e 9 foram mantidas. No conjunto de 76, os totais são 66 e 10. O Dino Sauro independente permaneceu idêntico à base. Os lotes foram separados em 7741581, d84586b, f6e5a51, 75302c9, 08ef8cc, e9a4b36, 389aea2, 6623461, 344f4f8 e 27cfc08, nessa ordem.

[Compare repouso, deslocamento e impacto](../wildshape/poses.png). As capturas usam o GLTFLoader e WebGL em Chrome isolado sobre grade, com iluminação fixa. O estilo continua estilizado. Os ursos e a águia receberam perfis desenhados por seção. Os outros lotes reaproveitam os esqueletos e proporções de cada espécie e refinam geometria e materiais por família. Há articulações visíveis e peças rígidas, especialmente arreios e armaduras. A coloração é por vértice, sem imagens de textura externas. Preservaram-se as regras e o registro. A lista da barra continua limitada às primeiras 24 opções pelo próprio componente.

Para repetir a auditoria, execute `node_modules/.bin/tsx assets/monsters/wildshape/verify.ts`. O script verifica os IDs, a escala registrada, os hashes, o cabeçalho e o comprimento de cada arquivo, os materiais, os cinco clipes básicos, os limites no meio de cada animação e a presença das prévias. Os geradores ficam nos diretórios de lote em `assets/monsters`. O lote 02 inclui também felinos protegidos. Para esta entrega a geração foi filtrada para os dois raptores e o elasmossauro.

Passaram 148 testes em 14 arquivos, incluindo os lotes 01 a 06 e 34 a 36, registro, KayKit, transformação e ActionBar. A barra real em jsdom disparou as ações no motor local. O urso polar no modo desktop e a águia no modo móvel trocaram o modelo e voltaram à forma natural. A verificação não incluiu uma partida conectada, a sessão real nem produção. A publicação e a validação em produção ficam com Buddy.

O build de produção local (`npm run build`), o TypeScript (`tsc --noEmit`), o ESLint nos arquivos alterados e a auditoria dos 76 GLBs passaram. O teste de regras foi repetido após completar o nível de conjurador da fixture de Druida 20 e passou nos 15 casos.

O build gerou 55/55 páginas e registrou mensagens BetterAuthError por ausência de BETTER_AUTH_SECRET na worktree isolada. Nenhum segredo foi copiado e a autenticação não foi validada. A comparação final com 030a005 confirmou que a lista dos 66 GLBs alterados corresponde exatamente aos IDs marcados como refeitos no CSV.
