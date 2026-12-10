// Regras e cálculos da gestão. Todo número exibido no painel, nas pendências e nos relatórios sai daqui,
// a partir do estado do banco e do relógio do servidor (America/Sao_Paulo). Disponibilidade continua em course-state.js.
const { createLocalDb } = require('../local-db');
const { localDay, calendarDate } = require('../course-state');
const { migrarEstado, normalizar } = require('./migracao');

const DIA = 86400000;

// ---------- Situação da inscrição ----------
const SITUACOES = {
    pendente_validacao: { rotulo: 'Aguardando validação', tom: 'aviso', ocupa: true },
    aguardando_documentacao: { rotulo: 'Aguardando documentação', tom: 'aviso', ocupa: true },
    lista_espera: { rotulo: 'Lista de espera', tom: 'info', ocupa: false },
    matriculado: { rotulo: 'Confirmada', tom: 'sucesso', ocupa: true },
    concluido: { rotulo: 'Concluída', tom: 'sucesso', ocupa: false },
    nao_concluido: { rotulo: 'Não concluída', tom: 'neutro', ocupa: false },
    desistente: { rotulo: 'Evadida', tom: 'perigo', ocupa: false },
    cancelado: { rotulo: 'Cancelada', tom: 'neutro', ocupa: false },
    indeferido: { rotulo: 'Indeferida', tom: 'perigo', ocupa: false },
};
const LEGADO = { inscrito: 'pendente_validacao', titular: 'pendente_validacao', suplente: 'lista_espera', certificado_emitido: 'concluido', evadido: 'desistente', desistencia: 'desistente', nao_compareceu: 'desistente', pendente: 'pendente_validacao' };
function situacao(inscricao) {
    let s = String(inscricao.status || 'pendente_validacao').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    s = LEGADO[s] || s;
    if (inscricao.status_inscricao === 'suplente' && SITUACOES[s]?.ocupa) return 'lista_espera';
    return SITUACOES[s] ? s : 'pendente_validacao';
}
// Transições permitidas e se exigem justificativa.
const TRANSICOES = {
    pendente_validacao: ['aguardando_documentacao', 'matriculado', 'indeferido', 'cancelado'],
    aguardando_documentacao: ['pendente_validacao', 'matriculado', 'indeferido', 'cancelado'],
    lista_espera: ['pendente_validacao', 'cancelado'],
    matriculado: ['desistente', 'cancelado', 'concluido', 'nao_concluido'],
    nao_concluido: ['concluido'],
    indeferido: ['pendente_validacao'],
    desistente: ['matriculado'],
    concluido: [], cancelado: [],
};
const EXIGE_JUSTIFICATIVA = new Set(['indeferido', 'cancelado', 'desistente', 'nao_concluido']);
const ACAO = { aguardando_documentacao: 'Solicitar documentação', pendente_validacao: 'Voltar para validação', matriculado: 'Confirmar inscrição', indeferido: 'Indeferir', cancelado: 'Cancelar', desistente: 'Registrar evasão', concluido: 'Registrar conclusão', nao_concluido: 'Registrar não conclusão' };

// Grava a nova situação mantendo os campos lidos pela área pública e pelas rotas antigas.
function aplicarSituacao(inscricao, nova) {
    inscricao.status = nova;
    inscricao.status_inscricao = nova === 'lista_espera' ? 'suplente' : 'titular';
    inscricao.situacao_final = { pendente_validacao: 'inscrito', aguardando_documentacao: 'inscrito', lista_espera: 'inscrito' }[nova] || nova;
    inscricao.matricula_confirmada = ['matriculado', 'concluido'].includes(nova) ? 1 : 0;
}

const elegivel = pessoa => ['morador', 'trabalhador'].includes(pessoa?.vinculo) || pessoa?.mora_vitoria === 'sim' || pessoa?.trabalha_vitoria === 'sim';
const vinculoDe = pessoa => pessoa?.vinculo || (pessoa?.mora_vitoria === 'sim' ? 'morador' : pessoa?.trabalha_vitoria === 'sim' ? 'trabalhador' : null);
const VINCULO = { morador: 'Mora em Vitória', trabalhador: 'Trabalha em Vitória' };

