# Metamagia na História — preparo convencional vs Metamagia Divina

Base produção `970506c6`. Problema de UX concreto: a ficha/grimório
já registra Estender e Persistir convencional e debita o círculo
elevado correto, mas Preparar grupo só identificava a opção DMM. A
opção decorada aparecia como uma conjuração genérica ("Conjurar"),
apesar de consumir outro slot. O relato do Diego sobre Espinhos e
metamagia merece separar essas duas situações.

## Entrega
- Identifica preparo Estendido (×2) e Persistente (24h) com selo
  azul "preparo", botão próprio, círculo efetivo e nativo, e custo
  explícito **sem expulsões**. DMM continua em selo âmbar e opção
  separada com 2/7 expulsões; não agrega custo DMM a preparo
  convencional. Confirmação mostra magia, duração e slot exatos.
- Escudo Entrópico, alcance pessoal e 20% de chance de falha
  contra ataques à distância, já implementado no motor e permitido
  como pré-buff na Mesa GM, mas ausente na whitelist Story. Adicionado
  somente à lista segura da História, reutilizando motor/validação
  canônicos. Estender DMM (C1+2 expulsões, 26 min em NC13) ou
  Persistir DMM (C1+7, 24h); não concede opção para outro alvo,
  reuso de entrada gasta ou DMM não escolhido. Nightstick permanece
  +4 único, duplicação não aumenta pool. Nenhum novo recurso,
  cálculo de duração, relógio ou flag.
- Não toca no desenvolvimento de relógio de veneno/custódia Dino.

## Espinhos — impedimento para ampliação segura
Espinhos já tem conjuração em combate e aceita Estender pela
regra de duração, mas não como pré-buff em exploração. Não basta
adicionar à whitelist: a magia atualmente testa arma de madeira
na conjuração e armazena bônus e dobra crítica no portador.
Como a preparação de Story permite mudar equipamento ao
prosseguir, é possível que o bônus acompanhe outra arma. A
representação do ataque já dispõe de `equipmentPhysicalInstanceId`
para instâncias certificadas; a solução é vincular o efeito,
bônus/ameaça crítica e Ficha Viva a exatamente essa instância,
sem transferência para outra cópia do mesmo item ou arma natural,
sem reativar ao recriar uma instância. Precisa também de política
sobre item solto, transformação, guarda/troca e antimagia, e
persistência legada sem inferir dados faltantes. Somente depois
expor em Preparar grupo o slot C4 Estendido (ou DMM Estender C3+2
quando o talento escolhido permitir). Persistir bloqueado por Toque;
nenhuma alteração dos selos ou regra de acúmulo neste checkpoint.

## Homologação
- 41/41 focais: UI, Story, Metamagia, P6 Defesas e Expulsar.
  C4 Vestimenta Estendida 26h e C7 Bênção Persistente 24h sem
  expulsões, exatos dois slots e +12s; DMM Entrópico C1+2/C1+7,
  não acumular Nightstick, pessoal, ACL, reuso rejeitado, reload,
  avanço 60s e próximo encontro com tempo/20%/slot preservados.
  Ranged vs melee e percepção P6 permanecem cobertos pelas
  regressões do motor.
- PG descartável 44 migrações 2/2, Story Coop dois participantes:
  Estender/Persistir Entrópico, ACL, alvo indevido, requestKey
  idempotente, stale CAS e entrada gasta rejeitados, +6s, hash
  de fichas globais intacto.
- Chrome real 4/4, Story Solo 1280/390 prepara C4+C7, confirmação
  explícita e reload; Story Coop 1280 Estender Entrópico e 390
  Persistir Entrópico, request real da UI, custo e alvo pessoal,
  replay/CAS/ACL e reload em 2 contas. Screenshots inspecionados
  com rótulos azul (preparo) versus âmbar (DMM), sem overflow
  e erro JS. Harness `scripts/qa-story-duration-preparation-2912.mjs`.
- Sem DDL, flags, fichas reais ou deploy. GO integração privada
  após TSC/lint; full/build integrado antes de publicação.
