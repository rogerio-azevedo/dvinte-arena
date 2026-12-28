# Alinhar Arma — piloto de motor e integração futura

Fonte SRD 3.5 local: `lib/data/compendium/generated/spells.json#align-weapon`,
`spells/spells-a-b.md#align-weapon` no commit fonte c7f30a0ce11a579f75456746f278a4c75f67b4c1.
Transmutação Clérigo 2 (lista normal somente; não está em domínio nesta fonte),
ação padrão, toque, verbal/gestual/foco divino, 1 min/NC, Vontade/RM inofensivos;
escolhe Bem/Mal/Ordem/Caos, descritor acompanha a escolha. Não afeta arma já
alinhada nem natural, inclusive desarmado. Até 50 projéteis em contato são
alternativa expressa no texto, fora do piloto. Só supera RD relevante; não
concede +2d6 Sagrada, +1 de acerto/dano ou outra propriedade.

## A — candidato interno (não exposto)

- Gate explícito `CombatState.alignWeaponPilot` desligado por padrão, sem host
  de produção que o configure; catálogo ainda Consulta, rota genérica
  `reference-only` e contagem pública inalterada. A especificação interna em
  `getSpell` não entra em `SPELLS` nem em `SPELL_EFFECTS`.
- Conjuração própria voluntária sobre arma manufaturada corpo a corpo forjada
  com instância exata comprovada (slot, quantidade individual, identidade
  física e perfil de ataque); seleciona explicitamente uma opção e um preparo
  normal de Clérigo 2. Sem ameaça na versão piloto, sem AI automática,
  metamagia, domínio/Anyspell, arma de alvo terceiro, munição, foco físico
  individualizado ou forma sem fala/gesto. Inofensivo voluntário próprio,
  sem tentativa de vencer automaticamente RM de terceiros.
- Gate interno só usa ocorrência preparada autoritativa de origem normal
  explícita, que continua Consulta na UI; não autoriza a criação de
  preparos fora dos limites. Proíbe alinhamento oposto ao clérigo/divindade,
  ou re-alinhar arma com propriedade própria de tendência ou buff ativo.
  Consome exatamente essa ocorrência via ação padrão, descarta tentativa
  inválida, retry actionId duplicado rejeitado sem débito extra.
- Efeito por instância física, fonte, relógio usual de ActiveEffect em
  rodadas/segundos (NC13: 130 rodadas / 780s), dispelável; nenhuma
  sobreposição/recarga grátis, não migra para cópia de mesmo ID do catálogo;
  equipamento mesclado e campo antimagia não ganham tag de RD.
  Efeito permanece na identidade original durante troca/forma compatível
  (Troll das Cavernas) e expira pelo relógio; transferência a outro dono
  não está suportada e não pode ser habilitada antes de ledger/custódia.
- Ataque normal/total usa as tags de RD do V2 existentes em união sem
  duplicação; ausência de Sagrada não cria dano de Bem. Sem preço ou
  modificação global da ficha.

Evidência focal: 41/41 testes em cinco suítes incluindo contrato P0/P1A,
V2/V0 e quatro testes do piloto (transformação ataque real e retorno,
escolha/polo proibido/instância errada, slot/domínio/progressão inválidos,
Holy, anti-magia, expiração/reload e retry). TS focal e lint sem erros
(um aviso preexistente no engine). Teste adicional transformado executado
após gate focal e passou; sem PG/full/build/publicação ou ficha real.

## B — ingresso Arena Local/Sandbox e UX

Selecionar preparo exato, objeto físico e polo em painel próprio; sem
default silencioso. Exigir foco divino conforme política canônica do host,
concentração/AoO com continuação P3 para ameaça, revalidar identidade,
estado, relógio, custo e alinhamento antes de debitar. Revisar parser de
ações e serialização com ACL/CAS, não expor identidade de inimigo nem
autorizar opções fora do alcance. QA real desktop/mobile, sem writeback
no treino. A escolha fora de combate pede relógio legítimo e preserva
custo já gasto.

## C — hosts persistentes e alvos terceiros

Conjuração a arma de aliado consentido e alcance de toque/linha de efeito;
documentar RM/Vontade do dono quando aplicável. Autorizar posse/transferência,
derrubada e reposse com ledger de efeitos de objeto (não do portador);
munição em lotes de até 50 exige identidade/contagem/disparo e custódia
individual. Gate Story/Coop/Mesa/Arena Online só após preservação cronológica
multi-conta e snapshots, P3, rest/reset, ACL, retry e PG descartável. Não
promover badge enquanto esses ingressos não homologados.

