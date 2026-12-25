# Miniaturas animadas do DVinte Arena

Arquivos-fonte de distribuição em **GLB autocontido**: geometria, materiais, rig e clipes no mesmo arquivo. Esta pasta é um catálogo de assets; o jogo não os carrega automaticamente daqui.

| Monstro | Arquivo | Escala de referência | Clipes especiais |
| --- | --- | --- | --- |
| Goblin Sucateiro | `goblin-sucateiro.glb` | Pequeno | `Idle`, `Walk`, `Attack`, `Hit` |
| Quebra-Ferro | `orc-guerreiro.glb` | Médio, 1×1 | `Axe_Heavy_Chop` |
| Olho-de-Breu | `orc-arqueiro.glb` | Médio, 1×1 | `Ranged_Bow_Draw`, `Ranged_Bow_Release` (corda animada) |
| Racha-Pedra | `ogro-racha-pedra.glb` | Grande, 2×2 | `Club_Heavy_Smash` |
| Kobold Escama de Cobre | `kobold.glb` | Pequeno, 1×1 | `Spear_Thrust` (lança) |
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

## Lobo cinzento

Execute `node --import tsx assets/monsters/lobo/build.ts` na raiz para gerar `assets/monsters/lobo.glb` e a cópia pública. A miniatura `lobo-cinzento` atende à ficha `wolf` e mantém altura de 0,702 unidade e base Média de 1×1. O Lobo Alfa e o Lobo Atroz usam outros arquivos.

A cabeça, mandíbula, orelhas, quatro segmentos da cauda e quatro patas têm articulações próprias. O marcador `Bite_Contact` indica o alcance da mordida. Em `Attack` a mandíbula abre até 296 ms e fecha aos 380 ms. O pivô `Root` permanece fixo durante os cinco clipes.
