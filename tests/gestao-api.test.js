// Portal de Gestão: autenticação da equipe, permissões no servidor, fluxos de turma, inscrição, frequência,
// certificado, chatbot e relatórios, sobre o cenário demonstrativo em SQLite temporário.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDemoStore } = require('../server/demo-store');
const { createDemoState, createDemoDocs } = require('../server/demo-seed');
const { demoApp, definirSenhasDemo } = require('../scripts/demo');
const { localDay } = require('../server/course-state');

let server, db, base, directory, senhas;
const sessoes = {};
const relDay = n => new Date(Date.parse(localDay() + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

before(async () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'qv-gestao-'));
    db = openDemoStore({ directory, initialize: true });
    db.seed(() => createDemoState(), true, s => createDemoDocs(s));
    senhas = Object.fromEntries((await definirSenhasDemo(db)).map(c => [c.email, c.senha]));
    server = (await demoApp(db)).listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
    server.closeAllConnections();
    await new Promise(r => server.close(r));
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
});

async function api(quem, metodo, rota, corpo, extra = {}) {
    const headers = { 'Content-Type': 'application/json', ...(metodo !== 'GET' ? { 'X-QV-Gestao': '1', Origin: base } : {}), ...(quem && sessoes[quem] ? { Cookie: sessoes[quem] } : {}), ...extra };
    const res = await fetch(base + rota, { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined, redirect: 'manual' });
    const tipo = res.headers.get('content-type') || '';
    const body = tipo.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, body, headers: res.headers };
}
async function entrar(email, senha = senhas[email]) {
    const r = await api(null, 'POST', '/api/gestao/sessao', { email, senha });
    if (r.status === 200) sessoes[email] = r.headers.get('set-cookie').split(';')[0];
    return r;
}

test('Login por e-mail e senha: sucesso, senha incorreta genérica, conta desativada, cookie seguro', async () => {
    const ok = await entrar('admin@example.com');
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('set-cookie'), /HttpOnly/);
    assert.match(ok.headers.get('set-cookie'), /SameSite=Strict/);
    assert.equal(ok.body.usuario.perfil, 'superadmin');
    assert.equal(ok.body.usuario.senha, undefined, 'nunca devolve o hash');
    const errada = await entrar('coordenacao@example.com', 'senha-errada-123');
    const inexistente = await entrar('ninguem@example.com', 'senha-errada-123');
    assert.equal(errada.status, 401); assert.equal(inexistente.status, 401);
    assert.equal(errada.body.error, inexistente.body.error, 'mensagem não revela se a conta existe');
    const desativado = await entrar('desativado@example.com');
    assert.equal(desativado.status, 403);
    assert.match(desativado.body.error, /desativada/);
    const sem = await api(null, 'GET', '/api/gestao/painel');
    assert.equal(sem.status, 401);
    const gmail = await entrar('ADMIN@Example.com ', senhas['admin@example.com']);
    assert.equal(gmail.status, 200, 'e-mail normalizado (maiúsculas e espaços)');
});

test('Bloqueio após 5 senhas incorretas e desbloqueio pelo superadministrador', async () => {
    for (let n = 0; n < 4; n++) assert.equal((await entrar('auditoria@example.com', 'errada-' + n + 'xyzw')).status, 401);
    assert.equal((await entrar('auditoria@example.com', 'errada-5xyzw')).status, 423);
    assert.equal((await entrar('auditoria@example.com')).status, 423, 'mesmo a senha certa é recusada durante o bloqueio');
    await entrar('admin@example.com');
    const lista = await api('admin@example.com', 'GET', '/api/gestao/usuarios');
    const auditor = lista.body.usuarios.find(u => u.email === 'auditoria@example.com');
    assert.ok(auditor.bloqueado_ate);
    assert.equal((await api('admin@example.com', 'POST', `/api/gestao/usuarios/${auditor.id}/desbloquear`)).status, 200);
    assert.equal((await entrar('auditoria@example.com')).status, 200);
});

