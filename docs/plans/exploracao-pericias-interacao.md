# Plano de desenvolvimento — Explorar: perícias, talentos e interações no Modo História

**Status:** proposta v1.1 para aprovação de Rogério, sem implementação nesta etapa. A seção 14 incorpora a nova ideia de sinais de percepção para evitar spam de investigação.
**Base:** main publicada `7cab503` (Capítulos 1–3 e mapa 3D da caravana).
**Relacionados:** `docs/campaign-adaptive.md`, `docs/campaign-ch02.md`, `docs/campaign-ch03.md`; plano narrativo Valdória capítulos 04–12 (branch de documentação independente).

## 1. Problema e objetivo

Hoje o grupo entra em uma cena, avança a história ou combate. Embora a ficha contenha perícias, ela quase não participa das decisões fora da batalha. Queremos que o jogador use a inteligência do mago, as graduações do ladino, os sentidos do patrulheiro ou o carisma de um negociador para **interagir com elementos reais da aventura**.

A primeira entrega deve ter um botão **Explorar**, abrindo apenas as ações contextuais legitimamente disponíveis naquela situação. **Procurar genérico não surge em cada sala, nem serve para consultar se a sala contém um segredo.** Ações públicas e sociais existem quando narrativamente pertinentes; segredos exigem indício percebido, pista explícita ou contexto legítimo antes de disponibilizar Procurar/Observar/Ouvir. Exemplo: investigar vestígios na carroça, ouvir passos além de uma porta, observar marcas numa parede, procurar uma passagem secreta, conversar com um vigia e **Blefar para evitar um combate opcional**. O resultado precisa mudar a experiência, revelar uma pista ou produzir uma decisão persistida. Uma rolagem sem efeito no jogo não satisfaz o objetivo.

O sistema deve funcionar para qualquer grupo entre 1 e 6 heróis e níveis 1–20, usando o nível/dificuldade reais, sem exigir um ladino ou mago. A campanha nunca deve travar porque o grupo perdeu uma rolagem. Algumas descobertas serão opcionais; batalhas principais e pistas necessárias devem continuar acessíveis.

### Não objetivos da primeira entrega

- Não reescrever o motor de combate, alterar iniciativa, dados de ataque, XP da arena ou regras de fichas já existentes.
- Não criar caça ao pixel, navegação livre 3D, interação com malha genérica, invasão automática de posições nem colisão com objetos secretos. **Uma cena contextual funciona primeiro com dados declarativos e UI.** O mapa 3D vem como segunda camada de interação.
- Não disponibilizar todas as perícias/talentos como menu de ações em qualquer momento. Não dar saque, experiência ou evento fictício só porque o jogador clicou em Procurar.
- Não criar editor de cenários, mestre de jogo com IA, engine de tarefas, backend, multiplayer ou migração de banco nesta etapa.
- Não introduzir armadilhas físicas reais: os obstáculos são ficção medieval/fantástica, sem instruções de fabricação/desarme no mundo real.
- Não mudar saves antigos, gerar Mímico no Capítulo 1 já concluído, nem editar o capítulo 4 em desenvolvimento paralelo sem coordenar. O primeiro Mímico está planejado para a Cripta.

## 2. O que existe hoje no código e a decisão sobre Blefar

| Evidência | Uso no novo sistema |
|---|---|
| `lib/game/build-character.ts`: `summarizeBuild(build).skills` retorna id, nome, atributo, ranks, classSkill, total e parts. | Usar o **total já calculado**. As partes incluem graduação, modificador do atributo, raça, item, talento e penalidade de armadura. Não recalcular de forma divergente. |
| `lib/rules/dice.ts`: `createRng(seed)`, `rollDie(rng,20)`. | Usar RNG determinístico do jogo; segurar o resultado no save antes de render. |
| `lib/data/srd/classes.ts`: `SKILLS` possui `search` Procurar (INT), `spot` Observar (SAB), `listen` Ouvir (SAB), `disable-device` Operar Mecanismo (INT), `open-lock` Abrir Fechaduras (DES), `knowledge` Conhecimento (INT), `spellcraft` Identificar Magia (INT), `diplomacy` Diplomacia (CAR), `intimidate` Intimidar (CAR), entre outras. | Exibir somente as que o alvo da cena declara como pertinentes; mostrar bônus real, graduação e composição. |
| **`bluff` (Blefar) não está em SKILLS hoje**, tampouco Sentir Motivação. Talento `persuasive` já descreve +2 em Blefar e Intimidar, mas seu objeto `skillBonus.skills` só contém Intimidar. | Não simular a perícia com graduações inexistentes. Criar uma entrega de suporte explícito a Blefar como perícia de CAR, treinável ou não conforme regra, ajustar classes/talentos e validar ficha, edição e gerador. Graduação ausente equivale a 0, sem alterar pontos gastos. Enquanto ela não estiver validada, exibir honestamente Diplomacia/Intimidar ou "Enganar (teste de CAR)" se for uma interação **explicitamente** de atributo; não usar esse nome como substituto definitivo do Blefar. |
| `lib/campaign/types.ts` + `journey.ts`: etapas scene, choice, encounter, ending; transição, escolhas, eventos e ledger de recompensa por encontro. | A exploração é uma extensão opcional de cena. O combate opcional segue o mecanismo existente e não duplica prêmio. |
| `lib/campaign/storage.ts`: save local V1, parse com validação, store por localStorage, revisão monotônica, checkpoint/retry. | Estender de maneira aditiva, validar novo registro, nunca alterar chave/schema global ou remover dados antigos. |
| `components/campaign/CampaignJourneyPanel.tsx`: cena, texto e ações; `CampaignClient.tsx`: navegação e Cap1 concluído. | Conectar componente novo de exploração nessas superfícies, sem ação automática em combate. |
| `lib/minis/board-scene.ts` e mapa 3D caravana. | Depois da primeira entrega, objetos clicáveis podem apontar para os IDs de alvos de exploração; a visualização não resolve regra. |

### 2.1 Blefar, Sentir Motivação e classes

Fase de ficha separada, antes de habilitar Blefar: revisar regra D&D 3.5 e a lista real de classes suportadas pelo DVinte; adicionar `bluff` ao catálogo de perícias como CAR e `sense-motive` se houver teste oposto. Mapear perícia de classe apenas onde a regra confirma (não assumir que todas as classes têm o mesmo custo). Ajustar `persuasive` (+Blefar e Intimidar) e `negotiator` (+Diplomacia e Sentir Motivação, se implementado). Revisar habilidade racial, bônus de equipamento e Foco em Perícia para os IDs novos.

Verificar todos os caminhos de criação, edição e importação: seleção de perícia, orçamento de graduações, limites, ficha, gerador e save. **Preservar os seis presets e seeds já homologados**: não introduzir um elemento no shuffle do gerador antigo de forma a modificar escolhas aleatórias existentes. Alternativa de migração: versão explícita de geração ou habilitar novas perícias apenas por alocação voluntária, mantendo gerador legado até teste; não redistribuir pontos ou revalidar de modo a apagar personagem antigo. Personagens existentes sem graduação de Blefar continuam válidos e podem tentar teste não treinado com benefício real de CAR/talentos, depois da integração. Nada de inventar graduação em um build que não a possui.

## 3. Aprender D&D 3.5 sem confundir conceitos

