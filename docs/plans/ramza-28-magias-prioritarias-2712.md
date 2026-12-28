# Ramza: 28 magias preparadas — auditoria e execução paralela prioritária

**Gate 28/12:** Checkpoint integrado 94aba9af aprovado para publicação; Aumentar Pessoa D1/self Mesa homologado no escopo do piloto. Não significa os 28 IDs cobertos em todos os hosts. Continuam pendentes demais ingressos, QA integral e planos especializados. Nightstick +4 único sem stacking.

Base publicada auditada 691adb4e. Inventário autorizado informado pelo Mestre: 47 ocorrências (40 normais + 7 domínio), 28 IDs únicos. Nenhuma ficha real consultada/alterada nesta frente. Não inferimos a quantidade individual das 40 ocorrências. Fixture QA com composição sintética CL13/C7, uma por ID (duas Vestimenta), sete domínios e quatro ocorrências Estender citadas.

**Resultado por ID:** 18 têm rota genérica de combate (8 selos Automático, 8 Parcial, 2 Consulta com runtime); 3 utilizáveis em exploração Story R1; 2 rituais Anyspell; 1 piloto Mesa GM (Dictum); 4 sem ingresso de combate (Invocar Criaturas I, Ocultar-se de Mortos-vivos, Alinhar Arma, Aumentar Pessoa). Selos dos 28: 8 Automático, 8 Parcial, 12 Consulta. Não equivale a cobertura completa em todas superfícies. Contagem das 47 ocorrências executáveis depende distribuição individual autorizada e modo. Novo snapshot preserva preparo explícito; não atualizar luta ativa ou cruzar ficha global/GM. Sandbox copia fonte selecionada, Online relê fonte ao start e invalida pronto se houver drift.

## Checkpoint de retomada — 28/12, base publicada 27d9726a

Não confundir o denominador de 28 IDs auditados com as 47 ocorrências de uma ficha real nem com disponibilidade em todos os hosts. A auditoria sintética de 28 IDs, quatro preparos Estender e sete domínios continua verde: Arena Local, construção do snapshot Online, História Solo e Co-op mantêm as ocorrências exatas; estas são provas do motor/construção, não novo teste browser com jogador real.

| Grupo de uso atual | IDs | Evidência e próximo aceite |
|---|---:|---|
| Combate compartilhado | 18 | Teste `lib/game/ramza-spell-audit.test.ts`: os 18 são executáveis; ocorrência exata preservada, Luminosa Estendida C5 aplica −4 melee e 0 ranged. Revisar a homologação por host de cada magia, não promover Consulta/Parcial global. |
| Exploração História R1 | 3 | Luz não entra nesta conta: Ler Magias, Detectar Magia, Purificar Alimentos e Bebidas. Mesa/exploração de objetos continua distinta. |
| Rituais | 2 | Anyspell e Anyspell Maior têm rota dedicada, requerem fonte legal/relógio/slot de domínio. Dracônica é 29ª solicitada, nova magia separada; já existe rota transform via preparo Greater Anyspell, não uso direto do pergaminho em todas modalidades. |
| Mesa piloto | 1 | Dictum e demais Palavras Divinas R4 publicados em `27d9726a`, escopo opt-in Mesa GM; não registrar como runtime genérico Arena/Story. |
| Pilotos limitados adicionais | 2 | Alinhar Arma: Treino Tático/Arena Sandbox primeiro encontro, integração Mesa em frente própria; Ocultar-se de Mortos-vivos: piloto Mesa self com consentimento, sem multialvos; ambos preservam Consulta. |
| Piloto Mesa com ingresso autenticado (candidato) | 1 | Aumentar Pessoa: branch `feat/ramza-spell-gaps-2812`; D1 Força, pedido do dono + aprovação GM, 1 rodada/Concentração, origem/carry/dispensa/cancelamento e reforço, geometria de vínculo/AMF. PG e Chrome 1280/390 Ramza multiclasses aprovados; mapa aberto Mesa somente, sem deploy/selo global. |
| Sem ingresso público nesta auditoria | 1 | Invocar Criaturas I: trabalho P3B/Smite em branch própria; não duplicar aqui. |

O próximo aceite de Diego precisa verificar **os 28 IDs via fontes e modos efetivamente usados**, com preparo exato, seleção, efeito/duração/débito e ausência de reset da ficha. O Nightstick não acumula; não abrir trabalho nessa regra. Arma encantada/Manto seguem frentes próprias.

## 1. Matriz 28/28

