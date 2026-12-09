const { randomBytes, createHash } = require('node:crypto');

function digest(value) { return createHash('sha256').update(value).digest('hex'); }

function issueAccess(store) {
    const code = randomBytes(18).toString('base64url');
    store.storeAccess(digest(code), Date.now() + 5 * 60 * 1000);
    return code;
}

function createDemoAuth(store) {
    const sessions = new Map();
    const identity = () => ({ uid: 'gestao-demo', email: 'gestao@example.com', auth_time: Math.floor(Date.now() / 1000) });
    const denied = () => Object.assign(new Error('Código inválido ou expirado.'), { code: 'auth/invalid-id-token' });
    const getAuth = () => ({
        async verifyIdToken(code) {
            if (typeof code !== 'string' || code.length !== 24 || !store.consumeAccess(digest(code), Date.now())) throw denied();
            return identity();
        },
        async createSessionCookie(_code, { expiresIn }) {
            const session = randomBytes(32).toString('hex');
            for (const [key, expiry] of sessions) if (expiry <= Date.now()) sessions.delete(key);
            sessions.set(digest(session), Date.now() + expiresIn);
            return session;
        },
        async verifySessionCookie(token) {
            if (!(sessions.get(digest(token)) > Date.now())) throw denied();
            return identity();
        },
    });
    return {
        options: { allowedUids: ['gestao-demo'], secure: false, getAuth },
        revoke: req => {
            const match = /(?:^|;\s*)qualifica_vix_admin_session=([^;]+)/.exec(req.headers.cookie || '');
            if (match) sessions.delete(digest(match[1]));
        },
    };
}
module.exports = { issueAccess, createDemoAuth };