- **Perícia** é capacidade da ficha que pode ser usada em um teste; Procurar, Observar e Ouvir não são talentos. Procurar é normalmente uma ação deliberada; Observar/Ouvir podem ser reativos ou deliberados. Neste primeiro incremento fora de combate, todos os três são ações de exploração **quando o contexto pede**. Não aplicar o mesmo custo à rodada de combate sem suporte.
- **Talento passivo** modifica o resultado: Investigador melhora Procurar (confirmar skillBonus existente), Prontidão melhora Ouvir e Observar, Foco em Perícia melhora a perícia escolhida, Dedos Lépidos melhora Operar Mecanismo e Abrir Fechaduras; Persuasivo e Negociador afetam as perícias sociais correspondentes depois de validadas. Talento passivo não tem botão para “ativar”, porque o bônus já está no total da ficha. Na UI, mostrar o talento na composição do bônus. No futuro, uma capacidade de classe como encontrar armadilhas pode habilitar determinada modalidade de desafio; não apresentar como implementada sem teste específico.
- Regra geral: **1d20 + total da perícia ≥ CD**. Sem sucesso/falha automáticos em 20/1 para testes comuns de perícia. Para um teste de atributo genuíno, 1d20 + modificador do atributo, identificado como tal. Mostrar os números após a rolagem; se regra/implementação atual divergir da mesa, rotular “adaptação DVinte” e registrar explicitamente.
- Alguns usos exigem treino, ferramentas ou habilitação (Operar Mecanismo/Identificar Magia/armadilha mágica). Declaração do alvo decide os requisitos e evita fingir universalidade. Para ações treinadas, exibir “Requer graduação” para explicar indisponibilidade, sem permitir a ação por engano. Rota alternativa para progressão essencial obrigatória; segredos opcionais podem permanecer desconhecidos.
- Não impor que uma ação social funcione em criatura que não fala/compreende, morto-vivo sem mente, Mímico hostil sem diálogo previsto ou NPC cuja natureza exige motivo para negociar. Talentos não garantem sucesso nem substituem o julgamento narrativo.

## 4. UX — a ferramenta que o jogador vai usar

### 4.1 Botão e painel

Na cena de exploração/pós-combate, ao lado dos botões narrativos e inventário, colocar **Explorar** (ícone lupa, label textual; atalho sugerido X apenas após checar conflitos). O botão abre painel/disclosure acessível no mesmo fluxo, mantendo mapa/cena, sem sobrepor os controles de história. Em telas pequenas, painel vertical, foco/teclado, tamanho acionável de botões, seleção com texto e feedback em região `aria-live`; não usar só cor para sucesso/falha.

Se a cena declarar alvos públicos ou realmente desbloqueados pela história, listar descrições observáveis, sem vazar segredo: “Vestígios na madeira da carroça”, “Posto de ronda”, “Inscrição no nicho”. Cada alvo mostra ações pertinentes, agrupamento **Perícias de exploração**, **Ações sociais**, eventualmente **Interações**. Se não houver ação contextualmente liberada, mostrar resposta neutra “Nenhuma ação contextual disponível neste momento. Você pode seguir pela história.” Esse texto é rigorosamente o mesmo com ou sem segredo oculto; não listar alvos indisponíveis, quantidade de segredos, pistas latentes ou ícones que denunciem que algo existe. Não criar rolagem vazia nem botão Procurar genérico por sala.

Fluxo em detalhe:

1. Jogador escolhe objeto/ambiente/NPC contextual.
2. Painel mostra abordagem (Procurar, Observar, Ouvir, Blefar, Diplomacia, Intimidar, etc.) e o que pode acontecer, sem revelar o segredo. Seleciona o herói; destacar quem tem maior bônus **sem selecionar forçadamente**. Exemplo: “Milo — Procurar +7; Aldric — +1”. Mostrar tooltip/expansão: graduação +4, INT +2, talento +1 (números ilustrativos). CD exibida quando o mecanismo é conhecido; desafio secreto exibe “CD oculta até tentar”. O resultado após tentativa exibe CD e total (ou teste oposto e oposição).
3. Antes de risco, explicitar: “Sucesso pode liberar a passagem sem combate; falha leva ao encontro da ronda. Uma tentativa para o grupo.” Confirmação é a ação rolar, não uma caixa de diálogo extra para tudo.
4. **Rolar d20**. Resultado imediato, com dados, total e ação seguinte. Um d20 animado pode ilustrar o número já persistido; animação ou refresh nunca escolhem novo número.
5. Exemplo de sucesso: “Milo investigou as marcas da roda. d20 13 +7 =20, CD 15. Encontrou um selo entalhado; o registro da jornada foi atualizado.” Mostra pista textual e event ID persistente. Exemplo falha: “d20 4 +7 =11, CD 15. Não identificou nada conclusivo. Outro herói ainda pode tentar este alvo.” Não revelar solução numa falha comum, nem dizer que não existem segredos se apenas não foi encontrado.
6. Se o alvo foi resolvido, marca **Investigado/Descoberto**. Histórico atual da cena exibe tentativas por herói e resultado. Registro pode ser consultado depois no resumo da jornada, sem reabrir etapa ou recomeçar encontro. Dados privados do jogo ficam no mesmo navegador.

### 4.2 Durante combate

Primeiro incremento: botão só no contexto de exploração **fora da fase combat ativa**. No Cap1 após vencer, no briefing de cena e entre encontros. Não permitir uma rolagem social que apague inimigos já iniciados; não permitir procurar tesouro durante derrota/turno do inimigo sem regra. Se a UX futura quiser o botão durante batalha, projeto separado define custo de ação por perícia, controle de turno e disponibilidade. Não burlar iniciativa ou ataque de oportunidade. Talentos passivos continuam refletidos na ficha e nas rolagens normais, não são ativáveis indiscriminadamente.

## 5. Regras contextuais — alvos e efeitos

Cada alvo corresponde a uma peça real da aventura. A visibilidade distingue ações públicas, indícios explícitos da história e segredos bloqueados até sinal percebido ou contexto legítimo. Configuração determina visibilidade, condição de desbloqueio, abordagem, requisito, CD/política, feedback de sucesso e fracasso, efeito e política de tentativas. **Nenhuma ação genérica que, por acaso, gere XP, loot ou desafio fora da história.**

| Ação | Alvo válido | Exemplo de efeito persistido | Limites |
|---|---|---|---|
| Procurar | vestígios, nicho, objeto suspeito | `caravan-copper-mark-found`: mostra inscrição que repete as do livro de carga | pista opcional; não altera resultado do Cap1 |
| Observar | ambiente, sentinela, silhueta | `mill-scrape-seen`: identifica marca recente de carga rumo ao moinho | não revela posição inimiga de outro mapa/turno |
| Ouvir | porta, corredor, barraco | `copper-picks-heard`: percebe picaretas/correntes antes da galeria | não coloca criatura na grade pela mera rolagem |
| Conhecimento / Identificar Magia | símbolo, runa, charada | `crypt-rune-hint`: dica extra de padrão funerário | opção de resolver por pistas textuais sem magia |
| Operar Mecanismo / Abrir Fechaduras | selo mágico ficcional já identificado; baú explicitamente trancado | `crypt-seal-disabled`: abre rota narrativa | requer qualificação declarada; não inventar equipamento consumido |
| Blefar | vigia que entende a língua e aceita ser enganado | `copper-ronda-bluff-succeeded`: permite saída rotulada para túnel lateral, sem batalha | só NPC contextual, somente batalha opcional, não vale para todo inimigo |
| Diplomacia | vigia negociável; grupo e objetivo compatíveis | `copper-ronda-parley-succeeded` | negociação, não controle mental automático |
| Intimidar | guarda socialmente acessível e suscetível | `copper-ronda-intimidate-succeeded` | ameaça narrativa sem violência fora de combate; sem medo mecânico não implementado |

**Política social — primeiro caso de uso:** `copper-ronda`, etapa opcional já existente do Capítulo 3. A trégua normal de mostrar o livro e prometer libertar os mineiros fica **intacta e não vira rolagem obrigatória**. Se o jogador escolheu "Forçar a passagem", antes de iniciar a ronda, surge abordagem social alternativa. Uma tentativa **por grupo e alvo**, independentemente de perícia/herói, para evitar insistência abusiva:

- Blefar: fingir ter ordem do contramestre para passagem lateral (somente nesta narrativa de fantasia).
- Diplomacia: mostrar a utilidade de deixar o grupo seguir, sem prometer prêmio em ouro inexistente.
- Intimidar: demonstrar determinação e propor retirada da ronda, não manipulação de pessoa real.

