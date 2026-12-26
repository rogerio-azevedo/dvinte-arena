# Forja — distribuição automática de atributos

**Arquivado em 26/12/2026 — Concluído e publicado em 6b7e096; QA desktop/mobile e Ready documentados no plano.** O restante é histórico da execução.

**Status:** CONCLUÍDO E PUBLICADO em produção em 25/12/2026 às 13h44 (Cuiabá), commit `6b7e096`, deploy Vercel `jr8xrli7v` Ready. QA desktop/mobile e smoke de entrega pública confirmados.

## Diagnóstico
Na etapa 3 da Forja (`components/character-creator/AbilityStep.tsx`), o botão "Usar matriz 16–8 (Ladino)" já chama `smartScoresForClass(classId, pointBuyBudget)` de `lib/game/archetypes.ts`. A matriz era genérica ordenada por prioridades de classe, o rótulo não comunicava que distribuía automaticamente e classes sem prioridade explícita caíam em fallback de guerreiro.

## Implementação concluída
- **UX da etapa 3 (`components/character-creator/AbilityStep.tsx`):**
  - Rótulo substituído para **Distribuir pontos automaticamente**, com destaque visual junto ao seletor de campanha (`15/22/25/28/32 pts`), `title` acessível e `aria-describedby` apontando para o texto explicativo com a classe selecionada e orçamento disponível (*"sugestão para sua classe (...), respeitando os N pontos disponíveis; você pode editar depois"*).
  - Ajuste de tipografia interna (`text-[13px] font-semibold` no `<span>` interno) para contornar `button { font: inherit; }` global sem alterar `globals.css`, garantindo linha única em `390px` (`290×36px`) e desktop (`262×36px`).
  - Aplicação somente em clique explícito, feedback de confirmação com saldo `0` + indicador `✓ Pronto`, edição livre posterior (`−`/`+`/`⇄`), bônus de nível (4/8/12/16/20) independentes e aba **Rolagem 4d6** inalterada.
- **Motor canônico reutilizado (`lib/game/archetypes.ts`):**
  - Reaproveitamento de `smartScoresForClass` e `pointBuyTotal` canônica, adicionando `resolveClassAbilityProfile` e `autoDistributeForClass` (sem criar segundo motor nem duplicar botão).
  - Perfis determinísticos orientados por classe (`focused`, `frontline`, `versatile`) cobrindo todas as **13 classes selecionáveis** em `CLASSES` (11 core + `warlock`/Bruxo + `binder`/Pactuante), com `CLASS_ROLE_META`, `RECOMMENDED_FEATS_BY_CLASS` e `RECOMMENDED_SKILLS_BY_CLASS` atualizados e derivação automática por metadados reais da `ClassDef`.
  - Fallback explícito e equilibrado (`balanced-fallback`, soma exata em `15/22/25/28/32`, variação máxima de 2 pontos, nunca prioriza `FOR` como Guerreiro) com texto honesto informando que não há perfil específico para a classe.
  - Caso de referência **Callie Pé-Leve (Halfling Ladina 3, 32 pts)**: base `FOR 10, DES 18, CON 14, INT 14, SAB 10, CAR 8` (= 32), projeção racial `FOR 8, DES 20`; `Acuidade com Arma` recomendada e elegível na etapa 4 sem auto-adição na etapa 3.
  - Gerador legado com seed (`lib/game/generate-character.ts`) mantido intacto.

## Validação executada (25/12/2026)
- `eslint` (6 arquivos alterados): 0 erros/avisos.
- `next typegen && tsc --noEmit`: 0 erros.
- `vitest run` (5 suites: `archetypes.test.ts`, `generate-character.test.ts`, `CharacterWizard.test.tsx`, `CampaignClient.test.tsx`, `CoopHeroSelection.test.tsx`): **41/41 testes passando**.
- `npm run build` (Next.js 16.5.3 Turbopack): compilado com sucesso (54/54 páginas).
- QA visual/funcional em Chromium headless contra a build local (`http://localhost:3099`, entrada pública `/campaign` → `+ Criar herói no wizard`, mesmo `CharacterWizard`/`AbilityStep`):
  - Desktop `1440×900` (`scrollWidth: 1440`, botão `262×36px`) e Mobile `390×844` (`scrollWidth: 390`, botão `290×36px`, zero overflow, 0 erros de console/página).
  - Validados: Callie Pé-Leve (Halfling Ladina 3, 32 pts), edição manual + reaplicação, aba 4d6 preservada, `Acuidade com Arma` recomendada na etapa 4, Bruxo (32 pts → `CAR 18, DES 14, CON 14, FOR 8`) e Druida (32 pts → `SAB 18, CON 14, DES 14`).
- **Publicação verificada:**
  - Bundle público da rota `/campaign` conferido com 34/34 scripts HTTP 200 e novo rótulo; Vercel Ready no SHA correto. O smoke autenticado direto de `/characters/new` permanece não realizado, por indisponibilidade da IDE/sessão; o mesmo wizard foi validado integralmente em QA local.
  - Revalidação Buddy: typegen/TS e ESLint OK; 245 suites aprovadas na execução global, 12 reexecutadas com 2 workers por timeout de carga, 214/214 testes OK; build 54/54.
