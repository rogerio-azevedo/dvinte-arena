# Checkpoint integrado — quatro frentes — 28/12/2026

Base de produção `c19665ce`, integração local `de128ab5` (Companion Ward, Invocações, Alinhar Arma e Grimório). Conflito único no writer Mesa: preservado gate SNA e lock canônico de economia de campanha antes de locks de sessão/herói, independentemente dos pilotos.

## Evidência local

- Vitest integral: 3.937 aprovados, 190 skips condicionais, 506 arquivos aprovados; sem falhas.
- TypeScript, lint (zero erros, 32 avisos preexistentes), Next build com flags OFF e segredo sintético explícito aprovados. Diff com CRLF legado verificado.
- Drizzle check, upgrade 35→40 em PostgreSQL descartável: prefixo hashes/data preservados, cinco tabelas sintéticas intactas, writers anteriores funcionais, NULL hold, zero linhas de piloto e replay de migration idempotente.
- PG direcionado: 16 testes Grimório/Anyspell, 16 gates Companion/SNA/Align, 1 PG engine SNA (mais 9 focais puros). Inicialmente dois harnesses recusaram DB genérico por desenho; repetidos com nomes explícitos em loopback e aprovados. Suite experimental Mímico permanece NO-GO já documentado, sem regressão no escopo aprovado: cast no percurso longo negado e fixture de continuação específica não presente em DB novo. Nunca ativar piloto Companion em produção nem publicar badges.
- As provas Chrome anteriores de Invocações, Alinhar Arma e Grimório 1280/390 foram preservadas; não reexecutadas integralmente depois das merges. Os usuários e fichas dessas provas eram sintéticos, nunca produção.

## Operação e limites

A publicação autorizada contempla 0035–0039 aditivas e flags novas OFF, sem habilitação de pilotos. Backups: console Neon do projeto ligado ao Vercel DVinte produção, retenção 6 horas e snapshot manual confirmado 28/12 21:30:44 UTC, sem expiração. Não exportar/abrir dados pessoais para backup. Aguardar validação efetiva do ledger e deploy Ready antes de considerar publicado. Ver [Grimório P2](../plans/mcp-grimorio-p2-downtime-fontes.md) para ordem de migration, rollback e escopo em aberto; ver [checkpoint das três outras frentes](story-summon-align-checkpoint-2812.md) para lacunas remanescentes. Não arquivar os quatro planos globais por esta fatia. Não alterar Nightstick (único +4), badges, fichas nem combates existentes.
