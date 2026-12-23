# DVinte — Fase 0: Auditoria, Matriz de Cobertura e Contrato (SRD 3.5)

**Data:** 23/12/2026 | **Base inspecionada:** `main` @ `83a190b` | **Branch isolada:** `feat/compendio-srd-fase0-1`  
**Script reproduzível:** `npx tsx scripts/compendium/audit-current.ts`  
**Licença completa:** [`docs/compendio/OGL-1.0a.md`](./OGL-1.0a.md)

---

## 1. Fonte Aberta Pinada e Conferência Legal

| Item | Valor conferido |
|---|---|
| Coleção | Revised System Reference Document v3.5 (OGL 1.0a) |
| Arquivo original de referência | `https://archive.org/details/dnd35srd` |
| Espelho Markdown pinado | `https://github.com/olimot/srd-v3.5-md` |
| Commit pinado (SHA-1) | `c7f30a0ce11a579f75456746f278a4c75f67b4c1` |
| Consulta HTML equivalente | `https://olimot.github.io/srd-v3.5/` |
| Licença aplicável | **Open Game License Version 1.0a** (não MIT) |
| Material excluído | Product Identity listada na Seção 1(e)/7 da OGL 1.0a + todos os PDFs comerciais locais em `livros/` (ignorados no Git) |

### Amostras contrastadas com o original (`archive.org/download/dnd35srd/*.rtf`)
- `Legal.rtf` vs. `basic-rules-and-legal/legal-information.md`: texto integral da OGL 1.0a, lista de Product Identity e Seção 15 idênticos.
- `Equipment.rtf` vs. `basic-rules-and-legal/equipment.md`: *Longsword* conferida (`15 gp`, `1d6`/`1d8`, `19–20/x2`, `4 lb.`, `Slashing`, arma marcial de uma mão).
- `SpellsF-G.rtf` vs. `spells/spells-f-g.md`: *Fireball* conferida (`Evocation [Fire]`, `Sor/Wiz 3`, `V, S, M`, `1 standard action`, `Long (400 ft. + 40 ft./level)`, `20-ft.-radius spread`, `Instantaneous`, `Reflex half`, `SR Yes`).
- `MonstersO-R.rtf` vs. `monsters/monsters-o-r.md`: *Gelatinous Cube* confirmado como **`Huge Ooze`** (`4d10+32`, `54 hp`, `15 ft.` de espaço) no SRD 3.5 revisado — ou seja, a ficha vigente em `srd-monsters.json` **bate com o SRD 3.5**, e a divergência está apenas no comentário de `CUBO_GELATINOSO_TOKEN`.

---

## 2. Matriz de Cobertura Real (Atual vs. SRD 3.5 Pinado)

Todos os números abaixo foram extraídos automaticamente por `scripts/compendium/audit-current.ts`:

