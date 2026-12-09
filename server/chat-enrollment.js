const { createHash } = require('node:crypto');
const { courseState, occupiedSeats } = require('./course-state');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const hash = value => createHash('sha256').update(value).digest('hex');
const nextId = rows => rows.reduce((last, row) => Math.max(last, Number(row.id)), 0) + 1;

function demoEnrollment(state, input, now = Date.now()) {
    if (!['morador', 'trabalhador'].includes(input?.vinculo)) {
        fail(400, 'A inscrição é exclusiva para quem mora ou trabalha em Vitória (ES).');
    }
    const { curso_id, confirmado, chave, vinculo } = input;
    if (confirmado !== true) fail(400, 'Confirme os dados e o aviso de privacidade antes de enviar.');
    if (!Number.isSafeInteger(curso_id) || curso_id < 1) fail(400, 'Selecione uma oferta do catálogo.');
    if (typeof chave !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(chave)) fail(400, 'A identificação da solicitação é inválida.');
    const nome = typeof input.nome === 'string' ? input.nome.trim() : '';
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    if (nome.length < 2 || nome.length > 120 || /[\p{C}<>]/u.test(nome)) fail(400, 'Informe um nome fictício de 2 a 120 caracteres.');
    if (email.length > 254 || !/^[a-z0-9][a-z0-9._+-]{0,63}@example\.com$/.test(email)) fail(400, 'Use um e-mail fictício com o domínio example.com.');
    const requestKey = hash(chave.toLowerCase());
    const signature = hash(JSON.stringify([curso_id, nome, email, vinculo]));
    const previous = state.chatRecibos?.[requestKey];
    if (previous) {
        if (previous.signature !== signature) fail(409, 'Esta solicitação já foi usada com outros dados.');
        return { created: false, receipt: previous.receipt };
    }
    const course = state.cursos.find(c => c.id === curso_id);
    if (!course) fail(404, 'Oferta não encontrada.');
    const free = Number(course.vagas) - occupiedSeats(state.preInscricoes, curso_id);
    const status = courseState({ ...course, vagas_disponiveis: Math.max(0, free) }, now, true);
    if (!status.publicado) fail(404, 'Oferta não encontrada.');
    if (state.preInscricoes.some(i => i.curso_id === curso_id && String(i.email || '').trim().toLowerCase() === email && i.status !== 'cancelado')) {
        fail(409, 'Já existe uma inscrição para esse e-mail nesta oferta.');
    }
    if (!status.aceita_inscricoes) fail(409, `Esta oferta não recebe inscrições agora. ${status.situacao_label}.`);
    const createdAt = new Date(now).toISOString();
    const id = nextId(state.preInscricoes);
    const profile = { nome, email, vinculo, mora_vitoria: vinculo === 'morador' ? 'sim' : 'nao',
        trabalha_vitoria: vinculo === 'trabalhador' ? 'sim' : 'nao' };
    let user = state.usuarios.find(u => u.email?.trim().toLowerCase() === email);
    if (!user) {
        user = { ...profile, id: nextId(state.usuarios), criado_em: createdAt };
        state.usuarios.push(user);
    }
    state.preInscricoes.push({ ...profile, id, usuario_id: user.id, curso_id, origem: 'chat_demo',
        status: 'pendente_validacao', status_inscricao: 'titular', situacao_final: 'inscrito', matricula_confirmada: 0,
        aceitou_aviso_lgpd: true, timestamp_aceite_lgpd: createdAt, criado_em: createdAt });
    const receipt = { protocolo: `QV-${String(id).padStart(6, '0')}`, curso_id };
    state.chatRecibos ||= {};
    state.chatRecibos[requestKey] = { signature, receipt };
    return { created: true, receipt };
}

module.exports = { demoEnrollment };
