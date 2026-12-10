// Cenário demonstrativo do Qualifica Vix: dados FICTÍCIOS, reproduzíveis (gerador pseudoaleatório com semente fixa)
// e relativos ao dia da execução, para que sempre existam turmas abertas na apresentação.
// Invariantes garantidos (e verificados em tests/gestao-seed.test.js):
// vagas ocupadas <= vagas; turmas futuras sem concluintes; certificado só após o fim e com frequência mínima;
// chamada só em dia de aula já ocorrido; confirmação só com vínculo (mora OU trabalha em Vitória) e comprovante.
const { createLocalState } = require('./local-db');
const { localDay } = require('./course-state');
const { migrarEstado, codigoTurma } = require('./gestao/migracao');
const { aulasDaTurma, frequenciaDaInscricao, aplicarSituacao, SITUACOES } = require('./gestao/dominio');
const { entrada } = require('./gestao/auditoria');

function gerador(semente) {
    let a = semente >>> 0;
    const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return { rnd, int: (min, max) => min + Math.floor(rnd() * (max - min + 1)), pick: list => list[Math.floor(rnd() * list.length)], chance: p => rnd() < p,
        peso: pares => { const total = pares.reduce((s, [, w]) => s + w, 0); let x = rnd() * total; for (const [v, w] of pares) { if ((x -= w) < 0) return v; } return pares.at(-1)[0]; } };
}

// [nome, área (ID do catálogo de áreas), carga horária, descrição]
const CURSOS = [
    ['Cozinha básica e boas práticas', 19, 40, 'Prepare receitas do dia a dia com higiene, organização da bancada e controle de desperdício.'],
    ['Barbearia e cortes masculinos', 4, 60, 'Pratique cortes, acabamentos e atendimento ao cliente em um salão-escola.'],
    ['Eletricista instalador residencial', 14, 80, 'Monte circuitos, instale tomadas e interruptores e aplique as normas de segurança.'],
    ['Mecânica de motocicletas', 25, 80, 'Faça revisões, troca de peças e diagnóstico básico em motocicletas de baixa cilindrada.'],
    ['Cuidador de idosos', 15, 100, 'Aprenda rotinas de cuidado, alimentação, higiene e prevenção de quedas.'],
    ['Panificação na Escola Móvel', 29, 40, 'Produza pães, massas e salgados na cozinha itinerante da Escola Móvel.'],
    ['Informática na Carreta Digital', 22, 40, 'Use o computador, a internet e as ferramentas de escritório no laboratório itinerante.'],
    ['Costura e ajustes de roupas', 7, 60, 'Faça bainhas, ajustes e pequenos consertos usando máquina de costura reta.'],
    ['Rotinas administrativas', 1, 40, 'Organize documentos, faça registros e acompanhe os prazos de um escritório.'],
    ['Manicure e pedicure', 4, 40, 'Técnicas de cuidado com unhas, higienização de materiais e atendimento.'],
    ['Confeitaria básica', 29, 40, 'Bolos, recheios e coberturas para encomendas e pequenos negócios.'],
    ['Montagem de painéis elétricos', 14, 60, 'Leia diagramas e monte painéis de comando simples com segurança.'],
    ['Recepção e atendimento ao público', 6, 40, 'Atenda pessoalmente e por telefone, registre demandas e encaminhe soluções.'],
    ['Programação para iniciantes', 31, 60, 'Crie pequenos programas com variáveis, decisões e repetições.'],
    ['Excel para o mercado de trabalho', 22, 30, 'Planilhas, fórmulas, filtros e gráficos para rotinas de escritório e comércio.'],
    ['Operador de logística e almoxarifado', 23, 60, 'Recebimento, armazenagem, inventário e expedição de mercadorias.'],
    ['Garçom e atendimento em eventos', 37, 40, 'Serviço de mesa, bandeja, bebidas e postura no atendimento de eventos.'],
    ['Inglês básico para turismo', 21, 60, 'Frases essenciais para receber visitantes em hotéis, bares e passeios.'],
    ['Auxiliar de recursos humanos', 32, 40, 'Admissão, folha de ponto, benefícios e rotinas do departamento pessoal.'],
    ['Vendas e atendimento no varejo', 38, 30, 'Técnicas de venda, atendimento, caixa e pós-venda no comércio de rua.'],
    ['Soldagem básica', 36, 80, 'Processos de solda com eletrodo revestido, segurança e leitura de desenho.'],
    ['Segurança do trabalho para iniciantes', 34, 30, 'Prevenção de acidentes, uso de EPI e noções das normas regulamentadoras.'],
    ['Design de sobrancelhas', 16, 30, 'Visagismo, modelagem com pinça e linha e biossegurança no atendimento.'],
    ['Fotografia com celular para pequenos negócios', 18, 24, 'Fotos de produtos, luz natural e edição para redes sociais.'],
    ['Refrigeração e climatização residencial', 24, 80, 'Instalação e manutenção de ar-condicionado split e refrigeradores.'],
];
// [curso (índice), cenário, vagas, local (ID), horário, dias]
const H = { manha: ['08:00', '11:00'], tarde: ['14:00', '17:00'], noite: ['18:30', '21:30'] };
const TURMAS = [
    [0, 'aberto', 24, 13, 'tarde', [1, 3, 5]], [1, 'aberto', 18, 15, 'noite', [2, 4]], [2, 'aberto', 20, 9, 'manha', [1, 2, 3, 4, 5]], [3, 'aberto', 18, 26, 'noite', [1, 3, 5]],
    [4, 'aberto', 22, 12, 'manha', [2, 4]], [5, 'aberto', 16, 28, 'tarde', [1, 2, 3, 4, 5]], [6, 'aberto', 20, 10, 'manha', [1, 3, 5]], [7, 'futuro', 18, 2, 'tarde', [2, 4]],
    [8, 'futuro', 24, 1, 'noite', [1, 3, 5]], [9, 'historico', 20, 19, 'tarde', [2, 4]], [10, 'fechado', 20, 7, 'manha', [1, 3, 5]], [11, 'lotado', 12, 27, 'noite', [2, 4]],
    [12, 'cancelado', 16, 23, 'tarde', [1, 3, 5]], [13, 'em_aula', 24, 20, 'noite', [1, 2, 3, 4, 5]],
    [14, 'aberto', 25, 20, 'noite', [2, 4]], [15, 'aberto', 20, 22, 'manha', [1, 3, 5]], [16, 'aberto', 20, 6, 'tarde', [2, 4]], [17, 'aberto', 24, 1, 'noite', [1, 3]],
    [19, 'aberto', 22, 5, 'manha', [2, 4]], [18, 'futuro', 20, 14, 'tarde', [1, 3, 5]], [22, 'futuro', 16, 19, 'manha', [2, 4]], [3, 'lotado', 16, 26, 'manha', [2, 4]],
    [1, 'lotado', 15, 3, 'tarde', [1, 3, 5]], [6, 'fechado', 20, 10, 'tarde', [2, 4]], [0, 'em_aula', 20, 18, 'manha', [1, 3, 5]], [4, 'em_aula', 22, 13, 'tarde', [1, 2, 3, 4, 5]],
    [20, 'em_aula', 16, 24, 'noite', [1, 3, 5]], [21, 'em_aula', 25, 4, 'tarde', [2, 4]],
    [0, 'historico', 24, 17, 'tarde', [1, 3, 5]], [2, 'historico', 20, 9, 'manha', [1, 2, 3, 4, 5]], [5, 'historico', 16, 28, 'manha', [1, 2, 3, 4, 5]], [8, 'historico', 25, 1, 'noite', [1, 3, 5]],
    [10, 'historico', 20, 7, 'tarde', [2, 4]], [13, 'historico', 25, 20, 'noite', [1, 2, 3, 4, 5]], [14, 'historico', 25, 21, 'noite', [2, 4]], [6, 'historico', 20, 10, 'manha', [1, 3, 5]],
    [23, 'historico', 18, 29, 'tarde', [2, 4]], [24, 'historico', 16, 11, 'manha', [1, 3, 5]], [9, 'recem_encerrada', 20, 30, 'tarde', [1, 3, 5]], [11, 'rascunho', 14, 27, 'manha', [2, 4]],
];
const INSTRUTORES = [['Ana Paula Ferreira', ['Gastronomia', 'Panificação']], ['Carlos Eduardo Lima', ['Elétrica', 'Painéis']], ['Fernanda Rocha', ['Beleza', 'Estética']], ['João Batista Moreira', ['Mecânica', 'Soldagem']],
    ['Luciana Prates', ['Saúde', 'Cuidados']], ['Marcos Vinícius Teixeira', ['Informática', 'Programação']], ['Patrícia Gomes', ['Administração', 'RH']], ['Ricardo Alves', ['Logística', 'Vendas']],
    ['Sandra Oliveira', ['Costura', 'Moda']], ['Tiago Nascimento', ['Refrigeração', 'Manutenção']], ['Vanessa Costa', ['Idiomas', 'Turismo']], ['Wagner Souza', ['Segurança do trabalho']],
    ['Débora Martins', ['Gastronomia', 'Eventos']], ['Rafael Pires', ['Fotografia', 'Comunicação']]];
