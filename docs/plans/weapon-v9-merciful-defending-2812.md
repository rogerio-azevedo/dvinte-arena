# V9 — Misericordiosa (Merciful) + Defensora (Defending)

Base 86106013. Fonte SRD 3.5, Magic Items II/Armor and Weapons, commit de origem OGL do catálogo `c7f30a0ce11a579f75456746f278a4c75f67b4c1`. Sem migração ou deploy.

- **Misericordiosa:** instância manufaturada primária certificada, +1d6 não multiplicado, converte todo o pacote físico (inclusive Inimigo Predileto e precisão elegível) em dano não letal, sem penalidade de ataque. O comando padrão não provoca, respeita antimagia/silêncio, permanece por instância no ledger usado pela Arena e pelo HeroVitals da Mesa/História, sem consumir/alterar ficha global. Começa ligada; reativação/desativação não é seleção artificial de dano. Proteção contra dano não letal, RD e cura do host canônico. Arco, besta, funda e armas à distância explícitas usam munição abstrata do motor.
- **Defensora:** uma instância corpo a corpo primária. Ação livre única antes de ataque/movimento, escolhe 1 até melhoria real permanente (+1 a +5), padrão zero, reduz acerto e dano multiplicável pelo mesmo valor. CA normal/toque/surpresa recebe bônus não tipado, cumulativo. Válida até começar próximo turno próprio, nunca persiste para outro encontro. Antimagia suspende sem apagar recibo, trocar/largar/meldar arma suprime. Penalidade e ganho aparecem no relato e na ficha viva. Não confunde equivalente de preço com melhoria real.
- UI: ações no menu Armas (desktop/mobile), opções explícitas de CA/ataque/dano, comando Merciful no mesmo painel. O motor tem autoridade e rejeita valores/instância inválidos.

## Limites honestos

Misericordiosa: efeitos físicos + Bane/Defending/Keen/Speed/Distance. Combinações com propriedades de dano separado (energia, explosões, Vicious, Trovejante, etc.), morte/atributo (Vorpal, Disruption, Wounding), armas naturais/offhand e munição persistente requerem outra fase. A certificação de Merciful é fail-closed nessas composições e não altera propriedades anteriores. Defensora: alocação de melhoria **permanente** exclusivamente; interações com melhoria temporária de magia, múltiplas armas e offhand não usam o certificado. Sem cálculo de AC/ataque modificado em snapshots anteriores sem evidência. Catálogo ainda não deve prometer automação integral; ambos são Parcial após integração.

## Evidência local

8 testes específicos: melee/ranged, comando e carry por instância, imunidade, composição não suportada, crítico, CA normal/toque/surpresa, dedução, ação livre, fraude, reload e expiração, AMF e HeroVitals. Regressão inicial 101/101 em V2/V5/V7/V8/lifecycle/ActionBar; TSC/lint e regressão final antes do merge. QA Chrome/PG combinado pendente com integrador; fixture reproduzível scripts/qa-weapon-v9-browser-2812.mjs (4 casos 1280/390, comando e ataque após alocação). Nenhuma publicação.

## Integração serial V9/V10

Gate aprovado: Chrome Mesa 4/4 (1280/390, comando/ataque real, ACL, reload, ficha global intacta), PG loopback descartável 40 migrações, regressão integral 4.027 testes, TSC/lint/build. Defensora preservada como bônus não tipado contra Energia Brilhante, e Misericordiosa + Energia Brilhante não habilita composição não certificada. O teste descobriu overflow de 8 px no cabeçalho legado para nome de usuário longo e foi repetido após a correção responsiva. Sem deploy; selo honesto Parcial.
