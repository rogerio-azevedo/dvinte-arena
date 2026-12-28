# P7 de propriedades de armas — Distância, Sanguinária e Trovejante (28/12/2026)

Base: bd021cd0. Trabalhar e homologar separadamente de V8; sem alterações de dados/migração de produção.

## Fonte e escopo
SRD 3.5, Magic Items II: Armor and Weapons (mesma origem OGL versionada do catálogo `c7f30a0ce11a579f75456746f278a4c75f67b4c1`); Equipment, Weapons; regras de critical hits e Damage Reduction. Sem alteração de preços nem bônus por equivalência. Uma arma manufaturada ativa com uma instância exata, composição e perfil canônicos; versões antigas sem certificado não ganham efeitos retroativos.

| Propriedade | Contrato implementado | Limitações/homologação |
|---|---|---|
| Distância | Incremento dobrado; penalidade de –2 por incremento completo; 10 incrementos de projétil e 5 de arremesso; distância 3D, legalidade e feedback do alvo; supressão AMF do lançador recupera alcance base. | IDs físicos explícitos (arcos, bestas, funda, dardo, azagaia e boleadeira); rede, shuriken de lote, munição, armas melee com arremesso alternativo não certificados. O modo atual abstrai recuperação/consumo de munição; outras armas legadas conservam cálculo anterior. |
| Sanguinária | 1 CON por golpe letal com dano físico não totalmente bloqueado pela RD; crítico não multiplica; imunidade a críticos, dano de atributo e ausência de CON. Ledger de dano, recálculo de PV por DV reais e limpeza de incapacidade/morte. | Dano não letal não é ferimento com sangue neste escopo; arma natural e offhand fora da certificação; restaurar dano de atributo segue host existente. Correção canônica de DV prioriza hitDiceCount também para outros efeitos futuros de dano CON, não migra snapshots. |
| Trovejante | Crítico confirmado: (multiplicador –1)d8 sónico, separado do dano físico; funciona contra imunidade ao multiplicador crítico, respeita imunidades, resistência/proteção energética e silêncio; Fortitude CD14 para surdez permanente, inclusive prompt manual quando elegível. | Não concede surdez a criaturas sem CON ou imunes ao sónico; sem multiplicação de dano sónico, sem RM; restauração de surdez segue host existente; sem talentos/ações de recarga, posse ou munição adicionais. |

Certificado independente V7 exige prova do slot primário, estatísticas de arma e lista de propriedades coerentes com composição; AMF suprime na resolução e forma selvagem não autoriza arma incorporada. V2/V5/V6 não alterados deliberadamente. Range padrão legado preservado quando a propriedade Distância não está certificada. Catálogo de 75 propriedades mantém rótulos prudentes até homologação serial.

## Validação
Focais: 71/71 (V7 9 testes, V2, V5, lifecycle, feedback de alvos), incluindo forja/equipamento, limite de incremento, penalidade no relato, javelin, certificado inválido, DV real, imunidade a crítico/dano atributo, x2/x3, resistência sônica, surdez permanente e prompt Fortitude manual após JSON reload.
Mesa Chrome real + PostgreSQL descartável: 4/4 (1280px e 390px x Sanguinária/Trovejante+Distância); autenticação de GM, dono e aliado, ataque pela UI e commit no servidor, certificado, ledger de CON/dano sônico e penalidade de distância, reload e nenhuma duplicação de evento. Zero erro de página ou overflow horizontal. Script reproduzível: scripts/qa-weapon-v7-browser-2812.mjs.
Gate restante: revisão serial, regressão completa e homologação combinada V8 pelo coordenador; sem deploy.

Gate final integrado V7/V8: 4/4 Chrome/PG desta frente repetidos sobre o candidato combinado; 3.982 testes completos, TypeScript, lint integral e Next build verdes. Teste P3 Trovejante agora pausa lote manual junto a Vicious; pedido privado dono+GM, replay não duplica dano. Referência à auditoria consolidada de 19 fatias parciais e 11 Consulta.
