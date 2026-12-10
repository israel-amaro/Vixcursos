const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createLocalDb } = require('./local-db');

const DEMO_DIRECTORY = path.resolve(__dirname, '../.qualifica-demo');
const SIGNATURE = 0x51564431;

function requireLocalEnvironment() {
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL || process.env.K_SERVICE || process.env.AWS_LAMBDA_FUNCTION_NAME) {
        throw new Error('A demonstração só pode ser executada localmente, fora de produção.');
    }
}

// Only this module chooses the fixed local filename. Tests supply a temporary directory.
function openDemoStore({ directory = DEMO_DIRECTORY, initialize = false } = {}) {
    requireLocalEnvironment();
    if (initialize) fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const file = path.join(directory, 'cenario.sqlite');
    if (!fs.existsSync(directory) || fs.lstatSync(directory).isSymbolicLink()) throw new Error('Prepare o diretório local com npm run demo:seed.');
    let created = false;
    if (!fs.existsSync(file)) {
        if (!initialize) throw new Error('Prepare o cenário com npm run demo:seed.');
        fs.closeSync(fs.openSync(file, 'wx', 0o600));
        created = true;
    }
    if (!fs.lstatSync(file).isFile()) throw new Error('Arquivo de demonstração inválido.');
    const sql = new DatabaseSync(file);
    try {
        sql.exec('PRAGMA busy_timeout=5000');
        if (created) sql.exec('BEGIN IMMEDIATE; PRAGMA application_id=' + SIGNATURE + '; CREATE TABLE cenario (id INTEGER PRIMARY KEY CHECK (id = 1), estado TEXT NOT NULL); CREATE TABLE acesso (id INTEGER PRIMARY KEY CHECK (id = 1), resumo TEXT NOT NULL, expira INTEGER NOT NULL); COMMIT');
        if (sql.prepare('PRAGMA application_id').get().application_id !== SIGNATURE) throw new Error('Arquivo sem identificação Qualifica Vix Demo. Operação interrompida.');
        // Migração aditiva (Fase 2): documentos separados e trilha de auditoria somente de acréscimo.
        sql.exec('CREATE TABLE IF NOT EXISTS documento (nome TEXT PRIMARY KEY, estado TEXT NOT NULL); CREATE TABLE IF NOT EXISTS auditoria (id INTEGER PRIMARY KEY AUTOINCREMENT, em TEXT NOT NULL, dados TEXT NOT NULL)');
        // Migração aditiva (Fase 2): documentos separados e trilha de auditoria somente de acréscimo.
        sql.exec('CREATE TABLE IF NOT EXISTS documento (nome TEXT PRIMARY KEY, estado TEXT NOT NULL); CREATE TABLE IF NOT EXISTS auditoria (id INTEGER PRIMARY KEY AUTOINCREMENT, em TEXT NOT NULL, dados TEXT NOT NULL)');
    } catch (error) { sql.close(); throw error; }
    const read = sql.prepare('SELECT estado FROM cenario WHERE id = 1');
    const write = sql.prepare('INSERT INTO cenario VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET estado=excluded.estado');
    const readState = () => {
        const row = read.get();
        if (!row) throw new Error('Prepare o cenário com npm run demo:seed.');
        return JSON.parse(row.estado);
    };
    const transaction = operation => {
        sql.exec('BEGIN IMMEDIATE');
        try {
            const result = operation();
            sql.exec('COMMIT');
            return result;
        } catch (error) {
            sql.exec('ROLLBACK');
            throw error;
        }
    };
    const readDoc = sql.prepare('SELECT estado FROM documento WHERE nome = ?');
    const writeDoc = sql.prepare('INSERT INTO documento VALUES(?, ?) ON CONFLICT(nome) DO UPDATE SET estado=excluded.estado');
    const appendAudit = sql.prepare('INSERT INTO auditoria (em, dados) VALUES (?, ?)');
    const docValue = name => JSON.parse(readDoc.get(name)?.estado || '{}');
    const sync = result => { if (result instanceof Promise) throw new Error('A mutação do cenário deve ser síncrona.'); return result; };
    // A operação recebe ctx.audit(entrada): a trilha é gravada na MESMA transação da alteração.
    const mutate = operation => transaction(() => {
        const state = readState();
        const entries = [];
        const result = sync(operation(state, { audit: entry => entries.push(entry) }));
        write.run(JSON.stringify(state));
        for (const entry of entries) appendAudit.run(entry.em, JSON.stringify(entry));
        return result;
    });
    const doc = name => ({
        read: async () => docValue(name),
        mutate: async operation => transaction(() => {
            const value = docValue(name);
            const entries = [];
            const result = sync(operation(value, { audit: entry => entries.push(entry) }));
            writeDoc.run(name, JSON.stringify(value));
            for (const entry of entries) appendAudit.run(entry.em, JSON.stringify(entry));
            return result;
        }),
    });
    const auditLog = {
        append: async entries => transaction(() => { for (const entry of entries) appendAudit.run(entry.em, JSON.stringify(entry)); }),
        list: async () => sql.prepare('SELECT id, dados FROM auditoria ORDER BY id DESC').all().map(row => ({ ...JSON.parse(row.dados), id: row.id })),
    };
    return {
        provider: 'demo',
        readState: async () => readState(),
        mutate: async operation => mutate(operation),
        query: async (command, values) => {
            const run = state => createLocalDb(state, { strict: true }).query(command, values);
            return /^\s*(insert|update|delete)/i.test(command) ? mutate(run) : run(readState());
        },
        doc,
        auditLog,
        // makeState devolve o estado principal; makeDocs (opcional) devolve { documentos, auditoria } coerentes com ele.
        seed: (makeState, restore = false, makeDocs) => transaction(() => {
            if (read.get() && !restore) return false;
            const state = makeState();
            write.run(JSON.stringify(state));
            sql.exec('DELETE FROM acesso; DELETE FROM documento; DELETE FROM auditoria');
            const extra = makeDocs ? makeDocs(state) : {};
            for (const [name, value] of Object.entries(extra.documentos || {})) writeDoc.run(name, JSON.stringify(value));
            for (const entry of extra.auditoria || []) appendAudit.run(entry.em, JSON.stringify(entry));
            return true;
        }),
        storeAccess: (digest, expiry) => sql.prepare('INSERT OR REPLACE INTO acesso VALUES(1, ?, ?)').run(digest, expiry),
        consumeAccess: (digest, now) => sql.prepare('DELETE FROM acesso WHERE id=1 AND resumo=? AND expira>?').run(digest, now).changes === 1,
        close: () => sql.close(),
    };
}

module.exports = { openDemoStore, requireLocalEnvironment };
