# Bestiário do DVinte · Criaturas da Floresta e Adversários Míticos

Quatro miniaturas 3D animadas ligadas aos IDs canônicos já existentes no SRD (`owlbear`, `harpy`, `medusa`, `shambling-mound`), construídas em geometria original low-poly estilizada do DVinte sem alterar fichas, ND, atributos, alcance, colisão, itens, saves, encontros ou regras.

Cada arquivo GLB em `public/minis/tokens/monsters/` é autocontido (geometria, materiais PBR facetados, rig articulado local e cinco clipes de animação).

| Miniatura | ID canônico SRD | ND | Porte / Base | Altura no tabuleiro | Golpe principal | Cue medido |
| --- | --- | ---: | --- | ---: | --- | ---: |
| Coruja-urso | `owlbear` | 4 | Grande · 2×2 | 1,66 u | Golpe de garras (`claw`) | 441 ms (`impactCueMs`) |
| Harpia | `harpy` | 4 | Médio · 1×1 (voo visual) | 1,04 u | Golpe de clava (`club`) | 424 ms (`impactCueMs`) |
| Medusa | `medusa` | 7 | Médio · 1×1 (à distância) | 1,02 u | Disparo de arco curto (`shortbow`) | 565 ms (`projectileReleaseMs`, socket `Arrow_Origin`) |
| Monte ambulante | `shambling-mound` | 6 | Grande · 2×2 | 1,72 u | Pancada pesada de braço vegetal (`slam`) | 519 ms (`impactCueMs`) |

## Contratos de animação e limitações declaradas

- Todos os modelos exportam `Idle`, `Walk`, `Attack`, `Hit` e `Death` com `Root` fixo (zero translação global acumulada).
- `Walk` é cíclico sem deriva (`u = 0` igual a `u = 1`); `Attack` avança/dispara sincronizado ao cue medido e retorna à pose de origem; `Death` acomoda o corpo rente ao chão (`y ≈ 0`) e mantém a pose final sob `clampWhenFinished`.
- **Limitações declaradas das fichas SRD vigentes (não alteradas por este lote):**
  - **Coruja-urso (`owlbear`)**: a ficha executável lista apenas `claw` (`natural`, 1d6); mordida secundária (`bite` em `fullAttackText`), `Improved grab` e `Scent` não estão simulados no motor de combate e não foram adicionados.
  - **Harpia (`harpy`)**: a ficha executável lista apenas `club` (`melee`, 1d6). `fly 80 ft.` é representado apenas como voo/hover visual no clipe `Walk` (`embeddedFlight: true`), sem criar regra de voo ou alterar alcance/colisão. As duas garras secundárias e `Captivating song` (canto cativante) não são suportados pelo motor e não receberam efeito sonoro/visual nem lógica inventada.
  - **Medusa (`medusa`)**: a ficha executável lista apenas `shortbow` (`ranged`, 1d6), portanto a miniatura empunha arco curto articulado com flecha real disparada do socket `Arrow_Origin` no cue `projectileReleaseMs = 565 ms`. A adaga na cintura é puramente ornamental. `Petrifying gaze` (olhar petrificante), `poison` (veneno), ataque de adaga e mordida das serpentes não estão simulados no motor e não foram adicionados.
  - **Monte ambulante (`shambling-mound`)**: a ficha executável lista apenas `slam` (`natural`, 2d6, alcance 3 m / 10 ft.). Ataque total de duas pancadas, `Improved grab`, `constrict 2d6+7`, `swim 20 ft.`, imunidade a eletricidade, resistência a fogo 10 e traços de planta não estão simulados no motor e não receberam lógica ou efeito inventado.

## Reprodução e validação

Na raiz do repositório, com as dependências instaladas:

```sh
node --import tsx assets/monsters/criaturas-miticas/build.ts
npx vitest run lib/minis/criaturas-miticas.test.ts lib/minis/monster-tokens.test.ts lib/minis/kaykit.test.ts components/MonsterCatalog.test.tsx components/MonsterTokenShowcase.test.tsx
```

O manifesto `assets/monsters/criaturas-miticas/manifest.json` registra hashes SHA-256, tamanhos em bytes, dimensões brutas e escaladas, cues medidos via `GLTFLoader`/`AnimationMixer`, alcance de ataque, elevação de voo visual em `Walk` e altura de pouso em `Death`.

## Fontes, créditos e licenças

Arte, geometria, materiais, rigs articulados e animações são criações originais produzidas para o DVinte em TypeScript com Three.js e `GLTFExporter` (licença MIT). **KayKit Adventurers 2.0** e **KayKit Character Animations 1.1**, de Kay Lousberg (licença Creative Commons Zero — CC0 1.0, `public/minis/KayKit_*/License.txt`), serviram exclusivamente como referência estética de proporção, leitura low-poly, cadência e escala comparativa ao cavaleiro Kay (`0,90 u`); nenhuma malha, textura ou clipe desses pacotes foi copiado nos GLBs gerados.
