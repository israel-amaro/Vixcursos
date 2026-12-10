const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { renderRelatorio, renderCertificado, _interno } = require('../server/gestao/pdf');

// Dados fictícios: nenhum nome, CPF ou contato real.
const SAIDA = path.join(os.tmpdir(), 'qualifica-vix-gestao-pdf');
fs.mkdirSync(SAIDA, { recursive: true });
const contarPaginas = buffer => (buffer.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
const pdfValido = buffer => {
    assert.ok(Buffer.isBuffer(buffer));
    assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.match(buffer.subarray(-1024).toString('latin1'), /%%EOF\s*$/);
};

const CURSOS = ['Assistente administrativo', 'Cuidador de idosos', 'Eletricista predial', 'Programação web — módulo básico', 'Confeitaria artesanal'];
const REGIOES = ['Centro', 'Maruípe', 'Jardim Camburi', 'São Pedro'];

function linhasFicticias(n) {
    return Array.from({ length: n }, (_, i) => ({
        regiao: REGIOES[Math.floor(i / (n / REGIOES.length))],
        curso: CURSOS[i % CURSOS.length] + (i % 7 === 0 ? ' — turma com nome longo para testar a quebra de linha dentro da célula da tabela' : ''),
        turma: `T-${String(100 + i)}`,
        inscritos: 10 + (i * 7) % 23,
        concluintes: i % 9 === 0 ? null : 5 + (i * 3) % 11,
        taxa: i % 4 === 0 ? '≥ 80%' : `${50 + (i % 30)}%`,
    }));
}

function relatorio(orientacao, extra = {}) {
    const linhas = linhasFicticias(120);
    return {
        modelo: 'resumo-geral',
        titulo: 'Panorama de inscrições e conclusões — Qualifica Vix',
        subtitulo: 'Relatório consolidado para prestação de contas · edição de teste',
        periodo: '01/11/2026 a 30/11/2026',
        emitido_em: '2026-12-10T17:32:00.000Z',
        emitido_por: 'Gestora Fictícia de Teste',
        filtros: [{ rotulo: 'Região', valor: 'Todas' }, { rotulo: 'Situação', valor: 'Concluído → certificado' }, { rotulo: 'Frequência', valor: '≥ 75%' }],
        demonstrativo: true,
        confidencial: true,
        orientacao,
        secoes: [
            { tipo: 'indicadores', titulo: 'Indicadores do período', itens: [
                { rotulo: 'Inscrições', valor: '1.284', detalhe: '+12% sobre outubro' },
                { rotulo: 'Concluintes', valor: '842', detalhe: 'Taxa de conclusão ≥ 65%' },
                { rotulo: 'Turmas ativas', valor: '37' },
                { rotulo: 'Vagas ociosas', valor: '4,8%', detalhe: 'Média ponderada' },
                { rotulo: 'Certificados emitidos', valor: '799' },
            ] },
            { tipo: 'barras', titulo: 'Inscrições por região', descricao: 'Contagem de pré-inscrições válidas → por bairro de residência.', itens: REGIOES.map((r, i) => ({ rotulo: r, valor: 120 + i * 85 })) },
            { tipo: 'barras', titulo: 'Taxa de conclusão por curso', formato: 'percentual', itens: CURSOS.map((c, i) => ({ rotulo: c, valor: 0.48 + i * 0.1 })) },
            { tipo: 'serie', titulo: 'Inscrições e conclusões por mês', descricao: 'Série mensal de 2026.', rotulos: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
                series: [{ nome: 'Inscrições', valores: [80, 95, 120, 140, 132, 150, 90, 160, 171, 180, 196, 60] }, { nome: 'Conclusões', valores: [40, 52, 70, 88, 91, 99, 60, 110, 120, 128, 140, 22] }] },
            { tipo: 'texto', titulo: 'Notas metodológicas', paragrafos: [
                'Os números consideram apenas inscrições confirmadas por protocolo de transação. A taxa de conclusão é calculada sobre matriculados com frequência ≥ 75% → concluintes.',
                'Ação, inscrição, situação e informação: acentuação preservada. '.repeat(12),
            ] },
            { tipo: 'tabela', titulo: 'Turmas por região', descricao: 'Detalhamento com subtotal por região.', agrupar: 'regiao',
                colunas: [
                    { chave: 'regiao', titulo: 'Região' },
                    { chave: 'curso', titulo: 'Curso', largura: 3 },
                    { chave: 'turma', titulo: 'Turma', alinhamento: 'centro' },
                    { chave: 'inscritos', titulo: 'Inscritos', largura: 1 },
                    { chave: 'concluintes', titulo: 'Concluintes', largura: 1.1 },
                    { chave: 'taxa', titulo: 'Frequência', alinhamento: 'direita' },
                ],
                linhas, totais: { curso: 'Total geral', inscritos: linhas.reduce((a, l) => a + l.inscritos, 0), concluintes: linhas.reduce((a, l) => a + (l.concluintes || 0), 0) } },
            { tipo: 'quebra' },
            { tipo: 'tabela', titulo: 'Tabela vazia', colunas: [{ chave: 'a', titulo: 'A' }], linhas: [] },
            { tipo: 'barras', titulo: 'Barras sem itens', itens: [] },
        ],
        ...extra,
    };
}

test('relatório: todas as seções, tabela longa agrupada, retrato e paisagem', async () => {
    for (const orientacao of ['retrato', 'paisagem']) {
        const buffer = await renderRelatorio(relatorio(orientacao));
        pdfValido(buffer);
        const paginas = contarPaginas(buffer);
        assert.ok(paginas > 2, `${orientacao}: ${paginas} páginas`);
        assert.match(buffer.toString('latin1'), /\/Lang \(pt-BR\)/);
        fs.writeFileSync(path.join(SAIDA, `relatorio-${orientacao}.pdf`), buffer);
    }
});

test('relatório mínimo: sem filtros, sem seções e sem marcações', async () => {
    const buffer = await renderRelatorio({ titulo: 'Relatório vazio', periodo: 'Todo o período', emitido_em: 'data inválida', emitido_por: 'Teste', filtros: [], demonstrativo: false, confidencial: false, orientacao: 'retrato', secoes: [] });
    pdfValido(buffer);
    assert.equal(contarPaginas(buffer), 1);
});

test('texto com ≥ → ç ã não quebra a renderização', async () => {
    const buffer = await renderRelatorio({
        titulo: 'Símbolos ≥ → ç ã õ – — · ✓', periodo: '≥ 2026', emitido_em: '2026-12-10T12:00:00Z', emitido_por: 'Ação → teste', filtros: [{ rotulo: 'Faixa ≥ 18', valor: 'sim → ç ã' }],
        demonstrativo: false, confidencial: false, orientacao: 'paisagem',
        secoes: [{ tipo: 'texto', paragrafos: ['≥ → ç ã ← ≤ ≠ ✓ 😀   fim'] }, { tipo: 'tabela', titulo: 'T ≥', colunas: [{ chave: 'x', titulo: 'X → Y' }], linhas: [{ x: 'ç ã ≥ →' }, { x: null }] }],
    });
    pdfValido(buffer);
    const cobreTudo = () => true, soAscii = cp => cp < 127;
    assert.equal(_interno.limparTexto('≥ → ç', cobreTudo), '≥ → ç');
    assert.equal(_interno.limparTexto('≥ → ç', soAscii), '>= -> c');
});

test('formatação: data no fuso de São Paulo e números em pt-BR', () => {
    assert.equal(_interno.fmtDataHora('2026-12-10T17:32:00.000Z'), '10/12/2026 às 14:32');
    assert.equal(_interno.fmtDiaIso('2026-03-09'), '09/03/2026');
    assert.equal(_interno.fmtNumero(12345.5), '12.345,5');
    assert.equal(_interno.fmtPercentual(0.4567), '45,7%');
});

test('certificado: válido demonstrativo e revogado', async () => {
    const base = {
        codigo: 'QV-ABCD-EFGH', nome: 'Maria Fictícia de Teste da Conceição', curso: 'Programação web — módulo básico', carga_horaria: 160,
        periodo_inicio: '2026-08-03', periodo_fim: '2026-11-27', turma_codigo: 'T-2026-014', local: 'Centro de Referência de Maruípe',
        emitido_em: '2026-12-10T17:32:00.000Z', status: 'valido',
    };
    const opts = { validarUrl: 'https://qualificavix.exemplo.test/validar/QV-ABCD-EFGH', demonstrativo: true };
    const valido = await renderCertificado(base, opts);
    pdfValido(valido);
    assert.equal(contarPaginas(valido), 1);
    fs.writeFileSync(path.join(SAIDA, 'certificado-valido.pdf'), valido);
    const revogado = await renderCertificado({ ...base, status: 'revogado', motivo_revogacao: 'Emitido para a turma errada ≥ correção → nova via.' }, { ...opts, demonstrativo: false });
    pdfValido(revogado);
    assert.equal(contarPaginas(revogado), 1);
    fs.writeFileSync(path.join(SAIDA, 'certificado-revogado.pdf'), revogado);
});
