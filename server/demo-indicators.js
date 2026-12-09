const { createLocalDb } = require('./local-db');
const { localDay, calendarDate } = require('./course-state');

function indicators(state, filters = {}, now = Date.now()) {
    for (const key of ['de', 'ate']) {
        if (filters[key] && (typeof filters[key] !== 'string' || calendarDate(filters[key]) !== filters[key])) throw Object.assign(new Error('Informe um período válido.'), { status: 400 });
    }
    if (filters.de && filters.ate && filters.de > filters.ate) throw Object.assign(new Error('A data final precisa ser igual ou posterior à inicial.'), { status: 400 });
    if (filters.curso && !/^[1-9]\d*$/.test(filters.curso)) throw Object.assign(new Error('Selecione uma turma válida.'), { status: 400 });
    const courses = createLocalDb(state, { demo: true }).getPublicCourses(now);
    const selected = courses.filter(course => !filters.curso || course.id === Number(filters.curso));
    const rowsById = new Map(selected.map(course => [course.id, { id: course.id, nome: course.nome, area: course.categoria, situacao: course.situacao_label, abertas: course.situacao === 'aberto', capacidade: course.vagas_totais, ocupadas: course.inscritos, livres: course.aceita_inscricoes ? course.vagas_disponiveis : 0, inscricoes: 0 }]));
    const persons = new Set(), byArea = new Map(), byLink = new Map();
    const statuses = new Set();
    let inscricoes = 0;
    for (const enrollment of state.preInscricoes) {
        statuses.add(enrollment.status);
        const row = rowsById.get(Number(enrollment.curso_id));
        if (!row || (filters.situacao && enrollment.status !== filters.situacao)) continue;
        const day = localDay(enrollment.criado_em);
        if ((filters.de && day < filters.de) || (filters.ate && day > filters.ate)) continue;
        row.inscricoes++;
        inscricoes++;
        const identity = enrollment.usuario_id || enrollment.email?.toLowerCase();
        if (identity) persons.add(identity);
        byArea.set(row.area, (byArea.get(row.area) || 0) + 1);
        const link = { morador: 'Moradia em Vitória', trabalhador: 'Trabalho em Vitória' }[enrollment.vinculo] || 'Vínculo não informado';
        byLink.set(link, (byLink.get(link) || 0) + 1);
    }
    const rows = [...rowsById.values()];
    const sum = key => rows.reduce((total, row) => total + Number(row[key]), 0);
    const capacidade = sum('capacidade'), ocupadas = sum('ocupadas');
    const groups = map => Array.from(map, ([nome, total]) => ({ nome, total })).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
    return {
        totais: { inscricoes, pessoas: persons.size, abertas: sum('abertas'), capacidade, ocupadas, livres: sum('livres'), ocupacao: capacidade ? ocupadas / capacidade : 0 },
        turmas: rows, areas: groups(byArea), vinculos: groups(byLink),
        opcoes: { cursos: courses.map(({ id, nome }) => ({ id, nome })), situacoes: [...statuses].sort() },
    };
}

function indicatorsCsv(report) {
    const cell = value => {
        const raw = String(value);
        const clean = /^[=+\-@\t\r\n]/.test(raw.trimStart()) ? "'" + raw : raw;
        return '"' + clean.replaceAll('"', '""') + '"';
    };
    const rows = [['Turma', 'Área', 'Situação da oferta', 'Capacidade', 'Vagas ocupadas hoje', 'Vagas abertas livres hoje', 'Inscrições no recorte']];
    for (const row of report.turmas) rows.push([row.nome, row.area, row.situacao, row.capacidade, row.ocupadas, row.livres, row.inscricoes]);
    return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n') + '\r\n';
}
module.exports = { indicators, indicatorsCsv };