test('CSRF: alteração sem o cabeçalho próprio ou de outra origem é recusada', async () => {
    await entrar('coordenacao@example.com');
    const semCabecalho = await fetch(base + '/api/gestao/chatbot/faq', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: sessoes['coordenacao@example.com'] }, body: JSON.stringify({ pergunta: 'Pergunta de teste', resposta: 'Resposta de teste' }) });
    assert.equal(semCabecalho.status, 403);
    const outraOrigem = await api('coordenacao@example.com', 'POST', '/api/gestao/chatbot/faq', { pergunta: 'Pergunta de teste', resposta: 'Resposta de teste' }, { Origin: 'https://evil.example' });
    assert.equal(outraOrigem.status, 403);
});

test('Permissões no servidor por perfil e escopo do instrutor', async () => {
    for (const e of ['gestora@example.com', 'atendimento@example.com', 'instrutora@example.com', 'auditoria@example.com', 'coordenacao@example.com']) assert.equal((await entrar(e)).status, 200, e);
    // Gestor: indicadores sim, criar turma não, dados pessoais não.
    assert.equal((await api('gestora@example.com', 'GET', '/api/gestao/painel')).status, 200);
    assert.equal((await api('gestora@example.com', 'POST', '/api/gestao/turmas', {})).status, 403);
    const insc = await api('gestora@example.com', 'GET', '/api/gestao/inscricoes?por_pagina=10');
    assert.equal(insc.status, 200);
    assert.ok(insc.body.linhas.every(l => l.email === undefined), 'gestor não recebe e-mail');
    assert.equal((await api('gestora@example.com', 'GET', '/api/gestao/usuarios')).status, 403);
    assert.equal((await api('gestora@example.com', 'GET', '/api/gestao/auditoria')).status, 403);
    // Operador: decide inscrições e vê contato; não gerencia usuários nem turmas.
    const op = await api('atendimento@example.com', 'GET', '/api/gestao/inscricoes?por_pagina=10');
    assert.ok(op.body.linhas.some(l => l.email), 'operador vê contato');
    assert.equal((await api('atendimento@example.com', 'GET', '/api/gestao/usuarios')).status, 403);
    assert.equal((await api('atendimento@example.com', 'PUT', '/api/gestao/configuracoes', { prazo_confirmacao_horas: 10 })).status, 403);
    // Auditor: auditoria sim, nenhuma alteração.
    assert.equal((await api('auditoria@example.com', 'GET', '/api/gestao/auditoria')).status, 200);
    assert.equal((await api('auditoria@example.com', 'POST', '/api/gestao/inscricoes/1/situacao', { para: 'cancelado', justificativa: 'teste de auditor' })).status, 403);
    // Instrutor: somente as próprias turmas.
    const turmas = await api('instrutora@example.com', 'GET', '/api/gestao/turmas');
    assert.ok(turmas.body.length > 0 && turmas.body.every(t => t.instrutor_id === 1));
    const todas = (await api('coordenacao@example.com', 'GET', '/api/gestao/turmas')).body;
    const alheia = todas.find(t => t.instrutor_id && t.instrutor_id !== 1);
    assert.equal((await api('instrutora@example.com', 'GET', `/api/gestao/turmas/${alheia.id}`)).status, 404);
    assert.equal((await api('instrutora@example.com', 'GET', '/api/gestao/painel')).status, 403);
    // Rotas antigas: só superadministrador.
    assert.equal((await api('coordenacao@example.com', 'GET', '/api/admin/inscricoes')).status, 403);
    await entrar('admin@example.com');
    assert.equal((await api('admin@example.com', 'GET', '/api/admin/stats')).status, 200);
});

