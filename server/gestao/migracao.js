// Migração v2 do estado: somente acréscimos, idempotente e determinística.
// - Cria o catálogo de cursos (oferta educacional) a partir das turmas existentes (state.cursos continua sendo a turma pública).
// - Dá código às turmas, cria coleções de instrutores, chamadas e certificados e completa as configurações.
// Nunca remove nem renomeia campos usados pela área pública ou pelas rotas antigas.
const VERSAO = 2;

const normalizar = texto => String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const nextId = rows => rows.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;
const ano = turma => String(turma.data_inicio || turma.criado_em || '2026').slice(0, 4);

function codigoTurma(turma) {
    return `VIX-${ano(turma)}-${String(turma.id).padStart(3, '0')}`;
}

function migrarEstado(state, { nomeArea = () => 'Curso' } = {}) {
    state.catalogo ||= [];
    state.instrutores ||= [];
    state.chamadas ||= [];
    state.certificados ||= [];
    state.configuracoes ||= [{ id: 1, limite_inscricoes_semestre: 4, prazo_confirmacao_horas: 48 }];
    const config = state.configuracoes[0] ||= { id: 1 };
    config.limite_inscricoes_semestre ??= 4;
    config.prazo_confirmacao_horas ??= 48;
    config.frequencia_minima_padrao ??= 75;
    config.ocupacao_baixa_percentual ??= 50;
    config.dias_alerta_inicio ??= 7;
    for (const turma of [...state.cursos].sort((a, b) => a.id - b.id)) {
        if (!turma.catalogo_id || !state.catalogo.some(c => c.id === turma.catalogo_id)) {
            const nome = turma.nome || nomeArea(turma.curso_id);
            let curso = state.catalogo.find(c => normalizar(c.nome) === normalizar(nome) && Number(c.area_id) === Number(turma.curso_id));
            if (!curso) {
                curso = {
                    id: nextId(state.catalogo), nome, area_id: Number(turma.curso_id) || null, categoria_id: Number(turma.categoria_id || turma.curso_id) || null,
                    modalidade_id: Number(turma.modalidade_id) || 1, carga_horaria: Number(turma.carga_horaria) || null,
                    descricao: turma.descricao || '', ementa: turma.ementa || '', competencias: turma.competencias || '', pre_requisitos: turma.pre_requisitos || '',
                    idade_min: turma.idade_min ?? null, idade_max: turma.idade_max ?? null, frequencia_minima: config.frequencia_minima_padrao,
                    status: turma.status === 'arquivado' ? 'arquivado' : 'ativo', criado_em: turma.criado_em || null, origem: 'migracao_v2',
                };
                state.catalogo.push(curso);
            }
            turma.catalogo_id = curso.id;
        }
        turma.codigo ||= codigoTurma(turma);
    }
    state.schema_version = Math.max(Number(state.schema_version) || 1, VERSAO);
    return state;
}

module.exports = { migrarEstado, codigoTurma, normalizar, VERSAO };
