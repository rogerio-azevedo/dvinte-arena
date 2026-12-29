# Bestiário Global — Lote 22 (10 Aberrações)

Gerador procedural dos 10 tokens 3D animados do Lote 22 (`cloaker`, `dark-naga`, `delver`, `destrachan`, `drider`, `ethereal-filcher`, `folugub`, `gibbering-mouther`, `grick`, `guardian-naga`) e módulo compartilhado `naga.ts` reutilizado pelo Lote 23.

## Execução

```bash
npx tsx assets/monsters/lote22/build.ts
```

## Escavador

Para regenerar apenas o Escavador e sua entrada no manifesto, execute `node --require tsx/cjs assets/monsters/lote22/build.ts --delver` na raiz. O modelo usa a base Enorme de 3×3 do tabuleiro. A animação Attack avança as duas nadadeiras aos 555 ms. O limo é parte da malha.
