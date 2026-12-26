# DVinte · Catálogo de Sons da Mesa 3D e Soundboard do Mestre

**Status atualizado em 26/12: BACKLOG/PARCIAL.** Soundboard/ambiência existem; qualidade auditiva e aceitação do redesign permanecem abertas. Não confundir áudio dos efeitos de mesa com as cinematográficas narradas.

**Status:** pesquisa concluída + proposta de catálogo v1.0 · **Integração:** [exploracao-pericias-interacao.md](./exploracao-pericias-interacao.md) e [modo-campanha-mestre.md](./modo-campanha-mestre.md).

---

## 1. Arquitetura sonora de mesa (3 camadas)

Inspirado nas ferramentas referência de RPG de mesa (**Tabletop Audio SoundPad**, **Syrinscape** e **Pocket Bard**), o áudio da Mesa 3D funciona melhor separado em **3 camadas independentes** — evitando poluição sonora e permitindo que estímulos sutis realmente se destaquem:

| Camada | Papel na mesa | Comportamento no DVinte |
|---|---|---|
| **1. Atmosfera (Loops)** | Define *"onde estamos"* (fogueira crepitando, noite na floresta, goteira de masmorra, chuva). | Loop contínuo em volume baixo com mixer de até 2–3 camadas simultâneas. Cria o "silêncio vivo" sobre o qual o jogador percebe alterações. |
| **2. Estímulos de Percepção (Sutis)** | Sinais curtos que o jogador precisa **notar de verdade** (estalo de galho, passos nas folhas secas, correntes ao longe, tampa de baú rangendo). | Disparo único com pan estéreo da célula de origem, filtrado por audiência (`Só vigia`, `Acordados`, `Todos`). Abre janela secreta de percepção (Ouvir CD) — **se o jogador não reagir, nenhum dado rola**. |
| **3. Impacto & Clímax (One-shots)** | Pontua momentos dramáticos (uivo de lobo, rugido de dragão, trovão, 13º toque do sino, grade de ferro caindo). | Disparo imediato de efeito dramático para todos na cena (sem exigir teste, a menos que o mestre marque como estímulo de percepção). |

---

## 2. Catálogo curado — 48 sons essenciais em 7 categorias

Projetado para cobrir a grande maioria das sessões de D&D 3.5 e a campanha *O Último Sino de Valdória*:

### 2.1 Floresta & Acampamento (8)
| ID | Nome | Camada | Uso típico / Percepção |
|---|---|---|---|
| `campfire-loop` | Fogueira crepitando | Atmosfera (loop) | Base do acampamento à noite |
| `night-forest-loop` | Noite na floresta (grilos e brisa) | Atmosfera (loop) | Base noturna de clareira e estradas |
| `twig-snap` | **Estalo de galho quebrado** | Estímulo (Ouvir CD 12) | Criatura se aproximando pela mata |
| `footsteps-dry-leaves` | **Caminhar nas folhas secas** | Estímulo (Ouvir CD 12) | Passos furtivos ao redor do acampamento |
| `footsteps-mud` | Passos na lama / barro | Estímulo (Ouvir CD 11) | Trilha chuvosa, pântano, canal do moinho |
| `bush-rustle` | Arbusto / folhagem sendo afastada | Estímulo (Ouvir CD 13) | Alguém espiando ou flanqueando |
| `owl-hoot` | Coruja noturna distante | Impacto / Ambiente | Quebra de silêncio e falso alarme natural |
| `fire-pop` | Estalo de brasa / lenha na fogueira | Ambiente / Falso alarme | Tensão natural para não deixar todo som ser perigo |

