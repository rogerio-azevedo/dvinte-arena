# Valdória — cinematográficas VI–XII

Registro técnico de mídia; o plano narrativo é `docs/plans/valedoria-capitulos-04-12.md`.

## Cinemáticas VI–XII — imagem e locução Charon

Os três takes Flow fornecidos por capítulo foram unidos por cortes diretos, em sequência narrativa.
Texto PT-BR do roteiro incorporado em duas linhas. O áudio público é exclusivamente a locução
seca Charon, fornecida por Flow como sete faixas TTS de 24 s, sem misturar a pista de áudio
dos takes visuais. As versões mudas, os previews de áudio original e os SRTs permanecem fora
do Git/public. Não foi adicionada música nem ambiente. A origem da pista, a análise de sinal e
a sincronia foram verificadas; a escuta humana/transcrição literal permanece pendente.

| Capítulo | Takes Flow | Arquivo público | Duração | Tamanho (narrado) |
|---|---|---|---|---|
| VI — Floresta esquecida | VI-01_3ba204cf, VI-02_2babb32a, VI-03_7c353f89 | ch06-intro.mp4 | 23,417 s | 15,88 MB |
| VII — Desfiladeiro | T01_VII-01_1eee7aae, T02_VII-02_0501fd21, T03_VII-03_29bba77e | ch07-intro.mp4 | 24 s | 9,12 MB |
| VIII — Torre de Racha-Pedra | VIII-01_61c31ba0, VIII-02_de0f0225, VIII-03_7c8eca72 | ch08-intro.mp4 | 24 s | 8,89 MB |
| IX — Passagem inundada | IX-01_8ac4a64c, IX-02_275691f1, IX-03_b1b6df99 | ch09-intro.mp4 | 24 s | 8,89 MB |
| X — Cidade sitiada | X-01_636124db, X-02_a0d84f9c, X-03_2697c665 | ch10-intro.mp4 | 24 s | 7,06 MB |
| XI — Último sineiro | XI-01_6b662e74, XI-02_17bc1768, XI-03_495a1c1a | ch11-intro.mp4 | 24 s | 7,03 MB |
| XII — Coração do abismo | XII-01_d377ea8d, XII-02_c2ae1351, XII-03_8eaa9c22 | ch12-intro.mp4 | 24 s | 7,17 MB |

H.264, yuv420p, 1280×720, 24 fps, fast-start. Pôsteres WebP extraídos de cada primeiro take.
Cada take e cada corte final foi vistoriado em três frames; a decodificação integral com FFmpeg
não retornou erros. VI otimizado a CRF 21 com limite de 5,5 Mbps, mantendo a qualidade visual.
Os posters e vídeos são referenciados somente na abertura do capítulo; escolhas, cenas posteriores,
mapas, combate e recompensas não mudam. O player conserva texto fallback e permite pular vídeo.

### Locução seca — QA de sinal e integridade

Remux com `-c:v copy`: todos os pacotes de vídeo SHA-256 foram comparados com o master mudo,
sem diferença (mesmos 562 frames no VI e 576 nos demais). Áudio AAC 48 kHz estéreo, normalização
EBU R128 em duas passagens (alvo −16 LUFS, true peak −2 dBTP antes da codificação). A análise
pós-decodificação ficou nesta faixa:

| Capítulo | LUFS integrado | True peak (dBTP) | Final de sinal não silencioso | Duração do vídeo |
|---|---:|---:|---:|---:|
| 06 | -16.18 | -1.95 | 22.079 s | 23.417 s |
| 07 | -16.24 | -1.98 | 22.301 s | 24.000 s |
| 08 | -16.25 | -1.80 | 22.242 s | 24.000 s |
| 09 | -16.33 | -1.75 | 22.207 s | 24.000 s |
| 10 | -16.28 | -1.90 | 22.296 s | 24.000 s |
| 11 | -16.36 | -1.90 | 22.800 s | 24.000 s |
| 12 | -16.37 | -1.87 | 22.923 s | 24.000 s |

Medições objetivas com FFmpeg (silêncio abaixo de −38 dB por ≥ 180 ms): os blocos começam
aproximadamente aos 0,5 s, 8,2 s e 16,2 s. No VI, o último bloco termina cerca de 22,08 s,
antes do final de 23,417 s; somente silêncio final foi aparado. VII–XII conservam 24 s.
Todos os finais são decodificáveis integralmente, sem estouro de pico ou sobreposição de música
adicionada. Escuta de pronúncia, timbre e correspondência literal às legendas não foi realizada;
a origem Charon sem música é a confirmação do gerador e a estrutura temporal confere com o roteiro.
