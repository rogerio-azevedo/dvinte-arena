# Fleshraker — Bote Saltador, Rasgar e Veneno
Status: **parcial — primeira fatia**, revisão independente pendente.
Fonte: *Monster Manual III*, pp. 40–41, fotos fornecidas pelo Mestre em 27/12; não armazenadas no repositório.

- Fleshraker Médio, Animal 4 DV, garra 1d6+3 + veneno, duas garras, mordida 1d6+1 ou cauda 1d6+1 + veneno no mesmo alvo/rodada (alvos diferentes permitem as duas). O registro por rodada acompanha tentativas, inclusive erros. Rake +2/1d6+2 impresso, derivado pelo ataque canônico (BBA3+FOR3-4, dano metade FOR +1); não é ataque natural comum, não envenena e só aparece na investida.
- Bote Saltador: investida válida executa ataque total e um Rasgar no alvo atingível. Nenhuma investida extra, nenhum ataque reaproveitado em outro alvo, nenhuma cadeia oposta automática. Controle humano sobre Derrubar/Agarrar/Imobilizar ainda manual e explicitamente sinalizado quando houve acerto e dano no alvo de tamanho igual/menor. Identidade separada: espécime NPC, companion próprio (Druida 4+, ajuste -3), herói em forma; replays com catálogo anterior mantêm o comportamento antigo.
- Pendência P1: serializar a continuação P3 exata de Derrubar gratuito sem AoO nem contra-trip; sucesso permite Agarrar imediatamente, sucesso no agarrar resulta em Imobilizado; falha no agarrar deixa alvo prone no quadrado do Fleshraker. Modelar sobreposição/saída, alvos, timeout, consentimento, imunidades e estados após reload antes de habilitar. Rodadas seguintes teste de agarrar contra alvo imobilizado para dano automático de garra e Rasgar. Não copiar Bote/Rasgar genérico nem conceder ataque grátis em outras situações.
- Pendência P2: veneno de ferimento Fort CD 14 no animal base (escalado por DV/CON próprios ou da forma conforme o motor), dano inicial 1d6 DES, secundário 1d6 DES após 10 rodadas. Ledger por aplicação real de veneno, inclusive sucesso inicial, DC preservada no gatilho, imunidade e segundo save interativo P3; sem fonte fictícia após transformação, recarga/morte/saída de cena, sem recuperação artificial entre combates. Hoje apenas dano inicial implementado.
- Pendências de homologação: continuidade de reações durante total, ataques divididos em UI, Arena local/online, história solo/coop e Mesa GM com PC/companion/NPC, sem revelar alvos ocultos. Não anunciar regra completa.

## P2 — piloto do veneno secundário em treino isolado (29/12)

Base fixa do checkpoint de ficha de companheiro `d11647e7`, branch própria. Fonte do 1d6 DES secundário: as fotos primárias MM III pp. 40–41 fornecidas pelo Mestre, já registradas acima; DMG pp. 298–299 confirma o intervalo de um minuto e o segundo TR mesmo após sucesso inicial. O registro anterior de indisponibilidade local do MM III é histórico, não falta de fonte para esta regra já conferida. Nenhuma outra espécie foi generalizada.

