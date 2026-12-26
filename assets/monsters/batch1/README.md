# Bestiário 3D — lote 1

> Registro histórico. Para gerar e conferir as aranhas em uso, consulte a [família da Floresta Esquecida](../aranhas/README.md).

Originais GLB aprovados (sem alteração), fontes do gerador e manifesto com SHA-256 em glbs/ e scripts/.
A aplicação usa cópias de distribuição em public/minis/tokens/monsters/.

## Originais

- Hobgoblin Capataz: espada e escudo, médio 1×1, Sword_Shield_Slash (630 ms).
- Carniçal: garras, médio 1×1, Claw_Swipe (600 ms).
- Aranha Gigante: rig de oito pernas, Attack (460 ms). Fichas SRD Média 1×1 e Grande 2×2 preservadas.

Cinco clipes por modelo: idle, andar, atacar, receber dano e morte. Malhas, materiais, armas, adaptação e rig aracnídeo autorais elaborados para DVinte.
O rig humanoide e curvas-base usam KayKit Adventurers 2.0 e Character Animations 1.1, de Kay Lousberg, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/); arquivos de licença em public/minis/KayKit_*/License.txt.

A partir da raiz: `npm exec -- tsx assets/monsters/batch1/scripts/validate-glbs.ts` valida os binários aprovados.
O `build-batch1.ts` regenera apenas os originais dentro de batch1/glbs/; precisa de revisão visual e sincronização explícita antes de alterar qualquer cópia pública.
Não publicar automaticamente uma regeneração. O manifesto de integração registra as versões distribuídas atuais e seus IDs de ficha.
