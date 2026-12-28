# Manto do Deslocamento Maior — Arena Coop Sandbox

**Gate 28/12:** Checkpoint integrado 94aba9af aprovado para publicação: PG Arena Sandbox Coop 1/1 e Mesa 1/1, 3819 full, TS/lint/build. O piloto Mesa encerrado como fatia e registrado em archive/major-cloak-mesa-pilot-2812.md; flag OFF por padrão. Este plano permanece ativo: Chrome real do Sandbox Coop, ledger diário autoritativo da Mesa, Multiplayer persistente/PvP, Story e d100 P3. Nenhum selo geral promovido.

Checkpoint: implementação candidata em branch isolada sobre `27d9726a`; não publicada. Anteriormente só Treino Tático/Arena Local isolada tinham o orçamento.

## Escopo entregue

- Novo lobby PvE multiparticipante explicitamente isolado (Arena Sandbox) cria a reserva de 15 rodadas por instância equipada canônica remapeada. A identidade do contexto é o ID da arena criada no servidor, com um único dia virtual; nenhum saldo nasce em recarregamento, troca de etapa ou ficha antiga.
- Uso é ação padrão de comando com 50% de chance de erro pós-CA pelo motor existente. Ilusão não acumula chance de erro com outras fontes, respeita visão da verdade/antimagia e equipamento incompatível. O d100 continua resolvido pelo motor; a rolagem manual interativa P3 não foi implementada nesta fatia.
- `arena.combat` é o journal autoritativo no servidor, salvo em CAS de versão junto aos participantes. Em `/next`, cobra-se somente o já consumido, desativa-se o efeito e preservam-se os receipts do mesmo dia. Ajustes de equipamento da Arena Sandbox são proibidos durante a luta; equipar outra instância entre etapas não cria saldo naquele treino. O fluxo não toca progressão, economia ou ficha oficial.
- O comando inclui o identificador do encontro e `actionId`. Reload/retry idempotente retorna o mesmo estado; comando atrasado da etapa anterior não é executado. Saldo e receipts só são projetados ao proprietário; log dos demais não expõe o saldo restante. A projeção cliente nunca passa a ser fonte do ledger.
- Sem nova migration ou consulta a dados reais. Mantém PvP (incluindo revanche), Arena Multiplayer persistente, Story Solo/Coop e Mesa indisponíveis até contratos separados de relógio, escopo/transferência e replays. Não promove badge geral.

## Evidências locais, 28/12

- 25/25 focais em 4 suítes: motor real do manto, controles, projeção e contexto/continuidade.
- 3 regressões adicionais de ArenaClient real (jsdom; board 3D mockado), desktop/mobile e ausência de controle no aliado.
- PG15 local descartável, banco `dvinte_cloak_qa` com migrations: 1/1 E2E com três contas sintéticas via BetterAuth, lobby misto, início, resolução de iniciativa, POST real com 403 para aliado e 200 para dono, retry sem alteração do CAS, vitória sintética, `/next` consumindo o mesmo ledger e retry antigo 409; ambas fichas oficiais intactas.
- TypeGen, TypeScript e ESLint focal aprovados. Gate final: repetir em base integrada e Chrome real com 2 contas, 1280× e 390×, SSE/reload, concorrência e passagem real de etapa. Ainda não homologado em navegador real.

## Próximas fatias

1. Arena Multiplayer persistente e PvP: política explícita sobre a identidade e ciclo diário em revan­che/sessões e proteção contra uso simultâneo em partidas. Não reaproveitar o dia isolado como se fosse oficial.
2. Story Solo/Coop: ledger não retrocedível por checkpoint, noite, Mímico, retries; relógio de aventura e ledger transacional precisam avançar juntos; fronteira diária comprovada.
3. Mesa: autoridade de GM e dono, relógio de mundo, transferência de equipamento, retomada e flags.
4. P3 d100 humano após acerto de CA, com sigilo sobre origem e sem alterar RNG ou duplicar dano/receipts.