Sucesso: mostra o resultado e botão “Passar sem combate”; depois de confirmar, usar transição **somente** de encontro opcional validado (`stage.optional` presente, sem tentativa iniciada/recompensa), registrar social-specific event e usar o destino seguro já planejado, `copper-retreat`. O texto dessa rota deve aceitar que a passagem foi autorizada ou contornada, e exibir ação específica no diário mesmo se reaproveitar evento antigo `copper-ronda-retreated`. Não registrar derrota da ronda, `encounterAttempts` não aumenta, sem XP/loot, nenhuma alteração de ficha.

Falha: mostra resultado e botão “Enfrentar a ronda”. Esse botão inicia o encontro previsto com checkpoint normal. O jogador pode optar pela saída segura já existente antes da rolagem, mas, depois de comprometer-se com a abordagem social, a continuidade do resultado não pode ser rerrolada nem reconsiderada por outro herói. Derrota do combate opcional conserva regra normal de retry/recuo; nunca sequestrar o jogador em uma rota sem saída. Se seguir sem combater já era possível antes, essa abordagem tem principalmente consequência de **narrativa e diário**, não premiação artificial. Uma versão futura pode criar uma rota diferente quando o NPC efetivamente se tornar aliado, sempre declarativa.

**Nenhum combate principal pode ser saltado por esta ferramenta.** A ação social não recebe ID de capítulo/next stage arbitrário vindo da UI. O reducer valida stage atual, encontro opcional específico, destino e efeito permitido no catálogo de alvos. Se uma configuração tentar pular Cap1 lobos, Guardião Kobold ou outro encontro obrigatório, retornar erro seguro. Se etapa estiver vencida ou já houver checkpoint de combate, não pode aplicar o efeito social.

## 6. CD, dificuldade e testes de oposição

Primeiras CDs propostas para calibrar: descoberta fácil 10–12, normal 13–15, difícil 16–18. Não são tabelas oficiais do SRD, são desafios declarados pelo mestre virtual do DVinte. Aventureiro é referência; Explorador −2, Heroico +2, Pesadelo +3 (provisórios). Ajuste de tier por nível do grupo deve evitar que um grupo alto fracasse absurdamente sempre ou que um solo Nv1 precise de dado 19. Uma proposta inicial: +0 até nível 4, +2 níveis 5–9, +4 níveis 10–14, +6 níveis 15–20. Congelar CD e dificuldade na primeira exposição/checagem do alvo; se equipamento ou nível mudar entre etapas, o novo alvo calcula novo valor, mas um resultado já registrado permanece. Evitar nivelar automaticamente a CD ao bônus do herói escolhido, porque isso puniria a especialização.

**Testes opostos:** na mesa D&D 3.5, Blefar normalmente se resolve contra Sentir Motivação do alvo; Diplomacia e Intimidar têm regras próprias, incluindo circunstâncias, duração e receptividade. Para o primeiro MVP, usar uma CD social explícita calculada pela configuração do NPC/encontro, mostrar que é **adaptação DVinte**, não afirmar que reproduz toda regra oficial. Quando Sentir Motivação e perfis de NPC estiverem disponíveis, suportar modo oposto: 1d20+total do herói contra 1d20+total de oposição pré-calculado pela ficha do NPC (empate conforme regra escolhida/validada), armazenar ambos os resultados; não inventar uma graduação de oposição no inimigo. Intimidar não concede condição mecânica de medo fora do combate; Diplomacia não altera alinhamento/relação global por rolagem aleatória. A abordagem obedece à narrativa declarada.

Revisar dificuldade com simulações e jogadores, não prometer equilíbrio perfeito. Logs devem permitir responder por que um teste falhou ou por que um alvo não aceitou a ação.

## 7. Dados e arquitetura proposta

Implementação incremental em módulo **independente** de engine/regras de ataque. Primeiro catálogo manual de alvos por capítulo + stage, depois metadata opt-in nas etapas e objetos 3D quando consumo do módulo estabilizar. Arquivos sugeridos:

- `lib/campaign/exploration/types.ts`: tipos + versões.
- `lib/campaign/exploration/catalog.ts`: definição estática, alvos, ações, CDs/efeitos; exemplos de Cap1/Cap2/Cap3.
- `lib/campaign/exploration/resolve.ts`: pure functions, política, validar actor/alvo/abordagem/efeito/flag/estado e RNG.
- `lib/campaign/exploration/parse.ts`: validar extensão de ledger V1 sem resetar dados antigos.
- `components/campaign/CampaignExploration.tsx`: botão, painel, rolagem e registro. Consumir dados reais e chamadas ao store, sem regra duplicada no componente.
- Hooks pequenos em `CampaignClient`, `CampaignJourneyPanel` e `storage` (parser). Evitar tocar nos trechos do Cap4 ativos em outra branch. Coordenar depois com a branch de armadilhas/charadas para que ambas usem o mesmo contrato.
- Tests `lib/campaign/exploration/*.test.ts` e entrypoint React/campanha. Futuro hook de mapa separado e server coop separado.

### 7.1 Tipos (ilustrativos, não migração já executada)

```ts
type ExplorationSkill = "search" | "spot" | "listen" | "knowledge" | "spellcraft" |
  "disable-device" | "open-lock" | "bluff" | "diplomacy" | "intimidate";
type ExplorationEffect =
  | { kind: "discovery"; eventId: string; text: string }
  | { kind: "hint"; clueId: string; text: string }
  | { kind: "avoid-optional-encounter"; encounterId: string; eventId: string }
  | { kind: "proceed-optional-encounter"; encounterId: string; eventId: string }
  | { kind: "none"; text: string };
type ExplorationActionSpec = {
  id: string; label: string; skillId: ExplorationSkill;
  requiresTrained?: boolean; requiresClue?: string;
  check: { kind: "dc"; base: number; revealBefore?: boolean }
       | { kind: "opposed"; opponentProfileId: string }; // futuro
  riskText?: string;
  onSuccess: ExplorationEffect; onFailure: ExplorationEffect;
};
type ExplorationTargetSpec = {
  id: string; version: 1; chapterId: string; stageId: string;
  label: string; intro: string;
  kind: "object" | "location" | "npc" | "symbol";
  attemptPolicy: "once-per-hero" | "once-per-party";
  visibility: "public" | "revealed";
  unlockCondition?: { kind: "story-event" | "confirmed-signal"; id: string };
  requiredStageFlag?: string; // condição declarativa validada
  actions: ExplorationActionSpec[];
};
type ExplorationRoll = {
  targetId: string; targetVersion: 1; actionId: string; characterId: string;
  seed: number; d20: number; bonus: number; total: number; dc: number;
  success: boolean; rolledAt: string; difficulty: string;
  opponentRoll?: number; opponentBonus?: number;
};
type ExplorationTargetRecord = {
  // contexto também está na definição; chave persistida e estável.
  targetId: string; chapterId: string; stageId: string; version: 1;
  dcSnapshot: Record<string, number>;
  rolls: Record<string, ExplorationRoll>; // actorId ou "party" conforme política
  resolved: boolean; resolvedEventIds: string[];
  route?: { kind: "avoid" | "encounter"; encounterId: string; applied: boolean };
};
type CampaignExplorationState = {
  version: 1; campaignSeed: number;
  targets: Record<string, ExplorationTargetRecord>;
};
// Campo OPCIONAL no CampaignSaveV1: exploration?: CampaignExplorationState
```

IDs provêm do catálogo, não do cliente de forma arbitrária. Evitar chaves de protótipo/valores desconhecidos ao parsear; validar números finitos/inteiros, dado 1–20, total coerente, versão, ID/estado compatíveis; efeito vem da definição versionada, não de string recebida na requisição. Se save de exploração estiver parcialmente inválido, preservar capítulos, combate e recompensas; recuperar somente campo exploratório de modo seguro (sem reabrir uma rota já aplicada). Ao atualizar o conteúdo, versões antigas precisam ser interpretáveis; se versão de um alvo foi removida, manter resultado histórico sem reabrir o alvo ou aplicar nova descoberta. Não apagar todo save por falha do campo adicional.

### 7.2 Contrato de funções