### B1 — host local isolado e controle de escolha (candidato)

Implementado somente para **primeiro encontro de um novo run explicitamente
isolado**: Arena Sandbox (personagem/cópia de campanha) ou Treino Tático.
Arena Local com progressão, Story, GM e Online não ativam. Nos encontros
seguintes/revanche o piloto não é liberado novamente, pois a continuidade
do relógio/slots do treino ainda não foi modelada para essa magia; não é
possível renovar a magia por simples próxima etapa. Novo treino explícito é
nova sessão de simulação, não descanso real.

- `startLocalAlignWeaponPilot` verifica seleção explícita normal Clérigo C2
  da ficha do run, índice no limite real de slots, WIS, progressão, instância
  física única entre combatantes. Não usa sugestões, domínio, metamagia nem
  Anyspell. O motor recebe autorização restrita (IDs de ocorrências por ator),
  sem promover entrada global ou selo de suporte.
- `AlignWeaponControl` no ActionBar do jogador local apresenta arma empunhada,
  preparo Normal C2 e escolha de tendência em selects sem defaults;
  confirmação só despacha ação legal exata; opção oposta indisponível.
  Mostra tendência e rodadas restantes enquanto efeito ativo, sem dano Holy.
- Journal local `sessionStorage` write-ahead precede aceite de toda transição
  com gate ativo, vinculado ao run, IDs dos preparos, débito, round e efeitos.
  Reload com snapshot correspondente retém duração/slot; snapshot antigo,
  cópia não isolada, falha de quota ou perda do journal desabilitam/retiram
  efeito e rejeitam a transição proposta, sem writeback nem reposição de uso.
- QA: 43/43 focais em cinco suítes (host real LocalArena com ArenaClient
  mockado, controle DOM com motor real, P0/P1A, piloto), mais teste separado
  Arena Local com progressão desligado / Sandbox de campanha isolado aprovado
  (44 testes distintos). Teste do host Treino conjura pela ação real, débito e
  reload preservados, ficha original inalterada. TS/lint focal sem erros (um
  warning antigo do engine). Sem Chrome real, PG, full, build, push ou ficha
  real. B2 ainda exige ameaça/P3/foco divino individualizado, continuação
  entre encontros e hosts persistentes conforme plano.

### B2-A — contrato privado do recibo de aplicação na Mesa (28/12)

Sem CTA, writer, nova rota, flag, alteração de tipo público, migração ou registro
global. A partir de 29c08d35, o arquivo
`lib/rules/spells/align-weapon-mesa-receipt.ts` propõe verificação determinística
de efeito **já pago** e qualificador RD, independente da capacidade de conjurar.
O eventual writer de Mesa precisa registrar na MESMA transação CAS/ACL de
scene_cast_buff: campanha, sessão, hero/owner, castId, effectId, entryId normal C2,
instância real empunhada, tendência legal na origem, NC e relógio absoluto de jogo
(castAt/expiry). O efeito precisa ter binding privado de mesmo castId/session;
não basta possuir JSON de vitais ou um ID de catálogo. O verificador não cria
nem assina recibos, só aceita prova carregada do ledger persistido autoritativo.
Confere slot gasto, identidade física, origem/relógio finito, prova e binding
exatos, efeito único, não alterado por metamagia, e suprime AMF/arma mesclada ou
trocada. Entrega apenas tag de RD, nunca dano Sagrado/Profano.

A fixture usa a conjuração local existente para produzir efeito/gasto real e
simula unicamente a futura vinculação privada. Testa 4 novos casos, além dos 4
existentes: identidade/slot e source/cast/session, efeito duplicado, troca/AMF,
clock real `tickActiveEffectsGameTime`, reload/expiry e não habilitação do cast
sem gate. Ainda não existe prova de armazenamento ou consumo Mesa.

Próximos gates: (1) ID de evento/receipt e binding privados persistidos
transacionalmente no clock de campanha, sem autoridade de cliente; cobrar
C2 exato e +6s apenas em item legal. (2) Resolver relógio global cumulativo
entre cena, encontro e reforço. Verificar origem no start/rehydration, aplicar
RD por capability de efeito já pago sem ligar o piloto de cast local.
(3) PG descartável com duas contas, CAS/replay, troca/clasp/metamorfose/AMF,
dispel/duração/descanso, erro sem gasto, sem writeback global. (4) Só depois
SceneBuffPanel com escolhas de arma/tendência e navegador desktop/mobile,
sem apresentar rota genérica. Story e outros hosts mantêm Consulta.

