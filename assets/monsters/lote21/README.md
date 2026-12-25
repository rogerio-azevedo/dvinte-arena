# Bestiário Global — Lote 21 (7 Humanoides Monstruosos + 3 Aberrações)

Gerador procedural dos 10 tokens 3D animados do Lote 21 (`green-hag`, `grimlock`, `harpy-archer-7th-level-fighter`, `phthisic`, `sahuagin`, `sea-hag`, `unbodied`, `aboleth-psionic`, `athach`, `choker`).

## Execução

```bash
npx tsx assets/monsters/lote21/build.ts
```

Gera os arquivos `.glb` em `public/minis/tokens/monsters/` e atualiza `assets/monsters/lote21/manifest.json` com SHA-256 e durações dos 5 clipes (`Idle`, `Walk`, `Attack`, `Hit`, `Death`).