test('Turma: assistente valida datas e conflito de instrutor, publica, e o chatbot passa a oferecer', async () => {
    await entrar('coordenacao@example.com');
    const base = { catalogo_id: 15, local_id: 5, modalidade_id: 1, vagas: 18, data_inicio: relDay(20), data_termino: relDay(50), dias_semana: [2, 4], horario_inicio: '19:00', horario_termino: '21:30', data_abertura_inscricao: relDay(-1), data_encerramento_inscricao: relDay(15), carga_horaria: 30 };
    const invertida = await api('coordenacao@example.com', 'POST', '/api/gestao/turmas', { ...base, data_termino: relDay(10) });
    assert.equal(invertida.status, 400);
    const turmas = (await api('coordenacao@example.com', 'GET', '/api/gestao/turmas')).body;
    const ocupada = turmas.find(t => t.instrutor_id && t.fase === 'em_andamento');
    const conflito = await api('coordenacao@example.com', 'POST', '/api/gestao/turmas/validar', { ...base, instrutor_id: ocupada.instrutor_id, data_inicio: ocupada.data_inicio, data_termino: ocupada.data_termino, dias_semana: ocupada.dias_semana, horario_inicio: ocupada.horario_inicio, horario_termino: ocupada.horario_termino, data_abertura_inscricao: relDay(-30), data_encerramento_inscricao: ocupada.data_termino });
    assert.ok(conflito.body.erros.some(e => /instrutor já leciona/.test(e)), JSON.stringify(conflito.body));
    const criada = await api('coordenacao@example.com', 'POST', '/api/gestao/turmas', { ...base, nome: 'Excel avançado noturno', publicacao: 'publicar', confirmar_avisos: true });
    assert.equal(criada.status, 201, JSON.stringify(criada.body));
    const publica = await (await fetch(`${base_()}/api/cursos-public/${criada.body.id}`)).json();
    assert.equal(publica.situacao, 'aberto');
    const chat = await (await fetch(base_() + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'excel avançado' }) })).json();
    assert.match(chat.reply, /Excel avançado noturno/);
    // Atualização refletida imediatamente no chatbot (sem cache).
    const edit = await api('coordenacao@example.com', 'PUT', `/api/gestao/turmas/${criada.body.id}`, { ...base, nome: 'Excel avançado para comércio', confirmar_avisos: true });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    const chat2 = await (await fetch(base_() + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'excel avançado' }) })).json();
    assert.match(chat2.reply, /Excel avançado para comércio/);
    const aud = (await db.auditLog.list()).find(a => a.acao === 'turma.editar' && a.entidade_id === criada.body.id);
    assert.ok(aud?.alteracoes?.nome, 'auditoria registra o antes e depois');
});
const base_ = () => base;

test('Inscrições: confirmação exige comprovante compatível, vagas e lista de espera respeitadas, lote parcial', async () => {
    await entrar('atendimento@example.com');
    const lista = (await api('atendimento@example.com', 'GET', '/api/gestao/inscricoes?situacao=pendente_validacao&por_pagina=100')).body.linhas;
    const alvo = lista.find(l => l.vinculo === 'morador');
    const sem = await api('atendimento@example.com', 'POST', `/api/gestao/inscricoes/${alvo.id}/situacao`, { para: 'matriculado' });
    assert.equal(sem.status, 400);
    const errado = await api('atendimento@example.com', 'POST', `/api/gestao/inscricoes/${alvo.id}/situacao`, { para: 'matriculado', comprovacao: 'trabalho' });
    assert.equal(errado.status, 409);
    const ok = await api('atendimento@example.com', 'POST', `/api/gestao/inscricoes/${alvo.id}/situacao`, { para: 'matriculado', comprovacao: 'residencia' });
    assert.equal(ok.status, 200);
    const semJust = await api('atendimento@example.com', 'POST', `/api/gestao/inscricoes/${alvo.id}/situacao`, { para: 'cancelado' });
    assert.equal(semJust.status, 400);
    // Turma lotada: promover da fila só ocupa vagas livres; a turma 23 tem uma vaga liberada.
    const t23 = (await api('atendimento@example.com', 'GET', '/api/gestao/turmas/23')).body.turma;
    assert.equal(t23.livres, 1);
    const prom = await api('atendimento@example.com', 'POST', '/api/gestao/turmas/23/promover', {});
    assert.equal(prom.body.promovidas, 1);
    assert.equal((await api('atendimento@example.com', 'POST', '/api/gestao/turmas/23/promover', {})).status, 409);
    const fila = (await api('atendimento@example.com', 'GET', '/api/gestao/inscricoes?turma=23&situacao=lista_espera&por_pagina=100')).body.linhas;
    const volta = await api('atendimento@example.com', 'POST', `/api/gestao/inscricoes/${fila[0].id}/situacao`, { para: 'pendente_validacao', justificativa: 'tentar furar a fila' });
    assert.equal(volta.status, 409, 'sem vaga livre não sai da lista de espera');
    const s = await db.readState();
    const { occupiedSeats } = require('../server/course-state');
    for (const c of s.cursos) assert.ok(occupiedSeats(s.preInscricoes, c.id) <= c.vagas, `turma ${c.id} acima da capacidade`);
    const pend = (await api('atendimento@example.com', 'GET', '/api/gestao/inscricoes?situacao=pendente_validacao&por_pagina=5')).body.linhas.map(l => l.id);
    const lote = await api('atendimento@example.com', 'POST', '/api/gestao/inscricoes/lote', { ids: [...pend.slice(0, 2), fila[0].id], para: 'aguardando_documentacao', justificativa: 'Solicitar comprovante' });
    assert.equal(lote.body.sucesso, 2); assert.equal(lote.body.falhas, 1);
});