### 2.2 Criaturas & Ameaças (9)
| ID | Nome | Camada | Uso típico / Percepção |
|---|---|---|---|
| `wolf-howl-distant` | **Uivo de lobo ao longe** | Impacto / Estímulo (CD 10) | Caçada noturna se aproximando do acampamento |
| `wolf-pack-howl` | **Matilha uivando em resposta** | Impacto | Escalonamento de tensão na mata |
| `beast-growl-low` | **Rosnado baixo na escuridão** | Estímulo (Ouvir CD 11) | Predador já na borda da clareira |
| `monster-roar-heavy` | **Rugido de fera / monstro grande** | Impacto | Chefe, urso-coruja, ogro ou criatura alfa |
| `dragon-roar` | **Rugido dracônico** | Impacto | Encontro épico / aparição de dragão |
| `goblin-snicker` | Guincho / risadinha de goblin ou kobold | Estímulo (Ouvir CD 12) | Emboscada na estrada ou nas minas |
| `heavy-wings` | Bater de asas pesadas | Estímulo / Impacto (CD 11) | Criatura alada sobrevoando o acampamento |
| `claws-stone` | Garras arranhando pedra | Estímulo (Ouvir CD 13) | Carniçal ou fera em corredores de cripta |
| `skeleton-rattle` | Ossos chacoalhando | Estímulo (Ouvir CD 12) | Mortos-vivos se levantando no escuro |

### 2.3 Masmorra, Cripta & Subterrâneo (8)
| ID | Nome | Camada | Uso típico / Percepção |
|---|---|---|---|
| `dungeon-drip-loop` | Goteira ecoando na pedra | Atmosfera (loop) | Base de cavernas, minas e criptas |
| `chains-drag` | **Correntes pesadas arrastando** | Estímulo (Ouvir CD 11) | Prisioneiros nas minas ou mortos-vivos acorrentados |
| `chains-rattle` | **Correntes metálicas chacoalhando** | Estímulo (Ouvir CD 12) | Movimento súbito em cela ou corredor lateral |
| `door-wood-creak` | Porta pesada de madeira rangendo | Estímulo / Impacto (CD 11) | Alguém entrando na sala ou abrindo esconderijo |
| `stone-grind` | Pedra arrastando (passagem / sarcófago) | Estímulo / Impacto (CD 12) | Mecanismo secreto ou tumba se abrindo |
| `portcullis-drop` | Grade de ferro caindo | Impacto | Armadilha de corredor fechando a saída |
| `rats-skitter` | Ratos correndo pela pedra | Estímulo / Ambiente (CD 14) | Falso alarme ou criatura perturbando a galeria |
| `mine-pickaxe-echo` | Eco metálico / picaretas distantes | Estímulo (Ouvir CD 13) | Minas de Cobre e patrulhas subterrâneas |

### 2.4 Armadilhas, Objetos & Furtividade (7)
| ID | Nome | Camada | Uso típico / Percepção |
|---|---|---|---|
| `pressure-plate-click` | Clique seco de placa de pressão | Estímulo / Gatilho (CD 14) | Instante antes da armadilha disparar |
| `rope-mechanism-snap` | Corda / engrenagem estalando | Estímulo (Ouvir CD 13) | Armadilha ou ponte cedendo |
| `arrow-whiz` | Flecha / dardo zunindo no ar | Impacto | Emboscada à distância ou armadilha de parede |
| `chest-lid-creak` | **Tampa de baú rangendo sutilmente** | Estímulo (Ouvir CD 14) | Mímico se ajeitando ou baú violado |
| `coins-jingle` | Saco de moedas tilintando | Furtividade / Interação | Ladino, saque ou suborno |
| `blade-unsheathe` | Lâmina sendo sacada da bainha | Estímulo / Clímax (CD 11) | Alguém preparando ataque nas sombras |
| `glass-shatter` | Frasco / vidro quebrando | Impacto | Poção, alquimia ou alarme involuntário |

### 2.5 Clima & Natureza (5)
| ID | Nome | Camada | Uso típico / Percepção |
|---|---|---|---|
| `rain-light-loop` | Chuva fina nas folhas | Atmosfera (loop) | Dificulta Ouvir e cria clima tenso |
| `storm-wind-loop` | Vento forte / tempestade | Atmosfera (loop) | Ponte, penhasco, noite tempestuosa |
| `thunder-distant` | Trovão distante ribombando | Impacto | Anúncio de tempestade ou presságio |
| `thunder-close` | Trovão próximo / raio | Impacto | Clímax dramático ou clarão súbito |
| `rockslide-small` | Cascalho / pedras rolando | Estímulo (Ouvir CD 12) | Alguém descendo encosta ou caverna instável |

