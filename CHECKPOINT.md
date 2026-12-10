# Checkpoint

Ponto de retomada do trabalho. Atualize ao fim de cada etapa.

## 10/12/2026 — início da Fase 2 (Portal de Gestão Municipal)

- Branch: `entrega/qualifica-vix`. Base: `faacb08` (área pública aprovada). Nada enviado ao GitHub.
- Demo: `npm run demo:seed -- --restaurar` e `npm run demo:start` em http://127.0.0.1:4173.
- Diagnóstico e segunda avaliação em `auditoria.md` (Fase 2). Plano em `TASKS.md` (G-01 a G-16).
- Dependências novas: `pdfkit` (PDF institucional) e `qrcode` (QR de validação), ambas MIT e sem binários nativos.
- Argon2id: nativo do Node 24 (`crypto.argon2`).

## 10/12/2026 — fim da sessão (limite de uso atingido)

- Feito: backend completo da gestão (commit `9743e3f`), SPA do Portal de Gestão com 20 telas, login institucional, relatórios PDF/XLSX/CSV, certificados com QR e validação pública `/validar`, seed rico. 10 testes novos da API passando.
- Capturas em `docs/evidencias/gestao` (1440 e 390 px): sem erros de console; último ajuste de rolagem em Relatórios no celular aplicado, falta reconferir.
- Pendente: rodar `npm test` completo (inclui E2E do chat com o novo login), revisão independente de segurança/UX da SPA, registrar evidências em auditoria.md, atualizar RELEASE.md (acesso por e-mail e senha via `npm run demo:acesso`), CHANGELOG e TASKS (G-02 a G-16), `includeFiles` de `server/gestao/fontes/**` no vercel.json.
