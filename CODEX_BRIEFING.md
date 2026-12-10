# Briefing para auditoria independente (Codex)

## Produto

Qualifica Vix: cursos gratuitos de qualificação profissional da Prefeitura de Vitória (ES). Será apresentado em pitch comercial. Público: cidadão (área pública + chatbot) e servidores municipais (Portal de Gestão em `/admin`).

## Regras de negócio inegociáveis

- O chatbot (`src/pages/PreInscricao.tsx` → `POST /api/chat/inscricoes`, `server/chat-enrollment.js`) é o **único** canal público de inscrição.
- Só pode se inscrever quem **mora OU trabalha** no município de Vitória (ES).
- Disponibilidade, datas e vagas são decididas só no servidor (`server/course-state.js`), fuso America/Sao_Paulo. Inscrição só confirma com o protocolo da transação.
- Confirmação administrativa exige comprovante (residência ou trabalho) compatível com o vínculo declarado.

## Arquitetura

Node 24, Express 4, React 19 + Vite. Estado em um documento JSON (Firebase RTDB em produção; SQLite isolado na demo, `server/demo-store.js`). Documentos separados: `seguranca` (equipe, sessões), `chatbot`, `limites`; trilha `auditoria` somente acréscimo.
Gestão: `server/gestao/` — `auth.js` (e-mail+senha Argon2id, sessões opacas com hash, bloqueio, recuperação), `perfis.js` (RBAC), `router.js` (turmas, inscrições, cidadãos, frequência, chatbot, auditoria), `certificados.js`, `relatorios.js`, `dominio.js` (todas as regras e indicadores), `migracao.js` (v2 aditiva), `pdf.js`. SPA em `src/gestao/`.

## Escopo da auditoria (somente leitura)

Prioridade: segurança (authn/authz, IDOR, escopo do instrutor, CSRF, exposição de dados pessoais em respostas e exportações, injeção em CSV/XLSX), integridade (capacidade de vagas, transições de inscrição, duplicidade, concorrência), regras de negócio acima, migração e regressões na área pública. Não procure problemas de estilo.

## O que preservar

A área pública está aprovada pelo usuário. Não recomendar reconstruções nem remoções amplas. Funcionalidades existentes devem ser mantidas.

## Formato da resposta

Achados priorizados (crítico, alto, médio, baixo): arquivo:linha, evidência, impacto, como reproduzir, correção recomendada e teste sugerido. No máximo 15 achados, apenas os verificados no código; marque o que for incerto. Documentos de contexto: AGENTS.md, SPEC.md (seção Fase 2), auditoria.md.
