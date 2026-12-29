# P3 — Concentração após ataque de oportunidade (Baltazar e conjuradores)

Base publicada `f65b82f0`. Sem DDL, mudanças de ficha, novos flags ou acesso à produção. Candidato isolado.

## Fatia implementada

- Invocações, Rajada Mística e Glaive: após todas as reações legítimas do AoO, o dano efetivo observado (PV, PV temporários consumidos, contusão) abre Concentração P3 para o controlador humano. CD 10 + dano + nível equivalente; o motor segue com seu RNG canônico uma vez, e timeout/ausência usam contratos P3 existentes. Sem custo de CON quando a invocação falha. Glaive mantém economia de ação de rodada completa. A sequência de essências continua antes da concentração, sem nova janela para a mesma reação.
- Conjuração preparada, primeiro recorte de alvo único: Mísseis Mágicos, as quatro Curas e quatro Infligir Ferimentos individuais; nenhuma metamagia, preparo via Anyspell, magias em massa, host especial ou conjuração longa incluídos. O preparo autoritativo exato é congelado antes de provocar AoO. Falha consome apenas a ocorrência escolhida e a ação; sucesso retoma resolução existente. Conversão clerical usa nível da magia conjurada e não o círculo do preparo sacrificado. O jogador escolhe conjurar defensivamente ou provocar AoO em host P3 para as conversões elegíveis. Legado sem P3 conserva a restrição defensiva de conversão.
- Sem alteração global de badge; as demais magias preparadas, conversões em massa, espontâneos, novas invocações de item, reações internas de operações aninhadas e conjuração longa ficam para recortes próprios. Não se certifica toda concentração do sistema. O cálculo de dano por diferença de reservas é válido para reações do recorte; efeitos que alterem PV por razões distintas de dano, ou recuperação simultânea na mesma cadeia, merecem recibo de dano explícito posterior.
- Os metadados privados não são expostos nos três projetores restritos de AoO; a continuação P3 permanece sob a allowlist pública existente. Novo campo transitório opcional, saves antigos continuam legíveis.

## Gate inicial

- 39 testes focais: invocações, concentração, UI conversão. Outros 4 testes da conversão clerical no caminho de spells. Total 43/43 em quatro suítes; TSC e lint dos arquivos tocados verdes (1 warning legado `living`).
- Cenários sintéticos: sucessos/falhas de conjuração e conversão; timeout; ACL/projeção e reload JSON, retry sem RNG/custo duplicado; perda de PV temporários sem cair PV base; declínio humano permite retomada sem teste indevido.
- Gate Chrome/PG executado: 44 migrações apenas no PG descartável. Harness `scripts/qa-baltazar-concentration-p3-3012.mjs` somente loopback e banco exclusivo, duas contas artificiais por luta. 2/2 PASS: seleção real de conversão normal, oportunidade humana, essência, concentração desktop 1280 sucesso/mobile 390 falha, ACL 403 para outro jogador, reload antes de rolar, preparo debitado uma vez, sem overflow, fichas inalteradas e zero page errors. Timeout e custo CON verificados nos focais (não Chrome). Compilador padrão Turbopack; opção webpack não suportou import legado `node:crypto`, sem ajuste de produto. Full/build global e revisão de conflitos em integração serial ainda pendentes.