| Domínio | DVinte atual (`83a190b`) | SRD 3.5 aberto (core) | Expansões SRD (versionadas) | Observações e lacunas reais |
|---|---:|---:|---|---|
| **Armas** | 11 | **83** linhas na tabela | — | Inclui simples, marciais, exóticas, ataques desarmados e munições |
| **Armaduras e escudos** | 9 armaduras + 3 escudos (+2 `none`) | **27** linhas na tabela | — | Faltam gibão de peles, brunea, loriga, escudo de corpo, espinhos e extras |
| **Materiais especiais** | 0 | **6** materiais | — | Adamantina, Madeira Negra, Couro de Dragão, Ferro Frio, Mithral, Prata Alquímica |
| **Bens, serviços e comércio** | 8 mundanos (+3 poções em `GOODS`) | **171** bens/serviços + **13** troca | — | Ferramentas, viagem, recipientes, alquimia, montarias, serviços |
| **Poções e óleos** | 3 (misturadas em `GOODS`) | **85** linhas na tabela | — | Separar de bens comuns; consumível de uso único com NC/aura |
| **Anéis mágicos** | 2 | **46** linhas na tabela | Épico / Psiônico | Hoje só `ring-protection-1` e `ring-force-shield` |
| **Itens maravilhosos** | 9 | **300** linhas / **187** verbetes | Épico / Psiônico | Faltam escalas +2/+4/+6, capas, cintos, bolsas, pedras ioun etc. |
| **Bastões, cajados e varinhas** | 0 | **36** bastões, **21** cajados, **83** varinhas | Épico | Exigem suporte a **cargas por instância** (ex.: 50 cargas) |
| **Armas/armaduras mágicas específicas e hab. especiais** | 0 específicas (`+1..+5` gerados em 115 IDs + 23 obra-prima) | **12** armaduras, **8** escudos, **34** armas; **40+34+32+21** hab. especiais | Épico | Substituir explosão cartesiana por compositor determinístico + aliases legados |
| **Pergaminhos, amaldiçoados e artefatos** | 0 | **29** amaldiçoados, **10** art. menores, **4** art. maiores + pergaminhos | Épico | Artefatos sem preço de mercado exibem *"Não comercializável / definido pelo mestre"* |
| **Magias** | **27** (círculos 0–5; 3 listas) | **608** magias (círculos 0–9; 7 listas + 22 domínios) | Épicas / Psiônicas / Divinas | Círculos no SRD: 0º=28, 1º=92, 2º=100, 3º=101, 4º=91, 5º=84, 6º=77, 7º=64, 8º=56, 9º=36 |
| **Talentos** | 109 (36 `arena`, 12 `sheet`, 61 `none`) | **110** talentos core *(4 subtítulos introdutórios removidos na Fase 1C)* | Monstro / Épico / Psiônico | 1 talento core faltante (`Familiar Aprimorado`) + pré-requisitos/repetibilidade formais |
| **Perícias** | 21 | **36** perícias core | Psiônicas / Épicas | Faltam 15 perícias (Sobrevivência, UIM, Atuação, Equilíbrio, Disfarce, etc.) |
| **Classes base** | 8 (Paladino/Ranger sem magia) | **11** classes base + **5** PdM | Psiônicas / Épicas | Faltam Druida, Bardo e Monge nas regras (já têm tokens em `solar-roles.ts`) |
| **Classes de Prestígio** | 0 | **15** classes de prestígio core | Épicas / Psiônicas | **Incluídas oficialmente no escopo** (decisão de produto para jogadores experientes) |
| **Raças** | 7 | **7** raças base | Monstros como raças / Psiônicas | Completar traços raciais ausentes (ex.: proficiências élficas/anãs, resistências) |
| **Condições e regras** | 20 condições em `types.ts` | **33** condições + verbetes de regras | — | Combate, ações especiais, magia, descanso, carga, terreno, venenos |
| **Bestiário (Monstros)** | 681 no catálogo (679 SRD + 2 custom) | **564** core SRD + **82** épicos + **35** psiônicos (681 brutos) | Já tagueáveis por `editionScope` | Ver auditoria detalhada na Seção 3 abaixo |

---

## 3. Auditoria Específica do Bestiário e Habilidades na IA Tática

### Estado atual medido
- **Registros em `lib/data/srd/srd-monsters.json`:** 681 brutos (`564 core`, `82 épicos`, `35 psiônicos`).
- **Saneamento aplicado na Fase 1C:**
  1. `Dwarf, 1st-Level Warrior` recuperado (`challenge_rating` corrigido de `"'"` para `"1/2"` e suporte a frações Unicode `½`/`¼`/`⅓` no parser); agora **680/681** registros entram no catálogo (apenas `Psicrystal` permanece fora por não ter ND/ataque próprio).
  2. `parseArmor` atualizado para ler `deflection`, `ring of protection`, `bracers of armor`, `inertial armor`, `barding`, `buckler`, `insight`, `profane`, `sacred`, `dodge` e `luck` (conectados via `deflectionBonus`/`miscAcBonus` no catálogo e fábrica de combate), reduzindo divergências de CA de **70 → 9** (restantes são majoritariamente `Des —` ou discrepâncias numéricas do próprio SRD upstream).
