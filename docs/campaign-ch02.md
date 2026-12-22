# Capítulo 2 — Moinho abandonado

Branch de implementação: feat/campaign-ch02. Escopo exclusivo da campanha local/Hotseat.

- O save v1 continua no mesmo formato e chave; apenas ganha um campo opcional `journeys`. Vitórias e recompensas narrativas antigas do capítulo 1 não são recalculadas retroativamente.
- Capítulo 2 só desbloqueia após concluir o capítulo 1. Cenas textuais e decisões são salvas imediatamente; o percurso exige derrotar a emboscada e o capataz. A busca por Tomé é opcional, inclusive após derrota. NPCs e etapas não exigem gravações no backend.
- Cada encontro possui ID, seed/contador de tentativas, snapshot do grupo e recompensa própria. Derrota não concede prêmio; repetir restaura o snapshot daquele encontro, preservando resultados anteriores. Vitória aplica XP e loot pelas regras existentes e consome itens efetivamente utilizados. A chave de cada encontro evita duplicação após refresh ou callback repetido.
- Inventário permite equipar/desequipar nas fichas locais entre encontros, sem API global. O grupo fica fixo a partir do capítulo 2, e a repetição do capítulo 1 é bloqueada nesse momento para não sobrescrever progressão.
- O capítulo 2 usa tokens já existentes, com ficha do SRD e quantidades proporcionais ao tamanho do grupo e pequeno ajuste por nível. Não é ainda o sistema geral de quatro dificuldades e níveis 1–20.
- O capítulo 3 permanece bloqueado; prosa e imagens existentes fazem fallback enquanto os vídeos próprios do capítulo não chegam. O roteiro do capítulo 2 é separado do motor de sequência.
- Testes: preservação v1, layouts, tokens, vitória/reload idempotente, derrota/retry, aceitação/recusa, abandono e conclusão. O teste de UI simula resultados das batalhas; não substitui uma partida real de equilíbrio.