C = rota genérica no motor de combate compartilhado (não implica QA browser de todos hosts); B = pré-buff autorizado em exploração; E = exploração R1; P = ritual/exige preparação antes da luta; H = piloto opt-in; — = sem rota. A/M = Arena Local/Online/PvP; S = Story Solo/Co-op; GM-C = Mesa combate, GM-E = exploração. Selos A/P/Ct = Automático/Parcial/Consulta. Círculo normal é nativo; Dn é domínio informado; Estender convencional +1 slot, CD nativa e duração dupla.

| ID / Magia | círculo/fonte | selo | A/M | S | GM-C | GM-E | efeito, evidência e limites |
|---|---|---|---|---|---|---|---|
| light / Luz | C0 | P | C | C | C | — | portador emite luz 6/12m; Chrome Online; objeto separado, contramágica e exploração pendentes |
| read-magic / Ler Magias | C0 | Ct | — | E | — | — | R1 Story leitura/inscrições/foco/tempo; não revela segredo unilateralmente |
| detect-magic / Detectar Magia | C0 | Ct | — | E | — | — | R1 Story concentração/aura por rodadas; não revelar oponente oculto |
| purify-food-and-drink / Purificar Alimentos e Bebidas | C0 | Ct | — | E | — | — | R1 Story volume/comida, não criatura; Mesa precisa host objeto |
| magic-weapon / Arma Mágica | C1 | P | C | C/B | C | B | +1 melhoria, manufaturada, não acumula; toque 1min/NC; Online Chrome |
| summon-monster-i / Invocar Criaturas I | C1 | Ct | — | — | — | — | P3B lista própria, uma criatura, 1 rodada conjuração, 1 rod/NC; não confundir SNA |
| hide-from-undead / Ocultar-se de Mortos-vivos | C1 | Ct | — | — | — | — | P8 puro ward grupo, observador inteligente Will e não inteligente sem TR, break coletivo |
| hold-person / Imobilizar Pessoa | C2 | A | C | C | C | — | humanoide, Will repetido, imunidades P2/P3; Estender ainda não homologado |
| align-weapon / Alinhar Arma | C2 | Ct | — | — | — | — | tendência legal escolhida, arma tocada, qualificador RD, duração, sem alterar item permanente |
| sound-burst / Explosão Sonora | C2 | A | C | C | C | — | dano sônico em área e Fortitude para atordoamento; validar RM/TR/aliados/silêncio |
| magic-circle-against-evil / Círculo Mágico contra Mal | C3 | P | C | C | C | — | aura externa +2 vs malignos; barreira de invocados/diagrama invertido/controle mental completo pendentes |
| dispel-magic / Dissipar Magia | C3 | A | C | C | C | — | alvo/área; escolha efeito, teste NC e rolamento P3 pendentes de prova por host |
| magic-circle-against-chaos / Círculo Mágico contra Caos | C3 | Ct | C | C/B | C | B | P6 defesa, aura externa +2 vs caóticos e supressão mental; inward/barreira sem homologação |
| recitation / Recitação | C4 | A | C | C/B | C | B | sorte/deidade, não acumula; Estender/Persistente (fixo) |
| luminous-armor-greater / Armadura Luminosa Maior | C4 → Estender C5 | P | C | C | C | — | +8 armadura sem soma física, -4 no ataque melee do inimigo, luz, 1h/NC x2, sacrifício 1d3 FOR ao encerrar; relógio fora combate pendente |
| spikes / Espinhos | C3 → Estender C4 | P | C | C | C | — | exige arma melee madeira; +2 ataque, dano/NC teto+10, crítico; RD/físico e arma solta não homologados |
| magic-vestment / Vestimenta Mágica | C3 → duas Estender C4 | P | C | C/B | C | B | +1/4NC (NC13 +3), seleção armadura ou escudo, não acumular melhoria, duas ocorrências |
| righteous-wrath-of-the-faithful / Ira Justa dos Fiéis | C5 | A | C | C/B | C | B | moral e ataque extra (não acumula Velocidade); Estender/Persistente fixo |
| flame-strike / Coluna de Chamas | C5 | A | C | C | C | — | R2 cilindro 3D, 50% fogo/divino, fogo amigo, RM P3/Reflexos |
| vigorous-circle / Círculo Vigoroso | C6 | Ct | C | C | C | — | publicada f7451eb3; cura acelerada 3, vivos aliados, múltiplos alvos, teto 40 rodadas; não soma Vigor, Estender/Persistente |
| cure-serious-wounds-mass / Curar Ferimentos Graves em Massa | C7 | P | C | C | C | — | cura imediata 3d8+NC teto35, até NC alvos, 9m interalvo, conversão normal; hotfix 691adb4e multipicker e PG Story |
| enlarge-person / Aumentar Pessoa | D1 Força | Ct | — | — | — | — | humanoide, tamanho +1, +2 FOR/-2 DES, CA/ataque/reach/dados/footprint, 1 rodada; sem stack mágico |
| bulls-strength / Força do Touro | D2 Força | A | C | C/B | C | B | +4 melhoria FOR, não soma cinto equivalente; toque/Estender, não Persistente |
| anyspell / Anyspell | D3 Feitiço | Ct | P Local/Online import prévia | P | — | P | 15 min fora combate, arcana até C2, fonte pergaminho/grimório, domínio exacto |
| cure-critical-wounds / Curar Ferimentos Críticos | D4 Cura | A | C | C | C | — | 4d8+NC teto20, instante, positivo, domínio não pode sacrificar para conversão |
| righteous-might / Força dos Justos | D5 Força | P | C | C | C | — | crescimento pessoal +4 FOR/+2 CON/RD errata, footprint; DMM Persistente, Chrome Online |
| anyspell-greater / Anyspell Maior | D6 Feitiço | Ct | P Local/Online import prévia | P | — | P | 15min, arcana até C5, fonte e slot domínio; Draconic Polymorph não existe |
| dictum / Dictum | D7 Inquisição | Ct | — | — | H | — | piloto Mesa opt-in/fatos públicos e consentimento, restrição Lei, NC/DV, RM e banimento válido; sem promoção geral |

