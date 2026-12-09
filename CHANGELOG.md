# Alterações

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

### Testes
- Fixtures com datas relativas; testes ajustados às regras novas (vencedor único na última vaga).
- Novo `tests/demo-flow.test.js`: seed idempotente e E2E do chat até os indicadores.
- `scripts/capturas.cjs`: capturas em 375–1920 px com verificação de console, rede e rolagem horizontal.
