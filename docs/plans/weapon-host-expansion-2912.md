# Encantamentos — ampliar hosts, sem promover suporte por inferência
Base publicada `d383dd0e`. Escopo do checkpoint: primeiro incremento efetivamente jogável em Arena online PvE/Sandbox, **Arremesso/Retorno**, sem DDL, sem mudar flags ou inventário real. Spell Storing continua publicado com todos os pilotos OFF.

## Matriz das 30 propriedades
Legenda: **M** = fatia com evidência prévia de motor/host Mesa; **E** = conexão no motor comum para recorte certificado, mas **não** homologação independente 100% daquele host; **L** = piloto explícito local; **A** = esta fatia online PvE/Sandbox; **–** = sem ingresso específico comprovado ou não suportado; **OFF** = código/DDL instalado, uso de campanha somente por opt-in posterior explícito e inacessível por padrão. Não equivale aos selos do catálogo (todos os recortes parciais continuam honestos). A Arena Online aqui é o lobby cooperativo com Arena Sandbox, distinta do legado persistente e do PvP. A Mesa representa o mestre e a História inclui solo/cooperativa; não se presume paridade entre elas.

| Propriedade | Arena local | Arena online PvE/Sandbox | PvP/legado persistente | História | Mesa GM | Limite principal |
|---|---|---|---|---|---|---|
| Anarchic | E | E | E | E | M | alinhamento arma primária manufaturada |
| Axiomatic | E | E | E | E | M | alinhamento arma primária |
| Bane | E | E | E | E | M | designação/certificado, não toda munição |
| Brilliant Energy | E | E | E | E | M | tipo vivo conhecido, CA armadura/escudo somente |
| Dancing | L | – | – | – | – | scheduler/custódia 4 rodadas e cooldown apenas local |
| Defending | E | E | E | E | M | alocação livre antes de atacar/mover, AMF |
| Disruption | E | E | E | E | M | morto-vivo/arma contundente, P3 Vontade |
| Distance | E | E | E | E | M | 10/5 incrementos, não munição/combinação livre |
| Flaming | E | E | E | E | M | melee primária, comando e AMF |
| Flaming Burst | E | E | E | E | M | crítico confirmado; melee primária |
| Frost | E | E | E | E | M | melee primária |
| Ghost Touch | E | E | E | E | M | proteção incorpórea, não plano etéreo |
| Holy | E | E | E | E | M | alinhamento/arma primária |
| Icy Burst | E | E | E | E | M | melee, crítico confirmado |
| Keen | E | E | E | E | E | faixa ameaça; não acumula talento |
| Ki Focus | E | E | E | E | M | Ki Strike apenas, não Stunning Fist/Quivering Palm |
| Merciful | E | E | E | E | M | pacote não letal e imunes |
| Mighty Cleaving | E | E | E | E | M | uma tentativa extra; não Trespassar Maior |
| Returning | L | A | – | – | – | arma primária 1 mão, retorno/queda/recuperação |
| Seeking | E | E | E | E | M | d% elegível; não revela alvo |
| Shock | E | E | E | E | M | melee primária |
| Shocking Burst | E | E | E | E | M | melee, crítico confirmado |
| Speed | E | E | E | E | M | melee/arcos, não acumula Haste |
| Spell Storing | – | – | – | – | OFF | NC12 Toque Chocante, ataque padrão único, consentimento |
| Throwing | L | A | – | – | – | ação padrão, 10 pés/5 incrementos, posse exata |
| Thundering | E | E | E | E | M | crítico/P3 Fort CD14, surdez |
| Unholy | E | E | E | E | M | alinhamento/arma primária |
| Vicious | E | E | E | E | M | dano extra e autolesão, sem extrapolar combinações |
| Vorpal | E | E | E | E | M | 20 natural + confirmação e anatomia certificada |
| Wounding | E | E | E | E | M | CON/dano letal não bloqueado, DV |

## V12 online – contrato
- Witness server-owned por `arenaId` e etapa, em novas arenas Sandbox cooperativas PvE. Não reutiliza `weaponThrowingPractice` que também abre Dancing/Infusão de treino. PvP, Arena legado-persistente, saves antigos e outros hosts não ganham ingresso. A próxima etapa conserva witness apenas de arena já certificada.
- Arma primária física com certificado V12, 1 mão, sem combinação fora de Returning/Throwing, identidade exata da instância clonada na Arena (não o ID da ficha de campanha). Recibo em JSON persistido com CAS/versionamento do host. Após arremesso, mão livre e ação padrão gasta; retorno antes do próximo turno próprio se posição/mão/AMF compatíveis, senão queda no chão e recolhimento via ação de troca/pickup. Alvo percebido e legal, ameaça provoca AdO no motor canônico. Duplicação, recibo forjado, estado sem witness ou tentativa de transformação incompatível enquanto a arma está ausente falham fechadas, sem perda de recurso. Não mistura outras habilidades nem promete arremesso em forma natural.
- A arma não é entregue a outros jogadores, não altera inventário global/campanha, não vira loot novo. Na vitória, o campo de Arena recupera a mesma instância da reserva, com evento explícito e uma única liquidação no estado de combate; etapa seguinte reidrata o snapshot existente. Derrota encerra a simulação, sem recuperação inventada em ficha externa. Recibo de voo/queda é projetado somente ao titular. O modo Sandbox usa suas regras declaradas de progressão, não é um modelo geral de custódia persistente.
- Próximas fatias: Dancing server (4 rodadas, recuperação, cooldown e posse autoritativa por ID/run, logs P3 e morte/dispersão; **não** reusar sessionStorage local), arena PvP (privacy e reações humanas), História e Mesa (escopo durável do inventário e transferência/desarme/perda, abandono, morte, loot, reinício/retirada/guarda e não duplicação de snapshot entre encontros). Só depois promover selos específicos de host; Spell Storing continua OFF. Nada de DDL nesta fatia.

## Gate parcial
- 24/24 focais: local V12/UI/payload e 4 casos específicos do novo host. 1/1 PG efêmero 44 migrations: lobby real por conta de campanha + conta global, iniciativa autenticada, recibo inválido/ACL, CAS e retry idempotente, arremesso/retorno falho após movimento/pegar, golpe real que encerra luta, recuperação exata e próxima etapa, duas fichas externas byte-equivalentes. Chrome e gate completo aguardando.
- Chrome **2/2** com Next local real e PG descartável de 44 migrações, intervalos 1280/390: duas contas por lobby genuíno (ficha de campanha + global), clique em Armas/Arremessar, arma sai da mão e recibo só para titular, reload preserva instância, desktop termina turnos reais e arma Returning volta ao próprio titular, mobile arremesso puro cai e o dono clica para pegar no menu de Armas; sem overflow/pageerror e fichas externas byte-equivalentes. A primeira tentativa falhou somente na fixture de iniciativa (lista vazia após trocar fase), corrigida explicitamente no harness sintético; retry 2/2 verde. Serviços descartáveis encerrados.
- Next typegen, TSC integral e lint dos arquivos alterados aprovados sem erros. Full/build **reservados para o gate de integração serial abrangente**, não se afirma aprovação antes dele. Candidato congelado, nenhuma publicação/DDL/flag. A promoção de Arena PvE/Sandbox online depende da aprovação do pacote integrado, os demais hosts continuam com a matriz acima.