Domínio Magia SRD não é Domínio do Feitiço (Spell Domain) do suplemento. Anyspell exige segundo e aprovação GM expressa; não alterar domínios/regras. Lobby Online não tem CTA ritual pré-combate; pode carregar preparação legal anterior da ficha selecionada; nenhum relógio artificial. R1 só Story exploração. P3B piloto SNA não habilita Summon Monster I.

## 2. P0 Luminosa — resultado e lacunas

Regressão nova lib/game/ramza-spell-audit.test.ts, clérigo sintético CL13: Arena Local, construtor Online e projeção autoritativa, Story Solo/Co-op. Cast Estender C5, exacto slot uma vez, +8 bônus de armadura substitui física (+4 líquido sobre armadura +4); log de ataque real melee inclui -4 brilho, ranged zero. Story extrai vitais, recarrega JSON e avança 1h: carrega gasto, -4/+8 e segundos remanescentes. CL13 Estendida = 26h; não confundir com Persistente 24h. Ficha Viva contextual separado da CA; chip hoje usa abs(-4), mostra +4 embora descrição diga -4 do atacante; UX correção isolada sinal/rótulo, não CA. Não reproduzimos ausência no cast válido; obter caso Diego (modo, ocorrência, origem, tipo ataque, log, duração). ActiveEffect guarda meleeAttackerPenalty; projeção do dono preserva. Atacante cego/incorpóreo e AMF supressão de bônus/glare exigem revisão. Luz em AMF já suprimida, não presumir todos efeitos.

**Bug de regra adjacente confirmado por código:** combate aplica 1d3 dano FOR ao conjurador na expiração/dissipação. advanceHeroVitalsGameTime expira efeito em exploração/descanso sem liquidar sacrifício. Abrir prebuff de Luminosa só depois de transação cross-hero, casterId/ocorrência/relógio, dado autoritativo, recibo idempotente. Testar expirar/descanso/dissipar em si/aliado, reaplicar sem apagar obrigação anterior, reload/retry; nenhum RNG de preview nem gravação global.

## 3. Frentes paralelas, integração serial

F0 UX/diagnóstico: commit separado Ficha Viva sinal/rótulo, preserva CA. Evidência real de Diego se divergente. Explicar preparações presentes mas indisponíveis no modo (sem gerar sugestões); teste todos 28, 7 domínios, quatro Estender. Sem tocar engine durante companion.

F1 Alinhar Arma: módulo puro SRD escolhe tendência legal e alvo arma elegível, qualificador de RD no ataque, 1min/NC, efeito por identidade arma, sem natural, dano extra inventado ou modificação permanente. Reusar Arma Mágica e qualificadores, não colidir frente equipamento manto/arma. Teste C2/slot, toque, RD, troca, duração/dissipação/AMF/replay, prebuff só com relógio.

F2 Ocultar-se de Mortos-vivos: P8 puro wardGroupBreak, alvos por NC toque, ward grupo, 10min/NC, observador undead por tipo e INT real, inteligente Vontade privada estável, não-inteligente sem TR, quebra coletivo por ações especificadas. IA/Fog/percepção não revelam inimigos. QA dois usuários, ambas variantes, ação quebra, dispel/relógio/projeção. Não confundir com invisibilidade universal.

