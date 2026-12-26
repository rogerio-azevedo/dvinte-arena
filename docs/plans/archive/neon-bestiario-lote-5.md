# Antigravity IDE · Gemini Neon Extra High — novo lote do Bestiário de Valdória

**Arquivado em 26/12/2026 — Concluído no recorte de Bugbear, Ettercap, Troll e Minotauro, commit 57c9f1c (ancestral da main d39604d); GLBs, catálogo e testes incorporados.** O restante é histórico da execução.

Execute este trabalho no projeto DVinte (`~/Projetos/dvinte/dvinte`). Este é um briefing para produzir e integrar **quatro novas miniaturas**, não um pedido para redesenhar capítulos. Apesar do nome do arquivo, não substitua o lote anterior (Vigília, Lobo Atroz e Predadora); use uma branch nova, por exemplo `feat/neon-bestiario-expansao-valdoria`.

## Seleção de fichas

As entradas abaixo já existem no SRD importado em `lib/data/srd/srd-monsters.json`. Confirme os IDs resolvidos com o catálogo da versão em uso e verifique que não existe token dedicado no `origin/main` mais recente. As relações com capítulos são **opções temáticas futuras**, não encontros ou elencos canônicos do plano.

| Modelo | Ficha existente / porte | Direção visual e golpe |
| --- | --- | --- |
| Bugbear mercenário | Bugbear (`bugbear`), Médio 1×1 | Alternativa temática para a ponte (cap. 5). Humanoide peludo, robusto, armadura de couro, maça-estrela e escudo leve de madeira. O ataque principal deve usar a maça; dardo só se a ficha executável já oferecer esse perfil no fluxo, com lançamento/cue suportados. |
| Ettercap das teias | Ettercap (`ettercap`), Médio 1×1 | Reserva para a floresta (cap. 6). Postura e silhueta de aberrante aracnídeo, sem confundir com a Aranha Média ou a Predadora. Mordida/quelíceras como principal e garras se reconhecidas pela ficha executável. Não acrescentar veneno, escalada ou teia ao jogo. |
| Troll das ruínas | Troll (`troll`), Grande 2×2 | Reserva para a torre/ruínas (cap. 8). Braços longos, costas arqueadas, mãos grandes; reconhecível mesmo sem cor, e distinto do Ogro Racha-Pedra. Garras em arco com contato inequívoco; não simular regeneração inexistente. |
| Minotauro da passagem | Minotaur (`minotaur`), Grande 2×2 | Reserva de encontros tardios, sem substituir guardiões ou chefes dos caps. 11–12. Cabeça bovina, chifres e machado grande com golpe efetivo. Chifrada opcional só como gesto adicional se a ficha executável já reconhecer o perfil. |

## Produção e integração

- Compare `docs/plans/valedoria-capitulos-04-12.md` e o catálogo vivo (`lib/minis/monster-tokens.ts`, GLBs públicos, mais o leitor de fichas). O plano narrativo pode estar apenas no checkout principal: use-o só em leitura, sem copiá-lo ao checkpoint.
- Crie geometria, acessórios e movimentos reconhecíveis no estilo low-poly de KayKit Adventurers / Character Animations. Utilize somente fontes autorais ou licenciadas, anote os créditos e a versão/licença dos materiais realmente reutilizados. Não faça apenas troca de cor de modelos existentes. GLB autocontido, orientado conforme o catálogo, sem gore.
- Cada token deve ter pelo menos Idle, Walk/Move, Attack, Hit e Death. Movimento de marcha sem translação acumulada; avanço local do golpe retorna ao ponto original. Calibre escala aparente e chassis conforme o porte vigente, base no chão e animações sem ultrapassar o entorno indevidamente. Mantenha cues de impacto medidos no clipe e sockets de projétil apenas quando já suportados e efetivamente testados.
- Registre os GLBs, nomes, IDs canônicos sem duplicata, clipes/cues e fontes/manifests/sha256 seguindo o catálogo. Não crie fichas, não migre saves e não modifique ND, atributos, alcance, colisão, encontros, lobby nem regras. Se uma ficha tiver efeitos além da implementação, declare a limitação com clareza.
- Teste a troca direta entre modelos no Bestiário, movimento, ataque, Hit/Death, cue, escala/footprint e carregamento independente do GLB. Confira assinaturas/animações com GLTFLoader/AnimationMixer, faça prévia real WebGL e comparativo sem crops nem bonecos-placeholder. Rode suite Vitest, TypeScript, lint relevante, build normal do projeto e smoke da aplicação. Relate o que ficou sem validação.

## Isolamento e checkpoint

1. Verifique o remoto e use uma **worktree nova de latest `origin/main`**. Não limpe, faça stash, altere ou troque de branch no checkout principal que tem trabalho de outras pessoas.
2. Após QA verde, faça commit(s) focados no lote. Dê SHA da base e do checkpoint, resultados, links/artefatos e mídia da prévia.
3. A publicação é permitida somente com autorização vigente e depois de QA: release exclusivamente normal **fast-forward**, worktree limpa, escopo conferido, sem force, sem configuração/DB e sem sobrescrever trabalho de terceiros. Se a base mudar, reavalie conflitos e revalide em worktree isolada; se o conflito alterar comportamento, pare e reporte. Depois confirme Vercel verde, catálogo no domínio canônico e sha256 dos GLBs publicados.
