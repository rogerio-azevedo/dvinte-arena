# Torre de Racha-Pedra

A fase prevista `valdoria-ch08-ogre` usa a ficha `ogre` e o modelo `ogro-racha-pedra.glb`. Porte Grande de 2×2, altura visual 1,755 u, alcance da ficha 10 pés. A clava pesada é o ataque corpo a corpo `greatclub`. Nenhum auxiliar orc é alterado pelo gerador.

A arte original do piloto está no histórico de `45b8942`. A versão atual usa geometria e articulações próprias do DVinte, geradas pela Forja. Compartilha as convenções de nomes e pose dos orcs. A clava fica presa ao pulso direito, com o marcador Contact no topo da cabeça de pedra. A boca e o saiote têm articulações próprias.

Idle_A, Walking_A, Club_Heavy_Smash, Hit_A e Death_A preservam os nomes do registro. O ponto mais avançado do golpe é o quadro de 950 ms. O movimento parte do quadril e não muda a casa do token.

Execute na raiz.

```sh
node --import tsx assets/monsters/torre/build.ts
node_modules/.bin/vitest run lib/minis/torre.test.ts lib/minis/orcs.test.ts lib/minis/monster-tokens.test.ts
```

O gerador sincroniza a cópia em assets/monsters, o arquivo público e o manifesto SHA-256 desta pasta.
