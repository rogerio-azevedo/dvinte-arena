# Checkpoint integrado 29/12 — consumíveis A1 + Fleshraker P1A

Base publicada: `6c589bfe8e0fec3cccbbc0a6d1914d19ca905ac6`.
Merges locais, sem conflito, de `11c83795faf0ec062df40e7121713ae92beeb84c`
(A1) e `c6af62e3d7c98f110639ef99f741c3be60bd5d66` (P1A).
Não inclui os candidatos privados A2, P1B nem Spell Storing/DDL 0040+.

## Escopo honesto

- **A1**: ação de item com identidade explícita incorreta, repetida, esgotada
  ou divergente não reaproveita uma instância diferente ou uma entrada legada
  espelhada. Instância válida conserva o comportamento canônico de uso/carga.
  Compatibilidade de inventário sem instância permanece no caminho legítimo
  legado. Contrato puro de autorização spell trigger/Enganar Item e Ampliação
  Infernal não tem ingresso público, ação, ativação, custo ou integração
  host: Infusão Infernal permanece manual/consulta. Nenhuma extensão de UMD a
  todos os itens ou mudança na ficha.
- **P1A**: primeiro oposto Derrubar após Bote Saltador com ferimento válido
  em Treino Tático/Arena Sandbox **local nova**, opt-in. P3 manual/timeout,
  nenhum teste antecipado ou nova ação/dano/ataque, condição prone uma vez.
  Agarrar/Imobilizar e ocupação sobreposta permanecem explicitamente manuais;
  fora desse piloto, sequência inteira continua adjudicada. Não promove selo
  global, não ativa Story/online/Mesa nem fecha P1B.
- Interação: regressão na mesma luta com Fleshraker NPC e jogador defensor,
  pedido manual de Derrubar bloqueia tentativa de item durante pendência,
  resolução mantém prone, ID falso não consome, ação legal da varinha com
  identidade exata consome uma carga sem repetir resultado/follow-up do Bote.

## Gates

- Focais combinados 73/73 em quatro suítes (Dino P0/P1A/P2, A1 contrato,
  phase5-effects e Baltazar). Após pequena asserção adicional do controlador
  P3 para eliminar warning novo, Dino reexecutado 33/33.
- Vitest integral: **4.124 testes aprovados, 522 suítes**; 191 testes e
  83 suítes condicionais/legados skipped. Next typegen e TypeScript integral
  `--noEmit` passaram. ESLint integral 0 erros e 33 warnings no primeiro
  gate (um no novo teste, removido); lint focal dos arquivos ajustados
  reexecutado sem warnings, permanecem os 32 avisos anteriores da base.
- Next build de produção verde, usando exclusivamente banco local efêmero.
- PostgreSQL 15 efêmero, loopback, **40 migrações** em cada um de dois bancos
  temporários, nenhuma nova migração no diff público.
- Chrome real via Next start: **6/6**, três casos em 1280x900 e três em
  390x900, fixtures/donos sintéticos. Entrada Treino Tático → demonstração →
  Matilha de Lobos verifica opt-in. Fixture de investida certificada pelo
  motor, ação real Atacar → alvo → Cauda → pedido P3; desktop clique no dado,
  mobile reload/timeout 10s. Prone e evento manual restante exatamente uma
  vez após novos reloads, sem hold inventado. Caso novo: abertura real de
  Itens, duas instâncias de mesma varinha — uma esgotada, outra com duas
  cargas — e espelho legado; ação por UI reduz apenas a exata de 2 para 1,
  esgotada mantém 0, dano e reload comprovados. Primeira execução com ambos
  viewports em mesma sessão atingiu limitação real de cadastro no quarto
  usuário sintético (HTTP 429, casos desktop 3/3 passaram); mobile 3/3
  reexecutado com novo banco/sessão de teste via `QA_WIDTH=390`, sem alteração
  de rate limit, ACL ou configuração de segurança. Nenhum erro de página
  nas execuções finais dos seis casos.
- Next/PG de teste encerrados, fixtures removidas. Sem dados reais,
  flags prod, DDL prod, alteração em main local ou publicação por este gate.

## Pendências preservadas

Infusão Infernal e host público de varinha com metamagia (A2+); cadeia
Agarrar/Imobilizar, lease de ocupação e saídas legítimas (P1B+); Spell Storing
continua outra frente privada. Publicação deve usar somente este candidato
de checkpoints e requer autorização da coordenação.

## Gate integrado adicional A3 — Infusão Infernal (29/12)

Integração serial `25f78830` sobre `60f68bf1` com `1dae2ac9`,
sem conflitos. A3 contém apenas o bridge A2 necessário e o piloto A3;
Spell Storing, P1B e todas as migrações privadas permanecem fora.
A1/P1A preservados, sem alteração no selo geral ou ingresso em outro modo.

- Focais combinados: **101/101** em 7 suítes; full Vitest **4.129/4.129**
  aprovados em 523 suítes, 191 testes/83 suítes condicionais skipped.
- Next typegen + TSC integral `--noEmit --incremental false`, ESLint integral
  0 erros/32 avisos já existentes, Next build de produção aprovado.
- Dois bancos PG loopback descartáveis migrados até 40; primeiro smoke
  abortado por variável de shell reservada (`status`, não falha do produto).
  Retry com variável corrigida e mesmo build: 5/5 HTTP200 (`/`, `/campaign`,
  `/compendio`, `/characters`, `/arena/local`); Chrome real 1280 e 390 **2/2**,
  clique em Invocações → Sacar/Infundir → recarregar → encerrar turno →
  guardar varinha, alcance 200 pés, carga (0/1), uso diário −1, RNG/recibo
  idempotente, custódia e economia de ação. Sem overflow/pageerror. Não
  prova compra/seleção do piloto por ficha real; seed sintético certificado.
  Gate anterior A1/P1A Chrome 6/6 preservado; nesta integração reexecutados
  os focais A1/P1A, não os seis casos Chrome novamente.
- Next/PG encerrados e fixtures removidas. Nenhum DDL ou flag/registro real,
  nenhum push/deploy feito por este gate. `drizzle` sem diff e ambos os
  candidatos ancestrais do pacote. Infusão segue Arbitragem do Mestre fora
  do treino opt-in; outras metamagias, RM/UMD d20 P3 e bastões manuais.
