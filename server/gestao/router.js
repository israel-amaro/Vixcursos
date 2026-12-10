// API do Portal de Gestão Municipal (/api/gestao/*). Toda rota exige sessão da equipe e permissão explícita;
// instrutores enxergam somente as próprias turmas. Toda alteração registra autor, data, ação e diferenças.
const express = require('express');
const crypto = require('node:crypto');
const { createLocalDb } = require('../local-db');
const { localDay, calendarDate, schedule } = require('../course-state');
const { clientIp } = require('../rate-limit');
const { entrada, diferencas } = require('./auditoria');
const { migrarEstado, codigoTurma, normalizar } = require('./migracao');
const D = require('./dominio');
const chatbot = require('./chatbot');
const { csv, xlsx } = require('./exportar');

const fail = (status, message, extra) => { throw Object.assign(new Error(message), { status, ...extra }); };
const nextId = rows => rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
const filtros = createLocalDb();
const opcoesFixas = tipo => filtros.query(`SELECT * FROM filtro_${tipo}`)[0];
const LOCAIS = opcoesFixas('local'), AREAS = opcoesFixas('curso'), MODALIDADES = opcoesFixas('modalidade');
const nomeArea = id => AREAS.find(a => a.id === Number(id))?.curso || 'Curso';
const texto = (valor, limite, rotulo) => {
    const v = String(valor ?? '').trim();
    if (v.length > limite) fail(400, `${rotulo} excede ${limite} caracteres.`);
    if (/[<>]/.test(v)) fail(400, `${rotulo} não pode conter os símbolos < e >.`);
    return v;
};
const hora = (v, rotulo) => { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''))) fail(400, `Informe ${rotulo} no formato HH:MM.`); return v; };
const minutos = h => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

