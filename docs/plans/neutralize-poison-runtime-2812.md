# Neutralizar Veneno — fechar lacuna na execução

Fonte SRD 3.5, `spells/spells-m-o.md#neutralize-poison`, commit local c7f30a0ce11a579f75456746f278a4c75f67b4c1, compêndio gerado. Duração 10 minutos/NC (100 rodadas/NC), termina efeitos temporários de veneno, não reverte dano já infligido. Exposições durante a proteção não produzem teste posterior ao expirar. A alternativa de neutralizar o veneno da criatura venenosa/objeto exige seleção/modelagem distinta e não foi implementada. Não aumenta cobertura do catálogo.

O erro era a rota cleanse apenas retirar markers `poison:*`, sem representação contínua de imunidade. A correção cria efeito mágico finito/dispellable, com segundos e rodadas, preserva condições independentes e dano/HP prévio, não altera `poisonImmune` permanente. Resolução de veneno normal, pendente P3 e avaliação AI usam a mesma proteção e suppressão por AMF; a imunidade já inerente permanece. Não inventa segundo estágio ou ledger de venenos que o motor ainda não representa.

Reutiliza SR inofensiva / consentimento de alvo aliado do motor; nenhuma mudança para alvo hostil ou item não modelado. Teste de conjuração e ataque verdadeiro do Dino acrescentado à suíte existente; ainda exige QA cloud nessa base, com regressões de veneno P3/Story vitals, duração, save e AMF. Sem DDL ou escrita de ficha real.