F3 Aumentar Pessoa: reusar crescimento Righteous Might sem números errados. Humanoide, +1 tamanho, +2 FOR/-2 DES, dados/alcance/CA/equipamento, LoE/footprint, 1 rodada e P3 interrupção, Fort/RM, não acumular outro crescimento; impedir teletransporte e homem preso; recinto/teste Força ou árbitro. Domínio D1, 1min/NC, retorno e persistência.

F4 Invocar Criaturas I: trilha P3B lista Monster I separada de SNA, uma criatura legal/tendência, 1 rodada/Concentração/P3, chegada livre LoE/alcance, duração NC, iniciativa/controle/ordens, XP/loot zero, expiração/despawn/dispel/AMF/morte e reload/retry. Companheiro permanente independente. Somente piloto real com lista/runtime/controle homologados, não usar qualquer bestiário.

F5 Anyspell/DMM: fonte domínio Feitiço/approvação GM, 15 min legítimo, pergaminho/grimório, Sabedoria, NC divino, ASF, exact D3/D6 substituído por uma magia arcana. Sem duplicar fonte, recursos, XP ou slots e sem DMM em arcana. Local/Story/Mesa contratos separados e Online precisa CTA/relógio autorizado prévio. Re-import em nova Arena, não luta ativa. DMM Persistente 7 expulsões (24h) para Recitação, Ira Justa, Círculo Vigoroso, Força dos Justos verificadas; toque não é fixo. DMM Estender 2 somente quando escolhido; convencional +1 slot quatro ocorrências citadas; nunca inflar Nightstick. Prebuff de Luminosa depende sacrifício cross-hero e Força dos Justos footprint; não habilitar por atalho.

F6 Dictum/R1: manter R4 Mesa opt-in, fatos públicos oficiais, alinhamento/deidade/domínio, DV/NC/RM, efeitos cumulativos e banimento condicionado, sem revelar planar/oculto por disponibilidade. Outras superfícies só com fatos suficientes e gate. R1 Ler/Detect/Purificar já Story, adaptar Mesa exploração com inscrição/aura/volume, privacidade, foco/concentração/tempo; sem fingir combate.

F7 QA dos 18 runtime: priorizar Luminosa/Círculo Vigoroso/Cura Massa, Recitação/Ira Justa, Vestimenta/Espinhos, Força Justos, Círculos, Arma Mágica/Força Touro, Imobilizar/Explosão/Dissipar/Coluna, Luz/Cura Crítica. DoD por magia: fonte, ação real, slot, efeito, duração/relógio, log/Ficha Viva, rollback/retry, projeção. Browser 1280/390 Arena Local/Online/PvP quando legal, Story Solo/Co-op e Mesa GM; PG UTC descartável 2 contas, rolagens humanas, sem tocar dados reais. Selo apenas por superfície provada, não Automático falso.

Coordenação: módulos puros/especificações/QA avançam em paralelo; engine/types/store/projeção/ActionBar/catálogo só integração serial, preserving manto/arma/companion e P7 Raio (e05c34cd). Focais + full/PG/TS/lint/build/Chrome, merge/deploy somente autorizado. Nenhum DDL nesta frente.

## 4. Draconic Polymorph — entrada separada (29ª solicitada)

Em 691adb4e draconic-polymorph ausente do compêndio e SPELLS; não renomear Polymorph nem adivinhar melhorias. Aguardar trecho/página autorizada do suplemento e errata: lista/círculo, alvo, tempo/componentes/duração/ASF, limite DV/formas, atributos e ataques/passivas, tamanho/ocupação/reversão, restrições e custos. Só após validar: ID distinto em texto próprio com atribuição, confirmar teto C5 Greater Anyspell, pergaminho/grimório legal realmente contém magia arcana, 15min/slot D6, fonte aprovada, Sabedoria/NC divino/ASF, forma válida, regras de transformação e reversão. Testar fonte errada/sem fonte, DV/forma ilegal, ataques/CA/velocidade, relógio, retorno, reload e retry. **Bloqueado até fonte autorizada.**

## 5. Evidências

Fonte local runtime-contract.ts, coverage-matrix.ts, verified-priority-ingress.ts, metamagic.ts, grimoire-view.ts, supplement-buff-spells.test.ts, r1-utility/campaign exploration, p8-utility/index.ts, r4-host-runtime-store.ts, LocalArena, lobbies, resolver/snapshot, arena-payload, GM store, journey/effect-duration e planos existentes. Focais sintéticos 14/14, TS/lint verde, sem browser Next/PG/build nesta auditoria por gate companion. Nenhuma partida real. Não anunciar cobertura integral do plano sem testes.
