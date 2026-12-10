# Alterações

## 2026-12-10 — Portal de Gestão Municipal (Fase 2) e refinamento final

### Gestão
- Equipe com e-mail e senha no banco (Argon2id), sessões revogáveis, bloqueio, recuperação por link de uso único e troca obrigatória de senha temporária.
- Seis perfis com permissões verificadas no servidor; instrutor restrito às próprias turmas; trilha de auditoria somente acréscimo.
- Telas: visão geral, pendências, inscrições (máquina de estados, lote, gaveta de decisão), lista de espera, cidadãos e ficha, chatbot, cursos, turmas e página da turma, assistente de turma com conflitos de horário, calendário, frequência no celular, certificados com QR e validação pública em /validar, instrutores e unidades, relatórios (17 modelos, prévia A4, PDF, Excel, CSV), indicadores, equipe e permissões, auditoria e configurações.
- Seed demonstrativo coerente: 500 cidadãos, 25 cursos, 40 turmas, ~780 inscrições, frequência, certificados e atendimentos.
- Páginas e autenticação antigas do painel substituídas; endereços antigos redirecionam.

### Refinamento
- Marcas Qualifica Vix e Prefeitura com transparência real e variantes para fundo escuro (originais preservados).
- Login: foto em domínio público com o nome do local; sem selos e blocos redundantes; envio compatível com o preenchimento automático.
- Um único controle de menu (Ctrl+B); textos internos removidos das telas; relatórios com títulos naturais e nota discreta da base.
- Painel: comparação anual correta e só com base comparável; "Alunos cursando".

### Inscrição
- Volta a inscrição interativa original com o Vitoruga (CPF, CEP, dados e protocolo), também na demonstração; regra de elegibilidade na primeira mensagem.
- Vitoruga flutuante responde saudações, pedidos de ajuda, elegibilidade, gratuidade e a FAQ da equipe.
- Área pública sem menções a dados fictícios; botão "Fazer inscrição" volta a levar ao catálogo.

### Segurança e integridade (auditoria independente)
- Nove achados do Codex corrigidos com testes de regressão (C1–C9 em auditoria.md).


## 2026-12-09 — Entrega Qualifica Vix (demonstração)

### Integração
- Recuperado o histórico local do VixCursos. A versão recebida ficou preservada no checkpoint 06f62ff e a base oficial integrada foi 78f9a34.
- Trabalho não commitado da sessão Codex interrompida salvo em commits `wip(...)` por área e integrado na branch `entrega/qualifica-vix`.

### Regras de negócio (servidor)
- `course-state.js`: fonte única de situação com fuso de Vitória; limites inclusivos documentados; agenda incoerente vira "Oferta indisponível"; turma lotada fecha inscrições; cancelado e em andamento distintos; encerramento explícito governa, sem ele vale até o último dia do curso.
- `chat-enrollment.js` + `POST /api/chat/inscricoes` (demo): vínculo obrigatório, revalidação na transação, idempotência por chave, protocolo real.
- Inscrição cadastral (`/inscricao`) reusa a mesma lógica de vagas e requisito de idade da oferta.
- Catálogo público sem cache compartilhado e sem turmas já encerradas na lista.
- Vitoruga deixa de afirmar gratuidade, certificado e contatos não confirmados.

### Demonstração
- Banco SQLite isolado, seed idempotente com datas relativas e `--restaurar`, servidor local restrito, acesso de gestão por código de uso único, indicadores e CSV agregados.

### Interface
- Mantido o design do portal de origin/main, a pedido do usuário. A reescrita do Codex está em `implementacao/qv-portal`.
- Regra de elegibilidade no hero, no catálogo e no detalhe. Turma lotada aparece como "Vagas esgotadas", sem botão. Turmas abertas aparecem primeiro. O quiz recomenda só turmas abertas.
- Assistente de inscrição (`PreInscricao.tsx`, `inscricao-chat.css`) com a paleta do portal (contraste AA calculado), transcrição das respostas e correção da perda da turma ao corrigir o vínculo.

### Interface — revisão visual (pedido do usuário)
- Hero reescrito em um único bloco centralizado: "Cursos gratuitos para quem faz Vitória." com a regra de elegibilidade na frase de apoio, um só CTA e o contador logo abaixo. Removidos a caixa solta, o rodapé de cantos e o ícone do balão do Vitoruga.
- O botão do cabeçalho deixa de repetir o CTA do hero e passa a abrir o assistente ("Fazer inscrição").
- Ilustrações de Vitória (Palácio Anchieta, Praça do Papa, Santuário de Santo Antônio, Terceira Ponte) como fundo discreto com legenda no detalhe, no Sobre, em "Como funciona", no assistente e no rodapé.
- Cenário demo realinhado às fotos reais do programa: cada turma aberta tem foto própria (cozinha da Escola Móvel, barbearia, elétrica, motos, enfermagem, carretas). Turmas fechadas aparecem em tons de cinza.
- "Como funciona" descreve o fluxo pelo assistente.

### Interface — fotografia de Vitória e acabamento premium
- 8 fotos de Vitória com licença livre (Wikimedia Commons): Terceira Ponte de noite e de dia, Curva da Jurema, Palácio Anchieta, Catedral, baía, Pedra da Cebola e Ilha do Boi. Saem em WebP de 640, 1280 e 1920 px, com ponto focal por foto.
- Tratamento com véu na cor da marca (`CityPhoto`): faixa "Feito para quem faz Vitória." acima do rodapé em todas as páginas, topo do detalhe que muda conforme a turma, Sobre com o skyline noturno, "Como funciona" com a Terceira Ponte e cartão-foto no assistente.
- 9 fotos reais de turmas brasileiras (MDS/Pronatec, Agência Brasília e outros, CC BY/BY-SA) substituem as fotos de banco e o link externo do Unsplash. As 14 turmas da demo têm 14 fotos distintas e o nome do curso tem prioridade sobre a categoria.
- O Sobre usa as fotos reais das carretas do programa, e o fundo do cadastro mostra a baía de Vitória.
- Página `/creditos` com autoria, licença e fonte de cada foto, com link no rodapé.

### Testes
- Fixtures com datas relativas; testes ajustados às regras novas (vencedor único na última vaga).
- Novo `tests/demo-flow.test.js`: seed idempotente e E2E do chat até os indicadores.
- `scripts/capturas.cjs`: capturas em 375–1920 px com verificação de console, rede e rolagem horizontal.
