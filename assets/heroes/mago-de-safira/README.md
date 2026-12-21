# Heróis animados do DVinte Arena

## Mago de Safira

- `mago-de-safira.glb`: modelo com cajado, rig, materiais e os clipes `Idle_A`, `Walking_A`, `Spell_Cast`, `Hit_A` e `Death_A`. Frente do modelo: +Z; altura visual de referência no tabuleiro: 1,23 unidades, sem contar a base.
- `spell-projectile.ts.txt`: referência Three.js dos efeitos de carga, trajeto e impacto. O disparo é um objeto independente do GLB, para que o efeito encontre a posição real do alvo.

### Integrar o disparo

1. Vire o token para o alvo e toque `Spell_Cast` uma vez. A carga acompanha a posição mundial de `Spell_Origin`, na ponta do cajado.
2. No quadro 28 a 30 fps (0,933 s), leia a posição mundial de `Spell_Origin`. Essa é a origem do projétil. Mantenha-a fixa após a saída.
3. Anime o projétil e o rastro por 570 ms até a altura do tronco do alvo. Em caso de erro, desvie o ponto final para o lado do alvo e não faça o efeito de impacto.
4. No contato, reproduza o efeito de impacto, a reação e o dano **já calculado** pelo motor do jogo; o efeito visual não calcula acerto nem dano. Ao fim da animação, volte a `Idle_A` e descarte as geometrias, texturas e materiais do efeito.

Geometria, materiais e cajado originais do DVinte. Rig e clipes de base derivados de [KayKit Skeletons 1.1](https://kaylousberg.com/game-assets/characters-skeletons) e [KayKit Character Animations 1.1](https://kaylousberg.com/game-assets/character-animations), de Kay Lousberg, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). A conjuração foi adaptada para o cajado. O jogo não carrega os arquivos desta pasta automaticamente.