### B2-B — staging privado e regressão transacional negativa (28/12, base c19665ce)

Em 3a27b9cf, a integração da base publicada preserva V4, Manto e Aumentar
Pessoa sem conflito. O staging privado `stageMesaAlignWeaponCast` agora
exige a transição real de uma única ocorrência paga, arma própria exata,
polo legal e avanço de exatamente seis segundos; vincula o novo efeito
a uma prova distinta, sem mutar a saída do motor. Não chama writer, não
registra rota, não autoriza conjuração e não promove selo. Testes: 5/5
contrato (incluindo stage em cast efetivo do motor local), TS/ESLint
focal sem erros. PG15 descartável 1/1, três contas sintéticas via BetterAuth,
comando real de Mesa `scene_cast_buff` rejeitado para dono, mestre e
colega, sem consumir slot, avançar relógio, alterar revisão, gerar evento
ou mudar ficha global. Este é um gate negativo real, não homologação
de conjuração Mesa. A ausência de um relógio cumulativo autoritativo
que atravesse encontros e sessões ainda impede writer/carry seguro;
a autorização de RD paga não pode habilitar a permissão de conjuração
do piloto local. Continuar com contrato de relógio, integração CAS/ACL
do evento e efeito, rehydration/carry e UI/Chrome somente depois.

### B2-C — piloto real durante combate Mesa, carry de duração paga (28/12)

Gating `GM_ALIGN_WEAPON_PILOT_ENABLED` OFF por padrão e opt-in explícito
do Mestre no começo de encontro em cena pública homologável. Preparo
normal C2 explícito da ficha, sem sugestões, instância única empunhada,
tendência legal, dono autenticado, sem ameaça, sem AMF, sem metamagia.
O comando real `combat_action` usa CAS/idempotência da Mesa e contexto
privado de autorização entregue ao motor; nenhum GM, colega/lease,
IA, projeção ou payload de cliente pode conjurar pelo dono. UI de
escolha sem defaults reaproveita o controle de treino. O efeito e
débito são persistidos no mesmo run/transação; o recibo privado de
origem não sai nas projeções. Não registra magia na rota geral.

Novo encontro normal não reabilita o gate de conjuração. O carry
de efeito pago somente é aceito a partir de run original terminado,
mesma campanha/personagem, slot exato marcado gasto, instância/tendência
e duração válidas, saldo atual não maior que o saldo do run original.
A aplicação RD é separada da permissão de cast. A duração usa o relógio
de efeitos já existente (tick por rodada do portador e avanço de
vitals em exploração). Não há renovação ao iniciar encontro. Ataque
beneficia apenas o qualificador de RD correspondente, nunca dano Holy.

QA: 35 focais UI/IA/motor, TS/lint sem erros (warning antigo do engine);
PG15 descartável 1/1, três contas sintéticas, comando real da Mesa:
flag OFF rejeita; opt-in; dono conjura uma vez/retry, GM/colega e
aplicação direta sem prova rejeitam; sobra 774s após rodada legítima;
encerramento e segundo encontro sem opt-in retêm 774s e único C2 gasto;
ataque real supera RD Bem sem dano Sagrado; revalidação rejeita recibo
de outro contexto e saldo restaurado; ficha global intacta. Chrome real 1280/390: 2/2, opt-in pela aba Mestre, escolhas arma/C2/Bem
na UI real do dono, débito, retry/reload com 130 rodadas, aliado sem controle
ou recibo; sem pageerror ou overflow. Inspeção visual desktop/mobile aprovada.
Runner scripts/qa-align-weapon-mesa-browser-2812.mjs; evidência sintética
/tmp/dvinte-align-browser.wq5jda/screens/; serviços descartáveis encerrados.

Limites: sem conjuração na exploração (B2-A/B), transferência, munição,
terceiros, foco individualizado, ameaça/AoO, reforço durante encontro
(paid carry ainda não revalidado nesse ingresso), Story/Online persistente.
Fronteira global de tempo/campanha e avanços narrativos externos a vitals
continuam pendentes. Não habilitar flag nem promover badge global
até integração serial e homologação completa do escopo.
