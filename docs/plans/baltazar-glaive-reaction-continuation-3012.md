# Glaive Mística — reação com resistência P3 em novas fronteiras

Base pública `d383dd0e`. Não modificar a ficha de Marcos ou assumir a presença de Naberius. Complete Arcane (essências) e Dragon Magic (Glaive) permitem ataques de toque corpo a corpo, ameaça e AoO; as resistências das essências aplicam-se a cada acerto legal. O jogador afetado continua tendo direito ao d20 (ou timeout de host), e o ataque de oportunidade não pode duplicar dano ou CON.

## Recorte candidato

O `provokeAoo` interno agora recebe atestado de fronteira **somente de suas chamadas top-level que suspendem e retomam uma ação já autorizada**: ataque/ataque total a distância, levantar, uso de item, invocação pessoal, Rajada e Glaive. Em auto (NPC/AI), quando AoO Glaive acerta com essência P3 sobre PC humano, cria pedido do dono e guarda a continuação privada; a ação provocadora e o restante dos reatores aguardam. O marcador interno sobrevive à reação manual que antecede um NPC e a múltiplos reatores automáticos; retorno ao motor canônico só após salvar, sem nova janela para AoO já consumido. Sem schema/flag/client payload novo. O owner incorreto é recusado e projeção retém somente `kind`; testes com duas reações provam um levantar, único gasto de movimento, um save manual e outro por timeout. Ataque total retoma dois ataques iterativos; poção debita exatamente uma carga; invocações usam concentração por dano preexistente só após resistência, com gasto correto.

## Limites honestos e próximas etapas

- Movimento/retirada/investida/voo e AoO já apresentado seguem os caminhos P3 publicados. Não habilitei marcador em troca/arremesso, agarrar, salto/escalada, cast/conversão, ou handlers aninhados que não suspendem a pilha de execução. Reentrada insegura é pior que a limitação atual. Para cast, o `finishInterruptedAction` legado também não trata conversão e a concentração após sofrer AoO com gasto exato de entrada/metamagia; corrigir essa dívida juntamente com P3 antes de ampliar. A concentração de invocação pós-dano existente ainda rola automaticamente, separado da resistência manual da essência; próxima fatia deve permitir d20 humano com continuação/slots e timeout, incluindo cancelamento pelo dano.
- Infusão Infernal continua piloto de treino local Enlarge/Take10; P3 UMD/RM, relógio/custódia durável e demais hosts/metamagias/bastões pendentes. Não confundir selo de consulta com suporte integral.
- Nenhuma ficha real, migração, flag, produção ou selo alterado. A nova fronteira terá homologação em browser PvP e regressão integral antes de integrar. Não afirmar cobertura Mesa/Story co-op até testar ingresso real nesses hosts.

## Evidência inicial

28/28 suíte Baltazar (7 novos), 60 focais em 4 suítes (12 testes/1 suíte condicionais não executados). Typegen/TypeScript aprovados; lint dos arquivos alterados sem erros (aviso histórico `living`); harness de Chrome PvP 1280/390 preparado. Gate PG/Chrome e full/build aguardam execução serial.

## Homologação real PvP (30/12)

**2/2 Chrome, 1280 e 390, duas contas sintéticas por encontro; PG descartável 44/44 migrações publicadas.** Clique real Levantar → outro usuário escolhe AoO da Glaive → primeira resistência Fortitude privada do dono → segunda reação Glaive NPC automática e segunda resistência manual → uma única ação Levantar. A ação original fica pendente/prone entre os dois saves, sem movimento debitado antes, dois registros de AoO e apenas um levantar. Reload conserva a primeira resistência, owner incorreto recebe rejeição, projeção de continuação só `kind`, ambas fichas globais intactas, sem overflow ou pageerror. Uma tentativa de teste anterior excedeu timeout PvP 90s por compilação dev inicial; fixture sintética restaurada após aquecer ambas páginas, sem alterar proteção do produto. Outra tentativa identificou rótulo real `LevantarL` sem espaço; seletor corrigido. Terceira passagem integral aprovada. Next/PG encerrados, fixture removida. Full/build do pacote integrado será serial, não declarar este gate isolado como full/build ou como homologação dos demais hosts.