// ---------- Aulas e frequência ----------
const minutos = h => { const m = /^(\d{2}):(\d{2})/.exec(h || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
function aulasDaTurma(turma) {
    const inicio = calendarDate(turma.data_inicio), fim = calendarDate(turma.data_termino);
    if (!inicio || !fim || fim < inicio) return [];
    const dias = Array.isArray(turma.dias_semana) && turma.dias_semana.length ? turma.dias_semana : [1, 2, 3, 4, 5];
    const duracao = (minutos(turma.horario_termino) ?? 0) - (minutos(turma.horario_inicio) ?? 0);
    const limite = turma.carga_horaria && duracao > 0 ? Math.ceil((Number(turma.carga_horaria) * 60) / duracao) : Infinity;
    const datas = [];
    for (let t = Date.parse(inicio + 'T12:00:00Z'); t <= Date.parse(fim + 'T12:00:00Z') && datas.length < limite && datas.length < 400; t += DIA) {
        if (dias.includes(new Date(t).getUTCDay())) datas.push(new Date(t).toISOString().slice(0, 10));
    }
    return datas;
}

function frequenciaDaInscricao(inscricao, chamadas) {
    let presencas = 0, faltas = 0, justificadas = 0;
    const sequencia = [];
    for (const chamada of chamadas) {
        const marca = chamada.registros?.[inscricao.id];
        if (!marca) continue;
        if (marca === 'P') presencas++; else if (marca === 'J') justificadas++; else faltas++;
        sequencia.push(marca);
    }
    const registradas = presencas + faltas + justificadas;
    return { presencas, faltas, justificadas, registradas, percentual: registradas ? Math.round((presencas / registradas) * 1000) / 10 : null, ultimas: sequencia.slice(-3) };
}
// Frequência para conclusão e certificado: aulas já realizadas sem chamada não contam como presença,
// para que registros parciais não inflem o percentual (uma presença em 14 aulas não conclui ninguém).
function frequenciaApurada(inscricao, chamadas, aulasRealizadas) {
    const f = frequenciaDaInscricao(inscricao, chamadas);
    const base = Math.max(f.registradas, Number(aulasRealizadas) || 0);
    return { ...f, base, percentual: base ? Math.round((f.presencas / base) * 1000) / 10 : null };
}
// Critério transparente de risco de evasão: frequência abaixo do mínimo após 3 aulas ou duas faltas seguidas sem justificativa.
function riscoEvasao(freq, minimo) {
    if (!freq.registradas) return null;
    if (freq.registradas >= 3 && freq.percentual < minimo) return `Frequência de ${freq.percentual}% (mínimo ${minimo}%)`;
    if (freq.ultimas.length >= 2 && freq.ultimas.slice(-2).every(m => m === 'F')) return 'Duas faltas seguidas sem justificativa';
    return null;
}

// ---------- Visão consolidada ----------
function contexto(stateOriginal, now = Date.now(), { demo = true } = {}) {
    const state = migrarEstado(structuredClone(stateOriginal));
    const hoje = localDay(now);
    const config = state.configuracoes[0];
    const publicas = new Map(createLocalDb(state, { demo }).getPublicCourses(now).map(c => [c.id, c]));
    const catalogo = new Map(state.catalogo.map(c => [c.id, c]));
    const instrutores = new Map(state.instrutores.map(i => [i.id, i]));
    const chamadasPorTurma = new Map();
    for (const ch of state.chamadas) { if (!chamadasPorTurma.has(ch.turma_id)) chamadasPorTurma.set(ch.turma_id, []); chamadasPorTurma.get(ch.turma_id).push(ch); }
    for (const lista of chamadasPorTurma.values()) lista.sort((a, b) => a.data.localeCompare(b.data));
    const inscricoesPorTurma = new Map();
    for (const i of state.preInscricoes) { if (!inscricoesPorTurma.has(i.curso_id)) inscricoesPorTurma.set(i.curso_id, []); inscricoesPorTurma.get(i.curso_id).push(i); }
    const certificadoPorInscricao = new Map(state.certificados.filter(c => c.status === 'valido').map(c => [c.inscricao_id, c]));

    const turmas = state.cursos.map(raw => {
        const pub = publicas.get(raw.id) || {};
        const curso = catalogo.get(raw.catalogo_id) || {};
        const minimo = Number(curso.frequencia_minima || config.frequencia_minima_padrao);
        const aulas = aulasDaTurma(raw);
        const chamadas = chamadasPorTurma.get(raw.id) || [];
        const datasRegistradas = new Set(chamadas.map(c => c.data));
        const realizadas = aulas.filter(d => d < hoje || (d === hoje && datasRegistradas.has(d)));
        const inscricoes = inscricoesPorTurma.get(raw.id) || [];
        const porSituacao = {};
        for (const i of inscricoes) { const s = situacao(i); porSituacao[s] = (porSituacao[s] || 0) + 1; }
        const matriculados = inscricoes.filter(i => ['matriculado', 'concluido', 'nao_concluido', 'desistente'].includes(situacao(i)));
        const freqs = matriculados.map(i => frequenciaDaInscricao(i, chamadas)).filter(f => f.registradas);
        const frequenciaMedia = freqs.length ? Math.round(freqs.reduce((s, f) => s + f.percentual, 0) / freqs.length * 10) / 10 : null;
        const encerrada = Boolean(raw.data_termino && hoje > calendarDate(raw.data_termino));
        const iniciada = Boolean(raw.data_inicio && hoje >= calendarDate(raw.data_inicio));
        let fase = 'planejada';
        if (raw.status === 'cancelado') fase = 'cancelada';
        else if (raw.status === 'arquivado') fase = 'arquivada';
        else if (raw.status === 'rascunho') fase = 'rascunho';
        else if (encerrada) fase = 'concluida';
        else if (iniciada) fase = 'em_andamento';
        else if (['aberto', 'esgotado'].includes(pub.situacao)) fase = 'inscricoes_abertas';
        else fase = 'futura';
        return {
            id: raw.id, codigo: raw.codigo, nome: pub.nome || raw.nome, catalogo_id: raw.catalogo_id, curso: curso.nome || raw.nome,
            area: pub.categoria, local_id: raw.local_id, local: pub.local, modalidade: pub.modalidade,
            instrutor_id: raw.instrutor_id ?? null, instrutor: instrutores.get(raw.instrutor_id)?.nome || null,
            data_inicio: calendarDate(raw.data_inicio), data_termino: calendarDate(raw.data_termino), horario_inicio: pub.horario_inicio, horario_termino: pub.horario_termino,
            dias_semana: raw.dias_semana || [1, 2, 3, 4, 5], dias_rotulo: (raw.dias_semana || [1, 2, 3, 4, 5]).map(d => DIAS[d]).join(', '),
            abertura: calendarDate(raw.data_abertura_inscricao || ''), encerramento_inscricao: calendarDate(raw.data_encerramento_inscricao || ''),
            carga_horaria: raw.carga_horaria || curso.carga_horaria || null, status: raw.status, situacao: pub.situacao, situacao_rotulo: pub.situacao_label,
            aceita_inscricoes: Boolean(pub.aceita_inscricoes), publicado: Boolean(pub.publicado), fase,
            vagas: Number(raw.vagas) || 0, ocupadas: pub.inscritos || 0, livres: Math.max(0, (Number(raw.vagas) || 0) - (pub.inscritos || 0)),
            ocupacao: raw.vagas ? (pub.inscritos || 0) / Number(raw.vagas) : 0,
            por_situacao: porSituacao, lista_espera: porSituacao.lista_espera || 0, total_inscricoes: inscricoes.length,
            aulas_total: aulas.length, aulas_realizadas: realizadas.length, aulas_sem_registro: realizadas.filter(d => !datasRegistradas.has(d)),
            frequencia_minima: minimo, frequencia_media: frequenciaMedia,
            certificados: matriculados.filter(i => certificadoPorInscricao.has(i.id)).length,
            cancelamento: raw.cancelamento || null, reagendamentos: raw.reagendamentos || [], demonstrativo: Boolean(raw.demonstrativo),
        };
    });
    return { state, hoje, now, config, turmas, turmaPorId: new Map(turmas.map(t => [t.id, t])), catalogo, instrutores, chamadasPorTurma, inscricoesPorTurma, certificadoPorInscricao };
}

// Linha de inscrição para listas (sem documentos; contato só com permissão de dados pessoais).
function linhaInscricao(ctx, i, { pii = false } = {}) {
    const t = ctx.turmaPorId.get(i.curso_id) || {};
    const s = situacao(i);
    const criado = i.criado_em ? Date.parse(i.criado_em) : null;
    return {
        id: i.id, protocolo: `QV-${String(i.id).padStart(6, '0')}`, usuario_id: i.usuario_id ?? null, nome: i.nome || 'Sem nome',
        bairro: i.bairro || null, vinculo: vinculoDe(i), vinculo_rotulo: VINCULO[vinculoDe(i)] || 'Não informado', elegivel: elegivel(i),
        turma_id: i.curso_id, turma: t.nome, turma_codigo: t.codigo, local: t.local, fase_turma: t.fase,
        situacao: s, situacao_rotulo: SITUACOES[s].rotulo, tom: SITUACOES[s].tom, origem: i.origem || 'site',
        criado_em: i.criado_em || null, dia: i.criado_em ? localDay(i.criado_em) : null,
        espera_horas: criado && ['pendente_validacao', 'aguardando_documentacao'].includes(s) ? Math.floor((ctx.now - criado) / 3600000) : null,
        atualizado_em: i.atualizado_em || null, certificado: ctx.certificadoPorInscricao.get(i.id)?.codigo || null,
        ...(pii ? { email: i.email || null, telefone: i.telefone || i.whatsapp || null } : {}),
    };
}

// Posição na fila: ordem de chegada entre as inscrições em lista de espera da mesma turma.
function filaDeEspera(ctx, turmaId) {
    return (ctx.inscricoesPorTurma.get(turmaId) || []).filter(i => situacao(i) === 'lista_espera')
        .sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)) || a.id - b.id);
}

