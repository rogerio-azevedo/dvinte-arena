# Bestiário 3D · lote 4

Três artes autorais dos capítulos finais de **O Último Sino de Valdória**, inspecionáveis por ID visual no Bestiário.

| Arte | ID visual | Capítulo | Porte sugerido para exposição | Cue |
|---|---|---:|---|---|
| Sineiro Corrompido | `sineiro-corrompido` | 11 | 1×1 · 1,18 u | 928 ms de **lançamento** · `Spell_Origin` |
| Guardião de Bronze | `guardiao-de-bronze` | 11 | 2×2 · 1,68 u | 1015 ms de contato |
| Guardião do Abismo | `guardiao-do-abismo` | 12 | 3×3 · 2,57 u | 1434 ms de contato/ressonância |

`artOnly: true` e `monsterIds: []` são intencionais. Entram no seletor de arte, não na tabela do SRD. Não há fichas, substituições de IDs, encontros, colisão, dano ou mecânicas de combate associados: os tamanhos apenas posicionam as artes no palco de inspeção. A onda já embutida na arte do Abismo não determina área nem alvo atingido.

O cetro do Sineiro leva um cristal glacial e o nó `Spell_Origin` acompanha o prop. A prévia usa o efeito arcano visual existente e lê esse ponto da cena em **928 ms**. A duração até o impacto é a do efeito de voo, independente do cue. Uma futura cena de campanha deverá definir as regras separadamente.

Os GLBs 2.0 não têm dependências de arquivos externos, têm cinco clipes Idle, Walk, Attack, Hit e Death, pivô com frente em +Z e pose de repouso apoiada em Y≈0. Os originais estão em `glbs/`; a aplicação usa cópias byte a byte em `public/minis/tokens/monsters/`. Veja `batch4-manifest.json` e `SHA256SUMS`.

Da raiz: `node assets/monsters/batch4/scripts/build-batch4.mjs validate`. Para regenerar, o gerador procura os pacotes KayKit locais no workspace pai ou em `KAYKIT_WORKSPACE`. Não copie automaticamente uma regeneração aos arquivos públicos sem validar e rever as poses.

**Créditos:** geometrias, materiais, efeitos, cetro e ataques criados para DVinte Arena. O Sineiro e o Guardião de Bronze usam hierarquia e bases de clipes de [KayKit Adventurers 2.0](https://kaylousberg.com/game-assets/characters-adventurers) e [KayKit Character Animations 1.1](https://kaylousberg.com/game-assets/character-animations), de Kay Lousberg ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)); nenhuma malha ou textura de terceiros nestes GLBs. O Guardião do Abismo tem rig e clipes originais.