- **Opt-in apenas em novos Treino Tático e Arena Sandbox local isolada** (`fleshrakerPoisonPractice`), pela entrada explícita de LocalArena. Arena online, Mesa, História, Arena Local comum e snapshots antigos mantêm o P0 anterior. O campo de host e os metadados privados não podem ser injetados via ação. Não alterar DDL, flags ou fichas reais.
- Cada acerto real de garra/cauda com ferimento físico > 0 e alvo elegível em prática aplica um receipt independente, mesmo com sucesso no TR inicial. Mordida/Rasgar, erro, imunidade e RD que absorve o dano não geram dose. Não ampliar AdO nesta fase. CD por DV/CON vem do gatilho canônico existente, congelada por dose; somente bônus de Fortitude do alvo é recalculado no segundo teste. Ator pode mudar/deixar a forma sem recalcular CD previamente aplicada.
- Doses usam ActiveEffect `poison:` independente por ferimento, com relógio manual ancorado ao cursor de iniciativa da exposição; o tick genérico não antecipa nem repete o teste. A cada avanço legítimo de iniciativa, antes de efeitos/ticks/reset/IA, resolve a dose devida após dez rodadas. Remove a dose **antes** de rolar ou enfileirar a continuação P3; NPC automático usa o RNG canônico e humano recebe pedido Fortitude com `resumeAfterPending: skip-inactive`. Rejeita ação enquanto aguarda, serialização JSON preserva a solicitação e timeout normal não fabrica aprovação. Falha causa 1d6 DES, nunca cria terceira exposição. Cura Completa/Neutralizar Veneno removem doses pelo pipeline canônico `poison:`; Neutralizar não reverte dano já sofrido. O início de qualquer novo combate remove apenas os receipts desse piloto do clone, sem mutar o state anterior.
- Evidência: **84/84 testes em cinco suítes** (Dino P0/P2, habilidades de transformação, arena-session, interactive-rolls, P3 complementar), sete novos P2. Cobertura: sucesso inicial seguido de segundo TR e dano 1d6, CD congelada com mudança de CON, cursor exato e sem duplicação, doses distintas contra mesmo alvo, vítima humana espera P3 e reload JSON/manual/timeout, ausência do piloto em hosts default, mordida/imunidade/RD, Neutralizar Veneno real após sucesso inicial, entrada real Treino Tático. TypeScript integral e lint focal finais verdes (0 erros, 1 aviso legado de `living`), diff-check aprovado. Sem build/PG/Chrome nesta rodada para não competir com outras frentes pesadas; **não declarar homologação browser/produção** até gate de integração.

**Pendências reais:** cadeia P1 Derrubar/Agarrar/Imobilizar; AdO e dano inicial/secundário em todas as superfícies; relógio e doses duráveis entre encontros, expiração/Neutralizar em exploração, Story/Mesa/Online; QA browser no ponto de entrada real. Delay Poison ainda depende de contrato de temporização próprio. A reinicialização de treino é somente prática isolada, não equivale à recuperação fisiológica em aventuras. Badge global permanece parcial/sem ampliação de autorização.

#### P2: gate real Chrome isolado (29/12)

- PostgreSQL descartável loopback novo, 40 migrações confirmadas; nenhum banco/ficha de produção utilizado. Next local, Chrome real 1280×900 e 390×900, sem erro de página nas execuções finais.
- 6 verificações (3 por viewport) em `scripts/qa-fleshraker-secondary-browser-2912.mjs`: entrada por **Abrir Treino Tático → Usar grupo de demonstração → Matilha de Lobos** ativa explicitamente a marca do piloto; restauração de fixture sintética (posições e HP controlados) certificada pelo motor, ataque do Dino pela ActionBar real fere e grava uma dose apesar do Fortitude inicial bem-sucedido; snapshot sintético avançado por ações canônicas de fim de turno até imediatamente antes do cursor N+10, clique real em Encerrar inicia P3, sem dano antecipado. Desktop resolve pelo botão Rolar d20; mobile reload e timeout original de 10s. Ambos registram um único save, dano 1d6 DES e remoção da dose; segundo reload não repete. Não simulamos um combate natural de 10 rodadas pelo Chrome; esse avanço foi executado pelo motor e a fronteira N+10 foi exercida pela UI.
- Gate autoriza somente piloto isolado, não a propagação entre encontros de História/Mesa/Online. P1 derrubar/agarrar/imobilizar, AoO e interação de Delay Poison seguem pendentes.

## P1A — primeiro teste oposto do Bote (29/12, piloto isolado)

Fonte primária e limites permanecem os descritos acima. A primeira etapa agora usa o cálculo canônico de Derrubar: Força + tamanho + modificadores pertinentes contra melhor Força/Destreza + tamanho + estabilidade (sem BBA), com empate conforme resolver SRD já utilizado no motor. Depois da investida real com acerto/dano contra alvo de tamanho igual/menor, a ação já gasta a rodada inteira e não recebe toque, AoO, contra-derrubar ou ataque adicional. Sucesso aplica prone; falha não derruba o próprio Fleshraker. Somente após sucesso registra pendência explícita do Agarrar/Imobilizar.