// ---------- Pendências (central de atenção) ----------
function pendencias(ctx, { turmasPermitidas = null } = {}) {
    const itens = [];
    const permitida = t => !turmasPermitidas || turmasPermitidas.has(t.id);
    const ativas = ctx.turmas.filter(t => !['cancelada', 'arquivada', 'rascunho'].includes(t.fase) && permitida(t));
    const inscricoes = ctx.state.preInscricoes.filter(i => !turmasPermitidas || turmasPermitidas.has(i.curso_id));
    const prazo = Number(ctx.config.prazo_confirmacao_horas || 48);
    const pendentes = inscricoes.filter(i => situacao(i) === 'pendente_validacao');
    const atrasadas = pendentes.filter(i => i.criado_em && ctx.now - Date.parse(i.criado_em) > prazo * 3600000);
    if (atrasadas.length) itens.push({ id: 'validacao-atrasada', gravidade: 'alta', modulo: 'Inscrições', titulo: 'Validações fora do prazo', descricao: `${atrasadas.length} inscrição(ões) aguardam validação há mais de ${prazo} horas.`, quantidade: atrasadas.length, link: '/admin/inscricoes?situacao=pendente_validacao&atrasadas=1' });
    if (pendentes.length - atrasadas.length > 0) itens.push({ id: 'validacao', gravidade: 'media', modulo: 'Inscrições', titulo: 'Inscrições aguardando validação', descricao: `${pendentes.length - atrasadas.length} inscrição(ões) dentro do prazo de ${prazo} horas.`, quantidade: pendentes.length - atrasadas.length, link: '/admin/inscricoes?situacao=pendente_validacao' });
    const documentacao = inscricoes.filter(i => situacao(i) === 'aguardando_documentacao');
    if (documentacao.length) itens.push({ id: 'documentacao', gravidade: 'media', modulo: 'Inscrições', titulo: 'Documentação pendente', descricao: `${documentacao.length} pessoa(s) precisam apresentar comprovante de residência ou de trabalho em Vitória.`, quantidade: documentacao.length, link: '/admin/inscricoes?situacao=aguardando_documentacao' });
    for (const t of ativas) {
        const diasParaInicio = t.data_inicio ? Math.round((Date.parse(t.data_inicio + 'T12:00:00Z') - Date.parse(ctx.hoje + 'T12:00:00Z')) / DIA) : null;
        const fila = t.lista_espera;
        if (fila && t.livres > 0 && !['concluida', 'em_andamento'].includes(t.fase)) itens.push({ id: `vaga-liberada-${t.id}`, gravidade: 'alta', modulo: 'Lista de espera', turma_id: t.id, titulo: `Vaga livre com fila: ${t.nome}`, descricao: `${t.livres} vaga(s) livre(s) e ${fila} pessoa(s) na lista de espera. Promova pela ordem de chegada.`, quantidade: Math.min(fila, t.livres), link: `/admin/turmas/${t.id}?aba=espera` });
        if (diasParaInicio !== null && diasParaInicio >= 0 && diasParaInicio <= Number(ctx.config.dias_alerta_inicio || 7)) {
            const pend = (t.por_situacao.pendente_validacao || 0) + (t.por_situacao.aguardando_documentacao || 0);
            itens.push({ id: `inicio-${t.id}`, gravidade: pend ? 'alta' : 'baixa', modulo: 'Turmas', turma_id: t.id, titulo: `Começa ${diasParaInicio === 0 ? 'hoje' : diasParaInicio === 1 ? 'amanhã' : `em ${diasParaInicio} dias`}: ${t.nome}`, descricao: `${t.ocupadas} de ${t.vagas} vagas ocupadas${pend ? `, ${pend} inscrição(ões) ainda sem validação` : ''}${t.instrutor ? '' : ', sem instrutor definido'}.`, quantidade: 1, link: `/admin/turmas/${t.id}` });
        }
        const baixa = Number(ctx.config.ocupacao_baixa_percentual || 50) / 100;
        if (t.fase === 'inscricoes_abertas' && t.ocupacao < baixa && t.encerramento_inscricao) {
            const restam = Math.round((Date.parse(t.encerramento_inscricao + 'T12:00:00Z') - Date.parse(ctx.hoje + 'T12:00:00Z')) / DIA);
            if (restam <= 7) itens.push({ id: `ocupacao-${t.id}`, gravidade: 'media', modulo: 'Turmas', turma_id: t.id, titulo: `Baixa ocupação: ${t.nome}`, descricao: `${Math.round(t.ocupacao * 100)}% das vagas ocupadas e as inscrições terminam em ${restam} dia(s). Considere divulgar no bairro.`, quantidade: 1, link: `/admin/turmas/${t.id}` });
        }
        if (t.fase === 'inscricoes_abertas' && t.livres === 0) itens.push({ id: `lotada-${t.id}`, gravidade: 'baixa', modulo: 'Turmas', turma_id: t.id, titulo: `Turma lotada: ${t.nome}`, descricao: `Todas as ${t.vagas} vagas estão ocupadas${fila ? ` e ${fila} pessoa(s) aguardam na fila` : ''}. Avalie abrir nova turma.`, quantidade: 1, link: `/admin/turmas/${t.id}` });
        if (t.fase === 'em_andamento' && t.aulas_sem_registro.length) itens.push({ id: `frequencia-${t.id}`, gravidade: t.aulas_sem_registro.length > 2 ? 'alta' : 'media', modulo: 'Frequência', turma_id: t.id, titulo: `Frequência não registrada: ${t.nome}`, descricao: `${t.aulas_sem_registro.length} aula(s) já realizada(s) sem chamada (${t.aulas_sem_registro.slice(-3).map(d => d.split('-').reverse().slice(0, 2).join('/')).join(', ')}).`, quantidade: t.aulas_sem_registro.length, link: `/admin/frequencia?turma=${t.id}` });
        if (!t.instrutor_id && ['inscricoes_abertas', 'futura', 'em_andamento'].includes(t.fase)) itens.push({ id: `instrutor-${t.id}`, gravidade: 'media', modulo: 'Turmas', turma_id: t.id, titulo: `Sem instrutor: ${t.nome}`, descricao: 'Defina o instrutor responsável para liberar o registro de frequência.', quantidade: 1, link: `/admin/turmas/${t.id}` });
        if (t.fase === 'concluida') {
            const abertos = t.por_situacao.matriculado || 0;
            if (abertos) itens.push({ id: `encerrar-${t.id}`, gravidade: 'alta', modulo: 'Turmas', turma_id: t.id, titulo: `Turma terminou sem fechamento: ${t.nome}`, descricao: `${abertos} aluno(s) ainda constam como matriculados. Encerre a turma para registrar conclusão e evasão.`, quantidade: abertos, link: `/admin/turmas/${t.id}?aba=frequencia` });
            const semCertificado = (ctx.inscricoesPorTurma.get(t.id) || []).filter(i => situacao(i) === 'concluido' && !ctx.certificadoPorInscricao.has(i.id)).length;
            if (semCertificado) itens.push({ id: `certificados-${t.id}`, gravidade: 'media', modulo: 'Certificados', turma_id: t.id, titulo: `Certificados a emitir: ${t.nome}`, descricao: `${semCertificado} concluinte(s) ainda sem certificado.`, quantidade: semCertificado, link: `/admin/turmas/${t.id}?aba=certificados` });
        }
    }
    const emRisco = alunosEmRisco(ctx, turmasPermitidas);
    if (emRisco.length) itens.push({ id: 'risco-evasao', gravidade: 'media', modulo: 'Frequência', titulo: 'Alunos em risco de evasão', descricao: `${emRisco.length} aluno(s) com frequência abaixo do mínimo ou duas faltas seguidas.`, quantidade: emRisco.length, link: '/admin/frequencia?risco=1' });
    const peso = { alta: 0, media: 1, baixa: 2 };
    return itens.sort((a, b) => peso[a.gravidade] - peso[b.gravidade] || b.quantidade - a.quantidade);
}