test('Frequência, encerramento, certificado com QR e validação pública com revogação', async () => {
    await entrar('instrutora@example.com');
    const freq = (await api('instrutora@example.com', 'GET', '/api/gestao/frequencia')).body;
    const turma = freq.turmas.find(t => t.fase === 'em_andamento' && t.aulas_sem_registro.length) || freq.turmas.find(t => t.aulas_sem_registro.length);
    assert.ok(turma, 'instrutora tem aula sem registro');
    const data = turma.aulas_sem_registro[0];
    const chamada = (await api('instrutora@example.com', 'GET', `/api/gestao/turmas/${turma.id}/chamada/${data}`)).body;
    const matriculados = chamada.alunos.filter(a => a.situacao === 'matriculado');
    const incompleta = await api('instrutora@example.com', 'PUT', `/api/gestao/turmas/${turma.id}/chamada/${data}`, { registros: { [matriculados[0].inscricao_id]: 'P' } });
    assert.equal(incompleta.status, 400);
    const registros = Object.fromEntries(matriculados.map((a, n) => [a.inscricao_id, n === 0 ? 'J' : 'P']));
    assert.equal((await api('instrutora@example.com', 'PUT', `/api/gestao/turmas/${turma.id}/chamada/${data}`, { registros })).status, 400, 'falta justificada exige motivo');
    assert.equal((await api('instrutora@example.com', 'PUT', `/api/gestao/turmas/${turma.id}/chamada/${data}`, { registros, justificativas: { [matriculados[0].inscricao_id]: 'Atestado médico' } })).status, 200);
    const futura = (await api('instrutora@example.com', 'GET', `/api/gestao/turmas/${turma.id}`)).body.aulas.find(a => !a.realizada);
    if (futura) assert.equal((await api('instrutora@example.com', 'PUT', `/api/gestao/turmas/${turma.id}/chamada/${futura.data}`, { registros })).status, 409);
    // Turma recém-encerrada (39): encerrar exige confirmação por haver aula sem chamada.
    await entrar('coordenacao@example.com');
    const t39 = (await api('coordenacao@example.com', 'GET', '/api/gestao/turmas/39')).body.turma;
    if (t39.aulas_sem_registro.length) assert.equal((await api('coordenacao@example.com', 'POST', '/api/gestao/turmas/39/encerrar', {})).status, 409);
    const enc = await api('coordenacao@example.com', 'POST', '/api/gestao/turmas/39/encerrar', { confirmar: true });
    assert.equal(enc.status, 200);
    assert.ok(enc.body.concluido > 0);
    const certs = (await api('coordenacao@example.com', 'GET', '/api/gestao/certificados?turma=39')).body;
    const aptos = certs.aptos.filter(a => a.turma_id === 39);
    assert.equal(aptos.length, enc.body.concluido);
    const emit = await api('coordenacao@example.com', 'POST', '/api/gestao/certificados', { inscricao_ids: aptos.map(a => a.inscricao_id) });
    assert.equal(emit.status, 201);
    const codigo = emit.body.emitidos[0];
    assert.match(codigo, /^QV-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const dupl = await api('coordenacao@example.com', 'POST', '/api/gestao/certificados', { inscricao_ids: [aptos[0].inscricao_id] });
    assert.equal(dupl.status, 409);
    const valida = await (await fetch(`${base}/api/certificados/validar/${codigo}`)).json();
    assert.equal(valida.valido, true); assert.equal(valida.demonstrativo, true);
    assert.equal(valida.email, undefined); assert.match(valida.participante, /\.$/, 'nome abreviado na validação pública');
    assert.equal((await api('coordenacao@example.com', 'POST', `/api/gestao/certificados/${codigo}/revogar`, { motivo: 'curto' })).status, 400);
    assert.equal((await api('coordenacao@example.com', 'POST', `/api/gestao/certificados/${codigo}/revogar`, { motivo: 'Emitido para a pessoa errada na conferência.' })).status, 200);
    const revogado = await (await fetch(`${base}/api/certificados/validar/${codigo}`)).json();
    assert.equal(revogado.valido, false); assert.equal(revogado.status, 'revogado');
    assert.equal((await fetch(`${base}/api/certificados/validar/QV-0000-0000`)).status, 404);
    // Turma futura não pode ser encerrada nem gerar concluintes.
    assert.equal((await api('coordenacao@example.com', 'POST', '/api/gestao/turmas/8/encerrar', { confirmar: true })).status, 409);
});

test('Relatórios: números iguais ao painel, PII só com permissão, exportações CSV/XLSX com auditoria', async () => {
    await entrar('gestora@example.com');
    const painel = (await api('gestora@example.com', 'GET', '/api/gestao/painel')).body;
    const exec = (await api('gestora@example.com', 'GET', '/api/gestao/relatorios/executivo')).body;
    const kpi = rotulo => exec.secoes[0].itens.find(i => i.rotulo === rotulo).valor;
    assert.equal(kpi('Inscrições'), painel.totais.inscricoes.toLocaleString('pt-BR'));
    assert.equal(kpi('Certificados'), painel.totais.certificados.toLocaleString('pt-BR'));
    const modelos = (await api('gestora@example.com', 'GET', '/api/gestao/relatorios')).body.map(m => m.id);
    assert.ok(!modelos.includes('lista_presenca'), 'gestor não gera listas nominais');
    assert.equal((await api('gestora@example.com', 'GET', '/api/gestao/relatorios/matriculados')).status, 404);
    for (const id of modelos) {
        const extra = id === 'comparativo' ? `?de=${relDay(-60)}&ate=${relDay(-1)}&de_b=${relDay(-120)}&ate_b=${relDay(-61)}` : '';
        const r = await api('gestora@example.com', 'GET', `/api/gestao/relatorios/${id}${extra}`);
        assert.equal(r.status, 200, `${id}: ${JSON.stringify(r.body).slice(0, 200)}`);
        assert.ok(r.body.secoes.length, id);
    }
    const ocup = (await api('gestora@example.com', 'GET', '/api/gestao/relatorios/ocupacao')).body;
    const tabela = ocup.secoes.find(s => s.tipo === 'tabela');
    assert.equal(tabela.totais.vagas, tabela.linhas.reduce((s, l) => s + l.vagas, 0));
    const csv = await api('gestora@example.com', 'GET', '/api/gestao/relatorios/ocupacao?formato=csv');
    assert.equal(csv.status, 200);
    assert.ok(!/@example\.com/.test(csv.body.toString()), 'CSV gerencial sem e-mail');
    const xlsx = await api('gestora@example.com', 'GET', '/api/gestao/relatorios/executivo?formato=xlsx');
    assert.equal(xlsx.body.subarray(0, 2).toString(), 'PK');
    await entrar('coordenacao@example.com');
    const lista = await api('coordenacao@example.com', 'GET', '/api/gestao/relatorios/lista_presenca?turma=14');
    assert.equal(lista.status, 200); assert.equal(lista.body.confidencial, true);
    const log = await db.auditLog.list();
    assert.ok(log.some(a => a.acao === 'relatorio.exportar' && a.ator.perfil === 'gestor'), 'exportação registrada');
    assert.ok(log.some(a => a.acao === 'relatorio.visualizar' && a.entidade_id === 'lista_presenca'), 'lista nominal registrada');
});

test('Recuperação e troca de senha por token temporário de uso único', async () => {
    const logs = [];
    const original = console.log;
    console.log = (...a) => { logs.push(a.join(' ')); };
    let r;
    try { r = await api(null, 'POST', '/api/gestao/senha/esqueci', { email: 'atendimento@example.com' }); } finally { console.log = original; }
    assert.equal(r.status, 202);
    const desconhecido = await api(null, 'POST', '/api/gestao/senha/esqueci', { email: 'ninguem@example.com' });
    assert.equal(desconhecido.status, 202); assert.equal(desconhecido.body.mensagem, r.body.mensagem, 'resposta idêntica');
    const token = /redefinir-senha#([a-f0-9]{64})/.exec(logs.join('\n'))[1];
    assert.equal((await api(null, 'POST', '/api/gestao/senha/redefinir', { token, nova: 'curta' })).status, 400);
    assert.equal((await api(null, 'POST', '/api/gestao/senha/redefinir', { token, nova: 'Pinheiro-Azul-Jardim-77' })).status, 200);
    assert.equal((await api(null, 'POST', '/api/gestao/senha/redefinir', { token, nova: 'Outra-Senha-Forte-88' })).status, 400, 'token de uso único');
    assert.equal((await api('atendimento@example.com', 'GET', '/api/gestao/eu')).status, 401, 'sessões antigas encerradas');
    assert.equal((await entrar('atendimento@example.com', 'Pinheiro-Azul-Jardim-77')).status, 200);
    const troca = await api('atendimento@example.com', 'POST', '/api/gestao/senha/alterar', { atual: 'Pinheiro-Azul-Jardim-77', nova: 'Castelo-Verde-Ilha-2026' });
    assert.equal(troca.status, 200);
    const doc = await db.doc('seguranca').read();
    assert.ok(doc.equipe.every(u => !u.senha || u.senha.startsWith('$argon2id$')), 'somente hashes Argon2id');
    assert.ok(!JSON.stringify(doc).includes('Castelo-Verde-Ilha-2026'));
    assert.ok(!JSON.stringify(await db.auditLog.list()).includes('Castelo-Verde'), 'senha nunca vai para a auditoria');
});

test('Superadministrador cria usuário com senha temporária, troca obrigatória e último superadmin protegido', async () => {
    await entrar('admin@example.com');
    const criado = await api('admin@example.com', 'POST', '/api/gestao/usuarios', { nome: 'Servidora Nova', email: 'Servidora.Nova+teste@gmail.com', perfil: 'operador' });
    assert.equal(criado.status, 201);
    const dup = await api('admin@example.com', 'POST', '/api/gestao/usuarios', { nome: 'Duplicada', email: 'servidoranova@gmail.com', perfil: 'operador' });
    assert.equal(dup.status, 409, 'Gmail com pontos e +sufixo conta como o mesmo e-mail');
    assert.equal((await entrar('servidora.nova+teste@gmail.com', criado.body.senha_temporaria)).status, 200);
    const bloqueada = await api('servidora.nova+teste@gmail.com', 'GET', '/api/gestao/painel');
    assert.equal(bloqueada.status, 403); assert.equal(bloqueada.body.code, 'troca_senha');
    const self = (await api('admin@example.com', 'GET', '/api/gestao/eu')).body.usuario;
    assert.equal((await api('admin@example.com', 'PATCH', `/api/gestao/usuarios/${self.id}`, { ativo: false })).status, 409);
});
