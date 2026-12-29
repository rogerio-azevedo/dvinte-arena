# Baltazar — invocações em combate (29/12)

## Diagnóstico e escopo
- A ficha-modelo tem sete escolhas: Glaive Mística, Lança Mística, Ver o Invisível, Rajada de Enxofre, Rajada de Geada Infernal, Voo Sinistro e Rajada Vitriólica. A compilação de uma ficha sintética equivalente e os caminhos Arena PvE, PvP (projeção), História e Mesa GM (projeção) preservam os sete IDs; isso não demonstra o estado de uma ficha vinculada real.
- O botão de acesso ao painel chamava-se apenas “Rajada”, e as opções de essência/lança dependiam das ações legais do turno. Glaive só mostrava alvos elegíveis: rodada completa, alcance de 10 pés/3 m, percepção e cobertura. Sem esses alvos a escolha podia parecer inexistente. As duas invocações utilitárias estavam sem runtime.
- Nenhum dado, pacto, inventário ou vínculo de personagem real foi alterado. Naberius não foi ativado; dano de CON de Fogo Infernal só se recupera conforme a recuperação realmente autorizada na ficha e as regras do motor.
- Nenhuma migração ou alteração em produção.

## Implementação
- Botão principal “Invocações · Rajada”, escolhas de essência e Lança visíveis, Glaive com razão de indisponibilidade sem enumerar inimigos não percebidos. Verificação da ação pelo motor permanece obrigatória.
- Glaive: rodada completa, alcance 10 pés/3 m, ataques de toque iterativos e ameaça para AoO até próximo turno. Lança: modifica alcance da rajada; essências: alteram efeito da rajada/Glaive. Fogo Infernal mantém política de custo de CON vigente; nunca altera quantidade de slots.
- Ver o Invisível: visão no escuro de 60 pés e percepção de invisíveis por 24h, uma única magia-equivalente dissipável, suprimida por antimagia; não revela alvo obstruído ou fora da percepção.
- Voo Sinistro: voo de manobrabilidade boa, velocidade terrestre-base atual e modificadores canônicos de voo por 24h; dissipável e suprimido por antimagia, sem a descida lenta exclusiva da magia Voo.
- Ambas: ação padrão, à vontade, apenas o próprio invocador, falha arcana e concentração/AoO canônicos; sem custo de slot ou CON. Controle defensivo agora considera as ações de invocação e não só conjuração.
- Badge Executável exclusivamente para as duas invocações novas; catálogos não implementados continuam com status honesto.

## Limites
- Ativação fora de combate ainda não faz parte deste pacote. A duração persiste pelo host onde o relógio e efeitos já persistem; ausência de jogador/delegação MCP não recebe ações adicionais. O problema conhecido e transversal de orçamento de movimento na antimagia não é alterado.
- Validação real de qual ficha e qual modo Marcos utilizou é necessária para distinguir uma seleção não guardada de uma opção da interface. Não presumir que pacto de Naberius esteja ativo.
- Nova luta com build atualizado é o teste recomendado, pois snapshots anteriores podem não conter escolhas. Não preencher retroativamente fichas reais ou saves ativos.

## Evidências automatizadas
- Regressão completa: 4.059 testes aprovados, 517 arquivos de teste; 191 testes/83 arquivos já ignorados.
- Focais: 14/14, incluindo roster nos quatro caminhos, alcance e gasto de rodada completa, invocação pessoal e antifraude, ASF, AMF, efeitos de 24h, AoO manual com retomada e projeção de invisibilidade antes/depois.
- O banco descartável aplicou as 40 migrações existentes, sem novos DDLs.
