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

### Acesso da gestão (Portal de Gestão Municipal)

`npm run demo:seed -- --restaurar` e `npm run demo:acesso` imprimem no terminal as contas fictícias da equipe com **senhas novas e aleatórias a cada execução** (guardadas só como hash Argon2id; nenhuma senha fica no repositório). Entre em http://127.0.0.1:4173/admin com e-mail e senha.

| Perfil | E-mail fictício | Para mostrar |
|---|---|---|
| Superadministrador | admin@example.com | tudo, equipe e permissões, auditoria |
| Gestor municipal | gestora@example.com | visão geral, indicadores e relatórios, sem dados de contato |
| Coordenador de cursos | coordenacao@example.com | cursos, turmas, encerramento, certificados |
| Servidor operacional | atendimento@example.com | validação de inscrições, lista de espera, cidadãos |
| Instrutor | instrutora@example.com | só as próprias turmas e a chamada no celular |
| Auditor | auditoria@example.com | leitura e trilha de auditoria |
| (desativada) | desativado@example.com | recusa de conta desativada |

Na demo, o link de "Esqueci minha senha" é impresso no terminal do servidor (não há envio de e-mail).

### Implantação real (Firebase)

`node scripts/gestao.js migrar` aplica a migração aditiva v2 (catálogo, instrutores, chamadas, certificados) e `node scripts/gestao.js criar-superadmin --nome "Nome" --email pessoa@vitoria.es.gov.br` cria o primeiro superadministrador com senha temporária exibida uma única vez. Faça backup do nó `qualificaVix` antes. Variáveis: as do Firebase já documentadas, `PUBLIC_BASE_URL` e SMTP (`EMAIL_*`) para a recuperação de senha. Na Vercel, inclua `server/gestao/fontes/**` nos arquivos da função para os PDFs usarem a fonte DM Sans (sem isso, usam Helvetica).

### Restaurar o cenário antes de cada apresentação

```powershell
npm run demo:seed -- --restaurar
```

Recompõe, com datas relativas ao dia: 500 cidadãos fictícios (`@example.com`), 25 cursos, 40 turmas (13 com inscrições abertas, futuras, lotadas com fila, em andamento com chamadas, concluídas com certificados, uma cancelada e um rascunho), cerca de 780 inscrições, frequência, 185 certificados, 1.200 atendimentos do chatbot e histórico de auditoria. Sem `--restaurar`, o seed preserva o cenário existente.

## Testes

```powershell
npm test
```

Unitários, integração de API (autenticação, permissões, fluxos, relatórios, regressões da auditoria independente) e o E2E do chat com navegador real. Capturas: `node scripts/capturas.cjs docs/evidencias/depois` (área pública) e `node scripts/capturas-gestao.cjs <email> <senha> docs/evidencias/gestao-depois 375,390,768,1024,1440,1920` (gestão), com a demo no ar.

## Roteiro do pitch (8–10 minutos)

1. **Portal do cidadão (1 min)** — Página inicial: a regra "exclusiva para quem mora ou trabalha em Vitória (ES)" na primeira dobra. Busque "cozinha" e abra **Cozinha básica e boas práticas**: datas, local, vagas livres.
2. **Inscrição com o Vitoruga (3 min)** — "Inscrever-se": o Vitoruga avisa que os cursos são para quem mora ou trabalha em Vitória, pede CPF e CEP (valida o município), dados de contato, perfil e aceite dos termos, e entrega o protocolo `QV-…` com o comprovante. Use um CPF válido de teste (ex.: 529.982.247-25) e um CEP de Vitória (ex.: 29055-450). Opcional: CEP de outra cidade e "Não trabalho em Vitória" — a inscrição termina sem gravar nada. No Vitoruga flutuante, pergunte "boa tarde" ou "moro em Vila Velha e trabalho em Vitória, posso?".
3. **Entrada da equipe (30 s)** — /admin com `atendimento@example.com`.
4. **Inscrição na gestão (1 min 30 s)** — Inscrições → busque o protocolo → gaveta de detalhe → "Confirmar inscrição" exige o comprovante compatível com o vínculo declarado (trabalho). Mostre o histórico gravado.
5. **Turma (1 min)** — Abra a turma: vagas ocupadas atualizadas, participantes, lista de espera e aulas. Em outra turma lotada, "Promover da fila" pela ordem de chegada.
6. **Instrutor no celular (1 min)** — Entre com `instrutora@example.com` (ou mostre Frequência): "Fazer chamada de hoje", P / F / J.
7. **Gestor (1 min 30 s)** — Entre com `gestora@example.com`: Visão geral, pendências e Indicadores. Relatórios → **Relatório Executivo de Qualificação Profissional** → prévia → PDF.
8. **Fechamento (1 min)** — Regra municipal e vagas no servidor, perfis com permissões, trilha de auditoria, certificados com QR validável em /validar, relatórios para prestação de contas.

Se algo falhar ao vivo: `Ctrl+C`, `npm run demo:seed -- --restaurar`, `npm run demo:start` e `npm run demo:acesso` para novas senhas.

## Prontidão: apresentação × produção

**Pronto para a apresentação:** fluxos públicos e administrativos funcionando sobre base isolada; testes automatizados verdes; relatórios e certificados gerados e conferidos.

**Antes da produção (homologação):**
- Elegibilidade continua autodeclarada no chatbot; a comprovação é registrada pela equipe na confirmação.
- A demonstração usa o mesmo fluxo de inscrição da produção (CPF, CEP, dados e termos), gravando só no banco local isolado. Sem SMTP, o código por e-mail para quem já tem cadastro não é enviado: a pessoa segue preenchendo os dados. A consulta de CEP usa a internet; sem conexão, CEPs de Vitória (29000-000 a 29099-999) são reconhecidos pela faixa oficial e rua e bairro ficam em branco.
- Os dados da demo são fictícios; os relatórios trazem nota discreta "Base de apresentação, sem dados oficiais" no rodapé. Não há indicadores de empregabilidade.
- Estado em documento único no Firebase: trilha de auditoria gravada logo após a transação (não atômica, diferente da demo SQLite); volumes maiores pedem nós separados ou banco relacional.
- Verificação em duas etapas preparada, não ativada. SMTP necessário para a recuperação de senha.
- Uso das marcas da Prefeitura e certificação oficial dependem de autorização institucional; certificados demonstrativos dizem "sem validade oficial".
- Conformidade integral com WCAG 2.2 AA, eMAG e LGPD **não** é declarada: requer validação técnica e institucional. Sem teste de carga além da concorrência pontual.

## Próximos passos de implantação

Confirmação institucional das regras (comprovação de vínculo, retenção de dados), homologação das marcas e da certificação, hospedagem governamental, cadastro dos usuários reais, SMTP institucional, MFA, DPO e relatório de impacto (RIPD), testes com leitores de tela, observabilidade e backup.

## Rollback

Todo o trabalho está em commits locais na branch `entrega/qualifica-vix` (nada foi enviado ao GitHub nem publicado). Para voltar à base oficial: `git switch main`. A demo não altera Firebase nem dados reais; apagar `.qualifica-demo/` remove todo o cenário.

## Checklist pré-apresentação

- [ ] `npm run build` sem erros
- [ ] `npm test` verde
- [ ] `npm run demo:seed -- --restaurar` (anote as senhas impressas)
- [ ] `npm run demo:start` e página inicial abre
- [ ] Teste rápido de login com `atendimento@example.com`
- [ ] Navegador em 100% de zoom, notificações silenciadas
