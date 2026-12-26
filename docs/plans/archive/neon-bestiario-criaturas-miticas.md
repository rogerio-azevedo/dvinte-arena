# DVinte — novo lote de miniaturas animadas

**Arquivado em 26/12/2026 — Concluído no escopo de Coruja-urso, Harpia, Medusa e Monte ambulante, commit 2803245 (ancestral da main d39604d); GLBs, catálogo e testes incorporados.** O restante é histórico da execução.

Base: /Users/rogerio/Projetos/dvinte/dvinte. Crie worktree/branch própria a partir da main atual (83a190b ou mais recente). Consulte `lib/data/srd/srd-monsters.json`, `lib/data/srd/monsters.ts` e `lib/minis/monster-tokens.ts` / `kaykit.ts`; confirme IDs canônicos e ausência de modelo próprio antes de criar. A expansão do compêndio está acontecendo em outra branch: não alterar regras, fichas, catálogo de itens, saves, encontros ou dados do SRD. Se houver token publicado para um ID, não duplicar: reportar e escolher outro ID SRD aberto da mesma família não coberto, coordenando para evitar o outro lote.

Use proporções/padrão KayKit Adventurers e Animations CC0 como referência; geometria original low-poly estilizada, formas/cores distintivas e escala coerente com o porte da ficha e o cavaleiro Kay. GLB autocontido, rig articulado, Idle/Walk/Attack/Hit/Death, posição de chão sem deriva, impacto sincronizado com arma/mordida real. Criatura voadora pode ter clipe de voo/hover visual, não criar regra de voo; efeitos/projéteis apenas quando ataque correspondente realmente existe na ficha executável, preservar cue de lançamento e impacto. Se habilidade especial ainda não é simulada, declarar, não inventar lógica. Base de token invisível no tabuleiro; preview fiel na rota /monsters, troca direta sem fallback intermediário.

Entregar arquivos GLB pequenos, manifesto com SHA256 + tamanho, fontes e licença, código reprodutível, registro no catálogo para fichas existentes, testes de clipes, cue, escala e resolução por ID, sem alterar comportamento original de monstros ou outros tokens. Rodar testes focados, Vitest integral, TypeScript/lint/build, inspeção visual lado a lado com cavaleiro e smoke de troca/ataque no navegador. Registrar resultados e commit em branch; **não fazer merge/push/deploy nem limpar worktrees em paralelo**, coordenar a integração e resolver conflitos pontuais após validação.

## Neon — criaturas da floresta e adversários míticos
- **Coruja-urso** (`owlbear`, Grande): plumas e garras, tronco pesado de urso, cabeça de coruja; ataque próprio.
- **Harpia** (`harpy`, Médio): asas e garras de ave, silhueta humanoide; canto apenas se o motor suportar.
- **Medusa** (`medusa`, Médio): serpentes articuladas na cabeça; ataque conforme ficha; petrificação apenas se já suportada.
- **Monte ambulante** (`shambling-mound`, Grande): massa de raízes, musgo e folhas, braços vegetais; golpe pesado.
Não tocar em hidra, quimera, wyvern ou bulette, reservados ao Codex.
