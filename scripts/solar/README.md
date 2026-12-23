# Catálogo solar do DVinte

A coleção tem 22 miniaturas, com duas apresentações para cada um dos 11 visuais em `lib/minis/solar-roles.ts`. Druida, monge e bardo são opções de aparência independentes das classes jogáveis. O druida leva um cajado de galhos, o monge usa um bastão e o bardo empunha um florete. O alaúde fica preso ao peito e acompanha as trocas de arma.

Para regenerar os GLBs, rode `node --import tsx scripts/solar/build.ts` na raiz do projeto. As formas e roupas ficam em `heroes.ts` e `shapes.ts`. O gerador monta as armas e ajusta as poses de repouso. Os retratos WebP são renderizados à parte em `public/minis/solar/portraits`. Para validar o catálogo, rode `pnpm exec vitest run scripts/solar lib/minis components/HeroPicker.test.tsx`.

A prévia e a arena usam a mesma trajetória em `lib/minis/solar-projectile.ts`. O eixo local +Z acompanha a direção de voo. A origem da flecha fica junto à corda na soltura e a ponta alcança o alvo no quadro de impacto.

## Histórico do protótipo original

Protótipo de avaliação baseado em 309425f. Abra combate.html no navegador com WebGL. Clique em Catálogo para testar os modelos e em Criação para experimentar o assistente. A página usa os componentes de /characters/new com navegação e salvamento simulados. Recarregar descarta a ficha. O HTML local inclui os GLBs solares e os heróis DVinte. Os antigos GLBs externos KayKit e itens avulsos da loja requerem o app completo.

## Auditoria e direção de arte

O assistente anterior reunia identidade, raça, classe, alinhamento e inimigo predileto na primeira tela e terminava no token. Agora são sete etapas, mais magias quando a classe conjura. O assistente usa os orçamentos, pré-requisitos, alinhamentos, equipamentos e validação do jogo. A revisão precede a gravação. A edição de personagens salvos continua na ficha existente. Os IDs antigos e as opções originais permanecem disponíveis.

| Classe | Base atual | Proposta solar |
| --- | --- | --- |
| Guerreiro | DVinte guerreiro | Sentinela com ombreiras de aço, espada longa e escudo |
| Patrulheiro | DVinte arqueiro e Ranger | Batedor de capuz verde, penas e arco longo |
| Clérigo | DVinte clérigo | Guardião de marfim com maça flangeada, escudo e estrela |
| Ladino | DVinte ladino e Rogue | Infiltrador com máscara, capuz e adaga |
| Mago | DVinte mago e mago de safira | Astrônomo com chapéu e cajado anelar |
| Bárbaro | KayKit Barbarian | Combatente com chifres, couro e machado |
| Paladino | KayKit Knight | Primeiro piloto, elmo alado, espada longa e escudo solar |
| Feiticeiro | KayKit Mage | Canalizador com cristais e cajado |

Cada classe oferece duas apresentações com variações de equipamento, coroa, rosto, gola e pele. O desenho continua humanoide estilizado e compartilha proporções, animações e atributos. Os sete povos existentes são escolhas independentes. As opções de corpo específicas por povo ficam para avaliação futura. Próxima etapa proposta: permitir combinar peças, cabelo, pele e pigmentos por material, sem gerar um GLB para cada cor.

## Modelo e testes

A geometria é própria. O gerador adapta a hierarquia de Knight do KayKit Adventurers 2.0 e os clipes Rig Medium de KayKit Character Animations 1.1, ambos de Kay Lousberg, CC0 1.0. Usa peças rígidas articuladas, sem deslocamento da raiz. Altura de referência 0,9 em base 1×1. Cada GLB inclui Idle_A, Walking_A, Hit_A, Death_A, golpes de corte horizontal, corte vertical, estocada, golpe de duas mãos, disparo mágico, puxada e soltura de arco e disparo de duas mãos. Spell_Origin marca o emissor. A prévia usa os efeitos arcanos do jogo e não concede poderes.

Na cópia isolada, execute pnpm exec tsx scripts/solar/build.ts para regenerar e pnpm exec vitest run scripts/solar components/sheet lib/minis lib/game/build-character.test.ts para testar. O arquivo de diferenças contém os seis fontes rastreados alterados. As pastas scripts/solar e public/minis/solar acompanham o pacote separadamente.

Verificados os 16 IDs, pares de clipes, equipamento inicial, visualização WebGL e uma criação simulada de bárbara elfa com machado. Edição validada nos testes de componentes existentes. Não foram exercitados login, banco real, combate multiplayer, todas as combinações de loja ou edição de aparência em personagens antigos. O assistente e o catálogo são protótipos locais. Nenhuma publicação ou migração.

## Ensaio com orc arqueiro

Em Catálogo, selecione a arqueira e Atacar, ou a maga e Mísseis Mágicos. Para o golpe de espada, escolha a guerreira. A vitrine demonstra um acerto com o kit inicial. Na ficha o filtro considera classe e magias informadas. Sem rolagens ou dano persistente. A distância de contato é ajustada na montagem da cena. Nenhum deslocamento de raiz nos clipes.

O registro events.json contém 22 ações verificadas em Chromium com relógio de 30 fps. Solar_Bow usa o quadro 40 (1333 ms) para lançar de Arrow_Origin, com impacto aos 1626 ms nesta distância. Ranged_Magic_Shoot usa o quadro 9 (300 ms) em Spell_Origin e 570 ms de voo. Infligir Ferimentos Leves é de toque. O orc inicia Hit_A no impacto. Espada horizontal aos 250 ms. A prévia procura o encaixe da mão direita se o emissor estiver oculto e usa a posição de referência se faltar mão.

A arena já lia Spell_Origin. O patch acrescenta suporte aos tempos solares e à origem da flecha no disparo, com recuperação em paralelo à reação. A flecha durante a puxada é desenhada na prévia. O teste visual cobre a prévia isolada, não uma partida. Para avaliar em outra cópia de 309425f, extraia as pastas do pacote na raiz e aplique git apply assistente.patch. Não há migração.

## Integração b3da9bc

A base do checkpoint foi integrada ao app real (não ao HTML de avaliação).
Os IDs novos usam o prefixo `solar-`. Os 12 IDs anteriores continuam
disponíveis e os padrões das classes não mudaram. Trocar de classe não
substitui um token que foi escolhido manualmente. Os GLBs ficam no disco,
mas a prévia carrega só a miniatura selecionada (e o orc de referência).

O disco fica com 30% de opacidade e com a borda opaca para preservar a leitura
e a seleção. Isso não altera porte, alcance, regras, autenticação ou banco.
Os novos ativos somam aproximadamente 18 MB no repositório (1,04–1,28 MB por
GLB); não são enviados todos na abertura do assistente.

Validação: 561 testes, TypeScript e build Turbopack. No Chrome, o
bestiário e a criação foram conferidos a 390 px e no desktop. A arena local
rodou com elenco fictício e gravações bloqueadas para validar arco e magia.
Isso não certifica login Google, gravação persistente ou multiplayer em produção.
