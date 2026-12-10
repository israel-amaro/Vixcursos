const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const config = require('../vercel.json');
const { adminFixture, createLocalDb, equipar, cookie, disableNotifications } = require('./helpers/admin-fixture');

test('Vercel: área de gestão é SPA, páginas antigas redirecionam e APIs não caem no fallback React', () => {
    const match = (route, path) => new RegExp(`^(?:${route.source.replace('/:path*', '(?:/.*)?').replace('(.*)', '.*')})$`).test(path);
    assert.equal(config.redirects.find(r => r.source === '/admin/login.html').destination, '/admin/entrar');
    assert.equal(config.redirects.find(r => r.source === '/admin/inscritos.html').destination, '/admin/inscricoes');
    for (const path of ['/api/gestao/eu', '/api/admin/stats', '/public/categoria', '/cursos', '/cursos/esgotar/1', '/inscritos/1', '/inscricao', '/chat', '/certificado/1']) {
        assert.equal(config.rewrites.find(route => match(route, path)).destination, '/api/index.js', path);
    }
    for (const path of ['/admin', '/admin/turmas/3', '/admin/entrar']) assert.equal(config.rewrites.find(route => match(route, path)).destination, '/admin/index.html', path);
    for (const path of ['/', '/pre-inscricao/1', '/validar/QV-ABCD-EFGH']) assert.equal(config.rewrites.find(route => match(route, path)).destination, '/index.html', path);
});

test('Admin: páginas antigas redirecionam, a SPA não expõe dados e as APIs exigem sessão e permissão', async () => {
    disableNotifications();
    const db = createLocalDb(adminFixture());
    const app = await require('../server/server')({ db });
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const get = (path, cookieHeader) => fetch(base + path, { redirect: 'manual', headers: { Accept: 'application/json', ...(cookieHeader ? { Cookie: cookieHeader } : {}) } });
    try {
        for (const [antiga, nova] of [['/admin/login.html', '/admin/entrar'], ['/admin/menu.html', '/admin/turmas'], ['/Admin/INSCRITOS.html', '/admin/inscricoes'], ['/admin/faq.html', '/admin/chatbot']]) {
            const res = await get(antiga);
            assert.equal(res.status, 301, antiga);
            assert.equal(res.headers.get('location'), nova, antiga);
        }
        // Scripts antigos não são mais servidos (nem com caminho codificado).
        for (const path of ['/admin/adminjs/inscritos.js', '/%61dmin/adminjs/inscritos.js']) assert.notEqual((await get(path)).status, 200, path);
        for (const path of ['/cursos', '/inscritos/1', '/api/interessados', '/api/gestao/painel', '/api/gestao/inscricoes', '/api/admin/stats']) assert.equal((await get(path)).status, 401, path);
        await equipar(db, 'gestor');
        assert.equal((await get('/api/gestao/painel', cookie)).status, 200);
        assert.equal((await get('/api/admin/stats', cookie)).status, 403, 'rota antiga exige superadministrador');
        await equipar(db, 'superadmin');
        for (const path of ['/cursos', '/inscritos/1', '/api/interessados', '/public/categoria', '/api/admin/stats']) {
            const res = await get(path, cookie);
            assert.equal(res.status, 200, path);
            assert.match(res.headers.get('content-type'), /application\/json/, path);
        }
    } finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    }
});
