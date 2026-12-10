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


## Fase 2 — Portal de Gestão Municipal (iniciada em 10/12/2026)

| ID | Prior. | Entrega e critério | Depende | Estado e evidência |
|---|---|---|---|---|
| G-01 | P0 | Diagnóstico da área administrativa e segunda avaliação independente | — | Concluído. auditoria.md (Fase 2), capturas em docs/evidencias/admin-antes |
| G-02 | P0 | Documentos separados (segurança, auditoria, chatbot) e migração segura v2 do estado | G-01 | Pendente |
| G-03 | P0 | Equipe com e-mail e senha (Argon2id), sessões revogáveis, bloqueio, recuperação por token, troca de senha, estrutura MFA | G-02 | Pendente |
| G-04 | P0 | Perfis e permissões no servidor (superadmin, gestor, coordenador, operador, instrutor, auditor) + trilha de auditoria | G-03 | Pendente |
| G-05 | P0 | Cursos (catálogo) x turmas, assistente de turma com validação de conflitos e datas, cancelamento e reagendamento rastreáveis | G-04 | Pendente |
| G-06 | P0 | Inscrições: máquina de estados com justificativa, lista de espera, lote, histórico; cidadãos com ficha e possíveis duplicados | G-04 | Pendente |
| G-07 | P1 | Seed demonstrativo rico e coerente (500 cidadãos, 25 cursos, 40 turmas, 800 inscrições, frequência, certificados, atendimentos) | G-05/06 | Pendente |
| G-08 | P1 | Login institucional premium e casca da área (sidebar, busca global, breadcrumbs) | G-03 | Pendente |
| G-09 | P1 | Visão geral executiva e central de pendências calculadas do banco | G-07 | Pendente |
| G-10 | P1 | Central de relatórios: modelos, filtros, prévia, PDF A4, XLSX, CSV, permissões e LGPD | G-07 | Pendente |
| G-11 | P2 | Frequência por aula (celular/tablet), risco de evasão, encerramento de turma | G-05 | Pendente |
| G-12 | P2 | Certificados com código, QR, PDF, lote, revogação e validação pública | G-11 | Pendente |
| G-13 | P2 | Central do chatbot: funil, abandono por etapa, inelegíveis, FAQ, dúvidas sem resposta | G-02 | Pendente |
| G-14 | P2 | Calendário, instrutores, unidades, equipe e auditoria navegáveis | G-04 | Pendente |
| G-15 | P0 | Testes (unitários, integração, E2E, permissões), capturas em 6 larguras, revisão independente | todas | Pendente |
| G-16 | P0 | Documentação (SPEC, RELEASE, CHANGELOG, AGENTS, CHECKPOINT) e commits pequenos | todas | Pendente |

## Próxima ação

Usuário valida o design em http://127.0.0.1:4173 e decide sobre afirmações institucionais (gratuidade, certificado, marca da Prefeitura). Depois: A4 (vínculo antes do contato no quiz) e A7 (CSP).
