# Bestiário do DVinte · Expansão de Valdória

Quatro miniaturas 3D animadas ligadas aos IDs canônicos já existentes no SRD (`bugbear`, `ettercap`, `troll`, `minotaur`), criadas no estilo low-poly estilizado do DVinte sem alterar fichas, ND, atributos, alcance, colisão, encontros, lobby ou regras. Os nomes temáticos são rótulos de arte/reserva futura para a campanha, não elencos canônicos.

Cada arquivo GLB em `public/minis/tokens/monsters/` é autocontido (geometria, materiais PBR facetados, rig articulado local e cinco clipes de animação).

| Miniatura | ID canônico SRD | ND | Porte / Base | Altura no tabuleiro | Golpe principal | Contato (`impactCueMs`) |
| --- | --- | ---: | --- | ---: | --- | ---: |
| Bugbear Mercenário | `bugbear` | 2 | Médio · 1×1 | 1,16 u | Golpe de maça-estrela | 467 ms |
| Ettercap das Teias | `ettercap` | 3 | Médio · 1×1 | 0,98 u | Bote de mordida (quelíceras) | 440 ms |
| Troll das Ruínas | `troll` | 5 | Grande · 2×2 | 1,84 u | Arco largo de garras | 464 ms |
| Minotauro da Passagem | `minotaur` | 4 | Grande · 2×2 | 1,78 u | Corte pesado de machado grande (2M) | 486 ms |

## Contratos de animação e limitações declaradas

- Todos os modelos exportam `Idle`, `Walk`, `Attack`, `Hit` e `Death` com `Root` fixo (zero translação global acumulada).
- `Walk` é cíclico sem deriva; `Attack` avança localmente até o pico medido em `impactCueMs` e retorna exatamente à pose de origem; `Death` acomoda o corpo rente ao chão (`y ≈ 0`) e mantém a pose final sob `clampWhenFinished`.
- **Limitações declaradas das fichas SRD vigentes (não alteradas por este lote):**
  - **Bugbear (`bugbear`)**: a ficha executável lista apenas `morningstar` (`melee`); o dardo à distância (`javelin`) consta apenas no texto `fullAttackText`, portanto não foi criado socket/disparo de projétil.
  - **Ettercap (`ettercap`)**: a ficha executável lista apenas `bite` (`natural`); garras secundárias, `Poison`, `web` e deslocamento de escalada (`climb 30 ft.`) não estão implementados no motor e não foram adicionados.
  - **Troll (`troll`)**: a ficha executável lista apenas `claw` (`natural`); `Rend 2d6+9`, mordida secundária e `regeneration 5` constam apenas no texto SRD e não são simulados pela arte.
  - **Minotauro (`minotaur`)**: a ficha executável lista apenas `greataxe` (`melee`); `gore` (chifrada) e `Powerful charge 4d6+6` constam apenas no texto SRD, portanto não foi adicionado clipe separado de chifrada.

## Reprodução e validação

Na raiz da worktree, com as dependências instaladas:

```sh
node --import tsx assets/monsters/expansao-valdoria/build.ts
npx vitest run lib/minis/expansao-valdoria.test.ts lib/minis/monster-tokens.test.ts components/MonsterTokenShowcase.test.tsx
```

O manifesto `assets/monsters/expansao-valdoria/manifest.json` registra tamanhos em bytes, hashes SHA-256, dimensões normalizadas, cues de impacto medidos via `GLTFLoader`/`AnimationMixer`, alcance de ataque e métricas de pouso da animação `Death`.

## Créditos e licenças

Arte, geometria, materiais, rigs articulados e animações são criações originais produzidas para o DVinte em TypeScript com Three.js e `GLTFExporter` (licença MIT). **KayKit Adventurers 2.0** e **KayKit Character Animations 1.1**, de Kay Lousberg (licença Creative Commons Zero — CC0 1.0, `public/minis/KayKit_*/License.txt`), serviram exclusivamente como referência estética de proporção, leitura low-poly, cadência e escala no tabuleiro; nenhuma malha, textura ou clipe desses pacotes foi copiado nos GLBs gerados.