// Instrutores preferenciais por curso (índices de INSTRUTORES), respeitando conflitos de horário.
const ESPECIALISTAS = [[0, 12], [2], [1], [3], [4], [0, 12], [5], [8], [6], [2], [12, 0], [1], [6], [5], [5, 6], [7], [12], [10], [6], [7], [3, 9], [11], [2], [13], [9]];
const EQUIPE = [['Helena Prado', 'admin@example.com', 'superadmin'], ['Marina Costa', 'gestora@example.com', 'gestor'], ['Rafael Nunes', 'coordenacao@example.com', 'coordenador'],
    ['Juliana Reis', 'atendimento@example.com', 'operador'], ['Ana Paula Ferreira', 'instrutora@example.com', 'instrutor'], ['Cláudia Ramos', 'auditoria@example.com', 'auditor'], ['Bruno Teixeira', 'desativado@example.com', 'operador']];
const BAIRROS = [['Jardim Camburi', 14], ['Jardim da Penha', 9], ['Santa Martha', 7], ['Maruípe', 6], ['São Pedro', 6], ['Resistência', 5], ['Bonfim', 5], ['Itararé', 5], ['Centro', 6], ['Goiabeiras', 4], ['Santo Antônio', 4], ['Caratoíra', 3],
    ['Bento Ferreira', 4], ['Praia do Canto', 3], ['Mata da Praia', 2], ['Jucutuquara', 3], ['Andorinhas', 3], ['Joana D\'Arc', 3], ['Tabuazeiro', 3], ['São Cristóvão', 3], ['Redenção', 2], ['Nova Palestina', 3], ['Inhanguetá', 2], ['Forte São João', 2], ['Romão', 2], ['Consolação', 2], ['Ilha de Santa Maria', 2], ['Santa Luíza', 1]];
