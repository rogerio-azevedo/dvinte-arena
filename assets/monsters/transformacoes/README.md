# Formas e companheiros em 3D

As três miniaturas usam o registro visual de `lib/minis/transformacoes.ts`. Para carregar um modelo, passe o `miniId` a `loadFigure`. Cada arquivo está em `public/minis/tokens/monsters/` e a URL pública segue o padrão `/minis/tokens/monsters/<miniId>.glb`.

| Uso | miniId | Ocupação | Altura em casas | Identificação |
| --- | --- | --- | --- | --- |
| Summit em forma de Fleshraker | `fleshraker` | Médio 1×1 | 0,88 | Verde jade, espinhos alaranjados e garras escuras |
| Companheiro Dino Sauro | `fleshraker-dino` | Médio 1×1 | 0,83 | Âmbar com listras claras, espinhos marfim e lenço azul |
| Troll das Cavernas | `cave-troll` | Grande 2×2 | 1,69 | Pele rochosa violeta, presas e braços pesados |

A forma de Summit é cerca de 6% maior que Dino. A diferença é visual e se aplica pelo registro, mantendo o mesmo rig e a mesma base de 1×1. As bases pertencem ao tabuleiro. O porte determina a ocupação mesmo quando a cauda ou as garras se projetam além do anel. O registro combina a escala do porte com o fator individual de altura. Evite reaplicar o fator ao resultado de `loadFigure`.

## Integração

Os seletores são apenas visuais (`artOnly: true`, `monsterIds: []`). A forma de Summit e o companheiro precisam de instâncias e identificadores de ator distintos. Eles compartilham hierarquia e trilhas idênticas, cada um com seu próprio mixer. Ao encerrar a transformação, restaure a miniatura anterior de Summit e mantenha a de Dino. O ID `troll` continua apontando para `troll-das-ruinas`.

O vínculo com a transformação e o companheiro fica no consumidor. O lote preserva fichas, campanha e regras. Não atribui ataques, alcance, veneno ou dano. A rota `/monsters` redireciona ao Compêndio e os seletores visuais por si só não criam fichas ali.

## Movimento e contatos

O eixo vertical é +Y e a frente é +Z. O pivô `Root` fica imóvel no chão, entre os pés. As peças rígidas articuladas dispensam skinning. `Pose` contém o giro e a queda. A coluna passa por `Hips`, `Spine`, `Neck`, `Skull` e `Jaw`. Os membros usam poses de cinemática inversa gravadas nas trilhas. A cauda tem oito segmentos. O tabuleiro controla o deslocamento.

Os dois modelos têm `Idle`, `Walk` e `Running` em ciclo, além de `Hit` e `Death`. Para selecionar um golpe, use `kaykitAttackClip(miniId, "natural", attackId)`. O ataque padrão é `Attack`. O instante de impacto é medido desde o início do clipe a velocidade normal.

| attackId | Clipe | Modelos | Ponto de contato |
| --- | --- | --- | --- |
| `claw-right` | `Attack` | Todos | `Claw_Contact0` |
| `claw-left` | `Claw_Left` | Todos | `Claw_Contact1` |
| `bite` | `Bite` | Todos | `Bite_Contact` |
| `tail` | `Tail` | Fleshrakers | `Tail_Contact` |
| `rake` | `Rake` | Fleshrakers | `Rake_Contact0` e `Rake_Contact1` nas patas traseiras |
| `rend` | `Rend` | Troll das Cavernas | Ambas as garras dianteiras |

Os Fleshrakers atingem o alvo aos 380 ms em golpes de 760 ms. O troll atinge aos 570 ms em golpes de 1.140 ms. Consulte `manifest.json` para durações, tamanhos e SHA-256.

## Reprodução e verificação

Na raiz do projeto com as dependências instaladas, execute

```sh
node --import tsx assets/monsters/transformacoes/build.ts
node_modules/.bin/vitest run --maxWorkers=2 --testTimeout=30000 lib/minis/transformacoes.test.ts lib/minis/monster-tokens.test.ts lib/minis/figure.test.ts components/MonsterTokenShowcase.test.tsx
```

O gerador sobrescreve os três GLBs e o manifesto. Duas gerações consecutivas produziram os mesmos hashes. Os testes carregam os arquivos e verificam escala, piso, pivô, contato, identificação e reprodução independente. Na validação em Chromium isolado, a vitrine do jogo carregou as três miniaturas junto ao cavaleiro de referência. Testamos a troca direta, ataque, caminhada, reação, queda e retorno ao repouso. A prévia avulsa também permite comparar as duas formas simultaneamente e acionar cada clipe.

## Créditos

Geometria, cores, articulações e animações originais do DVinte. O gerador usa a biblioteca de escultura do projeto e o exportador glTF do Three.js (MIT). KayKit Adventurers 2.0 e KayKit Character Animations 1.1 de Kay Lousberg (CC0) serviram de referência de proporções e ritmo. Os GLBs são autônomos e não incluem modelos, trilhas ou ilustrações de terceiros.
