// Fluxo integrado da demonstração: banco SQLite isolado em pasta temporária, servidor demo,
// inscrição pelo chat no navegador real, protocolo do banco e reflexo nos indicadores da gestão.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDemoStore } = require('../server/demo-store');
const { createDemoState, createDemoDocs } = require('../server/demo-seed');
const { demoApp, definirSenhasDemo } = require('../scripts/demo');

async function launch() {
    const { chromium } = require('@playwright/test');
    try { return await chromium.launch(); } catch { return chromium.launch({ channel: 'chrome' }); }
}

async function withDemo(run) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'qv-demo-'));
    const db = openDemoStore({ directory, initialize: true });
    const server = (await demoApp(db)).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    try { await run({ db, base: `http://127.0.0.1:${server.address().port}` }); }
    finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

test('Seed demonstrativo é idempotente, coerente e preserva vagas abertas', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'qv-seed-'));
    const db = openDemoStore({ directory, initialize: true });
    try {
        assert.equal(db.seed(createDemoState), true);
        assert.equal(db.seed(createDemoState), false, 'segunda execução não deve reescrever');
        return db.readState().then(state => {
            const { createLocalDb } = require('../server/local-db');
            const courses = createLocalDb(state, { demo: true }).getPublicCourses();
            const by = s => courses.filter(c => c.situacao === s).length;
            assert.ok(by('aberto') >= 10); assert.ok(by('inscricoes_futuras') >= 2); assert.ok(by('esgotado') >= 1); assert.equal(by('cancelado'), 1);
            assert.ok(courses.filter(c => c.aceita_inscricoes).every(c => c.vagas_disponiveis >= 1));
            assert.ok(state.usuarios.length >= 500 && state.cursos.length >= 40 && state.preInscricoes.length >= 750, 'volume da demonstração');
            const ids = state.preInscricoes.map(i => i.id); assert.equal(new Set(ids).size, ids.length);
            assert.ok(state.preInscricoes.every(i => state.cursos.some(c => c.id === i.curso_id) && state.usuarios.some(u => u.id === i.usuario_id)));
            assert.ok(state.usuarios.every(u => u.vinculo === 'morador' ? u.municipio === 'Vitória' : u.trabalha_vitoria === 'sim'));
            assert.ok(state.usuarios.every(u => /@example\.com$/.test(u.email)));
            for (const c of state.cursos) assert.ok(c.data_abertura_inscricao < c.data_encerramento_inscricao && c.data_inicio <= c.data_termino, c.nome);
        });
    } finally { setTimeout(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); }, 50); }
});

