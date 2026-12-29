# Auditoria de propriedades de equipamento — checkpoint 28/12

Escopo: shard SRD 3.5 versionado (75 entradas de tabela, 30 armas e 45 proteções). Esta auditoria distingue preço/forja de efeito efetivo; não altera os selos gerados. Não é homologação de todos os modos. Base publicada bd021cd0 (V5 Bane/Speed e fontes de empunhadura/comandos). V7/V8 candidatos integrados aqui, sem deploy.

| Propriedade | Tipo | Selo gerado | Estado runtime | Evidência ou próxima dependência |
|---|---|---|---|---|
| `ability-prot-acid-resistance` (Acid resistance) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-acid-resistance-greater` (Acid resistance, greater) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-acid-resistance-improved` (Acid resistance, improved) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-animated` (Animated) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-arrow-catching` (Arrow catching) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-arrow-deflection` (Arrow deflection) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-bashing` (Bashing) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-blinding` (Blinding) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-cold-resistance` (Cold resistance) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-cold-resistance-greater` (Cold resistance, greater) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-cold-resistance-improved` (Cold resistance, improved) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-electricity-resistance` (Electricity resistance) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-electricity-resistance-greater` (Electricity resistance, greater) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-electricity-resistance-improved` (Electricity resistance, improved) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-etherealness` (Etherealness) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-fire-resistance` (Fire resistance) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-fire-resistance-greater` (Fire resistance, greater) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-fire-resistance-improved` (Fire resistance, improved) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-fortification-heavy` (Fortificação Pesada) | Proteção | reference | Consulta | Motor tem fortificação, porém não projeta esta propriedade composta. |
| `ability-prot-fortification-light` (Fortificação Leve) | Proteção | reference | Consulta | Motor tem fortificação, porém não projeta esta propriedade composta. |
| `ability-prot-fortification-moderate` (Fortificação Moderada) | Proteção | reference | Consulta | Motor tem fortificação, porém não projeta esta propriedade composta. |
| `ability-prot-ghost-touch` (Toque Espectral) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-glamered` (Camuflada) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-invulnerability` (Invulnerability) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-reflecting` (Reflecting) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-roll-twice-again` (Roll twice again) | Proteção | reference | Não é propriedade | Entrada de tabela de geração aleatória, precisa retirar da lista de compra sem apagar saves existentes. |
| `ability-prot-roll-twice-again2` (Roll twice again2) | Proteção | reference | Não é propriedade | Entrada de tabela de geração aleatória, precisa retirar da lista de compra sem apagar saves existentes. |
| `ability-prot-shadow` (Sombras) | Proteção | reference | Consulta | Precisa ligar bônus de competência da propriedade à perícia específica. |
| `ability-prot-shadow-greater` (Shadow, greater) | Proteção | reference | Consulta | Precisa ligar bônus de competência da propriedade à perícia específica. |
| `ability-prot-shadow-improved` (Shadow, improved) | Proteção | reference | Consulta | Precisa ligar bônus de competência da propriedade à perícia específica. |
| `ability-prot-silent-moves` (Passos Silenciosos) | Proteção | reference | Consulta | Precisa ligar bônus de competência da propriedade à perícia específica. |
| `ability-prot-silent-moves-greater` (Silent moves, greater) | Proteção | reference | Consulta | Precisa ligar bônus de competência da propriedade à perícia específica. |
| `ability-prot-silent-moves-improved` (Silent moves, improved) | Proteção | reference | Consulta | Precisa ligar bônus de competência da propriedade à perícia específica. |
| `ability-prot-slick` (Slick) | Proteção | reference | Consulta | Precisa ligar bônus de competência da propriedade à perícia específica. |
| `ability-prot-slick-greater` (Slick, greater) | Proteção | reference | Consulta | Precisa ligar bônus de competência da propriedade à perícia específica. |
| `ability-prot-slick-improved` (Slick, improved) | Proteção | reference | Consulta | Precisa ligar bônus de competência da propriedade à perícia específica. |
| `ability-prot-sonic-resistance` (Sonic resistance) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-sonic-resistance-greater` (Sonic resistance, greater) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-sonic-resistance-improved` (Sonic resistance, improved) | Proteção | reference | Consulta | Precisa ligar resistência por tipo ao dano e empilhamento (não confundir capacidades do motor com a forja). |
| `ability-prot-spell-resistance-13` (Resistência à Magia (13)) | Proteção | reference | Consulta | Precisa ligar RM da proteção por instância e supressão. |
| `ability-prot-spell-resistance-15` (Resistência à Magia (15)) | Proteção | reference | Consulta | Precisa ligar RM da proteção por instância e supressão. |
| `ability-prot-spell-resistance-17` (Resistência à Magia (17)) | Proteção | reference | Consulta | Precisa ligar RM da proteção por instância e supressão. |
| `ability-prot-spell-resistance-19` (Resistência à Magia (19)) | Proteção | reference | Consulta | Precisa ligar RM da proteção por instância e supressão. |
| `ability-prot-undead-controlling` (Undead controlling) | Proteção | reference | Consulta | Preço e composição existem; falta efeito da propriedade forjada no motor. |
| `ability-prot-wild` (Wild) | Proteção | reference | Parcial | Wild: preserva CA de armadura/escudo e melhoria em Forma Selvagem; não promete outras propriedades. |
| `ability-weap-anarchic` (Anarchic) | Arma | reference | Parcial | V4 +2d6 contra Ordem, RD/Caos; fonte de empunhadura melee integrada no candidato; perda de slot mais alto e ranged ainda pendentes. |
| `ability-weap-axiomatic` (Axiomatic) | Arma | reference | Parcial | V4 +2d6 contra Caos, RD/Ordem; fonte de empunhadura melee integrada no candidato; perda de slot mais alto e ranged ainda pendentes. |
| `ability-weap-bane` (Destruidora) | Arma | reference | Parcial | Candidato V5 ataques manufaturados melee/ranged: designação imutável, +2 melhoria contra alvo, 2d6 não multiplicados. Dados desconhecidos, munição/posse individual, slot secundário e migração de legado sem designação pendentes. |
| `ability-weap-brilliant-energy` (Brilliant energy) | Arma | reference | Parcial | V10 candidato: arma manufaturada melee primária, ignora somente CA de armadura/escudo; tipo atual vivo comprovado, não lesa morto-vivo/construto/objeto/desconhecido; luz 20/40 pés, AMF. Armas arremessáveis não certificadas. |
| `ability-weap-dancing` (Dancing) | Arma | reference | Consulta | Entidade/relógio independente, mãos e retorno da arma. |
| `ability-weap-defending` (Defensora) | Arma | reference | Parcial | V9 candidato: deslocar melhoria permanente +1..+5 para CA não tipada até próximo turno, deduz de acerto/dano; ação livre antes de atacar/mover e efeito suspenso por AMF. |
| `ability-weap-disruption` (Disruption) | Arma | reference | Parcial | V8 candidato: arma primária manufaturada contundente, tipo atual morto-vivo, Vontade CD14 P3 dono+GM, destruição sem dano de PV; offhand/artefatos e demais modos não homologados. |
| `ability-weap-distance` (Distance) | Arma | reference | Parcial | V7 candidato: alcance 3D, incremento duplo e penalidade de -2, 10 projétil/5 arremesso em IDs manufaturados explícitos; munição persistente e arremesso alternativo pendentes. |
| `ability-weap-flaming` (Flamejante) | Arma | reference | Parcial | V2–V4 melee, 1d6 fogo; versão anterior ranged único pacote. Comando padrão, supressão AMF e carry por instância no candidato melee; ranged não homologado. |
| `ability-weap-flaming-burst` (Explosão Flamejante) | Arma | reference | Parcial | V3 melee: base 1d6 e d10 extra por multiplicador confirmado; comando melee integrado (burst crítico ainda ativo com base desligada); ranged não homologado. |
| `ability-weap-frost` (Congelante) | Arma | reference | Parcial | V2–V4 melee, 1d6 frio; versão anterior ranged único pacote. Comando padrão, supressão AMF e carry por instância no candidato melee; ranged não homologado. |
| `ability-weap-ghost-touch` (Toque Espectral) | Arma | reference | Consulta | Incorporeidade, chance de falha de ataques e ataque entre planos. |
| `ability-weap-holy` (Sagrada) | Arma | reference | Parcial | V4 +2d6 contra Mal, RD/Bem; fonte de empunhadura melee integrada no candidato; perda de slot mais alto e ranged ainda pendentes. |
| `ability-weap-icy-burst` (Explosão Congelante) | Arma | reference | Parcial | V3 melee: base 1d6 e d10 extra por multiplicador confirmado; comando melee integrado (burst crítico ainda ativo com base desligada); ranged não homologado. |
| `ability-weap-keen` (Afiada) | Arma | reference | Parcial | Vista do item: dobra ameaça, não acumula Sucesso Decisivo Aprimorado; auditar troca de arma, duas mãos, supressão e formas. |
| `ability-weap-ki-focus` (Ki Focus) | Arma | reference | Consulta | Canalizar habilidades de ki específicas via arma certificada; custo e elegibilidade. |
| `ability-weap-merciful` (Merciful) | Arma | reference | Parcial | V9 candidato: +1d6 e pacote físico não letal, liga/desliga persistente por instância, imunes e RD; composições com riders separados ficam fail-closed. |
| `ability-weap-mighty-cleaving` (Mighty cleaving) | Arma | reference | Parcial | V10 candidato: +1 tentativa Trespassar após rebaixar alvo, exige talento e inimigo legal; não amplia Trespassar Maior, respeita AMF, fog e ações pendentes. |
| `ability-weap-returning` (Returning) | Arma | reference | Consulta | Arremesso, posse, mão livre e retorno temporal. |
| `ability-weap-seeking` (Seeking) | Arma | reference | Consulta | Ignorar chance de falha por ocultação sem revelar alvo invisível. |
| `ability-weap-shock` (Elétrica) | Arma | reference | Parcial | V2–V4 melee, 1d6 eletricidade; versão anterior ranged único pacote. Comando padrão, supressão AMF e carry por instância no candidato melee; ranged não homologado. |
| `ability-weap-shocking-burst` (Explosão Elétrica) | Arma | reference | Parcial | V3 melee: base 1d6 e d10 extra por multiplicador confirmado; comando melee integrado (burst crítico ainda ativo com base desligada); ranged não homologado. |
| `ability-weap-speed` (Velocidade) | Arma | reference | Parcial | V3 melee e V5 arcos: +1 golpe em ataque total no maior BBA, não acumula Haste; bestas/fundas/arremesso e munição persistente ainda pendentes. |
| `ability-weap-spell-storing` (Spell storing) | Arma | reference | Consulta | Contrato privado Toque Chocante C1 fechado (22 focais); faltam persistência de carga por instância, autorização/slot e descarga em host, RM e browser. Sem runtime habilitado. |
| `ability-weap-throwing` (Throwing) | Arma | reference | Consulta | Arremesso legal da arma corpo a corpo, alcance, posse e recuperação. |
| `ability-weap-thundering` (Thundering) | Arma | reference | Parcial | V7 candidato: crítico confirmado, (multiplicador–1)d8 sônico, resistência/silêncio e Fortitude CD14 P3 privada contra surdez permanente. |
| `ability-weap-unholy` (Profana) | Arma | reference | Parcial | V4 +2d6 contra Bem, RD/Mal; fonte de empunhadura melee integrada no candidato; perda de slot mais alto e ranged ainda pendentes. |
| `ability-weap-vicious` (Vicious) | Arma | reference | Parcial | V8 candidato: arma primária melee manufaturada; 2d6 e 1d6 retorno não multiplicados, energia sem tipo, interrupção por autolesão e supressão AMF. |
| `ability-weap-vorpal` (Vorpal) | Arma | reference | Parcial | V3 20 natural + confirmação, arma cortante e anatomia confirmada; anatomias exóticas, múltiplas cabeças, vampiros e outros casos não automatizados. |
| `ability-weap-wounding` (Sanguinária) | Arma | reference | Parcial | V7 candidato: 1 CON após dano físico letal não bloqueado, imunidades e PV por DV reais; offhand/natural pendentes. |

