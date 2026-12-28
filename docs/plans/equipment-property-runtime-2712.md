# Equipment runtime – integração seletiva V2/V0

Base 6f40b6b5 (inclui 9121e578 de equipamentos em Metamorfose Cave/War Troll e magias). As frentes completas, inclusive auditoria das 75 propriedades e outros contratos, permanecem nas referências originais (dfa9f1c8, b0f714ed, 554bf37a, c856b5f1, c2d67dba). Este pacote não inclui Vorpal, fortificação, Manto, Alinhar Arma ou Aumentar Pessoa.

## V2-B
- Importa somente contrato `weapon-v2` e adaptador de ataque melee equipado por instância. Usa três pacotes elementais e Sagrada, sem multiplicar bônus no crítico, com resistência/imunidade por energia e RD por alinhamento. Certificado inconsistente não concede dano fantasma.
- Energia sempre ligada é comportamento legado preservado; ações de comando, burst, nível negativo por empunhador incompatível e outras propriedades não estão homologados aqui. Não altera fichas, preços ou catálogo.
- Testes trazidos da branch original; ainda exigem gate completo sobre a base nova, incluindo Cave/War Troll e armas sem certificado.

## V0-A
- Colapsa os bônus tipados ataque/dano de uma única melhoria, sem confundir equivalência econômica com melhoria real. Snapshot forjado e ID canônico devem concordar; armadura/escudo normalizam bônus-base, obra-prima não acumula com melhoria mágica. Prévia da Forja distingue os dois valores.
- Nenhum débito, alteração de propriedade ou mutação de dados reais. Fichas computadas novamente no fluxo normal; snapshots de combate já iniciados não são reescritos por esta correção.
- Testes focais originais estão incluídos, mas nesta integração ainda não foram executados; exigir TS/lint/full e QA em Chrome sobre a base nova.

## R5 – Manto do Deslocamento Maior
- Contrato de instância e orçamento de 15 rodadas/dia, custo por intervalo do portador, comando padrão, suspensão em forma incompatível, chance de erro pós-CA 50% sem acumular ocultação e sem confundir CA. Resolução automática existente no motor (d100 no log; interação manual P3 não entregue).
- Integração seletiva preserva a debitagem atual de Metamorfose e Dracônica, sem reintroduzir spendPolymorphSpell na etapa pós-transformação.
- O contexto precisa ser entregue por host confiável; não existe reserva em combate genérico, Arena online, Story ou Mesa nesta entrega. Nenhum suporte global promovido.

### Arena Local / Sandbox: fronteira de persistência
- Um novo treino isolado cria orçamento por instância física. Próximo estágio/revanche conserva recibos e desativa efeito entre encontros; atualização de estado exige journal síncrono. Arena Local com progressão não recebe reserva. Recarga não renova uso após reload ou journal ausente.
- O host Story não está liberado: CampaignSaveV1 guarda checkpoint/activeCombat e journeyClock, mas restauração de checkpoint, retry de noite de acampamento e retry de Mímico podem voltar o relógio e snapshots. Um ledger independente do snapshot de combate deve ser transacionado junto com CAS/co-op, sem substituir a economia/loot de encontro nem recuperar rodadas por simples carregar checkpoint. É necessária política de dia autoritativo, sessão separada e revalidação de equipamento/transferência por instância. A presença do objeto no inventário global não autoriza orçamento na aventura.
- Não oferecer comando em Story/online/Mesa até que todos os ingressos sejam cobertos. Sem DDL ou nova flag, nenhuma persistência compartilhada inventada. QA local e regressão de Story são pendências deste pacote antes de promover qualquer badge.