- **Multi-ataque:** **597** criaturas têm mais de um ataque no `full_attack`, mas apenas os **23 overlays curados** em `monster-abilities.ts` executam múltiplos ataques/membros naturais.
- **Suporte atual no motor:** `124 executable`, `22 partial`, `535 pending`.
- **Tokens 3D na `main` (`83a190b`):** `188 unique`, `493 generic`, `0 missing`.
- **Tradução:** `100` nomes ainda em inglês em `monster-names-pt.ts` e textos de ataques/qualidades especiais ainda em inglês.

### Trilha obrigatória: Habilidades Especiais na IA Tática (decisão de produto)
Criaturas não devem "apenas dar ataque básico" quando sua identidade tática 3.5 depende de habilidades especiais:
- **Já executáveis hoje (23 overlays):** Derrubar pós-mordida + tática de matilha (Lobo / Lobo Atroz), Agarrar Melhorado + Constrição (Cobras Constritoras, Gelatina Ocre, Choker, Otyugh, Chuul), Adesivo + Esmagar (Mímico), Paralisia on-hit com imunidade de elfos (Carniçal), Rapidez (Choker), Incorpóreo (Aparição, Espectro, Sombra).
- **Ondas planejadas na Fase 5 (motor orientado a efeitos + IA tática):**
  1. **Onda M1 (fixes estruturais sem quebrar saves):** recuperar `Dwarf, 1st-Level Warrior`, corrigir parser de CA (70 monstros), separar `core`/`epic`/`psionic` por `editionScope`.
  2. **Onda M2 (manobras e ataques naturais):** Bote (*Pounce*), Dilacerar (*Rend* — Troll), Investida Poderosa (Minotauro), Multi-ataque natural automático a partir de `naturalSlots`, Atropelar (*Trample*), Engolfar (*Engulf* — Cubo Gelatinoso).
  3. **Onda M3 (efeitos com resistência e controle):** Venenos (Aranhas, Ettercap, Víboras), Sopro elemental (Dragões cromáticos/metálicos, Cão Infernal), Olhar petrificante (Basilisco), Teia (Ettercap/Aranhas), Medo/Presença Aterradora, Regeneração e Cura Acelerada.
  4. **Onda M4 (conjuradores e habilidades similares a magia):** seleção tática de magias/SLAs pelos mesmos descritores de efeito usados pelos PCs.

---

## 4. Registro de IDs Legados (Garantia de Retrocompatibilidade)

Todos os IDs abaixo já existem em fichas salvas, arenas, campanhas ou testes e **devem resolver para a mesma entidade canônica** (diretamente ou via `lib/data/compendium/aliases.ts`):

- **Armas (11):** `dagger`, `mace`, `quarterstaff`, `shortspear`, `longsword`, `greatsword`, `battleaxe`, `rapier`, `longbow`, `shortbow`, `light-crossbow` (mais variantes compostas `mw-<id>` e `plus1-<id>`..`plus5-<id>`).
  - *Nota SRD:* `mace` legado corresponde à *Maça pesada* (`heavy-mace`, 1d8, 12 PO) e mantém o ID/alias `mace` preservado.
  - *Divergência 3.0 → 3.5 corrigida na Fase 1B:* `boots-striding` (*Botas de Caminhar e Saltar*) concedia `+10` em Saltar no arquivo legado (regra da edição 3.0); alinhado ao SRD 3.5 oficial (`+5` de competência em Saltar e `+3 m` de deslocamento).
