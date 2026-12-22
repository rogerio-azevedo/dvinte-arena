# Lobo Alfa da Estrada

Variante 3D original do Lobo Cinzento autoral do DVinte. Não contém malha, rig, animação nem textura de terceiros; KayKit é só referência de linguagem visual. A autoria e os termos do repositório se aplicam à variante e ao lobo de referência. O token original permanece inalterado.

O alfa tem juba facetada em duas camadas, crista alta, costeletas, peito largo, patas maiores e pelagem branca com sombra fria. Altura normalizada de 0,87 contra 0,702 do Lobo Cinzento (+24%). A silhueta do alfa parada cabe dentro de 1×1 em vários ângulos; durante a mordida, o focinho pode avançar localmente, sem mudar de casa. Marcha quadrúpede, recuo e queda usam o mesmo rig/animação base autoral.

- Arte/selector: `lobo-alfa`; GLB público: `/minis/tokens/monsters/lobo-alfa.glb`.
- Associação visual: somente a unidade nomeada Lobo Alfa da Estrada do encontro `valdoria-ch01-wolves`. Sem alteração à ficha SRD, plano, alcance, posição ou save `miniId: wolf`. Lobos comuns/adaptativos genéricos e Lobo Atroz continuam com as artes anteriores.
- Idle 2 s, Walk 0,94 s, Attack 0,93 s, Hit 0,45 s, Death 1,18 s. Contato aos 380 ms. Nenhum deslocamento acumulado.
- GLB: 447188 bytes; SHA-256 `06af03df65ad87098a445ad952f4d44b178d0117dadd7f25f5a8246c9c7b383f`.
- Reconstrução: `node assets/monsters/lobo-alfa/build.mjs` na raiz após instalar dependências; script valida com Three.js e grava um GLB local ao lado da fonte. Copie-o para `public/minis/tokens/monsters/lobo-alfa.glb` quando quiser empacotá-lo.
