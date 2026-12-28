# SRD 3.5 — dois buffs pessoais sem novo subsistema

Base `9949060a` (origin/main local); implementação candidata, não publicação. Fonte mecânica: compêndio SRD 3.5 pinado `c7f30a0ce11a579f75456746f278a4c75f67b4c1`, `spells/spells-d-e.md#expeditious-retreat` e `spells/spells-f-g.md#false-life`. Dados sintéticos; sem ficha real ou conta.

| Magia | Regras e execução |
| --- | --- |
| Recuo Acelerado (`expeditious-retreat`) | Bardo/Feiticeiro/Mago C1, padrão, pessoal, V/S, sem RM/TR. +30 pés de melhoria no deslocamento terrestre por 1 min/NC, não soma com Passos Longos, equipamento ou melhoria concorrente; salto deriva do deslocamento terrestre efetivo. Não modifica capacidade de voo ou escalada natural. |
| Vitalidade Ilusória (`false-life`) | Mago/Feiticeiro C2, Assassino C3, padrão, pessoal, V/S/material sem preço específico, sem RM/TR. 1d10 + NC (máx. +10), 1 hora/NC ou até consumir a reserva; não cura PV reais. Uma reserva por fonte, recast retém maior saldo pelo contrato canônico, fontes distintas independentes e consumo mais antigo primeiro. Remove efeito próprio ao descarregar. |

Ambas reutilizam `SPELL_EFFECTS` → `getLegalActions` → `applyAction`, preparação/ocorrência exata ou slot espontâneo apropriado, `ActiveEffect` e relógio canônico. Catálogo agora **Parcial**, não Automático; 616 verbetes, 61 automáticos, 58 parciais, 497 consulta; não expandimos pré-buff arcano de exploração nem MCP. `supportedModes` reflete ingresso de combate compartilhado, não homologação E2E. A fonte do importador, shards, subset, index e hash do manifesto foram reconciliados apenas para esses IDs. Fonte pinada não disponível no cache desta worktree, portanto reimportação integral não executada.

## Evidência de QA
- Testes sintéticos de motor: ação legal e débito do segundo preparo exato, bônus terrestre vs melhoria anterior, salto +8 no cenário +20 líquido, voo e capacidade natural de escalada iguais; slot espontâneo de Feiticeiro e Bardo, False Life não aparece para Bardo. Assassino listado com C3, sem build sintético completo da classe de prestígio nesta fatia.
- False Life: NC13 com teto 10, NC5 com d10=10 (15 PV), recast inferior mantém 15; após consumir 10, recast superior d10=9 produz 14 (não soma), PV real preservado. Outra origem (Ajuda) independente; consumo e descarga removem só o efeito próprio.
- HeroVitals real (funções de jogo, sem PostgreSQL): JSON do estado, hidratação de nova instância reproduz preparo gasto e pool após dano; relógio de jogo expira Recuo em 13min e Vitalidade em 13h, não restaura slot ou PV real. Teste não equivale à transição de cenário efetiva em navegador/banco.
- 84 testes focais únicos (69 nas cinco suites de runtime/coortes + 15 catálogo/ingress), lint focal limpo, TypeScript focal sem emissão aprovado, diff-check CRLF limpo. Nenhuma suíte pesada, PG, app build ou publicação.

Pendências explícitas: homologar navegador desktop/mobile em Arena/História/Mesa, round-trip PG e jornada real; dispensa de Recuo/antimagia e interação de orçamento de escalada/natação/formas especiais precisam auditoria completa. A capacidade base de escalada e voo não é aumentada pelo efeito, mas o host utiliza orçamento terrestre no custo de certas ações de terreno. Não prometer pré-buff exploratório via MCP nem cobertura integral de AMF.
