# Modo História — runtime do companheiro animal (26/12/2026)

Base integrada `e10df77` + Neon `b0be9e1` (cherry-pick `e2db533`) e revisão desta worktree. Nenhum dado real, ficha global, regra de progressão ou publicação foi alterado.

## Contrato e revisão

- Só permite companheiro animal ativo e vivo de ficha global `character` do dono autenticado, sob flag/allowlist existente; não consulta GM hero, não confia em record/owner fornecidos pelo cliente coop. A origem do clone UUID online é registrada a partir de create/accept autenticado; saves antigos recuperam a origem pelo evento autoritativo, fora de combate ativo. Solo copia a ficha de conta e recebe fonte autorizada pelo endpoint dedicado. Resolve API antes de iniciar se snapshot faltou (evita corrida de hidratação).
- Animal independente: ID estável no save, posicionamento legal perto do dono evitando monstros/obstáculos, GLB, iniciativa, turno, ataques/veneno/ordens e CA/PV próprios. Controle do dono em Solo/Coop e ACL de ordem; visão e acampamento incluem a unidade sem tratá-la como herói. Se não há posição elegível, não sobrepõe outra unidade.
- Cópia inicial mantém PV, dano não letal, dano de atributo e condições relevantes da fonte; não restaura PV gratuitamente como Arena Sandbox. Dados privados (notes, allowedGearNotes, sourceRef, IDs e notas da auditoria) não saem no snapshot; preserva somente override mecânico de PV históricos autorizado. Projeção coop omite origem global e checkpoint de companion e limita companheiros ao grupo em campo.
- Vitais capturados durante/enfim de combate, checkpoint guarda estado anterior para retry (rebobina tentativa fracassada, não é uma ressurreição em jornada posterior); saves antigos em combate ativo não recebem unidade nova no meio do turno. Mortos não entram em próximo encontro ou replay após vitória. Encerrar capítulo não representa descanso explícito de 8h: não concede cura grátis; helper de descanso natural existente tem teste de cura por DV, condição, morto não ressuscita. Não altera recuperação nem regras de heróis.
- Companheiro não consome slot de herói, não recebe XP/loot e não grava na ficha global. Clone profundo do grimório e P1A preservados; única resolução de merge foi manter `structuredClone` do import oficial, sem limitar a ficha oficial válida às classes de piloto (Druida está fora da lista de geração de piloto).

## Gates verificados

- 36/36 testes focais em 7 suítes (companheiro puro, storage/jornada/acampamento, regra coop, UI).
- 3/3 integrações PostgreSQL descartável (`story-companions-db.test.ts`, migrations oficiais): isolamento endpoint/ACL, origem e snapshot coop, morte/legado/retry. Primeira execução em banco auxiliar sem schema falhou na fixture; aplicadas migrations e reexecutada com sucesso.
- Regressão integral: 2.663 testes aprovados, 66 skipped (351 suites aprovadas, 27 skipped), com gates focais novamente após últimos ajustes defensivos.
- Browser Chrome real `scripts/story-companion-browser-e2e.mjs`, duas contas sintéticas, 1280×900/390×900, Next 3485, PostgreSQL 56478 descartável. Conta A Druid8 através da API de personagem e Fleshraker pela API oficial; conta B não consulta ficha/companion alheios (403).
- **Solo:** /campaign → Nova aventura → Usar só meus personagens → Prólogo → Capítulo 1. Dino no tabuleiro, arquivo `fleshraker-dino.glb` HTTP 200, canvas WebGL, iniciativa própria, ficha tática/ordens, turno encerrado pelo botão real de seu dono. Reload pela lista de saves mantém ID. Repetição verificou 3D real. Ataque Solo no motor é coberto pelos focais; o harness browser não confirmou clique de ataque Solo.
- **Coop:** interface História Cooperativa cria aventura com a ficha global Druida, convidado gera herói, convite/aprovação/aceite/formação real. Dois heróis, mais um Dino. Dino recebe iniciativa, turno e ataque natural legal enviado pelo comando HTTP autenticado do dono (outro usuário recebe 404). Ataque/retomada sem forçar estado no DB, canvas e GLB real desktop/mobile. Reload preserva ID. Sem overflow, sem pageerrors. Hash do character, characterProgress e heroCompanion oficial byte-a-byte idêntico antes/depois de Solo e Coop; nenhum progresso da História vaza para a conta.
- Acampamento/jornada e persistência/derrota/retry/óbito/descanso são gates focais e integração DB; não percorremos todos os capítulos por browser nem usamos ficha do Jardel.

Reprodução local: migrations oficiais em banco descartável loopback, Next com `ANIMAL_COMPANIONS_ENABLED=true` e sem alteração de allowlist de produção.

```sh
export DATABASE_URL=postgresql://lobbyqa@127.0.0.1:56478/lobbyqa
export BETTER_AUTH_URL=http://127.0.0.1:3485
NODE_PATH=/caminho/node_modules CHROMIUM=/caminho/chrome QA=/tmp/qa-local node --import tsx scripts/story-companion-browser-e2e.mjs
```
