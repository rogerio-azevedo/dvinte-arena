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
