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
    const mutate = operation => transaction(() => {
        const state = readState();
        const result = operation(state);
        if (result instanceof Promise) throw new Error('A mutação do cenário deve ser síncrona.');
        write.run(JSON.stringify(state));
        return result;
    });
    return {
        provider: 'demo',
        readState: async () => readState(),
        mutate: async operation => mutate(operation),
        query: async (command, values) => {
            const run = state => createLocalDb(state, { strict: true }).query(command, values);
            return /^\s*(insert|update|delete)/i.test(command) ? mutate(run) : run(readState());
        },
        seed: (makeState, restore = false) => transaction(() => {
            if (read.get() && !restore) return false;
            write.run(JSON.stringify(makeState()));
            sql.exec('DELETE FROM acesso');
            return true;
        }),
        storeAccess: (digest, expiry) => sql.prepare('INSERT OR REPLACE INTO acesso VALUES(1, ?, ?)').run(digest, expiry),
        consumeAccess: (digest, now) => sql.prepare('DELETE FROM acesso WHERE id=1 AND resumo=? AND expira>?').run(digest, now).changes === 1,
        close: () => sql.close(),
    };
}

module.exports = { openDemoStore, requireLocalEnvironment };
