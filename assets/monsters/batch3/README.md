# O Último Sino de Valdória · Bestiário III

Lote de arte isolado: quatro miniaturas com proporção de tabuleiro, sem alteração de regras do jogo. Todos os arquivos GLB funcionam sem texturas externas. 1 casa = 1 unidade. Todos atacam corpo a corpo; nunca substituem um ID existente ou são associados a uma ficha nova por este lote.

| Miniatura | Capítulo | Porte / base | Altura visual | Ataque / cue |
| --- | ---: | --- | ---: | --- |
| Guardião Kobold | 3 | Pequeno / 1×1 | 0,86 u | [Estocada de sílex, 640 ms](../kobolds/README.md) |
| Capitão Orc | 5 | Médio / 1×1 | 1,13 u | [Machadada pesada, 840 ms](../orcs/README.md) |
| Zumbi Humano | 10 | Médio / 1×1 | 0,94 u | Pancada de mão, 875 ms; passada arrastada e sem gore |
| Espectro | 10 | Médio / 1×1 | 1,00 u + 0,22 u de elevação | Toque incorpóreo, 770 ms; voo suave sem pernas visíveis |

Os clipes padronizados são `Idle`, `Walk`, `Attack`, `Hit` e `Death`. Os quadros de impacto indicam o instante visual para efeitos e reações; não introduzem dano, condição ou resultado de ataque. Nenhum clipe movimenta a raiz no plano do tabuleiro. O Espectro usa uma articulação de levitação local e elevação visual configurada separadamente, com a base sempre no chão. Sua referência de porte e locomoção vem da ficha local do SRD (`Spectre`, Médio, voo 80 ft perfeito); não há adaptação de alcance ou regras neste lote.

## Integração e validação

O bestiário em `/monsters` oferece inspeção direta de cada modelo, com os cinco clipes. Guardião e Capitão só entram no seletor de miniaturas: não criam ficha ou substituem os IDs Kobold e Orc. Zumbi e Espectro ligam-se exclusivamente a `human-commoner-zombie` e `spectre`, respectivamente. O alias legado `zombie` fica sem remapeamento adicional.

Os arquivos em `public/minis/tokens/monsters/` são cópias idênticas aos GLBs de referência desta pasta. A versão integrada calibra a posição vertical no clipe `Death` para o corpo pousar sobre a base, incluindo a descida do Espectro. Esse ajuste não cria deslocamento horizontal, regras ou dano.

Para atualizar apenas o capítulo X, execute `node assets/monsters/batch3/scripts/build-batch3.mjs --cidade`. Esse modo sincroniza os dois GLBs públicos, os hashes e o manifesto. Preserva as variantes do Guardião e do Capitão.

Para reconstruir o lote completo, execute na raiz do projeto

```sh
node assets/monsters/batch3/scripts/build-batch3.mjs
node --import tsx assets/monsters/kobolds/build.ts
node --import tsx assets/monsters/orcs/build.ts
node assets/monsters/batch3/scripts/validate-batch3.mjs
npm test
```

`batch3-manifest.json` documenta IDs, caminhos, tamanhos, clipes e cues.

## Fontes e créditos

Geometrias, materiais e acessórios próprios do DVinte. A montagem inicial usa o Kobold histórico e o Quebra-Ferro do DVinte. Os dois geradores de família atualizam o Guardião, o Capitão e as respectivas entradas do manifesto. Zumbi e Espectro usam o rig vazio de **KayKit Adventurers 2.0 Free**, animações derivadas de **KayKit Character Animations 1.1** e modelagem autoral. Ambos os pacotes de Kay Lousberg são CC0 1.0:

- https://kaylousberg.com/game-assets/characters-adventurers
- https://kaylousberg.com/game-assets/character-animations
- https://creativecommons.org/publicdomain/zero/1.0/

A geração sem argumentos lê os pacotes versionados em `public/minis` e não sobrescreve os modelos de origem nem os arquivos servidos pelo app.
