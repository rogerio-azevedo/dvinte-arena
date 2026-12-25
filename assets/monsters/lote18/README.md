# Bestiário Global — Lote 18 (10 Mortos-Vivos)

Gerador procedural dos 10 tokens 3D animados do Lote 18 (`ghast`, `gray-render-zombie`, `greater-shadow`, `minotaur-zombie`, `ogre-zombie`, `owlbear-skeleton`, `shadow`, `troglodyte-zombie`, `troll-skeleton`, `vampire-spawn`).

## Execução

```bash
npx tsx assets/monsters/lote18/build.ts
```

Gera os arquivos `.glb` em `public/minis/tokens/monsters/` e atualiza `assets/monsters/lote18/manifest.json` com SHA-256 e durações dos 5 clipes (`Idle`, `Walk`, `Attack`, `Hit`, `Death`).
