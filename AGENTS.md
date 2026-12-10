# Qualifica Vix

Use Node 24 e npm. O cliente usa React, TypeScript e Vite. O Express hospeda a API, o bundle e o painel administrativo. O Firebase Realtime Database é o provedor configurável da aplicação. A demonstração usa armazenamento local isolado.

- Consulte SPEC.md para as regras e TASKS.md para trabalhos em andamento.
- Faça o fetch antes de integrar. Preserve o trabalho local em checkpoint. Use uma worktree por área e revise o diff integrado.
- Mantenha as decisões de disponibilidade e a gravação da inscrição no servidor. Revalide os dados na transação. O chat só confirma ao receber o protocolo dessa transação.
- Rode os testes com dados fictícios e relógio controlado quando a data for relevante. Credenciais, identificadores reais e arquivos de ambiente ficam fora dos commits, logs e evidências.
- O agente de API cuida das regras, o de dados cuida do cenário e das métricas e o de interface cuida dos caminhos do cidadão. O integrador testa o fluxo inteiro desde o catálogo até o relatório. Registre separadamente os pareceres de cada ferramenta realmente usada.
- Conclua cada etapa com revisão de código, execução dos testes aplicáveis, evidência em auditoria.md e commit local. Instalação, execução e recuperação ficam em RELEASE.md.

## Comandos

- `npm run build` (tsc + Vite), `npm test` (unitários, integração e E2E do chat com navegador real; usa o Chrome do sistema se o Chromium do Playwright faltar).
- `npm run demo:seed [-- --restaurar]`, `npm run demo:start` (http://127.0.0.1:4173), `npm run demo:acesso` (novas senhas aleatórias das contas fictícias da equipe, exibidas só no terminal).
- `node scripts/capturas-gestao.cjs <email> <senha> <pasta> <larguras>`: capturas do Portal de Gestão. `node scripts/gestao.js migrar | criar-superadmin`: implantação real.
- `node scripts/capturas.cjs <pasta>` com a demo no ar: capturas em 375, 390, 768, 1024, 1440 e 1920 px.

## Arquitetura em uma linha por peça

- `server/course-state.js`: situação da oferta (datas em America/Sao_Paulo, vagas, publicação). Nunca recalcule disponibilidade em outro lugar.
- `server/chat-enrollment.js`: inscrição do chat dentro de `db.mutate` (transação). `server/citizen-service.js`: fluxo cadastral real com CPF e OTP.
- `server/demo-*.js` e `scripts/demo.js`: ambiente demo isolado em SQLite; recusa produção.
- `src/pages/InscricaoCadastral.tsx` (rota `/pre-inscricao/:id`): inscrição interativa com o Vitoruga, único canal de inscrição do cidadão; grava por `POST /inscricao` (`server/citizen-service.js`, transação com vagas e elegibilidade). `src/components/VitorugaChat.tsx` + `chatReply` em `server/server.js`: assistente flutuante. `src/index.css`: tokens da área pública.
- `server/gestao/`: Portal de Gestão — `auth.js` (e-mail e senha Argon2id, sessões, recuperação), `perfis.js` (permissões, sempre verificadas no servidor), `dominio.js` (todas as regras e indicadores da gestão), `router.js`, `certificados.js`, `relatorios.js` + `pdf.js` (um documento → prévia, PDF, XLSX, CSV), `migracao.js` (v2 aditiva).
- `src/gestao/`: SPA da gestão em `/admin` (`ui.tsx` e `gestao.css` são o sistema visual; `paginas/` uma tela por arquivo).
- Marcas em `public/imagem/marca/` (originais intactos em `original/`; variantes negativas para fundo escuro). Fotos e licenças em `src/lib/photoCredits.json`.
- Textos de interface: sem explicações internas (banco, servidor, cálculo). Avisos só quando servem ao uso, à privacidade ou à elegibilidade.
- Auditoria independente: `CODEX_BRIEFING.md` (contexto), `CODEX_AUDIT.md` (saída), classificação em `auditoria.md`.

## Critérios de conclusão

Build e `npm test` verdes, regra de elegibilidade e disponibilidade aplicadas no servidor, evidência registrada em `auditoria.md`, TASKS e CHANGELOG atualizados, commit local. Push, PR e deploy só com autorização explícita.
