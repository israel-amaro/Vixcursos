# Trabalho da entrega

Atualizado em 10/12/2026. Estado: Concluído · Em andamento · Pendente · Bloqueado.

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
| QV-11 | P2 | Tela de indicadores com refinamento visual e gráficos | QV-06 | Interface | Concluído na Fase 2 (/admin/indicadores) |
| QV-12 | P2 | Testes E2E Playwright antigos (`tests/e2e`) revisados para o novo portal | QV-05 | Integração | Concluído em 10/12: specs obsoletos removidos, ai-chat atualizado; 8/8 aprovados |
| QV-09 | P3 | Homologação institucional e infraestrutura de produção | QV-07 | Instituição e TI | Pendente de definição institucional |


## Fase 2 — Portal de Gestão Municipal (iniciada em 10/12/2026)

| ID | Prior. | Entrega e critério | Depende | Estado e evidência |
|---|---|---|---|---|
| G-01 | P0 | Diagnóstico da área administrativa e segunda avaliação independente | — | Concluído. auditoria.md (Fase 2), capturas em docs/evidencias/admin-antes |
| G-02 | P0 | Documentos separados (segurança, auditoria, chatbot) e migração segura v2 do estado | G-01 | Concluído. demo-store/local-db/firebase-db; migracao.js |
| G-03 | P0 | Equipe com e-mail e senha (Argon2id), sessões revogáveis, bloqueio, recuperação por token, troca de senha, estrutura MFA | G-02 | Concluído. gestao/auth.js; testes gestao-api |
| G-04 | P0 | Perfis e permissões no servidor (superadmin, gestor, coordenador, operador, instrutor, auditor) + trilha de auditoria | G-03 | Concluído. perfis.js, auditoria.js; C1–C3, C7 |
| G-05 | P0 | Cursos (catálogo) x turmas, assistente de turma com validação de conflitos e datas, cancelamento e reagendamento rastreáveis | G-04 | Concluído. Assistente com conflitos; C4 |
| G-06 | P0 | Inscrições: máquina de estados com justificativa, lista de espera, lote, histórico; cidadãos com ficha e possíveis duplicados | G-04 | Concluído. Máquina de estados, fila, lote; C8 |
| G-07 | P1 | Seed demonstrativo rico e coerente (500 cidadãos, 25 cursos, 40 turmas, 800 inscrições, frequência, certificados, atendimentos) | G-05/06 | Concluído. demo-seed.js (500/25/40/~780) |
| G-08 | P1 | Login institucional premium e casca da área (sidebar, busca global, breadcrumbs) | G-03 | Concluído. Login refinado; marcas com transparência real |
| G-09 | P1 | Visão geral executiva e central de pendências calculadas do banco | G-07 | Concluído. Visão geral e pendências; comparação corrigida |
| G-10 | P1 | Central de relatórios: modelos, filtros, prévia, PDF A4, XLSX, CSV, permissões e LGPD | G-07 | Concluído. 17 modelos; exportações conferidas (auditoria G6/G7) |
| G-11 | P2 | Frequência por aula (celular/tablet), risco de evasão, encerramento de turma | G-05 | Concluído. Chamada, risco, encerramento; C5, C6 |
| G-12 | P2 | Certificados com código, QR, PDF, lote, revogação e validação pública | G-11 | Concluído. Código, QR, PDF, revogação, /validar |
| G-13 | P2 | Central do chatbot: funil, abandono por etapa, inelegíveis, FAQ, dúvidas sem resposta | G-02 | Concluído. Telemetria anônima, FAQ; C9 |
| G-14 | P2 | Calendário, instrutores, unidades, equipe e auditoria navegáveis | G-04 | Concluído |
| G-15 | P0 | Testes (unitários, integração, E2E, permissões), capturas em 6 larguras, revisão independente | todas | Concluído. 76 testes (72 ok, 4 pulados); capturas em 6 larguras; Codex |
| G-16 | P0 | Documentação (SPEC, RELEASE, CHANGELOG, AGENTS, CHECKPOINT) e commits pequenos | todas | Concluído |

## Próxima ação

Ensaio do pitch com o roteiro de RELEASE.md. Para produção: homologação institucional (marcas, certificação, comprovação de vínculo), SMTP, MFA, hospedagem e cadastro dos usuários reais.
