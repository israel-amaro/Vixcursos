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

## 10/12/2026 — refinamento final e auditoria independente

- Commits: `d0298c5` (marcas, login, painel, textos, relatórios), `fe7207e` (achados do Codex), seguinte (E2E, documentação).
- Testes: `npm test` 76 (72 ok, 0 falhas, 4 pulados Firebase); Playwright 8/8; PDF 5/5.
- Codex CLI 0.165.0 em modo somente leitura: 9 achados confirmados e corrigidos; revisão posterior sem novos problemas.
- Demo: `npm run demo:seed -- --restaurar` e `npm run demo:start`; senhas das contas fictícias impressas no terminal.
- Pendente para produção: homologação institucional (marcas, certificação, comprovação de vínculo), SMTP, MFA, hospedagem, usuários reais, auditoria com leitor de tela (QV-08).

## 10/12/2026 — inscrição com o Vitoruga restaurada

- Fluxo original de volta em `/pre-inscricao/:id` (inclusive na demonstração); versão simplificada removida (commit `5ac1984`).
- Testes: `npm test` 76 (72 ok, 4 pulados); Playwright 8/8; E2E do Vitoruga com protocolo gravado.
