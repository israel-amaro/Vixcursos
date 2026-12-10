// Certificados: registro próprio com código aleatório, emissão individual ou em lote, reemissão rastreada,
// revogação com justificativa e validação pública mínima (sem dados pessoais além do nome abreviado).
const express = require('express');
const crypto = require('node:crypto');
const { localDay } = require('../course-state');
const { clientIp } = require('../rate-limit');
const { entrada } = require('./auditoria');
const { migrarEstado } = require('./migracao');
const D = require('./dominio');

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function novoCodigo(existentes) {
    for (;;) {
        const b = crypto.randomBytes(8);
        const s = Array.from(b, x => ALFABETO[x % ALFABETO.length]).join('');
        const codigo = `QV-${s.slice(0, 4)}-${s.slice(4, 8)}`;
        if (!existentes.has(codigo)) return codigo;
    }
}
// "Maria Aparecida Souza" -> "Maria A. S." (validação pública não expõe o nome completo).
const abreviar = nome => String(nome || '').trim().split(/\s+/).map((p, i) => (i === 0 ? p : `${p[0]}.`)).join(' ');
const codigoValido = c => /^QV-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(String(c || '').toUpperCase());

function createCertificadosRouter(db, staff, options = {}) {
    const now = () => (typeof options.now === 'function' ? options.now() : Date.now());
    const demo = options.demo === true;
    const baseUrl = options.baseUrl || '';
    const router = express.Router();
    const { exigirEquipe, can } = staff;
    const wrap = fn => async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try { await fn(req, res); } catch (e) { if (!e.status || e.status >= 500) console.error('[certificados]', e.code || e.message); res.status(e.status || 503).json({ error: e.status && e.status < 500 ? e.message : 'Não foi possível concluir a operação.' }); }
    };
    const urlValidacao = (req, codigo) => `${baseUrl || `${req.protocol}://${req.get('host')}`}/validar/${codigo}`;
    const pdf = () => require('./pdf');

    router.get('/api/gestao/certificados', exigirEquipe, can('certificados.ver'), wrap(async (req, res) => {
        const ctx = D.contexto(await db.readState(), now(), { demo });
        const e = req.equipe.perfil === 'instrutor' ? new Set(ctx.turmas.filter(t => t.instrutor_id === req.equipe.instrutor_id).map(t => t.id)) : null;
        let lista = ctx.state.certificados.filter(c => !e || e.has(c.turma_id));
        if (req.query.status) lista = lista.filter(c => c.status === req.query.status);
        if (req.query.turma) lista = lista.filter(c => c.turma_id === Number(req.query.turma));
        if (req.query.codigo) lista = lista.filter(c => c.codigo === String(req.query.codigo).toUpperCase());
        const aptos = ctx.state.preInscricoes.filter(i => D.situacao(i) === 'concluido' && !ctx.certificadoPorInscricao.has(i.id) && (!e || e.has(i.curso_id)))
            .map(i => ({ inscricao_id: i.id, nome: i.nome, turma_id: i.curso_id, turma: ctx.turmaPorId.get(i.curso_id)?.nome, turma_codigo: ctx.turmaPorId.get(i.curso_id)?.codigo }));
        res.json({ certificados: lista.slice().sort((a, b) => String(b.emitido_em).localeCompare(String(a.emitido_em))), aptos,
            totais: { validos: ctx.state.certificados.filter(c => c.status === 'valido').length, revogados: ctx.state.certificados.filter(c => c.status === 'revogado').length, aptos: aptos.length } });
    }));

    router.post('/api/gestao/certificados', exigirEquipe, can('certificados.emitir'), wrap(async (req, res) => {
        const ids = Array.isArray(req.body?.inscricao_ids) ? [...new Set(req.body.inscricao_ids.map(Number))].filter(Number.isSafeInteger) : [];
        if (!ids.length || ids.length > 300) fail(400, 'Selecione de 1 a 300 concluintes.');
        const r = await db.mutate((s, tx) => {
            migrarEstado(s);
            const ctx = D.contexto(s, now(), { demo });
            const existentes = new Set(s.certificados.map(c => c.codigo));
            const emitidos = [], recusados = [];
            for (const id of ids) {
                const i = s.preInscricoes.find(x => x.id === id);
                const t = i && ctx.turmaPorId.get(i.curso_id);
                if (!i || !t) { recusados.push({ id, erro: 'Inscrição não encontrada.' }); continue; }
                if (D.situacao(i) !== 'concluido') { recusados.push({ id, erro: 'Só concluintes recebem certificado.' }); continue; }
                if (t.fase !== 'concluida' || localDay(now()) <= t.data_termino) { recusados.push({ id, erro: 'A turma ainda não terminou.' }); continue; }
                if (s.certificados.some(c => c.inscricao_id === id && c.status === 'valido')) { recusados.push({ id, erro: 'Já existe certificado válido.' }); continue; }
                const freq = D.frequenciaApurada(i, ctx.chamadasPorTurma.get(t.id) || [], t.aulas_realizadas);
                if (!(freq.base && freq.percentual >= t.frequencia_minima)) { recusados.push({ id, erro: `Frequência abaixo de ${t.frequencia_minima}%.` }); continue; }
                const codigo = novoCodigo(existentes); existentes.add(codigo);
                const cert = { id: s.certificados.reduce((m, c) => Math.max(m, c.id), 0) + 1, codigo, inscricao_id: id, usuario_id: i.usuario_id ?? null, turma_id: t.id, nome: i.nome,
                    curso: t.curso, carga_horaria: t.carga_horaria, periodo_inicio: t.data_inicio, periodo_fim: t.data_termino, turma_codigo: t.codigo, local: t.local,
                    frequencia: freq.percentual, emitido_em: new Date(now()).toISOString(), emitido_por: req.equipe.nome, status: 'valido', vias: [], demonstrativo: demo || undefined };
                s.certificados.push(cert);
                emitidos.push(codigo);
            }
            if (emitidos.length) tx.audit(entrada(req.equipe, emitidos.length > 1 ? 'certificado.emitir_lote' : 'certificado.emitir', { entidade: 'certificado', resumo: `Emitiu ${emitidos.length} certificado(s): ${emitidos.join(', ').slice(0, 240)}`, ip: clientIp(req) }, now()));
            return { emitidos, recusados };
        });
        res.status(r.emitidos.length ? 201 : 409).json(r.emitidos.length ? r : { ...r, error: r.recusados[0]?.erro || 'Nenhum certificado emitido.' });
    }));

    router.post('/api/gestao/certificados/:codigo/revogar', exigirEquipe, can('certificados.emitir'), wrap(async (req, res) => {
        const motivo = String(req.body?.motivo || '').trim();
        if (motivo.length < 10 || motivo.length > 500 || /[<>]/.test(motivo)) fail(400, 'Descreva o motivo da revogação (10 a 500 caracteres).');
        await db.mutate((s, tx) => {
            migrarEstado(s);
            const c = s.certificados.find(x => x.codigo === String(req.params.codigo).toUpperCase());
            if (!c) fail(404, 'Certificado não encontrado.');
            if (c.status === 'revogado') fail(409, 'O certificado já está revogado.');
            Object.assign(c, { status: 'revogado', revogado_em: new Date(now()).toISOString(), revogado_por: req.equipe.nome, motivo_revogacao: motivo });
            tx.audit(entrada(req.equipe, 'certificado.revogar', { entidade: 'certificado', entidade_id: c.id, resumo: `Revogou ${c.codigo}`, justificativa: motivo, ip: clientIp(req) }, now()));
        });
        res.json({ ok: true });
    }));

    // PDF do certificado: cada download registra uma via (reemissão rastreada).
    router.get('/api/gestao/certificados/:codigo.pdf', exigirEquipe, can('certificados.ver'), wrap(async (req, res) => {
        const codigo = String(req.params.codigo).toUpperCase();
        if (!codigoValido(codigo)) fail(404, 'Certificado não encontrado.');
        const cert = await db.mutate((s, tx) => {
            migrarEstado(s);
            const c = s.certificados.find(x => x.codigo === codigo);
            if (!c) fail(404, 'Certificado não encontrado.');
            if (req.equipe.perfil === 'instrutor' && s.cursos.find(t => t.id === c.turma_id)?.instrutor_id !== req.equipe.instrutor_id) fail(404, 'Certificado não encontrado.');
            (c.vias ||= []).push({ em: new Date(now()).toISOString(), por: req.equipe.nome });
            tx.audit(entrada(req.equipe, c.vias.length > 1 ? 'certificado.reemitir' : 'certificado.gerar_pdf', { entidade: 'certificado', entidade_id: c.id, resumo: `${c.vias.length > 1 ? `Reemitiu (via ${c.vias.length})` : 'Gerou o PDF de'} ${c.codigo}`, ip: clientIp(req) }, now()));
            return structuredClone(c);
        });
        const buffer = await pdf().renderCertificado(cert, { validarUrl: urlValidacao(req, codigo), demonstrativo: demo || Boolean(cert.demonstrativo) });
        res.type('application/pdf').attachment(`certificado-${codigo}.pdf`).send(buffer);
    }));

    // Validação pública: código + QR. Resposta mínima e sem dados de contato.
    router.get('/api/certificados/validar/:codigo', wrap(async (req, res) => {
        const codigo = String(req.params.codigo || '').toUpperCase();
        if (!codigoValido(codigo)) return res.status(404).json({ valido: false, mensagem: 'Código não encontrado. Confira os caracteres e tente novamente.' });
        const s = await db.readState();
        const c = (s.certificados || []).find(x => x.codigo === codigo);
        if (!c) return res.status(404).json({ valido: false, mensagem: 'Código não encontrado. Confira os caracteres e tente novamente.' });
        res.json({ valido: c.status === 'valido', status: c.status, codigo: c.codigo, participante: abreviar(c.nome), curso: c.curso, carga_horaria: c.carga_horaria,
            periodo_inicio: c.periodo_inicio, periodo_fim: c.periodo_fim, turma: c.turma_codigo, emitido_em: c.emitido_em, demonstrativo: demo || Boolean(c.demonstrativo),
            revogado_em: c.status === 'revogado' ? c.revogado_em : undefined, motivo_revogacao: c.status === 'revogado' ? c.motivo_revogacao : undefined });
    }));
    return router;
}

module.exports = { createCertificadosRouter, novoCodigo, abreviar };
