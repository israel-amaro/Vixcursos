const path = require('node:path');
const fs = require('node:fs');
const { openDemoStore, requireLocalEnvironment } = require('../server/demo-store');
const { createDemoState } = require('../server/demo-seed');
const { issueAccess, createDemoAuth } = require('../server/demo-auth');
const { indicators, indicatorsCsv } = require('../server/demo-indicators');

async function demoApp(db) {
    requireLocalEnvironment();
    if (db.provider !== 'demo') throw new Error('O servidor demonstrativo exige seu banco local identificado.');
    process.env.QUALIFICA_DEMO_LOCAL = '1';
    for (const name of ['EMAIL_USER', 'EMAIL_PASS', 'EMAIL_FROM', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'GROQ_API_KEY', 'CERT_LINK_SECRET']) process.env[name] = '';
    const express = require('express');
    const { createAdminAuth } = require('../server/admin-auth');
    const demoAuth = createDemoAuth(db);
    const auth = createAdminAuth(demoAuth.options);
    const app = express();
    app.disable('x-powered-by');
    app.use((req, res, next) => {
        if (!['127.0.0.1', 'localhost'].includes(req.hostname)) return res.sendStatus(403);
        if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('origin') && req.get('origin') !== 'http://' + req.get('host')) return res.sendStatus(403);
        res.set('X-Content-Type-Options', 'nosniff');
        res.set('Referrer-Policy', 'no-referrer');
        res.set('X-Frame-Options', 'DENY');
        if (req.path.startsWith('/api/') || req.path.startsWith('/admin')) res.set('Cache-Control', 'no-store');
        next();
    });
    app.get('/api/ambiente', (_req, res) => res.json({ demo: true }));
    app.post('/api/admin/logout', (req, _res, next) => { demoAuth.revoke(req); next(); });
    app.use('/api/pre-inscricoes', (_req, res) => res.status(403).json({ error: 'Este serviço está desativado na demonstração.' }));
    app.get(['/api/admin/demo/indicadores', '/api/admin/demo/indicadores.csv'], auth.requireAuth, async (req, res) => {
        try {
            const report = indicators(await db.readState(), req.query);
            if (req.path.endsWith('.csv')) return res.attachment('qualifica-vix-demonstracao.csv').type('text/csv; charset=utf-8').send(indicatorsCsv(report));
            res.json(report);
        } catch (error) { res.status(error.status || 503).json({ error: error.status === 400 ? error.message : 'Indicadores indisponíveis. Tente novamente.' }); }
    });
    app.use(await require('../server/server')({ db, adminAuth: demoAuth.options, demo: true, aiChat: { env: {} } }));
    return app;
}

async function main(argv) {
    const [command, flag] = argv;
    if (!['seed', 'acesso', 'start'].includes(command) || (flag && (command !== 'seed' || flag !== '--restaurar')) || argv.length > 2) throw new Error('Use demo:seed, demo:acesso ou demo:start.');
    const db = openDemoStore({ initialize: command === 'seed' });
    try {
        if (command === 'seed') {
            const written = db.seed(createDemoState, flag === '--restaurar');
            console.log(written ? 'Cenário demonstrativo preparado.' : 'Cenário existente preservado. Para recompor datas e dados fictícios, use npm run demo:seed -- --restaurar.');
            return;
        }
        await db.readState();
        if (command === 'acesso') {
            console.log('Código de acesso à gestão local. Uso único, expira em 5 minutos.\n' + issueAccess(db));
            return;
        }
        if (!fs.existsSync(path.resolve(__dirname, '../dist/index.html'))) throw new Error('Execute npm run build antes de iniciar a demonstração.');
        const port = Number(process.env.QUALIFICA_DEMO_PORT || 4173);
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Porta local inválida.');
        const app = await demoApp(db);
        const server = app.listen(port, '127.0.0.1');
        await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
        console.log('Qualifica Vix em http://127.0.0.1:' + port + ' · solicite um código de gestão com npm run demo:acesso.');
        await new Promise(resolve => {
            server.once('close', resolve);
            for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
        });
    } finally { db.close(); }
}

if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { demoApp };
