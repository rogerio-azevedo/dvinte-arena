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

## Gate serial parcial — Mesa real, banco sintético

- Typegen + TypeScript integral PASS; PG descartável com 44 migrações
  em dois cenários independentes PASS 2/2; Chrome em servidor Next local
  PASS 2/2, 1280×900 e 390×900. Três conjurações reais pela ActionBar
  (C5 Luminosa Estendida e duas C4 Vestimentas Estendidas, débito exato
  por entrada, armadura e escudo) e Campo Antimagia C6; movimento e
  avanço de turno pelo comando autenticado da Mesa, não por fallback
  de conjuração. A CA e a penalidade −4 do motor mudam ao entrar/sair,
  os IDs são preservados, replays idempotentes e hashes das fichas
  globais sintéticas intactos. A parede foi provada na cópia da
  geometria hidratada durante o cenário PG/Chrome, não editada na
  sessão real. Ficha Viva aberta pelo atalho desktop/mobile,
  motivo "Campo Antimagia" presente dentro e ausente fora;
  screenshot desktop mostra três efeitos suprimidos, seus tempos
  remanescentes preservados e CA 18. Reload e ausência de overflow
  em ambas larguras; sem erro JS.
- O teste focal de expiração natural no campo confirma sacrifício
  1d3 FOR uma vez, mas não espera as 26h de duração num navegador.
  O teste focal de ataque real valida −4 no registro, não apenas
  a inferência de CA. O gate serial não homologa fonte AMF oculta
  nem geometria vertical especial.
- Harness reproduzível `scripts/qa-defensive-amf-browser-2912.mjs`,
  apenas loopback, dados sintéticos. **GO para integração privada
  do recorte, ainda NO-GO para publicação isolada** sem full/build
  integrado. Nenhuma promoção a Automática, push, deploy ou DDL.
