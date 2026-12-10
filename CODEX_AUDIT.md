# Auditoria independente — Codex CLI

Execução: 10/12/2026, `codex exec -s read-only -m gpt-6.1-sol` (codex-cli 0.165.0), escopo do `CODEX_BRIEFING.md`. Saída integral abaixo, sem edição; classificação e correções em `auditoria.md`.

Encontrei **9 achados verificados: 6 altos e 3 médios**. Nenhum crítico confirmado. A auditoria foi somente leitura, com reproduções usando dados fictícios em memória e relógio fixado em 10/12/2026. Nenhum arquivo ou banco persistente foi alterado.

1. **ALTO — Login em andamento aceita senha já revogada.**  
   **Arquivo:** [server/gestao/auth.js:115](server/gestao/auth.js:115).  
   **Evidência:** a senha é conferida antes de `seguranca.mutate`; a transação reutiliza `correta` sem verificar se o hash mudou.  
   **Impacto:** uma redefinição pode encerrar as sessões e, logo depois, um login com a senha antiga criar outra sessão válida.  
   **Reprodução:** pausei o login antes da transação, redefini a senha e liberei o login. Redefinição, login antigo e consulta autenticada retornaram **200**.  
   **Correção recomendada:** verificar dentro da transação se a versão da credencial permanece igual à utilizada na conferência. Revalidar também o bloqueio da conta.  
   **Teste sugerido:** intercalar login com redefinição e geração de senha temporária; nenhuma sessão baseada na credencial anterior deve sobreviver.

2. **ALTO — Histórico do cidadão expõe contato a perfis sem permissão.**  
   **Arquivos:** [server/gestao/router.js:728](server/gestao/router.js:728) e [server/gestao/auditoria.js:4](server/gestao/auditoria.js:4).  
   **Evidência:** a ficha retorna entradas completas da auditoria sem aplicar `pii(req)`. Alterações de e-mail são armazenadas em claro.  
   **Impacto:** gestor e instrutor podem receber contatos que a projeção principal da ficha oculta.  
   **Reprodução:** alterei um e-mail como operador e consultei o cidadão como gestor. A ficha omitiu `email`, mas `historico[].alteracoes.email` revelou os endereços anterior e novo.  
   **Correção recomendada:** projetar o histórico conforme as permissões, removendo campos e valores de contato para quem não possui `cidadaos.pii`.  
   **Teste sugerido:** consultar, como gestor e instrutor autorizado àquele cidadão, históricos contendo alterações de e-mail e verificar a resposta completa.

3. **ALTO — Rotas auxiliares permitem ao instrutor consultar dados fora das próprias turmas.**  
   **Arquivo:** [server/gestao/router.js:211](server/gestao/router.js:211), também linhas **696–710** e **766–768**.  
   **Evidência:** `/instrutores`, `/cidadaos/duplicados` e `/interessados` não aplicam o escopo usado nas demais consultas. `/instrutores` ainda retorna o objeto inteiro, incluindo e-mail.  
   **Impacto:** quebra da restrição de acesso às próprias turmas e exposição de cidadãos e contatos externos ao escopo.  
   **Reprodução:** como instrutor, obtive **14 e-mails de instrutores, 21 turmas alheias, 6 ocorrências de pessoas fora do escopo nos duplicados e 28 interessados**, todos com **200**.  
   **Correção recomendada:** aplicar escopo e projeção em cada rota; exigir uma permissão específica quando a funcionalidade precisar de consulta global.  
   **Teste sugerido:** criar dois instrutores com turmas e cidadãos distintos e verificar isolamento em todas as rotas auxiliares.

4. **ALTO — Novas turmas perdem os requisitos definidos no catálogo.**  
   **Arquivo:** [server/gestao/router.js:268](server/gestao/router.js:268).  
   **Evidência:** `validarTurma` copia descrição, ementa e competências, mas omite `pre_requisitos`, `idade_min` e `idade_max`. A disponibilidade consulta esses campos na turma.  
   **Impacto:** a turma pode abrir inscrições ignorando restrições do curso; na demo, contorna o bloqueio obrigatório de requisitos pendentes.  
   **Reprodução:** criei uma turma vinculada a catálogo com pré-requisito e idade mínima. A criação retornou **201**, os campos ficaram ausentes e `courseState` retornou **`aberto`, `aceita_inscricoes: true`**.  
   **Correção recomendada:** resolver os requisitos do catálogo no servidor ou copiá-los explicitamente para a turma, com uma regra clara para atualizações.  
   **Teste sugerido:** criar turmas de cursos com cada restrição e conferir disponibilidade pública e recusa da inscrição.

5. **ALTO — Frequência parcial permite conclusão e certificado.**  
   **Arquivos:** [server/gestao/dominio.js:70](server/gestao/dominio.js:70), [server/gestao/router.js:474](server/gestao/router.js:474) e [server/gestao/certificados.js:66](server/gestao/certificados.js:66).  
   **Evidência:** a frequência divide presenças somente pelas marcações existentes. `confirmar: true` permite encerrar com chamadas ausentes; a emissão usa o mesmo percentual incompleto.  
   **Impacto:** uma única presença pode sustentar conclusão e certificação de uma turma inteira.  
   **Reprodução:** em uma turma de **14 aulas**, mantive apenas uma chamada com presença. O encerramento retornou **200**, com **17 concluintes**, e a emissão de certificado retornou **201**.  
   **Correção recomendada:** impedir certificação enquanto houver frequência necessária sem apuração, ou definir tratamento explícito para aulas sem registro que não infle o percentual.  
   **Teste sugerido:** uma presença em 14 aulas não deve produzir frequência de conclusão nem certificado válido.

