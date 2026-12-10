# Auditoria da demonstração Qualifica Vix

## Diagnóstico em 9 de dezembro de 2026

Horário local de Vitória (ES). Auditoria de código pelos agentes Codex e testes no computador de desenvolvimento.

| ID / hora | Ambiente e comando | Resultado | Evidência e consequência |
|---|---|---|---|
| A01 · 16h14 | Árvore recebida, git status | Reprovado | .git continha objetos e referências, mas faltavam HEAD, configuração e índice. Arquivo tar local de checkpoint antes de recuperar os metadados. |
| A02 · 16h15 | git fetch --refetch origin, comparação HEAD...origin/main | Aprovado | Main local 1faaf51, seis commits atrás, seis componentes ausentes. Checkpoint 06f62ff preserva a árvore recebida. A branch de entrega parte de 78f9a34. |
| A03 · 16h15 | npm test e npm run build na árvore recebida | Reprovado | 36 testes contados, 29 aprovados, três falhas e quatro pulados. TypeScript acusou módulos de páginas, cabeçalho, rodapé e chat ausentes. |
| A04 · 16h16 | Playwright + Chrome, bundle dist recebido, fixture local, rede externa bloqueada | Aprovado | Capturas da página inicial em 375, 390, 768, 1024, 1440 e 1920 px em docs/evidencias/antes. |
| A05 · 16h17 | Base oficial, npm run build e npm test | Parcial | Build aprovado. 51 testes contados, 44 aprovados, três falhas, quatro pulados. Datas fixas das fixtures administrativas já haviam passado. Não havia script lint. |
| A06 · 16h15 | claude --version, claude --help, claude auth status | Bloqueado | Executável ausente no PATH e nas instalações de usuário consultadas. As revisões e implementações delegadas desta entrega são de Codex. |
| A07 · 16h16 | Pesquisa institucional e ambiente | Aprovado | Página pública e metadados existentes apontam para https://qualificavix.vercel.app/. Consulta somente de leitura. Credenciais .env não foram copiadas para as worktrees. |
| A08 · 16h14 | Inventário do cofre Obsidian | Bloqueado | Diretório informado e notas de referência ausentes no perfil acessível. Registro mantido no repositório. |

Próxima verificação: confirmar na demo isolada a gravação pelo chat, o saldo e a leitura administrativa.

## Execução de 9 de dezembro de 2026, 16h23–17h10 (Claude Code, integrador)

A sessão Codex foi interrompida com trabalho não commitado em três worktrees. Por decisão do usuário, o Claude Code assumiu a integração. A ferramenta `claude` CLI continua ausente do PATH (A06). A auditoria independente foi feita por um agente Claude separado, somente leitura, sem acesso às conclusões do integrador.