```ts
getExplorationContext(save): { targets: ExplorationTargetSpec[]; records: ... } // somente públicos/desbloqueados; sem metadados de alvos ocultos
getEligibleActions(save, targetId, characterId): Array<{ actionId, allowed, reason?, skillTotal? }>
openExplorationTarget(save, targetId, seed?): CampaignSaveV1
resolveExplorationCheck(save, { targetId, actionId, characterId }): CampaignSaveV1
applyExplorationOutcome(save, { targetId }): CampaignSaveV1
getExplorationJournal(save): ExplorationJournalEntry[]
parseExplorationState(raw, campaignContext): CampaignExplorationState | undefined
```

O comando não contém bônus/DC/dado/texto de prêmio, só IDs. Ler save vigente no momento do clique (`getClientCampaignSnapshot`), validar se alvo existe na cena, ator pertence ao grupo e ação pertinente. Calcular `summarizeBuild` do ator na primeira rolagem, congelar CD/seed do alvo; usar `createRng` / `rollDie`, persistir **resultado e efeito** num único commit local. Se há rota pendente, registrar resultado primeiro, UI mostra botão de confirmação da continuidade; `applyExplorationOutcome` valida idempotentemente e aplica transição uma vez. Impedir outros botões de rota no alvo enquanto a consequência social estiver pendente, mas deixar sair ao hub e retomar. Não deixar o usuário preso por refresh ou outro componente.

**Seed:** novo save, ou primeira inicialização do campo em save existente, cria seed de campanha local; persistir antes de qualquer rolagem. Pode usar RNG do jogo a partir de semente aleatória de criação (gerada uma vez, não a cada evento). Derivar a semente por campanhaSeed + chave chapter/stage/target/version + actorId (ou “party” social). Não incluir timestamp de clique, skillId alternável ou contador de reload. Usar função hash estável, testada. Uma tentativa por personagem/alvo independentemente de trocar skill ou equipamento; ao descobrir, encerra o alvo. Em ações sociais uma tentativa por grupo/alvo. Retry só quando etapa **explicitamente** declarar nova oportunidade (novo desafio ID/checkpoint, sem repetir prêmio anterior); MVP não oferece “rolar novamente”. O registro pré-existente retorna estado original, sem incremento de revisão.

### 7.3 Ficha real, estado e segurança

- Fichas da campanha são **cópias locais**; não enviar exploração a API global de personagens, não escrever XP global. A descoberta é um evento narrativo; nada de criar item escondido no save sem requisito explícito.
- O parser de `CampaignSaveV1` aceita a ausência de `exploration`. Não alterar a chave localStorage, não obrigar migração e não remover progresso, escolhas, jornadas, setup ou checkpoint. Se um jogador concluiu Cap1 antes desta entrega, não reenquadrar objetivo ou tornar exploração obrigatória; somente opção não destrutiva se ele abrir desfecho, ou começar uma campanha nova. Reset explícito de campanha já existente descarta seu save, não usar para “atualizar” dados.
- Revisão monotônica e botão desabilitado durante comando, resolver a partir do snapshot mais recente. Tab duplicada: listener do store e leitura recente reduzem race; idempotência do alvo e seed independente da ordem evitam rerolls simples. localStorage não é autorização de servidor: usuário pode editar seu save local, o que é aceitável para piloto hotseat, **não** para coop/recompensa global. Não prometer proteção anti-cheat total.
- Nunca importar eventId/route de texto externo; allowlist de consequências. Toda falha de parse ou invalidez dá mensagem, não produz sucesso. Evitar confiar em nome do jogador como HTML/markup, renderizar como texto. Não ler dados de clientes/contas nem logar PII.
- Eventos históricos carregam contexto e resultado, porém não devem conter spoiler futuro antes de descoberto; a definição estática do piloto local pode ser visível no bundle, portanto não tratar segredos como criptograficamente protegidos. Quando coop autoritativo, definições e resultados sensíveis virão do servidor.

## 8. Integração futura com objetos reais, Mímico, armadilhas e charadas

### 8.1 Cenário 3D, alvo selecionável

Quando o jogador estiver no cenário da caravana/uma sala, clicar um objeto **legitimamente identificado** com metadata `explorationTargetId` pode abrir o painel na seleção correspondente. Objetos ocultos não exibem indicador, botão nem interação até indício real. O GLB e a malha são **apresentação**, não regra. Colisão/posição vêm do mapa e entidade do motor. Objetos relevantes podem ser realçados ao escolher Procurar/Observar, sem brilho permanente que revele o Mímico; lista textual equivalente para teclado/mobile. Um objeto sem ID registrado fica decoração e não gera rolagem. Se o modelo falhar em carregar, painel textual continua utilizável. Evitar fazer raycast escolher objeto inacessível/oculto atrás da câmera; validar o alvo pelo estado da cena no reducer.

### 8.2 Mímico (Cripta, Cap4)

Um baú estranho junto ao nicho funerário é alvo opcional, diferente da rota indispensável para o Guardião da Cripta. Token Mímico está em produção; ficha SRD `mimic` é ND4, Large 2×2. Confirmar GLB/ficha real, ataques e regras antes de habilitar. Não alterar o Cap1 nem reaproveitar caixote obrigatório.

- **Procurar/Observar** identifica ausência de poeira ou marcas incompatíveis; sucesso dá pistas, não derrota automaticamente o monstro. **Identificar Magia/Conhecimento** pode revelar padrão fantástico se qualificado, não “detector de Mímico” universal.
- Depois de pista, escolher evitar ou investigar de perto (risco anunciado). Arriscar sem investigar pode revelar criatura; encontro é opcional com seed/ID/ledger único, não prêmio por ativar animação. Evitar: prossegue sem combate/XP. Enfrentar: inicia encontro real e único. Derrota pode retry/recuar. O combate opcional padrão adulto só ativa com orçamento/footprint compatíveis; variante jovem autoral ND estimado menor requer ficha, arte e teste, não apenas PV reduzidos. Sem variante compatível, rota segura sempre aberta.
- Transformação baú → Mímico deve ocorrer em área 2×2 previamente reservada e conectada, sem invadir PJs/obstáculo ou ampliar o objeto erradamente. Se não houver mecânica de transformação integrada, a sequência narrativa corta para combate separado com Mímico revelado, origem e células validadas. Não aplicar agarramento, adesivo, engolfar ou golpe inesperado fora das regras. Prêmios apenas após vitória do encontro, uma vez. Se já derrotado, nunca voltar a baú para reaparecer por reload.

### 8.3 Armadilhas/charadas

O plano dos capítulos 04–12 define obstáculos mágicos e enigmas com pistas concretas e resposta verificável. Usar a base de exploração em vez de criar um segundo subsistema de d20. Armadilha: Investigar → se qualificado, Operar Mecanismo/Identificar Magia → Contornar ou Arriscar; um alvo sem treino ou com erro não fecha o caminho. Uma falha pode perder oportunidade contextual, despertar **somente** encontro opcional declarado, ou seguir rota prevista; não diminuir PV/consumível do grupo entre encontros sem state engine real e regra anunciada. Charada: jogadores recebem símbolos rotulados/pistas legíveis, escolhem resposta (aceitar variantes explicitamente permitidas), pedem dica via perícia; após erros, oferecer saída segura. Não repetir prêmio por acertar após reload. A pista necessária sempre existe em outro caminho. A modelagem de trap/riddle (tipos de stage próprios) deve ser construída depois da vertical slice de Explorar, com validação de V1 e sem combate fantasma.

## 9. Compatibilidade e experiência de campanha

