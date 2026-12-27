# FX opcional de morte em combate — marca estilizada

26/12/2026 · Proposta de UX. Não altera regras, dano, estados, RNG, tokens/GLBs ou rolagens. Ativar implementação somente após revisão e aprovação.

## Experiência
- Na transição confirmada vivo → morto, pequena nuvem de partículas vermelhas estilizadas (0,3–0,6s), seguida de marca discreta plana sob o corpo, sem gore realista. Limitar tamanho à base da miniatura e opacidade; corpo continua visível, label morto continua oculto. Mortos-vivos/constructos ou criaturas sem sangue podem usar poeira/faíscas neutras ou nenhum FX, sem inferir fluido. Nenhuma animação em mera inconsciência/prono/agarrão/morte aparente por mascaramento.
- Controle de acessibilidade “Marcas de derrota” em configurações visuais existente ou toggle local dedicado, independente de música/som. Opt-in, respeitar reduced motion: marca estática somente ou desligada. Limitar draw calls/partículas, desktop/mobile, nenhum asset pesado; sem tap/obstrução e sem raycast.

## Contrato
- Compartilhar a classificação de morte confirmada entre BoardScene e apresentação (estado já projetado por viewer, não dados GM secretos); só evento visível e autorizado, não revelar inimigo invisível/Fog via posição, quantidade, FX ou marca. Nunca deduzir morte pela ausência de token ou HP mascarado. Não disparar ao carregar save com cadáver antigo, re-render, Poderoso, recarregar, reentrar, replay de log, mudança de perspectiva ou remontagem; deduplicar por encounter/session e evento de morte/ator, não por nome/token. Uma nova morte após ressurreição válida pode disparar uma vez nova.
- Quando morte se revelar após ataque, sincronizar com impacto/fall já existente, relógio de apresentação (não regra); não criar áudio, espera, avanço de turno, sorte ou evento de motor. Ao mudar cena, limpar todas as geometrias/materiais/timers; se alvo perde visibilidade, ocultar a marca junto da visão; no reset de overlay preservar somente FX legítimo e não ressuscitar labels. Marcas persistentes no chão são opcionais somente dentro da cena; nenhuma informação nova no save/DB.
- Preservar colisor válido do tabuleiro e seleção/células; efeito gráfico em grupo sem picking/interação. Não criar marcas fora do mapa ou em voo sem superfície adequada.

## Fases e critérios
A: implementação isolada BoardScene/novo módulo FX puro + toggle visual, sem engine/P3/R1/R2/GLBs. Testes: morto vs inconsciente, transição 1x, replay/reload, mesma unidade revive e morre legitimamente, seleção/pointer-events, oculto/perspectivas, cleanup e reduced motion. B: QA Chrome desktop 1280/mobile 390, Arena/História e Mesa duas perspectivas sintéticas, orçamento de frame e limite de partículas; full/TS/lint/build serial, revisão independente. Só publicar após aprovação e preservar opção de desligar.