| ID / hora | Ambiente e comando | Resultado | Evidência e consequência |
|---|---|---|---|
| A09 · 16h24 | `git commit` nas worktrees qv-api, qv-dados, qv-portal e na árvore principal | Aprovado | Checkpoints `ba8b701`, `35235e8`, `0acc284`, `bbae698`. `git fetch`: origin/main sem commits novos. Merges sem conflito. |
| A10 · 16h26 | `npm run build` após o merge | Reprovado → corrigido | Faltavam `src/portal.css`, `src/pages/inscricao-chat.css` e a prop `cursoSelecionado`. Arquivos criados e prop adicionada. |
| A11 · 16h28 | `npm test` | Reprovado → corrigido | 10 falhas: fixtures com datas fixas vencidas e regras novas (lotada fecha; sem lista de espera nova). Fixtures relativas ao relógio; testes ajustados à regra, sem enfraquecer asserções (vencedor único na última vaga). |
| A12 · 16h31 | Demo: aberto, repetição, chave reaproveitada, duplicado, futuro, encerrado, lotado, cancelado, em andamento, inexistente, sem vínculo, sem confirmação, Origin externo, `/inscricao` legado, admin sem sessão | Aprovado | 201 → 200 com o mesmo protocolo; 409 nos demais estados; 400 sem vínculo; 403 de origem externa; 404 no fluxo legado; 401 na gestão. |
| A13 · 16h32 | Demo: 10 inscrições simultâneas para 6 vagas | Aprovado | 6× 201 e 4× 409; a turma passa a "Vagas esgotadas". |
| A14 · 16h32 | `npm run demo:seed -- --restaurar` | Aprovado | Vagas da turma 5 voltam a 7. |
| A15 · 16h40 | `node --test tests/demo-flow.test.js` | Reprovado → corrigido | O E2E revelou que "Corrigir meu vínculo" perdia a turma escolhida. Corrigido em PreInscricao.tsx. |
| A16 · 16h42 | Seed duas vezes (teste) | Aprovado | A segunda execução não regrava. ≥5 abertas, 2 futuras, 1 lotada, 1 cancelada, unicidade, integridade referencial, cronologia, só `@example.com`. |
| A17 · 16h42 | E2E do chat em navegador real (390 px) | Aprovado | Pessoa inelegível bloqueada sem dados; "eu trablaho em vitoria" é aceito; retomada após reload; clique duplo grava uma inscrição; protocolo igual ao do banco; vagas −1; indicadores e CSV reconciliados; CSV sem e-mails; código de gestão de uso único. |
| A18 · 16h45 | `scripts/capturas.cjs` em 6 larguras | Aprovado | Sem erros de console, falhas de rede ou rolagem horizontal. `docs/evidencias/depois`. |
| A19 · 16h50 | Auditoria independente (agente Claude) | 8 achados | Detalhes abaixo. O agente também registrou `npm test` com 49 aprovados, 0 falhas e 4 pulados. |
| A20 · 16h55 | Pedido do usuário: manter o design atual dele | Aplicado | Restaurados os componentes de origin/main (78f9a34). A reescrita do Codex fica em `implementacao/qv-portal`. Alterações apenas em detalhes: elegibilidade no hero, no catálogo e no detalhe; lotada sem lista de espera; turmas abertas primeiro; assistente com a paleta do portal. |
| A21 · 17h05 | `npm run build`, `npm test`, capturas | Aprovado | 53 testes: 49 aprovados, 0 falhas, 4 pulados (Firebase real, `TEST_FIREBASE`). |

### Pareceres da auditoria independente

| Achado | Gravidade | Tratamento |
|---|---|---|
| A1: indicadores calculavam a situação sem o modo demo e divergiam do catálogo em ofertas com requisitos ou sem período | Média | Corrigido (`demo-indicators.js` usa `{ demo: true }` e o relógio do catálogo) |
| A2: relógio controlado não chegava a `/api/chat/inscricoes` nem a `/chat` | Baixa | Corrigido (`clock()` em server.js) |
| A3: o quiz do Vitoruga recomendava turmas fechadas | Baixa | Corrigido (filtra `aceita_inscricoes` e vagas) |
| A4: o quiz de interesse (fora da demo) pede contato antes do vínculo, e o servidor não valida vínculo | Média | **Pendente.** Rota desativada na demo. Requer decisão sobre o fluxo de avisos |
| A5: a mensagem do admin contradizia a regra de encerramento | Baixa | Corrigido |
| A6: validações de nome e e-mail diferentes entre cliente e servidor | Baixa | Corrigido (mesmas regras) |
| A7: a demo não envia Content-Security-Policy | Baixa | **Pendente.** Os HTML do admin usam scripts inline. Exige teste antes de ativar |
| A8: nome e endereço não são mascarados antes do Groq (fora da demo) | Baixa | **Pendente.** Documentado. Na demo, a IA está desligada |

O agente confirmou: elegibilidade no servidor, transação e idempotência, estados, isolamento da demo, autenticação da gestão, CSRF e DNS rebinding, rate limit, CSV sem dados pessoais e logs sem dados pessoais. Ele criou uma inscrição de teste (QV-000145), removida pelo `--restaurar`.

### Riscos residuais

