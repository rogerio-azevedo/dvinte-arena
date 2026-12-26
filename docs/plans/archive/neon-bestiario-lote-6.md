# DVinte · Neon Extra High · Bestiário 3D: lote 6

**Arquivado em 26/12/2026 — Concluído no recorte de Worg, Ankheg, Grifo, Basilisco e Mantícora, commit 9c800de (ancestral da main d39604d); GLBs, manifesto e testes incorporados.** O restante é histórico da execução.

Produza cinco novos tokens no repositório DVinte (`~/Projetos/dvinte/dvinte`). Este lote aumenta a variedade de fichas existentes, não altera a campanha nem garante cobertura das 681 fichas. Na auditoria com base `0091707`, o Bestiário publicado tinha 26 GLBs autorais. Bugbear, Ettercap, Troll e Minotauro do lote anterior ainda não constavam da main nem do catálogo; ficam reservados ao `neon-bestiario-lote-5.md`. Não duplique lotes ou agentes já ativos. Confira novamente o remoto, as branches de arte e o registro antes de modelar.

| Modelo | ID SRD existente | ND e porte | Direção artística/ataque |
| --- | --- | --- | --- |
| Worg da mata | `worg` | 2 · Médio 1×1 | Quadrúpede com silhueta angulosa, focinho curto e juba caída; não repintar Lobo, Alfa ou Lobo Atroz. Marcha de 4 patas e bote/mordida. |
| Ankheg dos túneis | `ankheg` | 3 · Grande 2×2 | Inseto de seis patas com placas segmentadas e mandíbulas móveis; mordida pelo perfil executável. Sem inventar escavação, jato de ácido ou agarrão. |
| Grifo das escarpas | `griffon` | 4 · Grande 2×2 | Quatro patas, traseira leonina, asas emplumadas e cabeça de águia. Mordida/golpe de bico; voo visual somente, com pouso e pernas plausíveis. |
| Basilisco das ruínas | `basilisk` | 5 · Médio 1×1 | Réptil baixo de oito patas com crista mineral; marcha articulada e mordida. Não transformar olhar em habilidade de petrificar. |
| Mantícora do desfiladeiro | `manticore` | 5 · Grande 2×2 | Corpo leonino, face monstruosa, asas membranosas e cauda espinhosa, distinta do Grifo. Garra principal. Clip e socket para espinhos apenas se perfil à distância já existir no fluxo executável e puder ser testado sem mudar regras. |

Confira os perfis reais de ataque em `lib/data/srd`; validar ND/porte e ID pelo catálogo da versão, não inferir do nome. Os locais são referências temáticas, não encontros canônicos. Se um modelo já existir, não o substitua: reporte a evidência e avalie Wyvern (`wyvern`, ND 6, Grande 2×2; cauda com ferroada, duas pernas, voo visual sem inventar veneno) como reserva, se ainda não registrado.

## Arte e validação
- Linguagem low-poly KayKit Adventurers / Character Animations, geometria/acessórios realmente distintos e GLBs autocontidos com créditos, licença dos materiais reutilizados, fonte reconstruível, manifesto e SHA-256.
- Cada token: Idle, Walk/Move, Attack, Hit e Death; marcha/voo visual e impacto coerentes com anatomia e ficha; sem deslocamento acumulado. Escala/footprint junto à base do tabuleiro; asas/cauda/patas não interpolam colisão. Se não houver integração de voo tático, use elevação/voo visual com a base lógica intacta. Só configure projétil ou cue que um caminho real do código consuma.
- Registre as fichas existentes em `lib/minis/monster-tokens.ts`. Preserve IDs, fichas, variantes, aliases, fontes, regras, saves, mapa, elenco, áudio e fallback dos demais monstros. Sem novas mecânicas ou configuração.
- Confira GLTFLoader/AnimationMixer para arquivos e clipes, troca direta entre modelos no Bestiário, WebGL 3D real, cue, ataque, reação/queda e matriz de escala/footprint. Faça uma prévia comparativa, smoke e execute Vitest, TypeScript, lint relevante e build normal. Informe o que não foi validado.

## Checkpoint
Use worktree nova de latest `origin/main`, com branch dedicada (ex.: `feat/neon-bestiario-lote-6`); a árvore ativa tem outros trabalhos, não faça stash/clean/switch nela. Após QA, commit apenas arte, integração e testes do lote. Publicação autorizada somente como fast-forward normal, com base remota revalidada e diff exclusivamente do lote; se avançou, integre e revalide em outra worktree e reporte conflito de comportamento; não force, não altere DB nem configuração. Confira Vercel verde, catálogo canônico e hashes HTTP. Reporte base/SHA, cinco IDs, achados, prévia e status real de publicação.
