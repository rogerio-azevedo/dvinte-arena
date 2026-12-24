# Bestiário do DVinte · Mortos-vivos das Catacumbas

Quatro miniaturas 3D animadas ligadas aos IDs canônicos já existentes no SRD (`mummy`, `wight`, `bodak`, `mohrg`), criadas em geometria original low-poly estilizada no padrão KayKit do DVinte sem alterar fichas, ND, atributos, compêndio, alcance, colisão, saves, cenas ou regras.

Cada arquivo GLB em `public/minis/tokens/monsters/` é autocontido (geometria, materiais PBR facetados, rig articulado local e cinco clipes de animação).

| Miniatura | ID canônico SRD | ND | Porte / Base | Altura no tabuleiro | Golpe principal | Contato (`impactCueMs`) |
| --- | --- | ---: | --- | ---: | --- | ---: |
| Múmia | `mummy` | 5 | Médio · 1×1 | 1,04 u | Pancada pesada com punhos enfaixados (`slam`) | 509 ms |
| Wight | `wight` | 3 | Médio · 1×1 | 1,02 u | Golpe desarmado de mãos nuas (`slam`, sem espada) | 417 ms |
| Bodak | `bodak` | 8 | Médio · 1×1 | 1,06 u | Golpe súbito cadavérico (`slam`) | 412 ms |
| Mohrg | `mohrg` | 8 | Médio · 1×1 | 1,07 u | Pancada óssea com chicote visual da língua (`slam`) | 412 ms |

## Contratos de animação e limitações declaradas

- Todos os modelos exportam `Idle`, `Walk`, `Attack`, `Hit` e `Death` com `Root` fixo (zero translação global acumulada).
- `Walk` é cíclico sem deriva (`u = 0` igual a `u = 1`); `Attack` avança localmente até o pico físico medido em `impactCueMs` e retorna exatamente à pose de origem; `Death` acomoda o corpo rente ao chão (`y ≈ 0`) e mantém a pose final sob `clampWhenFinished`.
- Apenas os quatro IDs canônicos exatos são mapeados (`mummy`, `wight`, `bodak`, `mohrg`); variantes épicas ou de senhores (`mummy-lord-10th-level-cleric`, `winterwight`) e as aberrações reservadas ao Codex (`aboleth`, `chuul`, `otyugh`, `roper`) não são tocadas.
- **Limitações declaradas das fichas SRD vigentes (não alteradas por este lote):**
  - **Múmia (`mummy`)**: a ficha executável lista `slam` (`natural`, 1d6) e a habilidade curada `Desespero` (Medo 9 m, Vontade CD 16), além de RD 5/- e vulnerabilidade a fogo. `Mummy rot` (Podridão da Múmia) permanece pendente no motor e não recebeu efeito/regra inventada.
  - **Wight (`wight`)**: a ficha executável lista apenas `slam` desarmado (`natural`, 1d4), razão pela qual o guerreiro de túmulo não empunha espada. `Energy drain` (dreno de energia) e `Create spawn` não estão implementados no motor.
  - **Bodak (`bodak`)**: a ficha executável lista apenas `slam` (`natural`, 1d8) e RD 10/ferro frio. `Death gaze` (olhar mortal) não está automatizado no motor; o brilho discreto nos olhos escuros é puramente anatômico/visual, sem feixe, projétil ou dano. Imunidade a eletricidade, resistências e vulnerabilidade à luz solar constam apenas no texto SRD.
  - **Mohrg (`mohrg`)**: a ficha executável lista apenas `slam` (`natural`, 1d6). A língua roxa articulada em três segmentos anima o modelo como identidade visual, sem simular ataque de toque separado, `paralyzing touch`, `Improved grab` ou `create spawn`.

## Reprodução e validação

Na raiz da worktree, com as dependências instaladas:

```sh
node --import tsx assets/monsters/mortos-vivos/build.ts
npx vitest run lib/minis/mortos-vivos.test.ts lib/minis/monster-tokens.test.ts lib/minis/kaykit.test.ts components/MonsterCatalog.test.tsx components/MonsterTokenShowcase.test.tsx
```

O manifesto `assets/monsters/mortos-vivos/manifest.json` registra hashes SHA-256, tamanhos em bytes, dimensões brutas e escaladas, cues medidos via `GLTFLoader`/`AnimationMixer`, alcance frontal de ataque e altura de pouso em `Death`.

## Fontes, créditos e licenças

Arte, geometria, materiais, rigs articulados e animações são criações originais produzidas para o DVinte em TypeScript com Three.js e `GLTFExporter` (licença MIT). **KayKit Adventurers 2.0** e **KayKit Character Animations 1.1**, de Kay Lousberg (licença Creative Commons Zero — CC0 1.0, `public/minis/KayKit_*/License.txt`), serviram exclusivamente como referência estética de proporção, leitura low-poly, cadência e escala comparativa ao cavaleiro (`0,90 u`); nenhuma malha, textura ou clipe desses pacotes foi copiado nos GLBs gerados.
