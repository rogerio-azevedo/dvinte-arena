# Baltazar — homologação transversal e habilidades infernais (29/12)

Base 9371b05e; nenhuma alteração em ficha real, escolha de invocação, pacto ou plano de progressão. As contas e encontros do harness são exclusivamente sintéticos no PostgreSQL de loopback.

## Novos achados e correções
- Além da Glaive e das invocações anteriormente ajustadas, o menu Invocações explica Resiliência Infernal, Escudo Infernal e Infusão Infernal no mesmo lugar. Resiliência/escudo só acionam ações realmente legais.
- A **Infusão Infernal** exigiria item mágico de gatilho/cargas e aplicação real de metamagia. A implementação antiga apenas consumia uso e ação rápida, sem aplicar efeito a item. Removida a ação fictícia e corrigido o status de Executável para Arbitragem do Mestre. Um acionamento forjado é recusado sem descontar recurso; respeitar a capacidade futura de escolher item/carga/metamagia. Não confundir com fogo infernal na rajada.
- **Resiliência Infernal** agora é um efeito sobrenatural não dissipável de 20 rodadas/120s, Cura Acelerada do nível real de Bruxo, um uso/dia; usa o máximo canônico de Cura Acelerada (não soma fontes), condição de antimagia e persistência do host. O contador somente de combate anterior continua compatível com snapshots legados; ações novas não criam esse contador paralelo. Em tempo narrativo, o efeito usa o relógio de duração canônico, não relógio de parede.
- **Escudo Infernal** preserva opt-in e confirmação de ação imediata, 1 dano de CON somente ao reagir e Reflexos metade. Quando o atacante está suprimido pela visão, só o dono recebe recibo de reação redigido, com recusa sem custo para destravar a Mesa/PvP. Nenhuma identidade de inimigo oculto é exibida e a ativação não é permitida sem percepção. O mestre não decide pelo jogador. Não muda autorização de combate.
- **Naberius**: pacto escolhido mas inativo nunca recupera CON automaticamente. Uma fixture com pacto ativo legítimo recupera 1 ponto de dano de CON ao início do turno. A ficha real não recebe pacto nem atualização. A política de custo da Glaive segue a seleção da ficha (padrão por ativação).

## Cobertura e limites de host
- O catálogo e os snapshots preservam sete IDs, e o motor compartilha ações de Glaive/lança/essências e as duas utilitárias.
- História solo e Mesa mantêm efeitos durante o tempo de jogo segundo o mecanismo existente de HeroVitals; Arena é treino/encontro, não promessa de que efeitos atravessem uma arena nova. Nenhuma mudança em reset de treino, descanso, ficha global ou recompensas.
- O QA de navegador usa fixture determinística apenas para configurar combate inicial em conta e banco descartáveis; os comandos de invocação são ações reais de UI. Não confundir cenário sintético com inspeção da ficha oficial de Marcos.
- Sem DDL e sem novos acessos MCP/delegação.

## Resultado de homologação
- Chrome real: 18/18, dois viewports (desktop 1280 e mobile 390), em Arena PvP, História Solo e Mesa GM. Cada caso abre o painel e confirma as sete opções; ações reais de Glaive Infernal + Vitriólica (1 CON, 3m e rodada completa), Ver o Invisível (alvo oculto não aparece antes da ativação), Voo Sinistro (alvo distante impede Glaive), efeitos 24h e persistência após reload. Fichas globais sintéticas invariantes em todos os casos.
- PG descartável: 40 migrações existentes. TypeScript, lint dos arquivos modificados (0 erros, uma advertência existente) e build de produção aprovados.
- Naberius ativo, Resiliência e Infusão: cobertos no motor, não acionados nas 18 jornadas de navegador. Projeção/recusa do Escudo contra atacante oculto: focal PvP/Mesa e motor; sem cenário extra de browser de reação. A aprovação não equivale à homologação de História Cooperativa ou Arena PvE cooperativa no navegador.
- Focal adicional executa Enxofre (Ref falha, 2d6 fogo/rodada por 2 rodadas), Geada Infernal (Fort falha, −4 DES por 100 rodadas) e Vitriólica (2d6 ácido/rodada por 2 rodadas), combinadas com Lança Mística a 185 pés, além dos 60 pés da rajada normal, sem custo CON. O runtime de resistências das essências ainda usa rolagens automáticas: integrar P3 humano exige continuação dos ataques iterativos da Glaive e de ataques de oportunidade com a Glaive; a reação do Escudo Infernal já utiliza `hellfire-shield-save` quando o P3 do alvo está habilitado. Não afirmar que a experiência de rolagem manual esteja completa; ação de apagar as chamas de Enxofre também fica pendente.

## Complemento História Cooperativa — 30/12

O ingresso rígido do servidor ainda recusava Rajada/Glaive, forma/essência, Fogo Infernal e invocações pessoais. O recorte [História Coop — ingresso e resistência P3](baltazar-story-coop-ingress-3012.md) corrige essa lacuna e registra as provas reais em duas contas, PG e Chrome desktop/mobile para a cadeia AoO → resistência → Concentração → invocação. Os limites antigos de rolagem automática das ramificações não interruptíveis permanecem; não habilita Escudo ou Infusão no Co-op.
