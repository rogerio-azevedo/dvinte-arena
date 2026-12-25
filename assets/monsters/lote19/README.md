# Bestiário Global — Lote 19 (4 Mortos-Vivos + 6 Objetos Animados)

Gerador procedural dos 10 tokens 3D animados do Lote 19 (`wolf-skeleton`, `wraith`, `wyvern-zombie`, `young-adult-red-dragon-skeleton`, `animated-object-small` a `animated-object-colossal`).

## Execução

```bash
npx tsx assets/monsters/lote19/build.ts
```

Gera os arquivos `.glb` em `public/minis/tokens/monsters/` e atualiza `assets/monsters/lote19/manifest.json` com SHA-256 e durações dos 5 clipes (`Idle`, `Walk`, `Attack`, `Hit`, `Death`).
