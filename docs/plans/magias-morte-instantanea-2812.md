# Magias de morte instantânea — próxima coorte de dano, 28/12

Base isolada `9949060a` (main). Não inclui pilotos P7 Enervação, Idiotice, Raio da Exaustão ou outros agentes. Fontes primárias do catálogo SRD 3.5 local, commit SRD `c7f30a0ce11a579f75456746f278a4c75f67b4c1`: spells-f-g.md#finger-of-death, spells-p-r.md#power-word-kill. Nenhum texto de terceiros copiado além da regra aberta necessária. Selos Consulta preservados.

## Dois IDs com efeito real
| ID | Listas | Regra |
|---|---|---|
| finger-of-death | Mago/Feiticeiro 7, Druida 8 | Necromancia [Morte], V/S, ação padrão, alcance Curto, uma criatura viva, RM sim. Fortitude humana P3 negando morte; se passar, dano sem tipo de energia 3d6+NC (máx. +25), ainda capaz de matar. Sem ataque de toque/crítico. |
| power-word-kill | Mago/Feiticeiro 9, Guerra 9 | Encantamento [Morte, Afeta a Mente], V apenas (não falha arcana por gestos), ação padrão, alcance Curto, RM sim, sem TR. Morte quando PV atuais <=100 (PV temporários separados), mesmo sem ouvir a palavra, não revela limiar na lista legal. |

## Runtime
- Catálogo/slots reais, preparo exato por ocorrência, incluindo C8 Druida, C9 Guerra, e reserva espontânea C7 Feiticeiro. Se mais de uma ocorrência e sem ID, pedir escolha, nunca selecionar arbitrariamente; fallback apenas única preparação. Sem alteração de regra global de slots. Alvo amigo, inimigo ou próprio quando legal, decisão explícita. Alcance 3D/LoE/percepção autoritativa antes do débito, alvo oculto forjado rejeitado.
- P3 RM canônico existente, não filtra pelo limiar secreto de PV. Ambos aplicam imunidades reais de não vivos, proteção contra morte/Soulfire, antimagia e Imunidade à Magia; Matar também imunidade mental. Resultado negativo usa texto genérico, não informa valor de PV ou motivo específico. Dedo recebe um pedido humano Fortitude somente após superar RM. Nenhum dano pré-rolado; sucesso 3d6 + limite NC; falha mata.
- Morte instantânea não é dano: não transferir por Escudo no Outro, absorver com PV temporários, RD, regeneração, estabilização ou crítico. Canonicaliza dead/HP -10, libera engolfados/agarrados, encerra conjuração e reverte forma/tamanho; não inventa dano ou morte de outros alvos. Caso passe na Fortitude, a rota normal de dano continua a respeitar os mecanismos legítimos. Replay/timeout usa receipt P3 existente. Sem introduzir ação ou estado de campanha paralelo.
- Cobertura: candidato foi testado pela entrada do motor comum real, com Arena Local e Mesa sintéticos, não por clique em navegador ou store persistente, e sem dados reais. Exige QA serial Arena online/PvP, História solo/coop, Mesa/MCP, inclusive projeção de espectadores, seleção de aliado e fonte na UI 1280/390, mortes/settlement de vitória, ausência de oracle de PV, P3 timeout e reload. Revalidar resolução de Mirror Image/Blink e ordem RM contra ilusões, itens, mortes de personagem transformado/links e restauração pós-combate. Nenhum badge promovido. Sem PG/DDL/build/push.

## Próximos bloqueios de triagem
Golpe Sagrado/Martelo do Caos têm dano diferente por alinhamento e subtipo outsider; usar fatos reais e contrato R4 para não dar informação sigilosa ou assumir neutro. Fúria da Ordem em cubo 30 pés não é esfera. Profanação exige condição sickened e remoção exclusivamente por Remover Maldição (não Cura/Remover Doença). Matar os Vivos exige touch + manter carga se errar. Destruição tem foco obrigatório de 500 PO e cadáver consumido. Não incluímos mecânicas parciais incorretas nestas duas rotas.

Gate focal: **98/98 em 8 suítes**, TS focal e lint sem erros (1 warning preexistente), diff-check verde. Código integrado no motor comum; compêndio preserva 616 entradas e badges. Nesta base: 164 rotas registradas, 169 IDs auditados, 159 executáveis de motor/MCP de catálogo (não equivalem a homologação de todas as superfícies).

## Reconciliação serial 28/12 (código, QA Cloud pendente)
Sobre o candidato 9121e578 (Dracônica e Troll), junto aos dois buffs pessoais e três condições de palavra de poder: guarda explícita de invisibilidade e percepção, também no menu e payload exato. Alvo moribundo/aliado ainda pode ser selecionado quando percebido. Itens consumíveis e substituição de artefato de morte instantânea ficam fail-closed até QA próprio da fonte/RM (não publicitar a rota de item). O teste de invisibilidade adicionado neste checkpoint será executado na Cloud; os 98 testes anteriores foram do source, não do integrado. As cinco etiquetas Parciais do lote irmão são candidatas condicionadas ao gate de superfícies, duas novas de morte continuam Consulta.
