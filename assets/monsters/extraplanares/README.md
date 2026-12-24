# Bestiário do DVinte · Extraplanares Infernais

Quatro miniaturas 3D animadas ligadas aos IDs canônicos já existentes no SRD (`hellhound`, `barghest`, `greater-barghest`, `chain-devil` e `vrock`), criadas em geometria original low-poly estilizada no padrão KayKit do DVinte sem alterar fichas, ND, atributos, compêndio, alcance, colisão, saves, cenas ou regras.

Cada arquivo GLB em `public/minis/tokens/monsters/` é autocontido (geometria, materiais PBR facetados, rig articulado local, sem disco de base no GLB e clipes de animação). A base invisível/anel de equipe é desenhada exclusivamente pela cena do DVinte.

| Miniatura | ID(s) canônico(s) SRD | ND | Porte / Base | Altura visual | Ataque executável | Cue / Saída | Bytes | SHA-256 (prefixo) |
| --- | --- | ---: | --- | ---: | --- | --- | ---: | --- |
| Cão Infernal | `hellhound` | 3 | Médio · 1×1 | 0,74 u | Mordida flamejante (`bite`) + Sopro de Fogo (`hellhound-breath`, 2d6, Ref CD 13) | 426 ms (`Attack`) · 480 ms (`Dragon_Breath` via `Spell_Origin`) | 291.380 | `9eef67230ab75eee` |
| Barghest | `barghest`, `greater-barghest` | 4 / 5 | Médio · 1×1 (Grande · 2×2 no maior) | 0,81 u (1,35 u no maior) | Bote e mordida (`bite`) | 432 ms (`Attack`) | 272.324 | `5d13754bea2bff1a` |
| Diabo das Correntes | `chain-devil` | 6 | Médio · 1×1 | 1,08 u | Chicotada de corrente farpada (`chain`) | 444 ms (`Attack`) | 508.684 | `2de32d1dd8d1db41` |
| Vrock | `vrock` | 9 | Grande · 2×2 | 1,78 u | Rasgo duplo de garras (`claw`, alcance 3 m) | 461 ms (`Attack`) | 423.664 | `b0f0452e0d57af1b` |

Hashes completos e métricas de bounds, alcance frontal e pouso de morte constam em `assets/monsters/extraplanares/manifest.json`.

## Contratos de animação e limitações declaradas

- Todos os modelos exportam `Idle`, `Walk`, `Attack`, `Hit` e `Death` com nó `Root` fixo (zero translação global acumulada). O Cão Infernal também inclui `Dragon_Breath` e o socket `Spell_Origin` na mandíbula, conectados ao efeito de cone de fogo já existente no motor (`breathVisual: "fire"`).
- `Walk` fecha o ciclo sem deriva (`u = 0` igual a `u = 1`); `Attack` avança localmente até o pico físico medido em `impactCueMs` e retorna exatamente à pose inicial (`attackReturnError = 0`); `Death` acomoda o corpo rente ao chão (`y ≈ 0`) sem atravessar o piso e mantém a pose final sob `clampWhenFinished`.
- Nenhum token próprio existente foi substituído; os lobos existentes (`wolf`, `dire-wolf`, `worg`), os quatro gigantes reservados ao Codex (`hill-giant`, `stone-giant`, `frost-giant`, `fire-giant`) e outros extraplanares não incluídos no lote (`nessian-warhound`, `yeth-hound`, `hellcat`, `hound-archon`) permanecem intactos.
- **Coerência com as fichas SRD vigentes (não alteradas por este lote):**
  - **Cão Infernal (`hellhound`)**: a ficha executável curada em `monster-abilities-phase5.ts` já suporta `bite` (+1d6 fogo) e `hellhound-breath` (cone 15 pés, 2d6 fogo, Ref CD 13). O modelo fornece `Attack` (mordida) e `Dragon_Breath` + `Spell_Origin` (`breathVisual: "fire"`), acionáveis no motor e no preview de `/monsters` (`Sopro · Fogo em cone`), sem alterar o motor de combate.
  - **Barghest (`barghest` / `greater-barghest`)**: a ficha executável lista `bite` (`natural`, 1d6 no Barghest Médio 1×1 ND 4; 1d8 no Barghest maior Grande 2×2 ND 5). A variante maior compartilha o mesmo GLB com escala automática por ficha em `lib/minis/manifest.ts` (1,35 u em 2×2). Garras secundárias, poderes similares a magia, `feed` e `change shape` permanecem pendentes no texto SRD e não foram simulados.
  - **Diabo das Correntes (`chain-devil`)**: a ficha executável lista `chain` (`melee`, 2d4/19-20). A corrente farpada articulada em 4 segmentos executa um golpe seco de chicote e recua; agarrão, `dancing chains`, `unnerving gaze` e regeneração não foram inventados nem simulados.
  - **Vrock (`vrock`)**: a ficha executável lista `claw` (`natural`, 2d6, alcance 10 pés). O modelo usa `embeddedFlight: true` para batida de asas e rasante visual no clipe `Walk` (sem `elevation` e sem introduzir regra de voo), e rasgo de garras em `Attack`; esporos, guincho atordoante, dança da ruína e invocação não foram simulados.

