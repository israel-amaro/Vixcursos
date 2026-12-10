// Trilha de auditoria: quem, quando, o quê e o que mudou. Campos sensíveis nunca são gravados em claro.
const { createHash } = require('node:crypto');

const SENSIVEL = /senha|hash|token|cpf|rg\b|^rg|nascimento|telefone|whatsapp|e-?mail|endereco|logradouro|cep|local_trabalho|responsavel_cpf/i;
const hashIp = ip => (ip ? createHash('sha256').update('qv-ip|' + ip).digest('hex').slice(0, 16) : null);

function valor(campo, v) {
    if (SENSIVEL.test(campo)) return v === undefined || v === null || v === '' ? v ?? null : '[protegido]';
    if (v && typeof v === 'object') return JSON.stringify(v).slice(0, 300);
    return typeof v === 'string' ? v.slice(0, 300) : v ?? null;
}

// Diferença campo a campo entre dois objetos (apenas os campos informados ou todos os do "depois").
function diferencas(antes = {}, depois = {}, campos = Object.keys(depois)) {
    const out = {};
    for (const campo of campos) {
        const a = antes?.[campo], b = depois?.[campo];
        if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) out[campo] = [valor(campo, a), valor(campo, b)];
    }
    return out;
}

function entrada(ator, acao, detalhes = {}, now = Date.now()) {
    return {
        em: new Date(now).toISOString(),
        ator: ator ? { id: ator.id, nome: ator.nome, perfil: ator.perfil } : { id: null, nome: 'Sistema', perfil: 'sistema' },
        acao,
        entidade: detalhes.entidade || null,
        entidade_id: detalhes.entidade_id ?? null,
        resumo: String(detalhes.resumo || '').slice(0, 300),
        alteracoes: detalhes.alteracoes && Object.keys(detalhes.alteracoes).length ? detalhes.alteracoes : undefined,
        justificativa: detalhes.justificativa ? String(detalhes.justificativa).slice(0, 1000) : undefined,
        origem: hashIp(detalhes.ip),
    };
}

module.exports = { entrada, diferencas, hashIp };
