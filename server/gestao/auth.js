// Autenticação da equipe por e-mail e senha cadastrados no banco (documento "seguranca").
// Sessões opacas: o cookie leva 32 bytes aleatórios; o banco guarda só o SHA-256.
const express = require('express');
const crypto = require('node:crypto');
const { hashSenha, conferirSenha, conferirSemConta, problemaNaSenha, senhaTemporaria, normalizarEmail, chaveEmail } = require('./senhas');
const { PERFIS, PERMISSOES, perfilValido, permissoesDe } = require('./perfis');
const { entrada, diferencas, hashIp } = require('./auditoria');
const { clientIp } = require('../rate-limit');

const COOKIE = 'qv_gestao';
const MIN = 60000;
const VALIDADE = 8 * 60 * MIN;
const INATIVIDADE = 30 * MIN;
const TENTATIVAS = 5;
const BLOQUEIO = 15 * MIN;
const REDEFINICAO = 30 * MIN;

const sha = valor => crypto.createHash('sha256').update(valor).digest('hex');
const fail = (status, message, code) => { throw Object.assign(new Error(message), { status, code }); };
const publico = u => u && ({ id: u.id, nome: u.nome, email: u.email, perfil: u.perfil, perfil_nome: PERFIS[u.perfil]?.nome, instrutor_id: u.instrutor_id ?? null,
    ativo: u.ativo !== false, bloqueado_ate: u.bloqueado_ate || null, ultimo_acesso_em: u.ultimo_acesso_em || null, criado_em: u.criado_em || null,
    precisa_trocar_senha: Boolean(u.precisa_trocar_senha), possui_senha: Boolean(u.senha), mfa: { habilitado: Boolean(u.mfa?.habilitado) } });

function normalizarSeguranca(doc) {
    doc.equipe ||= []; doc.sessoes ||= []; doc.redefinicoes ||= []; doc.acessos ||= [];
    return doc;
}

