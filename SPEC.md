# Especificação — Qualifica Vix (demonstração de proposta tecnológica)

## Visão e público

O Qualifica Vix reúne a oferta de qualificação profissional de um município e o acompanhamento das inscrições em um único lugar. Comunica qualificação, empregabilidade, inclusão e eficiência da gestão pública. Públicos: cidadãos, trabalhadores, gestores municipais, secretarias e equipes de TI.

**Situação institucional:** o usuário (responsável pelo projeto) confirmou em 09/12/2026 que os cursos são **gratuitos e oferecidos pela Prefeitura de Vitória**; o portal usa essa mensagem e a marca da Prefeitura. O ambiente de apresentação continua identificado como demonstrativo (dados fictícios). Certificados, benefícios e números oficiais seguem dependentes de confirmação.

## Regra de elegibilidade (obrigatória)

- Elegível: quem **mora** no município de Vitória (ES) **ou** quem **trabalha** em Vitória (mesmo morando em Vila Velha, Serra, Cariacica ou outra cidade).
- Inelegível: quem não tem nenhum desses vínculos. Grande Vitória ≠ Vitória.
- Não há critérios adicionais inventados. Idade mínima/máxima e pré-requisitos existem **por oferta** no cadastro; no ambiente demo, ofertas com requisitos específicos ficam como "Requisitos aguardam validação" e não abrem inscrição (dependem de validação institucional).
- Onde aparece: primeira dobra da página inicial (bloco junto ao CTA), cabeçalho do catálogo, página de detalhes ("Quem pode participar"), primeira mensagem do assistente.
- Onde é validada: servidor. `server/chat-enrollment.js` (demo: `vinculo ∈ {morador, trabalhador}`) e `server/citizen-service.js#validateEligibility` (fluxo cadastral real: município = Vitória/ES ou `trabalha_vitoria = sim`).
- Pessoa sem vínculo: o assistente explica cordialmente e encerra **antes** de pedir qualquer dado pessoal.

## Calendário, vagas e disponibilidade

Fonte única: `server/course-state.js#courseState`, consumida por catálogo, detalhe, chat, administração e indicadores. Fuso `America/Sao_Paulo`, relógio do servidor (injetável nos testes).

| Regra | Limite |
|---|---|
| Publicação (instante) | publicada a partir do instante, inclusive |
| Abertura de inscrição só com data | a partir de 00h00 do dia em Vitória, inclusive |
| Encerramento só com data | inclui o dia inteiro em Vitória |
| Encerramento com horário | fecha no instante informado (exclusivo) |
| Sem encerramento explícito | aceita até o último dia do curso (regra legada preservada) |
| Agenda incoerente (abertura ≥ encerramento, início > fim, encerramento após fim do curso, publicação ≥ encerramento) | "Oferta indisponível", nunca abre |

Ordem de situações: arquivado → aguardando publicação → cancelado → indisponível → encerrado (após o fim do curso) → inscrições em breve → inscrições encerradas / curso em andamento → **vagas esgotadas** → aberto.

- **Turma lotada fecha inscrições** (sem nova lista de espera). Registros antigos de suplência continuam visíveis à gestão. ⚠️ Confirmar com o município.
- Vagas ocupadas = inscrições titulares com status ativo (exclui cancelado, desistente, concluído etc.).
- A lista pública mostra turmas abertas, futuras, lotadas, canceladas e em andamento (sem CTA quando não aceitam inscrição). Turmas já encerradas ficam só no detalhe por ID.
- `/api/cursos-public*` responde `Cache-Control: no-store` para que vagas reflitam cada inscrição.

## Chatbot de inscrição (único canal)

Rota `/pre-inscricao/:id` (ou `/pre-inscricao/escolher`). Todos os CTAs "Inscrever-se" e "Assistente" levam a ela, já com o curso quando houver.

