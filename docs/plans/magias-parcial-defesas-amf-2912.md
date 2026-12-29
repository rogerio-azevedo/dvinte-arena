# Magias Parciais — Armadura Luminosa Maior / Vestimenta Mágica em AMF

Base da fatia `91c6c1ca`, sem editar o candidato congelado de Remover
Paralisia. Diego reportou antes que a Luminosa deveria impor −4 ao
oponente; Ramza usa Luminosa Estendida e duas Vestimentas Estendidas.
As provas anteriores validam o efeito fora de antimagia, mas o motor
ainda concedia armadura/melhoria e penalidade de brilho mesmo quando
a projeção já suprimia a luz por Campo Antimagia.

## Correção focal

- Máscara de cálculo **somente** para os IDs canônicos
  `spell:luminous-armor-greater`, `spell:magic-vestment:armor` e
  `spell:magic-vestment:shield`, usando o mesmo resolvedor 3D/linha de
  efeito da luz (`visionMagicSuppressedAt`). Bônus de armadura/melhoria
  de armadura/escudo da magia e penalidade −4 de brilho ficam suprimidos
  na área. Sem mutação de efeitos, equipamento, slots ou RNG do
  cálculo; sem dissipação ou reinício de duração.
- Ficha Viva com contexto de campo observável mostra CA efetiva e
  contribuição/painel de efeito suprimidos, preservando a duração.
  Ao sair do campo ou bloquear a linha de efeito, reativa o mesmo
  efeito. Expiração legítima da Luminosa dentro do campo ainda cobra
  uma única vez seu sacrifício 1d3 FOR ao conjurador.
- Não considerar a armadura efeito de CA geral contra ataques de toque;
  discussão específica de brilho em atacantes cegos/incorpóreos ainda
  precisa de fonte e gate. Não mascarar outros efeitos/itens por
  heurística, nem alterar transferência/peças avulsas. AMF integral
  permanece outra frente; projeção do portador quando o emissor do
  campo está oculto não homologada — não expor o emissor para corrigir
  a ficha. Próxima fatia deve projetar estado observable de supressão
  ao dono sem revelar identidade, posição ou existência de terceiros.

## Testes e próximo gate

- 32/32 focais (quatro suítes: Ramza, buffs suplementares, Ficha Viva,
  matriz). Quatro construtores sintéticos Local/Online/Story Solo/Coop:
  conjurações reais nos slots Estendidas C5, C4 armadura e C4 escudo,
  débito exato; entrada/saída por ação de movimento do motor, ataque
  melee real com/sem −4 no registro, CA/luz/painel coerentes,
  parede/LoE, expiração do campo, reload e preservação de efeitos e
  recursos. Expiração natural Luminosa dentro do campo testada no
  Local, sacrifício único. Geometria e turno inicial são fixtures
  sintéticas, não provas de acesso real em navegador.
- Lint focal 0 erros/1 aviso preexistente (`living`). Full/TSC/build/
  PostgreSQL/Chrome devem ocorrer na janela serial de integração.
  Planejar Mesa e Arena/Story com Ficha Viva; capturar AC/−4 antes,
  dentro e após movimento, três slots, reação/ataque, reload, TTL e
  sacrifício; teste de parede, altura e visão de dono com fonte oculta.
- **NO-GO publicação isolada** até gate serial. Sem novos flags/piloto,
  sem DDL, acesso a fichas reais, push ou deploy. Selos continuam
  Parcial; não homologamos o Campo Antimagia inteiro.
