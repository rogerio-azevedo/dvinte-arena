# Miniaturas animadas do DVinte Arena

Arquivos-fonte de distribuição em **GLB autocontido**: geometria, materiais, rig e clipes no mesmo arquivo. Esta pasta é um catálogo de assets; o jogo não os carrega automaticamente daqui.

| Monstro | Arquivo | Escala de referência | Clipes especiais |
| --- | --- | --- | --- |
| [Goblin Sucateiro (Batedor)](goblins/README.md) | `goblin-sucateiro.glb` | Pequeno, 1×1 | `Idle`, `Walk`, `Attack`, `Hit`, `Death` |
| Goblin Guarda | `goblin-guarda.glb` | Pequeno, 1×1 | `Idle`, `Walk`, `Attack`, `Hit`, `Death` |
| Hobgoblin Capataz | `hobgoblin-capataz.glb` | Médio, 1×1 | `Sword_Shield_Slash` |
| [Orc Batedor](orcs/README.md) | `orc-batedor.glb` | Médio, 1×1 | `Axe_Heavy_Chop` |
| [Orc da Guarda](orcs/README.md) | `orc-guarda.glb` | Médio, 1×1 | `Axe_Heavy_Chop` |
| [Quebra-Ferro](orcs/README.md) | `orc-guerreiro.glb` | Médio, 1×1 | `Axe_Heavy_Chop` |
| Olho-de-Breu | `orc-arqueiro.glb` | Médio, 1×1 | `Ranged_Bow_Draw`, `Ranged_Bow_Release` (corda animada) |
| Racha-Pedra | `ogro-racha-pedra.glb` | Grande, 2×2 | `Club_Heavy_Smash` |
| [Kobold de Elite](kobolds/README.md) | `kobold-elite.glb` | Pequeno, 1×1 | `Spear_Thrust` |
| [Kobold Escama de Cobre](kobolds/README.md) | `kobold.glb` | Pequeno, 1×1 | `Spear_Thrust` (lança) |
| Lobo Cinzento | `lobo.glb` | Médio, 1×1 | `Walk` quadrúpede, `Attack` (bote e mordida) |
| Morcego Atroz | `morcego-atroz.glb` | Grande, 2×2 | `Walk` com voo, `Attack` (mergulho e mordida) |

Os dois orcs e o ogro também incluem `Idle_A`, `Walking_A`, `Hit_A` e `Death_A`. Para a integração, manter o movimento de uma casa à outra no tabuleiro e usar os clipes animados sem deslocamento global. A flecha em voo é um efeito do tabuleiro, não parte do GLB do arqueiro.

Na comparação visual, normalizar o orc para **1,053** e o ogro para **1,755** unidades do tabuleiro (≈1,67×). A área 2×2 desta prévia não altera a lógica de colisão, alcance ou regras do jogo original.

O Kobold usa `Idle_A`, `Walking_A`, `Hit_A` e `Death_A` além da estocada. Lobo e morcego incluem `Idle`, `Walk`, `Attack`, `Hit` e `Death`; os movimentos não levam o token a outra casa sozinhos. No morcego, preservar na integração a separação entre a altura do modelo no voo e a base no chão.

## Crédito

Geometria, materiais e equipamentos destes monstros feitos para o DVinte. Rig e clipes de base derivados de [KayKit Skeletons 1.1](https://kaylousberg.com/game-assets/characters-skeletons) e [KayKit Character Animations 1.1](https://kaylousberg.com/game-assets/character-animations), por Kay Lousberg, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). O golpe pesado do orc e o do ogro foram adaptados para suas armas.

O kobold reaproveita o rig e clipes-base do KayKit com malha e equipamento originais. Lobo e Morcego Atroz têm malhas, articulações e animações originais.

## Lote 1 — três modelos adicionais

Ver [fontes, originais GLB, escala, clipes e créditos](batch1/README.md) e [manifesto](batch1/batch1-manifest.json). Hobgoblin, Carniçal e Aranha (Média/Grande) são registrados nas fichas SRD existentes, sem alteração de regras.

## Floresta Esquecida

[Aranhas do capítulo VI](aranhas/README.md) e [manifesto atual](aranhas/manifest.json). O lote 1 preserva a Aranha Gigante histórica.

## Família de lobos

Execute `node --import tsx assets/monsters/lobo/build.ts` na raiz para gerar as sete miniaturas públicas e a cópia de distribuição do Cinzento. O gerador também atualiza os manifestos dos lotes 11, 12 e 19 e o hash do Atroz no lote 5. As entradas individuais desses lotes usam a mesma fonte.

| Miniatura | Ficha ou seletor | Porte | Altura em casas | Mordida |
| --- | --- | --- | --- | --- |
| Cinzento | `wolf` | Médio 1×1 | 0,702 | 380 ms |
| Alfa da Estrada | `lobo-alfa` | Médio 1×1 | 0,87 | 380 ms |
| Lobisomem em forma de lobo | `werewolf-wolf-form` | Médio 1×1 | 0,78 | 435 ms |
| Esqueleto de lobo | `wolf-skeleton` | Médio 1×1 | 0,76 | 430 ms |
| Atroz | `dire-wolf` | Grande 2×2 | 1,14 | 512 ms |
| Invernal | `winter-wolf` | Grande 2×2 | 1,24 | 495 ms |
| Senhor lobisomem em forma de lobo atroz | `werewolf-lord-dire-wolf-form` | Grande 2×2 | 1,32 | 512 ms |

O Alfa usa a ficha do Cinzento com seleção exclusiva de campanha. O Senhor em forma atroz usa a cadência do Atroz e altura própria para destacar a silhueta. O gelo e as marcas luminosas são detalhes visuais. As formas humanas e híbridas continuam independentes.

A malha de cada variante é construída em `lobo/rig.ts`, com pelagem e adornos em `variants.ts` e ossos em `skeleton.ts`. A cabeça, a mandíbula, a cauda e as patas usam as mesmas articulações. As orelhas dos lobos vivos também são articuladas. O pivô `Root` permanece fixo nos cinco clipes. O marcador `Bite_Contact` acompanha o focinho. A origem dos tempos de contato é o registro do token. Os GLBs são autônomos e usam normais planas reconstruídas pelo leitor glTF para economizar vértices.
