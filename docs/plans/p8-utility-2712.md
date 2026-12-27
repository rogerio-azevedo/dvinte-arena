# P8 — recuperação, proteção situacional e utilidade
Base e5e4d2ed, sobre P7. Módulo puro, nenhuma ação legal, mutação, catálogo, promoção ou integração.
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