- **Armaduras (9):** `padded`, `leather`, `studded-leather`, `chain-shirt`, `chainmail`, `breastplate`, `banded-mail`, `half-plate`, `full-plate` (mais `mw-*` e `plus1-*..plus5-*`).
- **Escudos (3):** `buckler`, `light-wooden`, `heavy-steel` (mais `mw-*` e `plus1-*..plus5-*`).
- **Itens mágicos específicos (11):** `ring-protection-1`, `ring-force-shield`, `amulet-natural-armor-1`, `amulet-health-2`, `periapt-wisdom-2`, `cloak-resistance-1`, `bracers-armor-1`, `gauntlets-ogre-power`, `gloves-dexterity-2`, `headband-intellect-2`, `boots-striding`.
- **Bens e poções (11):** `potion-cure-light`, `potion-cure-moderate`, `potion-cure-serious`, `alchemists-fire`, `holy-water`, `healers-kit`, `thieves-tools`, `backpack`, `rope`, `rations`, `torch`.
- **Magias (27):** `magic-missile`, `sleep`, `color-spray`, `burning-hands`, `mage-armor`, `shield`, `ray-of-frost`, `cure-light-wounds`, `bless`, `disrupt-undead`, `acid-splash`, `daze`, `resistance`, `touch-of-fatigue`, `shocking-grasp`, `scorching-ray`, `bulls-strength`, `cure-minor-wounds`, `shield-of-faith`, `inflict-light-wounds`, `cure-moderate-wounds`, `fireball`, `ice-storm`, `cone-of-cold`, `cure-serious-wounds`, `cure-critical-wounds`, `flame-strike`.
- **Classes (8):** `fighter`, `cleric`, `rogue`, `wizard`, `ranger`, `barbarian`, `paladin`, `sorcerer`.
- **Raças (7):** `human`, `dwarf`, `elf`, `gnome`, `half-elf`, `half-orc`, `halfling`.
- **Perícias (21):** `climb`, `jump`, `swim`, `hide`, `move-silently`, `tumble`, `escape-artist`, `open-lock`, `concentration`, `search`, `knowledge`, `spellcraft`, `heal`, `listen`, `spot`, `diplomacy`, `bluff`, `intimidate`, `sense-motive`, `disable-device`, `ride`.
- **Aliases legados de monstros (6):** `kobold`, `goblin`, `skeleton`, `orc`, `zombie`, `hobgoblin`.

**Regra de erro explícito:** nenhum resolver do compêndio pode fazer fallback silencioso (ex.: trocar ID desconhecido por `dagger` ou `none`). IDs desconhecidos lançam `UnknownCompendiumEntryError` em resolução estrita e retornam `null` em busca opcional.

---

## 5. Decisões de Arquitetura Fechadas com o Produto

1. **Tradução PT-BR em ondas:** 100% da base aberta entra estruturada e pesquisável com nomes, metadados, tabelas e glossário canônico em PT-BR (`translation.status: "structured-pt"`), enquanto descrições longas avançam para `"reviewed-pt"` em ondas priorizadas (equipamentos + magias 0–3 → magias 4–6 + itens mágicos comuns → magias 7–9 + itens raros/artefatos + monstros/regras), sempre exibindo o texto OGL original recolhível quando em revisão.
2. **Classes de Prestígio e Multiclasse obrigatórias (Fase 4a + 4b):**
   - **Fase 4a:** fechar as **11 classes base** (Druida, Bardo, Monge + conjuração de Paladino/Ranger), **36 perícias**, **grimório/preparação/conhecidas** completos, **slots corporais 3.5 completos** e preparar `CharacterBuild.classes?: { classId: string; level: number }[]` de forma retrocompatível com `classId`/`level`.
   - **Fase 4b:** implementar **multiclasse** e as **15 Classes de Prestígio abertas do SRD 3.5** (*Arqueiro Arcano, Trapaceiro Arcano, Arquimago, Assassino, Algoz, Discípulo do Dragão, Duelista, Defensor Anão, Cavaleiro Arcano, Hierofante, Andarilho do Horizonte, Mestre do Conhecimento, Teurgo Místico, Dançarino das Sombras, Taumaturgo*), com validação de pré-requisitos e progressão de `+1 nível de classe conjuradora`.
