const { getFirebaseAdminApp, withTimeout } = require('./firebase-admin');
const { getDatabase } = require('firebase-admin/database');
const { createLocalDb, createLocalState } = require('./local-db');

function normalizeState(value) {
    const state = { ...createLocalState(false), ...(value || {}) };
    for (const key of ['cursos', 'usuarios', 'preInscricoes', 'interessados', 'sugestoes', 'faq', 'configuracoes']) {
        state[key] = Object.values(state[key] || {}).filter(Boolean);
    }
    return state;
}

async function createFirebaseDb(options = {}) {
    const emulator = Boolean(process.env.FIREBASE_DATABASE_EMULATOR_HOST);
    const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!emulator && !serviceAccount && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        throw new Error('Firebase requer GOOGLE_APPLICATION_CREDENTIALS (caminho local) ou FIREBASE_SERVICE_ACCOUNT_JSON (somente no servidor).');
    }
    const firebase = getFirebaseAdminApp();
    const database = getDatabase(firebase);
    const dataPath = options.dataPath || 'qualificaVix/data';
    const ref = database.ref(dataPath);
    const root = dataPath.split('/').slice(0, -1).join('/') || 'qualificaVix';
    const auditRef = database.ref(root + '/auditoria');
    // A trilha no Firebase é gravada logo após o commit da transação principal (push, sem transação).
    // Limitação registrada em auditoria.md: não é atômica com a operação, diferente da demo SQLite.
    const appendAudit = async entries => { for (const entry of entries) await withTimeout(auditRef.push(JSON.parse(JSON.stringify(entry)))); };
    // Fail on unavailable credentials/database; never silently write citizen data to memory.
    await withTimeout(ref.get());
    const transact = async (operation, target = ref, normalize = normalizeState) => {
        // Retain the loaded value until the transaction finishes. A one-shot read
        // alone can release the cache and give the first callback an empty state.
        const keepValue = () => {};
        target.on('value', keepValue);
        try {
            await withTimeout(target.once('value'));
            let result, entries;
            const committed = await target.transaction(current => {
                const state = normalize(current);
                entries = [];
                result = operation(state, { audit: entry => entries.push(entry) }); // Synchronous, side-effect-free; Firebase may retry.
                return JSON.parse(JSON.stringify(state));
            }, undefined, false);
            if (!committed.committed) throw new Error('Transação Firebase não concluída.');
            if (entries.length) await appendAudit(entries).catch(error => console.error('[auditoria] falha ao registrar', error.code || 'indisponível'));
            return result;
        } finally { target.off('value', keepValue); }
    };
    return {
        provider: 'firebase',
        readState: async () => normalizeState((await withTimeout(ref.get())).val()),
        mutate: transact,
        query: async (sql, values = []) => {
            if (/^\s*(insert|update|delete)/i.test(sql)) {
                return transact(state => createLocalDb(state, { strict: true }).query(sql, values));
            }
            return createLocalDb(normalizeState((await withTimeout(ref.get())).val()), { strict: true }).query(sql, values);
        },
        getConnection: async () => ({ release() {} }),
        doc: name => {
            if (!/^[a-z]+$/.test(name)) throw new Error('Documento inválido.');
            const docRef = database.ref(root + '/' + name);
            return { read: async () => (await withTimeout(docRef.get())).val() || {}, mutate: operation => transact(operation, docRef, value => value || {}) };
        },
        auditLog: {
            append: appendAudit,
            list: async () => Object.entries((await withTimeout(auditRef.get())).val() || {}).map(([key, entry]) => ({ ...entry, id: key })).reverse(),
        },
    };
}
function createLazyFirebaseDb(options = {}) {
    let connection;
    const getConnection = () => connection ||= createFirebaseDb(options).catch(error => {
        connection = undefined;
        throw Object.assign(error, { status: 503 });
    });
    const invoke = async (method, args) => {
        try { return await (await getConnection())[method](...args); }
        catch (error) { throw Object.assign(error, { status: error.status || 503 }); }
    };
    return {
        provider: 'firebase',
        readState: (...args) => invoke('readState', args),
        mutate: (...args) => invoke('mutate', args),
        query: (...args) => invoke('query', args),
        getConnection: (...args) => invoke('getConnection', args),
        doc: name => ({ read: async () => (await getConnection()).doc(name).read(), mutate: async operation => (await getConnection()).doc(name).mutate(operation) }),
        auditLog: { append: async entries => (await getConnection()).auditLog.append(entries), list: async () => (await getConnection()).auditLog.list() },
    };
}
module.exports = { createFirebaseDb, createLazyFirebaseDb, normalizeState };
