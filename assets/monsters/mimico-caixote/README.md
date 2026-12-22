# Mímico de Caixote · Valdória

Miniatura adulta do ID canônico `mimic` na inspeção do Bestiário; a ficha existente permanece **Grande (2×2), ND 4, alcance 10 pés**. O registro é visual. Não altera comportamento, dano, regra de disfarce nem o encontro da carruagem no Capítulo 1.

- **Ficha do Bestiário:** `Disguise` (Disfarce) congela o caixote fechado; `Reveal` (Revelar) abre a tampa com destaque aos **628 ms**. A mordida `Attack` tem contato em **638 ms**. Os demais clipes são Idle, Walk, Hit e Death. No tabuleiro a miniatura usa Idle; não se disfarça automaticamente.
- **Arte:** o disfarce usa a própria malha e o atlas opaco do `crate_A_big.gltf` que aparece na clareira. O modelo original em `glbs/` foi concebido no encaixe da caixa 1×1 (0,86 u de largura depois do yaw de 0,10 rad); a inspeção adulta amplia só a visualização para 2×2. A variante jovem 1×1 continua uma proposta de arte, sem novo ID de ficha.
- **Demonstração:** ação de revelação não move a peça nem ativa nenhuma mecânica; os clipes são uma prévia. O original de referência separado permanece só nesta pasta de fontes.
- **Originais e cópia servida:** `glbs/mimico-caixote.glb` e `public/minis/tokens/monsters/mimico-caixote.glb` são idênticos. Manifesto e SHA-256 ao lado dos originais. Valide da raiz: `node assets/monsters/mimico-caixote/scripts/build-mimic.mjs validate`. Regerar só os originais não atualiza a cópia pública.
- **Créditos:** caixa e atlas de **Kay Lousberg**, [KayKit Medieval Hexagon Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0), **CC0 1.0**, commit de origem `84fa4e91af6a88989be7c99e0891cede11f2ca38`. Fonte, licença e créditos em `source/kaykit/`. Corte articulado, boca, pés e clipes adicionados para DVinte Arena.
