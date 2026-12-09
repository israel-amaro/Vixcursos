# Trabalho da entrega

Atualizado em 09/12/2026. Estado: Concluído · Em andamento · Pendente · Bloqueado.

| ID | Prior. | Entrega e critério | Depende | Responsável | Estado e evidência |
|---|---|---|---|---|---|
| QV-01 | P0 | Preservar árvore recebida e integrar a origem | — | Integração | Concluído. Checkpoint `06f62ff`, base `78f9a34`; origin/main sem novidades em 16h25 |
| QV-01b | P0 | Salvar trabalho não commitado da sessão Codex interrompida | QV-01 | Claude (integrador) | Concluído. Commits `ba8b701` (api), `35235e8` (dados), `0acc284` (portal), `bbae698` (chat); merges sem conflito |
| QV-02 | P0 | Vínculo, calendário, capacidade, repetição e concorrência no servidor | QV-01 | API | Concluído. `course-state.js`, `chat-enrollment.js`; A12–A15 |
| QV-03 | P0 | Cenário fictício reproduzível e isolado | QV-01 | Dados | Concluído. `demo-store.js`, `demo-seed.js`; seed 2× sem duplicar (A16) |
| QV-04 | P0 | Chat confirma, retoma falha e exibe protocolo do banco | QV-02 | Interface | Concluído. E2E `tests/demo-flow.test.js` (A17); correção de perda de turma ao corrigir vínculo |
| QV-05 | P1 | Regra na primeira dobra, catálogo e detalhe navegáveis | QV-01 | Interface | Concluído no design original do usuário (A20); reescrita do Codex arquivada em implementacao/qv-portal |
| QV-06 | P1 | Indicadores protegidos e reconciliados com o banco | QV-02/03 | Dados | Concluído. A17 (turma, totais, pessoas únicas, CSV sem PII) |
| QV-07 | P1 | Ensaio da demonstração e seis larguras | QV-04/05/06 | Integração | Concluído (capturas e roteiro em RELEASE.md). Ensaio humano pendente |
| QV-10 | P0 | Auditoria independente e correção dos achados | QV-02..06 | Claude (agente auditor) | Concluído: A1–A3, A5, A6 corrigidos; A4, A7, A8 pendentes (auditoria.md) |
| QV-08 | P2 | Lighthouse/axe, leitor de tela e performance | QV-05 | Integração | Pendente |
| QV-11 | P2 | Tela de indicadores com refinamento visual e gráficos | QV-06 | Interface | Pendente |
| QV-12 | P2 | Testes E2E Playwright antigos (`tests/e2e`) revisados para o novo portal | QV-05 | Integração | Pendente: não executados nesta entrega |
| QV-09 | P3 | Homologação institucional e infraestrutura de produção | QV-07 | Instituição e TI | Pendente de definição institucional |

## Próxima ação

Usuário valida o design em http://127.0.0.1:4173 e decide sobre afirmações institucionais (gratuidade, certificado, marca da Prefeitura). Depois: A4 (vínculo antes do contato no quiz) e A7 (CSP).
