const { createLocalState } = require('./local-db');
const { localDay } = require('./course-state');

// Each specification gives its area (existing catalog ID), scenario, capacity, and sample enrollments.
const offers = [
    ['Planilhas para o trabalho', 22, 'aberto', 28, 14, 'Organize dados, escreva fórmulas e monte uma planilha de controle de despesas.'],
    ['Atendimento ao cliente', 6, 'aberto', 24, 11, 'Pratique escuta, registro de pedidos e solução de situações comuns no atendimento.'],
    ['Logística de estoque', 23, 'aberto', 22, 13, 'Simule o recebimento, a conferência e a separação de itens de um estoque.'],
    ['Custos para pequenos negócios', 20, 'aberto', 20, 10, 'Calcule despesas, margem e preço de venda a partir de um orçamento fictício.'],
    ['Fotografia de produtos', 18, 'aberto', 18, 12, 'Experimente enquadramento, luz natural e edição para catálogos de produtos.'],
    ['Ferramentas digitais de escritório', 22, 'aberto', 24, 11, 'Prepare documentos compartilhados, revise versões e organize arquivos de uma equipe.'],
    ['Vitrine e exposição de produtos', 38, 'aberto', 18, 9, 'Planeje a exposição de mercadorias e teste formas de organizar uma vitrine.'],
    ['Organização de eventos', 17, 'futuro', 20, 0, 'Elabore um cronograma e distribua atividades para uma equipe de produção.'],
    ['Desenho de peças para confecção', 7, 'futuro', 18, 0, 'Interprete medidas e esboce peças para um pequeno projeto de confecção.'],
    ['Rotinas administrativas', 1, 'historico', 24, 22, 'Organize documentos, faça registros e acompanhe os prazos de um escritório.'],
    ['Composição de cardápios', 19, 'fechado', 20, 14, 'Combine preparações e estime porções para cardápios de diferentes públicos.'],
    ['Comunicação para vendas', 38, 'lotado', 12, 12, 'Prepare apresentações breves e pratique o atendimento em situações de venda.'],
    ['Mapeamento de processos', 20, 'cancelado', 16, 0, 'Desenhe etapas, identifique responsáveis e documente uma rotina de trabalho.'],
    ['Introdução à programação', 31, 'em_aula', 24, 16, 'Crie pequenos programas com variáveis, decisões e repetições.'],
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
    for (const [index, [nome, area, scenario, vagas, sample, descricao]] of offers.entries()) {
        const id = index + 1;
        // Datas variadas por oferta, sempre relativas ao dia do seed (abertura recente, encerramento futuro).
        let opening = -12 + (index % 4), closing = 10 + (index % 5), start = 15 + (index % 3) * 6, end = 45 + (index % 3) * 10;
        if (scenario === 'futuro') [opening, closing, start, end] = [4, 15, 18, 40];
        if (scenario === 'historico') [opening, closing, start, end] = [-76, -48, -45, -14];
        if (scenario === 'fechado') [opening, closing, start, end] = [-24, -3, 5, 22];
        if (scenario === 'em_aula') [opening, closing, start, end] = [-36, -12, -8, 9];
        state.cursos.push({
            id, nome, vagas, curso_id: area, categoria_id: area, modalidade_id: index % 3 === 1 ? 2 : 1,
            local_id: [19, 20, 28, 7, 6][index % 5], status: scenario === 'cancelado' ? 'cancelado' : 'ativo',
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
