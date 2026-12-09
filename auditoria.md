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
