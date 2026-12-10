const TIME_ZONE = 'America/Sao_Paulo';
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
// Situações que não ocupam vaga. 'indeferido' e 'lista_espera' entram na Fase 2 (gestão de inscrições).
const inactive = new Set(['cancelado', 'desistencia', 'nao_concluido', 'desistente', 'nao_compareceu', 'concluido', 'evadido', 'certificado_emitido', 'indeferido', 'lista_espera']);

function calendarDate(value) {
    if (typeof value !== 'string') return null;
    const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
    const br = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const parts = iso ? iso.slice(1) : br ? [br[3], br[2], br[1]] : null;
    if (!parts) return null;
    const [year, month, day] = parts.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    if (value.includes('T') && !Number.isFinite(Date.parse(value))) return null;
    return parts.join('-');
}

function localDay(value = Date.now()) {
    return dayFormatter.format(new Date(value));
}

// Compare calendar days in Vitória. For instants on the same day use UTC milliseconds.
// A date-only opening begins at local midnight, and a date-only closing includes the entire day.
function boundary(value, endOfDay = false) {
    if (!calendarDate(value)) return null;
    if (!value.includes('T')) return { day: calendarDate(value), instant: endOfDay ? Infinity : -Infinity };
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
    return { day: localDay(value), instant: Date.parse(value) };
}
const compare = (a, b) => a.day.localeCompare(b.day) || Math.sign(a.instant - b.instant) || 0;

function schedule(course) {
    const start = calendarDate(course.data_inicio);
    const end = calendarDate(course.data_termino);
    const pub = course.data_publicacao || course.publicado_em;
    const open = course.data_abertura_inscricao || course.inscricoes_abertas_em;
    const close = course.data_encerramento_inscricao || course.inscricoes_fecham_em;
    const publication = boundary(pub), opening = boundary(open), closing = boundary(close, true);
    // Datas do curso são opcionais em registros legados, mas, quando existem, precisam ser coerentes.
    // A janela de inscrição pode avançar sobre o início das aulas: a instituição decide o encerramento.
    const valid = Boolean((!course.data_inicio || start) && (!course.data_termino || end)
        && (!start || !end || start <= end)
        && (!pub || publication) && (!open || opening) && (!close || closing)
        && (!opening || !closing || compare(opening, closing) < 0)
        && (!closing || !end || closing.day <= end)
        && (!publication || !closing || compare(publication, closing) < 0));
    return { start, end, publication, opening, closing, valid };
}

function courseState(course, now = Date.now(), demo = false) {
    const current = { day: localDay(now), instant: Number(now) };
    const { start, end, opening, closing, publication, valid } = schedule(course);
    const publicationDue = !(course.data_publicacao || course.publicado_em) || (publication && compare(current, publication) >= 0);
    const publicado = Boolean(publicationDue && ['ativo', 'esgotado', 'cancelado'].includes(course.status));
    const free = Number(course.vagas_disponiveis ?? course.vagas);
    let situacao, label;
    if (course.status === 'arquivado') [situacao, label] = ['arquivado', 'Arquivado'];
    else if (course.status === 'rascunho') [situacao, label] = ['rascunho', 'Rascunho (não publicado)'];
    else if (!publicado) [situacao, label] = ['agendado', 'Aguardando publicação'];
    else if (course.status === 'cancelado') [situacao, label] = ['cancelado', 'Cancelado'];
    else if (!valid || !Number.isSafeInteger(free) || free < 0) [situacao, label] = ['indisponivel', 'Oferta indisponível'];
    else if (end && current.day > end) [situacao, label] = ['encerrado', 'Encerrado'];
    else if (opening && compare(current, opening) < 0) [situacao, label] = ['inscricoes_futuras', 'Inscrições em breve'];
    else if (closing && compare(current, closing) >= 0) [situacao, label] = start && current.day >= start
        ? ['em_andamento', 'Curso em andamento'] : ['inscricoes_encerradas', 'Inscrições encerradas'];
    else if (course.status === 'esgotado' || free === 0) [situacao, label] = ['esgotado', 'Vagas esgotadas'];
    else if (demo && (!opening || !closing)) [situacao, label] = ['indisponivel', 'Período de inscrição a definir'];
    else if (demo && (course.idade_min || course.idade_max || String(course.pre_requisitos || '').trim())) [situacao, label] = ['requisitos_pendentes', 'Requisitos aguardam validação'];
    else [situacao, label] = ['aberto', 'Inscrições abertas'];
    return { situacao, situacao_label: label, publicado, aceita_inscricoes: situacao === 'aberto',
        data_inicio_iso: start, data_termino_iso: end };
}

function occupiedSeats(rows, courseId) {
    return rows.filter(i => Number(i.curso_id) === Number(courseId) && i.status_inscricao === 'titular' && !inactive.has(i.status)).length;
}

module.exports = { calendarDate, localDay, courseState, occupiedSeats, schedule, inactive, TIME_ZONE };