Elegibilidade autodeclarada. O hero, o "Como funciona" e o Sobre restaurados do design do usuário afirmam "gratuitos, com certificado", "Programa oficial da Prefeitura" e usam a marca da Prefeitura. O prompt pede confirmação institucional para essas afirmações, e a decisão cabe ao usuário. Os testes Playwright antigos (`tests/e2e`) não foram reexecutados. Lighthouse e o leitor de tela não foram executados.

Próxima ação: o usuário valida o design em http://127.0.0.1:4173 e decide sobre as afirmações institucionais (A4 e A7 em seguida).

## Revisão visual de 9 de dezembro de 2026, por volta das 17h40

| ID | Achado (usuário + inspeção) | Tratamento | Evidência |
|---|---|---|---|
| V01 | Hero: CTA duplicado no cabeçalho, título genérico, descrição e caixa de elegibilidade repetidas e desalinhadas, contador solto no canto, ícone solto no balão | Bloco único centralizado; o cabeçalho leva ao assistente; ícone removido | `inicio-*.png` |
| V02 | Páginas internas sem referência a Vitória | Ilustrações em traço que já estavam no projeto, com legenda | `detalhe-*`, `sobre-*`, `assistente-*` |
| V03 | Fotos de curso genéricas e repetidas: temas da demo sem foto caíam na mesma imagem | Temas realinhados às fotos reais; as 7 turmas abertas têm fotos distintas; fechadas em cinza | `inicio-1440.png` |
| V04 | No celular, o botão do Vitoruga cobria o contador do hero | Espaço inferior no hero | `inicio-375.png` |
| V05 | Capturas de página inteira sem as imagens lazy | O script rola a página antes da captura | `scripts/capturas.cjs` |

Pendências: as fotos de "administração" e "confecção" são imagens de banco, e as ilustrações de Vitória têm 512 px. Para eliminar todas as repetições é preciso ter mais fotos reais de turmas (`public/imagem/proficao` + `scripts/fotos-cursos.cjs`). `npm test`: 49 aprovados, 0 falhas, 4 pulados.

## Fotografia e acabamento, 9 de dezembro de 2026, noite

O usuário autorizou buscar imagens na internet. Foram feitas buscas no Wikimedia Commons (cerca de 220 candidatas de Vitória) e no Openverse (cerca de 160 de cursos). Entraram só licenças CC0, domínio público, CC BY e CC BY-SA. Licenças NC e ND foram excluídas. Uma série de panificação feita em unidade prisional foi descartada por respeito ao contexto. Os downloads passaram pela API oficial, com miniaturas de alta resolução, não pelos originais.

| ID | Verificação | Resultado |
|---|---|---|
| F01 | Licença de cada foto lida do `extmetadata` do Commons e gravada em `src/lib/photoCredits.json` | 17 de 17 com autoria, licença e fonte. Página `/creditos` |
| F02 | Mapeamento das 14 turmas da demo para fotos | 14 fotos distintas, nenhuma externa |
| F03 | Capturas em 6 larguras e 5 páginas, com espera para carregar as imagens lazy | Sem erros de console, falhas de rede ou rolagem horizontal |
| F04 | `npm run build` e `npm test` | Build aprovado. 49 aprovados, 0 falhas, 4 pulados |

Limites: as fotos de turmas da internet não são do Qualifica Vix (os créditos dizem isso). As obrigações de CC BY-SA para obras derivadas (recorte e compressão) estão atendidas pela atribuição e pela indicação de modificação na página de créditos. Peso total das fotos de Vitória: 5,5 MB em 24 arquivos, carregados por `srcset` e de forma lazy.

## Fase 2 — Diagnóstico da área administrativa, 10 de dezembro de 2026

Integrador: Claude Code. Segunda avaliação: agente Claude independente, somente leitura, sem credenciais nem dados pessoais no pedido. Capturas "antes" em `docs/evidencias/admin-antes/` (login, indicadores, menu, inscritos, interessados, cursos, relatórios, FAQ a 1440 px).

### Inventário e decisão por funcionalidade

