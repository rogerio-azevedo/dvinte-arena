# Gate integrado Dino P1B/P1C + Spell Storing com pilotos OFF (29/12)

Base publicada `154b544dc8691186b1d2a44fab683686b0b37a10`.
Merges completos de `c13833424780334774a94dc53a095e52392b640b` e
`2e43d2296e01da9cc0609619e566af2323d8cd43`, sem conflitos;
merge combinado `fefcfe8526451adfc76cfa86ded6a8bcb5fb8b53`.
Nenhuma alteração de produto após merge. Primeiro conjunto 40 migrations
preservado, somente 0040–0043 + snapshots/journal aditivos.

## Gates

- 138 focais aprovados/7 PG condicionais em 11 suítes, incluindo
  Dino P3, A1/A3, terreno, UI de armazenamento/custódia e contrato.
- Primeiro full 4.163 aprovados, 1 timeout de 5.088ms em fairness
  combinatória AI v2 (limite 5s). Retry isolado dessa suíte 21/21,
  full com 6 workers **4.164 aprovados/526 suítes** (198 testes e
  83 suítes skipped condicionais). Nenhum timeout/teste alterado.
- Typegen, TSC integral e lint 0 erros/32 warnings baseline. Next
  build de produção verde.
- PostgreSQL loopback exclusivamente efêmero: incremental 40→44,
  40 hashes originais idênticos e **8/8** testes PG de armazenamento e
  custódia; segundo PG migration fresh 44. Runner inicial abortou
  na conexão local por trap de limpeza Zsh; corrigido apenas runner
  temporário e reexecutado com novo PG.
- Chrome real com Next START, 9/9 cenários: Spell Storing desktop 1280
  todas flags OFF, três papéis sem UI/projeção privada, API 404 até
  mesmo GM autenticado, ledger ausente e global intacta. Mobile 390
  opt-in sintético exato, consentimento, carga, golpe físico/recusa,
  reload, descarga RM manual resistida, sem débito duplicado. Desktop
  1280 opt-in, transferência bilateral, venda e preservação global.
  Dino P1C 6/6 em 1280/390: caminho Treino Tático real, Garra/Rasgar
  após Hold original certificado pelo motor, P3 manual ou timeout
  10s após reload e RD integral sem dose/duplicação. P1B 6/6 do gate
  anterior preservado, focais/full combinados reexecutados.
- Smoke 5/5 rotas HTTP200 em cada um dos cinco processos de prova;
  nenhum pageerror nos scripts Chrome. Bancos, fixtures de login e
  cache de dados efêmeros removidos, serviços encerrados.
- Consulta somente nomes de env Vercel production: todas as
  `GM_SPELL_STORAGE_*` ausentes (portões fail-closed), nenhum
  valor/segredo exibido e nenhuma configuração alterada. MCP pilot
  preexistente fora de escopo permaneceu intacto.

## Escopo de liberação e limites

Dino Bote/Derrubar/Agarrar/Imobilizar/Garra/Rasgar apenas Treino
Tático/Sandbox local, marcadores de novos encontros; demais hosts,
metamorfoses, voo/geometrias complexas continuam não homologados.
Spell Storing **Consulta** no compêndio, host Mesa restrito:
carga de Toque Chocante C1/NC12, arma física elegível, consentimento,
RM manual, transferência e custódia. Sem novas cargas com flags OFF.
Nenhum piloto de armazenamento habilitado em produção; só evidência
opt-in sintética loopback. Migrações 0040–0043 podem instalar
constraints e triggers mesmo OFF; requerem precheck/backup, aprovação,
janela operacional e verificação pós-DDL separados (runbook dedicado).
Este gate não executou DDL, push/deploy, alteração de flags ou fichas reais.