function createStaffAuth(db, options = {}) {
    const now = () => (typeof options.now === 'function' ? options.now() : Date.now());
    const secure = options.secure ?? (process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL));
    const seguranca = db.doc('seguranca');
    const cookie = (valor, maxAge) => `${COOKIE}=${valor}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
    const lerCookie = req => String(req.headers.cookie || '').split(';').map(p => p.trim()).find(p => p.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    const registrarAcesso = (doc, usuario, resultado, req) => {
        doc.acessos.push({ em: new Date(now()).toISOString(), usuario_id: usuario?.id ?? null, nome: usuario?.nome ?? null, resultado, origem: hashIp(clientIp(req)) });
        if (doc.acessos.length > 2000) doc.acessos.splice(0, doc.acessos.length - 2000);
    };

    // Toda alteração por /api/gestao exige o cabeçalho próprio (formulários de outros sites não conseguem enviá-lo)
    // e, quando o navegador informa Origin, a mesma origem do servidor.
    const exigirOrigem = (req, res, next) => {
        if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
        const origin = req.get('origin');
        const host = req.get('host');
        if (req.get('x-qv-gestao') !== '1' || (origin && origin !== `${req.protocol}://${host}` && origin !== `https://${host}`)) {
            return res.status(403).json({ error: 'Requisição recusada por segurança. Recarregue a página e tente novamente.' });
        }
        next();
    };

    async function identificar(req) {
        const token = lerCookie(req);
        if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
        const doc = normalizarSeguranca(await seguranca.read());
        const hash = sha(token);
        const sessao = doc.sessoes.find(s => s.hash === hash);
        const agora = now();
        if (!sessao || sessao.expira_em <= agora || sessao.ultima_atividade + INATIVIDADE <= agora) return null;
        const usuario = doc.equipe.find(u => u.id === sessao.usuario_id);
        if (!usuario || usuario.ativo === false || !perfilValido(usuario.perfil)) return null;
        if (agora - sessao.ultima_atividade > MIN) {
            await seguranca.mutate(d => { const s = normalizarSeguranca(d).sessoes.find(x => x.hash === hash); if (s) s.ultima_atividade = agora; }).catch(() => {});
        }
        return { usuario, sessao };
    }

    const exigirEquipe = async (req, res, next) => {
        try {
            const atual = await identificar(req);
            if (!atual) return res.status(401).json({ error: 'Sua sessão terminou. Entre novamente.', code: 'sessao' });
            req.equipe = { ...publico(atual.usuario), permissoes: permissoesDe(atual.usuario) };
            req.sessaoHash = atual.sessao.hash;
            const livres = ['/api/gestao/eu', '/api/gestao/senha/alterar', '/api/gestao/sessao'];
            if (atual.usuario.precisa_trocar_senha && !livres.includes(req.path)) return res.status(403).json({ error: 'Defina uma nova senha para continuar.', code: 'troca_senha' });
            next();
        } catch (error) {
            console.error('[gestao-auth]', error.code || 'indisponivel');
            res.status(503).json({ error: 'O acesso está temporariamente indisponível. Tente novamente.' });
        }
    };
    const can = (...perms) => (req, res, next) => {
        if (!req.equipe) return res.status(401).json({ error: 'Sua sessão terminou. Entre novamente.', code: 'sessao' });
        if (!perms.every(p => req.equipe.permissoes.has(p))) return res.status(403).json({ error: 'Seu perfil não tem permissão para esta ação.', code: 'permissao' });
        next();
    };

    const router = express.Router();
    const wrap = fn => async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try { await fn(req, res); } catch (e) {
            if (!e.status || e.status >= 500) console.error('[gestao-auth]', e.code || 'indisponivel');
            res.status(e.status || 503).json({ error: e.status && e.status < 500 ? e.message : 'Não foi possível concluir. Tente novamente.', code: e.code });
        }
    };
    router.use('/api/gestao', exigirOrigem);

    router.post('/api/gestao/sessao', wrap(async (req, res) => {
        const email = normalizarEmail(req.body?.email);
        const senha = req.body?.senha;
        if (!email || typeof senha !== 'string' || !senha || senha.length > 256) fail(400, 'Informe seu e-mail e sua senha.');
        const chave = chaveEmail(email);
        const doc0 = normalizarSeguranca(await seguranca.read());
        const usuario0 = doc0.equipe.find(u => chaveEmail(u.email) === chave);
        const agora = now();
        if (!usuario0 || !usuario0.senha) {
            await conferirSemConta(senha);
            await seguranca.mutate(d => registrarAcesso(normalizarSeguranca(d), null, 'credencial_invalida', req));
            fail(401, 'E-mail ou senha incorretos.', 'credencial');
        }
        if (usuario0.bloqueado_ate && usuario0.bloqueado_ate > agora) {
            await seguranca.mutate(d => registrarAcesso(normalizarSeguranca(d), usuario0, 'bloqueado', req));
            fail(423, 'Acesso bloqueado temporariamente após várias tentativas. Aguarde 15 minutos ou peça o desbloqueio ao administrador.', 'bloqueado');
        }
        const correta = await conferirSenha(senha, usuario0.senha);
        const token = crypto.randomBytes(32).toString('hex');
        const resultado = await seguranca.mutate(d => {
            const doc = normalizarSeguranca(d);
            const usuario = doc.equipe.find(u => u.id === usuario0.id);
            if (!usuario) return { erro: [401, 'E-mail ou senha incorretos.', 'credencial'] };
            // A senha foi conferida fora da transação: se ela mudou (redefinição, senha temporária) ou a conta foi bloqueada
            // nesse intervalo, a credencial conferida não vale mais.
            if (usuario.senha !== usuario0.senha) { registrarAcesso(doc, usuario, 'credencial_invalida', req); return { erro: [401, 'E-mail ou senha incorretos.', 'credencial'] }; }
            if (usuario.bloqueado_ate && usuario.bloqueado_ate > agora) { registrarAcesso(doc, usuario, 'bloqueado', req); return { erro: [423, 'Acesso bloqueado temporariamente após várias tentativas. Aguarde 15 minutos ou peça o desbloqueio ao administrador.', 'bloqueado'] }; }
            if (!correta) {
                usuario.falhas = (usuario.falhas || 0) + 1;
                const bloqueou = usuario.falhas >= TENTATIVAS;
                if (bloqueou) { usuario.bloqueado_ate = agora + BLOQUEIO; usuario.falhas = 0; }
                registrarAcesso(doc, usuario, bloqueou ? 'bloqueio_aplicado' : 'senha_incorreta', req);
                return { erro: bloqueou ? [423, 'Acesso bloqueado temporariamente após várias tentativas. Aguarde 15 minutos ou peça o desbloqueio ao administrador.', 'bloqueado'] : [401, 'E-mail ou senha incorretos.', 'credencial'] };
            }
            if (usuario.ativo === false) { registrarAcesso(doc, usuario, 'conta_desativada', req); return { erro: [403, 'Esta conta está desativada. Procure o administrador do sistema.', 'desativado'] }; }
            // Estrutura para MFA: quando habilitado, a sessão nasce pendente do segundo fator (fluxo a homologar).
            if (usuario.mfa?.habilitado) { registrarAcesso(doc, usuario, 'mfa_pendente', req); return { erro: [403, 'Esta conta exige segundo fator, ainda não disponível neste ambiente.', 'mfa'] }; }
            usuario.falhas = 0; usuario.bloqueado_ate = null; usuario.ultimo_acesso_em = new Date(agora).toISOString();
            doc.sessoes = doc.sessoes.filter(s => s.expira_em > agora && s.ultima_atividade + INATIVIDADE > agora);
            doc.sessoes.push({ hash: sha(token), usuario_id: usuario.id, criada_em: agora, expira_em: agora + VALIDADE, ultima_atividade: agora, origem: hashIp(clientIp(req)), agente: String(req.get('user-agent') || '').slice(0, 120) });
            registrarAcesso(doc, usuario, 'sucesso', req);
            return { usuario: publico(usuario) };
        });
        if (resultado.erro) fail(...resultado.erro);
        res.setHeader('Set-Cookie', cookie(token, VALIDADE / 1000));
        res.json({ usuario: resultado.usuario });
    }));

    router.delete('/api/gestao/sessao', wrap(async (req, res) => {
        const token = lerCookie(req);
        if (token) await seguranca.mutate(d => { const doc = normalizarSeguranca(d); doc.sessoes = doc.sessoes.filter(s => s.hash !== sha(token)); });
        res.setHeader('Set-Cookie', cookie('', 0));
        res.json({ ok: true });
    }));

    router.get('/api/gestao/eu', exigirEquipe, wrap(async (req, res) => {
        const { permissoes, ...usuario } = req.equipe;
        res.json({ usuario, permissoes: [...permissoes], perfis: Object.fromEntries(Object.entries(PERFIS).map(([k, v]) => [k, { nome: v.nome, descricao: v.descricao }])), demonstracao: options.demo === true });
    }));

    router.get('/api/gestao/eu/sessoes', exigirEquipe, wrap(async (req, res) => {
        const doc = normalizarSeguranca(await seguranca.read());
        const agora = now();
        res.json(doc.sessoes.filter(s => s.usuario_id === req.equipe.id && s.expira_em > agora && s.ultima_atividade + INATIVIDADE > agora)
            .map(s => ({ atual: s.hash === req.sessaoHash, criada_em: new Date(s.criada_em).toISOString(), ultima_atividade: new Date(s.ultima_atividade).toISOString(), agente: s.agente })));
    }));
    router.delete('/api/gestao/eu/sessoes', exigirEquipe, wrap(async (req, res) => {
        const removidas = await seguranca.mutate((d, ctx) => {
            const doc = normalizarSeguranca(d);
            const antes = doc.sessoes.length;
            doc.sessoes = doc.sessoes.filter(s => s.usuario_id !== req.equipe.id || s.hash === req.sessaoHash);
            ctx.audit(entrada(req.equipe, 'sessao.encerrar_outras', { entidade: 'usuario', entidade_id: req.equipe.id, resumo: 'Encerrou as outras sessões abertas', ip: clientIp(req) }, now()));
            return antes - doc.sessoes.length;
        });
        res.json({ ok: true, removidas });
    }));

    router.post('/api/gestao/senha/alterar', exigirEquipe, wrap(async (req, res) => {
        const { atual, nova } = req.body || {};
        const doc0 = normalizarSeguranca(await seguranca.read());
        const usuario0 = doc0.equipe.find(u => u.id === req.equipe.id);
        if (typeof atual !== 'string' || !(await conferirSenha(atual, usuario0?.senha))) fail(400, 'A senha atual não confere.');
        const problema = problemaNaSenha(nova, usuario0.email);
        if (problema) fail(400, problema);
        if (nova === atual) fail(400, 'A nova senha precisa ser diferente da atual.');
        const hash = await hashSenha(nova);
        await seguranca.mutate((d, ctx) => {
            const doc = normalizarSeguranca(d);
            const usuario = doc.equipe.find(u => u.id === req.equipe.id);
            usuario.senha = hash; usuario.senha_alterada_em = new Date(now()).toISOString(); usuario.precisa_trocar_senha = false;
            doc.sessoes = doc.sessoes.filter(s => s.usuario_id !== usuario.id || s.hash === req.sessaoHash);
            ctx.audit(entrada(req.equipe, 'senha.alterar', { entidade: 'usuario', entidade_id: usuario.id, resumo: 'Alterou a própria senha e encerrou as outras sessões', ip: clientIp(req) }, now()));
        });
        res.json({ ok: true });
    }));

    const respostaEsqueci = { ok: true, mensagem: 'Se o e-mail estiver cadastrado e ativo, enviaremos um link para criar uma nova senha. O link vale por 30 minutos.' };
    router.post('/api/gestao/senha/esqueci', wrap(async (req, res) => {
        const email = normalizarEmail(req.body?.email);
        if (!email) fail(400, 'Informe um e-mail válido.');
        const token = crypto.randomBytes(32).toString('hex');
        const usuario = await seguranca.mutate(d => {
            const doc = normalizarSeguranca(d);
            const u = doc.equipe.find(x => chaveEmail(x.email) === chaveEmail(email) && x.ativo !== false);
            const agora = now();
            doc.redefinicoes = doc.redefinicoes.filter(r => r.expira_em > agora && !r.usado_em);
            if (!u) return null;
            doc.redefinicoes = doc.redefinicoes.filter(r => r.usuario_id !== u.id);
            doc.redefinicoes.push({ hash: sha(token), usuario_id: u.id, criado_em: agora, expira_em: agora + REDEFINICAO });
            registrarAcesso(doc, u, 'redefinicao_solicitada', req);
            return { email: u.email, nome: u.nome };
        });
        if (usuario && options.enviarRedefinicao) {
            await options.enviarRedefinicao({ ...usuario, link: `/admin/redefinir-senha#${token}` }).catch(() => console.error('[gestao-auth] falha ao enviar redefinição'));
        }
        res.status(202).json(respostaEsqueci);
    }));

    router.post('/api/gestao/senha/redefinir', wrap(async (req, res) => {
        const { token, nova } = req.body || {};
        if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) fail(400, 'Link inválido ou expirado. Solicite outro.');
        const doc0 = normalizarSeguranca(await seguranca.read());
        const pedido0 = doc0.redefinicoes.find(r => r.hash === sha(token) && !r.usado_em && r.expira_em > now());
        const usuario0 = pedido0 && doc0.equipe.find(u => u.id === pedido0.usuario_id && u.ativo !== false);
        if (!usuario0) fail(400, 'Link inválido ou expirado. Solicite outro.');
        const problema = problemaNaSenha(nova, usuario0.email);
        if (problema) fail(400, problema);
        const hash = await hashSenha(nova);
        await seguranca.mutate((d, ctx) => {
            const doc = normalizarSeguranca(d);
            const pedido = doc.redefinicoes.find(r => r.hash === sha(token) && !r.usado_em && r.expira_em > now());
            const usuario = pedido && doc.equipe.find(u => u.id === pedido.usuario_id && u.ativo !== false);
            if (!usuario) fail(400, 'Link inválido ou expirado. Solicite outro.');
            pedido.usado_em = now();
            Object.assign(usuario, { senha: hash, senha_alterada_em: new Date(now()).toISOString(), precisa_trocar_senha: false, falhas: 0, bloqueado_ate: null });
            doc.sessoes = doc.sessoes.filter(s => s.usuario_id !== usuario.id);
            registrarAcesso(doc, usuario, 'senha_redefinida', req);
            ctx.audit(entrada(publico(usuario), 'senha.redefinir', { entidade: 'usuario', entidade_id: usuario.id, resumo: 'Redefiniu a senha por link temporário; todas as sessões foram encerradas', ip: clientIp(req) }, now()));
        });
        res.json({ ok: true });
    }));

    // ---------- Usuários e perfis (superadministrador) ----------
    const gerir = [exigirEquipe, can('usuarios.gerir')];
    router.get('/api/gestao/usuarios', gerir, wrap(async (_req, res) => {
        const doc = normalizarSeguranca(await seguranca.read());
        res.json({ usuarios: doc.equipe.map(publico).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
            perfis: Object.entries(PERFIS).map(([id, p]) => ({ id, nome: p.nome, descricao: p.descricao, permissoes: p.permissoes })),
            permissoes: PERMISSOES });
    }));
    const campos = (b, atual = {}) => {
        const nome = b.nome === undefined ? atual.nome : String(b.nome).trim();
        if (!nome || nome.length < 3 || nome.length > 120 || /[<>\p{C}]/u.test(nome)) fail(400, 'Informe o nome completo (3 a 120 caracteres).');
        const perfil = b.perfil === undefined ? atual.perfil : b.perfil;
        if (!perfilValido(perfil)) fail(400, 'Escolha um perfil válido.');
        const instrutor_id = perfil === 'instrutor' ? Number(b.instrutor_id ?? atual.instrutor_id) : null;
        if (perfil === 'instrutor' && !(Number.isInteger(instrutor_id) && instrutor_id > 0)) fail(400, 'Vincule o usuário instrutor a um instrutor cadastrado.');
        return { nome, perfil, instrutor_id };
    };
    const superadminsAtivos = doc => doc.equipe.filter(u => u.perfil === 'superadmin' && u.ativo !== false).length;
    router.post('/api/gestao/usuarios', gerir, wrap(async (req, res) => {
        const email = normalizarEmail(req.body?.email);
        if (!email) fail(400, 'Informe um e-mail válido (institucional ou Gmail).');
        const dados = campos(req.body || {});
        const temporaria = senhaTemporaria();
        const hash = await hashSenha(temporaria);
        const usuario = await seguranca.mutate((d, ctx) => {
            const doc = normalizarSeguranca(d);
            if (doc.equipe.some(u => chaveEmail(u.email) === chaveEmail(email))) fail(409, 'Já existe um usuário com este e-mail.');
            const novo = { id: doc.equipe.reduce((m, u) => Math.max(m, u.id), 0) + 1, email, ...dados, ativo: true, senha: hash, precisa_trocar_senha: true,
                criado_em: new Date(now()).toISOString(), criado_por: req.equipe.id, mfa: { habilitado: false } };
            doc.equipe.push(novo);
            ctx.audit(entrada(req.equipe, 'usuario.criar', { entidade: 'usuario', entidade_id: novo.id, resumo: `Criou ${novo.nome} (${PERFIS[novo.perfil].nome})`, ip: clientIp(req) }, now()));
            return publico(novo);
        });
        res.status(201).json({ usuario, senha_temporaria: temporaria });
    }));
    router.patch('/api/gestao/usuarios/:id', gerir, wrap(async (req, res) => {
        const id = Number(req.params.id);
        const usuario = await seguranca.mutate((d, ctx) => {
            const doc = normalizarSeguranca(d);
            const u = doc.equipe.find(x => x.id === id);
            if (!u) fail(404, 'Usuário não encontrado.');
            const antes = { nome: u.nome, perfil: u.perfil, ativo: u.ativo !== false, instrutor_id: u.instrutor_id ?? null };
            const dados = campos(req.body || {}, u);
            const ativo = req.body?.ativo === undefined ? u.ativo !== false : req.body.ativo === true;
            if (id === req.equipe.id && (!ativo || dados.perfil !== u.perfil)) fail(409, 'Você não pode desativar nem mudar o próprio perfil.');
            Object.assign(u, dados, { ativo });
            if (superadminsAtivos(doc) === 0) fail(409, 'O sistema precisa de pelo menos um superadministrador ativo.');
            if (!ativo || dados.perfil !== antes.perfil) doc.sessoes = doc.sessoes.filter(s => s.usuario_id !== id);
            const alteracoes = diferencas(antes, { nome: u.nome, perfil: u.perfil, ativo, instrutor_id: u.instrutor_id ?? null });
            ctx.audit(entrada(req.equipe, ativo === antes.ativo ? 'usuario.editar' : ativo ? 'usuario.reativar' : 'usuario.desativar', { entidade: 'usuario', entidade_id: id, resumo: `Atualizou ${u.nome}`, alteracoes, justificativa: req.body?.justificativa, ip: clientIp(req) }, now()));
            return publico(u);
        });
        res.json({ usuario });
    }));
    router.post('/api/gestao/usuarios/:id/senha-temporaria', gerir, wrap(async (req, res) => {
        const id = Number(req.params.id);
        const temporaria = senhaTemporaria();
        const hash = await hashSenha(temporaria);
        await seguranca.mutate((d, ctx) => {
            const doc = normalizarSeguranca(d);
            const u = doc.equipe.find(x => x.id === id);
            if (!u) fail(404, 'Usuário não encontrado.');
            Object.assign(u, { senha: hash, precisa_trocar_senha: true, falhas: 0, bloqueado_ate: null });
            doc.sessoes = doc.sessoes.filter(s => s.usuario_id !== id);
            ctx.audit(entrada(req.equipe, 'usuario.senha_temporaria', { entidade: 'usuario', entidade_id: id, resumo: `Gerou senha temporária para ${u.nome} e encerrou as sessões`, ip: clientIp(req) }, now()));
        });
        res.json({ senha_temporaria: temporaria });
    }));
    router.post('/api/gestao/usuarios/:id/desbloquear', gerir, wrap(async (req, res) => {
        const id = Number(req.params.id);
        await seguranca.mutate((d, ctx) => {
            const u = normalizarSeguranca(d).equipe.find(x => x.id === id);
            if (!u) fail(404, 'Usuário não encontrado.');
            u.falhas = 0; u.bloqueado_ate = null;
            ctx.audit(entrada(req.equipe, 'usuario.desbloquear', { entidade: 'usuario', entidade_id: id, resumo: `Desbloqueou ${u.nome}`, ip: clientIp(req) }, now()));
        });
        res.json({ ok: true });
    }));
    router.get('/api/gestao/acessos', exigirEquipe, can('auditoria.ver'), wrap(async (_req, res) => {
        const doc = normalizarSeguranca(await seguranca.read());
        res.json(doc.acessos.slice(-500).reverse());
    }));

    return { router, exigirEquipe, can, exigirOrigem };
}

// Criação direta (scripts de implantação e demo): não passa pela API.
async function criarUsuarioDireto(doc, { nome, email, perfil, instrutor_id = null, senha = null, precisa_trocar_senha = true, now = Date.now() }) {
    normalizarSeguranca(doc);
    const normalizado = normalizarEmail(email);
    if (!normalizado || !perfilValido(perfil)) throw new Error('E-mail ou perfil inválido.');
    if (doc.equipe.some(u => chaveEmail(u.email) === chaveEmail(normalizado))) throw new Error('Já existe um usuário com este e-mail.');
    const usuario = { id: doc.equipe.reduce((m, u) => Math.max(m, u.id), 0) + 1, nome, email: normalizado, perfil, instrutor_id, ativo: true,
        senha: senha ? await hashSenha(senha) : null, precisa_trocar_senha, criado_em: new Date(now).toISOString(), mfa: { habilitado: false } };
    doc.equipe.push(usuario);
    return usuario;
}

module.exports = { createStaffAuth, criarUsuarioDireto, normalizarSeguranca, COOKIE };