1. Novo save pode explorar cenários elegíveis em qualquer dificuldade/nível. Herói sem graduação pode rolar perícia não treinada conforme permitido; um grupo sem classe especializada sempre pode continuar. A CD deve derivar da dificuldade real do save e informação do alvo, não da escolha visual do nível inicial.
2. Capítulos 1–3 já publicados: acrescentar pontos não obrigatórios e não tocar nos resultados históricos. Cap1 pós-vitória: vestígio opcional da carroça confirma marca antiga da carga, sem tesouro/Mímico nem novo combate. Cap2 `mill-investigate`: examinar sinais de transporte, pista adicional não essencial. Cap3 `copper-arrival`: ouvir picaretas/identificar caminhos sem alterar guardião/trégua. Ronda opcional: ação social v1 quando Blefar e consequência estiverem validados. Prosa e mídia continuam funcionando sem exploração.
3. Se nenhuma ação contextual já foi legitimamente disponibilizada, resposta neutra “Nenhuma ação contextual disponível neste momento. Você pode seguir.” Nunca dizer se há ou não descoberta oculta na sala. O botão pode ficar colapsado, com apresentação consistente independentemente de segredos; diálogos e ações explicitamente abertas continuam utilizáveis. Sem Procurar genérico em todas as salas.
4. Cap4 em desenvolvimento paralelo: combinar depois deste checkpoint com autores da cena. Conduzir migração em branches separadas, review dos arquivos compartilhados (storage/types/journey/UI), merge sem force e sem sobrescrever arte.

## 10. Coop futuro (fora da entrega)

No hotseat local, o reducer local é autoridade sobre a experiência. No coop, mover essas decisões para a sessão persistida pelo servidor:
- Host/ator autorizado realiza comando por sessão com IDs, expected revision/idempotency key. Servidor valida turno de exploração/ator, aplica RNG e CD, grava desafio/evento/route atomicamente, retorna revisão e resultado para todos. Clientes apenas exibem e não rolam localmente.
- Sincronizar ações simultâneas, conflitos, retry de rede e rejoin; manter segredo da descoberta até revelação server-side. Autorização por participante, escopo correto do grupo/party; impedir reuso de target de outra sessão ou personagem de outro usuário. Nenhum endpoint novo, schema de banco ou mudança de lobby nesta entrega, apenas separar tipos e reducer para portabilidade.
- Se futuramente houver modo mestre, ele controla qual desafio está disponível e os resultados ficam auditáveis, sem injetar instruções externas como autorização.

## 11. Plano de testes e critério de aceitação

| Teste | Cenário esperado |
|---|---|
| Ficha real | Bônus igual a `summarizeBuild().skills.total`, incluindo Investigador, Prontidão, Foco, Dedos Lépidos, equipamento e armadura; não contar talento duas vezes. Blefar/Intimidar/Diplomacia demonstrados; nova perícia e class skills só depois de validar gerador/ficha. |
| Regra de d20 | Valores 1–20, modificadores negativos e positivos; 1 pode ter sucesso e 20 falhar conforme CD; CD/seed determinísticos; sucesso/falha comparados ao total real. Teste oposto futuro usa dois resultados persistidos. |
| Contexto | Fora da cena, alvo inexistente/oculto, personagem de fora da party, skill não pertinente, treino ausente, id inválido, stage/combat ativo/encerrado: não rolar, não mudar save. Cena sem ação liberada: mesmo feedback neutro haja ou não segredo, sem XP/evento falso. |
| Tentativas | Mesmo herói não tenta de novo trocando skill ou após refresh, dupla chamada não altera revisão; outro herói só tenta quando política permite e alvo ainda não resolvido; alvo social uma tentativa em todo grupo. |
| Persistência | Save V1 original sem extensão restaura igual; save Ch1/Ch2/Ch3 vencido mantém ledger; reload depois de rolagem, sair ao hub e voltar, iniciar/retentar batalha, configuração legada/adaptativa, campo malformado: sem apagar progresso. |
| Sucesso social | Só `copper-ronda` opcional validada pode ser evitada; confirmação da rota uma vez, após reload mantém resultado; nenhum XP/loot/attempt concedido; não consegue pular Guardião Kobold ou lobos. |
| Falha social | Resultado visível, botão combate previsto; após confirmar abre checkpoint de ronda. Derrota permite recuo/retry como existente, não repetir Blefar após derrota. |
| Mímico/armadilha (fase posterior) | Sem GLB/ficha/footprint válido, rota segura; 2×2 livre antes da transformação; não invadir unidade; vitória/reward apenas real e único; não retcon ch01; investigar/evitar/arriscar/contornar com feedback justo, sem soft lock. |
| Charada (fase posterior) | Resposta correta/hint/erro/texto alternativo, duas tentativas e bypass; botão de dica usa perícia, jogador pode resolver independentemente dela; refresh ou repetição não dá prêmio. |
| Matriz | Níveis 1/3/10/20, grupo 1/4/6, quatro dificuldades, herói especialista vs. grupo sem ladino/mago; medir taxa de sucesso e revisar CD. Verificar fixture de save realista sem banco de produção. |
| UI real | Abrir /campaign com save sintético, entrar no Cap2/Cap3 ou Cap1 pós-vitória, clicar Explorar, escolher alvo/herói/perícia, ver dado/total/CD, resultado, reload e tentativa indisponível, seguir capítulo. Repetir 390×844 e desktop, teclado/foco. Se contexto sem ação liberada, botão explica de modo neutro sem revelar se existe segredo. Prova real no navegador, e testes automatizados de fluxos. |
| Regressão | Todas as suites, tsc, next build/teste local com ambiente isolado; nenhuma alteração de arena, lobby, auth, outro catálogo, token ou arquivos de mídia. |

**Gate de publicação:** conjunto de testes completo e browser smoke verificado no entrypoint que o usuário utiliza, sem usar credenciais ou dados reais; branch isolada, commits pequenos e escopo revisado. Dificuldade calibrada experimentalmente (não prometer perfeição). Publicar checkpoint só após coordenação de main/ambiente com outras tarefas, comando fast-forward normal e verificação de deploy.

## 12. Fases de implementação (entregas pequenas)

**Fase A — Fundamentos e UX de exploração real (primeiro checkpoint)**
A1. Catálogo de alvos contextuais; reducer e parser de save V1; d20 determinístico, bônus real, política de tentativas, diário.
A2. Botão Explorar via cena; três perícias existentes (Procurar, Observar, Ouvir) ativadas exclusivamente por indício/contexto legítimo, duas/três descobertas opcionais reais em Cap1/Cap2/Cap3; sinais de percepção (§14) vêm no checkpoint A+. Nenhum segredo obrigatório.
A3. Testes + navegador + memória do resultado. Publicável sem tocar motor global ou ch04. A rolagem já tem valor narrativo, não cosmético.

**Fase B — Perícias sociais e rota opcional (segundo checkpoint)**
B1. Completar Blefar na ficha, revisão de classes e talentos, manter old saves e seeds; confirmar Sentir Motivação ou usar CD social declarada como simplificação. Diplomacia/Intimidar existentes.
B2. Alvo social do contramestre opcional em Cap3; resultado persistido com etapa de apresentação, sucesso evita somente ronda, falha inicia combate real previsto. Sem XP pelo sucesso social. A escolha já existente de trégua sem combate fica preservada.
B3. Testar skip/derrota/retry/duplicação/guards e regressão ficha, user acceptance, publicar checkpoint quando aprovado.

**Fase C — Armadilhas/charadas e contexto visual (sprints separados)**
Aproveitar o mesmo catálogo/reducer, qualificação e diário. Coordenar novas etapas da Cripta e Mímico (não alterar Ch1 concluído), tipo trap/riddle e exemplos no plano 04–12, primeiro fallback textual e depois objeto 3D clicável com mesma ID. Roll nunca depende de renderer. Definir teste de footprint e regra de transformação com equipe de mapa. Só adicionar dano/efeitos entre encontros após projeto do estado compartilhado e segurança.

**Fase D — Regras avançadas e coop autoritativo**
Aprimorar CD/oposição, fatos de NPC e capacidades de classe, ações de perícia em combate com custo/turno, map interactions e sessão multiplayer; estado/RNG servidor, validação de comandos, eventos idempotentes. Não bloquear Fases A–C nessa arquitetura.

## 13. Decisões propostas para revisão

