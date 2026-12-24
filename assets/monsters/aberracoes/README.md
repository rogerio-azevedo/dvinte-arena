# Aberrações subterrâneas

Os quatro IDs usavam a miniatura genérica na base `601b7a6`. O catálogo em `lib/minis/aberracoes.ts` associa cada GLB a uma única ficha. A grade vem do porte da ficha. A altura é visual, em unidades da cena, e permite que uma criatura alongada ocupe mais casas do que uma criatura vertical. A cena desenha o disco de equipe separadamente.

| Criatura | ID | ND | Porte | Altura | Impacto | Movimento |
| --- | --- | ---: | --- | ---: | ---: | --- |
| Abolete (Aboleth na ficha) | `aboleth` | 7 | Enorme 3×3 | 1,51 | 530 ms | Ondulação da cauda e das nadadeiras, três olhos verticais, quatro golpes alternados |
| Chuul | `chuul` | 7 | Grande 2×2 | 1,49 | 510 ms | Quatro pernas segmentadas, tentáculos bucais e duas pinças articuladas |
| Otyugh | `otyugh` | 4 | Grande 2×2 | 1,47 | 555 ms | Marcha em três pernas, haste ocular, dois tentáculos espinhosos e bote com mordida |
| Enlaçador | `roper` | 12 | Grande 2×2 | 1,72 | 580 ms | Estalagmite com seis filamentos retráteis, olho e mandíbula móveis |

## Movimentos e limites do combate

Os GLBs são autocontidos. As articulações animam as peças no lugar. `Idle` e `Walk` fecham o ciclo, `Attack` atinge a extensão do gesto na metade do clipe, `Hit` recua e `Death` termina na pose caída. Cada instância mantém sua própria sequência de golpes.

- Abolete alterna `Attack`, `Tentacle_2`, `Tentacle_3` e `Tentacle_4` para o ataque `tentacle`. O nado é visual. Não se acrescentam regras de levitação, muco ou poderes mentais.
- Chuul usa `Attack` e `Claw_Right` para `claw-left` e `claw-right`. Os tentáculos bucais não aplicam paralisia.
- Otyugh usa `Attack`, `Tentacle_Right` e `Otyugh_Bite` para `tentacle-left`, `tentacle-right` e `bite`. A mordida está disponível no painel de animações. Nenhuma doença foi adicionada.
- O ID do ataque natural permite escolher um clipe específico. O evento visual da mesa pode trazer apenas o tipo de ataque e a figura usa a primeira arma da ficha. Nesse caso os ataques repetidos alternam os membros e a mordida do Otyugh não é garantida. As regras existentes de agarrar e constrição permanecem com o motor.
- O único ataque executável do Enlaçador é `strand`, toque à distância. `Attack` faz um gesto curto sem disparar flecha ou magia. `Inspect_Bite` e `Inspect_Strands` demonstram a mordida e a extensão seguida da retração dos seis filamentos. Ambos aparecem como inspeção em `/monsters`, fora do mapeamento de combate. Não há arrasto nem enfraquecimento novos.

## Reprodução e testes

Na raiz do DVinte com as dependências instaladas, execute os comandos abaixo. O gerador usa `assets/monsters/forja/sculpt.ts` e `scripts/tokens/export.ts`, escreve os quatro modelos em `public/minis/tokens/monsters` e atualiza `manifest.json` com bytes, SHA-256, escala e duração dos clipes.

```sh
node --import tsx assets/monsters/aberracoes/build.ts
node_modules/.bin/vitest run --maxWorkers=2 --testTimeout=30000 lib/minis/aberracoes.test.ts lib/minis/monster-tokens.test.ts lib/minis/kaykit.test.ts components/MonsterCatalog.test.tsx components/MonsterTokenShowcase.test.tsx
node_modules/.bin/vitest run --maxWorkers=2 --testTimeout=30000
node_modules/.bin/tsc --noEmit --incremental false
npm run lint
npm run build
```

### Verificação local antes da integração

- Duas gerações produziram o mesmo manifesto e os mesmos hashes. Os testes carregam os GLBs, conferem ficha, escala, apoios e pontos de contato, movimento de cada membro, ausência de projéteis, limites do piso e instante do golpe em 49 amostras por clipe. A alternância foi verificada em duas instâncias independentes.
- Passaram 52 testes focados e 1.091 testes em 157 arquivos na suíte completa. TypeScript e build passaram. ESLint sem avisos nos arquivos do lote. O lint geral encontrou 35 avisos em outros arquivos e nenhum erro.
- No Chromium de testes com WebGL, a rota local `/monsters` do build de produção mostrou 682 fichas, 200 próprias, 482 genéricas e zero sem modelo. A troca direta entre os quatro IDs carregou os hashes esperados sem pedir o esqueleto genérico.
- Para reproduzir a inspeção, selecione Aboleth, Chuul, Otyugh e Enlaçador na tabela. Compare o porte com o cavaleiro 1×1. Use Parado, Andar, Ataque, Dano e Morte. Repita Ataque quatro vezes no Abolete e confira os botões adicionais nas outras fichas. Na vitrine integrada, selecione cada um e use Atacar para verificar o tempo de impacto. Esse fluxo passou sem erro de página. Nenhuma partida real foi executada.

## Créditos e licenças

Geometria, articulações, movimentos e código originais do DVinte, sob os termos do projeto. KayKit Adventurers 2.0 e KayKit Character Animations 1.1 de Kay Lousberg (CC0 1.0) orientaram proporções, paleta e ritmo. Os modelos não incorporam malhas ou clipes desses pacotes. Three.js, GLTFExporter e BufferGeometryUtils são distribuídos sob licença MIT.