1. Saudação em pt-BR + regra de elegibilidade + pergunta de vínculo (botões ou texto livre; tolera erros como "trablaho em vitoria"; perguntas e frases ambíguas não são tomadas como declaração).
2. Seleção de turma entre ofertas **reais** do banco com `aceita_inscricoes` e vagas > 0; busca por nome/área; "Atualizar turmas".
3. Ficha da oferta com datas de inscrição e de aulas, modalidade, local, vagas e requisitos.
4. Dados mínimos (demo): nome fictício e e-mail `@example.com`. Aviso de privacidade e revisão antes do envio. "Trocar de turma", "Corrigir dados", "Cancelar conversa" preservam o contexto.
5. Confirmação: `POST /api/chat/inscricoes` com chave de idempotência (UUID). O servidor revalida vínculo, publicação, período, capacidade e duplicidade **dentro da transação** SQLite (`BEGIN IMMEDIATE`).
6. Sucesso só com protocolo `QV-000000` devolvido pelo banco. Repetir a mesma chave devolve o mesmo protocolo; mesma chave com outros dados → 409.
7. Falhas: 4xx mostram o motivo e recarregam a lista; rede/timeout/5xx pedem nova tentativa **com a mesma chave** (recupera o resultado sem duplicar). Botão travado contra clique duplo. Conversa guardada só na aba (sessionStorage) por 30 min.
8. No ambiente demo o assistente não usa LLM (regras determinísticas). Fora do demo, o Vitoruga usa Groq apenas para dúvidas, com catálogo público e dados pessoais mascarados; o modelo nunca decide elegibilidade, vagas ou sucesso.

Fora do modo demo, após escolher a turma, o assistente encaminha para o fluxo cadastral existente (`InscricaoCadastral`, CPF + OTP por e-mail), que grava via `POST /inscricao` com as mesmas regras de servidor.

## Modelo de dados (estado)

`cursos` (id, nome, vagas, status, datas de publicação/abertura/encerramento/início/término, local, modalidade, requisitos), `usuarios`, `preInscricoes` (curso_id, usuario_id, status, status_inscricao, vinculo, criado_em, aceite LGPD), `chatRecibos` (hash da chave → assinatura + protocolo), `configuracoes`. Provedores: Firebase Realtime Database (produção), memória (`DB_PROVIDER=local`), SQLite demo em `.qualifica-demo/cenario.sqlite` (marcado com `application_id`).

## APIs principais

| Método e rota | Acesso | Função |
|---|---|---|
| GET `/api/cursos-public`, `/api/cursos-public/:id`, `/:id/vagas` | público | catálogo com situação calculada |
| GET `/api/configuracoes-public` | público | `demonstracao`, limite por pessoa |
| POST `/api/chat/inscricoes` | público (demo, mesma origem, rate limit 60/10 min por IP) | inscrição transacional e idempotente |
| POST `/inscricao` | público (fora do demo) | inscrição cadastral com CPF |
| POST `/api/admin/login` | código local de uso único (demo) / Firebase Auth | sessão de gestão (cookie HttpOnly) |
| GET `/api/admin/demo/indicadores[.csv]` | gestão | agregados filtráveis por período, turma e situação |

## Indicadores (definições)

- Inscrições = registros no recorte (inclui canceladas, que podem ser filtradas por situação). Pessoas = `usuario_id` distintos.
- Capacidade = soma das vagas das turmas no recorte; ocupadas = titulares ativos; livres = vagas livres apenas de turmas abertas; ocupação = ocupadas / capacidade.
- Período filtra pela data de criação da inscrição em Vitória. Distribuições por área e por vínculo. CSV agregado por turma, sem dados pessoais, com proteção contra injeção de fórmulas.
- Todos os números da demo são fictícios e assim rotulados.

## Design system

O portal mantém o design de origin/main: `src/index.css`, com azul #00486C/#006DA8, dourado #D1AB66, DM Sans e Barlow Condensed. O assistente usa os mesmos tons em `src/pages/inscricao-chat.css`. Contraste calculado pela fórmula WCAG 2.x: #006DA8 sobre branco, 5,6:1; texto #53564F sobre #F4F7F9, 6,9:1; aviso #9A4B00 sobre #FDF0E1, 5,5:1; aberto #146844 sobre #E7F4EC, 6,0:1. Estados usam rótulos textuais, não só cor. Foco visível de 3 px, `prefers-reduced-motion` respeitado e alvos de toque de pelo menos 44 px no assistente.

