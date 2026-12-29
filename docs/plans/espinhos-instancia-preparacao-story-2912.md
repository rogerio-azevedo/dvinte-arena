# Espinhos — instância física e Estender na História (29/12)

## Entrega
- A escolha da magia exige arma primária de madeira empunhada com uma única instância vinculada no inventário; identidade deriva do build e deve coincidir com o perfil de equipamento. IDs de catálogo, nome e arma natural não são prova. A validação é no menu e executor; magia antiga sem receipt não ganha vínculo por inferência.
- Bônus +2 de melhoria em ataque, +1/NC em dano (teto +10), margem de ameaça dobrada sem empilhar Afiada/Sucesso Decisivo Aprimorado. O receipt JSON do efeito fixa a instância, não a posição da arma na lista. O mesmo efeito não transfere ao trocar arma, mesmo para cópia do mesmo catálogo. Reempunhar a original reativa se a duração não venceu. Receipts distintos não misturam duração/benefício, bônus não acumula.
- Campo Antimagia verifica a emanação 3D e linha de efeito sobre o portador; suspende ataque/dano/crítico e Ficha Viva, não remove efeito, sem restaurar relógio. Cast dentro do campo bloqueado; outro lado de parede não suprime.
- História Solo/Coop: passou de bloqueado a preparo seguro de Espinhos em arma certificada. C3 normal, C4 Estendida (×2) normal sem expulsões ou C3 + 2 expulsões via DMM Estender. Persistente indisponível (alcance toque). Não habilita uso fora de combate de consumíveis, nem pré-buff Mesa GM não homologado. Relógio/slots/ACL já canônicos, sem tocar modelo de jornada.

## Homologação local
- 31 testes focais em supplement-buff-spells, P0 runtime contract e out-of-combat: débito, ação ilegal, cópia idêntica, troca real pelo executor e recuperação, ataque natural, legado sem receipt, duas ocorrências, duração, AMF com parede, Ficha Viva, ida ao capítulo com iniciativa manual e recarga.
- Mais 53 regressões de Ficha Viva, compêndio, catálogo, auditoria Ramza e badges: 84/84 no total.
- PG descartável 44 migrations, 1 caso Coop / 2 contas: C3+2, 26h NC13, custo exato, peer não autorizado, alvo incompatível, replay e CAS, sem alteração nas fichas globais.
- Chrome real 4/4 1280/390: Solo C4 e Coop DMM C3+2 via Preparar grupo, confirmação, recarga, sem erro JS ou overflow. Segundo ciclo com iniciativa manual no probe de entrada do combate evita primeiro-turno automático e testa 26h−60s de carry; o primeiro harness detectou o tick do motor em entrada sem iniciativa manual, não alterado aqui.
- QA script `scripts/qa-story-spikes-2912.mjs` exige banco sintético loopback nomeado, segredo sintético e servidor local. Arquivos temporários protegidos/sem produção. Sem nova DDL, flags ou deploy.

## Limites honestos (Parcial)
- Arma solta no chão e transferência entre portadores não transportam efeito automaticamente; só retorna ao portador original quando reempunha sua mesma arma. Não certificar uma arma solta, cópia ou outro portador. A arma originalmente vinculada pode ser guardada/derrubada pelo executor e recuperada na sessão. Nova arma não certificada por checkout, inventário legado ou aquisição em combate exige atualização de snapshot.
- DR física dupla (concussão/perfuração) e interação ampla com objeto independente ficam manuais; não elevar badge. AMF consulta local do portador (não simulação de posição de uma lâmina no espaço). Hidratação de outras superfícies ainda precisa análise; sem novas permissões ou ação sobre fichas reais.
- Full/build serial de integração pendente.
