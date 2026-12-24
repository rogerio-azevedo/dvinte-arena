# Elandor, primeiro lote

Na raiz do DVinte, com as dependências do lockfile instaladas, execute

```sh
node --import tsx assets/heroes/elandor/build.ts
node assets/heroes/elandor/preview.mjs /tmp/elandor.html
node_modules/.bin/vitest run lib/minis/elandor.test.ts components/HeroPicker.test.tsx
```

O HTML local contém os quatro GLBs e o cavaleiro de referência. Arraste para girar e selecione um herói para testar o contato, a magia, a retirada da arma e os acessórios. A vitrine não lê fichas nem escreve na campanha. O manifesto contém as medidas XYZ em repouso, bytes, duração dos clipes em segundos e SHA-256. Os tempos de ação em milissegundos vêm de `lib/minis/elandor.ts`.

| ID | Altura em relação ao cavaleiro | Impacto | Soltura | Aparência inicial |
|---|---:|---:|---:|---|
| elandor-valandil | 1,08 | 550 | 700 | Cajado e orbe |
| elandor-malakir | 1,08 | 500 | 500 | Bordão e orbe |
| elandor-tharion | 0,96 | 650 | 600 | Espada de duas mãos |
| elandor-caelum | 1,14 | 450 | 650 | Espada longa e escudo comum |

O pivô de Root fica no chão, entre as botas. +Y aponta para cima e +Z para a frente. O tabuleiro decide o porte e desenha o disco. A animação de caminhada é cíclica, sem translação da raiz. A queda mantém a pose final. Os gêmeos compartilham Face e Hair. As articulações Wing e Fan de Caelum recolhem as asas. Guard usa a espada de Tharion ou o escudo de Caelum.

A posição de Contact marca o extremo da arma original. As mãos de Tharion são filhas de Grip, e as articulações dos braços seguem os pulsos por cinemática inversa. Weapon, Orb, Escudo e Shield_Alternate são peças independentes. A opção visual alternateShield é explícita. As trocas usam os slots handslotr e handslotl. As poses de golpe foram calibradas para o equipamento original. Armas substitutas reutilizam o gesto da miniatura.

A cena lê Spell_Origin em coordenadas mundiais no quadro de soltura e calcula o voo até o destino. O ponto permanece na mão quando o acessório sai. Gestos de apoio e toque não precisam de projétil. Nenhuma chama, magia permanente, capacidade de voo ou item é concedido pelo GLB.

## Créditos

Geometria, rig, animações e gerador originais do DVinte sob os termos do projeto. Retratos privados autorizados pelo Mestre usados como referência, sem inclusão no pacote. A vitrine local compara os modelos com Knight de KayKit Adventurers 2.0 e clipes de KayKit Character Animations 1.1 de Kay Lousberg, CC0 1.0. Three.js, GLTFExporter, GLTFLoader e BufferGeometryUtils usam licença MIT.