3. **Isolamento de bundle e saves:**
   - Índice enxuto (`generated/index.json`) separado das descrições completas (`generated/entries.json` / futuro sharding por domínio) para não inflar o bundle da Arena/Mesa.
   - `loot.ts` continuará filtrando somente itens seguros/executáveis na Arena.
   - `writeBuildAndSnapshot` será revisado na Fase 3 para não sobrescrever snapshots de arenas PvP ou partidas já encerradas.

---

## 6. Estimativa Baseada em Contagens Reais (Checkpoints)

| Etapa | Escopo concreto | Volume real de dados / código |
|---|---|---|
| **Fase 0 + Núcleo Fase 1** *(este checkpoint)* | Auditoria automatizada, OGL 1.0a, contrato Zod, glossário, compositor de equipamentos, importador determinístico + **lote vertical (4 entradas)** integrado aos adaptadores e testes | 4 entradas verticais + contratos/testes + docs |
| **Fase 1B — Importação total de Equipamentos e Itens** | 83 armas, 27 armaduras/escudos, 6 materiais, 184 bens/troca, 85 poções/óleos, 46 anéis, 36 bastões, 21 cajados, 83 varinhas, 187 maravilhosos, 54 específicos, 127 hab. especiais, 29 amaldiçoados, 14 artefatos | ~950 definições canônicas + tabelas de composição |
| **Fase 1C — Importação total de Magias, Talentos, Perícias, Classes e Regras** | 608 magias (0–9, 7 classes + 22 domínios), 114 talentos, 36 perícias, 11 classes base, 15 prestígio, 7 raças, 33 condições + verbetes de regras + fixes dos monstros (`Dwarf` + 70 CAs) | ~820+ verbetes + 681 monstros saneados |
| **Fase 2 — Livro de Regras (`/compendio`)** | Navegação `/compendio`, busca global bilíngue PT/EN paginada, filtros, cards detalhados, painel lateral contextual na ficha/loja/combate, selos de suporte e aviso OGL | UI + rotas de consulta sob demanda |
| **Fase 3 — Economia Autoritativa e Loja Universal** | Reestruturação do `CharacterShop.tsx`, loja pós-criação, inventário por instâncias/cargas/slots completos, compositor visual de itens mágicos/materiais, API transacional com idempotência + ledger | Schema DB aditivo + API + UI |
| **Fase 4A — Ficha 1–20, 11 Classes Base e Grimório** | Druida/Bardo/Monge, magias de Paladino/Ranger, 36 perícias, grimório vs. preparo vs. espontâneo, CD por escola/atributo, validação de Valandil Elarion nv 16/18 | Regras + Wizard + Ficha |
| **Fase 4B — Multiclasse e 15 Classes de Prestígio** | Progressão multiclasse (`classes[]`), 15 classes de prestígio SRD, pré-requisitos formais, `+1 nível de conjurador`, listas de Assassino/Algoz | Regras + Wizard/Level-up + Ficha |
| **Fase 5 — Motor Orientado a Efeitos + IA Tática de Monstros** | Efeitos tipados (`ActiveEffect`), empilhamento de bônus 3.5, ondas de magias 0–3 → 4–6 → 7–9, consumíveis/cargas e habilidades especiais de monstros na IA tática | Motor `checks-v4` + IA tática + testes |
| **Fase 6 — Campanha/Mesa e Políticas do Mestre** | Regras privadas da mesa, política de loja por campanha, identificação de itens, registro manual do mestre, versionamento de save e isolamento PvP | Integração `/mesa` + saves |
| **Fase 7 — Auditoria Final** | 100% de cobertura auditada, revisão final das ondas PT-BR, suíte completa Vitest + E2E + build + docs de operação | QA + Release |