test('Chat: inscrição completa, persistência após reload, recusa de inelegível e reflexo na gestão', { timeout: 90000 }, async () => {
    await withDemo(async ({ db, base }) => {
        db.seed(() => createDemoState(), false, s => createDemoDocs(s));
        const contas = await definirSenhasDemo(db);
        const before = (await db.readState()).preInscricoes.length;
        const vagasAntes = (await (await fetch(base + '/api/cursos-public/1')).json()).vagas_disponiveis;
        const browser = await launch();
        try {
            const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
            const errors = []; page.on('pageerror', e => errors.push(e.message));
            await page.goto(base + '/');
            // Regra de elegibilidade na primeira dobra, sem rolar.
            const hero = page.locator('.course-hero-description');
            await hero.waitFor();
            assert.match(await hero.textContent(), /exclusiva para quem mora ou trabalha em Vitória \(ES\)/);
            assert.ok((await hero.boundingBox()).y + 40 < 844, 'regra visível sem rolagem');
            await page.locator('#buscar-curso, input[type=search]').first().fill('cozinha');
            await page.getByRole('button', { name: /Cozinha básica e boas práticas$/ }).first().click();
            await page.waitForURL(/\/pre-inscricao\/1$/);

            // Inelegível: termina sem pedir dados.
            await page.getByRole('button', { name: 'Nenhum dos dois' }).click();
            await page.getByText('a inscrição termina aqui').waitFor();
            assert.equal(await page.getByLabel('Nome fictício').count(), 0);
            await page.getByRole('button', { name: 'Corrigir meu vínculo' }).click();

            // Linguagem natural com erro de digitação.
            await page.getByLabel('Ou escreva seu vínculo').fill('eu trablaho em vitoria');
            await page.getByRole('button', { name: 'Enviar resposta' }).click();
            await page.getByRole('button', { name: 'Trocar de turma' }).waitFor();
            await page.getByRole('button', { name: 'Trocar de turma' }).click();
            await page.getByRole('button', { name: /Cozinha básica e boas práticas/ }).click();
            await page.getByRole('button', { name: 'Escolher esta turma' }).click();
            await page.getByLabel('Nome fictício').fill('Pessoa Demonstração E2E');
            await page.getByRole('button', { name: 'Enviar resposta' }).click();
            await page.reload();
            await page.getByLabel('E-mail fictício').waitFor(); // conversa retomada após reload
            await page.getByLabel('E-mail fictício').fill('e2e@example.com');
            await page.getByRole('button', { name: 'Enviar resposta' }).click();
            await page.getByRole('button', { name: /Confirmar inscrição/ }).dblclick();
            const protocolo = await page.locator('.qv-protocolo strong').textContent({ timeout: 15000 });
            assert.match(protocolo, /^QV-\d{6}$/);
            assert.deepEqual(errors, []);

            const state = await db.readState();
            assert.equal(state.preInscricoes.length, before + 1, 'clique duplo grava uma única inscrição');
            const saved = state.preInscricoes.at(-1);
            assert.equal(`QV-${String(saved.id).padStart(6, '0')}`, protocolo);
            assert.deepEqual([saved.curso_id, saved.email, saved.vinculo], [1, 'e2e@example.com', 'trabalhador']);
            assert.equal((await (await fetch(base + '/api/cursos-public/1')).json()).vagas_disponiveis, vagasAntes - 1);

            // Gestão: sem sessão é recusado; com e-mail e senha da equipe fictícia, painel e relatórios reconciliam com o banco.
            assert.equal((await fetch(base + '/api/gestao/painel')).status, 401);
            const gestora = contas.find(c => c.email === 'gestora@example.com');
            const login = await fetch(base + '/api/gestao/sessao', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-QV-Gestao': '1', Origin: base }, body: JSON.stringify({ email: gestora.email, senha: gestora.senha }) });
            assert.equal(login.status, 200);
            const cookie = login.headers.get('set-cookie').split(';')[0];
            const get = async rota => (await fetch(base + rota, { headers: { Cookie: cookie } })).json();
            const turma = (await get('/api/gestao/turmas/1')).turma;
            assert.equal(turma.total_inscricoes, state.preInscricoes.filter(i => i.curso_id === 1).length);
            assert.equal(turma.livres, vagasAntes - 1);
            const painel = await get('/api/gestao/painel');
            assert.equal(painel.totais.inscricoes, state.preInscricoes.length);
            assert.equal(painel.totais.pessoas, new Set(state.preInscricoes.map(i => i.usuario_id)).size);
            const nova = await get('/api/gestao/inscricoes?q=' + protocolo);
            assert.equal(nova.total, 1); assert.equal(nova.linhas[0].situacao, 'pendente_validacao');
            const csv = await (await fetch(base + '/api/gestao/relatorios/inscricoes?formato=csv', { headers: { Cookie: cookie } })).text();
            assert.match(csv, /Cozinha básica e boas práticas/); assert.doesNotMatch(csv, /@example\.com/);
            const chat = await get('/api/gestao/chatbot');
            assert.ok(chat.totais.concluidos >= 1, 'atendimento concluído aparece na central do chatbot');
        } finally { await browser.close(); }
    });
});
