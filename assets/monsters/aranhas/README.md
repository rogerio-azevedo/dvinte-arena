# Floresta Esquecida

A batedora do lote 1 (`c3f0fc1`) tinha abdômen violeta, olhos rubi e manchas âmbar. Seu original continua em `batch1/glbs`. A Predadora do lote 5 (`7ac127f`) já tinha cinemática inversa para as oito patas, quatro pares de espinhos e duas quelíceras independentes. A família atual deriva desse gerador do DVinte. O histórico identifica os lotes e as fontes, sem atribuição confiável de agente. Toda a geometria é procedural. Não há malhas ou texturas externas.

| Modelo em public/minis/tokens/monsters | Entrada da mesa | Casas | Altura | Mordida |
| --- | --- | --- | --- | --- |
| monstrous-spider-small.glb | `monstrous-spider-small` | 1×1 | 0,46 | 430 ms |
| aranha-gigante.glb | `monstrous-spider-medium` | 1×1 | 0,4797 | 460 ms |
| predadora-da-floresta.glb | `monstrous-spider-large` | 2×2 | 0,985 | 546 ms |
| tecela-das-raizes.glb | `tecela-das-raizes`, variante visual da Grande | 2×2 | 0,985 | 546 ms |

A Rastreadora Pequena do lote 36 (`30bd41c`) tem abdômen compacto, pintas claras e duas marcas rubras. A Tecelã usa uma coroa bifurcada, espinhos marfim, olhos turquesa e um bote com elevação das patas dianteiras e avanço mais longo. O ID de arte pode ser passado diretamente como miniId. A resolução por nome no capítulo VI é restrita à líder Grande do encontro final. A variante deixa a ficha original livre para as outras predadoras. A máscara de olhos e a coroa não conferem efeitos de jogo.

Os GLBs contêm Idle, Walk, Attack, Hit e Death. O movimento é local. Contact_L e Contact_R são marcadores nas presas. A passada alterna quatro apoios e a queda dobra as patas sob o abdômen. O quadro de contato é amostrado no tempo do registro mesmo quando não coincide com a cadência uniforme dos demais quadros.

Para reconstruir, execute na raiz com as dependências instaladas.

```sh
node assets/monsters/aranhas/build.mjs
shasum -a 256 -c assets/monsters/batch5/SHA256SUMS
node_modules/.bin/vitest run lib/minis/aranhas.test.ts lib/minis/monster-tokens.test.ts components/MonsterTokenPreview.test.tsx
```

O gerador grava os ativos públicos, o manifesto desta pasta com SHA-256 e os metadados da Predadora no lote 5 e da Rastreadora no lote 36. O manifesto do lote 1 descreve apenas a cópia histórica.

## Conferência com o capítulo VI em desenvolvimento

O encontro `valdoria-ch06-predator` cria a primeira inimiga como `monstrous-spider-large`, nome “A Tecelã das Raízes”. A mesa resolve a variante em `combatantVisualMiniId`. Os encontros scouts e rescue usam Pequenas e Médias. A Predadora verde permanece disponível na ficha Grande do bestiário.

Teste local em cópia isolada do capítulo em desenvolvimento, com fichas preservadas. Foram gerados 27 combates por `buildCampaignChapterCombat`, cruzando três encontros, níveis 1, 5 e 15 e grupos de 1, 4 e 6. Após serializar e restaurar, o seletor identificou 63 Rastreadoras, 24 Médias e 9 Tecelãs, todas do porte esperado. A prévia exercitou os quatro GLBs e a troca direta. A caminhada manual da campanha e os efeitos de área das habilidades ficam fora deste teste de arte.

## Aranhas monstruosas dos lotes 15 e 36

O gerador em `morphs.mjs` compartilha a articulação das oito patas, os pedipalpos e as quelíceras da Predadora. O código mantém o tamanho e a janela de contato de cada ficha. A Miúda ocupa meia casa na escala da ficha e uma célula lógica do tabuleiro.

| Porte | Espaço | Contato | Anatomia |
| --- | --- | --- | --- |
| Miúda | ½ casa | 410 ms | Olhos frontais grandes, abdômen compacto e cerdas |
| Enorme | 3×3 | 530 ms | Escamas de ardósia e marcas vermelhas |
| Imensa | 4×4 | 575 ms | Cristas curvas e ocelos verdes |
| Colossal | 6×6 | 620 ms | Ampulheta vermelha, espinhos laterais e fêmures largos |

Para reconstruir só essas quatro variantes e atualizar seus manifestos, execute na raiz do DVinte.

```sh
node --import tsx assets/monsters/aranhas/portes.mjs
node_modules/.bin/vitest run lib/minis/aranhas.test.ts lib/minis/bestiario-lote15.test.ts lib/minis/bestiario-lote36.test.ts
```