### 2.6 Sobrenatural & Magia (6)
| ID | Nome | Camada | Uso típico / Percepção |
|---|---|---|---|
| `bell-toll-dark` | **Sino grave e fúnebre** | Impacto | Assinatura de *O Último Sino de Valdória* |
| `whispers-dark` | **Sussurros indistintos no escuro** | Estímulo (Ouvir CD 14) | Presença espectral, maldição ou ritual próximo |
| `arcane-hum` | Zumbido arcano / runa despertando | Estímulo (Ouvir CD 13) | Selo mágico ativando na cripta |
| `spell-spark` | Estalo elétrico / descarga mágica | Impacto | Magia sendo conjurada ou proteção disparada |
| `ghostly-wind` | Rajada gélida / sopro espectral | Estímulo / Impacto | Aparição ou passagem de morto-vivo incorpóreo |
| `ward-chime` | Ressonância cristalina de proteção | Estímulo / Interação | Alarme mágico (*Alarm*) ou barreira arcana |

### 2.7 Taverna, Estrada & Vila (5)
| ID | Nome | Camada | Uso típico / Percepção |
|---|---|---|---|
| `tavern-murmur-loop` | Murmúrio de taverna e lareira | Atmosfera (loop) | Base de cenas sociais e investigação |
| `mugs-clink` | Canecas batendo / brinde | Interação | Clima de descanso e comemoração |
| `wagon-hooves` | Carroça e cascos ao longe | Estímulo (Ouvir CD 11) | Comboio ou patrulha se aproximando na estrada |
| `village-alarm-bell` | Sino de alerta da vila | Impacto | Ataque ou urgência em assentamento |
| `heavy-door-slam` | Porta batendo com força | Impacto | Entrada brusca de NPC ou fechamento de saída |

---

## 3. Pesquisa de fontes reais e licenças seguras para produção

Para substituir a síntese procedural por **gravações orgânicas reais** (uivos, correntes de ferro, passos em folhas secas, rugidos) com segurança jurídica para uso comercial:

| Fonte | Licença | Pontos fortes | Cuidados / Limites |
|---|---|---|---|
| **Kenney Audio** (`kenney.nl/assets?q=audio`) — *RPG Audio*, *Impact Sounds*, *Foley Sounds* | **CC0 1.0 (Domínio Público)** · Comercial sem atribuição | Padronizado, limpo, zero ruído de fundo; ótimo para portas, madeira, passos, moedas, tecido, espadas e impactos. | Menos foco em criaturas/natureza pesada (uivos e rugidos realistas). |
| **Freesound.org** (filtrando `License: Creative Commons 0`) | **CC0 1.0** (quando filtrado) | Maior acervo de gravações reais de campo: lobos uivando, correntes de ferro reais, caminhar em folhas secas, fogueira real, trovões, corujas. | Qualidade varia entre gravações; sempre conferir tag `CC0` individualmente e normalizar volume (LUFS). |
| **OpenGameArt.org** (packs CC0: *RPG Sound Pack* de *artisticdude*, *80 CC0 RPG SFX* de *rubberduck*, *Fire Crackling* de *AntumDeluge*) | **CC0 1.0** (nos packs marcados CC0) | Prontos para jogos de fantasia medieval, boa seleção de foley de masmorra, monstros e magia. | Filtrar estritamente por `CC0` (alguns uploads antigos são CC-BY ou GPL). |
| **Sonniss GDC Game Audio Bundle** (`sonniss.com/gameaudiogdc`) | **Royalty-Free comercial vitalício** · Sem atribuição | Qualidade de cinema/AAA (gravado por estúdios profissionais): foley de floresta, correntes pesadas, monstros, climas e impactos cinematográficos. | Proíbe redistribuir arquivos crus como pack de áudio e proíbe uso em treino de IA. Ideal para incluir mixado/incorporado no app. |
| **Pixabay Audio** (`pixabay.com/sound-effects/`) e **Mixkit** (`mixkit.co/free-sound-effects/`) | **Grátis para uso comercial** · Sem atribuição | Busca rápida e direta para preencher lacunas pontuais (*wolf howl*, *heavy chains*, *footsteps dry leaves*, *monster roar*, *dungeon door creak*). | Mesmo limite da Sonniss: pode usar no jogo, não pode redistribuir como biblioteca solta. |
| **ElevenLabs Sound Effects** (plano pago Starter+) | **Comercial Royalty-Free** (planos pagos) | Gera efeitos sob medida difíceis de achar prontos (ex.: *"sino de bronze sombrio tocando 13 vezes"*, *"baú de madeira rangendo como mímico"*, *"sussurros em cripta"*), com controle de duração e loops perfeitos. | Plano gratuito não dá direito comercial; exige plano pago. |

