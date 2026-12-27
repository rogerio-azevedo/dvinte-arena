# Valdória — artes de decisões narrativas (Cap. 6–12)
**27/12/2026 · revisão visual solicitada por Rogério · base cd474c3a · Capítulo 6 concluído localmente (9/9 artes WebP reais integradas e verificadas; Cap. 7–12 pendentes; sem publicação/push).**

## Diagnóstico
Nos capítulos 6–12, 15 cenas de escolha (3 no Cap. 6, 2 por capítulo restante) tinham 45 referências de imagem (15 banners, 30 cartões) apontando para `CHxx_FALLBACK_MEDIA` (`/campaign/valedoria/ground/*` ou `/maps/*.jpg`). Nos caps. 2/5 já existiam referências específicas em `scenes/`; caps. 3/4 também possuem artes próprias de branches, cena e charada. O poster cinematográfico existente `scenes/ch06-poster.webp` (1280×720) foi preservado exclusivamente na abertura `forest-arrival`. No Capítulo 6, o fluxo local de geração integrada (`image-generator` / Nano Banana) e conversão WebP (`ffmpeg` + `cwebp -q 84 -m 6`) foi confirmado e aplicado às 9 referências das 3 cenas de escolha (`forest-approach`, `forest-choice`, `forest-nest-clue`); os capítulos 7–12 (36 referências restantes) seguem pendentes para lotes próprios.

## Prioridade A — 6 artes originais (Cap. 6)
| Cena | Uso | Arte/brief | Estado |
|---|---|---|---|
| forest-approach — Emboscada na trilha das raízes | Banner | `scenes/ch06-approach-roots.webp` — floresta antiga, gargalo de raízes tombadas, teias prateadas, luz legível, sem inimigos/segredos | Concluída e integrada (`1280×720`, 313 KB, WebP real, inspecionada em 1280/390) |
| forest-approach | flank-roots | `scenes/ch06-route-north-ridge.webp` — crista elevada ~1,5 m, rampa lateral, visão da área inferior com teias, perspectiva que mostra a diferença de nível | Concluída e integrada (`960×540`, 187 KB, WebP real, inspecionada em 1280/390) |
| forest-approach | safe-trail | `scenes/ch06-route-west-trail.webp` — caminho firme e amplo, terreno contínuo, árvores/pedras laterais para cobertura mútua, teias fora do trajeto | Concluída e integrada (`960×540`, 183 KB, WebP real, inspecionada em 1280/390) |
| forest-choice — Dara e o curandeiro isolado | Banner | `scenes/ch06-dara-crossroads.webp` — guardiã adulta com cajado, aponta postes de madeira entalhados folha/pedra/erva, bifurcação na mesma floresta | Concluída e integrada (`1280×720`, 277 KB, WebP real, inspecionada em 1280/390) |
| forest-choice | missão Nilo | `scenes/ch06-route-nilo-shelter.webp` — abrigo coberto de hera ao lado do trilho de raízes e ervas, urgência, sem mostrar curandeiro ou resultado | Concluída e integrada (`960×540`, 176 KB, WebP real, inspecionada em 1280/390) |
| forest-choice | rumo à garganta | `scenes/ch06-route-stone-gorge.webp` — marca da pedra no poste, sulcos de carroça, caminho de saída rumo a escarpas distantes | Concluída e integrada (`960×540`, 173 KB, WebP real, inspecionada em 1280/390) |

Estilo comum: fantasy realista cinematográfico, câmera ao nível dos olhos, paisagem 16:9, musgo/bark/folhas e raios de luz suaves, composição distinta entre opções e motivo legível no recorte mobile; sem texto, nomes, logos, marca d'água, spoilers, inimigo oculto ou mapa top-down. Fluxo suportado confirmado localmente via ImageGen integrado (Nano Banana gravando direto no disco local; picos 503 transitórios contornados com ritmo de 1 imagem por vez) + conversão determinística `ffmpeg` (Lanczos) e `cwebp -q 84 -m 6` (heroes `1280×720`, cards `960×540`); originais preservados em `/tmp/dv2712-6/originals/` fora do Git.

