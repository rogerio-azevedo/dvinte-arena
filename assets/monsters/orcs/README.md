# Orcs da Ponte dos Exilados

Os quatro modelos usam um rig próprio da família, geometria procedural e cores por vértice. A geração usa a Forja do DVinte e o exportador local. O arquivo histórico do Quebra-Ferro em `assets/monsters/orc-guerreiro.glb` continua disponível para reconstruir a versão inicial do lote 3.

| Papel | GLB em `public/minis/tokens/monsters` | Altura | Identificação |
| --- | --- | --- | --- |
| Batedor | `orc-batedor.glb` | 1,053 u | Faixa ocre, cabelo preso, couro, machado curto |
| Guerreiro | `orc-guerreiro.glb` | 1,053 u | Crista ruiva, pintura branca, ombreira com espinhos |
| Orc da Guarda | `orc-guarda.glb` | 1,053 u | Elmo de aço, placas com rebites e tabardo azul |
| Capitão | `capitao-orc.glb` | 1,13 u | Chifres, pele sobre os ombros, capa carmim e machado duplo |

Todos são Médios de 1×1. A mesa usa o Batedor no acampamento e na galeria. O bloqueio usa o Guerreiro e mantém a aparência de Batedor nos reforços que recebem esse nome na composição adaptativa. A escolta do Capitão usa o Orc da Guarda. O Capitão conserva seu identificador próprio. Os graus de dificuldade mantêm o visual do papel de cada orc. O arqueiro continua independente.

O capítulo 5 exibe Machado de Guerra para a ação interna `falchion` e Machado de Batalha para `battleaxe`. Os três primeiros modelos usam `Idle_A`, `Walking_A`, `Axe_Heavy_Chop`, `Hit_A` e `Death_A` com impacto em 720 ms. O Capitão mantém `Idle`, `Walk`, `Attack`, `Hit` e `Death` com impacto em 840 ms. O ponto `Contact` acompanha o gume e a raiz permanece fixa.

## Reprodução

Execute na raiz do projeto. O gerador atualiza os quatro arquivos públicos e sincroniza o GLB do Capitão, o manifesto e a soma de verificação do lote 3.

```sh
node --import tsx assets/monsters/orcs/build.ts
node assets/monsters/batch3/scripts/validate-batch3.mjs
node_modules/.bin/vitest run lib/minis/orcs.test.ts lib/minis/batch3-token-render.test.ts lib/campaign/ch05.test.ts
```
