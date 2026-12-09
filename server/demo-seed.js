const { createLocalState } = require('./local-db');
const { localDay } = require('./course-state');

// Cada oferta: nome, área (ID do catálogo existente), cenário, vagas, inscrições de exemplo, descrição e local (ID).
// Os temas acompanham as fotos reais de turmas do programa em public/imagem, para que cada turma aberta tenha foto própria.
const offers = [
    ['Cozinha básica e boas práticas', 19, 'aberto', 24, 14, 'Prepare receitas do dia a dia com higiene, organização da bancada e controle de desperdício.', 13],
    ['Barbearia e cortes masculinos', 4, 'aberto', 18, 11, 'Pratique cortes, acabamentos e atendimento ao cliente em um salão-escola.', 15],
    ['Eletricista instalador residencial', 14, 'aberto', 20, 12, 'Monte circuitos, instale tomadas e interruptores e aplique as normas de segurança.', 9],
    ['Mecânica de motocicletas', 25, 'aberto', 18, 10, 'Faça revisões, troca de peças e diagnóstico básico em motocicletas de baixa cilindrada.', 26],
    ['Cuidador de idosos', 15, 'aberto', 22, 13, 'Aprenda rotinas de cuidado, alimentação, higiene e prevenção de quedas.', 12],
    ['Panificação na Escola Móvel', 29, 'aberto', 16, 9, 'Produza pães, massas e salgados na cozinha itinerante da Escola Móvel.', 28],
    ['Informática na Carreta Digital', 22, 'aberto', 20, 11, 'Use o computador, a internet e as ferramentas de escritório no laboratório itinerante.', 10],
    ['Costura e ajustes de roupas', 7, 'futuro', 18, 0, 'Faça bainhas, ajustes e pequenos consertos usando máquina de costura reta.', 2],
    ['Rotinas administrativas', 1, 'futuro', 24, 0, 'Organize documentos, faça registros e acompanhe os prazos de um escritório.', 1],
    ['Manicure e pedicure', 4, 'historico', 20, 18, 'Técnicas de cuidado com unhas, higienização de materiais e atendimento.', 19],
    ['Confeitaria básica', 29, 'fechado', 20, 14, 'Bolos, recheios e coberturas para encomendas e pequenos negócios.', 7],
    ['Montagem de painéis elétricos', 14, 'lotado', 12, 12, 'Leia diagramas e monte painéis de comando simples com segurança.', 27],
    ['Recepção e atendimento ao público', 6, 'cancelado', 16, 0, 'Atenda pessoalmente e por telefone, registre demandas e encaminhe soluções.', 23],
    ['Programação para iniciantes', 31, 'em_aula', 24, 16, 'Crie pequenos programas com variáveis, decisões e repetições.', 20],
];
const districts = ['Jardim Camburi', 'Jardim da Penha', 'Santa Martha', 'Bonfim', 'Bento Ferreira'];
function createDemoState(now = Date.now()) {
    const base = Date.parse(localDay(now) + 'T12:00:00Z');
    const day = offset => new Date(base + offset * 86400000).toISOString().slice(0, 10);
    const instant = offset => day(offset) + 'T12:00:00.000Z';
    const state = createLocalState(false);
    state.faq = [
        { id: 1, ordem: 1, pergunta: 'Quem pode se inscrever?', resposta: 'Quem mora ou trabalha no município de Vitória, Espírito Santo.' },
        { id: 2, ordem: 2, pergunta: 'Como faço a inscrição?', resposta: 'Escolha uma turma aberta e siga as instruções do assistente de inscrição.' },
    ];
    for (let id = 1; id <= 120; id++) {
        const resident = id % 4 !== 0;
        state.usuarios.push({
            id, nome: 'Participante Demo ' + String(id).padStart(3, '0'), email: 'participante' + id + '@example.com',
            vinculo: resident ? 'morador' : 'trabalhador', mora_vitoria: resident ? 'sim' : 'nao',
            trabalha_vitoria: resident ? 'nao' : 'sim', municipio: resident ? 'Vitória' : 'Serra',
            uf: 'ES', bairro: resident ? districts[id % districts.length] : 'Laranjeiras',
            demonstrativo: true,
        });
    }
    for (const [index, [nome, area, scenario, vagas, sample, descricao, local]] of offers.entries()) {
        const id = index + 1;
        // Datas variadas por oferta, sempre relativas ao dia do seed (abertura recente, encerramento futuro).
        let opening = -12 + (index % 4), closing = 10 + (index % 5), start = 15 + (index % 3) * 6, end = 45 + (index % 3) * 10;
        if (scenario === 'futuro') [opening, closing, start, end] = [4, 15, 18, 40];
        if (scenario === 'historico') [opening, closing, start, end] = [-76, -48, -45, -14];
        if (scenario === 'fechado') [opening, closing, start, end] = [-24, -3, 5, 22];
        if (scenario === 'em_aula') [opening, closing, start, end] = [-36, -12, -8, 9];
        state.cursos.push({
            id, nome, vagas, curso_id: area, categoria_id: area, modalidade_id: index % 3 === 1 ? 2 : 1,
            local_id: local, status: scenario === 'cancelado' ? 'cancelado' : 'ativo',
            descricao, ementa: descricao, carga_horaria: [24, 32, 40][index % 3],
            data_publicacao: instant(Math.min(opening - 3, -3)), criado_em: instant(Math.min(opening - 4, -4)),
            data_abertura_inscricao: day(opening), data_encerramento_inscricao: day(closing),
            data_inicio: day(start), data_termino: day(end), horario_inicio: '14:00', horario_termino: '17:00',
            demonstrativo: true,
        });
        for (let n = 0; n < sample; n++) {
            const sequence = state.preInscricoes.length;
            const person = state.usuarios[sequence % state.usuarios.length];
            let status = n % 4 === 0 ? 'matriculado' : 'pendente_validacao';
            if (scenario === 'historico') status = n % 6 === 0 ? 'desistente' : 'concluido';
            if (scenario === 'em_aula') status = 'matriculado';
            if (scenario === 'aberto' && n === 4) status = 'cancelado';
            state.preInscricoes.push({
                ...person, id: sequence + 1, usuario_id: person.id, curso_id: id, status, status_inscricao: 'titular',
                situacao_final: status === 'pendente_validacao' ? 'inscrito' : status,
                matricula_confirmada: ['matriculado', 'concluido'].includes(status) ? 1 : 0,
                aceitou_aviso_lgpd: true, criado_em: instant(opening + n % (Math.min(closing, -1) - opening + 1)),
            });
        }
    }
    return state;
}

module.exports = { createDemoState };
