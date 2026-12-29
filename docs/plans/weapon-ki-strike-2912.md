# Ki Focus — primeira fatia nativa Ki Strike (RD)
**Checkpoint candidato, não publicado; selo Consulta não promovido.** Base origin/main 11306fcb. Sem DDL, alteração de fichas ou integração de Spell Storing privado.

A propriedade +1 canaliza habilidades de ki já pertencentes ao personagem, como ataque atordoante, ki strike e quivering palm; não as concede. Fonte: SRD 3.5 OGL, revisão pinada c7f30a0c; classe Monk e ability-weap-ki-focus no compêndio do projeto. Ki Strike é sobrenatural: no nível de Monge 4 o ataque desarmado supera RD/mágico; no 10, RD/ordeiro; no 16, RD/adamante. Esta fatia **não** automatiza dureza de objetos, dano de monge desarmado/progressão, Stunning Fist ou Quivering Palm.

- A origem de nível é calculada pela ficha real no adaptador combatantFromBuild, não pelo nível total, alinhamento ou presença de uma arma. Snapshots antigos sem o novo campo não ganham capacidade retroativa.
- Somente o ataque desarmado canônico, ou uma arma primária manufaturada corpo a corpo com instância e composição certificadas Ki Focus, recebem os qualificadores. Conferência do ID composto, nível de melhoria, lista integral de propriedades, perfil e instância física atuais. Arma normal, lutador sem níveis de monge, arma natural, offhand, forma alterada/meldada, evidência incompleta e AMF não qualificam.
- Integração em DamageOptions da resolução real de ataque; não transfere bônus/CA/ataque/feats, não aumenta dados nem multiplica crítico. Adamante é um qualificador adicional exclusivamente da RD, sem modificar o material real, de forma que cláusulas cumulativas/excludentes (por exemplo, prata e adamante) conservam a semântica.
- Catálogo, preço e selo permanecem iguais. Sem UI nova, nenhuma promoção antes de QA dos hosts.

## Evidências
- Focais reais de motor Ki Strike, V11/V12: 24/24 em 3 suítes. Monge 3/4/9/10/15/16, arma fabricada via economia/compra/equip, Monge 3/Guerreiro 13, guerreiro com Ki Focus, arma normal, RD múltipla, AMF, instância divergente e selo Consulta. Fixture desarmada usa mesmo snapshot de treino que a demo existente; não afirma suporte de gestão completa de ataque desarmado no Criador.
- Pendente confirmação Chrome em Mesa/desktop e mobile, build e regressão global integrados; validar também o ataque de oportunidade, sequências e troca/transformação no host real.
- Próximas fatias: Stunning Fist exige escolha antes do ataque, consumo diário compartilhado e TR P3; Quivering Palm exige frequência semanal, aplicação e comando de morte posterior; cada uma precisa implementar a habilidade nativa primeiro, não apenas fornecer um efeito ao encantamento. Dureza de objeto não é RD de criatura e permanece à parte.