- Gate separado de P2 (`fleshrakerPounceTripPractice`), explicitamente ligado apenas em novos Treino Tático/Arena Sandbox local isolado. Snapshots anteriores, Arena comum/online, História e Mesa preservam adjudicação. O cliente não pode injetar o campo numa ação.
- Reutiliza P3 já existente: dono do companion/forma selvagem rola primeiro, NPC defensor resolve pelo RNG canônico; dois humanos rolam separadamente; NPC iniciador contra humano dá ao defensor seu d20. Quando ambos são IA, usa resolução oposta canônica. Sem condição antecipada, timeout/reload preservados.
- Fail-closed para reações ou testes de veneno pendentes, fonte/alvo no ar, fonte prone, hold existente ou controlador GM. Não reordena testes de veneno nem congela bônus antes de um save que possa alterar DES. Nessas situações, a cadeia completa continua explicitamente manual.
- **Limite material**: MM III prevê passo de Agarrar imediatamente após derrubar, sucesso imobiliza, falha deixa alvo prone no espaço do animal. O motor representa sobreposição apenas via Hold; simular essa posição sem Hold ou inventar dano desarmado violaria a regra. Por isso P1A não cria hold, não altera posição, não marca pinned e não declara cadeia completa. P1B deve tratar sobreposição transitória/saída e todo o fluxo de Agarrar/Imobilizar; dano automático de garra e Rasgar em rodada posterior ainda pendente.
- Evidência focal: cinco suítes, 90/91 na execução conjunta (única falha era asserção textual, a mensagem de rejeição estava correta); sete novos P1A 7/7 após correção final da asserção. Tipos Next regenerados por `next typegen` (sem build); TSC integral verde, lint focal 0 erros/1 warning legado, diff-check verde. Chrome real 1280/390 planejado, ainda não declarado neste checkpoint.

### P1B — próxima fatia: Agarrar/Imobilizar e ocupação legítima

1. Criar recibo privado/serializável do Bote (ator/alvo/round/cursor, prova do acerto/dano). A cadeia só prossegue na mesma resolução, uma vez. Se houver TR de veneno pendente, resolver primeiro pelas continuações P3 e revalidar capacidade, tamanho/alcance, bônus de atributos efetivos e imunidades ao agarrar. Nunca rolar o teste antes do jogador nem inventar outro ataque de toque/AoO/dano desarmado.
2. Modelar ocupação transitória em separado de `Hold`: a falha no teste de Agarrar deixa o alvo prone no espaço do Fleshraker, sem `grappled`, sem `pinned`. `Hold` normal implica estado agarrado e restringe ações; não representa esse caso. `sizeGrowthRepairRequired` pertence a outra mecânica e bloqueia ações do ator, portanto também não serve. A lease de sobreposição guarda par/âncora/posição anterior, valida volume e apoio via `canOccupySpace3D` ignorando somente o par e nunca terceiros, e garante caminho/saída legal. Deve ser removida ao separar, morrer, transformar/reverter, finalizar batalha, e migrar/rejeitar snapshot inválido sem teleporte arbitrário. Definir com a fonte original o comportamento de levantar, mover e reações antes de publicar.
3. Reusar o cálculo canônico de Agarrar e continuação P3 oposta com recibo específico do Bote (não a ação normal que debita Standard/causa dano desarmado). Sucesso cria `Hold normal` com targetId correto, anchor do Fleshraker e `pinned:true` (uma única comparação após derrubar); posição do alvo validada antes da transação; sincronizar condições e saída canônica. Falha mantém só prone + lease, sem vínculo de agarrar. Nenhuma nova tentativa fora do gatilho.
4. Rodadas seguintes: somente hold específico ainda pinned entre o mesmo par autoriza o teste oposto canônico para dano automático legítimo de uma garra e Rasgar; impedir ataques reutilizados, aplicar veneno apenas à garra que realmente feriu, sem inventar bônus/rolagem de CA fora da fonte. Dissipação, liberdade de movimento, escape, morte e forma revertida precisam remover o direito; nenhum carry silencioso.
5. Gate isolado primeiro: testes de resultado sucesso/falha e controles humano/NPC/ambos, timeout/reload em cada fase, rollback sem repetição, tamanho/volume/terrain/linha de efeito, terceiro ocupante, corredor sem saída, voo, invisibilidade, imunidade e veneno pendente, revalidação de DES, ação consumida, sem ataque-extra. Chrome desktop/mobile pela ação real de Bote e saída do quadrado. Só então planejar autorização e persistência dos demais hosts; badge global continua parcial até integração e homologação desses caminhos.

