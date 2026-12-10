// Regressão dos achados da auditoria independente (CODEX_AUDIT.md, C1–C9) e da conciliação de ocupação.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { openDemoStore } = require('../server/demo-store');
const { createDemoState, createDemoDocs } = require('../server/demo-seed');
const { demoApp, definirSenhasDemo } = require('../scripts/demo');
const { hashSenha } = require('../server/gestao/senhas');

let server, db, base, directory, senhas, gancho = null;
const sessoes = {};

before(async () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'qv-regressao-'));
    db = openDemoStore({ directory, initialize: true });
    db.seed(() => createDemoState(), true, s => createDemoDocs(s));
    senhas = Object.fromEntries((await definirSenhasDemo(db)).map(c => [c.email, c.senha]));
    // Permite intercalar uma operação exatamente antes da próxima transação do documento de segurança.
    const embrulhado = { ...db, doc: nome => { const d = db.doc(nome); return { read: d.read, mutate: async op => { if (nome === 'seguranca' && gancho) { const g = gancho; gancho = null; await g(); } return d.mutate(op); } }; } };
    server = (await demoApp(embrulhado)).listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); db.close(); fs.rmSync(directory, { recursive: true, force: true }); });

async function api(quem, metodo, rota, corpo) {
    const headers = { 'Content-Type': 'application/json', ...(metodo !== 'GET' ? { 'X-QV-Gestao': '1', Origin: base } : {}), ...(quem && sessoes[quem] ? { Cookie: sessoes[quem] } : {}) };
    const res = await fetch(base + rota, { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined });
    const tipo = res.headers.get('content-type') || '';
    return { status: res.status, body: tipo.includes('json') ? await res.json() : await res.text(), headers: res.headers };
}
async function entrar(email, senha = senhas[email]) {
    const r = await api(null, 'POST', '/api/gestao/sessao', { email, senha });
    if (r.status === 200) sessoes[email] = r.headers.get('set-cookie').split(';')[0];
    return r;
}

test('C1: senha trocada entre a conferência e a transação não abre sessão', async () => {
    const novoHash = await hashSenha('Outra-Senha-Segura-2026');
    gancho = () => db.doc('seguranca').mutate(d => { d.equipe.find(u => u.email === 'auditoria@example.com').senha = novoHash; });
    const r = await entrar('auditoria@example.com');
    assert.equal(r.status, 401, 'credencial antiga não pode criar sessão');
    const doc = await db.doc('seguranca').read();
    assert.ok(!doc.sessoes.some(s => s.usuario_id === doc.equipe.find(u => u.email === 'auditoria@example.com').id));
});

test('C2: histórico do cidadão não revela contato a quem não tem permissão de dados pessoais', async () => {
    await entrar('atendimento@example.com'); await entrar('gestora@example.com');
    const pessoa = (await api('atendimento@example.com', 'GET', '/api/gestao/cidadaos?por_pagina=10')).body.linhas[0];
    const antigo = pessoa.email;
    assert.equal((await api('atendimento@example.com', 'PATCH', `/api/gestao/cidadaos/${pessoa.id}`, { email: 'novo.contato.c2@example.com', justificativa: 'Correção pedida pela pessoa' })).status, 200);
    const ficha = await api('gestora@example.com', 'GET', `/api/gestao/cidadaos/${pessoa.id}`);
    assert.equal(ficha.status, 200);
    const texto = JSON.stringify(ficha.body);
    assert.ok(!texto.includes('novo.contato.c2') && !texto.includes(antigo), 'nenhum e-mail na resposta do gestor');
    assert.ok(!JSON.stringify(await db.auditLog.list()).includes('novo.contato.c2'), 'trilha guarda o contato protegido');
});

test('C3: instrutor não consulta rotas auxiliares fora das próprias turmas', async () => {
    await entrar('instrutora@example.com');
    for (const rota of ['/api/gestao/instrutores', '/api/gestao/cidadaos/duplicados', '/api/gestao/interessados']) assert.equal((await api('instrutora@example.com', 'GET', rota)).status, 403, rota);
    await entrar('gestora@example.com');
    const lista = (await api('gestora@example.com', 'GET', '/api/gestao/instrutores')).body;
    assert.ok(lista.length && lista.every(i => i.email === undefined), 'gestor vê instrutores sem e-mail');
});

test('C4: turma nova herda os requisitos do curso e a disponibilidade os considera', async () => {
    await entrar('coordenacao@example.com');
    const curso = (await api('coordenacao@example.com', 'GET', '/api/gestao/cursos')).body.find(c => c.id === 22);
    assert.equal((await api('coordenacao@example.com', 'PUT', '/api/gestao/cursos/22', { ...curso, pre_requisitos: 'Ensino fundamental completo' })).status, 200);
    const dia = n => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const criada = await api('coordenacao@example.com', 'POST', '/api/gestao/turmas', { catalogo_id: 22, local_id: 4, modalidade_id: 1, vagas: 20, data_inicio: dia(30), data_termino: dia(60), dias_semana: [6], horario_inicio: '08:00', horario_termino: '12:00', data_abertura_inscricao: dia(-1), data_encerramento_inscricao: dia(20), publicacao: 'publicar', confirmar_avisos: true });
    assert.equal(criada.status, 201, JSON.stringify(criada.body));
    const publica = await (await fetch(`${base}/api/cursos-public/${criada.body.id}`)).json();
    assert.equal(publica.pre_requisitos, 'Ensino fundamental completo');
    assert.equal(publica.aceita_inscricoes, false, 'na demonstração, requisitos ficam pendentes de validação');
});

