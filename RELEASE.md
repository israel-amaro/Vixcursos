# Release — Qualifica Vix (demonstração)

## Requisitos

Node 24.x e npm 11. Windows, macOS ou Linux. Google Chrome instalado (usado pelos testes E2E se o Chromium do Playwright não estiver baixado). Nenhuma credencial é necessária para a demo.

## Instalação e execução da demonstração

```powershell
npm ci
npm run build
npm run demo:seed
npm run demo:start
```

Abra http://127.0.0.1:4173. O servidor demo:

- usa somente o SQLite em `.qualifica-demo/cenario.sqlite` (ignorado pelo Git, identificado por assinatura interna);
- recusa execução com `NODE_ENV=production` ou em hospedagem (Vercel, Cloud Run, Lambda);
- não carrega `.env`, zera as variáveis de e-mail, SMS e IA, não instancia o Firebase (banco e autenticação são locais) e só aceita conexões de `127.0.0.1`/`localhost`;
- desativa o fluxo cadastral real (`/inscricao`, `/api/cidadaos`, `/api/cep`, interessados).

### Acesso da gestão

Em outro terminal: `npm run demo:acesso`. Copie o código (uso único, expira em 5 minutos) e entre em http://127.0.0.1:4173/admin/login.html. Não há senha fixa nem conta pública.

### Restaurar o cenário antes de cada apresentação

```powershell
npm run demo:seed -- --restaurar
```

Recompõe 14 ofertas e 120 pessoas fictícias (`@example.com`) com datas relativas ao dia: 7 abertas com vagas, 2 futuras, 1 com inscrições encerradas, 1 lotada, 1 cancelada, 1 em andamento e 1 histórica. Sem `--restaurar`, o seed preserva o cenário existente (idempotente). Pode rodar com o servidor ligado.

## Testes

```powershell
npm test
```

Executa unitários, integração de API e o E2E do chat (navegador real, banco demo em pasta temporária). Capturas em seis larguras: com a demo no ar, `node scripts/capturas.cjs docs/evidencias/depois` (use `$env:PLAYWRIGHT_CHANNEL='chrome'` se o Chromium do Playwright não estiver instalado).

## Roteiro comercial (6–8 minutos)

1. **Abertura (45 s)** — Página inicial. Mostre o bloco "Exclusivo para quem mora ou trabalha em Vitória (ES)" na primeira dobra e o contador de turmas abertas (vem do banco). Reforce: ambiente demonstrativo de proposta tecnológica.
2. **Catálogo (1 min)** — Role até "Encontre sua turma". Busque "planilha", alterne "Inscrições abertas", abra filtros. Mostre uma turma lotada ou futura: sem botão de inscrição.
3. **Detalhe (30 s)** — Abra "Planilhas para o trabalho": datas de inscrição separadas das datas de aula, horário de Vitória, vagas livres.
4. **Inscrição pelo assistente (2 min)** — "Inscrever-se pelo assistente". Responda por texto "trabalho em vitória" (mora fora, trabalha na capital: elegível). Confira a ficha, use "Usar nome de exemplo" e "Gerar e-mail de exemplo", revise e confirme. Mostre o protocolo `QV-…` gravado pelo banco.
5. **Gestão (1 min 30 s)** — Login com o código de `npm run demo:acesso`. Indicadores: inscrições, pessoas únicas, ocupação, vagas livres; filtre pela turma usada e mostre a inscrição recém-feita e a vaga a menos. Exporte o CSV (agregado, sem dados pessoais).
6. **Bloqueio (45 s)** — Nova conversa, "Nenhum dos dois": a inscrição termina sem pedir dados. Opcional: tente uma turma lotada.
7. **Fechamento (1 min)** — Benefícios: regra municipal aplicada no servidor, vagas sem sobreposição (testado com concorrência), dados mínimos (LGPD), acessibilidade (contraste AA, teclado, leitor de tela), indicadores para a gestão. Próximos passos na seção abaixo.

Se algo falhar ao vivo: `Ctrl+C`, `npm run demo:seed -- --restaurar`, `npm run demo:start`.

## Limitações conhecidas (demo ≠ produção)

- Elegibilidade é autodeclarada; não há comprovação de residência/vínculo de trabalho.
- A demo coleta apenas nome e e-mail fictícios. O fluxo real (CPF, OTP por e-mail, Firebase) existe, mas não é exercitado na apresentação.
- Indicadores da demo são fictícios; não representam resultados oficiais. Não há indicadores de empregabilidade.
- Painel administrativo completo (cadastro de cursos, chamada, certificados) depende do Firebase Auth; na demo a gestão abre direto nos indicadores.
- Sem testes de carga além da concorrência pontual; sem auditoria Lighthouse registrada nesta entrega.
- Conformidade integral com WCAG 2.2 AA, eMAG e LGPD **não** é declarada: requer validação técnica e institucional.

## Próximos passos de implantação

Confirmação institucional das regras (lista de espera, comprovação de vínculo, retenção de dados), identidade visual oficial, integração com cadastro municipal/SSO, hospedagem governamental, DPO e relatório de impacto (RIPD), testes de acessibilidade com usuários e leitores de tela, observabilidade e backup.

## Rollback

Todo o trabalho está em commits locais na branch `entrega/qualifica-vix` (nada foi enviado ao GitHub nem publicado). Checkpoints: `checkpoint/qualifica-local` (árvore recebida) e os commits `wip(...)` de cada worktree do Codex. Para voltar à base oficial: `git switch main`. A demo não altera Firebase nem dados reais; apagar `.qualifica-demo/` remove todo o cenário.

## Checklist pré-apresentação

- [ ] `npm run build` sem erros
- [ ] `npm test` verde
- [ ] `npm run demo:seed -- --restaurar`
- [ ] `npm run demo:start` e página inicial abre
- [ ] `npm run demo:acesso` gerado perto do momento de usar (expira em 5 min)
- [ ] Navegador em 100% de zoom, notificações silenciadas
