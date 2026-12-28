# Vigor Menor em Massa — revisão da seleção e RM

O compêndio existente já trazia C3 Clérigo/Druida, V/S, 20 pés e duração 10+NC (teto 25), até uma criatura por dois NC e 30 pés entre quaisquer dois. O efeito de Cura Acelerada 1 já existia, mas o executor completava seus destinatários automaticamente a partir do alvo principal, e não solicitava RM interativa por escolhido.

Esta alteração usa o seletor explícito compartilhado do Círculo Vigoroso, valida alvo vivo aliado, limite, alcance, LoS/LoE e dispersão antes do gasto, preserva preparo exato, aplica RM por destinatário, sem cura imediata, e aproveita o tick/estabilização e não acumulação já existentes. Sem autorização nova para exploração nem novas regras de metamagia. Recusa voluntária inofensiva e causas especiais de dano continuam ao Mestre. O catálogo histórico permanece sem promoção de selo.

Gate: testes de motor e seleção, PostgreSQL descartável Mesa real (duas contas, ACL, RM, CAS/replay, C3 exato e teto 25), Chrome desktop e mobile com seletor de dois alvos e estabilização/maior Vigor, suite completa, TS/lint/build. Sem migrations ou flags novas.