## Reprodução e validação

Na raiz da worktree, com as dependências do lockfile instaladas:

```sh
node --import tsx assets/monsters/extraplanares/build.ts
node_modules/.bin/vitest run --maxWorkers=2 --testTimeout=30000 lib/minis/extraplanares.test.ts lib/minis/monster-tokens.test.ts lib/minis/kaykit.test.ts components/MonsterCatalog.test.tsx components/MonsterTokenShowcase.test.tsx
node_modules/.bin/vitest run --maxWorkers=2 --testTimeout=30000
npm run build
node_modules/.bin/tsc --noEmit --incremental false
npm run lint
```

### Verificação local antes da integração

- **Determinismo**: duas gerações consecutivas produziram `manifest.json` e hashes SHA-256 idênticos byte a byte; os quatro GLBs somam 1.496.052 bytes.
- **Testes focados**: 5 arquivos / 51 testes aprovados (`extraplanares.test.ts`, `monster-tokens.test.ts`, `kaykit.test.ts`, `MonsterCatalog.test.tsx`, `MonsterTokenShowcase.test.tsx`), validando SRD, footprints, ausência de deriva no `Root`, apoio dentro de `baseRadius`, piso em 60 amostras por clipe, sincronia de `impactCueMs`, socket `Spell_Origin`, articulação das correntes e asas e estabilidade de `Death`.
- **Suíte completa, tipagem, lint e build**: 181 arquivos / 1.261 testes aprovados no Vitest (8 arquivos / 26 testes de banco QA/MCP pulados), `npm run build` e `tsc --noEmit --incremental false` sem erros, ESLint com 0 erros e 0 avisos nos arquivos do lote (34 avisos pré-existentes externos).
- **QA visual em navegador (Chromium com WebGL sobre `next start` local em `/monsters`)**:
  - Catálogo reportou `682 monstros · 213 próprios · 469 genéricos · 0 sem modelo` e vitrine reportou `67 GLBs autorais`.
  - Seleção direta de `Cão infernal`, `Barghest`, `Barghest maior` (2×2), `Diabo das correntes`, `Vrock` (2×2) e retorno a `Cão infernal` carregou os 4 GLBs com HTTP 200 sem nenhuma requisição a `Skeleton_Minion.glb` e sem erros uncaught de JS/WebGL.
  - Conferidos lado a lado com o Cavaleiro KayKit 1×1: silhuetas distintas, cone de fogo saindo da boca do Cão Infernal (`Sopro · Fogo em cone`), chicote de corrente no Diabo das Correntes, voo visual e colapso plano do Vrock, e cues exatos (`426 ms`, `432 ms`, `444 ms`, `461 ms` + `Spell_Origin · 480 ms`) na vitrine integrada.

## Fontes, créditos e licenças

Arte, geometria, materiais, rigs articulados, animações e scripts geradores são criações originais produzidas para o DVinte em TypeScript com **Three.js** e **GLTFExporter** (licença MIT). **KayKit Adventurers 2.0** e **KayKit Character Animations 1.1**, de Kay Lousberg (licença Creative Commons Zero — CC0 1.0, `public/minis/KayKit_*/License.txt`), serviram exclusivamente como referência estética de proporção, leitura low-poly, cadência e escala comparativa ao cavaleiro (`0,90 u`); nenhuma malha, textura ou clipe desses pacotes foi copiado nos GLBs gerados. Os dados de monstros usados como referência seguem o System Reference Document 3.5 sob a Open Game License v1.0a.
