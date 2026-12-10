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

test('Vitoruga: inscrição interativa completa, recusa sem vínculo com Vitória e reflexo na gestão', { timeout: 150000 }, async () => {
    await withDemo(async ({ db, base }) => {
        db.seed(() => createDemoState(), false, s => createDemoDocs(s));
        const contas = await definirSenhasDemo(db);
        const before = (await db.readState()).preInscricoes.length;
        const vagasAntes = (await (await fetch(base + '/api/cursos-public/1')).json()).vagas_disponiveis;
        const browser = await launch();
        try {
            const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
            const errors = []; page.on('pageerror', e => errors.push(e.message));
            // CEP determinístico (sem depender da consulta externa): Praia do Canto, Vitória; ou Serra, fora de Vitória.
            await page.route('**/api/cep/*', route => route.fulfill({ json: route.request().url().endsWith('29160000')
                ? { cep: '29160-000', localidade: 'Serra', uf: 'ES', logradouro: 'Avenida de teste', bairro: 'Laranjeiras' }
                : { cep: '29055-450', localidade: 'Vitória', uf: 'ES', logradouro: 'Rua de teste', bairro: 'Praia do Canto' } }));
            await page.goto(base + '/');
            const hero = page.locator('.course-hero-description');
            await hero.waitFor();
            assert.match(await hero.textContent(), /exclusiva para quem mora ou trabalha em Vitória \(ES\)/);
            assert.ok((await hero.boundingBox()).y + 40 < 844, 'regra visível sem rolagem');
            await page.locator('#buscar-curso, input[type=search]').first().fill('cozinha');
            await page.getByRole('button', { name: /Cozinha básica e boas práticas$/ }).first().click();
            await page.waitForURL(/\/pre-inscricao\/1$/);
            await page.getByText(/exclusivos para quem mora ou trabalha em Vitória/).first().waitFor();

            const resposta = page.getByRole('textbox', { name: 'Sua resposta', exact: true });
            const responder = async (campo, valor) => {
                await assertHabilitado(campo);
                const antes = await page.locator('.registration-shell .self-end').count();
                await campo.fill(valor); await campo.press('Enter');
                await page.waitForFunction(n => document.querySelectorAll('.registration-shell .self-end').length > n, antes);
            };
            const assertHabilitado = async campo => { await campo.waitFor(); await page.waitForFunction(el => !el.disabled, await campo.elementHandle()); };
            const escolher = async nome => { const b = page.getByRole('button', { name: nome, exact: true }); await b.waitFor(); await b.click(); };

            await responder(page.getByRole('textbox', { name: 'CPF', exact: true }), '52998224725');
            await responder(page.getByRole('textbox', { name: 'CEP de residência' }), '29055450');
            await page.getByText(/Praia do Canto/).first().waitFor();
            for (const valor of ['120', 'Mariana Lopes Andrade', '1234567', 'mariana.andrade@gmail.com', 'mariana.andrade@gmail.com', '27999887766']) await responder(resposta, valor);
            await escolher('Pular');
            await responder(resposta, '15/04/1995');
            await escolher('Feminino'); await escolher('Parda'); await escolher('Ensino Médio Completo');
            await escolher('Conseguir emprego'); await escolher('Confirmar (Somente 1)');
            await escolher('Não'); await escolher('Não autorizo');
            for (const caixa of await page.locator('input[type=checkbox]').all()) await caixa.check();
            const finalizar = page.getByRole('button', { name: /Finalizar Pré-Inscrição/i });
            await finalizar.dblclick();
            const comprovante = page.getByText(/Seu número de protocolo é:/);
            await comprovante.waitFor({ timeout: 20000 });
            const protocolo = (await comprovante.textContent()).match(/QV-\d{6}/)[0];
            assert.deepEqual(errors, []);

            const state = await db.readState();
            assert.equal(state.preInscricoes.length, before + 1, 'clique duplo grava uma única inscrição');
            const saved = state.preInscricoes.at(-1);
            assert.equal(`QV-${String(saved.id).padStart(6, '0')}`, protocolo);
            assert.deepEqual([saved.curso_id, saved.vinculo, saved.origem, saved.bairro], [1, 'morador', 'chatbot', 'Praia do Canto']);
            assert.equal((await (await fetch(base + '/api/cursos-public/1')).json()).vagas_disponiveis, vagasAntes - 1);

            // Sem vínculo com Vitória: mora na Serra e não trabalha em Vitória, a inscrição termina sem gravar nada.
            const outra = await browser.newPage({ viewport: { width: 390, height: 844 } });
            await outra.route('**/api/cep/*', route => route.fulfill({ json: { cep: '29160-000', localidade: 'Serra', uf: 'ES', logradouro: 'Avenida de teste', bairro: 'Laranjeiras' } }));
            await outra.goto(base + '/pre-inscricao/1');
            const cpf2 = outra.getByRole('textbox', { name: 'CPF', exact: true });
            await cpf2.waitFor(); await outra.waitForFunction(el => !el.disabled, await cpf2.elementHandle());
            await cpf2.fill('11144477735'); await cpf2.press('Enter');
            const cep2 = outra.getByRole('textbox', { name: 'CEP de residência' });
            await cep2.waitFor(); await outra.waitForFunction(el => !el.disabled, await cep2.elementHandle());
            await cep2.fill('29160000'); await cep2.press('Enter');
            await outra.getByRole('button', { name: 'Não trabalho em Vitória' }).click();
            await outra.getByText(/moram ou trabalham em Vitória/).last().waitFor();
            assert.equal((await db.readState()).preInscricoes.length, before + 1, 'sem vínculo, nenhuma inscrição é gravada');

            // Gestão: sem sessão é recusado; com e-mail e senha da equipe, painel e relatórios reconciliam com o banco.
            assert.equal((await fetch(base + '/api/gestao/painel')).status, 401);
            const gestora = contas.find(c => c.email === 'gestora@example.com');
            const login = await fetch(base + '/api/gestao/sessao', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-QV-Gestao': '1', Origin: base }, body: JSON.stringify({ email: gestora.email, senha: gestora.senha }) });
            assert.equal(login.status, 200);
            const cookie = login.headers.get('set-cookie').split(';')[0];
            const get = async rota => (await fetch(base + rota, { headers: { Cookie: cookie } })).json();
            const turma = (await get('/api/gestao/turmas/1')).turma;
            assert.equal(turma.livres, vagasAntes - 1);
            const painel = await get('/api/gestao/painel');
            assert.equal(painel.totais.inscricoes, state.preInscricoes.length);
            const nova = await get('/api/gestao/inscricoes?q=' + protocolo);
            assert.equal(nova.total, 1); assert.equal(nova.linhas[0].situacao, 'pendente_validacao'); assert.equal(nova.linhas[0].vinculo, 'morador');
            const csv = await (await fetch(base + '/api/gestao/relatorios/inscricoes?formato=csv', { headers: { Cookie: cookie } })).text();
            assert.match(csv, /Cozinha básica e boas práticas/); assert.doesNotMatch(csv, /@gmail\.com|@example\.com/);
            const chat = await get('/api/gestao/chatbot');
            assert.ok(chat.desfechos.find(d => d.id === 'inelegivel').total >= 1, 'atendimento sem vínculo aparece na central do chatbot');
        } finally { await browser.close(); }
    });
});
