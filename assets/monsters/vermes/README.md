# Titãs subterrâneos

Malhas procedurais originais do DVinte, sem base embutida. A coluna é composta de nove segmentos orientados pela tangente da curva e uma espira de dezoito segmentos. O marcador Contact acompanha a ponta de uma presa. A cabeça recua antes do avanço e o alcance máximo coincide com o tempo da ficha.

| Modelo | Casas | Mordida | Silhueta |
| --- | --- | --- | --- |
| Verme púrpura | 4×4 | 600 ms | Seis mandíbulas móveis e ferrão articulado |
| Verme do gelo | 3×3 | 560 ms | Oito placas móveis, cristais e presas laterais |
| Remorhaz | 3×3 | 565 ms | Mandíbula inferior, patas, gola e crista incandescente |

Os modelos preservam Idle, Walk, Attack, Hit e Death. Attack representa a mordida. O ferrão acompanha o corpo e a crista é visual. Não há efeitos de combate adicionais.

Execute na raiz para gerar apenas estes três GLBs e atualizar os manifestos dos lotes 09 e 10.

```sh
node --require tsx/cjs assets/monsters/vermes/build.ts
node_modules/.bin/vitest run lib/minis/vermes.test.ts lib/minis/bestiario-lote09.test.ts lib/minis/bestiario-lote10.test.ts
```
