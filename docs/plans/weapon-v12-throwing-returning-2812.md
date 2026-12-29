# V12 — Arremessável e Retorno (piloto Treino Tático/Arena Sandbox local)

Base 51adc40d. Fonte SRD 3.5 Magic Items II (OGL do catálogo c7f30a0ce11a579f75456746f278a4c75f67b4c1): Throwing, Returning e Dancing.

## Entrega parcial efetiva
- Certificado V12 independente para arma manufaturada primária física, composta, uma mão, proficiente. Combinações certificadas: Arremessável, Retorno em arma naturalmente arremessável melee e Arremessável+Retorno. Sem união implícita de efeitos mágicos de outras propriedades.
- Forja: Retorno só se arma nativamente arremessável (IDs explícitos da SRD) ou melee com Arremessável; recusa arco/besta/funda, melee não arremessável, duplicatas; preservar leitura de IDs antigos, sem habilitar runtime. Se desmarcar Arremessável, Retorno incompatível também é desmarcado. Catálogo continua honesto.
- Ação Arremessar em alvo no menu Armas: ação padrão, provoca AdO canônico, exige LoS/LoE e alvo detectável, usa DES no acerto, FOR no dano, incremento 10 pés e cinco incrementos máximos, –2 por incremento completo. Retorno em arremesso nativo usa o incremento da arma. Uma arma não pode ser arremessada de novo enquanto no chão/em voo.
- Recibo de partida por instância com origem, impacto, posição, rodada, evolução do deslocamento e perfil original. A arma sai da mão e não ameaça; existe unarmed placeholder sem instância (ataque desarmado apenas com talento adequado nesta fatia). Arma não retornável fica no quadrado do alvo, inclusive erro de ataque (abstração conservadora). Recolher usa ação de movimento/AdO existente, sem guardar um item fictício.
- Retorno antes do próximo turno próprio, pegar é grátis se não se moveu, mão livre, capaz de agir, forma compatível e sem antimagia. Se perdeu a oportunidade cai no quadrado original; se efeito suprimido pelo Campo Antimagia, fica no impacto. Perder/capturar não duplica arma, JSON reload preserva recibo. Mão ocupada pode continuar com outra arma.
- Host **exclusivamente** em Arena Sandbox local/treino isolado com marcador explícito setado pelo criador do combate; não aceita o marcador por ação nem oferece ação no schema online/Mesa/História ou Arena normal. Fichas reais não mudam. Na transição de treino assume restauração do equipamento, não perda persistente. Isso evita prometer inventário persistente que o host atual não possui.

## Limites/NO-GO restantes
- Arremesso de duas mãos/ação de rodada inteira, armas exóticas, monge, armas naturalmente ranged (dardo/azagaia), munição, múltiplas armas, assentamento de inventário em campanha real, passagem a outro dono, recuperação fora do encontro e grandes combinações de propriedades continuam pendentes. Trajetória de retorno não tem entidade espacial própria; AMF no impacto ou dono suprime; caminho intermediário não simulado.
- Dancing (Consulta): requer entidade associada à instância por quatro rodadas, ação padrão para soltar, BBA do dono sem AdO, movimento vinculado ao dono (inclusive teleportes), ataque autônomo próprio, ocupação/mão livre, recaptura livre e bloqueio quatro rodadas. O scheduler atual trata combatentes e invocações especiais, não arma que ocupa a mesma célula sem criatura nem turno próprio. Não criar token fictício, não usar invocação/companheiro para falsificar posse. Precisa contrato de host/ação/clock e persistência, checagem de alvos, transferência de item e encerramento de encontro. Sem badge.
- Sem migrações, sem alteração de produção. Próximo gate: revisão serial e Chrome real do treinamento 1280/390, integração com V11/V13 e regressão completa.

## Evidência
63/63 testes focais de arremesso/retorno (7 específicos), lifecycle, V7/V9, arena-session e ActionBar. Teste de posse cobre retorno após reload, movimento, mão ocupada, AMF e forja inválida. TSC/lint verdes (0 erros; aviso preexistente). 46/46 focal final após negar ameaça sem talento, e ActionBar 2/2 desktop/mobile real legal action + clique + recibo; Chrome nativo/QA visual completo pendente no gate serial.

## Gate serial

Chrome real Arena Sandbox 2/2 em 1280/390, login sintético PG descartável (40 migrações), fixture restaurada via sessionStorage criada pelo construtor real do treino e forja/equip canônicos: clique Armas > Arremessar, recibo da instância e mão vazia, incremento –4, reload, Encerrar e retorno no turno seguinte. Teste mobile usa rótulo real "Encerrar". Full 4.048/516, TSC/lint/build verdes. V11/V12 combinação testada (d% incorpóreo, recibo persistente; mistura de propriedades não certificada). Parcial restrito ao treino local; sem persistência global, DDL, deploy ou flag de produção. Dancing Consulta.