function alunosEmRisco(ctx, turmasPermitidas = null) {
    const out = [];
    for (const t of ctx.turmas) {
        if (t.fase !== 'em_andamento' || (turmasPermitidas && !turmasPermitidas.has(t.id))) continue;
        const chamadas = ctx.chamadasPorTurma.get(t.id) || [];
        for (const i of ctx.inscricoesPorTurma.get(t.id) || []) {
            if (situacao(i) !== 'matriculado') continue;
            const freq = frequenciaDaInscricao(i, chamadas);
            const motivo = riscoEvasao(freq, t.frequencia_minima);
            if (motivo) out.push({ inscricao_id: i.id, nome: i.nome, turma_id: t.id, turma: t.nome, motivo, percentual: freq.percentual });
        }
    }
    return out;
}

// ---------- Indicadores ----------
const mes = dia => dia.slice(0, 7);
function faixaEtaria(nascimento, hoje) {
    const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(nascimento || ''));
    const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : calendarDate(String(nascimento || '')) || null;
    if (!iso) return 'Não informada';
    let idade = Number(hoje.slice(0, 4)) - Number(iso.slice(0, 4));
    if (hoje.slice(5) < iso.slice(5)) idade--;
    return idade < 18 ? 'Até 17 anos' : idade < 25 ? '18 a 24 anos' : idade < 30 ? '25 a 29 anos' : idade < 40 ? '30 a 39 anos' : idade < 50 ? '40 a 49 anos' : idade < 60 ? '50 a 59 anos' : '60 anos ou mais';
}
const contar = (linhas, chave) => {
    const mapa = new Map();
    for (const l of linhas) { const k = (typeof chave === 'function' ? chave(l) : l[chave]) || 'Não informado'; mapa.set(k, (mapa.get(k) || 0) + 1); }
    return [...mapa].map(([rotulo, total]) => ({ rotulo, total })).sort((a, b) => b.total - a.total || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
};

function validarFiltros(f = {}) {
    const out = {};
    for (const k of ['de', 'ate']) if (f[k]) { if (calendarDate(String(f[k])) !== f[k]) throw Object.assign(new Error('Informe um período válido.'), { status: 400 }); out[k] = f[k]; }
    if (out.de && out.ate && out.de > out.ate) throw Object.assign(new Error('A data final precisa ser igual ou posterior à inicial.'), { status: 400 });
    for (const k of ['turma', 'curso', 'local', 'instrutor']) if (f[k] !== undefined && f[k] !== '') { if (!/^[1-9]\d{0,6}$/.test(String(f[k]))) throw Object.assign(new Error('Filtro inválido.'), { status: 400 }); out[k] = Number(f[k]); }
    if (f.situacao) { if (!SITUACOES[f.situacao]) throw Object.assign(new Error('Situação inválida.'), { status: 400 }); out.situacao = f.situacao; }
    if (f.bairro) out.bairro = String(f.bairro).slice(0, 80);
    if (f.vinculo) { if (!['morador', 'trabalhador'].includes(f.vinculo)) throw Object.assign(new Error('Vínculo inválido.'), { status: 400 }); out.vinculo = f.vinculo; }
    return out;
}
// Inscrições do recorte: o período considera a data da inscrição em Vitória.
function recorte(ctx, filtros, { turmasPermitidas = null } = {}) {
    const turmaOk = t => t && (!filtros.turma || t.id === filtros.turma) && (!filtros.curso || t.catalogo_id === filtros.curso) && (!filtros.local || t.local_id === filtros.local) && (!filtros.instrutor || t.instrutor_id === filtros.instrutor) && (!turmasPermitidas || turmasPermitidas.has(t.id));
    const turmas = ctx.turmas.filter(turmaOk);
    const ids = new Set(turmas.map(t => t.id));
    const inscricoes = ctx.state.preInscricoes.filter(i => {
        if (!ids.has(i.curso_id)) return false;
        const dia = i.criado_em ? localDay(i.criado_em) : null;
        if ((filtros.de && (!dia || dia < filtros.de)) || (filtros.ate && (!dia || dia > filtros.ate))) return false;
        if (filtros.situacao && situacao(i) !== filtros.situacao) return false;
        if (filtros.bairro && normalizar(i.bairro) !== normalizar(filtros.bairro)) return false;
        if (filtros.vinculo && vinculoDe(i) !== filtros.vinculo) return false;
        return true;
    });
    return { turmas, inscricoes };
}

function indicadores(ctx, filtros = {}, opcoes = {}) {
    const { turmas, inscricoes } = recorte(ctx, filtros, opcoes);
    const sit = inscricoes.map(situacao);
    const n = s => sit.filter(x => x === s).length;
    const ativas = turmas.filter(t => !['cancelada', 'arquivada', 'rascunho'].includes(t.fase));
    const correntes = ativas.filter(t => t.fase !== 'concluida');
    const vagas = correntes.reduce((s, t) => s + t.vagas, 0), ocupadas = correntes.reduce((s, t) => s + t.ocupadas, 0);
    const finalizadas = n('concluido') + n('nao_concluido') + n('desistente');
    const pessoas = new Set(inscricoes.map(i => i.usuario_id || String(i.email || '').toLowerCase()).filter(Boolean));
    const certificados = ctx.state.certificados.filter(c => c.status === 'valido' && inscricoes.some(i => i.id === c.inscricao_id));
    // Evolução mensal: últimos 12 meses até o fim do recorte (ou hoje).
    const fimMes = mes(filtros.ate || ctx.hoje);
    const meses = [];
    for (let k = 11; k >= 0; k--) { const d = new Date(Date.UTC(Number(fimMes.slice(0, 4)), Number(fimMes.slice(5, 7)) - 1 - k, 15)); meses.push(d.toISOString().slice(0, 7)); }
    const todasDoEscopo = recorte(ctx, { ...filtros, de: undefined, ate: undefined }, opcoes).inscricoes;
    const evolucao = meses.map(m => {
        const doMes = todasDoEscopo.filter(i => i.criado_em && mes(localDay(i.criado_em)) === m);
        return { mes: m, inscricoes: doMes.length, confirmadas: doMes.filter(i => ['matriculado', 'concluido', 'nao_concluido', 'desistente'].includes(situacao(i))).length };
    });
    const porArea = contar(inscricoes, i => ctx.turmaPorId.get(i.curso_id)?.area);
    return {
        totais: {
            cidadaos: ctx.state.usuarios.length, pessoas: pessoas.size, inscricoes: inscricoes.length,
            pendentes: n('pendente_validacao') + n('aguardando_documentacao'), aguardando_documentacao: n('aguardando_documentacao'),
            confirmadas: n('matriculado') + n('concluido') + n('nao_concluido') + n('desistente'),
            alunos_ativos: inscricoes.filter(i => situacao(i) === 'matriculado' && ctx.turmaPorId.get(i.curso_id)?.fase === 'em_andamento').length,
            lista_espera: n('lista_espera'), canceladas: n('cancelado'), indeferidas: n('indeferido'),
            concluidas: n('concluido'), evadidas: n('desistente'), nao_concluidas: n('nao_concluido'),
            taxa_conclusao: finalizadas ? n('concluido') / finalizadas : null, taxa_evasao: finalizadas ? n('desistente') / finalizadas : null,
            certificados: certificados.length,
            cursos_disponiveis: new Set(ativas.filter(t => t.fase === 'inscricoes_abertas').map(t => t.catalogo_id)).size,
            turmas_abertas: ativas.filter(t => t.fase === 'inscricoes_abertas').length, turmas_andamento: ativas.filter(t => t.fase === 'em_andamento').length,
            turmas_futuras: ativas.filter(t => t.fase === 'futura').length, turmas_concluidas: ativas.filter(t => t.fase === 'concluida').length,
            vagas_ofertadas: vagas, vagas_preenchidas: ocupadas, ocupacao: vagas ? ocupadas / vagas : null,
        },
        evolucao,
        por_area: porArea,
        por_bairro: contar(inscricoes, 'bairro'),
        por_vinculo: contar(inscricoes, i => VINCULO[vinculoDe(i)] || 'Não informado'),
        por_faixa_etaria: contar(inscricoes, i => faixaEtaria(i.data_nascimento, ctx.hoje)),
        por_genero: contar(inscricoes, 'genero'),
        por_situacao: Object.entries(SITUACOES).map(([id, s]) => ({ id, rotulo: s.rotulo, total: n(id) })).filter(x => x.total),
        turmas: turmas.map(t => ({ ...t, inscricoes_recorte: inscricoes.filter(i => i.curso_id === t.id).length })),
    };
}

module.exports = { SITUACOES, TRANSICOES, EXIGE_JUSTIFICATIVA, ACAO, VINCULO, situacao, aplicarSituacao, elegivel, vinculoDe, aulasDaTurma, frequenciaDaInscricao, frequenciaApurada, riscoEvasao, contexto, linhaInscricao, filaDeEspera, pendencias, alunosEmRisco, indicadores, validarFiltros, recorte, contar, faixaEtaria, DIAS };
