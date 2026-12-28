# Checkpoint integrado: Companion, Invocações, Alinhar Arma (28/12/2026)

Base publicada: `c19665ce`. Integração serial: `d3e218c7` (merges de `76ae4265`, `e6c284a3`, `aed92232`). Nenhuma modificação de DDL/schema; nenhum commit do Grimório pendente. Branches e worktrees fonte preservadas. Nenhum push ou deploy por esta homologação.

## Gates

- Vitest integral: 3.914 aprovados, 175 skips condicionais, 502 arquivos aprovados; nenhuma falha. Posteriormente corrigida uma não-nulidade insegura exclusivamente no teste PG de receipt Companion; retestada no banco descartável.
- PG dedicado em loopback: 16/16 (Companion C2a 1, C2c 4, morte/substituição 1, proof 1; Alinhar Arma 1; Invocações runtime 7 e escrita guard 1). As migrations existentes foram aplicadas somente nos bancos descartáveis; cluster encerrado. Alinhar Arma inicialmente tentou inicializar DB antes de setar env; repetição com DATABASE_URL explícita local aprovou.
- Build Next produção local aprovado (exit 0, URL de DB descartável propositalmente sem serviço); typegen / TypeScript integral aprovados; ESLint 0 erros / 32 avisos existentes. Diff verificado com CRLF histórico. Sem alterações de `drizzle/`, `lib/db/` nem da regra Nightstick único +4, coberta pelo full.
- Provas Chrome 1280/390 das branches Alinhar Arma e Invocações preservadas; não executado Chrome integrado. Não há CTA pública de ward Companion; não afirmar homologação browser do cast.

## Escopo e limites

- Companion: [plano](../plans/story-companion-poison-ward-2812.md), piloto interno apenas. Morte fresca via Mímico/noite, derrota/retry/aceitação/timeout, duração/receipt/slot e substituição validados. Mímico com ward em disputa real não concluído; não alterar HP, resultados, nem ignorar cadeia de capítulos; ressurreição do mesmo animal e CTA pública seguem não aprovadas.
- Invocações: [plano](../plans/magias-p3b-invocacoes-temporarias.md), [prova C7](p3b-template-smite-contract-2812.md). Ingresso privado exclusivamente teste/QA local isolado com opt-in explícito do Mestre; produção/preview nunca ativam. Não promover badges nem ligar flags. Dispels, AMF, banimento, opções especiais, comandos e outros hosts ainda abertos.
- Alinhar Arma: [plano](../plans/align-weapon-runtime-2712.md). Piloto Mesa opt-in, flag OFF por padrão; cast dono / C2, receipt e carry entre encontros, validade temporal e qualificador redução de dano; sem dano Sagrado inventado. Ainda pendentes exploração, terceiros/transferência/munição, ameaça/AoO/reforço e demais modos.
- Grimório (migração, consentimento e validações próprias) permanece excluído. Não encerrar planos globais nem promover cobertura dos escopos remanescentes.
