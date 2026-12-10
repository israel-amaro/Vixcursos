// Exportações tabulares (CSV e XLSX) com proteção contra injeção de fórmulas.
const XLSX = require('xlsx');

const seguro = value => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    const raw = String(value);
    return /^[=+\-@\t\r\n]/.test(raw.trimStart()) ? "'" + raw : raw;
};

function csv(colunas, linhas) {
    const cell = v => { const s = String(seguro(v)); return '"' + s.replaceAll('"', '""') + '"'; };
    const rows = [colunas.map(c => c.titulo), ...linhas.map(l => colunas.map(c => l[c.chave]))];
    return '﻿' + rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

// planilhas: [{ nome, colunas: [{chave,titulo}], linhas, cabecalho?: [[...]] }]
function xlsx(planilhas) {
    const wb = XLSX.utils.book_new();
    for (const p of planilhas) {
        const aoa = [...(p.cabecalho || []), p.colunas.map(c => c.titulo), ...p.linhas.map(l => p.colunas.map(c => seguro(l[c.chave])))];
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws['!cols'] = p.colunas.map(c => ({ wch: Math.min(48, Math.max(10, c.titulo.length + 2, ...p.linhas.slice(0, 200).map(l => String(l[c.chave] ?? '').length + 1))) }));
        XLSX.utils.book_append_sheet(wb, ws, p.nome.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
    }
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = { csv, xlsx, seguro };
