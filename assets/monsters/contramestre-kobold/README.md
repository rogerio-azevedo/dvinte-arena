# Contramestre das minas

A versão em uso faz parte da [família de kobolds](../kobolds/README.md). Para atualizar o modelo e a soma de verificação, execute `node --import tsx assets/monsters/kobolds/build.ts` na raiz do projeto.

## Versão anterior

# Contramestre Kobold

Arte exclusiva do líder da Ronda das Minas de Cobre (Cap. 3). Derivação da malha e rig do **Kobold Escama de Cobre** do DVinte, com jaqueta carmim, capa curta, faixa de comando, lanterna de ronda, viseira baixa em cobre e ponta de lança nova. Não usa o elmo/penacho azul do Guardião, nem muda o alcance da arma. Cinco acessórios do modelo de lanceiro são substituídos; as partes animadas do kobold e o soquete da estocada continuam no mesmo lugar.

- **Porte:** Pequeno, 1×1, altura-alvo 0,81 u; a ficha continua `kobold-1st-level-warrior` com a adaptação vigente do encontro.
- **Clipes:** Idle, Walk, Attack (estocada), Hit, Death. Cue 640 ms; o deslocamento do quadril e da lança é local ao gesto, sem root motion de tabuleiro. Não há novas armas, ataques, item de luz ou bônus concedidos pela aparência.
- **Resolução:** apenas ator inimigo chamado `Contramestre Kobold` (ou `Contramestre Kobold 1` pela numeração adaptativa) no primeiro slot do encontro `valdoria-ch03-ronda` com miniId de kobold. O seletor funciona nos saves que já têm esse ator sem regravar o JSON. Guardião, guardas/lanceiros e arena permanecem intocados.
- **Créditos:** base de arte autoral do DVinte, animação de estocada adaptada e rig/clipes-base do Kobold Escama de Cobre de Kay Lousberg (Kay Lousberg / KayKit Character Animations 1.1, CC0; ver `assets/monsters/README.md` e a distribuição no projeto). A viseira, jaqueta, lanterna e ponta de lança desta variante são procedurais e originais; não dependem de imagem ou arquivo externo.
- **Reproduzir:** `node assets/monsters/contramestre-kobold/build.mjs` (com dependências Three.js instaladas).
