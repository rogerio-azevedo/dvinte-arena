# Carniçal da cripta

Modelo original do DVinte gerado com a Forja e o exportador GLB do projeto. A cabeça, mandíbula, coluna, mãos, pés, trapos e corrente são articulados. O arquivo público `/minis/tokens/monsters/carnical.glb` atende à ficha `ghoul`, porte Médio 1×1 e altura visual de 0,96 u. O lote 1 mantém a versão anterior para referência.

| Ação | Clipe | Ponto de contato |
| --- | --- | --- |
| Garras da campanha ou garra direita da ficha | `Claw_Swipe` | `TipR` |
| Garra esquerda | `Ghoul_Left` | `TipL` |
| Mordida | `Ghoul_Bite` | `BiteTip` |

Os golpes duram 1,2 s e atingem o alcance máximo em 600 ms. A mandíbula abre durante a preparação da mordida e fecha no impacto. A campanha continua com a ação `claw`. A seleção dos outros clipes segue os IDs das ações naturais já disponíveis no bestiário. A arte não altera ataques, efeitos, deslocamento ou atributos.

Os demais clipes são `Idle_A`, `Walking_A`, `Hit_A` e `Death_A`. A raiz fica fixa. O teste verifica os pontos de contato e o apoio dos pés com o mesmo normalizador da mesa.

## Reprodução

Na raiz do projeto, execute

```sh
node --import tsx assets/monsters/carnical/build.ts
node_modules/.bin/vitest run lib/minis/carnical.test.ts lib/campaign/ch04.test.ts
```