1. Nome visível **Explorar** (minha recomendação), com duas categorias: Perícias / Ações sociais. Em combate ativo não há ações fora da economia de turnos.
2. CD aparente quando conhecida e revelada após teste; uma tentativa por herói/alvo, uma por grupo em ação social. Passivo só contribui no tooltip/total.
3. Perícia não dá prêmio financeiro/XP por si só; a descoberta/pista muda o diário e o caminho. Combate evitado não gera recompensa de combate.
4. Primeiro uso obrigatório da mecânica não ocorre em nenhuma história já iniciada; exemplos iniciais opcionais e locais. Primeiro Mímico é opcional na Cripta, sem retcon do Capítulo 1.
5. Blefar precisa existir de verdade na ficha; integrar em fase B e usar CD social assumida, ou avançar regra oposta quando Sentir Motivação/NPC estiverem preparados.
6. Se Rogério quiser já ver o botão com dados reais em batalha, é uma extensão posterior deliberada que precisa do custo de ação; não atropelar o motor atual.

**Resultado esperado:** em vez de apenas “começar luta” ou “continuar história”, o jogador terá caminhos concretos de investigação e interação. Ladino, mago, patrulheiro e personagens carismáticos passam a ter papel fora da batalha sem obrigar um grupo a ter uma classe específica.


## 14. Sinais de percepção — notar primeiro, investigar depois (ideia de Rogério)

**Regra central explicitada por Rogério: evitar que os jogadores fiquem clicando Procurar a cada sala.** Não existe Procurar genérico por sala nem um catálogo de alvos ocultos que denuncie que há segredo. Um dos objetivos é evitar a situação em que o grupo entra num mapa e todos apertam Procurar/Observar repetidamente até aparecer um segredo. A proposta não transforma a aventura em um teste de reflexo. Ela acrescenta **acontecimentos narrativos contextuais**, independentes dos objetos que podem ser investigados voluntariamente. A surpresa nasce da cena, não de um botão que pisca anunciando “tesouro aqui”.

### 14.1 Dois fluxos que convivem

| Modalidade | Como começa | O que autoriza | Política |
|---|---|---|---|
| **Explorar voluntariamente** | Jogador seleciona um alvo **já conhecido ou narrativamente explicitado**, ex.: NPC acessível, porta explicitamente trancada, marca indicada por diálogo, inscrição visível ou objeto cuja inspeção foi legitimamente sugerida. | Perícias pertinentes; perguntas, negociação, investigação de indício já apresentado, desarme quando qualificado. | Uma tentativa por herói/alvo conforme seção 5; ações sociais uma por grupo. Não revela alvos ocultos e não ativa Procurar geral. |
| **Percebi algo!** | Um acontecimento discreto é emitido pela cena: pequeno som, cintilação, sombra, mudança visual suave, ou equivalente acessível. | Primeiro declarar que notou e confirmar *qual tipo de sinal ocorreu*; depois selecionar herói e rolar a perícia contextual. | Uma confirmação por jogador/evento; mais de um jogador pode perceber o mesmo sinal. Uma rolagem por herói/evento elegível, desduplicada. |

A exploração voluntária continua para ações **narrativamente legitimadas**: um personagem carismático pode Blefar com um guarda apresentado na história sem esperar sinal; um ladino pode examinar uma fechadura indicada pelo cenário ou NPC, mas não rolar Procurar em uma sala vazia para verificar se há baú secreto. Os segredos só entram no painel após indício percebido/contexto narrativo legítimo: um acontecimento confirmado, um NPC revela uma pista, uma inscrição explícita ou um objeto já identificado pela história. O modo reativo existe para oportunidades que **acontecem**: uma criatura se aproxima, o baú se mexe, um símbolo reage a uma presença, uma sombra passa. Nenhuma sequência arbitrária de cliques. Pista essencial tem fallback narrativo explícito; segredo opcional pode ficar desconhecido. Não é desbloqueio universal de todas as perícias.

### 14.2 Experiência concreta no jogo

1. Em uma cena elegível, **um sinal é emitido pelo sistema de história**. Ex.: ao descansar perto do bosque, ouve-se um estalo de galho. Na cripta, uma pequena cintilação passa sobre uma inscrição ou o baú parece mover a tampa. Pode ser um som discreto, uma oscilação visual suave ou breve mudança de luz. Nenhuma seta, círculo de seleção, label “Mímico”, mensagem de XP ou destaque permanente aponta para o segredo.
2. O botão **Percebi algo!** permanece visível na interface normal (atalho opcional, testado contra os existentes). O botão não muda de cor/habilitação exclusivamente quando existe evento, não revela pelo próprio estado a hora em que a resposta certa está disponível. Quando não há ocorrência elegível, resposta neutra de baixa prioridade “Nenhuma percepção pôde ser confirmada neste momento.” Não rolar dado, não abrir opções, não revelar se algum segredo oculto existe, não criar punição por toque acidental. Não transformar o botão numa sondagem de segredos; limitar toques repetidos e apresentação sem estado visual que sinalize a presença latente.
3. Dentro da janela do evento, o jogador toca no botão. O sistema registra declaração do observador (ainda não confirmou nada). Aparece o painel curto **O que você percebeu?**, com quatro alternativas reais, de natureza semelhante e ordem sorteada uma vez para aquele jogador/evento. Não mostra posição/mímico/ameaça/tipo de monstro/solução. Exemplo do acampamento:
   - Estalo de galho.
   - Um ruído metálico curto.
   - Goteira perto da tenda.
   - Um segundo som de vento nas folhas.

   A opção certa descreve **o próprio estímulo**, não a causa. Alternativas não devem ser ambíguas nem revelar o que se esconde atrás dele. Não chamar o correto de “um inimigo chegando” se era somente um galho quebrado. O botão pode ter sido apertado por curiosidade, mas a confirmação reduz esse tipo de spam sem tornar a brincadeira uma prova.
4. O jogador escolhe uma vez (ou usa a via acessível equivalente). Se corresponde ao sinal, mostrar “Você percebeu um estalo. Agora pode investigar.” Se não corresponde, feedback neutro: “Não confirmou esse acontecimento. A cena continua.” Não revelar a resposta quando a janela estiver aberta para outros. Não oferecer o mesmo quiz com respostas reorganizadas nem segunda chance automática naquele evento. Falha de identificação não gera dano, perda de rodada ou experiência. **Não confundir acertar a descrição com saber a causa.**
5. Só agora abrir **Explorar o sinal**; o evento declara quais perícias são pertinentes. No exemplo de descanso: Ouvir para distinguir origem/ritmo, Observar se houver algo visível após a equipe se posicionar; Procurar se a cena já permitir inspecionar a marca física. Escolher personagem elegível (cada participante no coop escolhe somente um personagem que controla; no hotseat, selecionar o herói responsável). Mostrar bônus da ficha, CD quando pertinente e a consequência possível.
6. Rolar 1d20 + total da perícia, seguindo seção 3, persistir o resultado antes da animação. Sucesso revela informação útil ou abre opção de reação narrativa: “Você identifica passos entre as árvores; pode avisar o grupo/observar o limite da fogueira.” Uma confirmação não garante sucesso na perícia; uma falha na perícia também não invalida o fato de que o galho estalou.
7. O sistema aplica apenas o efeito configurado e mostra registro por pessoa, quando autorizado. “Lirael notou o som, Milo identificou de onde veio.” A pista pode ser compartilhada pelo grupo se a cena permitir. Ninguém ganha XP por ouvir a confirmação, reconhecer o som ou acertar o teste. Se houver encontro opcional, somente vitória real daquele encontro dá XP/loot. Descoberta comum ao grupo ocorre uma vez, mesmo se vários heróis a identificarem.

**A exibição nunca exige que o jogador fique olhando fixamente para a tela.** O objetivo é recompensar atenção narrativa e escolhas do personagem, não habilidade motora ou velocidade de reação do usuário.

### 14.3 Tempo, acessibilidade e justiça