> **Recomendação prática de curadoria para o DVinte:**
> 1. **Base CC0 (Kenney + Freesound CC0 + OpenGameArt CC0)** para foley clássico, natureza, correntes, folhas secas, uivos e fogueira — licença 100% livre de atrito e fácil de documentar num `public/audio/cues/CREDITS.md`.
> 2. **ElevenLabs SFX (ou Sonniss/Pixabay)** apenas para os 8–10 sons assinatura mais cinematográficos (rugido dracônico, 13º toque do sino de Valdória, sussurros espectrais, rangido de mímico).

---

## 4. Como integrar no Painel do Mestre e no motor de áudio

### 4.1 Motor de áudio (`lib/audio/scene-cues.ts`)
- **Formato enxuto:** `.ogg` / `.mp3` mono (`64–96 kbps`) para sons posicionais 3D (permite pan estéreo via `StereoPannerNode` e atenuação por distância na mesa) e estéreo leve para loops de ambiente. Todos os 48 sons otimizados somam cerca de **3–5 MB totais**, carregados **sob demanda (lazy-load)** com cache de `AudioBuffer` em memória.
- **Variação orgânica automática:** cada disparo aplica micro-variação de pitch (`±4%` a `±7%`) e volume (`±8%`) para que clicar duas vezes em *Passos nas folhas secas* ou *Correntes* nunca soe robótico.
- **Fallback híbrido:** cada `soundId` tenta tocar o arquivo real em `/audio/cues/<id>.mp3` (ou `.ogg`); se o arquivo ainda não existir no disco, cai automaticamente na síntese WebAudio — assim o catálogo inteiro já funciona desde o primeiro dia e ganha realismo à medida que os samples reais entram na pasta.

### 4.2 UX no Painel do Mestre (`/mesa/acampamento` e futuro `/mesa`)
1. **Abas por categoria + campo de busca rápida** (`Floresta`, `Criaturas`, `Masmorra`, `Armadilhas`, `Clima`, `Magia`, `Vila`) + seção **Fixados na cena** (os 3–4 sons principais do mapa atual).
2. **Mixer de Ambiente no topo** (ex.: toggle `Fogueira` + `Noite na floresta` com controle de volume).
3. **Modo de disparo por clique:**
   - **Só som (Clima / Impacto):** toca para a mesa sem abrir janela de percepção.
   - **Como estímulo de percepção (`Ouvir`):** toca filtrado por audiência (`Só vigia` / `Acordados` / `Todos`) + abre janela secreta para o jogador reagir com `"Percebi algo!"` (ou via voz com o mestre).
4. **Origem espacial no mapa (opcional):** botão *"Clicar origem no mapa"* para escolher de qual direção (norte, leste, oeste, sul) o som vem — o pan estéreo muda de verdade nos fones do jogador!
5. **Favoritos / Paleta de Cena:** cada mapa salvo pelo mestre (ex.: *Acampamento*, *Cripta*, *Minas de Cobre*) já abre com seu conjunto de loops e 4–6 estímulos favoritos pré-selecionados.

---

## 5. Próximos passos sugeridos

1. **Estruturar o catálogo + Soundboard no Painel do Mestre** (`lib/audio/sound-catalog.ts` + UI com abas, busca, mixer de ambiente e modo *Atmosfera vs. Estímulo de Percepção* na Mesa 3D).
2. **Popular os arquivos reais em `public/audio/cues/`** (começando pelo Lote 1 prioritário de 12–15 sons: fogueira, noite na floresta, galho quebrado, folhas secas, uivo de lobo, rosnado, rugido, correntes arrastando, porta rangendo, goteira, trovão, sino fúnebre, sussurros e passos na lama), mantendo `CREDITS.md` com licença e fonte de cada arquivo.
