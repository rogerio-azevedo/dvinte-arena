# Valdória — cinematográficas VI–XII

Registro técnico de mídia; o plano narrativo é `docs/plans/valedoria-capitulos-04-12.md`.

## Corte visual VI–VIII (QA, voz pendente de aprovação)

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

H.264, yuv420p, 1280×720, 24 fps, fast-start. Pôsteres WebP extraídos de cada primeiro take.
Cada take e cada corte final foi vistoriado em três frames; a decodificação integral com FFmpeg
não retornou erros. VI otimizado a CRF 21 com limite de 5,5 Mbps, mantendo a qualidade visual.
Os posters e vídeos são referenciados somente na abertura do capítulo; escolhas, cenas posteriores,
mapas, combate e recompensas não mudam. O player conserva texto fallback e permite pular vídeo.

Aprovação auditiva e possíveis ajustes de locução permanecem pendentes; não há faixa de áudio embutida
nos arquivos públicos deste checkpoint.
