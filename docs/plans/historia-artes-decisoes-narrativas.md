# Valdória — artes de decisões narrativas (Cap. 6–12)
**27/12/2026 · revisão visual solicitada por Rogério · base 7743c514 · bloqueio de transferência; nenhuma arte publicada.**

## Diagnóstico
Nos capítulos 6–12, 15 cenas de escolha (3 no Cap. 6, 2 por capítulo restante) têm 45 referências de imagem (15 banners, 30 cartões). Todas usam `CHxx_FALLBACK_MEDIA` que apontam para texturas de chão `/campaign/valedoria/ground/*` ou fundos de mapa `/maps/*.jpg`, e não as escolhas narrativas. Nos caps. 2/5 há referências específicas em `scenes/`; caps. 3/4 também possuem artes próprias de branches, cena e charada. O poster cinematográfico existente `scenes/ch06-poster.webp` foi inspecionado: floresta com trilho estreito úmido, sem o gargalo de teias, crista alta, Dara, abrigo de Nilo ou bifurcação. Não distingue as opções. O inventário de assets não encontrou imagens próprias dessas decisões. Reutilizar a arte genérica não resolve a causa.

## Prioridade A — 6 artes originais (Cap. 6)
| Cena | Uso | Arte/brief | Estado |
|---|---|---|---|
| forest-approach — Emboscada na trilha das raízes | Banner | `scenes/ch06-approach-roots.webp` — floresta antiga, gargalo de raízes tombadas, teias prateadas, luz legível, sem inimigos/segredos | Gerada no ImageGen e inspecionada; bytes PNG permaneceram na sessão, transferência ao Mac não concluída |
| forest-approach | flank-roots | `scenes/ch06-route-north-ridge.webp` — crista elevada ~1,5 m, rampa lateral, visão da área inferior com teias, perspectiva que mostra a diferença de nível | Gerada/inspecionada; transferência bloqueada |
| forest-approach | safe-trail | `scenes/ch06-route-west-trail.webp` — caminho firme e amplo, terreno contínuo, árvores/pedras laterais para cobertura mútua, teias fora do trajeto | Gerada/inspecionada; transferência bloqueada |
| forest-choice — Dara e o curandeiro isolado | Banner | `scenes/ch06-dara-crossroads.webp` — guardiã adulta com cajado, aponta postes de madeira entalhados folha/pedra/erva, bifurcação na mesma floresta | Brief; geração não iniciada para evitar desperdício enquanto pipeline bloqueia |
| forest-choice | missão Nilo | `scenes/ch06-route-nilo-shelter.webp` — abrigo coberto de hera ao lado do trilho de raízes e ervas, urgência, sem mostrar curandeiro ou resultado | Brief |
| forest-choice | rumo à garganta | `scenes/ch06-route-stone-gorge.webp` — marca da pedra no poste, sulcos de carroça, caminho de saída rumo a escarpas distantes | Brief |

Estilo comum: fantasy realista cinematográfico, câmera ao nível dos olhos, paisagem 16:9, musgo/bark/folhas e raios de luz suaves, composição distinta entre opções e motivo legível no recorte mobile; não incluir texto, nomes, logos, marca d'água, spoilers, inimigo oculto ou mapa top-down. Usar ImageGen integrado, criar arquivos WebP otimizados (hero ~1280px, cards ~960px) e manter os originais em evidências quando houver transferência autorizada. A transferência de PNG grande pelo terminal Mac foi recusada por tamanho de revisão e uma tentativa integral no Cloud não retornou e foi interrompida; nenhum arquivo/Library ID foi confirmado. Não repetir tentativas de fragmentação ou gerar novas variantes até existir fluxo suportado de arquivo.

## Prioridade B — demais cenas encontradas (39 referências)
Cada linha exige arte narrativa de banner e duas alternativas distintas.
| Cap | ID / título | Assuntos das escolhas (sem revelar consequência) |
|---|---|---|
| 6 | forest-nest-clue — À beira do ninho da Tecelã | Terraço de raízes norte; corredor firme sul |
| 7 | gorge-approach — Asas sobre a passagem estreita | Arco de pedra sul, teto baixo; patamar de ardósia norte |
| 7 | gorge-choice — Eron e as doze marcas das sentinelas | Copiar runas/acesso pedreiros; galeria seca sul |
| 8 | tower-approach — Assalto ao pátio de Racha-Pedra | Brecha/rampa muralha; portão principal |
| 8 | tower-choice — Silva e o livro da escolta | Galeria de serviço/livro; portas da câmara |
| 9 | aqueduct-approach — Câmara de manutenção inundada | Passarela seca alta norte; corredor pilares oeste |
| 9 | aqueduct-choice — Tavio e a rota seca dos evacuados | Marcação carvão/passarela alta; passarela inferior reservatório |
| 10 | city-approach — Barricada do bairro baixo | Passarela dos guardas; avenida calçada |
| 10 | city-choice — Capitã Maíra e o pátio dos refugiados | Avisar refugiados e degraus altos; avenida/campanário |
| 11 | bell-approach — Salão dos autômatos de bronze | Galeria das Cordas norte; salão inferior |
| 11 | bell-choice — Diante do último sineiro | Ouvir Odran; custódia imediata |
| 12 | abyss-approach — O limiar da fenda | Terraço de Alicerces; Arco Antigo sul |
| 12 | abyss-choice — Como Valdória se lembrará desta noite | Memorial aberto; registros à família e guardiões |

## Integração e gates
Alterar apenas `posterUrl` e `imageUrl` das cenas autorizadas em `lib/campaign/ch06.ts` (lotes posteriores nos próprios capítulos); adicionar alt text específico compatível com o contrato de cena/cartão quando necessário. Não sobrescrever assets, capas/vídeos existentes, `ground/`, `maps/`, mapas/obstáculos, IDs, eventos, recompensas, rotas, regras ou save. Validar todos paths e dimensões, 3 imagens distintas por decisão, screenshot 1280/390 em UI real com leitura do texto, escolha e progresso invariantes, focais de capítulos e JourneyPanel. Nova arte não revela uma entidade/resultado que o texto ainda não apresenta. Reavaliar a adequação do conteúdo existente antes de gastar novas gerações, começando pelas 6 artes do Cap. 6. Sem publicar até QA e aprovação.
