# Goblins do moinho de Valdória

Miniaturas originais do DVinte com geometria procedural, cores por vértice e articulações rígidas. O gerador utiliza as ferramentas locais da Forja e o exportador GLB do projeto. Para recriar os três arquivos em `public/minis/tokens/monsters`, execute na raiz do projeto

```sh
node --import tsx assets/monsters/goblins/build.ts
```

| Miniatura | Arquivo | Porte e altura | Arma e contato |
| --- | --- | --- | --- |
| Batedor | `goblin-sucateiro.glb` | Pequeno 1×1, 0,75 u | Maça de espinhos, 460 ms |
| Guarda | `goblin-guarda.glb` | Pequeno 1×1, 0,75 u | Maça de espinhos, 460 ms |
| Capataz | `hobgoblin-capataz.glb` | Médio 1×1, 1,14 u | Espada longa, 630 ms |

O Batedor é a aparência padrão da ficha de goblin. A mesa usa o Guarda para os goblins inimigos de `valdoria-ch02-capataz`, inclusive em encontros adaptativos. O Capataz conserva a ficha de hobgoblin. Para gerar a versão atual dele use este gerador. O original do lote 1 fica arquivado em `batch1`.

Os goblins usam `Idle`, `Walk`, `Attack`, `Hit` e `Death`. O Capataz mantém `Idle_A`, `Walking_A`, `Sword_Shield_Slash`, `Hit_A` e `Death_A`. A raiz fica fixa e a mesa controla o deslocamento. A arma segue a mão direita, o escudo segue a esquerda e o marcador `Contact` atinge o alcance máximo na metade do ataque.
