# P8 — recuperação, proteção situacional e utilidade
Base e5e4d2ed, sobre P7. Contratos puros inicialmente; P8A integra Regeneração no combate; P8B integra Encontrar Armadilhas na busca marcada de Story, sem promoção.
Dez IDs auditados no SRD local (spells.json, pin c7f30a0c); não repetem o inventário P6 de 150 rotas, P7 e R1/R2. Endure Elements e Gentle Repose excluídas por P6-defesa/P5; Neutralize Poison já automação. Air Walk exige coordenação verticalidade.
| ID | Regra / dependência da próxima fatia |
|---|---|
| delay-poison | Clérigo/Druida 2; suspende efeitos futuros, não cura danos prévios; exige ledger persistido de veneno e retomada ao expirar. |
| regenerate | Clérigo 7/Druida 9; 3 rodadas completas, 4d8+NC teto35, fadiga/exaustão/não letal; regeneração anatômica em 1 rodada se membro presente tocando, senão 2d10. Inertes não. |
| find-traps | Clérigo 2 pessoal; bônus insight metade NC máx10 em Buscar armadilhas; não autoriza desarme. |
| status | Clérigo 2, vivo/3 NC; vínculo consentido, mesma dimensão; direção/distância/condição geral somente ao conjurador, não revelar segredos, termina ao morrer/mudar plano. |
| water-breathing | Clérigo/Druida 3; divide 2h/NC pela quantidade tocada, mantém respirar ar. |
| water-walk | Clérigo 3; 10min/NC, um/NC, caminhar sobre líquidos; emerge 60 pés/rodada, lava ainda causa calor. |
| pass-without-trace | Druida 1, 1h/NC; não deixa pegada/cheiro, rastreamento mundano impossível, não torna invisível. |
| hide-from-animals | Druida 1: um tocado/NC, bloqueia sentidos inclusive extraordinários dos animais; toque no animal ou qualquer ataque encerra todos. |
| hide-from-undead | Clérigo 1: ocultação apenas perante mortos-vivos; inteligentes Vontade única por observador, irracionais automáticos; toque, expulsão/comando de morto-vivo ou ataque termina grupo. |
| air-walk | Clérigo/Druida 4; até imenso, inclinação até45°, metade velocidade inclinado, vento e descenso expirado/dissipado distinto AMF. Não é Fly. |
Todos reference; no adapter há propostas puras de alvo/tempo, não execução. Integração futura exige escolha exata do slot e fonte, V/RM inofensivas/consentimento, relógio, duração e idempotência, condições e projeção por viewer, P3 autoritativo, QA PG e browser da superfície real. Não inferir mecânicas de exploração/movimento ausentes nem forçar cura/tempo.

## P8A — recuperação de Regeneração (runtime candidato, ainda Consulta)

Canalização canônica de 3 rodadas completas; slot exato gasto uma vez no início, efeito no começo da quarta; RM interativa somente na conclusão e retomada canônica (aliado vivo), sem rolar antes nem consumir novamente. Cura 4d8+NC (teto +35), toda contusão, fadiga/exaustão; não restaura outros danos/veneno/condições. Alvos inimigos, mortos-vivos, construtos e inertes não elegíveis. Anatomia/regrowth e recusa individual explícita do alvo aliado ainda requerem arbitragem externa; convenção benigna de aliados do motor, sem TR hostil. Não é rota de descanso/exploração nem aprovação geral. Catálogo Consulta até homologação real.

## Bloqueios restantes
- Encontrar Armadilhas: P8B resolveu Search marcado, mas requisito especial de Trapfinding para outros mecanismos complexos/mágicos e Mesa com tipo de perícia explícito continuam pendentes. Não altera a política de busca existente nem concede desarme.
- Delay Poison: não há ledger de fases/doses.
- Status: fatos de planos, vínculo e projeção protegida.
- Water Breathing/Water Walk: oxigênio, superfícies fluidas e tempo dividido/ascensão.
- Pass Without Trace: ausência de trilhas no modelo.
- Hide From Animals/Undead: sensorial por observador, quebra de grupo e consentimento; não converter em invisibilidade.
- Air Walk: locomação própria em 3D e vento/queda; não copiar Fly.

## P8B — Encontrar Armadilhas (Story, ainda Consulta)

C2 Clérigo, pessoal, 1 min/NC, tempo de conjuração padrão. Usa slot preparado exato e relógio canônico Story fora de combate; persiste efeito em vitals após reload. Apenas `search-crypt-stair-trap` tem marcador autoritativo `trapSearch`. Bônus de intuição metade NC (teto +10), maior valor não cumulativo, não altera ficha global/Procurar genérico/desarme. Fixa bônus e modificador na solicitação P3; expiração remove benefício de futuras solicitações. A Mesa GM não aceita pré-buff até ter ação de busca explícita. Arena/combate podem registrar efeito, mas sem busca de armadilha, cobertura de benefício continua reference. Não confundir regra completa de trapfinding com o bônus desta fatia. Estender/Persistente elegíveis mecanicamente por natureza pessoal/duração, sujeitos aos custos/preparo canônicos; interfaces de exploração não ganharam novas opções de metamagia.

QA focal: 101/101 (9 suítes) incluindo Story real por fixture, escolha preparo, 6s, 13 min, bônus +6, recarga do save, P3, busca comum/desarme sem bônus, expiração; TS/lint focal verdes. Sem PG/Chrome/full/build nesta rodada. Não promove selo. Contagem: 161 registros/156 executáveis, 166 auditados; catálogo global 615 invariável.

## Integração pós Vigor / Fleshraker
Sobre b3dd3207, somente P8 (sem alterar catálogo/artefatos gerados). 120/120 focais (13 suítes), incluindo Regeneração, Encontrar Armadilhas, Círculo Vigoroso, Fleshraker e recursos Story. PG descartável 8/8 (4 suítes): Mesa C7 real, três rodadas e RM na conclusão, gasto único/ACL/CAS; Story Co-op, duas contas, C2/relógio +6s, slot exato, persistência do bônus P3 na cripta e ACL, sem alterações na ficha global; regressões P1B/Jornada. 616 verbetes (61 automáticas/56 parciais/499 Consulta), 162 runtime/157 executáveis/167 auditados. Novos permanecem Consulta.

Gate integral antes do delta de localização: 3403/3403 PASS (438 suítes); 128 testes/48 suítes skipped predefinidos. TSC global com typegen Next e lint global (28 avisos anteriores) aprovados. Localização PT-BR de dois verbetes SRD, sem mudança de runtime/IDs/suporte: nomes Regeneração / Encontrar Armadilhas, aliases bilíngues e descrição com limites explícitos; source TRANSLATIONS_PT_BR, shards/index/manifest consistentes. Contagem total e selos preservados, traduções reviewed +2/structured -2. Pós-localização focais 62/62 (10 suítes) e TSC/lint focais verdes. Sem build local/browser por espaço/escopo, gate Vercel pendente.