## V3 — confirmação Burst + Vorpal (28/12, candidato isolado)
- Montagem real de arma forjada e vínculo por instância exata; novas armas com Burst ou Vorpal recebem certificado V3, sem promover certificados V2 de snapshots existentes. As três energias (Flamejante/Gélida/Elétrica) Burst usam o contrato SRD já existente: +1d6 sempre ligado (legado), +1d10 por incremento de multiplicador após confirmação, independentemente de multiplicação de dano físico; RD/resistências/imunidades ficam na rotina canônica. Sem duplicar o pacote elemental legado.
- Vorpal requer arma corpo a corpo cortante, 20 **natural** seguido de confirmação bem-sucedida e anatomia comprovada. Forja recusa base não cortante. Usa liquidação de morte direta existente, não um número arbitrário de dano. Fortificação/imunidade a críticos não equivalem a falha da confirmação do efeito da propriedade. A fatia contempla humanoides e o conjunto explícito de trolls/ogros com cabeça única; morto-vivo comum, constructo, limo, incorpóreo e enxame não recebem morte automática. Vampiro, anatomia desconhecida/múltipla e imunidade mórfica requerem adjudicação. Ataque não letal e Campo Antimagia bloqueiam o rider. Não promover selo global.
- Testes do caminho real comprar/forjar → equipar → combatantFromBuild → startCombat → getLegalActions/applyAction, sem personagem real. Validação adicional das formas Cave/War Troll e certificado incoerente/fallback. Não confundir testes do motor com browser de Arena/Mesa/Story. Faltam o catálogo explícito de anatomias, vampiros/múltiplas cabeças, comando ativo por instância, alinhamentos opostos com nível negativo, Velocidade, Bane e outras propriedades; homologação integrada/PG/browser e publicação continuam pendentes.


## V3-S — Velocidade em arma corpo a corpo (28/12, candidato)
- Arma de Velocidade composta e equipada por instância certificada V3 concede **um** golpe adicional no BBA mais alto somente quando a sequência canônica é iniciada como ataque total ou continuada voluntariamente após o primeiro golpe padrão. Não é bônus de deslocamento/CA, não acumula com Velocidade/Ira Justa nem cria ataque em investida, oportunidade, Trespassar ou Ataque Giratório. Ranged Speed não é liberado por esta fatia.
- Slot weapon-speed, com identidade da arma e recibo canônico da rodada/turno; revalidado se execução em lote ou manual/reload continuar após supressão antimágica, mudança de instância ou efeito equivalente. Um slot suprimido não reinicia a sequência nem apaga os ataques iterativos legais. HUD usa contagem real e registro explicita o golpe adicional.
- QA focal motor/forja/compêndio e manual/total/giratório: 196 testes. PG descartável com Mesa GM real: dono executa golpe manual e lote restante, total 3 golpes e só um slot Velocidade, CAS/retry em cada etapa, duas contas, sigilo da sequência, mesmo bônus pleno nos dois primeiros e -5 no terceiro, Burst no log, ficha global preservada. Banco exclusivo local dvinte_weapon_speed_qa encerrado após a prova. Sem deploy ou dados reais.

### QA navegador V3-S
- `scripts/qa-weapon-speed-browser-2812.mjs`: duas fixtures sintéticas independentes (1280px e 390px) em PostgreSQL loopback descartável. Chrome headless + Next local real: login do proprietário, Atacar → Normal → clique no alvo, 1/3 após reload, Total restante → clique, três rolagens (BBA pleno/pleno/-5), um único evento Velocidade, ação completa comprometida e sigilo de sequência para segundo jogador. Ambos passaram sem erro de página ou overflow horizontal. Sem fallback de ataque via API. Mídia 3D não é o objeto deste teste.
- Usar dependências materializadas localmente (Turbopack rejeitou inicialmente symlink para fora da raiz; clone APFS na worktree resolveu), `NODE_PATH` com playwright-core, `CHROMIUM`, `BETTER_AUTH_URL=http://127.0.0.1:<porta>`, `GM_CAMPAIGN_ENABLED=true`, segredo sintético contendo `weapon-speed-synthetic`, `DATABASE_URL` para banco local `dvinte_weapon_speed_qa`, e `WEAPON_SPEED_BROWSER_FIXTURE=/tmp/<fixture>.json`. Rodar migrations no banco descartável, `node --import tsx scripts/qa-weapon-speed-browser-2812.mjs seed`, iniciar Next, depois `... browser`. Descartar cluster/credenciais sintéticas ao término. Não executar em produção.
