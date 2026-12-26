# Valdória — artes da Vigília, Matilha e Floresta

> Registro histórico. Para gerar e conferir as aranhas em uso, consulte a [família da Floresta Esquecida](../aranhas/README.md).

Três GLBs autocontidos no estilo low-poly do jogo, sem reusar corpos/texturas KayKit. KayKit é referência estética, não origem das malhas. Criações originais do projeto; Lobo Atroz deriva do rig quadrúpede autoral do Lobo Cinzento, com geometria, pose, cadência, paleta e silhueta próprias.

| Modelo | Ficha canônica | Aparência no tabuleiro | Contato visual |
| --- | --- | --- | --- |
| Esqueleto da Vigília | `human-warrior-skeleton` | Médio 1×1, altura 1,02u. Osso, morrião e escudo de bronze oxidado, cimitarra. | `Attack` corte 420 ms; `Claw` garra 420 ms. |
| Lobo Atroz | `dire-wolf` | Grande 2×2, altura 1,14u (+31% do Alfa e +62% do Cinzento). Nuca arqueada, ombros abertos, presas longas e pelagem cor de carvão. | `Attack` bote pesado 512 ms. |
| Predadora da Floresta | `monstrous-spider-large` | Grande 2×2, altura 0,985u. Carapaça espinhosa verde-petróleo, oito patas com marcha alternada e pinças articuladas. | `Attack` mordida 546 ms. |

Todos incluem Idle, Walk, Attack, Hit, Death; Esqueleto também Claw. Não há translação global acumulada; pequenos avanços dos ataques são locais ao token e não mudam nenhuma casa. `monstrous-spider-medium` continua no GLB original `aranha-gigante.glb` com a mesma escala, `wolf` e `lobo-alfa` ficam intactos. O Cap.4 já gera o ID de Esqueleto. O Lobo Atroz aparece quando determinado roster legado seleciona essa ficha, e não substitui o Alfa adaptativo. A Predadora já é selecionável no Bestiário; o encontro de floresta do Cap.6 ainda é planejamento. A garra reserva clipe para ataques naturais; o parser corrente lista a cimitarra como primeiro ataque da ficha do Esqueleto. Nenhuma nova regra, personagem, composição, ficha, save ou ataque é registrada.

Fontes de geração em `scripts/`, Three.js do projeto. Dados de visualização também no manifesto da Predadora e no README de Esqueleto. Execute os scripts a partir de um checkout com dependências instaladas; os argumentos de saída seguem os scripts individuais.