#### P1A gate final (29/12)

- Execução final das cinco suítes focais **91/91**, sem falhas. PostgreSQL novo descartável loopback com 40 migrações, Next e Chrome reais. Gate browser **4/4**, dois casos por viewport 1280×900 e 390×900, zero erros de página. No caminho real `/arena/local`, Abrir Treino Tático → grupo de demonstração → Matilha confirmou marker P1A. A fixture sintética de investida (certificada pelo motor, com alvo imune ao veneno apenas para isolar o teste) foi restaurada pela mesma entrada; clique real Atacar → alvo → Bote Cauda gastou rodada inteira, enfileirou P3 no Dino, sem prone antecipado. Desktop botão Rolar d20, mobile reload e timeout de 10s: prone exatamente uma vez, sem golpe/dano adicional ou hold falso; segundo reload não repetiu. Script `scripts/qa-fleshraker-trip-browser-2912.mjs`.
- A homologação não amplia o piloto além de novos Treino/Sandbox isolados e não homologa cadeia P1B, reações pendentes, História, Arena Online ou Mesa. Next/PG encerrados, fixture temporária removida, nenhum acesso a dados reais.

#### P1B-privado — contrato de domínio (29/12)

Branch independente a partir de `c6af62e` (P1A homologado). Não há import no engine, UI, host, banco nem alteração de badge. O envelope privado é externo a CombatState; não anunciar como jogável.

- `fleshraker-pounce-grapple-private.ts`: exige captura do estado autoritativo **antes** da investida e prova de sufixo do log/ação real (carga, acerto/dano, Derrubar oposto bem-sucedido e continuidade no mesmo cursor). Sem essa prova, alvo prone e trip antigo não autorizam outro teste. Congela IDs, tamanho, posição, elevação, forma com ativação/revisão, bônus de Agarrar, RNG, cursor e revisões; revalida integralmente antes de liquidar. A única liquidação executável no contrato é IA × IA, mediante `resolveOpposedCheck` canônico (nenhum dado injetado). Dono humano/GM rejeita com `p3-required`, mesmo após Derrubar manual real.
- Validação volumétrica: posição original de ambos legal, mesma elevação/apoio/alcance; destino no espaço do Fleshraker com prova 3D ignorando somente o par (não terceiros). A posição original do alvo é saída certificada. Movimentação Livre, alvo maior, incorpóreo, hold anterior, fonte incapaz ou prone, rolagem/reação pendente e terreno inválido bloqueiam, sem gastar RNG.
- Sucesso usa Hold normal real no espaço do Fleshraker, pinned imediatamente, sem toque adicional, contra-trip, AoO, dano desarmado ou nova ação. Condições sincronizadas pelo mesmo helper e saída de Hold existente exercitada. Falha usa **lease própria** (alvo permanece prone no espaço compartilhado, sem Hold, sem grappled/pinned, sem publicar exceção genérica de ocupação). Recibo/log impede repetição após serialização. A função de reconciliação privada observa separação já legal, morte ou fim de cena sem reposicionar; transformação/tamanho/terceiro/terreno durante sobreposição ou saída ilegal exigem adjudicação e mantêm lease.
- Evidência: cinco novos testes a partir de investida e Derrubar reais, sucesso/falha com Agarrar canônico, liberação Hold, lease/reload/saída certificada, rejeição auto de humano, testemunho antigo/inválido e geometria, nenhuma mutação antecipada nem dano/ataque extra. 96/96 focais em cinco suítes antes do reforço do recorte pré-investida; 5/5 P1B finais após reforço. Sem build/Chrome/PG deste contrato privado (não tem entrada de usuário).
- **NO-GO runtime:** próxima fatia deve serializar a testemunha pré-investida no host/P3, recomputar atributos após saves pendentes, integrar a liquidação humana canônica, controlar cada movimento/levantar/reação/transformação/saída/morte enquanto lease ativa, impedir projeção/transferência do ledger, validar a saída em mapas reais e só então habilitar piloto de cadeia completa. Dano garra+Rasgar nas rodadas seguintes e todos os hosts fora de treino continuam pendentes. Não promover badge nem integrar ao deploy P1A.

#### P1B-local — cadeia real restrita (29/12)

