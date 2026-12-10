// Telemetria do atendimento pelo chatbot, sem dados pessoais: a sessão é um identificador aleatório
// (guardado só como hash), as perguntas não respondidas são mascaradas (números e e-mails removidos).
const { createHash } = require('node:crypto');
const { localDay } = require('../course-state');

const ETAPAS = ['inicio', 'escolha', 'curso', 'dados', 'confirmacao', 'concluido'];
const ROTULO_ETAPA = { inicio: 'Abriu o assistente', escolha: 'Escolhendo a turma', curso: 'Turma escolhida', dados: 'Informando os dados', confirmacao: 'Revisando para confirmar', concluido: 'Inscrição concluída' };
const DESFECHOS = { concluido: 'Inscrição concluída', inelegivel: 'Sem vínculo com Vitória', fora_prazo: 'Fora do período de inscrição', lotado: 'Turma sem vagas', duplicado: 'Inscrição repetida', erro: 'Falha técnica' };
const LIMITE_SESSOES = 20000;
const id = sessao => createHash('sha256').update('qv-chat|' + sessao).digest('hex').slice(0, 24);
const uuid = valor => typeof valor === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(valor);

function normalizarDoc(doc) { doc.sessoes ||= []; doc.perguntas ||= {}; doc.diario ||= {}; return doc; }

function registrarEvento(doc, { sessao, etapa, curso_id, desfecho }, now = Date.now()) {
    normalizarDoc(doc);
    if (!uuid(sessao)) return false;
    if (etapa && !ETAPAS.includes(etapa) && etapa !== 'inelegivel') return false;
    if (desfecho && !DESFECHOS[desfecho]) return false;
    const chave = id(sessao);
    const em = new Date(now).toISOString();
    let s = doc.sessoes.find(x => x.id === chave);
    if (!s) {
        s = { id: chave, inicio: em, ultima: em, etapa_max: 'inicio', desfecho: null, curso_id: null, eventos: 0 };
        doc.sessoes.push(s);
        if (doc.sessoes.length > LIMITE_SESSOES) doc.sessoes.splice(0, doc.sessoes.length - LIMITE_SESSOES);
    }
    s.ultima = em; s.eventos = Math.min(500, (s.eventos || 0) + 1);
    if (Number.isSafeInteger(curso_id) && curso_id > 0) s.curso_id = curso_id;
    if (etapa === 'inelegivel') s.desfecho = s.desfecho === 'concluido' ? s.desfecho : 'inelegivel';
    else if (etapa && ETAPAS.indexOf(etapa) > ETAPAS.indexOf(s.etapa_max)) s.etapa_max = etapa;
    if (desfecho && s.desfecho !== 'concluido') s.desfecho = desfecho;
    if (etapa === 'concluido') s.desfecho = 'concluido';
    return true;
}

function mascarar(texto) {
    return String(texto || '').replace(/[\w.+-]+@[\w.-]+/g, '[e-mail]').replace(/\d[\d\s.\-/]{2,}/g, '[número]').replace(/\s+/g, ' ').trim().slice(0, 140);
}
const chavePergunta = texto => mascarar(texto).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 [\]]/g, '').trim();

function registrarMensagem(doc, texto, entendida, now = Date.now()) {
    normalizarDoc(doc);
    const dia = localDay(now);
    const d = doc.diario[dia] ||= { mensagens: 0, nao_entendidas: 0 };
    d.mensagens++;
    if (!entendida) {
        d.nao_entendidas++;
        const chave = chavePergunta(texto);
        if (chave.length >= 3) {
            const p = doc.perguntas[chave] ||= { texto: mascarar(texto), total: 0, primeira: new Date(now).toISOString(), resolvida: false };
            p.total++; p.ultima = new Date(now).toISOString();
            if (p.resolvida) p.resolvida = false;
        }
        const chaves = Object.keys(doc.perguntas);
        if (chaves.length > 500) for (const k of chaves.sort((a, b) => doc.perguntas[a].total - doc.perguntas[b].total).slice(0, chaves.length - 500)) delete doc.perguntas[k];
    }
}

function resumo(doc, { de, ate, nomeTurma = () => null } = {}) {
    normalizarDoc(doc);
    const dentro = em => { const dia = localDay(em); return (!de || dia >= de) && (!ate || dia <= ate); };
    const sessoes = doc.sessoes.filter(s => dentro(s.inicio));
    const total = sessoes.length;
    const alcancou = etapa => sessoes.filter(s => ETAPAS.indexOf(s.etapa_max) >= ETAPAS.indexOf(etapa) || (etapa === 'concluido' && s.desfecho === 'concluido')).length;
    const funil = ETAPAS.map(etapa => ({ etapa, rotulo: ROTULO_ETAPA[etapa], total: alcancou(etapa) }));
    const abandono = ETAPAS.slice(0, -1).map(etapa => ({ etapa, rotulo: ROTULO_ETAPA[etapa], total: sessoes.filter(s => s.etapa_max === etapa && !s.desfecho).length }));
    const desfechos = Object.entries(DESFECHOS).map(([k, rotulo]) => ({ id: k, rotulo, total: sessoes.filter(s => s.desfecho === k).length }));
    const procura = new Map();
    for (const s of sessoes) if (s.curso_id) procura.set(s.curso_id, (procura.get(s.curso_id) || 0) + 1);
    const concluidos = sessoes.filter(s => s.desfecho === 'concluido').length;
    const diario = Object.entries(doc.diario).filter(([dia]) => (!de || dia >= de) && (!ate || dia <= ate));
    const mensagens = diario.reduce((s, [, d]) => s + d.mensagens, 0), naoEntendidas = diario.reduce((s, [, d]) => s + d.nao_entendidas, 0);
    const perguntas = Object.entries(doc.perguntas).map(([chave, p]) => ({ chave, ...p })).filter(p => !p.resolvida).sort((a, b) => b.total - a.total).slice(0, 25);
    return {
        totais: { atendimentos: total, concluidos, conversao: total ? concluidos / total : null, inelegiveis: sessoes.filter(s => s.desfecho === 'inelegivel').length,
            fora_prazo: sessoes.filter(s => s.desfecho === 'fora_prazo').length, lotados: sessoes.filter(s => s.desfecho === 'lotado').length,
            erros: sessoes.filter(s => s.desfecho === 'erro').length, abandonos: sessoes.filter(s => !s.desfecho).length,
            mensagens, nao_entendidas: naoEntendidas, taxa_entendimento: mensagens ? 1 - naoEntendidas / mensagens : null },
        funil, abandono, desfechos,
        mais_procurados: [...procura].map(([curso_id, total]) => ({ curso_id, turma: nomeTurma(curso_id) || `Turma ${curso_id}`, total })).sort((a, b) => b.total - a.total).slice(0, 10),
        perguntas_sem_resposta: perguntas,
        precisam_atencao: perguntas.filter(p => p.total >= 3).length + sessoes.filter(s => s.desfecho === 'erro').length,
    };
}

module.exports = { ETAPAS, DESFECHOS, ROTULO_ETAPA, registrarEvento, registrarMensagem, resumo, mascarar, normalizarDoc, uuid };