## Fechamento

- Armas: 23 com pelo menos uma fatia efetiva/candidata, 7 somente consulta (incluindo contrato privado Spell Storing e Ki Focus).
- Proteções: 1 parcial, 42 somente consulta e 2 pseudoentradas de sorteio.
- O preço equivalente é calculado, mas não prova suporte mecânico. Nenhuma classificação muda automaticamente a propriedade no estado de produção.
- Priorizar próximas fatias independentes: Seeking/Ghost Touch; host Spell Storing; Dancing/Returning/Throwing com posse e tempo; Ki Focus e talentos/autoridade próprios. Proteções têm dívida separada; não ampliar o escopo de armas silenciosamente.

Gate integrado anterior (bd021cd0): 3.962 testes/508 suítes, TSC, lint 0 erros, build e PG Bane 1/1; Chrome real 6/6 desktop/mobile, abrangendo Forja, Mesa Bane/Speed e Mesa comando/alinhamento. A contagem de 14 é de propriedades com **alguma** execução parcial/efetiva, nunca de automação integral; 16 continuam Consulta. Ver [evidência e limitações do checkpoint](weapon-alignment-command-2812.md). Novas cinco fatias V7/V8 elevam a contagem parcial a 19; ver [V7](weapon-v7-distance-wounding-thundering-2812.md) e [V8](weapon-vicious-disruption-2812.md).

