# Hotfix: Anyspell Maior e Metamorfose (Ramza)

## Escopo implementado
- Metamorfose é arcana de mago/feiticeiro, círculo 4; fonte arcana válida via grimório/pergaminho em Anyspell Maior (slot original de domínio 6). Anyspell comum (slot 3) não admite círculo 4.
- A interface de Arena oferece a transformação mediante ação legal da entrada preparada exata; o motor valida fonte, forma e nível de conjurador, consome a ação padrão e o slot de domínio original uma vez, inclusive em falha arcana. Preparar não consome o pergaminho.
- A forma Troll das Cavernas existente no catálogo local (MM III, pp. 177–178, segundo o próprio catálogo), 9 DV, Grande, FOR 29, armadura natural +11, usa os ataques naturais da forma e a duração de 1 min/NC. A fonte arcana usa o NC divino do conjurador, não o NC do pergaminho. A transformação não concede cura acelerada, regeneração, sentidos especiais ou poderes sobrenaturais da forma.
- O overlay existente implementa os ataques básicos e agarrar aprimorado; outras capacidades extraordinárias catalogadas do troll (dazing blow, rend, pounce/rake) ainda não são automatizadas pelo overlay. Não inventar efeitos.
- A rota de transformação permite conjuração segura; conjurador ameaçado, agarrado ou impedido não recebe atalho gratuito. Conjuração defensiva/AoO e seleção geral de alvos/formas exigem complementos posteriores. O compêndio geral mantém classificação de referência (não significa que todo uso de Polymorph esteja automatizado).

## Validação
- Fixtures sintéticas de compra/pergaminho NC7, preparação de domínio 6 e conjuração NC13, sem alterar banco real.
- Testes incluem falha arcana de 25% (peitoral sem escudo) e 50% (armadura completa e escudo pesado), consumo exato, sucesso/falha, rejeição de slot errado e tentativa sem identificador; teste da ação de Arena no componente real.
- Homologação no navegador e publicação pendentes. As fontes locais MM III/Spell Compendium originais não estavam disponíveis; as estatísticas do troll usam o catálogo existente, não uma nova transcrição.

## Encerramento da correção — 26/12/2026

Publicação `77333ed` (Vercel Production Ready 09h27 Cuiabá), 2.442 testes verdes (58 skips condicionais). Homologação real em Chrome às 09h31, na cópia de teste do Ramza: aquisição do pergaminho arcano NC7 (700 PO), preparo Anyspell Maior 15 min, sem consumir pergaminho, disponibilidade no domínio 6º e na barra de magia. Falha arcana 25%: d100 21 falhou e gastou o slot; novo ensaio isolado d100 67 superou a falha arcana, Troll das Cavernas por 13 min, token 3D trocado, FOR 29, CA 27, duração 12min54s na rodada 2. Garra esquerda +16 acertou 16 de dano, garra direita +16 e mordida +11 rolaram separadamente. Ficha do Diego não modificada.

Correção principal encerrada. Restantes de conjuração sob ameaça e capacidades extraordinárias específicas ficam no plano ativo de metamagia/motor; não são considerados implementados.