### Referências visuais consultadas (09/12/2026)

- [Símbolos municipais](https://vitoria.es.gov.br/prefeitura/simbolos-municipais): bandeira com o brasão sobre fundo branco.
- [Manual do brasão, p. 4](https://vitoria.es.gov.br/download.php?id=563&tipo=1): especifica assinaturas do brasão em CMYK e Pantone; nenhum HEX de interface foi verificado. Por isso a paleta acima é proposta própria e os códigos do portal não são declarados como paleta oficial. ⚠️ O portal usa a marca da Prefeitura no cabeçalho e no rodapé. O uso depende de autorização institucional.

## Critérios de aceitação

1. Regra de elegibilidade visível na primeira dobra sem rolagem em 375–1920 px.
2. Pessoa sem vínculo é recusada sem informar dados; servidor recusa `vinculo` inválido.
3. Inscrição completa pelo chat retorna protocolo real, persiste, reduz vagas e aparece nos indicadores.
4. Futura, encerrada, lotada, cancelada e em andamento recusam no servidor e não exibem CTA.
5. Concorrência: N pedidos para K vagas → exatamente K vencedores. Mesma chave → mesmo protocolo.
6. Seed executado duas vezes não duplica; `--restaurar` recompõe datas relativas ao dia.
7. Gestão exige sessão; indicadores reconciliam com o banco; CSV sem dados pessoais.

## Requisitos que dependem de confirmação municipal

Lotação fecha ou abre lista de espera; aceitar inscrição após o início das aulas quando não há encerramento definido; comprovação de residência/trabalho (hoje autodeclaração); dados mínimos do fluxo real (CPF, RG, endereço); gratuidade, certificação e benefícios; prazo de retenção LGPD; identidade visual oficial e uso de marca.

## Fase 2 — Portal de Gestão Municipal (10/12/2026)

### Princípios

- A área pública e o chatbot continuam como estão: o chatbot é o único canal de inscrição do cidadão e só aceita quem **mora ou trabalha em Vitória (ES)**.
- Toda regra e todo número saem do servidor (`server/gestao/dominio.js` + `server/course-state.js`), no horário de Vitória. Painel, pendências, relatórios e exportações usam as mesmas funções.
- Toda alteração administrativa grava autor, data, ação, diferenças (antes → depois) e justificativa na trilha de auditoria. Senhas, hashes, tokens e documentos nunca entram na trilha.

### Autenticação e sessão (`server/gestao/auth.js`)

- E-mail e senha cadastrados no banco (documento `seguranca`), não OAuth. Gmail e e-mails institucionais funcionam; só entra quem foi cadastrado por um superadministrador.
- E-mail normalizado (minúsculas, sem espaços); no Gmail, pontos e `+sufixo` contam como o mesmo endereço para impedir duplicidade.
- Senha: Argon2id (Node 24 `crypto.argon2`, 19 MiB, 2 passagens), mínimo de 10 caracteres, recusa senhas comuns e senhas que contêm o e-mail.
- Sessão: cookie `qv_gestao` HttpOnly, SameSite=Strict, Secure em produção; o banco guarda só o SHA-256 do token. Validade de 8 h e expiração após 30 min sem uso. Sair revoga a sessão; trocar ou redefinir a senha encerra as demais.
- Bloqueio de 15 min após 5 senhas incorretas; limite por IP no login, na recuperação e na redefinição. Mensagem de erro idêntica para e-mail inexistente e senha errada; conta desativada só é revelada depois da senha correta.
- Recuperação: link com token aleatório de uso único válido por 30 min (na demo, impresso no terminal do servidor como "caixa de saída simulada"). Resposta idêntica para e-mails cadastrados ou não.
- Troca obrigatória de senha para contas criadas com senha temporária. Estrutura de MFA preparada (`mfa.habilitado`), ativação dependente de homologação.
- CSRF: toda alteração em `/api/gestao` exige o cabeçalho `X-QV-Gestao: 1` e, quando presente, `Origin` igual ao servidor.

### Perfis (`server/gestao/perfis.js`)

| Perfil | Pode |
|---|---|
| Superadministrador | Tudo, incluindo usuários, configurações, auditoria e rotas antigas |
| Gestor municipal | Painel, indicadores, relatórios gerenciais, consulta de turmas, inscrições e cidadãos **sem** dados de contato |
| Coordenador de cursos | Cursos, turmas, instrutores, calendário, inscrições, frequência, certificados, FAQ do chatbot, relatórios nominais |
| Servidor operacional | Inscrições (validação, documentação, decisões), lista de espera, cidadãos com contato e correção cadastral |
| Instrutor | Somente as próprias turmas: alunos, chamada, encerramento e lista de presença |
| Auditor | Leitura de painel, relatórios gerenciais e trilha de auditoria, sem dados de contato |

### Modelo de dados (migração aditiva v2, `server/gestao/migracao.js`)

- `catalogo`: curso (oferta educacional) com área, carga horária, frequência mínima, ementa e situação (ativo, rascunho, arquivado).
- `cursos` continua sendo a **turma** pública (ids e rotas públicas inalterados), agora com `catalogo_id`, `codigo` (`VIX-AAAA-NNN`), `instrutor_id`, `dias_semana`, `cancelamento`, `reagendamentos`, `encerramento` e o novo status `rascunho`.
- `instrutores`, `chamadas` (uma por turma e data, com `P`/`F`/`J` por inscrição) e `certificados` (código `QV-XXXX-XXXX`, vias, revogação).
- Documentos separados do estado principal: `seguranca` (equipe, sessões, redefinições, acessos), `chatbot` (telemetria anônima), `limites` (contadores de requisições) e a trilha `auditoria` (somente acréscimo). Na demo, a trilha é gravada na mesma transação SQLite da operação.

### Situações da inscrição

Aguardando validação → Aguardando documentação → **Confirmada** (exige comprovante de residência ou de trabalho compatível com o vínculo declarado) → Concluída ou Não concluída (no encerramento, pela frequência mínima) · Lista de espera (não ocupa vaga; promoção por ordem de chegada quando há vaga livre) · Indeferida, Cancelada e Evadida (exigem justificativa e liberam a vaga). "Iniciada" é medida no chatbot (atendimentos sem desfecho). Transições inválidas são recusadas no servidor.

### Frequência, conclusão e certificado

- As aulas são calculadas pelos dias da semana entre início e fim, limitadas pela carga horária. Chamada só em dia de aula já ocorrido; todos os confirmados precisam ser marcados; falta justificada exige motivo e não conta como presença.
- Risco de evasão (transparente): abaixo da frequência mínima após 3 aulas, ou duas faltas seguidas sem justificativa.
- Encerramento da turma (após o último dia): frequência ≥ mínimo → Concluída; senão Não concluída.
- Certificado: só concluinte, só após o fim da turma, um válido por inscrição; código aleatório e QR para `/validar/CODIGO`; a validação pública mostra o nome abreviado. Revogação exige motivo e continua consultável. Na demo, o PDF leva marca d'água "documento demonstrativo — sem validade oficial"; nenhum certificado traz assinatura ou afirmação de validade oficial.

### Chatbot

- Telemetria anônima por etapa (`POST /api/chat/eventos`, identificador aleatório guardado como hash), desfechos (concluída, sem vínculo, fora do prazo, sem vaga, repetida, falha) e perguntas não entendidas com números e e-mails mascarados.
- Alterações em turmas valem na mensagem seguinte do chatbot (sem cache; testado de ponta a ponta).

### Relatórios (`server/gestao/relatorios.js`, `server/gestao/pdf.js`)

17 modelos (executivo, anual de resultados, comparativo entre períodos, inscrições, ocupação, demanda reprimida, bairros, elegibilidade, desempenho dos cursos, conclusão e evasão, certificados, perfil, chatbot, relatório individual de turma, frequência, lista de presença, matriculados). Cada modelo gera um documento estruturado único do qual saem prévia, PDF A4 (cabeçalho e rodapé institucionais, "Página X de Y", filtros aplicados, marca de demonstração e aviso LGPD), Excel e CSV. Modelos nominais exigem `relatorios.pessoais`; toda exportação e toda visualização nominal entram na auditoria.
