# Dragão vermelho para comparação no bestiário

Em `/monsters`, abra a ficha de um dragão vermelho e escolha **Codex** acima da miniatura para testar as animações. Selecione **Neon** para voltar ao padrão ou **Comparar** para ver as duas versões juntas. À esquerda fica o modelo padrão da arena. À direita fica esta alternativa. As duas cenas usam a mesma câmera, iluminação, grade, base e altura de referência. O seletor de idade na comparação não altera a ficha da arena.

- [Modelo com malha, cores, esqueleto e animações](./dragao-vermelho.glb)
- [Vídeo de demonstração](./previa.mp4)
- [Comparação do adulto](./comparacao.png)

## Escala

As 12 fichas de dragões vermelhos vivos usam o mesmo modelo. A comparação lê `sizeSpec` e a escala do token padrão em `miniSpec`. O espaço ocupado corresponde à grade da ficha. As pontas das asas, a cauda e os efeitos de ataque podem se projetar além da base. A base é desenhada pelo visualizador.

| Idade | Tamanho | Casas |
| --- | --- | --- |
| Filhote | Médio | 1×1 |
| Muito jovem, jovem e juvenil | Grande | 2×2 |
| Jovem adulto, adulto e adulto maduro | Enorme | 3×3 |
| Velho, muito velho, ancião e wyrm | Imenso | 4×4 |
| Grande wyrm | Colossal | 6×6 |

## Construção e animações

A malha facetada tem 9.516 triângulos e 25 articulações. A frente aponta para +Z, com +Y para cima. As patas, a mandíbula, as duas partes de cada asa e os sete segmentos da cauda são animados separadamente. A raiz permanece fixa. O gesto de sopro está embutido no GLB. O efeito visual parte de `Spell_Origin` aos 650 ms.

O desenho segue as proporções e a linguagem visual de KayKit Adventurers 2.0. O gerador lê os tempos e as curvas de quadril de KayKit Character Animations 1.1, Rig Large, e adapta os movimentos ao corpo quadrúpede. Os dois kits são de Kay Lousberg e foram distribuídos sob [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Movimento | Clipe |
| --- | --- |
| Repouso e alerta | `Idle_A`, `Idle_B` |
| Caminhada e corrida | `Walking_A`, `Running_A` |
| Mordida, garra e cauda | `Dragon_Bite`, `Dragon_Claw`, `Dragon_Tail_Slap` |
| Sopro de fogo | `Dragon_Breath` |
| Dano, esquiva e queda | `Hit_A`, `Dodge_Backward`, `Death_A` |

A comparação sincroniza a fração percorrida de cada clipe pela duração do mais longo do par. O GLB mantém as durações originais da versão Codex.

## Regeneração

Na raiz do aplicativo, execute `pnpm exec tsx assets/dragao-codex/build.ts`. O gerador atualiza o GLB desta pasta e sua cópia pública em `public/minis/tokens/monsters/dragao-codex.glb`. O modelo padrão da arena tem outro arquivo.

Execute `pnpm exec vitest run assets/dragao-codex/dragon.test.ts` para verificar os clipes, a cópia pública, o apoio no chão e a escala das patas nas 12 fichas.

## Catálogo unificado

Codex é o único dragão ativo no bestiário e na arena. O original vermelho continua byte a byte.
`python3 assets/dragao-codex/recolor.py` gera nove GLBs das famílias cromáticas e metálicas SRD, substituindo apenas as cores de pele/asa selecionadas no atributo COLOR_0; preserva anatomia, clipes, osso, olhos, garras e chifres. As 12 idades de cada família mantêm ficha e tamanho já cadastrados. Force/Prismatic não são mapeados. O Bestiário usa o elemento e o formato de cada família. Negro e cobre projetam ácido em linha, azul e bronze projetam eletricidade em linha, latão projeta fogo em linha, verde expele gás corrosivo em cone, branco e prateado expelem frio em cone e vermelho e dourado expelem fogo em cone. Os cinco metálicos também permitem inspecionar o segundo sopro gasoso. A distância da prévia é ilustrativa. A disponibilidade do ataque, a área e o dano dependem exclusivamente do motor.
Os protótipos de Neon e Opus permanecem guardados, mas aliases legados resolvem o Codex e não aparecem na rota de monstros.