Gate V7/V8 integrado em c7eb2695: **3.982 testes/510 suítes aprovados**, 191 testes e 83 suítes condicionais não executados; 80 focais (incluindo arma única V2/V7/V8, ausência de duplicação, P3 combinado e snapshot legado); TypeScript, lint integral (0 erros, 32 avisos legados) e build Next verdes. PostgreSQL loopback descartável: dois bancos, 40/40 hashes migrados em cada um, sem alteração de produção. Chrome real **8/8**: Mesa CON e Distância/Trovejante, Mesa Vicious/Disruption (dono adversário, Vontade CD14, privado, reload e retry) e Forja com elegibilidade e compra de clava, todos 1280/390. O primeiro build foi interrompido por desconexão da máquina e repetido com êxito; processos e fixtures sintéticas encerrados. Candidato sem DDL, sem publicação e sem alegar 19 propriedades completamente automatizadas.

Gate V9/V10 integrado (`69c94ba9`): **4.027 testes em 513 suítes aprovados**, 191 testes/83 suítes condicionais não executados. Focais integrados 124/124; dois casos de regressão do EncounterBuilder legado resolvidos (ator sem `attacks`, certificado corrompido fail-closed; suíte focal posterior 18/18). TypeScript integral, lint (0 erros/32 avisos legados), build Next: todos aprovados novamente após correção do cabeçalho mobile para nomes longos. Dois bancos descartáveis loopback com 40 migrações cada, nenhum DDL de produção. Chrome/Mesa real **10/10** em 1280/390, com persistência/reload e ficha global intacta: Misericordiosa/Defensora (4), Energia Brilhante ignorando apenas armadura/escudo e levando em conta Defensora, morto-vivo imune, Trespassar Supremo duas tentativas (6). A primeira execução detectou overflow preexistente do cabeçalho em 390; diagnosticado no DOM e corrigido, todos os casos repetidos. Contrato Spell Storing (22 focais) permanece Consulta; Ki Focus permanece Consulta. Nenhuma promoção global de badges, nenhum deploy ou alteração de flags. 23/30 com alguma fatia parcial, não 23/30 plenamente automatizados.
