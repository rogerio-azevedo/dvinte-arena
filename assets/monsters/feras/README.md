# Feras lendárias do DVinte

Quatro miniaturas para as fichas existentes. Cada GLB contém as malhas, a hierarquia de articulações, as cores por vértice e os clipes. O eixo vertical é +Y e a frente é +Z. A base pertence ao tabuleiro, que mantém o preenchimento invisível. O porte e a ocupação são definidos pela ficha. A altura de arte é normalizada em casas para comparação com o cavaleiro Médio de 0,90.

| Modelo | ID canônico | Porte | Altura | Ação executável | Contato |
|---|---|---|---:|---|---:|
| Hidra de cinco cabeças | `five-headed-hydra` | Enorme 3×3 | 2,15 | `bites` | 520 ms |
| Quimera | `chimera` | Grande 2×2 | 1,56 | `bite` | 465 ms |
| Viverna (wyvern) | `wyvern` | Grande 2×2 | 1,57 | `sting` | 590 ms |
| Bulette | `bulette` | Enorme 3×3 | 1,64 | `bite` | 640 ms |

## Como testar

Em `/monsters`, selecione o nome em português na tabela para inspecionar o modelo com o cavaleiro 1×1. Acione **Ataque** cinco vezes na Hidra. As cinco tomadas se alternam por instância na ordem 3, 1, 5, 2 e 4. Cada uma usa o mesmo instante de contato e corresponde a uma única ação. O botão **Centralizar** repõe o ângulo de três quartos. Na vitrine integrada, selecione as quatro miniaturas diretamente e use **Atacar** para conferir o tempo de cada golpe.

- `Idle` e `Walk` fecham em ciclo. A Quimera e a Viverna têm decolagem, batida de asas e pouso no próprio movimento. A translação é responsabilidade do tabuleiro.
- `Attack` mostra a cabeça central da Hidra, a mordida do leão na Quimera, o ferrão da Viverna ou a investida de mandíbula da Bulette. A Hidra também tem `Attack_Head1`, `Attack_Head5`, `Attack_Head2` e `Attack_Head4`. As variantes compartilham a duração do clipe principal.
- `Hit` recua no lugar. `Death` encerra na pose caída.
- O lote não implementa regeneração, ataques adicionais, sopro da Quimera, veneno, voo de regras, escavação ou projéteis. As fichas e os efeitos de combate existentes permanecem intactos.

## Reprodução

Execute na raiz do projeto com as dependências do arquivo de lock instaladas.

```sh
node --import tsx assets/monsters/feras/build.ts
node_modules/.bin/vitest run --maxWorkers=2 --testTimeout=30000 lib/minis/feras.test.ts lib/minis/monster-tokens.test.ts components/MonsterCatalog.test.tsx components/MonsterTokenShowcase.test.tsx
```

O gerador usa as primitivas locais de `assets/monsters/forja/sculpt.ts` e o exportador de `scripts/tokens/export.ts`. Grava os quatro arquivos em `public/minis/tokens/monsters` e registra SHA-256, tamanho em bytes e duração dos clipes em `manifest.json`.

## Fontes e licença

Arte, geometria, articulações, movimentos e código originais do DVinte, mantidos sob os termos do projeto. Nenhuma licença pública adicional é concedida por este lote. KayKit Adventurers 2.0 e KayKit Character Animations 1.1, de Kay Lousberg, CC0 1.0, serviram como referências de proporção, leitura e cadência. Os GLBs foram construídos sem incorporar malhas ou clipes desses pacotes. Three.js, incluindo GLTFExporter e BufferGeometryUtils, usa a licença MIT.

## Verificação local

Base `afa6090`, em worktree separada. Os quatro IDs eram genéricos nessa revisão. O catálogo local passou a 192 fichas próprias, 489 genéricas e nenhuma sem modelo. Esses números refletem a base do lote antes de integrar o trabalho de outras branches.

- Dois builds dos modelos produziram os mesmos hashes. Os quatro arquivos somam 4.087.296 bytes.
- Vitest passou em 30 testes focados e em 929 testes no conjunto de 131 arquivos, com `--maxWorkers=2 --testTimeout=30000`. Dois testes da vitrine haviam excedido o limite padrão de 5 s em execução simultânea com a compilação. Nenhum teste ou limite do projeto foi modificado para a repetição.
- TypeScript com `--noEmit --incremental false` e `npm run build` passaram. ESLint dos arquivos alterados ficou limpo. O lint geral registrou 35 avisos em outros arquivos, sem erros.
- No Chromium com WebGL, o build de produção local de `/monsters` carregou os quatro arquivos com hashes idênticos ao manifesto. A troca direta entre as fichas não requisitou o esqueleto genérico. Foram conferidos porte, enquadramento com o cavaleiro, cinco ações de inspeção, cinco mordidas consecutivas da Hidra e os quatro tempos de impacto na vitrine integrada. Nenhuma partida real ou publicação foi feita.
