# Ajuste da matilha da Caravana

O gerador anterior maximizava o preenchimento do orçamento antes da quantidade de lobos. Em configurações específicas isso gerava menos inimigos na dificuldade seguinte, embora seu ND fosse superior. O novo gerador, exclusivamente de `wolves-caravan-ch01`, busca matilha próxima à quantidade de heróis (Heroico +1, Pesadelo +2), sem exceder 6 spawns, 2× participantes ou orçamento. Prefere Alfa único de ND superior aos companheiros quando cabe no orçamento; admite um companheiro a menos para compor a liderança. Se 90% do orçamento couber, prefere companheiros mais próximos do Alfa, sem tornar os capangas todos fracos para maximizar o líder. O resultado de cada dificuldade funciona como piso de quantidade e potência modelada para a próxima; não garante dificuldade percebida ou vitória. ND continua estimativa autoral. Todos os lobos ocupam 1×1. Para um herói de nível 1 nas dificuldades menores, não cria Alfa artificialmente.

`miniId: "lobo-alfa"` distingue a aparência apenas quando o plano novo possui efetivamente um Alfa. A ficha mantém `templateId: "wolf"`; o artefato visual vem de outra branch (não publicado isoladamente). Planos antigos são aceitos sem esse campo, não se recalculam nem se renomeiam no retry. Quando o save antigo nem contém configurações, sua rota legada e recompensas não mudam. Nenhuma alteração nas outras estratégias, no motor ou nos saves efetivos.

## Matriz de quantidade (antes → depois)

Ordem Explorador / Aventureiro / Heroico / Pesadelo. Fichas sintéticas de igual nível.

| Nível | Heróis | Antes | Depois |
|---|---:|---|---|
| 1 | 1 | 1/1/1/1 | 1/1/2/2 |
| 1 | 2 | 2/2/3/2 | 2/2/3/4 |
| 1 | 4 | 2/2/3/3 | 2/3/4/6 |
| 1 | 6 | 2/3/5/5 | 3/5/6/6 |
| 4 | 1 | 1/1/2/1 | 1/1/2/2 |
| 4 | 2 | 2/2/3/2 | 2/2/3/4 |
| 4 | 4 | 3/3/4/3 | 4/4/5/6 |
| 4 | 6 | 5/5/5/5 | 6/6/6/6 |
| 10 | 1 | 2/1/2/1 | 1/1/2/2 |
| 10 | 2 | 3/2/4/2 | 2/2/3/4 |
| 10 | 4 | 4/3/6/3 | 4/4/5/6 |
| 10 | 6 | 6/5/6/5 | 6/6/6/6 |

Quatro heróis Nv4: Explorador Alfa ND2 + ND1 + dois ND½ (3,41 de 3,68); Aventureiro Alfa ND3 + ND2 + dois ND1 (5,41 de 5,66); Heroico Alfa ND3 + quatro ND2 (7,66 de 7,92); Pesadelo Alfa ND4 + dois ND3 + três ND2 (11,07 de 11,31). No Lv1 com quatro heróis, Explorador suporta somente dois famintos; Aventureiro usa Alfa ND1 + dois famintos. O orçamento limita naturalmente a densidade.

Verificações automatizadas: 64 combinações (Nv1/4/10/20 × 1/2/4/6 × 4 modos), gasto monotônico, quantidade monotônica, spawn/footprint, Alfa único e superior, configuração e seed determinísticos, planos antigos permanecem exatamente iguais após recarregar/repetir e rejeição de Alfa duplicado ou fora do encontro. A luta de Nv10 Pesadelo percorre ações e IA reais. Esta mudança não altera poderes de ataque, alcance, HP ou tamanho da ficha canônica.