Branch distinta a partir de `dc0104da` (contrato privado preservado). Entrada nova explicitamente opt-in `fleshrakerPounceGrapplePractice` no Treino Tático/Arena Sandbox local, condicionada também ao P1A. Nenhum modo online/Story/Mesa/Arena comum ou save anterior é ampliado. Ledger somente do combate isolado, removido dos DTOs públicos e proibido em payloads de ações.

- Captura do estado pré-investida e testemunha por sufixo no wrapper autoritativo, continuando após P3 Derrubar sem repetir testes. Agarrar usa a continuação oposta canônica: dono do Dino rola; NPC defensor resolve pelo RNG; NPC atacante contra humano produz seu dado canônico e pede o do defensor; ambos humanos rolam cada um separadamente; IA×IA resolve direto. O callback específico não chama agarrar comum, não debita novamente Standard/rodada, não acrescenta toque, AoO, dano desarmado ou pin extra. Revalida o recibo/posição/bônus antes de aplicar; divergência fica explicitamente manual.
- Ingresso conservador: ambos ocupam uma célula, apoiados e na mesma elevação, com saída original certificada, sem forma ativa, voo/tamanho temporário ou conjuração pendente. O volume ignora somente o par, nunca terceiros. No sucesso Hold normal + pinned; na falha lease que consente somente sobreposição já existente (alvo prone, sem grappled/pinned). Não modifica regras gerais de ocupação.
- Lease autoritativa reconciliada após ação/timeout: levantar e sair pelo deslocamento real são permitidos; separação legal, morte/encerramento limpam recibo ativo sem teleportar. Antes de comprometimento, bloqueia nova transformação/voo/escalada ou outro agarrão que torne a sobreposição inválida. Verificação volumétrica pós-ação rejeita integralmente transação inválida sem gravar consumo. Guardas específicas de magia/consumível de forma/voo, sem impedir cura/ataques normais/turnos válidos. Não aplica quarantine genérico de crescimento. P1B não contempla formas ativas com expiração durante lease, múltiplas células, aéreo, saves de veneno/reação pendentes, ou outros hosts; continuam manuais. Dano automático de garra + Rasgar nas rodadas seguintes ainda pendente.
- Evidência 102/102 em cinco suítes (seis P1B-local novos): P3 de dois estágios, manual/timeout e reload, sucesso e liberação de Hold pelo motor, falha com levantar/mover realmente pelo motor, morte real, corpo/atributo alterado rejeitado, IA×IA/NPC×humano/dois humanos, projeção e host gate. TSC integral e lint 0 erros/1 aviso legado, diff-check; fixture Chrome certificada para investida do jogador e escolha real IA. Gate Chrome ainda não declarado nessa etapa.

##### P1B-local: correção obrigatória de ameaça/AoO da lease

O grid comum exclui ameaça de mesma célula/camada. Para a exceção de Bote com falha no agarrar, isso eliminaria indevidamente a reação ao levantar/sair. Corrigido sem ampliar a regra global: ameaça de mesmo XY só é concedida com opt-in P1B, IDs dos integrantes exatos de uma lease autoritativa, âncora/elevação correspondentes e alcance normal (alcance zero continua sem ameaçar). O fluxo existente de AoO (canMakeAoo, ocultação, contador, reação humana/timeout) permanece. Saída ordinária do quadrado especial pode provocar o par mesmo se o destino ainda estiver adjacente; quando somente essa exceção dispara, não convoca terceiros. Passo de 1,5 m e primeiro passo de retirada preservam o comportamento de isenção. Rota/tooltip usam o mesmo par exato e gatilho.

Teste real adicional: falha do agarrar → levantar solicita janela AoO real ao Dino → clique de ataque resolve e alvo levanta → prévia de movimento prevê somente esse par → deslocamento real solicita segunda reação do Dino com Reflexos de Combate → clique resolve e lease é eliminada pela separação. Terceiro ameaçando ambos endpoints não recebe reação indevida; ID alheio, alcance zero e camada diferente não recebem ameaça compartilhada. 8/8 P1B-local finais; gate Chrome deve registrar AoO do NPC ao levantar. Não alterar a regra de ameaça de outros combates.

##### P1B-local — gate Chrome final e correção de reprodução