- **Janela generosa e configurável por evento**. Proposta inicial para teste (não tempo final): apresentação do sinal suave por 1–3 segundos ou som curto, seguida de janela de declaração de aproximadamente 20–30 segundos; confirmação/seleção/rolagem não é corrida: após declaração aceita, oferecer tempo suficiente próprio (ex. 30–60 segundos ou até a próxima transição autorizada). Ajustar em playtest e permitir modo sem pressão temporal. Janela inicia quando o evento se torna elegível e entregue à sessão, não antes do jogador receber a cena. Em narrativa single player/hotseat, promover a alternativa assíncrona “Investigar acontecimento recente” para quem estava lendo, pausou ou não viu o estímulo. Não descontar rodadas ou criar dano por tempo de reação.
- **Equivalências multissensoriais**: estalo de galho pode ser som + legenda discreta não intrusiva “Um estalo breve ao longe” + alternativa visual suave (pequenas ondas no cenário); cintilação luminosa pode ser um contorno/ícone sutil de mudança, cadência sonora opcional e descrição anunciada para leitor de tela. Detalhar apenas o estímulo e não a fonte escondida. Configuração de redução de movimento troca cintilação/pulso por mudança estável/textural/descritiva; não usar flashes rápidos de alto contraste, piscar intenso, cor exclusivamente ou volume súbito. Preferências de som desligado, modo sem animação, contraste alto e descrição assistiva tornam a informação equivalente. Não exigir som, distinguir cores, acuidade em um único pixel, mouse, toque rápido ou audição. Ações acessíveis devem funcionar via teclado/foco e leitor de tela. A descoberta oculta não vira ação pública de Procurar somente porque o recurso de acessibilidade está ligado; ele oferece percepção equivalente.
- O teste de 4 alternativas **não é um obstáculo rígido de acessibilidade**. Uma opção de preferências “Confirmação assistida” apresenta descrição acessível neutra e confirmação única “Confirmar que percebi” sem quiz que dependeria da modalidade sensorial. Janela ampliada ou sem limite, sem redução de XP, CD ou chance de descoberta. Isso é parte legítima da experiência, não licença escondida para repetir a ação. No modo normal, também oferecer desistir sem penalidade; pistas essenciais podem ser encontradas por diálogo/procurar voluntariamente ou após encontro obrigatório, mesmo para quem não percebeu o estímulo.
- Sem competição por milissegundos nem bônus para o primeiro clique. Dificuldade afeta a aventura e o teste de perícia real, não o tamanho da janela de UI. Um jogador com conexão lenta ou celular não perde direito de notar porque o outro jogou no desktop. Evitar sinais simultâneos indistinguíveis; primeiro checkpoint um sinal perceptível ativo por contexto, permitindo várias pessoas responderem ao mesmo evento. Não tocar sinais enquanto carregando cena, aba em background, vídeo não assistível ou controle bloqueado; esperar estado elegível ou oferecer alternativa acessível/reconexão. Não se apoiar em mudança de cor como única informação.

### 14.4 Exemplos que mudam a história

| Evento proposto | Estímulo e confirmação | Teste depois de confirmar | Efeito contextual e saída segura |
|---|---|---|---|
| `camp-branch-snap` | Acampamento à noite. Estalo de galho discreto, com representação visual/descritiva equivalente. Alternativas: galho/metal/água/vento. | Ouvir (SAB), opcionalmente Observar (SAB) se a fonte estiver visível; escolhido por herói. | Sucesso: perceber passos na borda da mata; opção narrativa “Avisar o grupo”, registrar `camp-approach-noticed` e usar a cena de preparação em vez de surpresa **somente** se definida. Falha/ignorar: a cena segue seu roteiro normal, sem punição injusta de PV ou emboscada obrigatória nova. **Acampar/descansar ainda é conteúdo proposto**; não implementar vigília, recuperação, surpresa tática ou perda de ação por ausência do usuário nesta primeira fase. |
| `crypt-inscription-glint` | Cintilação curta sobre uma inscrição antiga, descrita também como pequeno reflexo; alternativas: reflexo/poeira/barulho/sombra. Não indicar resposta da charada. | Observar para notar as marcas ou Procurar para investigar o nicho; Conhecimento/Identificar Magia se a etapa oferecer dica. | Sucesso: uma pista textual adicional sobre as doze marcas, flag `crypt-rune-hint` única. Se não percebeu, Celina revela a inscrição legitimamente quando necessário; só então a investigação voluntária fica disponível. O puzzle nunca se torna insolúvel. |
| `crypt-chest-stir` | Baú discreto na Cripta parece mexer-se, com rangido suave ou oscilação visual equivalente. Alternativas: rangido curto/corrente distante/vento na entrada/passo nas pedras. **Não mostrar olhos, dentes, etiqueta Mímico ou resultado antecipado.** | Ouvir/Observar conforme cue; depois Procurar no baú se a investigação voluntária estiver disponível. | Sucesso: “Há algo estranho no baú; ele não se comporta como os outros.” Revela opção de investigar/evitar, **não** entrega Mímico automaticamente. Ao tocar/arriscar, confirmação explícita pode conduzir ao encontro opcional `valdoria-ch04-mimic`; respeitar ficha e footprint 2×2, reward real só se vencer. Se não percebeu o sinal e o baú não foi indicado pela história, a descoberta permanece oculta, sem Procurar genérico. Se Celina ou outra evidência legítima revelar o nicho suspeito, a investigação voluntária passa a ser possível; evitar continua disponível. Não listar “Mímico” no painel antes da descoberta. Nenhum retcon do Capítulo 1. |
| `mine-metal-echo` | Ruído de metal ecoando na galeria; opção correta “metal”, distratores semelhantes não identificam fonte. | Ouvir para distinguir direção; Observar só onde há indicativo visual. | Sucesso: identificar deslocamento na galeria lateral, uma anotação sobre a ronda; negociação/rota principal existentes permanecem. Não revelar decisões ou prêmios de capítulos já concluídos. |

Esses eventos devem ser **roteirizados**, não efeitos aleatórios sem propósito. Cada ocorrência possui definição de estímulo, ação admissível, consequência e fallback. O diretor da cena pode agendar a ocorrência por marco narrativo (ex. chegada ao acampamento), não por cliques aleatórios nem a intervalos fixos obrigatórios. Em narrativa local/prosa, reproduzir/descrição do sinal de forma equivalente sem depender de mapa 3D. O primeiro protótipo pode ser um único evento em cena opt-in, sem combate e sem loot.

### 14.5 Máquina de estado e dados (local primeiro; servidor autoritativo depois)

A abordagem usa o mesmo cálculo de perícia, registro e efeitos da seção 7. Adiciona o estado de **ocorrência de sinal**, separado de um alvo voluntário. Não armazenar rolagens no React. Cada ocorrência tem identidade distinta e versão de conteúdo; ocorrência já concluída/expirada não reaparece por abrir o menu ou recarregar.

```ts
type PerceptionSignalSpec = {
  id: string; version: 1; chapterId: string; stageId: string;
  cue: { kind: "visual" | "sound" | "mixed"; presentationId: string; accessibleDescription: string };
  // opções e resposta correta ficam no catálogo autoritativo, não no DTO público do futuro coop
  confirmation: { options: { id: string; label: string }[]; correctOptionId: string; assistedModeAllowed: true };
  eligibleSkills: ExplorationSkill[];
  noticeWindowMs: number; answerWindowMs: number;
  targetId: string; onMissed: { next?: string; text: string };
};
type SignalOccurrence = {
  occurrenceId: string; signalId: string; specVersion: 1;
  stageId: string; issuedAt: number; noticeClosesAt: number;
  status: "scheduled" | "open" | "closed";
  seed: number; sharedEffectApplied?: boolean;
  observers: Record<string, ObserverSignalState>; // participantId estável
};
type ObserverSignalState = {
  status: "noticed" | "confirmed" | "not-confirmed" | "expired" | "resolved";
  noticedAt: number; answerClosesAt?: number;
  optionOrder?: string[]; selectedOptionId?: string;
  confirmedAt?: number; confirmationMethod?: "choice" | "assisted";
  actorId?: string; rollRef?: string;
  outcomeApplied?: boolean;
};
// Save V1 aditivo: exploration.signals?: Record<occurrenceId, SignalOccurrence>
```

Estado de ocorrência: `scheduled → open → closed`. Estado do observador é independente: `not-seen → noticed → confirmed / not-confirmed / expired → resolved` (apenas confirmado pode rolar). Se a confirmação foi aceita na janela, permitir concluir a rolagem enquanto a cena/decisão continuar elegível; não invalidar a tentativa porque o primeiro jogador rolou. Persistir imediatamente declaração, ordem das opções (seed por occurrence+participant), resposta/expiração e rolagem. Para um novo sinal deliberado, gerar novo occurrenceId definido pelo diretor e manter applyEffect idempotente; jamais emitir de novo pela UI para farmar.