const NOMES_F = ['Ana', 'Maria', 'Juliana', 'Fernanda', 'Camila', 'Patrícia', 'Aline', 'Jéssica', 'Bruna', 'Larissa', 'Daniela', 'Vanessa', 'Tatiane', 'Renata', 'Gabriela', 'Letícia', 'Rosângela', 'Simone', 'Cláudia', 'Luana', 'Kelly', 'Priscila', 'Sueli', 'Elaine', 'Raquel', 'Débora', 'Thaís', 'Natália', 'Beatriz', 'Josiane'];
const NOMES_M = ['João', 'José', 'Carlos', 'Lucas', 'Pedro', 'Rafael', 'Marcos', 'Paulo', 'Thiago', 'Bruno', 'Felipe', 'Diego', 'Anderson', 'Rodrigo', 'Leandro', 'Wellington', 'Gustavo', 'Vinícius', 'Matheus', 'Fábio', 'Ronaldo', 'Jefferson', 'Alexandre', 'Wesley', 'Edson'];
const SOBRENOMES = ['Silva', 'Santos', 'Oliveira', 'Souza', 'Rodrigues', 'Ferreira', 'Alves', 'Pereira', 'Lima', 'Gomes', 'Costa', 'Ribeiro', 'Martins', 'Carvalho', 'Almeida', 'Lopes', 'Soares', 'Fernandes', 'Vieira', 'Barbosa', 'Rocha', 'Dias', 'Nascimento', 'Andrade', 'Moreira', 'Nunes', 'Marques', 'Machado', 'Mendes', 'Freitas', 'Cardoso', 'Ramos', 'Gonçalves', 'Santana', 'Teixeira', 'Pinheiro', 'Bastos', 'Coutinho', 'Loureiro', 'Pimentel'];
const ESCOLARIDADE = [['Ensino fundamental incompleto', 10], ['Ensino fundamental completo', 14], ['Ensino médio incompleto', 16], ['Ensino médio completo', 38], ['Ensino superior incompleto', 12], ['Ensino superior completo', 10]];
const RACA = [['Parda', 46], ['Branca', 30], ['Preta', 21], ['Amarela', 2], ['Indígena', 1]];
const FALTA_JUST = ['Atestado médico', 'Consulta no posto de saúde', 'Plantão extra no trabalho', 'Filho doente', 'Audiência marcada', 'Problema no transporte coletivo'];
const DUVIDAS = [['tem curso de libras', 9], ['quem mora em vila velha pode fazer', 14], ['o certificado é reconhecido pelo mec', 7], ['tem vaga reservada para pcd', 6], ['curso a noite em jardim camburi', 8], ['como cancelo minha inscrição', 5],
    ['tem auxílio transporte', 11], ['posso fazer dois cursos ao mesmo tempo', 4], ['curso de pilotagem de drone', 3], ['qual a idade mínima', 6], ['tem curso de maquiagem', 5], ['o curso tem lanche', 3], ['meu filho de 15 anos pode se inscrever', 4], ['quando abre a próxima turma de soldagem', 5]];

function createDemoState(now = Date.now()) { return montar(now).state; }
function createDemoDocs(state, now = Date.now()) { return montar(now, state).docs; }