- PostgreSQL loopback novo 40 migrações; Next local no Chrome real desktop 1280×900 e mobile 390×900. **6/6 casos** (três por tamanho) com zero pageerrors no gate final: entrada real Treino Tático → demo → Matilha ativa marca P1B; fixture de investida certificada do jogador via ActionBar (Bote Cauda) → P3 Derrubar → P3 Agarrar, sucesso cria pin sem outro golpe; fixture certificada de Fleshraker NPC pela escolha real IA → P3 de defesa Derrubar → P3 de defesa Agarrar, falha cria lease sem Hold; IA passa turno naturalmente, alvo usa botão Levantar e ocorre AoO real do NPC. Desktop D20 manual e mobile reload/timeout 10s no Agarrar; recarga posterior preserva um único recibo. Deslocamento/saída e reação exata de par homologados pelo teste motor/P3 e prévia reais, não por clique de destino no Chrome.
- Gate inicial detectou travamento visual da IA: o contrato privado imprimia um único campo seq em log local por índices. O playback detecta qualquer seq como log de projeção de Fog e ficava com apresentação pendente. Removido seq isolado para usar log canônico local; teste focal protege `logUsesExplicitSeq` e novos eventos de reprodução. Gate final confirmou IA volta a passar turno normalmente, sem reload obrigatório. Não houve corrupção de dados. Next/PG encerrados, fixture removida; nenhuma ficha real ou produção alterada.
- 62/62 focais terreno/prévia/Dino no checkpoint AoO; oito casos P1B-local 8/8 após correção final de reprodução. 102/102 das cinco suítes antes dos dois testes de proteção posteriores, TSC/lint/diff verdes no checkpoint AoO. Integração serial/full/build ainda separada. Limitação continua expressa: formas ativas, tamanho/voo/veneno pendente e demais hosts manuais; dano garra+Rasgar nas rodadas posteriores não implementado.

##### P1B gate integrado em 154b544d (29/12)

Merge `c6b61c86` de `420900dd` sobre `154b544d`, sem conflitos.
Ancestralidade preserva A1, P1A e A3 (Infusão Infernal opt-in).
Somente P1B local, sem migração, sem Spell Storing ou flags externas.
O harness agora aceita portas e fixture efêmeras por ambiente, mantendo
localização loopback, banco específico de QA e segredo sintético.

- **94/94 focais** em 7 suítes (Dino, Infusão, A1, phase5, terreno,
  prévia de movimento e rolagens P3). **4.142 testes, 523 suítes** no
  Vitest completo; 191 testes/83 suítes condicionais skipped. Typegen,
  TSC integral, lint com 0 erros/32 warnings pré-existentes e build
  de produção Next verde.
- Chrome real integrado, Next start, **6/6** (3 desktop 1280 + 3 mobile
  390), dois PostgreSQL efêmeros loopback com 40 migrações cada;
  banco e sessão separados por viewport, sem relaxar rate-limiter.
  Os casos de caminho real Treino Tático, sucesso do Bote com P3 manual
  (desktop)/timeout (mobile), falha com lease/stand-up AoO e reload único
  passaram. Zero pageerrors, smoke cinco rotas HTTP200 por ambiente.
  Ação/movimento de saída e reação exata seguem homologados pelo gate
  motor/P3/prévia, sem clique final de destino no Chrome.
- Sem mudanças em banco real, campanha, fichas, flags ou deploy. Next/PG
  encerrados e fixtures removidas. Nenhuma alteração de produto além
  do merge P1B; não promove cadeia em Arena comum/Online/História/Mesa.
  Formas transformadas, voo, tamanho e veneno pendente seguem adjudicados
  conservadoramente; garra/Rasgar em rodadas posteriores continua futuro.

## P1C — Garra + Rasgar nas rodadas posteriores (Treino Tático local)

Fatia baseada no checkpoint P1B-local 420900dd, sem alterar sua branch. Em combate novo isolado, marcador adicional `fleshrakerPinnedRakePractice` exige P1A/P1B/P2, nunca vindo de payload ou DTO. A ação existente Dano no agarrar só invoca o Bote especial quando o mesmo Hold normal pinned possui recibo e evento original do Bote, fonte certificada MM III, mesma posição, rodada posterior e sem escape bem-sucedido posterior (reimobilização genérica não reautoriza). Corpos não transformados, uma célula, terrestres, sem incorporeidade/Movimentação Livre, controlador jogador/IA e rolagens habilitadas. Fora do recorte permanece a mecânica normal/adjudicação.

