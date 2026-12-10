// Perfis e permissões da equipe. A verificação acontece sempre no servidor (middleware `can`);
// a interface só usa a lista para esconder o que o perfil não pode fazer.
const PERMISSOES = {
    'painel.ver': 'Ver a visão geral e os indicadores',
    'pendencias.ver': 'Ver a central de pendências',
    'cursos.ver': 'Consultar cursos e turmas',
    'cursos.editar': 'Criar, editar, publicar, duplicar, cancelar e arquivar cursos e turmas',
    'instrutores.editar': 'Cadastrar instrutores',
    'inscricoes.ver': 'Consultar inscrições e lista de espera',
    'inscricoes.decidir': 'Validar, confirmar, indeferir, cancelar e promover inscrições',
    'cidadaos.ver': 'Consultar cidadãos (nome, bairro, vínculo e trajetória)',
    'cidadaos.pii': 'Ver dados pessoais de contato e documentos',
    'cidadaos.editar': 'Corrigir dados cadastrais autorizados',
    'frequencia.registrar': 'Registrar frequência e encerrar a turma',
    'certificados.ver': 'Consultar certificados',
    'certificados.emitir': 'Emitir, reemitir e revogar certificados',
    'chatbot.ver': 'Acompanhar o atendimento do chatbot',
    'chatbot.editar': 'Editar perguntas frequentes do chatbot',
    'relatorios.ver': 'Gerar relatórios gerenciais',
    'relatorios.pessoais': 'Gerar relatórios com nomes (listas de presença e matriculados)',
    'usuarios.gerir': 'Gerenciar usuários e perfis',
    'auditoria.ver': 'Consultar a trilha de auditoria',
    'configuracoes.editar': 'Alterar regras e configurações',
    'legado.api': 'Usar as rotas administrativas antigas (compatibilidade)',
};

const todas = Object.keys(PERMISSOES);
const PERFIS = {
    superadmin: { nome: 'Superadministrador', descricao: 'Administração integral, usuários, permissões, auditoria e configurações.', permissoes: todas },
    gestor: { nome: 'Gestor municipal', descricao: 'Indicadores estratégicos, relatórios gerenciais e visão consolidada.', permissoes: ['painel.ver', 'pendencias.ver', 'cursos.ver', 'inscricoes.ver', 'cidadaos.ver', 'certificados.ver', 'chatbot.ver', 'relatorios.ver'] },
    coordenador: { nome: 'Coordenador de cursos', descricao: 'Cursos, turmas, calendário, instrutores, vagas e acompanhamento dos alunos.', permissoes: ['painel.ver', 'pendencias.ver', 'cursos.ver', 'cursos.editar', 'instrutores.editar', 'inscricoes.ver', 'inscricoes.decidir', 'cidadaos.ver', 'cidadaos.pii', 'frequencia.registrar', 'certificados.ver', 'certificados.emitir', 'chatbot.ver', 'chatbot.editar', 'relatorios.ver', 'relatorios.pessoais'] },
    operador: { nome: 'Servidor operacional', descricao: 'Inscrições, atendimento ao cidadão, validação cadastral e lista de espera.', permissoes: ['painel.ver', 'pendencias.ver', 'cursos.ver', 'inscricoes.ver', 'inscricoes.decidir', 'cidadaos.ver', 'cidadaos.pii', 'cidadaos.editar', 'certificados.ver', 'chatbot.ver', 'relatorios.ver', 'relatorios.pessoais'] },
    instrutor: { nome: 'Instrutor', descricao: 'Somente as turmas sob sua responsabilidade: alunos, frequência e conclusão.', permissoes: ['cursos.ver', 'inscricoes.ver', 'cidadaos.ver', 'frequencia.registrar', 'certificados.ver', 'relatorios.pessoais'], escopo: 'turmas_proprias' },
    auditor: { nome: 'Auditor (consulta)', descricao: 'Leitura de relatórios, indicadores e histórico de operações.', permissoes: ['painel.ver', 'pendencias.ver', 'cursos.ver', 'inscricoes.ver', 'certificados.ver', 'chatbot.ver', 'relatorios.ver', 'auditoria.ver'] },
};

const perfilValido = perfil => Object.hasOwn(PERFIS, perfil);
const permissoesDe = usuario => new Set(perfilValido(usuario?.perfil) ? PERFIS[usuario.perfil].permissoes : []);
const pode = (usuario, permissao) => permissoesDe(usuario).has(permissao);

module.exports = { PERMISSOES, PERFIS, perfilValido, permissoesDe, pode };