6. **ALTO — Salvar chamada após o encerramento apaga registros anteriores.**  
   **Arquivo:** [server/gestao/router.js:527](server/gestao/router.js:527).  
   **Evidência:** a escrita aceita somente alunos atualmente `matriculado` e substitui integralmente `chamada.registros`. Após a conclusão, esse conjunto pode estar vazio.  
   **Impacto:** perda de frequência histórica e divergência com conclusões e certificados já emitidos.  
   **Reprodução:** enviei `PUT` de uma chamada encerrada com `registros: {}`. A API retornou **200** e a chamada passou de **26 marcações para zero**.  
   **Correção recomendada:** bloquear alterações após encerramento ou implementar correção controlada que preserve participantes históricos e reavalie resultados afetados. Registrar diferenças na auditoria.  
   **Teste sugerido:** salvar uma chamada encerrada não pode apagar marcações nem deixar certificados incompatíveis com a frequência.

7. **MÉDIO — Exportação nominal contorna `relatorios.pessoais`.**  
   **Arquivo:** [server/gestao/router.js:570](server/gestao/router.js:570).  
   **Evidência:** CSV e XLSX de inscrições exigem apenas `inscricoes.ver`, embora incluam nome, protocolo, bairro, vínculo e certificado. Os relatórios nominais exigem permissão adicional.  
   **Impacto:** gestor e auditor conseguem exportar listas nominais apesar da restrição aplicada na central de relatórios.  
   **Reprodução:** como gestor, `/api/gestao/inscricoes.csv` retornou **200**, com cabeçalho nominal e centenas de registros.  
   **Correção recomendada:** exigir `relatorios.pessoais` para essas exportações e manter `cidadaos.pii` como requisito adicional para contato.  
   **Teste sugerido:** gestor e auditor devem receber recusa; perfis autorizados devem exportar apenas as colunas permitidas.

8. **MÉDIO — Transição individual permite furar a lista de espera.**  
   **Arquivo:** [server/gestao/router.js:602](server/gestao/router.js:602).  
   **Evidência:** a transição `lista_espera → pendente_validacao` verifica capacidade, mas não a posição na fila. A rota específica de promoção respeita a ordem.  
   **Impacto:** decisões individuais ou em lote podem reservar vagas para pessoas que chegaram depois.  
   **Reprodução:** promovi a segunda pessoa pela rota `/inscricoes/:id/situacao`; recebi **200**, enquanto a primeira permaneceu em `lista_espera`.  
   **Correção recomendada:** centralizar a promoção em uma função transacional que imponha a ordem de chegada em todos os caminhos.  
   **Teste sugerido:** tentar promover a segunda pessoa, individualmente e em lote, enquanto a primeira aguarda; ambas as tentativas devem ser recusadas.

9. **MÉDIO — Endpoint público aceita inscrição concluída sem transação de inscrição.**  
   **Arquivos:** [server/server.js:156](server/server.js:156) e [server/gestao/chatbot.js:36](server/gestao/chatbot.js:36).  
   **Evidência:** `/api/chat/eventos` aceita `etapa: "concluido"` do cliente; o evento define o desfecho usado nos indicadores sem exigir protocolo.  
   **Impacto:** qualquer cliente pode inflar inscrições concluídas e conversão do chatbot.  
   **Reprodução:** um UUID novo com essa etapa retornou **204** e gerou **1 concluído**, enquanto o total de inscrições permaneceu **783**.  
   **Correção recomendada:** reservar o desfecho de sucesso ao servidor, após confirmação da transação; limitar os eventos públicos às etapas de navegação.  
   **Teste sugerido:** eventos públicos de conclusão devem ser recusados ou ignorados; somente inscrições persistidas devem alimentar esse indicador.

As verificações de controle retornaram **403** para mutação sem o cabeçalho anti-CSRF e **401** para consulta de inscrições sem sessão. Não executei build nem a suíte completa, para preservar o escopo somente leitura. O cofre Obsidian informado não estava disponível neste ambiente.

## Revisão das correções (commit fe7207e)

Execução: 10/12/2026, mesma configuração (somente leitura). Saída integral:

- **C1 — resolvido:** a transação revalida o hash da senha e o bloqueio da conta. `server/gestao/auth.js:123–124`.
- **C2 — resolvido:** novos contatos são mascarados na auditoria; o histórico anterior é filtrado conforme a permissão. `server/gestao/auditoria.js:4`; `server/gestao/router.js:743`.
- **C3 — resolvido:** instrutor recebe 403 nas três rotas auxiliares; e-mail exige permissão. `server/gestao/router.js:212–215, 710, 782`.
- **C4 — resolvido:** criação e edição da turma copiam pré-requisitos e limites de idade do catálogo. `server/gestao/router.js:273`.
- **C5 — resolvido:** conclusão e emissão consideram as aulas realizadas no denominador; chamadas ausentes não inflam o percentual. `server/gestao/dominio.js:84–87`; `server/gestao/certificados.js:66`.
- **C6 — resolvido:** encerramento bloqueia alterações; antes dele, marcações de participantes que saíram são preservadas. `server/gestao/router.js:530, 544–546`.
- **C7 — resolvido:** CSV e XLSX exigem também `relatorios.pessoais`; contatos continuam condicionados a `cidadaos.pii`. `server/gestao/router.js:577–580`.
- **C8 — resolvido:** a função usada nas decisões individuais e em lote verifica o primeiro da fila dentro da transação. `server/gestao/router.js:609–613`.
- **C9 — resolvido:** o endpoint público ignora `concluido`; o servidor registra sucesso após a transação de inscrição. `server/server.js:145–146, 160`.

**Novos problemas introduzidos:** nenhum confirmado.

Validação somente leitura: os 10 testes de regressão passaram com armazenamento adaptado em memória e relógio fixo, sem gravar arquivos.