# QA integrado — primeiros hosts definitivos das mecânicas
Candidato de produto: `2358fc80` (base publicada `d383dd0e`). Preserva ancestry de `d616bb95` (Story Dino), `32e10990` (Arena PvE Sandbox arremesso/retorno), `91c6c1ca` (Remover Paralisia P3) e `155dc7df` (Baltazar Glaive P3). Conflitos limitados à união das duas chaves host-only no denylist e união de imports privados P3; ambos contratos preservados. Glaive integra sem conflito; sua pausa top-level não amplia arremesso.

## Gate
- Full Vitest **4.180 testes em 527 suítes**, 199 testes/84 suítes condicionais skip, `--testTimeout 15000 --maxWorkers=4`. Focais integrados **74/74** após ajuste exclusivo de uma asserção de teste Story (optional chain + non-null lint); TypeScript integral/typegen, ESLint 0 erros/32 avisos legados e Next build aprovados. Nenhum código de produto alterado após full; mudanças subsequentes só asserção/harness/docs e lint focal aprovado.
- PostgreSQL descartável loopback **44/44 hashes e timestamps exatos** desde zero; Story companions **3/3**, Arena V12 **1/1** (ACL, CAS/retry, retorno frustrado após movimento+picking, vitória real e próxima etapa), Mesa Remover Paralisia **1/1** (alvos, slot C2, dono, replay, isolamento). Os dois casos Glaive browser também usam banco PG efêmero 44. Nenhuma alteração no journal/SQL em relação à produção.
- **Chrome 8/8 no mesmo Next production bundle local (Next START)**, desktop 1280 e mobile 390, dois logins sintéticos por cenário:
  - História coop Dino: clique Atacar/Cauda real, Bote -> Derrubar P3 dono, manual desktop e timeout mobile, reload/recibo único/ACL, sem ativar agarrar/veneno/rake.
  - Arena online PvE Sandbox: lobby genuíno e ficha clonada de campanha + conta global, Arremessar real + retorno antes do próximo turno próprio desktop, queda e recolhimento explícito mobile, recibo owner-only/reload e fichas externas intactas.
  - Mesa GM Remover Paralisia: dois alvos explícitos, C2 exato, exclusão do terceiro, P3 do titular manual desktop/timeout mobile e reload, sem alteração de ficha global.
  - PvP Baltazar: levantar suspende, AoO humano Glaive e AoO NPC automático, duas resistências P3 do dono, reload, levantar uma única vez, sem novos custos/ficha global.
- No primeiro Story browser a fixture local omitiu `ANIMAL_COMPANIONS_ENABLED=true` e a API retornou 503 correto; apenas env sintético ajustado. Segunda execução Story e Arena desktop passaram, mobile de cada um recebeu 429 do rate limit legítimo de signup/login. Aguardamos a janela enquanto Mesa rodava e executamos os casos mobile em fixtures/DB de QA independentes; 2/2 de cada host aprovados sem desligar ou modificar o controle de autenticação, nem alterar produto. Harness Story/Glaive admite uma viewport por fixture para repetir um caso isolado; os dois Glaive passaram em independentes. Todos os serviços PG/Next efêmeros encerrados.

## Limites honestos
- Dino P1A só primeiro Derrubar certificado em Story com P3; não promove agarrar, pin, rake ou veneno em História. Outras frentes são distintas.
- Arremesso/Retorno apenas novas Arenas cooperativas PvE/Sandbox, ausência de DDL e nenhum inventário persistente externo alterado; PvP/legado/História/Mesa seguem fora. Matriz 30 propriedades em [weapon-host-expansion-2912](weapon-host-expansion-2912.md).
- Remover Paralisia comprovado para segundos testes oficiais individualizados, não todos os efeitos mentais ou todos os hosts.
- Glaive P3 cobre reações top-level certificadas e continuações, não estende recortes ainda não homologados (varinhas/UMD ou essência em outras ações não cobertas).
- Spell Storing permanece publicado OFF; nenhuma alteração de flags, migrations ou dados reais. GO técnico apenas para pacote de código integrado e decisão separada de publicação.
