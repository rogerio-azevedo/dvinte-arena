# Bestiário Global — Lote 20 (6 Construtos + 4 Humanoides Monstruosos)

Gerador procedural dos 10 tokens 3D animados do Lote 20 (`clay-golem`, `flesh-golem`, `homunculus`, `psion-killer`, `retriever`, `zelekhut`, `annis`, `centaur`, `derro`, `doppelganger`).

## Execução

```bash
npx tsx assets/monsters/lote20/build.ts
```

Gera os arquivos `.glb` em `public/minis/tokens/monsters/` e atualiza `assets/monsters/lote20/manifest.json` com SHA-256 e durações dos 5 clipes (`Idle`, `Walk`, `Attack`, `Hit`, `Death`).