Um teste oposto de Agarrar, com dados humanos P3 independentes e timeout habitual, incluindo defesa humana contra NPC; vencedor aplica dano automático de **uma garra e um Rasgar**, cada pacote com dados naturais/Força e bônus canônicos pertinentes, RD separada, sem novo ataque contra CA, crítico, dano desarmado, nem outra ação. Usa uma ação padrão no modelo atual de agarrar. O veneno e dose secundária vêm exclusivamente do ferimento real da garra, nunca do Rasgar ou RD integral; Fortitude humana separada. Se a vítima deixa de ser combatente antes do segundo pacote, não adiciona dano fictício. Snapshots antigos não ganham o marcador. Focais comprovam vitória, derrota, duas pessoas, NPC→humano, RD, dose exata e Fortitude independente; 82/82 regressões em quatro suítes. Gate Chrome preparado, aguardando janela serial; nenhuma publicação nem alteração real. Transformações ativas, geometria ampliada, outros hosts, duração universal de Pin e carry Story permanecem fora.

Revisão de ciclo P1C: 7/7 focais finais, incluindo fuga real + reimobilização comum sem recuperar o Bote e vítima incapacitada pelo segundo pacote sem deixar Fortitude humana órfã. Os dois pacotes físicos terminam antes de enfileirar a única Fortitude da garra (quando a vítima continua elegível).

### Gate real P1C — GO local

- PostgreSQL novo descartável loopback com 40 migrações; Chrome real 1280×900 e 390×900, **6/6 casos**, zero erros de página. Entrada real Treino Tático → grupo de demonstração → Matilha de Lobos ativa marcador P1C (2 casos). Na fixture recuperada pela UI, a cadeia real Bote → Derrubar → Agarrar original e avanço de rodada foram certificados pelo motor, sem fabricar Hold. Cliques reais em Dano no agarrar (4 casos) com P3 manual desktop e reload + timeout real 10s mobile. Duas aplicações naturais (garra e Rasgar), sem ataque/crit adicional, uma Standard; sem RD uma dose de veneno, com RD integral zero dano/dose. Reload posterior não duplica. Fixture histórica exige aguardar reprodução normal do log anterior (timeout de teste ampliado para 120s; nenhuma alteração no tempo de jogo).
- O gate não homologa o combate inteiro da investida pelo Chrome nesta etapa (P1B teve gate próprio), formas ativas nem hosts além do treino isolado. Sem DDL produção/ficha real/alteração de flags.

##### P1C gate integrado sobre P1B (29/12)

Merge `567aa8c0` de `83658639` em `bced4269`, conflito exclusivamente
documental resolvido mantendo os dois checkpoints; produto auto-merge.
Toda ancestralidade P1B/P1C, A1/A3 preservada, sem Spell Storing/DDL.
Harness P1C parametrizado para portas e fixture efêmeras, restringindo
loopback, DB específico e segredo sintético.

- **101/101** focais em 7 suítes combinadas (Dino, terreno, prévia,
  P3, A1 e A3); Vitest completo **4.149 testes/523 suítes** aprovados
  (191 testes/83 suítes condicionais skipped). Typegen e TSC integral
  verdes, lint full 0 erros/33 warnings (32 baseline e 1 import não
  utilizado do novo harness, removido; lint focal final verde).
  Next build de produção verde.
- Dois bancos PostgreSQL loopback efêmeros, 40 migrações cada, Chrome
  real Next start **6/6** (1280 e 390; entrada Treino real + sucesso
  e RD integral pelo botão Dano no agarrar). Fixture certificada pelo
  motor do Hold original e turno posterior; P3 manual desktop e reload
  timeout 10s mobile; Garra+Rasgar e débito Standard reais, veneno
  somente da garra que feriu, sem duplicação após reload. Zero pageerrors.
  Smoke 5/5 HTTP200 por ambiente. Gate anterior P1B 6/6 não repetido
  nesta etapa; focais e full conjuntos reexecutados.
- Next/PG e fixtures descartáveis encerrados/removidos. Nenhuma mudança
  real, DDL, flags ou publicação. Ainda local Treino/Sandbox exclusivo,
  demais hosts e metamorfoses/geometrias não homologadas.