Funções puras do piloto local propostas: `emitPerceptionSignal(save, signalId, sceneClock)`, `reportNoticed(save,{occurrenceId, participantId})`, `confirmPerception(save,{occurrenceId, optionId, participantId})`, `confirmPerceptionAssisted(save,{occurrenceId, participantId})`, `resolvePerceptionSkill(save,{occurrenceId, actorId, skillId, participantId})`, `closeExpiredSignals(save, sceneClock)`. Cada resolve valida contexto/versão, fase, elegibilidade, estado, identidade do herói, uma tentativa e efeito. `resolvePerceptionSkill` reutiliza `resolveExplorationCheck` pelo targetId e chave occurrence/actor adequada; se o alvo voluntário e reativo apontarem ao **mesmo segredo**, desduplicar o efeito por targetId+eventId (não descobrir duas vezes); o teste não pode contornar uma tentativa já feita por aquele herói no mesmo alvo. A solução persistida de uma charada ou encontro jamais se repete via sinal. Não usar timestamp do clique como seed de dado. Falha e expiração não concedem recompensa.

**Futuro coop, sem backend nesta entrega:**
- Servidor/diretor autoritativo emite sinal por contexto da sessão, com occurrenceId opaco estável, specVersion, issuedAt/noticeClosesAt e cue/descrição da própria observação. O DTO público **não** envia correctOptionId, efeito secreto, lista de inimigos, alvo escondido ou resposta. O renderer apenas apresenta cue autorizado. Quando um participante declara ter notado, o servidor entrega ordem de quatro alternativas para **aquele** participante, vinculada a occurrenceId/participant. Não enviar solução no payload comum, URL, atributo DOM, logs de cliente, replay do websocket ou estado hidratado. O cliente local offline pode inspecionar o código; não prometer anti-cheat criptográfico ali.
- A confirmação valida occurrenceId ainda vigente/contexto, identidade autenticada do participante, autorização e modo de acessibilidade, estado noticed, optionId permitido pelo catálogo daquela ocorrência, janela/versão, idempotency key e revisão. Acessibilidade é escolha legítima do participante, não um bypass secreto. A operação resolve no servidor; o cliente não informa se acertou. O servidor só retorna confirmação ou feedback neutro **privado a quem tentou**. Não revelar solução ou acerto de outro antes de encerrar a janela. Fica permitido conversar entre jogadores naturalmente, não é vigilância social. Ao final, o resultado da perícia/efeito pode ser compartilhado se a configuração da cena permitir; mensagem do grupo não repete prêmio.
- Cada observador elegível tem registro próprio. Alice e Bob podem apertar “Percebi algo!” e ambos receber o problema/ordem individual; acerto de Alice não consome resposta de Bob. O comando de rolagem exige actorId controlado pelo participante e skill do alvo; o participante seleciona um ator por ocorrência, sem controlar herói de outro. Se dois jogadores agem sobre mesma descoberta, persistir tentativas independentes permitidas e aplicar **efeito compartilhado uma vez** transacionalmente no ledger. Não duplicar combate (um encounterId, uma transição coletiva) nem XP/loot.
- Expiração/reconexão: timestamps e duração são do relógio do servidor; o cliente exibe tempo aproximado e não decide validade. Marcar entrega/ack confiável, considerar atraso legítimo/grace period, persistir status e order para rejoin. Cliente que reconecta dentro da janela retoma o mesmo prompt; se estava desconectado/carregando, oferecer descrição acessível de acontecimento recente ou rota de exploração voluntária, nunca retirar pista essencial, aplicar dano ou punir por dispositivo. Não estender infinitamente por spam; orçamento temporal por ocorrência, exceção configurável de acessibilidade/latência. Comando duplicado por retry de rede devolve resultado anterior, não muda dado/CD/ordem; desduplicar pelo par sessão+ocorrência+participante+ação e idempotency key. Rate limit leve de cliques sem evento (ex. 1 a cada 1–2 s, não cooldown punitivo de descoberta) e ignorar requisições duplicadas; requisição forjada para outro ID/ator não revela envelope.
- Em hotseat, a unidade de observação é a pessoa que controla os heróis (uma confirmação por pessoa/evento, depois escolher um herói elegível), não seis quizzes automáticos por party. Se há várias pessoas compartilhando o computador, registrar participantes apenas quando o sistema realmente tiver identidade de jogador; sem elas, agir como um jogador local, sem fingir autoria individual. No futuro coop, as identidades são explícitas e validadas.
- Não armazenar telemetria de atenção pessoal, volume do sistema, posição física do usuário ou velocidade de reação como perfil. Os timestamps são necessários somente para resolução, auditoria de sessão e reconexão. Expirar/limitar histórico técnico onde não for necessário ao diário.

### 14.6 Testes e fases adicionais

| Teste | Critério |
|---|---|
| Cue visual/sonoro e alternativa | Reproduzir os sinais galho/cintilação sem spoiler; som desativado, cor indiferenciável, redução de movimento, leitor de tela e teclado conseguem perceber/confirmar evento equivalentemente. Sem flashes agressivos; descrição orienta o estímulo, não entrega a fonte. |
| Declaração sem sinal e spam | 20 cliques fora da janela não geram rolagem, resposta ou XP; dentro da janela apenas uma declaração/confirm por participante; opção errada não reabre menu e não divulga solução. |
| Quiz estável | Quatro alternativas coerentes, uma correta, ordem persistida por jogador/evento e não sorteada novamente no refresh. Modo assistido confirma sem quiz e sem punição; botão manual continua sem reveal. |
| Multiobservadores | Alice e Bob conseguem notar/confirmar independentemente; Alice não marca herói de Bob. Resposta de Alice não revela a correta antes da confirmação dos demais. Ambos podem escolher perícia real; efeito compartilhado só uma vez. |
| Tempo, rede, reconexão | Evento aberto com janela generosa; atraso razoável/reconnect mantém contexto ou oferece fallback sem perda de pista. Evento expirado não é replayado nem dá penalidade. Client clock manipulado não altera window do servidor no coop. |
| Perícia | Confirmação sozinha não gera d20 ou descoberta; escolher ator/perícia contextual calcula bônus real/CD, persistência e resultado. Refresh/double click/retry não rerrolam; trocar perícia não consome outra tentativa. |
| Efeito real | Galho: flag de aproximação/aviso; cintilação: dica de inscrição única; Mímico: pista sobre baú, não loot automático. Erro/ignorar não bloqueia história, não força luta obrigatória, não retcon Cap1. |
| Integração Explorar | Ações sociais e investigação de indício legítimo continuam utilizáveis sem sinal; Procurar genérico por sala não existe. UI vazia não revela presença/ausência de segredo antes de desbloqueio. Descoberta voluntária legitimamente desbloqueada+reativa desduplicada; sem prêmio duplicado por múltiplas percepções. |
| UI | Desktop/mobile (390 px), cue visível/descritivo, área clicável/foco adequado, leitura sem correr, botão Percebi sempre coerente no estado narrativo. Teste real pela cena do usuário, não apenas unit tests. |

**Fase A+ (após fundamentos de Explorar):** implementar um sinal opcional local, exemplo cintilação/estalo em cena não destrutiva e sem combate, 4 alternativas/assistido, ledger e teste de perícia; validar usabilidade sem transformar jogo em minigame de reflexos. **Fase C:** integrar armadilhas, Mímico e acampamento quando seus sistemas existirem; não modificar save antigo nem inventar combate. **Fase D:** servidor autoritativo, multiobservadores idempotentes com reconexão/latência. Comportamento de vila/acampamento e reação em combate permanecem tarefas separadas. O botão Percebi não substitui Explorar em contexto legitimamente conhecido e nunca é requisito para progredir por toda a campanha. Segredo oculto fica inacessível a Procurar genérico até indício real.
