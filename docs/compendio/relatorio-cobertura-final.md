# Relatório Final de Cobertura — Compêndio, Loja Universal, Grimório e IA Tática SRD 3.5

> Documento auditável gerado a partir dos artefatos canônicos do worktree `dvinte-compendio` (branch `feat/compendio-srd-fase0-1`).

## 1. Identidade, Licença e Integridade da Fonte

| Campo | Valor Verificado |
| --- | --- |
| Ruleset / Versão | `srd-3.5` · `srd-3.5-v1` · `schemaVersion: 1` |
| Fonte OGL 1.0a pinada | `https://github.com/olimot/srd-v3.5-md` |
| Commit upstream verificado | `c7f30a0ce11a579f75456746f278a4c75f67b4c1` |
| Licença | `OGL-1.0a` (ver [OGL-1.0a.md](./OGL-1.0a.md) e `lib/data/compendium/legal.ts`) |
| SHA-256 canônico do compêndio | `4c408b06e694c20a6abbc87cfdcd2d205f147cf87293abaf8aeca597f68a3c72` |
| Total de entradas | **2.584 entradas** em **17 shards** (~6.175 KB server-side) |
| Subconjunto leve de runtime cliente | **102 entradas** (~245 KB em `legacy-runtime-subset.json`) |
| Erros de referência cruzada | **0** |
| Vazamentos de Product Identity (OGL) | **0** (bloqueio automatizado em `assertNoProductIdentityLeak`) |
| Shards pesados no bundle cliente | **0** (verificado em `.next/static/chunks/`) |

---

## 2. Cobertura Exata por Domínio, Suporte e Tradução PT-BR

> **Política de Honestidade de Suporte:** nenhum item, magia, talento, classe ou monstro recebe selo `automated` sem execução real validada por teste determinístico com seed.

| Domínio (`kind`) | Total | `automated` | `partial` | `manual` | `reference` | `reviewed-pt` | `structured-pt` | Tamanho do Shard |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `monster` (Bestiário) | 682 | 151 | 24 | 0 | 507 | 580 | 102 | 1.591 KB |
| `spell` (Magias 0º–9º) | 608 | 56 | 1 | 0 | 551 | 215 | 393 | 1.722 KB |
| `magic-item` (Itens Mágicos) | 581 | 54 | 0 | 43 | 484 | 121 | 460 | 1.277 KB |
| `goods` (Bens & Serviços) | 192 | 0 | 2 | 16 | 174 | 4 | 188 | 260 KB |
| `feat` (Talentos) | 110 | 36 | 12 | 0 | 62 | 110 | 0 | 212 KB |
| `potion` (Poções & Óleos) | 85 | 3 | 0 | 0 | 82 | 29 | 56 | 168 KB |
| `weapon` (Armas) | 77 | 43 | 30 | 0 | 4 | 1 | 76 | 175 KB |
| `equipment-ability` (Habilidades de Forja) | 75 | 0 | 0 | 0 | 75 | 26 | 49 | 135 KB |
| `rule` (Regras SRD) | 41 | 8 | 5 | 0 | 28 | 8 | 33 | 103 KB |
| `condition` (Condições) | 37 | 15 | 0 | 0 | 22 | 37 | 0 | 61 KB |
| `skill` (Perícias) | 36 | 4 | 17 | 0 | 15 | 36 | 0 | 133 KB |
| `prestige-class` (Classes de Prestígio) | 15 | 0 | 15 | 0 | 0 | 15 | 0 | 113 KB |
| `armor` (Armaduras) | 14 | 12 | 0 | 0 | 2 | 14 | 0 | 23 KB |
| `class` (Classes Base) | 11 | 7 | 4 | 0 | 0 | 11 | 0 | 156 KB |
| `shield` (Escudos) | 7 | 5 | 1 | 0 | 1 | 7 | 0 | 11 KB |
| `race` (Raças) | 7 | 7 | 0 | 0 | 0 | 7 | 0 | 19 KB |
| `special-material` (Materiais Especiais) | 6 | 6 | 0 | 0 | 0 | 6 | 0 | 16 KB |
| **TOTAL** | **2.584** | **407** | **111** | **59** | **2.007** | **1.227** | **1.357** | **6.175 KB** |

*Observação:* `en-fallback = 0`. Todas as 2.584 entradas oferecem título, resumo e campos estruturados em PT-BR (`reviewed-pt` ou `structured-pt`), mantendo o texto oficial OGL em inglês recolhível em `descriptionEn` para consulta de regra exata.

---

## 3. Destaques Entregues por Fase

