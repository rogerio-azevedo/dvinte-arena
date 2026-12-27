# P8 — recuperação, proteção situacional e utilidade
Base e5e4d2ed, sobre P7. Contratos puros inicialmente; P8A integra recorte de Regeneração no combate, sem promoção.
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
- Encontrar Armadilhas: somente Search explicitamente marcado como busca de armadilha; bônus de intuição, elegibilidade de Search complexo/mágico, não concede desarme. Story tem catálogo de percepção, mas requer marcação e aplicação canônica no pedido P3. Mesa demanda contexto de busca explícito.
- Delay Poison: não há ledger de fases/doses.
- Status: fatos de planos, vínculo e projeção protegida.
- Water Breathing/Water Walk: oxigênio, superfícies fluidas e tempo dividido/ascensão.
- Pass Without Trace: ausência de trilhas no modelo.
- Hide From Animals/Undead: sensorial por observador, quebra de grupo e consentimento; não converter em invisibilidade.
- Air Walk: locomação própria em 3D e vento/queda; não copiar Fly.
