# Qualifica Vix

Use Node 24 e npm. O cliente usa React, TypeScript e Vite. O Express hospeda a API, o bundle e o painel administrativo. O Firebase Realtime Database é o provedor configurável da aplicação. A demonstração usa armazenamento local isolado.

- Consulte SPEC.md para as regras e TASKS.md para trabalhos em andamento.
- Faça o fetch antes de integrar. Preserve o trabalho local em checkpoint. Use uma worktree por área e revise o diff integrado.
- Mantenha as decisões de disponibilidade e a gravação da inscrição no servidor. Revalide os dados na transação. O chat só confirma ao receber o protocolo dessa transação.
- Rode os testes com dados fictícios e relógio controlado quando a data for relevante. Credenciais, identificadores reais e arquivos de ambiente ficam fora dos commits, logs e evidências.
- O agente de API cuida das regras, o de dados cuida do cenário e das métricas e o de interface cuida dos caminhos do cidadão. O integrador testa o fluxo inteiro desde o catálogo até o relatório. Registre separadamente os pareceres de cada ferramenta realmente usada.
- Conclua cada etapa com revisão de código, execução dos testes aplicáveis, evidência em auditoria.md e commit local. Instalação, execução e recuperação ficam em RELEASE.md.