## Prioridade B — Cap. 6 concluído (`forest-nest-clue`, 3 artes) e demais capítulos pendentes (Cap. 7–12, 36 referências)
Cada linha exige arte narrativa de banner e duas alternativas distintas.
| Cap | ID / título | Assuntos das escolhas (sem revelar consequência) | Estado |
|---|---|---|---|
| 6 | forest-nest-clue — À beira do ninho da Tecelã | Banner `scenes/ch06-nest-clue.webp` (`1280×720`, 275 KB); terraço de raízes norte `scenes/ch06-route-nest-ridge.webp` (`960×540`, 163 KB); corredor firme sul `scenes/ch06-route-nest-corridor.webp` (`960×540`, 148 KB) | Concluída e integrada (WebP real, sem inimigos/spoilers, inspecionada em 1280/390) |
| 7 | gorge-approach — Asas sobre a passagem estreita | Arco de pedra sul, teto baixo; patamar de ardósia norte | Pendente (lote Cap. 7) |
| 7 | gorge-choice — Eron e as doze marcas das sentinelas | Copiar runas/acesso pedreiros; galeria seca sul | Pendente (lote Cap. 7) |
| 8 | tower-approach — Assalto ao pátio de Racha-Pedra | Brecha/rampa muralha; portão principal | Pendente (lote Cap. 8) |
| 8 | tower-choice — Silva e o livro da escolta | Galeria de serviço/livro; portas da câmara | Pendente (lote Cap. 8) |
| 9 | aqueduct-approach — Câmara de manutenção inundada | Passarela seca alta norte; corredor pilares oeste | Pendente (lote Cap. 9) |
| 9 | aqueduct-choice — Tavio e a rota seca dos evacuados | Marcação carvão/passarela alta; passarela inferior reservatório | Pendente (lote Cap. 9) |
| 10 | city-approach — Barricada do bairro baixo | Passarela dos guardas; avenida calçada | Pendente (lote Cap. 10) |
| 10 | city-choice — Capitã Maíra e o pátio dos refugiados | Avisar refugiados e degraus altos; avenida/campanário | Pendente (lote Cap. 10) |
| 11 | bell-approach — Salão dos autômatos de bronze | Galeria das Cordas norte; salão inferior | Pendente (lote Cap. 11) |
| 11 | bell-choice — Diante do último sineiro | Ouvir Odran; custódia imediata | Pendente (lote Cap. 11) |
| 12 | abyss-approach — O limiar da fenda | Terraço de Alicerces; Arco Antigo sul | Pendente (lote Cap. 12) |
| 12 | abyss-choice — Como Valdória se lembrará desta noite | Memorial aberto; registros à família e guardiões | Pendente (lote Cap. 12) |

## Integração e gates (Capítulo 6 verificado)
- Alterados apenas `posterUrl` e `imageUrl` das 3 cenas de decisão (`forest-approach`, `forest-choice`, `forest-nest-clue`) e o mapa `CHAPTER06_DECISION_MEDIA` em `lib/campaign/ch06.ts`. `CHAPTER06_MEDIA_CONTRACT`, `ch06-poster.webp`, `ch06-intro.mp4`, `ground/`, `maps/`, mapas/obstáculos, IDs, eventos, recompensas, rotas, regras e save permaneceram inalterados.
- Ponto de conexão isolado: `CampaignJourneyPanel.tsx` (`alt={stage.title}` e `alt={option.label}`) e `components/coop/Journey.tsx` já emitem `alt` descritivo por cena/opção; campos opcionais `posterAlt`/`imageAlt` em `lib/campaign/types.ts` e nos painéis compartilhados não foram alterados nesta frente paralela para evitar conflitos em tipos globais/componentes comuns.
- Validação executada no Cap. 6:
  - Binários WebP reais (`RIFF....WEBP`), dimensões exatas (`1280×720` nos 3 banners, `960×540` nos 6 cartões), 3 arquivos/SHA-256 distintos por decisão e 9 distintos no total, zero uso de `ground/`, `/maps/` ou reuso de `ch06-poster.webp` (`lib/campaign/ch06.test.ts`).
  - Renderização e invariância de escolha/progresso no `CampaignJourneyPanel` (solo) e `Journey` (co-op) (`components/campaign/CampaignCh06Journey.test.tsx`, `components/campaign/CampaignClient.test.tsx`, `lib/campaign/journey.test.ts`).
  - Inspeção visual real em Chrome headless (`1280×960` desktop 2 colunas e `390×844` mobile empilhado, `aspect-[21/9]` no banner e `aspect-[16/9]` nos cartões, zero overflow horizontal) servindo o `CampaignJourneyPanel` real compilado com Tailwind v4 (`app/globals.css`) e os WebPs da worktree na porta exclusiva `3316` (`/tmp/dv2712-6/screenshots/forest-*-{1280,390}.png`). Observação de ambiente: `next dev` na worktree com `node_modules` symlink externo falhou no Turbopack (root hermetic) e no `--webpack` por `node:crypto` pré-existente em `lib/game/gm-campaign/loot.ts`; nenhum arquivo de configuração ou de outra frente foi alterado.
- Sem push, deploy ou merge; pronto para revisão humana/QA final antes da publicação.