const cache = new Map();
function montar(now, estadoPronto) {
    const hoje = localDay(now);
    const chave = hoje;
    if (cache.has(chave) && (!estadoPronto || cache.get(chave).state === estadoPronto)) return cache.get(chave);
    const g = gerador(20261210);
    const base = Date.parse(hoje + 'T12:00:00Z');
    const dia = n => new Date(base + n * 86400000).toISOString().slice(0, 10);
    const instante = (n, hora = 12, minuto = 0) => new Date(base + n * 86400000 + (hora - 12) * 3600000 + minuto * 60000).toISOString();
    const state = createLocalState(false);
    state.catalogo = []; state.instrutores = []; state.chamadas = []; state.certificados = [];
    state.configuracoes = [{ id: 1, limite_inscricoes_semestre: 4, prazo_confirmacao_horas: 48, frequencia_minima_padrao: 75, ocupacao_baixa_percentual: 50, dias_alerta_inicio: 7 }];
    state.faq = [
        { id: 1, ordem: 1, pergunta: 'Quem pode se inscrever?', resposta: 'Quem mora ou trabalha no município de Vitória, Espírito Santo. Moradores de outras cidades da Grande Vitória só podem participar se trabalharem em Vitória.' },
        { id: 2, ordem: 2, pergunta: 'Os cursos são pagos?', resposta: 'Não. Os cursos do Qualifica Vix são gratuitos e oferecidos pela Prefeitura de Vitória.' },
        { id: 3, ordem: 3, pergunta: 'Como faço a inscrição?', resposta: 'Pelo assistente do site: escolha a turma, confirme seu vínculo com Vitória e informe seus dados. Ao final você recebe um número de protocolo.' },
        { id: 4, ordem: 4, pergunta: 'A inscrição garante a vaga?', resposta: 'A equipe confere o comprovante de residência ou de trabalho em Vitória e confirma a matrícula. Quando a turma lota, a inscrição entra na lista de espera por ordem de chegada.' },
        { id: 5, ordem: 5, pergunta: 'Quantas faltas posso ter?', resposta: 'Para concluir é preciso frequência mínima, em geral de 75% das aulas. Faltas justificadas ficam registradas, mas não contam como presença.' },
        { id: 6, ordem: 6, pergunta: 'Recebo certificado?', resposta: 'Nesta demonstração, quem conclui com a frequência mínima recebe um certificado demonstrativo com código e QR Code de validação.' },
    ];
    // Unidades, instrutores e catálogo
    INSTRUTORES.forEach(([nome, especialidades], k) => state.instrutores.push({ id: k + 1, nome, email: `${nome.split(' ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}.instrutor@example.com`, especialidades, ativo: true, criado_em: instante(-400), demonstrativo: true }));
    CURSOS.forEach(([nome, area, carga, descricao], k) => state.catalogo.push({ id: k + 1, nome, area_id: area, categoria_id: area, modalidade_id: k % 7 === 3 ? 2 : 1, carga_horaria: carga, descricao, ementa: descricao,
        competencias: '', pre_requisitos: '', publico_alvo: 'Pessoas que moram ou trabalham em Vitória (ES), a partir de 16 anos.', frequencia_minima: 75, status: 'ativo', criado_em: instante(-420), demonstrativo: true }));
    // Cidadãos
    const pessoas = [];
    for (let id = 1; id <= 500; id++) {
        const feminino = g.chance(0.58);
        const nome = `${g.pick(feminino ? NOMES_F : NOMES_M)} ${g.pick(SOBRENOMES)} ${g.pick(SOBRENOMES)}`;
        const trabalhador = g.chance(0.2);
        const idade = g.peso([[g.int(16, 17), 6], [g.int(18, 24), 28], [g.int(25, 29), 18], [g.int(30, 39), 22], [g.int(40, 49), 14], [g.int(50, 59), 8], [g.int(60, 70), 4]]);
        const nasc = `${Number(hoje.slice(0, 4)) - idade - 1}-${String(g.int(1, 12)).padStart(2, '0')}-${String(g.int(1, 28)).padStart(2, '0')}`;
        const slug = nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(' ');
        pessoas.push({ id, nome, email: `${slug[0]}.${slug[2]}.${id}@example.com`, vinculo: trabalhador ? 'trabalhador' : 'morador', mora_vitoria: trabalhador ? 'nao' : 'sim', trabalha_vitoria: trabalhador ? 'sim' : 'nao',
            municipio: trabalhador ? g.pick(['Serra', 'Vila Velha', 'Cariacica', 'Viana']) : 'Vitória', uf: 'ES', bairro: g.peso(BAIRROS), local_trabalho: trabalhador ? g.pick(['Comércio no Centro', 'Shopping em Bento Ferreira', 'Hospital em Maruípe', 'Porto de Vitória', 'Restaurante na Praia do Canto', 'Supermercado em Jardim Camburi']) : null,
            data_nascimento: nasc, genero: g.chance(0.01) ? 'Outro' : feminino ? 'Feminino' : 'Masculino', raca_cor: g.peso(RACA), escolaridade: g.peso(ESCOLARIDADE), telefone: null, demonstrativo: true, criado_em: null });
    }
    // Possíveis duplicados para a tela de conferência (nunca fundidos automaticamente).
    pessoas[497] = { ...pessoas[12], id: 498, email: pessoas[12].email.replace('@', '.2@'), criado_em: null };
    pessoas[498] = { ...pessoas[40], id: 499, email: pessoas[40].email.replace(/\.(\d+)@/, '.$1+inscricao@'), bairro: pessoas[40].bairro, criado_em: null };
    state.usuarios = pessoas;
    const equipeCoord = 'Rafael Nunes', equipeOper = 'Juliana Reis';
    const auditoria = [];
    const ator = (nome, perfil, id) => ({ id, nome, perfil });
    const COORD = ator('Rafael Nunes', 'coordenador', 3), OPER = ator('Juliana Reis', 'operador', 4), ADM = ator('Helena Prado', 'superadmin', 1);
    // Turmas
    const ocupacaoInstrutor = [];
    const sobrepoe = (a, b) => a.data_inicio <= b.data_termino && b.data_inicio <= a.data_termino && a.dias_semana.some(d => b.dias_semana.includes(d)) && a.horario_inicio === b.horario_inicio;
    let historicoN = 0;
    TURMAS.forEach(([cursoIdx, cenario, vagas, local, turno, dias], k) => {
        const id = k + 1;
        const curso = state.catalogo[cursoIdx];
        let inicio;
        if (cenario === 'aberto') inicio = 8 + (k % 5) * 3;
        else if (cenario === 'futuro') inicio = 24 + (k % 3) * 5;
        else if (cenario === 'lotado') inicio = 10 + (k % 3) * 4;
        else if (cenario === 'fechado') inicio = 4 + (k % 2) * 3;
        else if (cenario === 'em_aula') inicio = -(10 + (k % 4) * 5);
        else if (cenario === 'cancelado') inicio = 12;
        else if (cenario === 'rascunho') inicio = 45;
        else if (cenario === 'recem_encerrada') inicio = -40;
        else { inicio = -330 + historicoN * 27; historicoN++; }
        const turma = { id, nome: curso.nome, catalogo_id: curso.id, curso_id: curso.area_id, categoria_id: curso.area_id, modalidade_id: curso.modalidade_id, local_id: local, vagas: cenario === 'historico' ? vagas + 6 : vagas,
            carga_horaria: curso.carga_horaria, descricao: curso.descricao, ementa: curso.ementa, dias_semana: dias, horario_inicio: H[turno][0], horario_termino: H[turno][1],
            data_inicio: dia(inicio), data_termino: dia(inicio), demonstrativo: true, status: 'ativo' };
        const aulas = aulasDaTurma({ ...turma, data_termino: dia(inicio + 200) });
        turma.data_termino = aulas.at(-1);
        if (cenario === 'historico' && turma.data_termino > dia(-6)) { const desloc = Math.round((Date.parse(dia(-6)) - Date.parse(turma.data_termino)) / 86400000); turma.data_inicio = dia(inicio + desloc); turma.data_termino = aulasDaTurma({ ...turma, data_termino: dia(inicio + desloc + 200) }).at(-1); }
        if (cenario === 'recem_encerrada') { const desloc = Math.round((Date.parse(dia(-2)) - Date.parse(turma.data_termino)) / 86400000); turma.data_inicio = dia(inicio + desloc); turma.data_termino = aulasDaTurma({ ...turma, data_termino: dia(inicio + desloc + 200) }).at(-1); }
        const ini = Math.round((Date.parse(turma.data_inicio) - base) / 86400000);
        const abertura = { aberto: -14 + (k % 5), futuro: 4 + (k % 3), lotado: -16, fechado: -24, cancelado: -10, rascunho: 20 }[cenario] ?? ini - 30;
        let encerramento = { aberto: 3 + (k % 6) * 2, futuro: 15, lotado: 6, fechado: -2, cancelado: 8, rascunho: 40 }[cenario] ?? ini - 3;
        encerramento = Math.min(encerramento, Math.round((Date.parse(turma.data_termino) - base) / 86400000));
        Object.assign(turma, { data_abertura_inscricao: dia(abertura), data_encerramento_inscricao: dia(encerramento), data_publicacao: cenario === 'rascunho' ? null : instante(Math.min(abertura - 3, -1), 9), criado_em: instante(Math.min(abertura - 6, -2), 10) });
        if (cenario === 'cancelado') { turma.status = 'cancelado'; turma.cancelamento = { em: instante(-2, 15), por: equipeCoord, motivo: 'Unidade em reforma; a turma será reaberta em outro local no próximo ciclo.' }; }
        if (cenario === 'rascunho') turma.status = 'rascunho';
        // Instrutor sem conflito de horário; duas turmas abertas ficam sem instrutor de propósito (pendência).
        if (![16, 19, 40].includes(id)) {
            const preferidos = (ESPECIALISTAS[cursoIdx] || []).map(n => state.instrutores[n]);
            const candidatos = [...preferidos, ...state.instrutores];
            const escolhido = candidatos.find(i => !ocupacaoInstrutor.some(o => o.instrutor === i.id && sobrepoe(o.turma, turma))) || null;
            if (escolhido) { turma.instrutor_id = escolhido.id; ocupacaoInstrutor.push({ instrutor: escolhido.id, turma }); }
        }
        turma.codigo = codigoTurma(turma);
        turma.cenario_demo = cenario;
        state.cursos.push(turma);
        auditoria.push(entrada(COORD, 'turma.criar', { entidade: 'turma', entidade_id: id, resumo: `Criou a turma ${turma.codigo} de ${turma.nome}` }, Date.parse(turma.criado_em)));
    });
    // Inscrições
    const usadas = new Map();
    const escolherPessoa = turmaId => {
        for (let tentativa = 0; tentativa < 50; tentativa++) {
            const p = pessoas[g.int(0, pessoas.length - 1)];
            const ja = usadas.get(p.id) || [];
            if (ja.includes(turmaId) || ja.length >= 3) continue;
            usadas.set(p.id, [...ja, turmaId]);
            return p;
        }
        return null;
    };
    const plano = { aberto: [0.5, 0.95], futuro: [0, 0], lotado: [1, 1], fechado: [0.75, 0.95], em_aula: [0.8, 1], historico: [0.9, 1], recem_encerrada: [0.85, 0.95], cancelado: [0.4, 0.5], rascunho: [0, 0] };
    for (const turma of state.cursos) {
        const cenario = turma.cenario_demo;
        const [min, max] = plano[cenario];
        const k = turma.id;
        let ocupantes = Math.round(turma.vagas * (min + g.rnd() * (max - min)));
        if ([16, 19].includes(k)) ocupantes = Math.round(turma.vagas * 0.3); // baixa ocupação perto do fim das inscrições
        const abertura = Date.parse(turma.data_abertura_inscricao + 'T12:00:00Z');
        const fimJanela = Math.min(Date.parse(turma.data_encerramento_inscricao + 'T12:00:00Z'), now - 3600000);
        const quando = () => new Date(abertura + g.rnd() * Math.max(3600000, fimJanela - abertura) + g.int(-5, 9) * 3600000).toISOString();
        const extras = cenario === 'lotado' ? g.int(5, 9) : cenario === 'historico' ? g.int(3, 7) : ['em_aula', 'aberto', 'fechado'].includes(cenario) ? g.int(2, 5) : 0;
        const lote = [];
        for (let n = 0; n < ocupantes + extras; n++) {
            const p = escolherPessoa(turma.id);
            if (!p) continue;
            const criado = new Date(Math.min(Date.parse(quando()), now - 1800000, fimJanela + 6 * 3600000)).toISOString();
            lote.push({ p, criado, ocupante: n < ocupantes });
        }
        lote.sort((a, b) => a.criado.localeCompare(b.criado));
        // Os últimos a chegar numa turma lotada vão para a lista de espera; os "extras" das demais desistem ou são indeferidos/cancelados.
        lote.forEach(({ p, criado, ocupante }, n) => {
            const i = { ...p, id: state.preInscricoes.length + 1, usuario_id: p.id, curso_id: turma.id, origem: 'chatbot', aceitou_aviso_lgpd: true, timestamp_aceite_lgpd: criado, criado_em: criado, historico: [] };
            i.demonstrativo = true;
            if (!p.criado_em || criado < p.criado_em) p.criado_em = criado;
            const validar = (horas, por = equipeOper) => {
                const em = new Date(Math.min(Date.parse(criado) + horas * 3600000, now - 600000)).toISOString();
                i.elegibilidade = { validada_em: em, por, comprovante: i.vinculo === 'morador' ? 'residencia' : 'trabalho' };
                i.matricula_confirmada_em = em;
                i.historico.push({ em, por, de: 'pendente_validacao', para: 'matriculado', comprovante: i.elegibilidade.comprovante });
                return em;
            };
            let situacao = 'pendente_validacao';
            const idadeHoras = (now - Date.parse(criado)) / 3600000;
            if (!ocupante) {
                if (cenario === 'lotado') situacao = 'lista_espera';
                else { situacao = g.chance(0.5) ? 'cancelado' : 'indeferido'; i.historico.push({ em: new Date(Date.parse(criado) + 20 * 3600000).toISOString(), por: equipeOper, de: 'pendente_validacao', para: situacao, justificativa: situacao === 'cancelado' ? 'Pedido de cancelamento feito pela pessoa por telefone.' : 'Comprovante de trabalho em Vitória não apresentado no prazo.' }); }
            } else if (cenario === 'aberto' || cenario === 'lotado') {
                const r = g.rnd();
                if (idadeHoras > 30 && r < 0.5) { situacao = 'matriculado'; validar(g.int(4, 40)); }
                else if (r < 0.62) { situacao = 'aguardando_documentacao'; i.historico.push({ em: new Date(Date.parse(criado) + 8 * 3600000).toISOString(), por: equipeOper, de: 'pendente_validacao', para: 'aguardando_documentacao', justificativa: 'Solicitado comprovante de residência atualizado.' }); }
                else situacao = 'pendente_validacao';
            } else if (cenario === 'fechado') { if (g.chance(0.8) && idadeHoras > 24) { situacao = 'matriculado'; validar(g.int(4, 36)); } }
            else if (cenario === 'cancelado') { validar(10); situacao = 'cancelado'; i.historico.push({ em: turma.cancelamento.em, por: equipeCoord, de: 'matriculado', para: 'cancelado', justificativa: `Turma cancelada: ${turma.cancelamento.motivo}` }); }
            else { situacao = 'matriculado'; validar(g.int(4, 30), g.chance(0.3) ? equipeCoord : equipeOper); }
            aplicarSituacao(i, situacao);
            i.atualizado_em = i.historico.at(-1)?.em || criado;
            state.preInscricoes.push(i);
        });
    }
    // Turma lotada com uma desistência recente: vaga livre com fila (pendência "promover da lista de espera").
    const liberada = state.preInscricoes.find(i => i.curso_id === 23 && i.status === 'pendente_validacao');
    if (liberada) { const em = new Date(now - 5 * 3600000).toISOString(); aplicarSituacao(liberada, 'cancelado'); liberada.historico.push({ em, por: equipeOper, de: 'pendente_validacao', para: 'cancelado', justificativa: 'A pessoa conseguiu emprego no mesmo horário e desistiu da vaga.' }); liberada.atualizado_em = em; }
    // Frequência (chamadas) e resultados das turmas que já tiveram aulas.
    const perfilAluno = new Map();
    for (const turma of state.cursos) {
        const cenario = turma.cenario_demo;
        if (!['em_aula', 'historico', 'recem_encerrada'].includes(cenario)) continue;
        const aulas = aulasDaTurma(turma).filter(d => d < hoje);
        const alunos = state.preInscricoes.filter(i => i.curso_id === turma.id && i.status === 'matriculado');
        alunos.forEach(i => perfilAluno.set(i.id, { assiduidade: g.peso([[0.95, 55], [0.85, 25], [0.65, 12], [0.4, 8]]), evade: g.chance(cenario === 'historico' ? 0.1 : 0.06) ? g.int(2, Math.max(3, aulas.length - 2)) : null }));
        // Turmas em andamento deixam as últimas aulas sem registro (pendência); a recém-encerrada também.
        const semRegistro = cenario === 'em_aula' ? (turma.id % 2 ? 1 : 2) : cenario === 'recem_encerrada' ? 1 : 0;
        aulas.slice(0, aulas.length - semRegistro).forEach((data, n) => {
            const registros = {}, justificativas = {};
            for (const i of alunos) {
                const perfil = perfilAluno.get(i.id);
                if (perfil.evade !== null && n >= perfil.evade) { registros[i.id] = 'F'; continue; }
                if (g.rnd() < perfil.assiduidade) registros[i.id] = 'P';
                else if (g.chance(0.35)) { registros[i.id] = 'J'; justificativas[i.id] = g.pick(FALTA_JUST); }
                else registros[i.id] = 'F';
            }
            const instrutor = state.instrutores.find(x => x.id === turma.instrutor_id)?.nome || equipeCoord;
            state.chamadas.push({ id: state.chamadas.length + 1, turma_id: turma.id, data, registros, justificativas, registrado_por: instrutor, registrado_em: new Date(Date.parse(data + 'T12:00:00Z') + (Number(turma.horario_termino.slice(0, 2)) - 9) * 3600000 + 20 * 60000).toISOString() });
        });
        // Evasão registrada pela equipe depois de três faltas seguidas.
        for (const i of alunos) {
            const perfil = perfilAluno.get(i.id);
            if (perfil.evade !== null && perfil.evade + 3 <= aulas.length - semRegistro) {
                const em = new Date(Date.parse(aulas[perfil.evade + 2] + 'T22:00:00Z')).toISOString();
                aplicarSituacao(i, 'desistente');
                i.historico.push({ em, por: equipeCoord, de: 'matriculado', para: 'desistente', justificativa: 'Três faltas seguidas; contato sem retorno. Vaga não reposta (turma em andamento).' });
                i.atualizado_em = em;
            }
        }
        if (cenario === 'historico') {
            const chamadas = state.chamadas.filter(c => c.turma_id === turma.id);
            const fechamento = new Date(Date.parse(turma.data_termino + 'T12:00:00Z') + 2 * 86400000).toISOString();
            let conc = 0, nao = 0;
            for (const i of state.preInscricoes.filter(x => x.curso_id === turma.id && x.status === 'matriculado')) {
                const f = frequenciaDaInscricao(i, chamadas);
                const para = f.registradas && f.percentual >= 75 ? 'concluido' : 'nao_concluido';
                aplicarSituacao(i, para);
                i.historico.push({ em: fechamento, por: equipeCoord, de: 'matriculado', para, justificativa: `Encerramento da turma: frequência ${f.percentual ?? 0}% (mínimo 75%)` });
                i.atualizado_em = fechamento;
                para === 'concluido' ? conc++ : nao++;
            }
            turma.encerramento = { em: fechamento, por: equipeCoord, concluido: conc, nao_concluido: nao };
            auditoria.push(entrada(COORD, 'turma.encerrar', { entidade: 'turma', entidade_id: turma.id, resumo: `Encerrou ${turma.codigo}: ${conc} concluinte(s), ${nao} sem frequência mínima` }, Date.parse(fechamento)));
            // Certificados: emitidos em lote poucos dias depois; a turma mais recente fica com certificados pendentes.
            if (turma.id !== 38) {
                const emissao = new Date(Date.parse(fechamento) + 3 * 86400000).toISOString();
                const existentes = new Set(state.certificados.map(c => c.codigo));
                const codigos = [];
                for (const i of state.preInscricoes.filter(x => x.curso_id === turma.id && x.status === 'concluido')) {
                    const f = frequenciaDaInscricao(i, chamadas);
                    const codigo = novoCodigoDeterministico(g, existentes); existentes.add(codigo); codigos.push(codigo);
                    state.certificados.push({ id: state.certificados.length + 1, codigo, inscricao_id: i.id, usuario_id: i.usuario_id, turma_id: turma.id, nome: i.nome, curso: turma.nome, carga_horaria: turma.carga_horaria,
                        periodo_inicio: turma.data_inicio, periodo_fim: turma.data_termino, turma_codigo: turma.codigo, local: null, frequencia: f.percentual, emitido_em: emissao, emitido_por: equipeCoord, status: 'valido', vias: [], demonstrativo: true });
                }
                if (codigos.length) auditoria.push(entrada(COORD, 'certificado.emitir_lote', { entidade: 'certificado', resumo: `Emitiu ${codigos.length} certificado(s) da turma ${turma.codigo}` }, Date.parse(emissao)));
            }
        }
    }
    // Uma revogação documentada (nome registrado com erro), seguida de nova emissão.
    const revogar = state.certificados.find(c => c.turma_id === 30);
    if (revogar) Object.assign(revogar, { status: 'revogado', revogado_em: new Date(Date.parse(revogar.emitido_em) + 5 * 86400000).toISOString(), revogado_por: equipeCoord, motivo_revogacao: 'Nome emitido com grafia incorreta; substituído por novo certificado.' });
    if (revogar) { const novo = { ...revogar, id: state.certificados.length + 1, codigo: novoCodigoDeterministico(g, new Set(state.certificados.map(c => c.codigo))), status: 'valido', emitido_em: revogar.revogado_em, revogado_em: undefined, revogado_por: undefined, motivo_revogacao: undefined }; state.certificados.push(novo); }
    // Locais nos certificados
    const { LOCAIS } = require('./gestao/router');
    for (const c of state.certificados) c.local = LOCAIS.find(l => l.id === state.cursos.find(t => t.id === c.turma_id).local_id)?.local || null;
    // Pessoas sem inscrição ficam com data de cadastro antiga.
    for (const p of pessoas) p.criado_em ||= instante(-g.int(30, 300), g.int(8, 20));
    // Demanda espontânea (interessados sem turma aberta).
    const areasInteresse = ['Soldagem', 'Libras', 'Maquiagem', 'Barbearia', 'Informática', 'Panificação', 'Eletricista', 'Inglês'];
    state.interessados = Array.from({ length: 28 }, (_, n) => { const p = pessoas[(n * 17) % 480]; return { id: n + 1, nome: p.nome, email: p.email, whatsapp: null, regiao: p.bairro, perfil_curso: g.pick(areasInteresse), origem: 'site_curso', status: g.peso([['aguardando', 6], ['contatado', 3], ['inscrito', 2], ['sem_interesse', 1]]), criado_em: instante(-g.int(1, 120)), demonstrativo: true }; });
    for (const t of state.cursos) delete t.cenario_demo;
    migrarEstado(state);
    state.schema_version = 2;

    // ---------- Documentos separados ----------
    const sessoes = [];
    let seq = 0;
    const sid = () => { seq++; const h = (seq * 2654435761 >>> 0).toString(16).padStart(8, '0'); return `${h}${(seq * 40503 >>> 0).toString(16).padStart(8, '0')}${(seq * 97).toString(16).padStart(8, '0')}`.slice(0, 24); };
    for (const i of state.preInscricoes) if (Date.parse(i.criado_em) > now - 200 * 86400000) sessoes.push({ id: sid(), inicio: new Date(Date.parse(i.criado_em) - g.int(2, 9) * 60000).toISOString(), ultima: i.criado_em, etapa_max: 'concluido', desfecho: 'concluido', curso_id: i.curso_id, eventos: g.int(6, 14) });
    const abertas = state.cursos.filter(t => t.status === 'ativo');
    const concluidas = sessoes.length;
    for (let n = 0; n < Math.round(concluidas * 0.95); n++) {
        const inicio = instante(-g.int(0, 199), g.int(7, 22), g.int(0, 59));
        const tipo = g.peso([['inicio', 20], ['escolha', 10], ['curso', 13], ['dados', 10], ['confirmacao', 5], ['inelegivel', 22], ['lotado', 9], ['fora_prazo', 6], ['erro', 1], ['duplicado', 2]]);
        const curso = g.pick(abertas).id;
        const s = { id: sid(), inicio, ultima: new Date(Date.parse(inicio) + g.int(1, 6) * 60000).toISOString(), etapa_max: ['inicio', 'escolha', 'curso', 'dados', 'confirmacao'].includes(tipo) ? tipo : tipo === 'inelegivel' ? 'inicio' : 'confirmacao', desfecho: ['inicio', 'escolha', 'curso', 'dados', 'confirmacao'].includes(tipo) ? null : tipo, curso_id: tipo === 'inicio' ? null : curso, eventos: g.int(1, 9) };
        if (tipo === 'lotado') s.curso_id = g.pick(state.cursos.filter(t => [12, 22, 23].includes(t.id))).id;
        if (Date.parse(s.inicio) < now) sessoes.push(s);
    }
    sessoes.sort((a, b) => a.inicio.localeCompare(b.inicio));
    const diario = {};
    for (let d = -199; d <= 0; d++) { const m = g.int(8, 40); diario[dia(d)] = { mensagens: m, nao_entendidas: Math.round(m * (0.06 + g.rnd() * 0.08)) }; }
    const perguntas = {};
    for (const [texto, total] of DUVIDAS) perguntas[texto.normalize('NFD').replace(/[̀-ͯ]/g, '')] = { texto, total, primeira: instante(-g.int(60, 190)), ultima: instante(-g.int(0, 20)), resolvida: false };
    auditoria.push(entrada(ADM, 'configuracoes.editar', { entidade: 'configuracao', resumo: 'Definiu frequência mínima de 75% e alerta de início em 7 dias', alteracoes: { frequencia_minima_padrao: [null, 75], dias_alerta_inicio: [null, 7] } }, now - 300 * 86400000));
    auditoria.push(entrada(COORD, 'turma.cancelar', { entidade: 'turma', entidade_id: 13, resumo: 'Cancelou VIX-' + state.cursos[12].codigo.slice(4) + '; inscrições canceladas', justificativa: state.cursos[12].cancelamento.motivo }, Date.parse(state.cursos[12].cancelamento.em)));
    if (revogar) auditoria.push(entrada(COORD, 'certificado.revogar', { entidade: 'certificado', entidade_id: revogar.id, resumo: `Revogou ${revogar.codigo}`, justificativa: revogar.motivo_revogacao }, Date.parse(revogar.revogado_em)));
    for (const i of state.preInscricoes) for (const h of i.historico) if (Date.parse(h.em) > now - 21 * 86400000) auditoria.push(entrada(h.por === equipeCoord ? COORD : OPER, `inscricao.${h.para}`, { entidade: 'inscricao', entidade_id: i.id, resumo: `QV-${String(i.id).padStart(6, '0')}: ${SITUACOES[h.de]?.rotulo || h.de} → ${SITUACOES[h.para]?.rotulo || h.para}`, justificativa: h.justificativa }, Date.parse(h.em)));
    auditoria.sort((a, b) => a.em.localeCompare(b.em));
    const seguranca = { equipe: EQUIPE.map(([nome, email, perfil], k) => ({ id: k + 1, nome, email, perfil, instrutor_id: perfil === 'instrutor' ? 1 : null, ativo: email !== 'desativado@example.com', senha: null, precisa_trocar_senha: false, criado_em: instante(-400), mfa: { habilitado: false }, demonstrativo: true })), sessoes: [], redefinicoes: [], acessos: [] };
    const resultado = { state, docs: { documentos: { seguranca, chatbot: { sessoes, perguntas, diario } }, auditoria } };
    cache.clear();
    cache.set(chave, resultado);
    return resultado;
}

function novoCodigoDeterministico(g, existentes) {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (;;) { let s = ''; for (let k = 0; k < 8; k++) s += A[g.int(0, A.length - 1)]; const c = `QV-${s.slice(0, 4)}-${s.slice(4)}`; if (!existentes.has(c)) return c; }
}

module.exports = { createDemoState, createDemoDocs, EQUIPE };
