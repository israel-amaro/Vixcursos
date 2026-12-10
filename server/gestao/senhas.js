// Senhas da equipe: Argon2id nativo do Node 24 (crypto.argon2), parâmetros da recomendação OWASP
// (19 MiB, 2 passagens, paralelismo 1), salvo no formato PHC. Nunca registre a senha nem o hash em logs.
const crypto = require('node:crypto');
const { promisify } = require('node:util');

const argon2 = promisify(crypto.argon2);
const PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };

async function hashSenha(senha) {
    const nonce = crypto.randomBytes(16);
    const tag = await argon2('argon2id', { message: Buffer.from(senha, 'utf8'), nonce, ...PARAMS });
    return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${nonce.toString('base64url')}$${tag.toString('base64url')}`;
}

async function conferirSenha(senha, armazenado) {
    const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w-]+)\$([\w-]+)$/.exec(String(armazenado || ''));
    if (!match || typeof senha !== 'string') return false;
    const [, memory, passes, parallelism, nonce, tag] = match;
    const expected = Buffer.from(tag, 'base64url');
    const actual = await argon2('argon2id', { message: Buffer.from(senha, 'utf8'), nonce: Buffer.from(nonce, 'base64url'), memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism), tagLength: expected.length });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

// Hash fixo usado quando o e-mail não existe, para que o tempo de resposta não revele contas.
let hashFicticio;
const conferirSemConta = async senha => { hashFicticio ||= await hashSenha(crypto.randomBytes(16).toString('hex')); await conferirSenha(String(senha || ''), hashFicticio); return false; };

const COMUNS = ['1234567890', '12345678910', 'senha12345', 'qualificavix', 'prefeitura', 'vitoria2026', 'password123', 'qwertyuiop', 'admin12345'];
function problemaNaSenha(senha, email = '') {
    if (typeof senha !== 'string' || senha.length < 10) return 'Use pelo menos 10 caracteres.';
    if (senha.length > 128) return 'Use no máximo 128 caracteres.';
    const simples = senha.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (COMUNS.some(c => simples.includes(c)) || /^(.)\1+$/.test(senha)) return 'Essa senha é muito comum. Escolha outra.';
    const local = String(email).split('@')[0].toLowerCase();
    if (local.length >= 4 && senha.toLowerCase().includes(local)) return 'A senha não pode conter o seu e-mail.';
    if (new Set(senha).size < 5) return 'Use uma combinação mais variada de caracteres.';
    return null;
}

// Senha temporária legível para leitura em voz alta: 4 grupos sem caracteres ambíguos.
function senhaTemporaria() {
    const alfabeto = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.randomBytes(16);
    const chars = Array.from(bytes, b => alfabeto[b % alfabeto.length]).join('');
    return chars.match(/.{4}/g).join('-');
}

// E-mail normalizado para unicidade: minúsculas e, no Gmail, sem pontos e sem "+sufixo".
function normalizarEmail(email) {
    const valor = String(email || '').trim().toLowerCase();
    if (valor.length > 254 || !/^[^\s@<>()[\]\\,;:"]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(valor)) return null;
    return valor;
}
function chaveEmail(email) {
    const valor = normalizarEmail(email);
    if (!valor) return null;
    const [local, dominio] = valor.split('@');
    if (dominio === 'gmail.com' || dominio === 'googlemail.com') return `${local.split('+')[0].replaceAll('.', '')}@gmail.com`;
    return valor;
}

module.exports = { hashSenha, conferirSenha, conferirSemConta, problemaNaSenha, senhaTemporaria, normalizarEmail, chaveEmail };
