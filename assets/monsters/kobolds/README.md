# Lanceiros das minas de cobre

Modelos originais do DVinte em GLB com malhas procedurais, cores por vértice e articulações rígidas. O gerador usa a Forja e o exportador local. A partir da raiz, execute

```sh
node --import tsx assets/monsters/kobolds/build.ts
node assets/monsters/batch3/scripts/validate-batch3.mjs
```

A geração grava os quatro GLBs públicos, a cópia do Guardião no lote 3, o manifesto desse lote e as somas de verificação do Guardião e do Contramestre. O arquivo histórico em `assets/monsters/kobold.glb` continua disponível para os geradores anteriores.

| Aparência | Arquivo | Altura alvo | Identificação na mesa |
| --- | --- | --- | --- |
| Escama de Cobre | `kobold.glb` | 0,84 u | Escamas de cobre e faixa verde |
| Elite | `kobold-elite.glb` | 0,84 u | Escamas escuras, crista dourada e flâmula violeta |
| Contramestre | `contramestre-kobold.glb` | 0,81 u | Faixa carmim, lanterna e lança de ferro |
| Guardião | `guardiao-kobold.glb` | 0,86 u | Elmo com penacho azul e chifres dourados |

Todas as versões usam a ficha Pequena de 1×1. O seletor visual reserva a Elite aos kobolds inimigos de Elite, Veteranos e Ancestrais do resgate de Tomé e das minas. Os líderes mantêm suas aparências próprias. O seletor atua na leitura da mesa e preserva os dados dos encontros e dos personagens salvos.

O comum e a Elite usam `Idle_A`, `Walking_A`, `Spear_Thrust`, `Hit_A` e `Death_A`. Os líderes usam `Idle`, `Walk`, `Attack`, `Hit` e `Death`. A mão direita controla a empunhadura. A ponta `Contact` atinge o alcance máximo em 640 ms. Os clipes mantêm a raiz fixa.