| Peça atual | Função | Decisão | Justificativa |
|---|---|---|---|
| `admin/login.html` + `src/admin/login.ts` (Firebase Auth ou código de uso único na demo) | Entrada | Substituir | O pedido exige e-mail e senha cadastrados no banco, com perfis. Firebase Auth guarda a senha fora do banco do sistema e não tem papéis. |
| `server/admin-auth.js`, `server/demo-auth.js`, `server/admin-access.json` | Sessão admin binária | Substituir | Sem papéis (`admin-auth.js:21`), logout só apaga o cookie, sem limite de tentativas; `admin-access.json` versiona um UID real. |
| `menu.html` (KPIs + CRUD de turma + configurações) | Gestão de turmas | Reorganizar e expandir | Regras de publicação, janela, bloqueio de vagas abaixo das reservas e exclusão protegida são preservadas no servidor; a tela vira o módulo Turmas com assistente guiado. |
| `cursos.html` (monitoramento) | Ocupação | Consolidar | Repete dados do menu; vai para o painel e para Turmas. |
| `inscritos.html` (lista, ficha, situação final, PDF, Excel, link de certificado) | Inscrições | Aprimorar | Sem máquina de estados, sem justificativa, sem autor, exporta a inscrição inteira (CPF, RG, deficiência). |
| `interessados.html` | Demanda sem vaga | Preservar a função | Integrada à Lista de espera e demanda; mantém os 5 status. |
| `relatorios.html` | Perfil (gênero, raça, faixa etária, PcD, bairro, objetivo) | Expandir | Vira um modelo da central de relatórios com PDF institucional; o "Excel" atual exporta dados brutos. |
| `faq.html` | CRUD da FAQ do chat | Reorganizar | Passa para a Central do chatbot, com histórico de alterações na auditoria. |
| `indicadores.html` + `demo-indicators.js` | Ocupação/vínculo reconciliados, CSV protegido | Promover | Base de cálculo e proteção contra fórmulas reaproveitadas nos relatórios. |
| `confirmarMatricula` (`inscritos.js:694`) | Nenhum botão usa | Remover | Código morto. |
| `prazo_confirmacao_horas` | Configurável, nunca usado | Preservar o campo e implementar | Usado para a pendência "validação atrasada". |
| `/certificado/:id` e pesquisas por link | Link HMAC de 7 dias | Preservar e complementar | Certificados passam a ter registro, código e QR de validação; o link antigo continua funcionando. |

### Achados de segurança da segunda avaliação (todos conferidos)

| # | Achado | Tratamento planejado |
|---|---|---|
| S1 | Sem papéis: qualquer conta exporta tudo e muda limites; nada registra o autor | RBAC no servidor (`can(perm)`) e trilha de auditoria |
| S2 | Excel e `/api/admin/inscricoes` enviam a inscrição inteira | Projeção por papel; exportações com colunas fixas e mínimas |
| S3 | `protectPages` contornável com `/%61dmin/` e `/Admin/` (confirmado pelo agente) | Área administrativa servida só por rota autenticada com caminho normalizado |
| S4 | Mutação administrativa em produção sem conferência de Origin | Conferência de Origin em todo método não seguro de `/api/gestao` |
| S5 | Logout não revoga; sem expiração por inatividade | Sessões no banco (hash), revogação, inatividade de 30 min, validade de 8 h |
| S6 | CDN sem versão/SRI em páginas com dados pessoais | Nova área sem CDN |
| S7 | `innerHTML` com mensagens | Nova área em React (escape por padrão) |
| S9 | Sem limite de tentativas no login | Limite por conta e por IP, bloqueio temporário |
| S10 | UID real em `admin-access.json` | Arquivo removido da árvore com a troca de autenticação (permanece no histórico; recomenda-se rotacionar) |

### Riscos de dados

O estado inteiro é um documento JSON (Firebase RTDB em produção, uma linha SQLite na demo). Decisão: separar em documentos próprios `seguranca` (equipe, sessões, tokens), `auditoria` (somente acréscimo) e `chatbot` (telemetria sem dados pessoais), para que senhas e sessões não trafeguem com o documento público e a telemetria não dispute a transação de vagas. Na demo, a auditoria grava na mesma transação SQLite da operação; no Firebase, logo após o commit (limitação registrada).