| Checkpoint | Commit | Entregas Principais |
| --- | --- | --- |
| **Fase 0 + Fase 1 Núcleo** | `6d3deed` | Auditoria baseline, licença OGL 1.0a, schemas Zod 4, glossário PT-BR, compositor determinístico, query engine. |
| **Fase 1B** | `5512177` | 1.038 itens (armas, armaduras, escudos, materiais, bens, poções, itens mágicos, habilidades de forja) + fonte única dos 45 itens legados. |
| **Fase 1C** | `a476b9b` | Base SRD 3.5 completa em 17 shards (2.584 entradas), isolamento de runtime (`legacy-runtime-subset.json`), saneamento do bestiário (`680/681` parsed; `parseArmor` reduzindo divergências de CA de 70 → 9). |
| **Fase 2** | `31a79ea` | APIs server-side paginadas (`/api/compendium`, `/api/compendium/[id]`), página `/compendio` e Drawer Contextual Global integrado à Ficha, Loja, Arena e Mesa. |
| **Fase 3** | `205e0b4` | Economia server-authoritative (`/api/characters/[id]/shop`, `/api/compendium/compose`), `inventoryInstances` com snapshot certificado, otimistic locking (`shopRevision`), idempotência, `economyLog`, Loja Universal SRD 3.5 e proteção de snapshots PvP. |
| **Fase 4A** | `9027892` | Todas as **11 classes base** (adicionados Bardo, Druida e Monge), **36 perícias**, conjuração divina de Paladino/Ranger (nv 4+), e **Grimório 0º–9º** (`/api/characters/[id]/grimoire`) cobrindo todas as 608 magias + 22 domínios. |
| **Fase 4B** | `b5d4dca` | **Multiclasse completo + 15 classes de prestígio SRD 3.5** (`/api/characters/[id]/classes`, aba `Classes` na Ficha, checklist de pré-requisitos ao vivo, empilhamento de BBA/TR/PV/perícias/furtivo/conjuração dupla no Teurgo Místico e listas próprias de Assassino/Algoz). |
| **Fase 5** | `cd18b0c` | **57 magias executáveis** em motor declarativo tipado (`effects.ts`, fechando todas as 6 pendências de parciais anteriores), consumíveis com cargas em combate (`consumables.ts`, sem perda em uso inválido e reconciliados pós-luta), e **53 monstros com IA tática curada** (Ondas M1 + M2 + M3: Bote, Dilacerar, Investida Poderosa, Atropelar, Engolfar, Venenos, Sopros em cone/linha, Olhar Petrificante, Teia, Medo/Presença Aterradora, Regeneração e Cura Acelerada). |
| **Fase 6** | `b4ffbfe` | **Política de Loja por Campanha** (`ShopPolicy` server-side + presets de povoado na Mesa), **itens não identificados** (`identified: false`) com redação por allowlist para jogadores, comandos atômicos do mestre (`gm_grant_loot`, `gm_identify_item`, `gm_log_manual_effect`) e regressão multiplayer/campanha/PvP. |

---

## 4. Exclusões Explícitas (Licença e Escopo)

1. **Product Identity (OGL 1.0a Seção 1(e)/7):** termos proprietários fora da licença aberta (ex.: *beholder*, *mind flayer*, *yuan-ti*, marcas e cenários proprietários) permanecem estritamente bloqueados.
2. **PDFs comerciais locais (`livros/`):** ignorados no Git e jamais lidos ou redistribuídos pelos importadores.
3. **Linhas redundantes das tabelas aleatórias SRD:** munições duplicadas deduplicadas em entradas canônicas; linhas `"Roll again twice"` excluídas; 780 linhas de pergaminhos aleatórios substituídas por composição determinística oficial (`composeScroll`) para qualquer uma das 608 magias.
4. **Psicrystal (`PsionicMonsters`):** companheiro psiônico sem ND/ataque próprio reservado para futura expansão psiônica.

---

## 5. Evoluções Futuras (Fora do Escopo Obrigatório Atual)

- **Ondas adicionais de tradução PT-BR (`structured-pt` → `reviewed-pt`):** expandir descrições literárias revisadas para os 393 feitiços, 460 itens mágicos e 188 bens ainda em `structured-pt` (já funcionais com metadados PT-BR e texto OGL completo).
- **Onda M4+ de monstros e magias de alto nível:** implementar famílias especializadas de dreno de energia / níveis negativos (Vampiro, Espectro), divisão de limos (*Split*), doenças com incubação, metamagia e magias narrativas/invocação de criaturas.
- **Equipamento exótico e habilidades especiais de arma em combate:** automatizar dados de dano elementais de propriedades compostas (ex.: *Flamejante +1d6 fogo*, *Afiada*) diretamente em `attackFromItem` quando equipadas via `inventoryInstances`.
