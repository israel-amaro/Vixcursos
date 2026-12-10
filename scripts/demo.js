const path = require('node:path');
const fs = require('node:fs');
const { openDemoStore, requireLocalEnvironment } = require('../server/demo-store');
const { createDemoState, createDemoDocs } = require('../server/demo-seed');
const { hashSenha, senhaTemporaria } = require('../server/gestao/senhas');
const { PERFIS } = require('../server/gestao/perfis');

async function demoApp(db, options = {}) {
    requireLocalEnvironment();
    if (db.provider !== 'demo') throw new Error('O servidor demonstrativo exige seu banco local identificado.');
    process.env.QUALIFICA_DEMO_LOCAL = '1';
    for (const name of ['EMAIL_USER', 'EMAIL_PASS', 'EMAIL_FROM', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'GROQ_API_KEY', 'CERT_LINK_SECRET']) process.env[name] = '';
    const express = require('express');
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
    app.use('/api/pre-inscricoes', (_req, res) => res.status(403).json({ error: 'Este serviço está desativado na demonstração.' }));
    app.use(await require('../server/server')({ db, demo: true, aiChat: { env: {} }, now: options.now }));
    return app;
}

// Gera senhas novas e aleatórias para as contas fictícias da equipe (nunca versionadas) e devolve a lista para exibição local.
async function definirSenhasDemo(db) {
    const doc = await db.doc('seguranca').read();
    const contas = (doc.equipe || []).filter(u => u.demonstrativo);
    const novas = await Promise.all(contas.map(async u => ({ id: u.id, senha: senhaTemporaria(), hash: null })));
    for (const n of novas) n.hash = await hashSenha(n.senha);
    await db.doc('seguranca').mutate(d => {
        for (const n of novas) { const u = d.equipe.find(x => x.id === n.id); Object.assign(u, { senha: n.hash, falhas: 0, bloqueado_ate: null }); }
        d.sessoes = [];
    });
    return contas.map(u => ({ nome: u.nome, email: u.email, perfil: PERFIS[u.perfil].nome, ativo: u.ativo !== false, senha: novas.find(n => n.id === u.id).senha }));
}
function imprimirCredenciais(contas) {
    console.log('\nContas fictícias da equipe (senhas novas a cada execução; não compartilhe fora da apresentação):\n');
    for (const c of contas) console.log(`  ${c.perfil.padEnd(22)} ${c.email.padEnd(26)} ${c.senha}${c.ativo ? '' : '   (conta desativada: demonstra o bloqueio)'}`);
    console.log('\nEntrada: http://127.0.0.1:' + (process.env.QUALIFICA_DEMO_PORT || 4173) + '/admin\n');
}

async function main(argv) {
    const [command, flag] = argv;
    if (!['seed', 'acesso', 'start'].includes(command) || (flag && (command !== 'seed' || flag !== '--restaurar')) || argv.length > 2) throw new Error('Use demo:seed, demo:acesso ou demo:start.');
    const db = openDemoStore({ initialize: command === 'seed' });
    try {
        if (command === 'seed') {
            const written = db.seed(() => createDemoState(), flag === '--restaurar', state => createDemoDocs(state));
            if (!written) { console.log('Cenário existente preservado. Para recompor datas e dados fictícios, use npm run demo:seed -- --restaurar.'); return; }
            const s = await db.readState();
            console.log(`Cenário demonstrativo preparado: ${s.usuarios.length} cidadãos, ${s.catalogo.length} cursos, ${s.cursos.length} turmas, ${s.preInscricoes.length} inscrições, ${s.chamadas.length} chamadas, ${s.certificados.length} certificados.`);
            imprimirCredenciais(await definirSenhasDemo(db));
            return;
        }
        await db.readState();
        if (command === 'acesso') { imprimirCredenciais(await definirSenhasDemo(db)); return; }
        if (!fs.existsSync(path.resolve(__dirname, '../dist/index.html'))) throw new Error('Execute npm run build antes de iniciar a demonstração.');
        const port = Number(process.env.QUALIFICA_DEMO_PORT || 4173);
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Porta local inválida.');
        process.env.QUALIFICA_DEMO_HOST = '127.0.0.1:' + port;
        const app = await demoApp(db);
        const server = app.listen(port, '127.0.0.1');
        await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
        console.log('Qualifica Vix em http://127.0.0.1:' + port + ' · Portal de Gestão em /admin · senhas da equipe fictícia: npm run demo:acesso.');
        await new Promise(resolve => {
            server.once('close', resolve);
            for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
        });
    } finally { db.close(); }
}

if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { demoApp, definirSenhasDemo };
