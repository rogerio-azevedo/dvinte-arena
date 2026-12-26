# Predadora da Floresta — token 3D do DVinte

> Registro histórico. Para gerar e conferir as aranhas em uso, consulte a [família da Floresta Esquecida](../aranhas/README.md).

Arte procedural original de fantasia, inspirada na linguagem low-poly do bestiário anterior; sem copiar malha, textura ou rig de terceiros. Os termos de licenciamento do projeto DVinte aplicam-se ao modelo. A aranha Média anterior serve exclusivamente como referência visual e comparação, e permanece inalterada.

- ID de arte `predadora-da-floresta`; vínculo exclusivo à ficha canônica `monstrous-spider-large`, Grande 2×2. Não altera ficha, propriedades de combate ou saves.
- Altura visual recomendada 0,985 u (scale = 0.985/1.5), limite de projeção horizontal em Idle amostrado a cada 10° = 1,9967 u. O modelo pode ultrapassar temporariamente o contorno visual na mordida sem avançar sua célula lógica.
- Idle (2s), Walk (1,08s), Attack (1,24s), Hit (0,50s), Death (1,30s): cinco clipes autocontidos. Marcha alternada de 8 pernas com IK e término sem drift. Mordida com abertura/fechamento das quelíceras e cue de impacto em 546ms; pigmento verde das presas é exclusivamente visual, sem regra de veneno adicional.
- Reconstrução: `node build.mjs` (Three.js instalado no checkout; alternativamente `THREE_ROOT=/caminho/para/node_modules/three node build.mjs`). Script exporta GLB e manifesto, importa novamente com GLTFLoader e testa AnimationMixer, movimento das oito pernas, continuidade de ciclo, abertura/fechamento das presas, bote local e footprint da pose de repouso.
- Capturas comparativas em Chrome headless: `comparativo.png`, `mordida.png`. Viewer local descartável usa a aranha Média original, sem redistribuir seu conteúdo.