function createGestaoRouter(db, staff, options = {}) {
    const now = () => (typeof options.now === 'function' ? options.now() : Date.now());
    const demo = options.demo === true;
    const router = express.Router();
    const { exigirEquipe, can } = staff;
    router.use('/api/gestao', (req, res, next) => {
        // Rotas públicas de sessão e senha ficam no roteador de autenticação.
        if (['/sessao', '/senha/esqueci', '/senha/redefinir'].includes(req.path)) return next('router');
        exigirEquipe(req, res, next);
    });
    const wrap = fn => async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try { await fn(req, res); } catch (e) {
            if (!e.status || e.status >= 500) console.error('[gestao]', e.code || e.message || 'indisponivel');
            res.status(e.status || 503).json({ error: e.status && e.status < 500 ? e.message : 'Não foi possível concluir a operação. Tente novamente.', ...(e.avisos ? { avisos: e.avisos } : {}), ...(e.code ? { code: e.code } : {}) });
        }
    };
    const ler = async () => D.contexto(await db.readState(), now(), { demo });
    const pii = req => req.equipe.permissoes.has('cidadaos.pii');
    const escopo = (req, ctx) => req.equipe.perfil === 'instrutor' ? new Set(ctx.turmas.filter(t => t.instrutor_id && t.instrutor_id === req.equipe.instrutor_id).map(t => t.id)) : null;
    const turmaPermitida = (req, ctx, id) => { const e = escopo(req, ctx); if (e && !e.has(id)) fail(404, 'Turma não encontrada.'); };
    const auditar = (req, acao, detalhes) => entrada(req.equipe, acao, { ...detalhes, ip: clientIp(req) }, now());
    // Toda escrita no estado principal passa por aqui: migração aditiva v2 + auditoria na mesma transação.
    const alterar = operation => db.mutate((state, tx) => { migrarEstado(state, { nomeArea }); return operation(state, tx); });

    // ---------- Visão geral, pendências e opções ----------
    router.get('/api/gestao/opcoes', wrap(async (req, res) => {
        const ctx = await ler();
        const e = escopo(req, ctx);
        const bairros = [...new Set(ctx.state.usuarios.map(u => u.bairro).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
        res.json({
            turmas: ctx.turmas.filter(t => !e || e.has(t.id)).map(t => ({ id: t.id, nome: t.nome, codigo: t.codigo, fase: t.fase, catalogo_id: t.catalogo_id })),
            cursos: ctx.state.catalogo.map(c => ({ id: c.id, nome: c.nome, status: c.status, area_id: c.area_id, carga_horaria: c.carga_horaria, modalidade_id: c.modalidade_id, frequencia_minima: c.frequencia_minima })),
            locais: LOCAIS.map(l => ({ id: l.id, nome: l.local })), areas: AREAS.map(a => ({ id: a.id, nome: a.curso })), modalidades: MODALIDADES.map(m => ({ id: m.id, nome: m.modalidade })),
            instrutores: ctx.state.instrutores.map(i => ({ id: i.id, nome: i.nome, ativo: i.ativo !== false, especialidades: i.especialidades || [] })),
            bairros, situacoes: Object.entries(D.SITUACOES).map(([id, s]) => ({ id, rotulo: s.rotulo, tom: s.tom })), hoje: ctx.hoje,
        });
    }));

    router.get('/api/gestao/painel', can('painel.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        const f = D.validarFiltros(req.query);
        const atual = D.indicadores(ctx, f);
        let comparacao = null;
        if (f.de && f.ate) {
            // Ano corrente: compara com o mesmo intervalo do ano anterior. Demais períodos: mesma duração imediatamente anterior.
            let inicioAnterior, fimAnterior;
            if (f.de.endsWith('-01-01') && f.de.slice(0, 4) === f.ate.slice(0, 4)) {
                const ano = Number(f.de.slice(0, 4)) - 1;
                inicioAnterior = `${ano}-01-01`; fimAnterior = `${ano}${f.ate.slice(4)}`;
                if (!calendarDate(fimAnterior)) fimAnterior = `${ano}-02-28`;
            } else {
                const dias = Math.round((Date.parse(f.ate) - Date.parse(f.de)) / 86400000) + 1;
                fimAnterior = new Date(Date.parse(f.de) - 86400000).toISOString().slice(0, 10);
                inicioAnterior = new Date(Date.parse(f.de) - dias * 86400000).toISOString().slice(0, 10);
            }
            const anterior = D.indicadores(ctx, { ...f, de: inicioAnterior, ate: fimAnterior }).totais;
            // Só há comparação quando o programa já operava em todo o período anterior e a base não é pequena demais.
            const primeira = ctx.state.preInscricoes.reduce((m, i) => (i.criado_em && localDay(i.criado_em) < m ? localDay(i.criado_em) : m), '9999-12-31');
            const comparavel = primeira <= inicioAnterior && anterior.inscricoes >= 30;
            comparacao = { de: inicioAnterior, ate: fimAnterior, comparavel, inscricoes: anterior.inscricoes, confirmadas: anterior.confirmadas, concluidas: anterior.concluidas };
        }
        const chat = chatbot.resumo(await db.doc('chatbot').read(), { de: f.de, ate: f.ate, nomeTurma: id => ctx.turmaPorId.get(id)?.nome });
        const { turmas, ...resto } = atual;
        res.json({ ...resto, comparacao, chatbot: { totais: chat.totais, funil: chat.funil }, pendencias: D.pendencias(ctx).slice(0, 8), hoje: ctx.hoje,
            proximas: turmas.filter(t => ['inscricoes_abertas', 'futura', 'em_andamento'].includes(t.fase)).sort((a, b) => String(a.data_inicio).localeCompare(String(b.data_inicio))).slice(0, 8),
            ocupacao_turmas: turmas.filter(t => ['inscricoes_abertas', 'em_andamento', 'futura'].includes(t.fase)).map(t => ({ id: t.id, nome: t.nome, codigo: t.codigo, vagas: t.vagas, ocupadas: t.ocupadas, lista_espera: t.lista_espera, fase: t.fase })) });
    }));

    router.get('/api/gestao/pendencias', can('pendencias.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        const e = escopo(req, ctx);
        res.json({ itens: D.pendencias(ctx, { turmasPermitidas: e }), risco: D.alunosEmRisco(ctx, e).map(r => ({ ...r, nome: req.equipe.permissoes.has('cidadaos.ver') ? r.nome : undefined })) });
    }));
    // Instrutor: pendências apenas das próprias turmas.
    router.get('/api/gestao/minhas-pendencias', wrap(async (req, res) => {
        const ctx = await ler();
        res.json({ itens: D.pendencias(ctx, { turmasPermitidas: escopo(req, ctx) || new Set(ctx.turmas.map(t => t.id)) }) });
    }));

    router.get('/api/gestao/busca', wrap(async (req, res) => {
        const q = normalizar(String(req.query.q || '')).slice(0, 80);
        if (q.length < 2) return res.json({ resultados: [] });
        const ctx = await ler();
        const e = escopo(req, ctx);
        const out = [];
        const p = req.equipe.permissoes;
        if (p.has('cursos.ver')) {
            for (const t of ctx.turmas) if ((!e || e.has(t.id)) && normalizar(`${t.nome} ${t.codigo} ${t.local}`).includes(q)) out.push({ tipo: 'Turma', titulo: t.nome, detalhe: `${t.codigo} · ${t.situacao_rotulo || t.fase}`, link: `/admin/turmas/${t.id}` });
            if (!e) for (const c of ctx.state.catalogo) if (normalizar(c.nome).includes(q)) out.push({ tipo: 'Curso', titulo: c.nome, detalhe: nomeArea(c.area_id), link: `/admin/cursos?id=${c.id}` });
        }
        if (p.has('inscricoes.ver')) {
            const protocolo = /^qv-?0*(\d+)$/.exec(q.replace(/\s/g, ''));
            if (protocolo) { const i = ctx.state.preInscricoes.find(x => x.id === Number(protocolo[1]) && (!e || e.has(x.curso_id))); if (i) out.unshift({ tipo: 'Inscrição', titulo: `QV-${String(i.id).padStart(6, '0')}`, detalhe: `${i.nome} · ${ctx.turmaPorId.get(i.curso_id)?.nome}`, link: `/admin/inscricoes?id=${i.id}` }); }
        }
        if (p.has('cidadaos.ver')) {
            const permitidos = e ? new Set(ctx.state.preInscricoes.filter(i => e.has(i.curso_id)).map(i => i.usuario_id)) : null;
            for (const u of ctx.state.usuarios) {
                if (permitidos && !permitidos.has(u.id)) continue;
                const alvo = normalizar(`${u.nome} ${p.has('cidadaos.pii') ? u.email || '' : ''}`);
                if (alvo.includes(q)) out.push({ tipo: 'Cidadão', titulo: u.nome, detalhe: [u.bairro, D.VINCULO[D.vinculoDe(u)]].filter(Boolean).join(' · '), link: `/admin/cidadaos/${u.id}` });
                if (out.length > 40) break;
            }
        }
        if (p.has('certificados.ver')) for (const c of ctx.state.certificados) if (normalizar(c.codigo).includes(q)) out.push({ tipo: 'Certificado', titulo: c.codigo, detalhe: `${c.curso} · ${c.status === 'valido' ? 'Válido' : 'Revogado'}`, link: `/admin/certificados?codigo=${c.codigo}` });
        res.json({ resultados: out.slice(0, 30) });
    }));

    // ---------- Catálogo de cursos ----------
    const cursoCampos = (b, atual = {}) => {
        const nome = texto(b.nome ?? atual.nome, 160, 'O nome');
        if (nome.length < 3) fail(400, 'Informe o nome do curso.');
        const area_id = Number(b.area_id ?? atual.area_id);
        if (!AREAS.some(a => a.id === area_id)) fail(400, 'Selecione a área profissional.');
        const modalidade_id = Number(b.modalidade_id ?? atual.modalidade_id ?? 1);
        if (!MODALIDADES.some(m => m.id === modalidade_id)) fail(400, 'Selecione a modalidade.');
        const carga = Number(b.carga_horaria ?? atual.carga_horaria);
        if (!Number.isInteger(carga) || carga < 4 || carga > 2000) fail(400, 'Informe a carga horária em horas (4 a 2000).');
        const freq = Number(b.frequencia_minima ?? atual.frequencia_minima ?? 75);
        if (!Number.isInteger(freq) || freq < 50 || freq > 100) fail(400, 'A frequência mínima para certificação deve ficar entre 50% e 100%.');
        const status = b.status ?? atual.status ?? 'ativo';
        if (!['ativo', 'rascunho', 'arquivado'].includes(status)) fail(400, 'Situação inválida.');
        return { nome, area_id, categoria_id: area_id, modalidade_id, carga_horaria: carga, frequencia_minima: freq, status,
            descricao: texto(b.descricao ?? atual.descricao, 2000, 'A descrição'), ementa: texto(b.ementa ?? atual.ementa, 6000, 'A ementa'),
            competencias: texto(b.competencias ?? atual.competencias, 3000, 'As competências'), pre_requisitos: texto(b.pre_requisitos ?? atual.pre_requisitos, 1000, 'Os pré-requisitos'),
            publico_alvo: texto(b.publico_alvo ?? atual.publico_alvo, 500, 'O público-alvo') };
    };
    router.get('/api/gestao/cursos', can('cursos.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        const e = escopo(req, ctx);
        res.json(ctx.state.catalogo.map(c => {
            const turmas = ctx.turmas.filter(t => t.catalogo_id === c.id && (!e || e.has(t.id)));
            const insc = turmas.flatMap(t => ctx.inscricoesPorTurma.get(t.id) || []);
            const fin = insc.filter(i => ['concluido', 'nao_concluido', 'desistente'].includes(D.situacao(i)));
            return { ...c, area: nomeArea(c.area_id), modalidade: MODALIDADES.find(m => m.id === c.modalidade_id)?.modalidade,
                turmas: turmas.length, turmas_ativas: turmas.filter(t => ['inscricoes_abertas', 'futura', 'em_andamento'].includes(t.fase)).length,
                vagas: turmas.filter(t => !['cancelada', 'arquivada'].includes(t.fase)).reduce((s, t) => s + t.vagas, 0), inscricoes: insc.length,
                lista_espera: insc.filter(i => D.situacao(i) === 'lista_espera').length,
                taxa_conclusao: fin.length ? fin.filter(i => D.situacao(i) === 'concluido').length / fin.length : null };
        }).filter(c => !e || c.turmas).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
    }));
    router.post('/api/gestao/cursos', can('cursos.editar'), wrap(async (req, res) => {
        const campos = cursoCampos(req.body || {});
        const id = await alterar((s, tx) => {
            if (s.catalogo.some(c => normalizar(c.nome) === normalizar(campos.nome) && c.status !== 'arquivado')) fail(409, 'Já existe um curso ativo com este nome.');
            const novo = { id: nextId(s.catalogo), ...campos, criado_em: new Date(now()).toISOString(), criado_por: req.equipe.id };
            s.catalogo.push(novo);
            tx.audit(auditar(req, 'curso.criar', { entidade: 'curso', entidade_id: novo.id, resumo: `Criou o curso ${novo.nome}` }));
            return novo.id;
        });
        res.status(201).json({ id });
    }));
    router.put('/api/gestao/cursos/:id', can('cursos.editar'), wrap(async (req, res) => {
        await alterar((s, tx) => {
            const c = s.catalogo.find(x => x.id === Number(req.params.id));
            if (!c) fail(404, 'Curso não encontrado.');
            const campos = cursoCampos(req.body || {}, c);
            if (campos.status === 'arquivado' && c.status !== 'arquivado') {
                const ativas = s.cursos.filter(t => t.catalogo_id === c.id && !['cancelado', 'arquivado'].includes(t.status) && (!t.data_termino || t.data_termino >= localDay(now())));
                if (ativas.length) fail(409, `Este curso tem ${ativas.length} turma(s) em andamento ou futura(s). Conclua ou cancele as turmas antes de arquivar.`);
            }
            const alteracoes = diferencas(c, campos);
            Object.assign(c, campos, { atualizado_em: new Date(now()).toISOString() });
            tx.audit(auditar(req, campos.status === 'arquivado' && alteracoes.status ? 'curso.arquivar' : 'curso.editar', { entidade: 'curso', entidade_id: c.id, resumo: `Atualizou o curso ${c.nome}`, alteracoes }));
        });
        res.json({ ok: true });
    }));
    router.post('/api/gestao/cursos/:id/duplicar', can('cursos.editar'), wrap(async (req, res) => {
        const id = await alterar((s, tx) => {
            const c = s.catalogo.find(x => x.id === Number(req.params.id));
            if (!c) fail(404, 'Curso não encontrado.');
            let nome = `${c.nome} (cópia)`, n = 2;
            while (s.catalogo.some(x => x.nome === nome)) nome = `${c.nome} (cópia ${n++})`;
            const novo = { ...structuredClone(c), id: nextId(s.catalogo), nome, status: 'rascunho', criado_em: new Date(now()).toISOString(), criado_por: req.equipe.id, origem: `duplicado_de_${c.id}` };
            s.catalogo.push(novo);
            tx.audit(auditar(req, 'curso.duplicar', { entidade: 'curso', entidade_id: novo.id, resumo: `Duplicou ${c.nome} como rascunho` }));
            return novo.id;
        });
        res.status(201).json({ id });
    }));

    // ---------- Instrutores ----------
    router.get('/api/gestao/instrutores', can('cursos.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        if (escopo(req, ctx)) fail(403, 'Seu perfil não tem permissão para esta ação.');
        const contato = req.equipe.permissoes.has('instrutores.editar') || pii(req);
        res.json(ctx.state.instrutores.map(i => ({ ...i, email: contato ? i.email : undefined, turmas: ctx.turmas.filter(t => t.instrutor_id === i.id && ['inscricoes_abertas', 'futura', 'em_andamento'].includes(t.fase)).map(t => ({ id: t.id, nome: t.nome, codigo: t.codigo, fase: t.fase, dias: t.dias_rotulo, horario: `${t.horario_inicio}–${t.horario_termino}` })),
            turmas_concluidas: ctx.turmas.filter(t => t.instrutor_id === i.id && t.fase === 'concluida').length })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
    }));
    const instrutorCampos = b => {
        const nome = texto(b.nome, 120, 'O nome');
        if (nome.length < 3) fail(400, 'Informe o nome do instrutor.');
        const email = b.email ? texto(b.email, 254, 'O e-mail').toLowerCase() : '';
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'E-mail inválido.');
        const especialidades = (Array.isArray(b.especialidades) ? b.especialidades : String(b.especialidades || '').split(',')).map(x => texto(x, 60, 'A especialidade')).filter(Boolean).slice(0, 8);
        return { nome, email: email || null, especialidades, ativo: b.ativo !== false };
    };
    router.post('/api/gestao/instrutores', can('instrutores.editar'), wrap(async (req, res) => {
        const campos = instrutorCampos(req.body || {});
        const id = await alterar((s, tx) => { const novo = { id: nextId(s.instrutores), ...campos, criado_em: new Date(now()).toISOString() }; s.instrutores.push(novo); tx.audit(auditar(req, 'instrutor.criar', { entidade: 'instrutor', entidade_id: novo.id, resumo: `Cadastrou o instrutor ${novo.nome}` })); return novo.id; });
        res.status(201).json({ id });
    }));
    router.put('/api/gestao/instrutores/:id', can('instrutores.editar'), wrap(async (req, res) => {
        await alterar((s, tx) => {
            const i = s.instrutores.find(x => x.id === Number(req.params.id));
            if (!i) fail(404, 'Instrutor não encontrado.');
            const campos = instrutorCampos(req.body || {});
            tx.audit(auditar(req, 'instrutor.editar', { entidade: 'instrutor', entidade_id: i.id, resumo: `Atualizou o instrutor ${campos.nome}`, alteracoes: diferencas(i, campos) }));
            Object.assign(i, campos);
        });
        res.json({ ok: true });
    }));

    // ---------- Turmas ----------
    const sobrepoe = (a, b) => a.data_inicio <= b.data_termino && b.data_inicio <= a.data_termino && a.dias.some(d => b.dias.includes(d)) && minutos(a.hi) < minutos(b.hf) && minutos(b.hi) < minutos(a.hf);
    function validarTurma(s, b, atual = null) {
        const erros = [], avisos = [];
        const curso = s.catalogo.find(c => c.id === Number(b.catalogo_id ?? atual?.catalogo_id));
        if (!curso) fail(400, 'Selecione o curso desta turma.');
        if (curso.status === 'arquivado') fail(400, 'Este curso está arquivado. Reative-o antes de abrir turmas.');
        const local_id = Number(b.local_id ?? atual?.local_id);
        if (!LOCAIS.some(l => l.id === local_id)) fail(400, 'Selecione a unidade ou o local das aulas.');
        const modalidade_id = Number(b.modalidade_id ?? atual?.modalidade_id ?? curso.modalidade_id);
        if (!MODALIDADES.some(m => m.id === modalidade_id)) fail(400, 'Selecione a modalidade.');
        const instrutorBruto = b.instrutor_id === undefined ? atual?.instrutor_id : b.instrutor_id;
        const instrutor_id = instrutorBruto === null || instrutorBruto === '' || instrutorBruto === undefined ? null : Number(instrutorBruto);
        if (instrutor_id !== null && !s.instrutores.some(i => i.id === instrutor_id && i.ativo !== false)) fail(400, 'Selecione um instrutor ativo.');
        const vagas = Number(b.vagas ?? atual?.vagas);
        if (!Number.isInteger(vagas) || vagas < 1 || vagas > 300) fail(400, 'Informe de 1 a 300 vagas.');
        const data_inicio = calendarDate(String(b.data_inicio ?? atual?.data_inicio ?? '')), data_termino = calendarDate(String(b.data_termino ?? atual?.data_termino ?? ''));
        if (!data_inicio || !data_termino) fail(400, 'Informe o primeiro e o último dia de aula.');
        if (data_termino < data_inicio) fail(400, 'O último dia de aula precisa ser igual ou posterior ao primeiro.');
        const dias = [...new Set((b.dias_semana ?? atual?.dias_semana ?? []).map(Number))].filter(d => Number.isInteger(d) && d >= 0 && d <= 6).sort();
        if (!dias.length) fail(400, 'Escolha os dias da semana das aulas.');
        const hi = hora(b.horario_inicio ?? String(atual?.horario_inicio || '').slice(0, 5), 'o horário de início'), hf = hora(b.horario_termino ?? String(atual?.horario_termino || '').slice(0, 5), 'o horário de término');
        if (minutos(hf) <= minutos(hi)) fail(400, 'O horário de término precisa ser depois do início.');
        const abertura = calendarDate(String(b.data_abertura_inscricao ?? atual?.data_abertura_inscricao ?? '')), encerramento = calendarDate(String(b.data_encerramento_inscricao ?? atual?.data_encerramento_inscricao ?? ''));
        if (!abertura || !encerramento) fail(400, 'Informe o período de inscrições pelo chatbot.');
        const carga_horaria = Number(b.carga_horaria ?? atual?.carga_horaria ?? curso.carga_horaria);
        if (!Number.isInteger(carga_horaria) || carga_horaria < 1) fail(400, 'Informe a carga horária.');
        const nome = texto(b.nome ?? atual?.nome ?? curso.nome, 160, 'O nome da turma') || curso.nome;
        const campos = { catalogo_id: curso.id, nome, curso_id: curso.area_id, categoria_id: curso.categoria_id || curso.area_id, local_id, modalidade_id, instrutor_id, vagas,
            data_inicio, data_termino, dias_semana: dias, horario_inicio: hi, horario_termino: hf, data_abertura_inscricao: abertura, data_encerramento_inscricao: encerramento,
            carga_horaria, descricao: curso.descricao, ementa: curso.ementa, competencias: curso.competencias,
            pre_requisitos: curso.pre_requisitos || '', idade_min: curso.idade_min ?? null, idade_max: curso.idade_max ?? null,
            observacoes: texto(b.observacoes ?? atual?.observacoes, 1000, 'As observações') };
        if (!schedule({ ...campos, data_publicacao: atual?.data_publicacao }).valid) erros.push('As inscrições precisam abrir antes de encerrar e terminar até o último dia de aula.');
        const hoje = localDay(now());
        if (!atual && data_termino < hoje) erros.push('Não é possível criar uma turma que já terminou.');
        const aulas = D.aulasDaTurma(campos);
        if (!aulas.length) erros.push('Nenhuma aula cai nos dias da semana escolhidos dentro do período.');
        const horasPrevistas = aulas.length * (minutos(hf) - minutos(hi)) / 60;
        if (aulas.length && horasPrevistas + 0.01 < carga_horaria) avisos.push(`O período comporta ${Math.round(horasPrevistas)} h de aula, menos que a carga horária de ${carga_horaria} h. Amplie as datas ou os dias.`);
        const alvo = { data_inicio, data_termino, dias, hi, hf };
        for (const t of s.cursos) {
            if (t.id === atual?.id || ['cancelado', 'arquivado'].includes(t.status) || !t.data_inicio || !t.data_termino || !t.horario_inicio || !t.horario_termino) continue;
            const outro = { data_inicio: t.data_inicio, data_termino: t.data_termino, dias: t.dias_semana || [1, 2, 3, 4, 5], hi: String(t.horario_inicio).slice(0, 5), hf: String(t.horario_termino).slice(0, 5) };
            if (!sobrepoe(alvo, outro)) continue;
            if (instrutor_id && t.instrutor_id === instrutor_id) erros.push(`Conflito de horário: o instrutor já leciona em ${t.nome} (${t.codigo || 'turma ' + t.id}) nos mesmos dias e horário.`);
            if (t.local_id === local_id && !/itinerante/i.test(LOCAIS.find(l => l.id === local_id)?.local || '')) avisos.push(`O local já recebe ${t.nome} (${t.codigo || 'turma ' + t.id}) no mesmo horário. Confirme se há sala disponível.`);
        }
        if (atual) {
            const ocupadas = s.preInscricoes.filter(i => i.curso_id === atual.id && D.SITUACOES[D.situacao(i)].ocupa).length;
            if (vagas < ocupadas) erros.push(`A turma já tem ${ocupadas} vaga(s) ocupada(s); não é possível reduzir para ${vagas}.`);
            const chamadas = s.chamadas.filter(c => c.turma_id === atual.id);
            if (chamadas.some(c => c.data < data_inicio || c.data > data_termino)) erros.push('Já existem chamadas registradas fora do novo período. Use o reagendamento com justificativa.');
        }
        return { campos, erros: [...new Set(erros)], avisos: [...new Set(avisos)], aulas, horas_previstas: Math.round(horasPrevistas) };
    }
    router.get('/api/gestao/turmas', can('cursos.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        const e = escopo(req, ctx);
        res.json(ctx.turmas.filter(t => !e || e.has(t.id)).sort((a, b) => String(b.data_inicio).localeCompare(String(a.data_inicio)) || b.id - a.id));
    }));
    router.post('/api/gestao/turmas/validar', can('cursos.editar'), wrap(async (req, res) => {
        const s = migrarEstado(await db.readState(), { nomeArea });
        const atual = req.body?.id ? s.cursos.find(t => t.id === Number(req.body.id)) : null;
        const r = validarTurma(s, req.body || {}, atual);
        res.json({ erros: r.erros, avisos: r.avisos, aulas: r.aulas.length, primeira: r.aulas[0], ultima: r.aulas.at(-1), horas_previstas: r.horas_previstas });
    }));
    const publicacao = (b, campos) => {
        const modo = b.publicacao || 'rascunho';
        if (!['rascunho', 'publicar', 'agendar'].includes(modo)) fail(400, 'Escolha como publicar a turma.');
        if (modo === 'rascunho') return { status: 'rascunho', data_publicacao: null };
        if (modo === 'publicar') return { status: 'ativo', data_publicacao: new Date(now()).toISOString() };
        const quando = String(b.data_publicacao || '');
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(quando) || Number.isNaN(Date.parse(quando)) || Date.parse(quando) <= now()) fail(400, 'Escolha uma data e hora futuras para publicar.');
        if (localDay(quando) >= campos.data_encerramento_inscricao) fail(400, 'A publicação precisa acontecer antes do fim das inscrições.');
        return { status: 'ativo', data_publicacao: new Date(quando).toISOString() };
    };
    router.post('/api/gestao/turmas', can('cursos.editar'), wrap(async (req, res) => {
        const id = await alterar((s, tx) => {
            const r = validarTurma(s, req.body || {});
            if (r.erros.length) fail(400, r.erros[0], { avisos: r.erros.slice(1) });
            if (r.avisos.length && req.body?.confirmar_avisos !== true) fail(409, 'Revise os avisos antes de salvar.', { avisos: r.avisos, code: 'avisos' });
            const pub = publicacao(req.body || {}, r.campos);
            const turma = { id: nextId(s.cursos), ...r.campos, ...pub, criado_em: new Date(now()).toISOString(), criado_por: req.equipe.id, demonstrativo: demo || undefined };
            turma.codigo = codigoTurma(turma);
            s.cursos.push(turma);
            tx.audit(auditar(req, 'turma.criar', { entidade: 'turma', entidade_id: turma.id, resumo: `Criou a turma ${turma.codigo} de ${turma.nome} (${pub.status === 'rascunho' ? 'rascunho' : 'publicada'})` }));
            return turma.id;
        });
        res.status(201).json({ id });
    }));
    router.put('/api/gestao/turmas/:id', can('cursos.editar'), wrap(async (req, res) => {
        await alterar((s, tx) => {
            const t = s.cursos.find(x => x.id === Number(req.params.id));
            if (!t) fail(404, 'Turma não encontrada.');
            if (t.status === 'cancelado') fail(409, 'Turmas canceladas não podem ser editadas.');
            const r = validarTurma(s, req.body || {}, t);
            if (r.erros.length) fail(400, r.erros[0], { avisos: r.erros.slice(1) });
            if (r.avisos.length && req.body?.confirmar_avisos !== true) fail(409, 'Revise os avisos antes de salvar.', { avisos: r.avisos, code: 'avisos' });
            const datas = ['data_inicio', 'data_termino', 'horario_inicio', 'horario_termino', 'dias_semana'];
            const mudouAgenda = datas.some(k => JSON.stringify(String(t[k] ?? '').slice(0, k.startsWith('horario') ? 5 : undefined)) !== JSON.stringify(String(r.campos[k] ?? '')) && k !== 'dias_semana') || JSON.stringify(t.dias_semana || []) !== JSON.stringify(r.campos.dias_semana);
            const iniciou = t.data_inicio && localDay(now()) >= t.data_inicio;
            if (mudouAgenda && iniciou) fail(409, 'A turma já começou. Use "Reagendar" para registrar a mudança de datas com justificativa.');
            const alteracoes = diferencas(t, r.campos);
            Object.assign(t, r.campos, { atualizado_em: new Date(now()).toISOString() });
            tx.audit(auditar(req, 'turma.editar', { entidade: 'turma', entidade_id: t.id, resumo: `Editou a turma ${t.codigo}`, alteracoes }));
        });
        res.json({ ok: true });
    }));
    router.post('/api/gestao/turmas/:id/publicacao', can('cursos.editar'), wrap(async (req, res) => {
        await alterar((s, tx) => {
            const t = s.cursos.find(x => x.id === Number(req.params.id));
            if (!t) fail(404, 'Turma não encontrada.');
            const acao = req.body?.acao;
            const antes = { status: t.status, data_publicacao: t.data_publicacao };
            if (acao === 'publicar') { if (t.status === 'cancelado') fail(409, 'Turma cancelada não pode ser publicada.'); t.status = 'ativo'; t.data_publicacao = new Date(now()).toISOString(); }
            else if (acao === 'despublicar') { if (s.preInscricoes.some(i => i.curso_id === t.id && D.SITUACOES[D.situacao(i)].ocupa)) fail(409, 'A turma já tem inscrições ativas. Para retirá-la do site, encerre as inscrições ou cancele a turma.'); t.status = 'rascunho'; }
            else if (acao === 'arquivar') { if (t.data_termino && localDay(now()) <= t.data_termino && t.status !== 'cancelado') fail(409, 'Só turmas concluídas ou canceladas podem ser arquivadas.'); t.status = 'arquivado'; }
            else if (acao === 'esgotar') t.status = 'esgotado';
            else if (acao === 'reabrir') { if (t.status !== 'esgotado') fail(409, 'A turma não está marcada como esgotada.'); t.status = 'ativo'; }
            else fail(400, 'Ação de publicação inválida.');
            tx.audit(auditar(req, `turma.${acao}`, { entidade: 'turma', entidade_id: t.id, resumo: `${{ publicar: 'Publicou', despublicar: 'Retirou do site', arquivar: 'Arquivou', esgotar: 'Encerrou as inscrições de', reabrir: 'Reabriu as inscrições de' }[acao]} ${t.codigo}`, alteracoes: diferencas(antes, { status: t.status, data_publicacao: t.data_publicacao }) }));
        });
        res.json({ ok: true });
    }));
    router.post('/api/gestao/turmas/:id/duplicar', can('cursos.editar'), wrap(async (req, res) => {
        const id = await alterar((s, tx) => {
            const t = s.cursos.find(x => x.id === Number(req.params.id));
            if (!t) fail(404, 'Turma não encontrada.');
            const inicio = calendarDate(String(req.body?.data_inicio || ''));
            if (!inicio || inicio < localDay(now())) fail(400, 'Informe a data de início da nova turma (hoje ou depois).');
            const desloc = Math.round((Date.parse(inicio) - Date.parse(t.data_inicio)) / 86400000);
            const mover = d => d ? new Date(Date.parse(String(d).slice(0, 10)) + desloc * 86400000).toISOString().slice(0, 10) : null;
            const base = { ...structuredClone(t), id: nextId(s.cursos), status: 'rascunho', data_publicacao: null, codigo: null, data_inicio: mover(t.data_inicio), data_termino: mover(t.data_termino),
                data_abertura_inscricao: mover(t.data_abertura_inscricao), data_encerramento_inscricao: mover(t.data_encerramento_inscricao), criado_em: new Date(now()).toISOString(), criado_por: req.equipe.id,
                cancelamento: undefined, reagendamentos: undefined, atualizado_em: undefined, origem: `duplicada_de_${t.id}` };
            if (base.data_abertura_inscricao && base.data_abertura_inscricao < localDay(now())) base.data_abertura_inscricao = localDay(now());
            base.codigo = codigoTurma(base);
            s.cursos.push(base);
            tx.audit(auditar(req, 'turma.duplicar', { entidade: 'turma', entidade_id: base.id, resumo: `Duplicou ${t.codigo} como ${base.codigo} (rascunho)` }));
            return base.id;
        });
        res.status(201).json({ id });
    }));
    router.post('/api/gestao/turmas/:id/cancelar', can('cursos.editar'), wrap(async (req, res) => {
        const motivo = texto(req.body?.motivo, 1000, 'O motivo');
        if (motivo.length < 10) fail(400, 'Descreva o motivo do cancelamento (pelo menos 10 caracteres).');
        const afetadas = await alterar((s, tx) => {
            const t = s.cursos.find(x => x.id === Number(req.params.id));
            if (!t) fail(404, 'Turma não encontrada.');
            if (t.status === 'cancelado') fail(409, 'A turma já está cancelada.');
            if (t.data_termino && localDay(now()) > t.data_termino) fail(409, 'A turma já terminou; não é possível cancelá-la.');
            t.status = 'cancelado';
            t.cancelamento = { em: new Date(now()).toISOString(), por: req.equipe.nome, motivo };
            let n = 0;
            for (const i of s.preInscricoes.filter(x => x.curso_id === t.id)) {
                const atual = D.situacao(i);
                if (!['pendente_validacao', 'aguardando_documentacao', 'lista_espera', 'matriculado'].includes(atual)) continue;
                D.aplicarSituacao(i, 'cancelado');
                (i.historico ||= []).push({ em: new Date(now()).toISOString(), por: req.equipe.nome, de: atual, para: 'cancelado', justificativa: `Turma cancelada: ${motivo}` });
                n++;
            }
            tx.audit(auditar(req, 'turma.cancelar', { entidade: 'turma', entidade_id: t.id, resumo: `Cancelou ${t.codigo}; ${n} inscrição(ões) canceladas`, justificativa: motivo }));
            return n;
        });
        res.json({ ok: true, inscricoes_canceladas: afetadas });
    }));
    router.post('/api/gestao/turmas/:id/reagendar', can('cursos.editar'), wrap(async (req, res) => {
        const motivo = texto(req.body?.motivo, 1000, 'O motivo');
        if (motivo.length < 10) fail(400, 'Descreva o motivo do reagendamento (pelo menos 10 caracteres).');
        await alterar((s, tx) => {
            const t = s.cursos.find(x => x.id === Number(req.params.id));
            if (!t) fail(404, 'Turma não encontrada.');
            if (['cancelado', 'arquivado'].includes(t.status)) fail(409, 'Turma cancelada ou arquivada não pode ser reagendada.');
            const r = validarTurma(s, { ...req.body, vagas: t.vagas }, t);
            if (r.erros.length) fail(400, r.erros[0], { avisos: r.erros.slice(1) });
            const agenda = x => ({ data_inicio: x.data_inicio, data_termino: x.data_termino, dias_semana: x.dias_semana, horario_inicio: String(x.horario_inicio || '').slice(0, 5), horario_termino: String(x.horario_termino || '').slice(0, 5) });
            const de = agenda(t), para = agenda(r.campos);
            if (JSON.stringify(de) === JSON.stringify(para)) fail(400, 'A nova agenda é igual à atual.');
            (t.reagendamentos ||= []).push({ em: new Date(now()).toISOString(), por: req.equipe.nome, de, para, motivo });
            Object.assign(t, para, { data_encerramento_inscricao: r.campos.data_encerramento_inscricao, atualizado_em: new Date(now()).toISOString() });
            tx.audit(auditar(req, 'turma.reagendar', { entidade: 'turma', entidade_id: t.id, resumo: `Reagendou ${t.codigo}`, alteracoes: diferencas(de, para), justificativa: motivo }));
        });
        res.json({ ok: true });
    }));

    router.get('/api/gestao/turmas/:id', can('cursos.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        const id = Number(req.params.id);
        turmaPermitida(req, ctx, id);
        const t = ctx.turmaPorId.get(id);
        if (!t) fail(404, 'Turma não encontrada.');
        const raw = ctx.state.cursos.find(x => x.id === id);
        const chamadas = ctx.chamadasPorTurma.get(id) || [];
        const podeVerPessoas = req.equipe.permissoes.has('cidadaos.ver') || req.equipe.permissoes.has('inscricoes.ver');
        const fila = D.filaDeEspera(ctx, id).map(i => i.id);
        const participantes = podeVerPessoas ? (ctx.inscricoesPorTurma.get(id) || []).map(i => {
            const freq = D.frequenciaDaInscricao(i, chamadas);
            return { ...D.linhaInscricao(ctx, i, { pii: pii(req) }), frequencia: freq, risco: D.situacao(i) === 'matriculado' ? D.riscoEvasao(freq, t.frequencia_minima) : null, posicao_fila: fila.includes(i.id) ? fila.indexOf(i.id) + 1 : null };
        }).sort((a, b) => (a.posicao_fila || 0) - (b.posicao_fila || 0) || a.nome.localeCompare(b.nome, 'pt-BR')) : [];
        const historico = req.equipe.permissoes.has('auditoria.ver') || req.equipe.permissoes.has('cursos.editar')
            ? (await db.auditLog.list()).filter(a => a.entidade === 'turma' && Number(a.entidade_id) === id).slice(0, 50) : [];
        res.json({ turma: { ...t, observacoes: raw.observacoes || '', data_publicacao: raw.data_publicacao || null, idade_min: raw.idade_min ?? null, idade_max: raw.idade_max ?? null, local_id: raw.local_id, modalidade_id: raw.modalidade_id },
            curso: ctx.catalogo.get(t.catalogo_id) || null, participantes, aulas: D.aulasDaTurma(raw).map(data => ({ data, registrada: chamadas.some(c => c.data === data), realizada: data <= ctx.hoje })), historico });
    }));
    router.post('/api/gestao/turmas/:id/promover', can('inscricoes.decidir'), wrap(async (req, res) => {
        const promovidas = await alterar((s, tx) => {
            const ctx = D.contexto(s, now(), { demo });
            const t = ctx.turmaPorId.get(Number(req.params.id));
            if (!t) fail(404, 'Turma não encontrada.');
            if (['concluida', 'cancelada', 'arquivada'].includes(t.fase)) fail(409, 'A turma não aceita mais participantes.');
            const fila = D.filaDeEspera(ctx, t.id);
            const quantidade = Math.min(t.livres, fila.length, Number(req.body?.quantidade) || t.livres);
            if (quantidade < 1) fail(409, t.livres ? 'Não há ninguém na lista de espera.' : 'Não há vaga livre nesta turma.');
            const nomes = [];
            for (const alvo of fila.slice(0, quantidade)) {
                const i = s.preInscricoes.find(x => x.id === alvo.id);
                D.aplicarSituacao(i, 'pendente_validacao');
                i.atualizado_em = new Date(now()).toISOString();
                (i.historico ||= []).push({ em: i.atualizado_em, por: req.equipe.nome, de: 'lista_espera', para: 'pendente_validacao', justificativa: 'Promovida da lista de espera por ordem de chegada' });
                nomes.push(`QV-${String(i.id).padStart(6, '0')}`);
            }
            tx.audit(auditar(req, 'espera.promover', { entidade: 'turma', entidade_id: t.id, resumo: `Promoveu ${nomes.length} pessoa(s) da lista de espera de ${t.codigo}: ${nomes.join(', ')}` }));
            return nomes.length;
        });
        res.json({ ok: true, promovidas });
    }));
    router.post('/api/gestao/turmas/:id/encerrar', can('frequencia.registrar'), wrap(async (req, res) => {
        const resultado = await alterar((s, tx) => {
            const ctx = D.contexto(s, now(), { demo });
            const id = Number(req.params.id);
            turmaPermitida(req, ctx, id);
            const t = ctx.turmaPorId.get(id);
            if (!t) fail(404, 'Turma não encontrada.');
            if (t.fase !== 'concluida') fail(409, 'A turma só pode ser encerrada depois do último dia de aula.');
            if (t.aulas_sem_registro.length && req.body?.confirmar !== true) fail(409, `${t.aulas_sem_registro.length} aula(s) estão sem chamada. Registre a frequência ou confirme o encerramento assim mesmo.`, { code: 'sem_chamada' });
            const chamadas = ctx.chamadasPorTurma.get(id) || [];
            const contagem = { concluido: 0, nao_concluido: 0 };
            for (const i of s.preInscricoes.filter(x => x.curso_id === id && D.situacao(x) === 'matriculado')) {
                const f = D.frequenciaApurada(i, chamadas, t.aulas_realizadas);
                const para = f.base && f.percentual >= t.frequencia_minima ? 'concluido' : 'nao_concluido';
                D.aplicarSituacao(i, para);
                i.atualizado_em = new Date(now()).toISOString();
                (i.historico ||= []).push({ em: i.atualizado_em, por: req.equipe.nome, de: 'matriculado', para, justificativa: `Encerramento da turma: frequência ${f.percentual ?? 0}% de ${f.base} aulas (mínimo ${t.frequencia_minima}%)` });
                contagem[para]++;
            }
            const raw = s.cursos.find(x => x.id === id);
            raw.encerramento = { em: new Date(now()).toISOString(), por: req.equipe.nome, ...contagem };
            tx.audit(auditar(req, 'turma.encerrar', { entidade: 'turma', entidade_id: id, resumo: `Encerrou ${t.codigo}: ${contagem.concluido} concluinte(s), ${contagem.nao_concluido} sem frequência mínima` }));
            return contagem;
        });
        res.json({ ok: true, ...resultado });
    }));

    // ---------- Frequência ----------
    router.get('/api/gestao/frequencia', can('frequencia.registrar'), wrap(async (req, res) => {
        const ctx = await ler();
        const e = escopo(req, ctx);
        const turmas = ctx.turmas.filter(t => (!e || e.has(t.id)) && ['em_andamento', 'concluida'].includes(t.fase) && (t.fase === 'em_andamento' || t.por_situacao.matriculado));
        res.json({ hoje: ctx.hoje, turmas: turmas.map(t => ({ id: t.id, nome: t.nome, codigo: t.codigo, fase: t.fase, local: t.local, horario: `${t.horario_inicio}–${t.horario_termino}`, dias: t.dias_rotulo,
            aula_hoje: D.aulasDaTurma(ctx.state.cursos.find(x => x.id === t.id)).includes(ctx.hoje), aula_hoje_registrada: (ctx.chamadasPorTurma.get(t.id) || []).some(c => c.data === ctx.hoje), frequencia_minima: t.frequencia_minima, aulas_sem_registro: t.aulas_sem_registro, aulas_realizadas: t.aulas_realizadas, aulas_total: t.aulas_total,
            frequencia_media: t.frequencia_media, alunos: t.por_situacao.matriculado || 0 })), risco: D.alunosEmRisco(ctx, e) });
    }));
    router.get('/api/gestao/turmas/:id/chamada/:data', can('frequencia.registrar'), wrap(async (req, res) => {
        const ctx = await ler();
        const id = Number(req.params.id);
        turmaPermitida(req, ctx, id);
        const raw = ctx.state.cursos.find(x => x.id === id);
        if (!raw) fail(404, 'Turma não encontrada.');
        const data = calendarDate(req.params.data);
        if (!data || !D.aulasDaTurma(raw).includes(data)) fail(404, 'Não há aula desta turma nesta data.');
        const chamada = (ctx.chamadasPorTurma.get(id) || []).find(c => c.data === data);
        const chamadas = ctx.chamadasPorTurma.get(id) || [];
        const alunos = (ctx.inscricoesPorTurma.get(id) || []).filter(i => ['matriculado', 'concluido', 'nao_concluido', 'desistente'].includes(D.situacao(i)))
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
            .map(i => ({ inscricao_id: i.id, nome: i.nome, situacao: D.situacao(i), marca: chamada?.registros?.[i.id] || null, justificativa: chamada?.justificativas?.[i.id] || '', frequencia: D.frequenciaDaInscricao(i, chamadas).percentual }));
        res.json({ turma: { id, nome: raw.nome, codigo: raw.codigo, frequencia_minima: ctx.turmaPorId.get(id)?.frequencia_minima }, data, futura: data > ctx.hoje, registrada: Boolean(chamada), registrado_por: chamada?.registrado_por || null, registrado_em: chamada?.atualizado_em || chamada?.registrado_em || null, alunos });
    }));
    router.put('/api/gestao/turmas/:id/chamada/:data', can('frequencia.registrar'), wrap(async (req, res) => {
        const registros = req.body?.registros || {}, justificativas = req.body?.justificativas || {};
        await alterar((s, tx) => {
            const ctx = D.contexto(s, now(), { demo });
            const id = Number(req.params.id);
            turmaPermitida(req, ctx, id);
            const raw = s.cursos.find(x => x.id === id);
            const data = calendarDate(req.params.data);
            if (!raw || !data || !D.aulasDaTurma(raw).includes(data)) fail(404, 'Não há aula desta turma nesta data.');
            if (data > ctx.hoje) fail(409, 'A chamada só pode ser registrada no dia da aula ou depois.');
            if (raw.encerramento) fail(409, 'A turma já foi encerrada; a frequência não pode mais ser alterada.');
            const alunos = new Set(s.preInscricoes.filter(i => i.curso_id === id && D.situacao(i) === 'matriculado').map(i => String(i.id)));
            const limpos = {}, just = {};
            for (const [k, v] of Object.entries(registros)) {
                if (!alunos.has(String(k))) continue;
                if (!['P', 'F', 'J'].includes(v)) fail(400, 'Use P (presente), F (falta) ou J (falta justificada).');
                limpos[k] = v;
                if (v === 'J') { const j = texto(justificativas[k], 300, 'A justificativa'); if (!j) fail(400, 'Informe a justificativa de cada falta justificada.'); just[k] = j; }
            }
            if (Object.keys(limpos).length !== alunos.size) fail(400, `Marque todos os ${alunos.size} aluno(s) matriculado(s) antes de salvar.`);
            let chamada = s.chamadas.find(c => c.turma_id === id && c.data === data);
            const antes = chamada ? { ...chamada.registros } : null;
            if (!chamada) { chamada = { id: nextId(s.chamadas), turma_id: id, data, registrado_por: req.equipe.nome, registrado_em: new Date(now()).toISOString() }; s.chamadas.push(chamada); }
            // Marcações de quem não está mais matriculado (evadido, cancelado) continuam como estavam.
            const preservados = Object.fromEntries(Object.entries(chamada.registros || {}).filter(([k]) => !alunos.has(String(k))));
            const justPreservadas = Object.fromEntries(Object.entries(chamada.justificativas || {}).filter(([k]) => !alunos.has(String(k))));
            chamada.registros = { ...preservados, ...limpos }; chamada.justificativas = { ...justPreservadas, ...just }; chamada.atualizado_em = new Date(now()).toISOString(); chamada.atualizado_por = req.equipe.nome;
            const presentes = Object.values(limpos).filter(v => v === 'P').length;
            tx.audit(auditar(req, antes ? 'frequencia.corrigir' : 'frequencia.registrar', { entidade: 'turma', entidade_id: id, resumo: `${antes ? 'Corrigiu' : 'Registrou'} a chamada de ${data.split('-').reverse().join('/')} em ${raw.codigo}: ${presentes} presente(s) de ${alunos.size}` }));
        });
        res.json({ ok: true });
    }));

    // ---------- Inscrições ----------
    function filtrarInscricoes(req, ctx) {
        const f = D.validarFiltros(req.query);
        const e = escopo(req, ctx);
        let { inscricoes } = D.recorte(ctx, f, { turmasPermitidas: e });
        if (req.query.atrasadas === '1') { const prazo = Number(ctx.config.prazo_confirmacao_horas || 48) * 3600000; inscricoes = inscricoes.filter(i => i.criado_em && ctx.now - Date.parse(i.criado_em) > prazo); }
        const q = normalizar(String(req.query.q || '')).slice(0, 80);
        if (q) inscricoes = inscricoes.filter(i => normalizar(`${i.nome} QV-${String(i.id).padStart(6, '0')} ${pii(req) ? i.email || '' : ''}`).includes(q));
        if (req.query.id) inscricoes = inscricoes.filter(i => i.id === Number(req.query.id));
        let linhas = inscricoes.map(i => D.linhaInscricao(ctx, i, { pii: pii(req) }));
        const ordem = String(req.query.ordem || '-criado_em');
        const campo = ordem.replace(/^-/, ''), dir = ordem.startsWith('-') ? -1 : 1;
        if (['criado_em', 'nome', 'turma', 'situacao_rotulo', 'bairro', 'protocolo'].includes(campo)) linhas.sort((a, b) => dir * String(a[campo] ?? '').localeCompare(String(b[campo] ?? ''), 'pt-BR'));
        return { linhas, f };
    }
    router.get('/api/gestao/inscricoes', can('inscricoes.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        const { linhas } = filtrarInscricoes(req, ctx);
        const porPagina = Math.min(100, Math.max(10, Number(req.query.por_pagina) || 25));
        const pagina = Math.max(1, Number(req.query.pagina) || 1);
        const contagem = {};
        for (const l of linhas) contagem[l.situacao] = (contagem[l.situacao] || 0) + 1;
        res.json({ total: linhas.length, pagina, por_pagina: porPagina, contagem, linhas: linhas.slice((pagina - 1) * porPagina, pagina * porPagina) });
    }));
    router.get(['/api/gestao/inscricoes.csv', '/api/gestao/inscricoes.xlsx'], can('inscricoes.ver', 'relatorios.pessoais'), wrap(async (req, res) => {
        const ctx = await ler();
        const { linhas } = filtrarInscricoes(req, ctx);
        const colunas = [{ chave: 'protocolo', titulo: 'Protocolo' }, { chave: 'nome', titulo: 'Nome' }, ...(pii(req) ? [{ chave: 'email', titulo: 'E-mail' }, { chave: 'telefone', titulo: 'Telefone' }] : []),
            { chave: 'bairro', titulo: 'Bairro' }, { chave: 'vinculo_rotulo', titulo: 'Vínculo com Vitória' }, { chave: 'turma_codigo', titulo: 'Código da turma' }, { chave: 'turma', titulo: 'Turma' },
            { chave: 'situacao_rotulo', titulo: 'Situação' }, { chave: 'dia', titulo: 'Data da inscrição' }, { chave: 'certificado', titulo: 'Certificado' }];
        await db.auditLog.append([auditar(req, 'exportacao.inscricoes', { entidade: 'relatorio', resumo: `Exportou ${linhas.length} inscrição(ões) em ${req.path.endsWith('.csv') ? 'CSV' : 'Excel'}${pii(req) ? ' com dados de contato' : ' sem dados de contato'}` })]);
        const nome = `qualifica-vix-inscricoes-${localDay(now())}`;
        if (req.path.endsWith('.csv')) return res.attachment(nome + '.csv').type('text/csv; charset=utf-8').send(csv(colunas, linhas));
        res.attachment(nome + '.xlsx').type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(xlsx([{ nome: 'Inscrições', colunas, linhas, cabecalho: [[`Qualifica Vix — Inscrições exportadas em ${new Date(now()).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}${demo ? ' · base de apresentação, sem dados oficiais' : ''}`], []] }]));
    }));
    router.get('/api/gestao/inscricoes/:id', can('inscricoes.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        const i = ctx.state.preInscricoes.find(x => x.id === Number(req.params.id));
        if (!i) fail(404, 'Inscrição não encontrada.');
        turmaPermitida(req, ctx, i.curso_id);
        const s = D.situacao(i);
        const t = ctx.turmaPorId.get(i.curso_id);
        const fila = D.filaDeEspera(ctx, i.curso_id).map(x => x.id);
        res.json({ inscricao: { ...D.linhaInscricao(ctx, i, { pii: pii(req) }), municipio: i.municipio || null, local_trabalho: pii(req) ? i.local_trabalho || null : undefined,
            elegibilidade: i.elegibilidade || null, aceitou_aviso_lgpd: Boolean(i.aceitou_aviso_lgpd), posicao_fila: fila.includes(i.id) ? fila.indexOf(i.id) + 1 : null,
            frequencia: D.frequenciaDaInscricao(i, ctx.chamadasPorTurma.get(i.curso_id) || []) },
            turma: t ? { id: t.id, nome: t.nome, codigo: t.codigo, fase: t.fase, livres: t.livres, vagas: t.vagas } : null,
            transicoes: req.equipe.permissoes.has('inscricoes.decidir') ? D.TRANSICOES[s].map(para => ({ para, rotulo: D.ACAO[para], exige_justificativa: D.EXIGE_JUSTIFICATIVA.has(para) })) : [],
            historico: (i.historico || []).slice().reverse() });
    }));
    function transicionar(s, ctx, req, i, para, justificativa, comprovacao) {
        const de = D.situacao(i);
        if (!D.TRANSICOES[de]?.includes(para)) fail(409, `Não é possível passar de "${D.SITUACOES[de].rotulo}" para "${D.SITUACOES[para]?.rotulo || para}".`);
        const just = texto(justificativa, 1000, 'A justificativa');
        if ((D.EXIGE_JUSTIFICATIVA.has(para) || ['indeferido', 'desistente'].includes(de)) && just.length < 5) fail(400, 'Registre a justificativa desta decisão.');
        const t = ctx.turmaPorId.get(i.curso_id);
        if (de === 'lista_espera' && D.SITUACOES[para].ocupa) {
            const primeiro = s.preInscricoes.filter(x => x.curso_id === i.curso_id && D.situacao(x) === 'lista_espera')
                .sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)) || a.id - b.id)[0];
            if (primeiro && primeiro.id !== i.id) fail(409, 'A lista de espera segue a ordem de chegada: promova primeiro quem chegou antes.');
        }
        if (!D.SITUACOES[de].ocupa && D.SITUACOES[para].ocupa) {
            const ocupadas = s.preInscricoes.filter(x => x.curso_id === i.curso_id && x.id !== i.id && D.SITUACOES[D.situacao(x)].ocupa).length;
            const raw = s.cursos.find(x => x.id === i.curso_id);
            if (ocupadas >= Number(raw?.vagas || 0)) fail(409, 'Não há vaga livre nesta turma. A inscrição pode permanecer na lista de espera.');
            if (['concluida', 'cancelada', 'arquivada'].includes(t?.fase)) fail(409, 'A turma não aceita mais participantes.');
        }
        if (para === 'matriculado') {
            if (!D.elegivel(i)) fail(409, 'Só é possível confirmar quem mora ou trabalha em Vitória (ES). Registre o vínculo antes de confirmar.');
            if (!['residencia', 'trabalho'].includes(comprovacao)) fail(400, 'Informe o comprovante conferido: residência ou trabalho em Vitória.');
            if (comprovacao === 'residencia' && D.vinculoDe(i) !== 'morador') fail(409, 'O vínculo declarado é de trabalho; confira o comprovante de trabalho em Vitória.');
            if (comprovacao === 'trabalho' && D.vinculoDe(i) !== 'trabalhador') fail(409, 'O vínculo declarado é de moradia; confira o comprovante de residência em Vitória.');
            if (t?.fase === 'cancelada') fail(409, 'A turma foi cancelada.');
            i.elegibilidade = { validada_em: new Date(now()).toISOString(), por: req.equipe.nome, comprovante: comprovacao };
            i.matricula_confirmada_em = new Date(now()).toISOString();
        }
        if (['concluido', 'nao_concluido'].includes(para) && t?.fase !== 'concluida') fail(409, 'A conclusão só pode ser registrada depois do último dia de aula.');
        if (para === 'concluido') {
            const f = D.frequenciaApurada(i, ctx.chamadasPorTurma.get(i.curso_id) || [], t.aulas_realizadas);
            if (!(f.base && f.percentual >= t.frequencia_minima)) fail(409, `A frequência apurada (${f.percentual ?? 0}% de ${f.base} aulas) está abaixo do mínimo de ${t.frequencia_minima}% para conclusão.`);
        }
        D.aplicarSituacao(i, para);
        i.atualizado_em = new Date(now()).toISOString();
        (i.historico ||= []).push({ em: i.atualizado_em, por: req.equipe.nome, de, para, justificativa: just || undefined, comprovante: para === 'matriculado' ? comprovacao : undefined });
        return { de, para };
    }
    router.post('/api/gestao/inscricoes/:id/situacao', can('inscricoes.decidir'), wrap(async (req, res) => {
        const r = await alterar((s, tx) => {
            const ctx = D.contexto(s, now(), { demo });
            const i = s.preInscricoes.find(x => x.id === Number(req.params.id));
            if (!i) fail(404, 'Inscrição não encontrada.');
            turmaPermitida(req, ctx, i.curso_id);
            const { de, para } = transicionar(s, ctx, req, i, req.body?.para, req.body?.justificativa, req.body?.comprovacao);
            tx.audit(auditar(req, `inscricao.${para}`, { entidade: 'inscricao', entidade_id: i.id, resumo: `QV-${String(i.id).padStart(6, '0')}: ${D.SITUACOES[de].rotulo} → ${D.SITUACOES[para].rotulo}`, justificativa: req.body?.justificativa }));
            return { de, para };
        });
        res.json({ ok: true, ...r });
    }));
    router.post('/api/gestao/inscricoes/lote', can('inscricoes.decidir'), wrap(async (req, res) => {
        const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(Number))].filter(Number.isSafeInteger) : [];
        if (!ids.length || ids.length > 200) fail(400, 'Selecione de 1 a 200 inscrições.');
        if (!D.SITUACOES[req.body?.para]) fail(400, 'Escolha a ação.');
        // Cada inscrição é decidida na mesma transação; as que não podem mudar são relatadas sem interromper as demais.
        const resultados = await alterar((s, tx) => {
            const ctx = D.contexto(s, now(), { demo });
            const out = [];
            for (const id of ids) {
                const i = s.preInscricoes.find(x => x.id === id);
                try {
                    if (!i) fail(404, 'Inscrição não encontrada.');
                    turmaPermitida(req, ctx, i.curso_id);
                    const snapshot = structuredClone(i);
                    try { transicionar(s, ctx, req, i, req.body.para, req.body.justificativa, req.body.comprovacao); }
                    catch (erro) { Object.keys(i).forEach(k => delete i[k]); Object.assign(i, snapshot); throw erro; }
                    out.push({ id, ok: true });
                } catch (erro) { out.push({ id, ok: false, erro: erro.status && erro.status < 500 ? erro.message : 'Falha inesperada.' }); }
            }
            const feitas = out.filter(o => o.ok).length;
            if (feitas) tx.audit(auditar(req, `inscricao.lote.${req.body.para}`, { entidade: 'inscricao', resumo: `Ação em lote "${D.ACAO[req.body.para] || req.body.para}" em ${feitas} de ${ids.length} inscrição(ões): ${out.filter(o => o.ok).map(o => `QV-${String(o.id).padStart(6, '0')}`).join(', ').slice(0, 220)}`, justificativa: req.body.justificativa }));
            return out;
        });
        res.json({ resultados, sucesso: resultados.filter(r => r.ok).length, falhas: resultados.filter(r => !r.ok).length });
    }));

    // ---------- Cidadãos ----------
    const chavePessoa = u => u.id;
    function pessoasPermitidas(req, ctx) {
        const e = escopo(req, ctx);
        return e ? new Set(ctx.state.preInscricoes.filter(i => e.has(i.curso_id)).map(i => i.usuario_id)) : null;
    }
    router.get('/api/gestao/cidadaos', can('cidadaos.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        const permitidos = pessoasPermitidas(req, ctx);
        const q = normalizar(String(req.query.q || '')).slice(0, 80);
        const porPessoa = new Map();
        for (const i of ctx.state.preInscricoes) { if (!porPessoa.has(i.usuario_id)) porPessoa.set(i.usuario_id, []); porPessoa.get(i.usuario_id).push(i); }
        let linhas = ctx.state.usuarios.filter(u => !permitidos || permitidos.has(u.id)).map(u => {
            const insc = porPessoa.get(u.id) || [];
            const sit = insc.map(D.situacao);
            return { id: u.id, nome: u.nome, bairro: u.bairro || null, municipio: u.municipio || null, vinculo: D.vinculoDe(u), vinculo_rotulo: D.VINCULO[D.vinculoDe(u)] || 'Não informado', elegivel: D.elegivel(u),
                inscricoes: insc.length, ativas: sit.filter(x => ['pendente_validacao', 'aguardando_documentacao', 'matriculado', 'lista_espera'].includes(x)).length,
                concluidos: sit.filter(x => x === 'concluido').length, cursando: sit.filter(x => x === 'matriculado').length, criado_em: u.criado_em || null,
                ...(pii(req) ? { email: u.email || null, telefone: u.telefone || null } : {}) };
        });
        if (q) linhas = linhas.filter(l => normalizar(`${l.nome} ${l.bairro || ''} ${pii(req) ? l.email || '' : ''}`).includes(q));
        if (req.query.bairro) linhas = linhas.filter(l => normalizar(l.bairro) === normalizar(req.query.bairro));
        if (req.query.vinculo) linhas = linhas.filter(l => l.vinculo === req.query.vinculo);
        if (req.query.trajetoria === 'concluintes') linhas = linhas.filter(l => l.concluidos > 0);
        if (req.query.trajetoria === 'cursando') linhas = linhas.filter(l => l.cursando > 0);
        if (req.query.trajetoria === 'sem_inscricao') linhas = linhas.filter(l => !l.inscricoes);
        linhas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        const porPagina = Math.min(100, Math.max(10, Number(req.query.por_pagina) || 25)), pagina = Math.max(1, Number(req.query.pagina) || 1);
        res.json({ total: linhas.length, pagina, por_pagina: porPagina, linhas: linhas.slice((pagina - 1) * porPagina, pagina * porPagina) });
    }));
    // Possíveis duplicados: mesmo e-mail (normalizado), mesmo CPF ou mesmo nome com mesma data de nascimento. Nunca funde automaticamente.
    router.get('/api/gestao/cidadaos/duplicados', can('cidadaos.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        if (escopo(req, ctx)) fail(403, 'Seu perfil não tem permissão para esta ação.');
        const grupos = new Map();
        const add = (chave, motivo, u) => { if (!chave) return; const k = motivo + '|' + chave; if (!grupos.has(k)) grupos.set(k, { motivo, ids: new Set() }); grupos.get(k).ids.add(u.id); };
        for (const u of ctx.state.usuarios) {
            add(String(u.email || '').trim().toLowerCase().replace(/\+[^@]*@/, '@'), 'Mesmo e-mail', u);
            add(String(u.cpf || '').replace(/\D/g, '').length === 11 ? String(u.cpf).replace(/\D/g, '') : null, 'Mesmo CPF', u);
            add(u.data_nascimento ? normalizar(u.nome) + '|' + u.data_nascimento : null, 'Mesmo nome e data de nascimento', u);
            add(normalizar(u.nome).split(' ').length >= 3 ? normalizar(u.nome) : null, 'Nome completo idêntico', u);
        }
        const ignorados = new Set((ctx.state.duplicadosIgnorados || []).map(String));
        const pessoa = id => { const u = ctx.state.usuarios.find(x => x.id === id); return { id, nome: u.nome, bairro: u.bairro || null, criado_em: u.criado_em || null, ...(pii(req) ? { email: u.email || null } : {}) }; };
        const lista = [...grupos.values()].filter(g => g.ids.size > 1).map(g => ({ motivo: g.motivo, chave: [...g.ids].sort((a, b) => a - b).join('-'), pessoas: [...g.ids].map(pessoa) }))
            .filter(g => !ignorados.has(g.chave));
        res.json({ grupos: lista.filter((g, i, arr) => arr.findIndex(x => x.chave === g.chave) === i) });
    }));
    router.post('/api/gestao/cidadaos/duplicados/ignorar', can('cidadaos.editar'), wrap(async (req, res) => {
        const chave = String(req.body?.chave || '');
        if (!/^\d+(-\d+)+$/.test(chave)) fail(400, 'Grupo inválido.');
        await alterar((s, tx) => { s.duplicadosIgnorados ||= []; if (!s.duplicadosIgnorados.includes(chave)) s.duplicadosIgnorados.push(chave); tx.audit(auditar(req, 'cidadao.duplicado_descartado', { entidade: 'cidadao', resumo: `Marcou os cadastros ${chave.replaceAll('-', ', ')} como pessoas distintas`, justificativa: req.body?.justificativa })); });
        res.json({ ok: true });
    }));
    router.get('/api/gestao/cidadaos/:id', can('cidadaos.ver'), wrap(async (req, res) => {
        const ctx = await ler();
        const id = Number(req.params.id);
        const permitidos = pessoasPermitidas(req, ctx);
        const u = ctx.state.usuarios.find(x => x.id === id);
        if (!u || (permitidos && !permitidos.has(id))) fail(404, 'Cadastro não encontrado.');
        const e = escopo(req, ctx);
        const inscricoes = ctx.state.preInscricoes.filter(i => i.usuario_id === id && (!e || e.has(i.curso_id))).sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)))
            .map(i => ({ ...D.linhaInscricao(ctx, i), frequencia: D.frequenciaDaInscricao(i, ctx.chamadasPorTurma.get(i.curso_id) || []), historico: i.historico || [] }));
        const certificados = ctx.state.certificados.filter(c => inscricoes.some(i => i.id === c.inscricao_id)).map(c => ({ codigo: c.codigo, curso: c.curso, emitido_em: c.emitido_em, status: c.status }));
        const contato = /e-?mail|telefone|whatsapp|local_trabalho|cpf|nascimento/i;
        const historico = (await db.auditLog.list()).filter(a => (a.entidade === 'cidadao' && Number(a.entidade_id) === id) || (a.entidade === 'inscricao' && inscricoes.some(i => i.id === Number(a.entidade_id)))).slice(0, 60)
            .map(a => (pii(req) || !a.alteracoes ? a : { ...a, alteracoes: Object.fromEntries(Object.entries(a.alteracoes).filter(([k]) => !contato.test(k))) }));
        const pendencias = inscricoes.filter(i => ['pendente_validacao', 'aguardando_documentacao'].includes(i.situacao)).map(i => `${i.protocolo}: ${i.situacao_rotulo}`);
        const ficha = { id: u.id, nome: u.nome, bairro: u.bairro || null, municipio: u.municipio || null, uf: u.uf || 'ES', vinculo: D.vinculoDe(u), vinculo_rotulo: D.VINCULO[D.vinculoDe(u)] || 'Não informado',
            elegivel: D.elegivel(u), local_trabalho: u.local_trabalho || null, genero: u.genero || null, escolaridade: u.escolaridade || null, faixa_etaria: D.faixaEtaria(u.data_nascimento, ctx.hoje),
            criado_em: u.criado_em || null, demonstrativo: Boolean(u.demonstrativo), observacoes: u.observacoes || '' };
        if (pii(req)) Object.assign(ficha, { email: u.email || null, telefone: u.telefone || null, cpf: u.cpf ? String(u.cpf).replace(/\D/g, '').replace(/^(\d{3})\d{6}(\d{2})$/, '$1.•••.•••-$2') : null, data_nascimento: u.data_nascimento || null });
        res.json({ cidadao: ficha, inscricoes, certificados, pendencias, historico, pode_editar: req.equipe.permissoes.has('cidadaos.editar') });
    }));
    router.patch('/api/gestao/cidadaos/:id', can('cidadaos.editar'), wrap(async (req, res) => {
        const b = req.body || {};
        await alterar((s, tx) => {
            const u = s.usuarios.find(x => x.id === Number(req.params.id));
            if (!u) fail(404, 'Cadastro não encontrado.');
            const novos = {};
            if (b.nome !== undefined) { novos.nome = texto(b.nome, 120, 'O nome'); if (novos.nome.length < 3) fail(400, 'Informe o nome completo.'); }
            if (b.email !== undefined) { novos.email = texto(b.email, 254, 'O e-mail').toLowerCase(); if (novos.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(novos.email)) fail(400, 'E-mail inválido.'); if (demo && novos.email && !novos.email.endsWith('@example.com')) fail(400, 'Na demonstração, use e-mails fictícios @example.com.'); }
            if (b.telefone !== undefined) novos.telefone = texto(b.telefone, 20, 'O telefone');
            if (b.bairro !== undefined) novos.bairro = texto(b.bairro, 80, 'O bairro');
            if (b.local_trabalho !== undefined) novos.local_trabalho = texto(b.local_trabalho, 160, 'O local de trabalho');
            if (b.observacoes !== undefined) novos.observacoes = texto(b.observacoes, 1000, 'As observações');
            if (b.vinculo !== undefined) {
                if (!['morador', 'trabalhador'].includes(b.vinculo)) fail(400, 'O programa atende somente quem mora ou trabalha em Vitória.');
                Object.assign(novos, { vinculo: b.vinculo, mora_vitoria: b.vinculo === 'morador' ? 'sim' : 'nao', trabalha_vitoria: b.vinculo === 'trabalhador' ? 'sim' : 'nao' });
                if (b.vinculo === 'morador') novos.municipio = 'Vitória';
            }
            const justificativa = texto(b.justificativa, 500, 'A justificativa');
            if (justificativa.length < 5) fail(400, 'Informe o motivo da correção cadastral.');
            const alteracoes = diferencas(u, novos);
            if (!Object.keys(alteracoes).length) fail(400, 'Nenhuma alteração informada.');
            Object.assign(u, novos, { atualizado_em: new Date(now()).toISOString() });
            // Inscrições em aberto passam a refletir o cadastro corrigido.
            for (const i of s.preInscricoes.filter(x => x.usuario_id === u.id && ['pendente_validacao', 'aguardando_documentacao', 'lista_espera'].includes(D.situacao(x)))) Object.assign(i, novos);
            tx.audit(auditar(req, 'cidadao.editar', { entidade: 'cidadao', entidade_id: u.id, resumo: `Corrigiu o cadastro de ${u.nome}`, alteracoes, justificativa }));
        });
        res.json({ ok: true });
    }));

    // ---------- Lista de interesse (demanda espontânea) ----------
    router.get('/api/gestao/interessados', can('inscricoes.ver'), wrap(async (req, res) => {
        if (req.equipe.perfil === 'instrutor') fail(403, 'Seu perfil não tem permissão para esta ação.');
        const s = await db.readState();
        res.json((s.interessados || []).slice().sort((a, b) => b.id - a.id).map(l => ({ id: l.id, nome: l.nome, perfil_curso: l.perfil_curso || null, regiao: l.regiao || null, status: l.status, criado_em: l.criado_em || null, ...(pii(req) ? { email: l.email || null, whatsapp: l.whatsapp || null } : {}) })));
    }));
    router.put('/api/gestao/interessados/:id', can('inscricoes.decidir'), wrap(async (req, res) => {
        const status = req.body?.status;
        if (!['aguardando', 'contatado', 'inscrito', 'sem_interesse', 'sem_contato'].includes(status)) fail(400, 'Situação inválida.');
        await alterar((s, tx) => { const l = (s.interessados || []).find(x => x.id === Number(req.params.id)); if (!l) fail(404, 'Registro não encontrado.'); const antes = l.status; l.status = status; if (status === 'contatado') l.enviado_em ||= new Date(now()).toISOString(); tx.audit(auditar(req, 'interessado.status', { entidade: 'interessado', entidade_id: l.id, resumo: `Atualizou o interesse #${l.id}`, alteracoes: { status: [antes, status] } })); });
        res.json({ ok: true });
    }));

    // ---------- Chatbot ----------
    router.get('/api/gestao/chatbot', can('chatbot.ver'), wrap(async (req, res) => {
        const f = D.validarFiltros(req.query);
        const ctx = await ler();
        const r = chatbot.resumo(await db.doc('chatbot').read(), { de: f.de, ate: f.ate, nomeTurma: id => ctx.turmaPorId.get(id)?.nome });
        const historicoFaq = (await db.auditLog.list()).filter(a => a.entidade === 'faq').slice(0, 30);
        res.json({ ...r, faq: ctx.state.faq.slice().sort((a, b) => a.ordem - b.ordem || a.id - b.id), historico_faq: historicoFaq,
            fonte: 'O assistente responde somente com turmas publicadas e vagas calculadas pelo servidor; alterações nas turmas valem na próxima mensagem.' });
    }));
    const faqCampos = b => {
        const pergunta = texto(b.pergunta, 300, 'A pergunta'), resposta = texto(b.resposta, 3000, 'A resposta'), ordem = Number(b.ordem ?? 0);
        if (pergunta.length < 5 || resposta.length < 5) fail(400, 'Informe a pergunta e a resposta.');
        if (!Number.isInteger(ordem) || ordem < 0 || ordem > 999) fail(400, 'Ordem inválida.');
        return { pergunta, resposta, ordem };
    };
    router.post('/api/gestao/chatbot/faq', can('chatbot.editar'), wrap(async (req, res) => {
        const campos = faqCampos(req.body || {});
        const id = await alterar((s, tx) => { const novo = { id: nextId(s.faq), ...campos }; s.faq.push(novo); tx.audit(auditar(req, 'faq.criar', { entidade: 'faq', entidade_id: novo.id, resumo: `Incluiu a pergunta "${campos.pergunta.slice(0, 80)}"` })); return novo.id; });
        res.status(201).json({ id });
    }));
    router.put('/api/gestao/chatbot/faq/:id', can('chatbot.editar'), wrap(async (req, res) => {
        const campos = faqCampos(req.body || {});
        await alterar((s, tx) => { const f = s.faq.find(x => x.id === Number(req.params.id)); if (!f) fail(404, 'Pergunta não encontrada.'); tx.audit(auditar(req, 'faq.editar', { entidade: 'faq', entidade_id: f.id, resumo: `Editou a pergunta "${campos.pergunta.slice(0, 80)}"`, alteracoes: diferencas(f, campos) })); Object.assign(f, campos); });
        res.json({ ok: true });
    }));
    router.delete('/api/gestao/chatbot/faq/:id', can('chatbot.editar'), wrap(async (req, res) => {
        await alterar((s, tx) => { const f = s.faq.find(x => x.id === Number(req.params.id)); if (!f) fail(404, 'Pergunta não encontrada.'); s.faq = s.faq.filter(x => x.id !== f.id); tx.audit(auditar(req, 'faq.remover', { entidade: 'faq', entidade_id: f.id, resumo: `Removeu a pergunta "${f.pergunta.slice(0, 80)}"` })); });
        res.json({ ok: true });
    }));
    router.post('/api/gestao/chatbot/perguntas/resolver', can('chatbot.editar'), wrap(async (req, res) => {
        const chave = String(req.body?.chave || '').slice(0, 200);
        await db.doc('chatbot').mutate((d, tx) => { chatbot.normalizarDoc(d); const p = d.perguntas[chave]; if (!p) fail(404, 'Pergunta não encontrada.'); p.resolvida = true; p.resolvida_em = new Date(now()).toISOString(); tx.audit(auditar(req, 'chatbot.pergunta_tratada', { entidade: 'faq', resumo: `Marcou como tratada a dúvida "${p.texto.slice(0, 80)}"` })); });
        res.json({ ok: true });
    }));

    // ---------- Auditoria e configurações ----------
    router.get('/api/gestao/auditoria', can('auditoria.ver'), wrap(async (req, res) => {
        let lista = await db.auditLog.list();
        const q = normalizar(String(req.query.q || ''));
        if (req.query.acao) lista = lista.filter(a => String(a.acao).startsWith(String(req.query.acao)));
        if (req.query.ator) lista = lista.filter(a => String(a.ator?.id) === String(req.query.ator));
        if (req.query.de) lista = lista.filter(a => localDay(a.em) >= req.query.de);
        if (req.query.ate) lista = lista.filter(a => localDay(a.em) <= req.query.ate);
        if (q) lista = lista.filter(a => normalizar(`${a.resumo} ${a.ator?.nome} ${a.acao}`).includes(q));
        const porPagina = 50, pagina = Math.max(1, Number(req.query.pagina) || 1);
        const atores = [...new Map((await db.auditLog.list()).filter(a => a.ator?.id).map(a => [a.ator.id, a.ator])).values()];
        res.json({ total: lista.length, pagina, por_pagina: porPagina, entradas: lista.slice((pagina - 1) * porPagina, pagina * porPagina), atores });
    }));
    router.get('/api/gestao/configuracoes', wrap(async (_req, res) => {
        const s = migrarEstado(await db.readState(), { nomeArea });
        res.json({ ...s.configuracoes[0], demonstracao: demo, schema_version: s.schema_version });
    }));
    router.put('/api/gestao/configuracoes', can('configuracoes.editar'), wrap(async (req, res) => {
        const b = req.body || {};
        const regras = { limite_inscricoes_semestre: [1, 10], prazo_confirmacao_horas: [1, 168], frequencia_minima_padrao: [50, 100], ocupacao_baixa_percentual: [10, 90], dias_alerta_inicio: [1, 30] };
        const novos = {};
        for (const [k, [min, max]] of Object.entries(regras)) if (b[k] !== undefined) { const v = Number(b[k]); if (!Number.isInteger(v) || v < min || v > max) fail(400, `Valor inválido para ${k.replaceAll('_', ' ')} (de ${min} a ${max}).`); novos[k] = v; }
        await alterar((s, tx) => { const c = s.configuracoes[0]; const alteracoes = diferencas(c, novos); Object.assign(c, novos); tx.audit(auditar(req, 'configuracoes.editar', { entidade: 'configuracao', resumo: 'Alterou regras do programa', alteracoes })); });
        res.json({ ok: true });
    }));

    return router;
}

module.exports = { createGestaoRouter, nomeArea, LOCAIS, AREAS, MODALIDADES };
