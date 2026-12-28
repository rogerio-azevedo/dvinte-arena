# Correção de alcance corpo a corpo no mapa plano

Reprodução sintética: Grande ocupa x6..7, alvo x9 a 10 pés do espaço
ocupado; distância entre âncoras é 15 pés. Motor antigo não oferecia
o ataque, e resolução também rejeitava por uma segunda checagem de âncora.

## Candidato

- Mapa plano: somente alcance melee para criaturas com footprint de
  várias células passa a usar pares de células ocupadas com distância
  SRD existente (diagonal alternada 5/10), e ray visível entre as células.
  Preserva branch legado para dois footprints unitários. Sem alterar
  função de distância genérica usada por magias, área e ataques à distância.
- Cobertura melee de pares em alcance: usa melhor linha visível, não
  concede LoE por linha fora de alcance; bloqueia paredes reais.
  Mantém a lógica 3D e vertical quando terrainLayout/altitude existentes.
- A lista legal e a execução de ataque normal/total compartilham
  `canCombatantMeleeReach`, não fazem segunda rejeição por âncora.
- Overlay inclui âncora de alvo Grande cujo footprint é alcançável,
  exclui próprias células na mesma camada e evita oferta de Investida
  quando alcance efetivo já atinge. Não altera movimentação/caminhos
  de criaturas Grandes em mapas planos (dívida independente: alguns
  caminhos legados obstáculo/ocupação ainda olham apenas âncora).

## QA

54/54 focais em seis suítes: ataques reais normal/total Grande→Médio,
Médio→Grande, Grande→Grande; diagonal, fora de alcance, parede contínua
bloqueada/canto exposto, overlay, terreno/voo/Força dos Justos. Teste
de ciclo físico Aumentar Pessoa agora usa o caso original x6..7→x9
e confirma acerto/dano real, sem promover a magia. TS/lint focais sem
erros (um warning legado do engine), sem PG/full/build, dados reais ou
publicação. Gating de integração serial e homologação visual seguem.

## Integração sobre 5c47a993 (code-only)

Apenas a correção de geometria está neste pacote, não a implementação de
Aumentar Pessoa nem seu teste de ciclo. A regressão original foi ampliada
com formas Cave/War Troll reais, retorno de tamanho e exclusão de âncoras
ocultas/invisíveis no overlay suplementar. ArenaClient fornece a projeção
visual existente; a área genérica de alcance não depende de alvos. Os
resultados citados acima são da branch original; esta base nova ainda
precisa de QA cloud (focais, TS, lint, full e HUD).