test('C5 e C6: frequência parcial não conclui nem certifica; chamada de turma encerrada é imutável', async () => {
    await entrar('coordenacao@example.com');
    // Turma 39 (recém-encerrada): só a primeira chamada fica registrada, todos presentes.
    await db.mutate(s => {
        const chamadas = s.chamadas.filter(c => c.turma_id === 39).sort((a, b) => a.data.localeCompare(b.data));
        s.chamadas = s.chamadas.filter(c => c.turma_id !== 39 || c.id === chamadas[0].id);
        for (const k of Object.keys(chamadas[0].registros)) chamadas[0].registros[k] = 'P';
    });
    const enc = await api('coordenacao@example.com', 'POST', '/api/gestao/turmas/39/encerrar', { confirmar: true });
    assert.equal(enc.status, 200);
    assert.equal(enc.body.concluido, 0, 'uma presença em todas as aulas não conclui');
    const certs = await api('coordenacao@example.com', 'GET', '/api/gestao/certificados?turma=39');
    assert.equal(certs.body.aptos.filter(a => a.turma_id === 39).length, 0);
    const turma = (await api('coordenacao@example.com', 'GET', '/api/gestao/turmas/39')).body;
    const data = turma.aulas.find(a => a.registrada).data;
    const antes = (await db.readState()).chamadas.find(c => c.turma_id === 39 && c.data === data);
    const alterar = await api('coordenacao@example.com', 'PUT', `/api/gestao/turmas/39/chamada/${data}`, { registros: {} });
    assert.equal(alterar.status, 409);
    const depois = (await db.readState()).chamadas.find(c => c.turma_id === 39 && c.data === data);
    assert.deepEqual(depois.registros, antes.registros, 'marcações preservadas');
});

test('C7: exportação nominal de inscrições exige permissão de relatórios nominais', async () => {
    await entrar('gestora@example.com'); await entrar('atendimento@example.com');
    assert.equal((await api('gestora@example.com', 'GET', '/api/gestao/inscricoes.csv')).status, 403);
    const op = await api('atendimento@example.com', 'GET', '/api/gestao/inscricoes.csv');
    assert.equal(op.status, 200);
});

test('C8: a lista de espera só anda pela ordem de chegada, inclusive por decisão individual', async () => {
    await entrar('atendimento@example.com');
    const fila = (await api('atendimento@example.com', 'GET', '/api/gestao/inscricoes?turma=22&situacao=lista_espera&por_pagina=100&ordem=criado_em')).body.linhas;
    assert.ok(fila.length >= 2);
    const ocupante = (await api('atendimento@example.com', 'GET', '/api/gestao/inscricoes?turma=22&situacao=pendente_validacao&por_pagina=5')).body.linhas[0]
        || (await api('atendimento@example.com', 'GET', '/api/gestao/inscricoes?turma=22&situacao=aguardando_documentacao&por_pagina=5')).body.linhas[0];
    assert.equal((await api('atendimento@example.com', 'POST', `/api/gestao/inscricoes/${ocupante.id}/situacao`, { para: 'cancelado', justificativa: 'Desistência informada por telefone' })).status, 200);
    const segundo = await api('atendimento@example.com', 'POST', `/api/gestao/inscricoes/${fila[1].id}/situacao`, { para: 'pendente_validacao', justificativa: 'Tentativa fora da ordem' });
    assert.equal(segundo.status, 409);
    const primeiro = await api('atendimento@example.com', 'POST', `/api/gestao/inscricoes/${fila[0].id}/situacao`, { para: 'pendente_validacao', justificativa: 'Primeiro da fila' });
    assert.equal(primeiro.status, 200);
});

test('C9: evento público não registra inscrição concluída no chatbot', async () => {
    await entrar('gestora@example.com');
    const antes = (await api('gestora@example.com', 'GET', '/api/gestao/chatbot')).body.totais.concluidos;
    const r = await fetch(base + '/api/chat/eventos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessao: crypto.randomUUID(), etapa: 'concluido', curso_id: 1 }) });
    assert.equal(r.status, 204);
    assert.equal((await api('gestora@example.com', 'GET', '/api/gestao/chatbot')).body.totais.concluidos, antes);
});

test('Relatório de ocupação usa o mesmo recorte do painel', async () => {
    await entrar('gestora@example.com');
    const painel = (await api('gestora@example.com', 'GET', '/api/gestao/painel')).body.totais;
    const rel = (await api('gestora@example.com', 'GET', '/api/gestao/relatorios/ocupacao')).body;
    const tabela = rel.secoes.find(s => s.tipo === 'tabela');
    assert.equal(tabela.totais.vagas, painel.vagas_ofertadas);
    assert.equal(tabela.totais.ocupadas, painel.vagas_preenchidas);
});

test('Painel: sem variação percentual quando o período anterior não tem base comparável', async () => {
    await entrar('gestora@example.com');
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const ano = (await api('gestora@example.com', 'GET', `/api/gestao/painel?de=${hoje.slice(0, 4)}-01-01&ate=${hoje}`)).body;
    assert.equal(ano.comparacao.de, `${Number(hoje.slice(0, 4)) - 1}-01-01`, 'ano comparado com o mesmo intervalo do ano anterior');
    assert.equal(ano.comparacao.comparavel, false, 'o programa não operava no ano anterior inteiro');
    assert.ok(ano.totais.alunos_ativos >= 0);
});
