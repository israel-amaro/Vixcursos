const crypto = require('node:crypto');
const { createLocalDb, createLocalState } = require('../../server/local-db');
const { localDay } = require('../../server/course-state');
// Datas relativas ao relógio do teste: as turmas da fixture continuam futuras em qualquer dia de execução.
const relDay = (days, now = Date.now()) => new Date(Date.parse(localDay(now) + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);

function adminFixture() {
    const state = createLocalState();
    Object.assign(state.cursos[0], { nome: 'Turma de teste', vagas: 2, data_inicio: relDay(20), data_termino: relDay(60) });
    Object.assign(state.cursos[1], { data_inicio: relDay(20), data_termino: relDay(60) });
    const person = { cpf: '52998224725', nome: `Ana "Teste" D'Ávila <img src=x onerror=alert(1)>`, email: 'ana@example.invalid', telefone: '27999999999', bairro: 'Centro', municipio: 'Vitória', data_nascimento: '1995-04-15', genero: 'Feminino', raca_cor: 'Parda', escolaridade: 'Ensino médio', possui_necessidade_especial: 'nao' };
    state.usuarios = [{ id: 1, ...person }];
    state.preInscricoes = [
        { id: 1, ...person, curso_id: 1, status: 'pendente_validacao', situacao_final: 'inscrito', status_inscricao: 'titular', matricula_confirmada: 0, criado_em: '2026-10-01T12:00:00Z', aceitou_aviso_lgpd: true },
        { id: 2, cpf: '11144477735', nome: 'Bruno Teste', curso_id: 1, status: 'pendente_validacao', situacao_final: 'inscrito', status_inscricao: 'suplente', matricula_confirmada: 0, criado_em: '2026-10-02T12:00:00Z', genero: 'Masculino', bairro: 'Jardim Camburi', data_nascimento: '15/04/2008' },
    ];
    state.interessados = [{ id: 1, nome: 'Carla Teste', email: 'carla@example.invalid', whatsapp: '27988888888', perfil_curso: 'Beleza', curso_id: 1, origem: 'site_curso', status: 'aguardando', criado_em: '2026-10-01T12:00:00Z' }];
    return state;
}
// Sessão de superadministrador gravada direto no documento de segurança (sem senha): os testes das rotas
// antigas usam este cookie. A autenticação por senha é coberta em tests/gestao-api.test.js.
const TOKEN = crypto.randomBytes(32).toString('hex');
const cookie = `qv_gestao=${TOKEN}`;
async function equipar(db, perfil = 'superadmin') {
    const agora = Date.now();
    await db.doc('seguranca').mutate(doc => {
        doc.equipe = [{ id: 1, nome: 'Administração de teste', email: 'admin@example.invalid', perfil, ativo: true, senha: null }];
        doc.sessoes = [{ hash: crypto.createHash('sha256').update(TOKEN).digest('hex'), usuario_id: 1, criada_em: agora, expira_em: agora + 8 * 3600000, ultima_atividade: agora }];
    });
    return cookie;
}
function disableNotifications() {
    Object.assign(process.env, { EMAIL_USER: '', EMAIL_PASS: '', EMAIL_FROM: '', TWILIO_ACCOUNT_SID: '', TWILIO_AUTH_TOKEN: '' });
}
module.exports = { relDay, adminFixture, cookie, equipar, disableNotifications, createLocalDb };
