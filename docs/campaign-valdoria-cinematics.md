# Valdória — cinematográficas VI–XII

Registro técnico de mídia; o plano narrativo é `docs/plans/valedoria-capitulos-04-12.md`.

## Corte visual VI–XII (QA, voz pendente de aprovação)

Os três takes Flow fornecidos por capítulo foram unidos por cortes diretos, em sequência narrativa.
Sem música adicionada. As versões públicas deste checkpoint são **mudas**, com texto PT-BR do roteiro
incorporado em duas linhas, pois a locução/ausência de música da pista original ainda exige
aprovação auditiva. As alternativas originais com áudio e os SRTs ficam fora do Git/public
para revisão; não confundir este checkpoint com locução aprovada.

| Capítulo | Takes Flow | Arquivo público | Duração | Tamanho |
|---|---|---|---|---|
| VI — Floresta esquecida | VI-01_3ba204cf, VI-02_2babb32a, VI-03_7c353f89 | ch06-intro.mp4 | 23,417 s | 15,53 MB |
| VII — Desfiladeiro | T01_VII-01_1eee7aae, T02_VII-02_0501fd21, T03_VII-03_29bba77e | ch07-intro.mp4 | 24 s | 8,73 MB |
| VIII — Torre de Racha-Pedra | VIII-01_61c31ba0, VIII-02_de0f0225, VIII-03_7c8eca72 | ch08-intro.mp4 | 24 s | 8,54 MB |
| IX — Passagem inundada | IX-01_8ac4a64c, IX-02_275691f1, IX-03_b1b6df99 | ch09-intro.mp4 | 24 s | 8,44 MB |
| X — Cidade sitiada | X-01_636124db, X-02_a0d84f9c, X-03_2697c665 | ch10-intro.mp4 | 24 s | 6,67 MB |
| XI — Último sineiro | XI-01_6b662e74, XI-02_17bc1768, XI-03_495a1c1a | ch11-intro.mp4 | 24 s | 6,62 MB |
| XII — Coração do abismo | XII-01_d377ea8d, XII-02_c2ae1351, XII-03_8eaa9c22 | ch12-intro.mp4 | 24 s | 6,77 MB |

H.264, yuv420p, 1280×720, 24 fps, fast-start. Pôsteres WebP extraídos de cada primeiro take.
Cada take e cada corte final foi vistoriado em três frames; a decodificação integral com FFmpeg
não retornou erros. VI otimizado a CRF 21 com limite de 5,5 Mbps, mantendo a qualidade visual.
Os posters e vídeos são referenciados somente na abertura do capítulo; escolhas, cenas posteriores,
mapas, combate e recompensas não mudam. O player conserva texto fallback e permite pular vídeo.

Aprovação auditiva e possíveis ajustes de locução permanecem pendentes; não há faixa de áudio embutida
nos arquivos públicos deste checkpoint.
