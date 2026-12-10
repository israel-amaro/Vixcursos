// Implantação do Portal de Gestão em um banco real (Firebase configurado por variáveis de ambiente).
// Uso:
//   node scripts/gestao.js criar-superadmin --nome "Nome Completo" --email pessoa@vitoria.es.gov.br
//   node scripts/gestao.js migrar            (migração aditiva v2: catálogo, instrutores, chamadas, certificados)
// A senha temporária aparece uma única vez no terminal; a pessoa troca no primeiro acesso.
require('dotenv').config({ path: ['.env.local', '.env'] });
const { createLazyFirebaseDb } = require('../server/firebase-db');
const { criarUsuarioDireto } = require('../server/gestao/auth');
const { senhaTemporaria } = require('../server/gestao/senhas');
const { migrarEstado } = require('../server/gestao/migracao');
const { entrada } = require('../server/gestao/auditoria');
const { nomeArea } = require('../server/gestao/router');

function argumento(nome) {
    const i = process.argv.indexOf(`--${nome}`);
    return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
    const comando = process.argv[2];
    const db = createLazyFirebaseDb();
    if (comando === 'criar-superadmin') {
        const nome = argumento('nome'), email = argumento('email');
        if (!nome || !email) throw new Error('Informe --nome e --email.');
        const senha = senhaTemporaria();
        const doc = await db.doc('seguranca').read();
        const usuario = await criarUsuarioDireto(doc, { nome, email, perfil: 'superadmin', senha, precisa_trocar_senha: true });
        await db.doc('seguranca').mutate((d, tx) => {
            d.equipe ||= [];
            if (d.equipe.some(u => u.email === usuario.email)) throw new Error('Já existe um usuário com este e-mail.');
            d.equipe.push({ ...usuario, id: d.equipe.reduce((m, u) => Math.max(m, u.id), 0) + 1 });
            tx.audit(entrada(null, 'usuario.criar', { entidade: 'usuario', resumo: `Superadministrador criado por linha de comando (${usuario.email})` }));
        });
        console.log(`Superadministrador criado: ${usuario.email}\nSenha temporária (exibida uma única vez): ${senha}\nTroque a senha no primeiro acesso em /admin.`);
        return;
    }
    if (comando === 'migrar') {
        const resumo = await db.mutate((s, tx) => {
            const antes = Number(s.schema_version) || 1;
            migrarEstado(s, { nomeArea });
            tx.audit(entrada(null, 'sistema.migrar', { entidade: 'sistema', resumo: `Migração aditiva do estado: versão ${antes} → ${s.schema_version}` }));
            return { antes, depois: s.schema_version, cursos: s.catalogo.length, turmas: s.cursos.length };
        });
        console.log(`Migração concluída: versão ${resumo.antes} → ${resumo.depois}; ${resumo.cursos} curso(s) no catálogo para ${resumo.turmas} turma(s).`);
        return;
    }
    throw new Error('Use: criar-superadmin --nome "..." --email ... | migrar');
}

main().then(() => process.exit(0)).catch(e => { console.error(e.message); process.exit(1); });
