const express = require("express");
const cors = require("cors");
const path = require("path");
const nodemailer = require("nodemailer");
const { createLocalDb } = require("./local-db");
const { createLazyFirebaseDb } = require('./firebase-db');
const { createInterestedRouter } = require('./interested-router');
const { createStaffAuth } = require('./gestao/auth');
const { createGestaoRouter } = require('./gestao/router');
const { createCertificadosRouter } = require('./gestao/certificados');
const { createRelatoriosRouter } = require('./gestao/relatorios');
const chatTelemetria = require('./gestao/chatbot');
const { createCitizenRouter } = require('./citizen-service');
const { createStateAdminRouter } = require('./state-admin-router');
const { aiChatReply, validateContexto } = require('./ai-chat');
const { localDay } = require('./course-state');
if (process.env.QUALIFICA_DEMO_LOCAL !== '1') require("dotenv").config({ path: ['.env.local', '.env'] });

const SERVER_PORT = Number(process.env.PORT) || 3000;
const baseUrl = process.env.PUBLIC_BASE_URL || `http://localhost:${SERVER_PORT}`;

async function createApp(options = {}) {
    const app = express();
    app.use(cors({ origin(origin, callback) {
        const allowed = !origin || origin === new URL(baseUrl).origin || (!process.env.VERCEL && process.env.NODE_ENV !== 'production' && /^http:\/\/localhost(?::\d+)?$/.test(origin));
        callback(null, allowed);
    } }));
    app.use(express.json({ limit: "100kb" }));
    app.use(express.urlencoded({ extended: true, limit: "100kb" }));

    const limparEnv = (valor) => String(valor || "").trim().replace(/^['\"]|['\"]$/g, "");
    const EMAIL_HOST = limparEnv(process.env.EMAIL_HOST) || "smtp.gmail.com";
    const EMAIL_PORT = Number(process.env.EMAIL_PORT || 465);
    const EMAIL_SECURE = String(process.env.EMAIL_SECURE || "true").toLowerCase() === "true";
    const EMAIL_CONNECT_TIMEOUT = Number(process.env.EMAIL_CONNECT_TIMEOUT || 12000);
    const EMAIL_SOCKET_TIMEOUT = Number(process.env.EMAIL_SOCKET_TIMEOUT || 15000);
    const EMAIL_USER = limparEnv(process.env.EMAIL_USER);
    const EMAIL_PASS = limparEnv(process.env.EMAIL_PASS);
    const EMAIL_FROM = limparEnv(process.env.EMAIL_FROM) || (EMAIL_USER ? `"Qualifica Vix" <${EMAIL_USER}>` : "");
    const IS_VERCEL = Boolean(process.env.VERCEL);
    const IS_PRODUCTION = process.env.NODE_ENV === "production" || IS_VERCEL;
    const DB_PROVIDER = process.env.DB_PROVIDER === 'local' && !IS_PRODUCTION ? 'local' : 'firebase';
    const demo = options.demo === true;
    // Relógio único das regras de negócio; os testes podem injetar options.now.
    const clock = () => (typeof options.now === 'function' ? options.now() : Date.now());
    if (demo && (IS_PRODUCTION || options.db?.provider !== 'demo')) {
        throw new Error('Demonstração requer banco isolado fora de produção.');
    }
    const EMAIL_CONFIGURADO = Boolean(!demo && EMAIL_USER && EMAIL_PASS && EMAIL_FROM);


    function responderErroBanco(res, erro) {
        console.error('[db]', erro.code || 'indisponível');
        return res.status(erro.status || 503).json({ error: 'Não foi possível carregar os dados. Tente novamente em alguns instantes.' });
    }

    const db = options.db || (DB_PROVIDER === 'local' ? createLocalDb() : createLazyFirebaseDb());

    app.use(require('./rate-limit').createRateLimit(db));
    // Portal de Gestão: equipe com e-mail e senha no banco, perfis e auditoria (server/gestao).
    const staff = createStaffAuth(db, { now: options.now, demo, secure: options.secure, enviarRedefinicao: async ({ email, nome, link }) => {
        const url = baseUrl + link;
        if (demo) { console.log(`[demonstração] Caixa de saída simulada · redefinição de senha para ${email}: http://${process.env.QUALIFICA_DEMO_HOST || '127.0.0.1:4173'}${link}`); return; }
        if (!EMAIL_CONFIGURADO) throw new Error('SMTP não configurado.');
        await mailer.sendMail({ from: EMAIL_FROM, to: email, subject: 'Redefinição de senha — Qualifica Vix', text: `Olá, ${nome}.\n\nRecebemos um pedido para criar uma nova senha de acesso ao Portal de Gestão do Qualifica Vix. Use o link abaixo em até 30 minutos:\n\n${url}\n\nSe você não fez o pedido, ignore esta mensagem; sua senha atual continua valendo.` });
    } });
    // Rotas administrativas antigas: mantidas por compatibilidade, somente para superadministradores.
    const exigirAuthAdmin = [staff.exigirEquipe, staff.can('legado.api')];
    app.use(staff.router);
    app.use(createGestaoRouter(db, staff, { now: options.now, demo }));
    app.use(createCertificadosRouter(db, staff, { now: options.now, demo, baseUrl: process.env.PUBLIC_BASE_URL }));
    app.use(createRelatoriosRouter(db, staff, { now: options.now, demo }));

    // Caminhos codificados ou com outra caixa (ex.: /%61dmin, /ADMIN) nunca chegam aos arquivos estáticos.
    app.use((req, res, next) => {
        let decodificado;
        try { decodificado = decodeURIComponent(req.path); } catch { return res.status(400).end(); }
        if (/^\/admin(?:\/|$)/i.test(decodificado) && !/^\/admin(?:\/|$)/i.test(req.path)) return res.status(404).end();
        next();
    });
    // Área administrativa: SPA pública (sem dados); todo conteúdo vem das APIs protegidas.
    const legado = { 'login.html': '/admin/entrar', 'menu.html': '/admin/turmas', 'inscritos.html': '/admin/inscricoes', 'interessados.html': '/admin/lista-de-espera', 'cursos.html': '/admin/turmas', 'relatorios.html': '/admin/relatorios', 'faq.html': '/admin/chatbot', 'indicadores.html': '/admin' };
    app.get(/^\/admin(?:\/.*)?$/i, (req, res, next) => {
        const arquivo = req.path.split('/').pop().toLowerCase();
        if (legado[arquivo]) return res.redirect(301, legado[arquivo]);
        if (/\.(?:js|css|png|webp|svg|ico|json|map)$/i.test(req.path)) return res.status(404).end();
        res.set('Cache-Control', 'no-store').set('X-Frame-Options', 'DENY').sendFile(path.join(__dirname, '..', 'dist', 'admin', 'index.html'), err => err && next());
    });

    // Servir frontend
    app.use(express.static(path.join(__dirname, "..", "dist"), { index: 'index.html' }));

    app.use((req, res, next) => {
        if (req.path.toLowerCase().startsWith('/api/cursos-public')) res.set('Cache-Control', 'no-store');
        else if (/^\/api\/(faq|configuracoes-public)(\/|$)/.test(req.path) || req.path.startsWith('/public/')) res.set('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');
        next();
    });
    app.use(require('./survey-certificate-router').createSurveyCertificateRouter(db, exigirAuthAdmin));
    function criarTransporterEmail(port, secure) {
        return nodemailer.createTransport({
            host: EMAIL_HOST,
            port,
            secure,
            auth: {
                user: EMAIL_USER,
                pass: EMAIL_PASS
            },
            connectionTimeout: EMAIL_CONNECT_TIMEOUT,
            socketTimeout: EMAIL_SOCKET_TIMEOUT,
            tls: {
                minVersion: "TLSv1.2"
            }
        });
    }

    const mailer = criarTransporterEmail(EMAIL_PORT, EMAIL_SECURE);

    app.get('/api/cep/:cep', async (req, res) => {
        if (!/^\d{8}$/.test(req.params.cep)) return res.status(400).json({ error: 'CEP inválido.' });
        try {
            const response = await fetch(`https://viacep.com.br/ws/${req.params.cep}/json/`, { signal: AbortSignal.timeout(8000) });
            if (!response.ok) throw new Error('ViaCEP indisponível');
            res.json(await response.json());
        } catch {
            // Sem acesso à consulta externa, a faixa oficial de CEP de Vitória (29000-000 a 29099-999) ainda identifica o município;
            // rua e bairro ficam para a pessoa informar. Fora dessa faixa, a consulta é necessária.
            const numero = Number(req.params.cep);
            if (numero >= 29000000 && numero <= 29099999) return res.json({ cep: req.params.cep.replace(/^(\d{5})(\d{3})$/, '$1-$2'), localidade: 'Vitória', uf: 'ES', logradouro: '', bairro: '', complemento: '', parcial: true });
            res.status(503).json({ error: 'Consulta de endereço temporariamente indisponível.' });
        }
    });

    if (db.readState && db.mutate) {
        app.get('/api/configuracoes-public', async (_req, res) => {
            try { const s = await db.readState(); res.json({ demonstracao: demo, limite_inscricoes_semestre: s.configuracoes[0]?.limite_inscricoes_semestre || 4 }); }
            catch { res.status(503).json({ error: 'Configuração indisponível.' }); }
        });
        app.use(createStateAdminRouter(db, exigirAuthAdmin, { now: options.now }));
        app.use(createInterestedRouter(db, exigirAuthAdmin));
        // Telemetria anônima do assistente (etapas da conversa), para a Central do chatbot.
        app.post('/api/chat/eventos', (req, res) => {
            const origin = req.get('origin');
            if (origin && origin !== `${req.protocol}://${req.get('host')}`) return res.status(403).end();
            // Eventos públicos são só de navegação; a conclusão é registrada pelo servidor após gravar a inscrição.
            if (req.body?.etapa !== 'concluido') registrarChat({ sessao: req.body?.sessao, etapa: req.body?.etapa, curso_id: Number(req.body?.curso_id) || undefined });
            res.status(204).end();
        });
        app.use(createCitizenRouter(db, {
            registrarEvento: registrarChat,
            sendCode: async (email, code) => {
                if (!EMAIL_CONFIGURADO) throw new Error('SMTP não configurado.');
                await mailer.sendMail({ from: EMAIL_FROM, to: email, subject: 'Seu código de acesso — Qualifica Vix', text: `Seu código de acesso ao Qualifica Vix é ${code}. Ele expira em 5 minutos. Se você não solicitou, ignore esta mensagem.` });
            },
            notifyEnrollment: async ({ enrollment }) => {
                if (!EMAIL_CONFIGURADO) return { email: 'nao_configurado' };
                await mailer.sendMail({ from: EMAIL_FROM, to: enrollment.email, subject: 'Pré-inscrição recebida — Qualifica Vix', text: `Sua pré-inscrição foi recebida. Protocolo QV-${String(enrollment.id).padStart(6, '0')}. A matrícula será confirmada somente após a instituição entrar em contato e validar as informações.` });
                return { email: 'enviado' };
            },
        }));
    }

    function registrarChat(evento) {
        if (!db.doc || !chatTelemetria.uuid(evento.sessao)) return;
        db.doc('chatbot').mutate(d => { chatTelemetria.registrarEvento(d, evento, clock()); }).catch(() => {});
    }
    const wrap = fn => async (req, res) => { try { await fn(req, res); } catch (e) { responderErroBanco(res, e); } };
    const availableCourses = state => createLocalDb(state, { demo }).getPublicCourses(clock()).filter(c => c.aceita_inscricoes);
    app.get('/public/:tipo', wrap(async (req, res) => {
        if (!['curso', 'categoria', 'local', 'modalidade', 'idade', 'turno'].includes(req.params.tipo)) return res.status(400).json({ error: 'Filtro inválido.' });
        const local = createLocalDb(await db.readState());
        const [rows] = local.query(`SELECT * FROM filtro_${req.params.tipo} ORDER BY id ASC`);
        res.json(req.params.tipo === 'modalidade' && req.query.categoria_id ? rows.filter(r => r.categoria_id === Number(req.query.categoria_id)) : rows);
    }));
    app.get('/api/estatisticas', wrap(async (_req, res) => {
        const state = await db.readState();
        const ano = localDay().slice(0, 4);
        const inscricoesAno = state.preInscricoes.filter(i => i.criado_em && localDay(i.criado_em).startsWith(ano) && i.status !== 'cancelado').length;
        res.json({ vagasHoje: availableCourses(state).reduce((sum, c) => sum + c.vagas_disponiveis, 0), ano: Number(ano), inscricoesAno });

    }));
    app.post('/chat', wrap(async (req, res) => {
        const message = req.body?.message ?? req.body?.mensagem;
        if (typeof message !== 'string' || !message.trim()) return res.status(400).json({ error: 'Digite uma mensagem.' });
        const state = await db.readState();
        const courses = availableCourses(state);
        if (demo) {
            const reply = chatReply(courses, message, state.faq);
            if (db.doc) db.doc('chatbot').mutate(d => { chatTelemetria.registrarMensagem(d, message, !reply.startsWith('Ainda não sei'), clock()); }).catch(() => {});
            return res.json({ reply, resposta: reply, fonte: 'regras' });
        }
        const { reply, fonte } = await aiChatReply({ courses, message,
            contexto: validateContexto(req.body.contexto),
            history: req.body.history, limit: state.configuracoes?.[0]?.limite_inscricoes_semestre || 4,
            fallback: (cursos, mensagem) => chatReply(cursos, mensagem, state.faq) }, options.aiChat);
        if (db.doc) db.doc('chatbot').mutate(d => { chatTelemetria.registrarMensagem(d, message, !String(reply).startsWith('Ainda não sei'), clock()); }).catch(() => {});
        res.json({ reply, resposta: reply, fonte });
    }));
    app.get('*', (req, res, next) => {
        if (/^\/(api|public|admin|certificado|cursos|cursos-detalhes|inscritos|chat)(\/|$)/.test(req.path)) return next();
        res.sendFile(path.join(__dirname, '..', 'dist', 'index.html'));
    });
    return app;
}
const normalizeText = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// The chat widget turns the first "/pre-inscricao/<id>" in a reply into an enrollment button.
function chatReply(courses, message, faqs = []) {
    courses = courses.filter(c => c.aceita_inscricoes !== false && Number(c.vagas_disponiveis) > 0);
    const text = normalizeText(message);
    const has = words => words.some(w => text.includes(w));
    const vagas = c => Number(c.vagas_disponiveis || 0);
    const line = c => `• ${c.nome} — ${c.local || 'local a definir'} — ${vagas(c) > 0 ? `${vagas(c)} vagas livres` : 'lista de espera'}\n  Inscrição: /pre-inscricao/${c.id}`;
    const detail = c => `${c.nome}\nLocal: ${c.local || 'a definir'}\nSituação: ${c.situacao_label || 'Inscrições abertas'}\nVagas: ${vagas(c) > 0 ? `${vagas(c)} livres de ${c.vagas_totais ?? c.vagas}` : 'lista de espera'}\n\nPara se inscrever: /pre-inscricao/${c.id}`;
    const none = 'No momento não há cursos com inscrições abertas. Consulte o catálogo novamente em outro momento.';
    const sugestoes = 'Posso ajudar com os cursos com inscrições abertas, vagas, locais das aulas, quem pode participar ou como fazer a inscrição.';
    if (!text) return `Olá! Eu sou o Vitoruga, assistente do Qualifica Vix. ${sugestoes}`;
    // Conversa: saudação, pedido de ajuda e agradecimento (respostas fixas, sem inventar dados de turmas).
    const saudacao = /^(oi+|ola|opa|eai|e ai|hey|bom dia|boa tarde|boa noite|tudo bem|tudo bom|salve)\b/.exec(text);
    if (saudacao && text.split(/\s+/).length <= 5) {
        const cumprimento = { 'bom dia': 'Bom dia', 'boa tarde': 'Boa tarde', 'boa noite': 'Boa noite' }[saudacao[1]] || 'Olá';
        return `${cumprimento}! Eu sou o Vitoruga, assistente do Qualifica Vix. Os cursos são gratuitos e para quem mora ou trabalha em Vitória (ES).${courses.length ? ` Hoje há ${courses.length} ${courses.length === 1 ? 'curso com inscrições abertas' : 'cursos com inscrições abertas'}.` : ''} ${sugestoes}`;
    }
    if (has(['obrigad', 'valeu', 'agradec'])) return 'Por nada! Se precisar, é só chamar. Para se inscrever, escolha um curso e toque em "Inscrever-se".';
    if (has(['ajuda', 'ajudar', 'como funciona', 'nao sei', 'duvida', 'socorro', 'o que voce faz'])) {
        return `Claro! A inscrição é simples:\n1. Escolha um curso com inscrições abertas.\n2. Converse comigo no assistente de inscrição: confiro se você mora ou trabalha em Vitória e registro seus dados.\n3. Você recebe um número de protocolo e a equipe entra em contato para confirmar a matrícula.\n\n${courses.length ? `Cursos abertos agora:\n\n${courses.slice(0, 4).map(line).join('\n\n')}${courses.length > 4 ? '\n\nDiga "lista de cursos" para ver todos.' : ''}` : none}`;
    }
    if (has(['quem pode', 'posso fazer', 'posso me inscrever', 'requisito', 'moro em', 'moro na', 'vila velha', 'serra', 'cariacica', 'viana', 'guarapari', 'outra cidade', 'fora de vitoria'])) {
        return 'Os cursos do Qualifica Vix são para quem mora ou trabalha no município de Vitória (ES). Se você mora em outra cidade, mas trabalha em Vitória, também pode se inscrever. Cada curso informa as datas, o local e eventuais requisitos.';
    }
    if (has(['gratuit', 'gratis', 'pago', 'pagar', 'preco', 'valor', 'custa', 'mensalidade', 'taxa'])) return 'Os cursos do Qualifica Vix são gratuitos e oferecidos pela Prefeitura de Vitória.';
    // Perguntas frequentes cadastradas pela equipe no Portal de Gestão (conteúdo oficial).
    const palavras = text.split(/[^a-z0-9]+/).filter(w => w.length >= 4);
    const faq = (Array.isArray(faqs) ? faqs : []).map(f => ({ f, nota: palavras.filter(w => normalizeText(f.pergunta).includes(w)).length })).sort((a, b) => b.nota - a.nota)[0];
    if (faq && faq.nota >= 2) return faq.f.resposta;
    if (!courses.length) return none;
    const byId = text.match(/(?:curso|id)\s*(\d+)/);
    if (byId) {
        const course = courses.find(c => c.id === Number(byId[1]));
        return course ? detail(course) : 'Não encontrei esse curso. Diga "lista de cursos" para ver os disponíveis.';
    }
    const words = text.split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !['curso', 'cursos', 'quero', 'fazer', 'sobre', 'vagas', 'inscrever', 'inscricao'].includes(w));
    const matches = courses.filter(c => words.some(w => normalizeText(`${c.nome} ${c.categoria || ''}`).includes(w)));
    if (matches.length === 1) return detail(matches[0]);
    if (matches.length > 1) return `Encontrei estes cursos:\n\n${matches.map(line).join('\n\n')}`;
    if (has(['inscri', 'matricul', 'inscrever'])) return `Escolha um curso e toque no link para fazer a pré-inscrição:\n\n${courses.map(line).join('\n\n')}`;
    if (has(['vaga', 'disponive'])) {
        const open = courses.filter(c => vagas(c) > 0);
        return `Temos ${open.reduce((n, c) => n + vagas(c), 0)} vagas livres em ${open.length} curso(s).${open.length ? `\n\n${open.map(line).join('\n\n')}` : ''}`;
    }
    if (has(['onde', 'local', 'endereco', 'bairro'])) return `Locais das turmas:\n\n${[...new Set(courses.map(c => c.local || 'A definir'))].map(l => `• ${l}`).join('\n')}`;
    if (has(['curso', 'lista', 'catalogo', 'opcoes'])) return `Cursos com inscrições:\n\n${courses.map(line).join('\n\n')}`;
    return `Ainda não sei responder isso. ${sugestoes} Você também pode perguntar pelo nome da área, como "informática" ou "cozinha".`;
}

if (require.main === module) createApp().then(app => app.listen(SERVER_PORT));
module.exports = createApp;
module.exports.chatReply = chatReply;
