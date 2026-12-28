# Equipment runtime – integração seletiva V2/V0

Base 6f40b6b5 (inclui 9121e578 de equipamentos em Metamorfose Cave/War Troll e magias). As frentes completas, inclusive auditoria das 75 propriedades e outros contratos, permanecem nas referências originais (dfa9f1c8, b0f714ed, 554bf37a, c856b5f1, c2d67dba). Este pacote não inclui Vorpal, fortificação, Manto, Alinhar Arma ou Aumentar Pessoa.

## V2-B
- Importa somente contrato `weapon-v2` e adaptador de ataque melee equipado por instância. Usa três pacotes elementais e Sagrada, sem multiplicar bônus no crítico, com resistência/imunidade por energia e RD por alinhamento. Certificado inconsistente não concede dano fantasma.
- Energia sempre ligada é comportamento legado preservado; ações de comando, burst, nível negativo por empunhador incompatível e outras propriedades não estão homologados aqui. Não altera fichas, preços ou catálogo.
- Testes trazidos da branch original; ainda exigem gate completo sobre a base nova, incluindo Cave/War Troll e armas sem certificado.

## V0-A
- Colapsa os bônus tipados ataque/dano de uma única melhoria, sem confundir equivalência econômica com melhoria real. Snapshot forjado e ID canônico devem concordar; armadura/escudo normalizam bônus-base, obra-prima não acumula com melhoria mágica. Prévia da Forja distingue os dois valores.
- Nenhum débito, alteração de propriedade ou mutação de dados reais. Fichas computadas novamente no fluxo normal; snapshots de combate já iniciados não são reescritos por esta correção.
- Testes focais originais estão incluídos, mas nesta integração ainda não foram executados; exigir TS/lint/full e QA em Chrome sobre a base nova.

## R5 – Manto do Deslocamento Maior
- Contrato de instância e orçamento de 15 rodadas/dia, custo por intervalo do portador, comando padrão, suspensão em forma incompatível, chance de erro pós-CA 50% sem acumular ocultação e sem confundir CA. Resolução automática existente no motor (d100 no log; interação manual P3 não entregue).
- Integração seletiva preserva a debitagem atual de Metamorfose e Dracônica, sem reintroduzir spendPolymorphSpell na etapa pós-transformação.
- O contexto precisa ser entregue por host confiável; não existe reserva em combate genérico, Arena online, Story ou Mesa nesta entrega. Nenhum suporte global promovido.

### Arena Local / Sandbox: fronteira de persistência
- Um novo treino isolado cria orçamento por instância física. Próximo estágio/revanche conserva recibos e desativa efeito entre encontros; atualização de estado exige journal síncrono. Arena Local com progressão não recebe reserva. Recarga não renova uso após reload ou journal ausente.
- O host Story não está liberado: CampaignSaveV1 guarda checkpoint/activeCombat e journeyClock, mas restauração de checkpoint, retry de noite de acampamento e retry de Mímico podem voltar o relógio e snapshots. Um ledger independente do snapshot de combate deve ser transacionado junto com CAS/co-op, sem substituir a economia/loot de encontro nem recuperar rodadas por simples carregar checkpoint. É necessária política de dia autoritativo, sessão separada e revalidação de equipamento/transferência por instância. A presença do objeto no inventário global não autoriza orçamento na aventura.
- Não oferecer comando em Story/online/Mesa até que todos os ingressos sejam cobertos. Sem DDL ou nova flag, nenhuma persistência compartilhada inventada. QA local e regressão de Story são pendências deste pacote antes de promover qualquer badge.
