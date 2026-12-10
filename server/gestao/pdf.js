'use strict';
// PDFs institucionais do Portal de Gestão Municipal: relatórios gerenciais e certificados de conclusão.
// Layout feito à mão sobre pdfkit (margens zero no pdfkit; toda quebra de página é decidida aqui).
// Fontes: DM Sans estática (OFL) em ./fontes; sem os arquivos, cai para Helvetica e troca os caracteres
// que a codificação WinAnsi não cobre (≥ vira ">=", → vira "->" etc.).

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const COR = {
    navy: '#00486c', azul: '#006da8', ouro: '#d1ab66', ouroEscuro: '#7a5a1e', texto: '#1f2a33', mudo: '#5b6b77',
    linha: '#dfe6eb', fundo: '#f4f7f9', subtotal: '#eaf1f6', serie2: '#8fbfdc', vermelho: '#b42318', branco: '#ffffff',
};
const FUSO = 'America/Sao_Paulo';
const DIR_FONTES = path.join(__dirname, 'fontes');
const DIR_IMAGENS = path.join(__dirname, '..', '..', 'public', 'imagem');

// ---------------------------------------------------------------- fontes e texto

const WINANSI_EXTRA = new Set([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'].map(c => c.codePointAt(0)));
const winAnsi = cp => (cp >= 32 && cp <= 126) || (cp >= 160 && cp <= 255) || WINANSI_EXTRA.has(cp);
const SUBSTITUTOS = {
    '≥': '>=', '≤': '<=', '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '↑': '^', '↓': 'v', '≠': '!=', '≈': '~', '−': '-',
    '✓': 'v', '✔': 'v', '✗': 'x', '✘': 'x', '′': "'", '″': '"', ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ',
    ' ': ' ', '​': '', '﻿': '', '…': '...', '•': '·', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"',
};

let cacheFontes;
function fontes() {
    if (cacheFontes) return cacheFontes;
    const arquivos = { R: 'DMSans-Regular.ttf', M: 'DMSans-Medium.ttf', B: 'DMSans-Bold.ttf', I: 'DMSans-Italic.ttf' };
    try {
        const buffers = {};
        for (const [k, f] of Object.entries(arquivos)) buffers[k] = fs.readFileSync(path.join(DIR_FONTES, f));
        let cobre;
        try {
            const fontkit = require('fontkit');
            const lidas = Object.values(buffers).map(b => fontkit.create(b));
            const memo = new Map();
            cobre = cp => {
                if (!memo.has(cp)) memo.set(cp, lidas.every(f => f.hasGlyphForCodePoint(cp)));
                return memo.get(cp);
            };
        } catch {
            cobre = cp => winAnsi(cp) || cp === 0x2265 || cp === 0x2264;
        }
        cacheFontes = { embutida: true, buffers, cobre };
    } catch {
        cacheFontes = { embutida: false, cobre: winAnsi };
    }
    return cacheFontes;
}

function limparTexto(valor, cobre) {
    const s = String(valor ?? '').normalize('NFC');
    let out = '';
    for (const ch of s) {
        const cp = ch.codePointAt(0);
        if (ch === '\n') { out += ch; continue; }
        if (ch === '\t') { out += ' '; continue; }
        if (cp < 32 || (cp >= 0x7f && cp < 0xa0)) continue;
        if (cobre(cp)) { out += ch; continue; }
        if (SUBSTITUTOS[ch] !== undefined) { out += [...SUBSTITUTOS[ch]].filter(c => cobre(c.codePointAt(0))).join(''); continue; }
        const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
        out += base && base !== ch && [...base].every(c => cobre(c.codePointAt(0))) ? base : '?';
    }
    return out;
}

// ---------------------------------------------------------------- marcas (logos)

const MARCAS = {
    // Cópias recortadas e reduzidas em ./fontes/marcas; sem elas, usa o original de public/imagem com recorte por fração.
    qualifica: { otimizada: 'qualifica-vix.png', original: 'logo.png', recorte: [168 / 2400, 239 / 1340, 2044 / 2400, 862 / 1340] },
    prefeitura: { otimizada: 'prefeitura-vitoria.png', original: 'prefeitura-preto-transparente.png', recorte: [67 / 1983, 120 / 793, 1867 / 1983, 578 / 793] },
};
const cacheMarcas = new Map();
function lerMarca(nome) {
    if (cacheMarcas.has(nome)) return cacheMarcas.get(nome);
    const m = MARCAS[nome];
    let r = null;
    for (const [arquivo, recorte] of [[path.join(DIR_FONTES, 'marcas', m.otimizada), [0, 0, 1, 1]], [path.join(DIR_IMAGENS, m.original), m.recorte]]) {
        try {
            const buffer = fs.readFileSync(arquivo);
            if (buffer.length > 24 && buffer.readUInt32BE(0) === 0x89504e47) {
                const w = buffer.readUInt32BE(16), h = buffer.readUInt32BE(20);
                r = { buffer, recorte, razao: (w * recorte[2]) / (h * recorte[3]) };
                break;
            }
        } catch { /* tenta o próximo */ }
    }
    cacheMarcas.set(nome, r);
    return r;
}

// ---------------------------------------------------------------- formatação

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
function fmtNumero(v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
    return Number.isInteger(v) ? nf0.format(v) : nf2.format(v);
}
function fmtPercentual(v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
    return `${nf1.format(v * 100)}%`;
}
function partesData(data) {
    const p = {};
    for (const { type, value } of new Intl.DateTimeFormat('pt-BR', {
        timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(data)) p[type] = value;
    return p;
}
function dataValida(iso) {
    const d = iso instanceof Date ? iso : new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
}
function fmtDataHora(iso) {
    const d = dataValida(iso);
    if (!d) return String(iso ?? '');
    const p = partesData(d);
    return `${p.day}/${p.month}/${p.year} às ${p.hour}:${p.minute}`;
}
function fmtDataExtenso(iso) {
    const d = dataValida(iso);
    if (!d) return String(iso ?? '');
    return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}
function fmtDiaIso(valor) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor ?? ''));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(valor ?? '');
}
function fmtCelula(v) {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'number') return fmtNumero(v);
    if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
    if (v instanceof Date) return fmtDataHora(v);
    return String(v);
}
const maiusculas = s => String(s ?? '').toLocaleUpperCase('pt-BR');
const lista = v => (Array.isArray(v) ? v : []);

// ---------------------------------------------------------------- base do documento

function criarContexto({ paisagem, info }) {
    const f = fontes();
    const doc = new PDFDocument({
        size: 'A4', layout: paisagem ? 'landscape' : 'portrait', margins: { top: 0, bottom: 0, left: 0, right: 0 },
        bufferPages: true, autoFirstPage: false, lang: 'pt-BR', displayTitle: true, pdfVersion: '1.7', info,
    });
    const pronto = new Promise((resolve, reject) => {
        const partes = [];
        doc.on('data', c => partes.push(c));
        doc.on('end', () => resolve(Buffer.concat(partes)));
        doc.on('error', reject);
    });
    if (f.embutida) for (const k of ['R', 'M', 'B', 'I']) doc.registerFont(k, f.buffers[k]);
    else {
        doc.registerFont('R', 'Helvetica');
        doc.registerFont('M', 'Helvetica-Bold');
        doc.registerFont('B', 'Helvetica-Bold');
        doc.registerFont('I', 'Helvetica-Oblique');
    }
    const imagens = new Map();
    const ctx = {
        doc, pronto,
        t: s => limparTexto(s, f.cobre),
        fonte(nome, tamanho, cor) { doc.font(nome).fontSize(tamanho); if (cor) doc.fillColor(cor); return ctx; },
        texto(s, x, y, o = {}) { doc.text(ctx.t(s), x, y, o); },
        altura(s, largura, o = {}) {
            const str = ctx.t(s);
            return doc.heightOfString(str.trim() ? str : ' ', { width: largura, ...o });
        },
        largura(s, o = {}) { return doc.widthOfString(ctx.t(s), o); },
        // Corta em uma linha com reticências se não couber.
        caber(s, largura, o = {}) {
            const str = ctx.t(s);
            if (doc.widthOfString(str, o) <= largura) return str;
            let a = 0, b = str.length;
            while (a < b) { const m = Math.ceil((a + b) / 2); if (doc.widthOfString(str.slice(0, m).trimEnd() + '…', o) <= largura) a = m; else b = m - 1; }
            return str.slice(0, a).trimEnd() + '…';
        },
        // Topo da linha para que as maiúsculas fiquem centradas verticalmente em cy.
        topoCentrado(cy) {
            const fo = doc._font, s = doc._fontSize;
            return cy + ((fo.capHeight || 700) / 1000 * s) / 2 - (fo.ascender / 1000) * s;
        },
        marca(nome, x, y, altura) {
            const m = lerMarca(nome);
            if (!m) return 0;
            try {
                if (!imagens.has(nome)) imagens.set(nome, doc.openImage(m.buffer));
                const img = imagens.get(nome);
                const largura = altura * m.razao;
                const [fx, fy, fw, fh] = m.recorte;
                const escala = altura / (img.height * fh);
                doc.save();
                doc.rect(x, y, largura, altura).clip();
                doc.image(img, x - img.width * fx * escala, y - img.height * fy * escala, { width: img.width * escala, height: img.height * escala });
                doc.restore();
                return largura;
            } catch {
                imagens.set(nome, null);
                return 0;
            }
        },
        razaoMarca(nome) { const m = lerMarca(nome); return m ? m.razao : 0; },
        marcaDagua(texto, { cor = COR.navy, opacidade = 0.07, fracao = 0.8, maxTamanho = 48 } = {}) {
            const W = doc.page.width, H = doc.page.height;
            const diag = Math.hypot(W, H);
            const angulo = -Math.atan2(H, W) * 180 / Math.PI;
            ctx.fonte('B', 1);
            const limpo = ctx.t(texto);
            // largura total = tam * (base + 0,08 * (n - 1)), com o espaçamento entre letras proporcional ao corpo
            const base = doc.widthOfString(limpo) + 0.08 * (limpo.length - 1);
            const tam = Math.min(maxTamanho, (diag * fracao) / base);
            ctx.fonte('B', tam);
            const esp = tam * 0.08;
            const w = ctx.largura(texto, { characterSpacing: esp });
            doc.save();
            doc.rotate(angulo, { origin: [W / 2, H / 2] });
            doc.fillColor(cor).fillOpacity(opacidade);
            ctx.texto(texto, W / 2 - w / 2, ctx.topoCentrado(H / 2), { lineBreak: false, characterSpacing: esp });
            doc.restore();
        },
    };
    return ctx;
}

// ---------------------------------------------------------------- relatório

const MARGEM = 44;
const TOPO = 64;
const RODAPE = 56;

function normalizarRelatorio(d = {}) {
    const emitido = dataValida(d.emitido_em) || new Date();
    return {
        modelo: String(d.modelo || ''),
        titulo: String(d.titulo || 'Relatório'),
        subtitulo: d.subtitulo ? String(d.subtitulo) : '',
        periodo: String(d.periodo || 'Todo o período'),
        emitido, emitido_por: String(d.emitido_por || '—'),
        filtros: lista(d.filtros).filter(Boolean),
        demonstrativo: Boolean(d.demonstrativo),
        confidencial: Boolean(d.confidencial),
        paisagem: d.orientacao === 'paisagem',
        secoes: lista(d.secoes).filter(s => s && typeof s === 'object'),
    };
}

async function renderRelatorio(entrada) {
    const d = normalizarRelatorio(entrada);
    const ctx = criarContexto({
        paisagem: d.paisagem,
        info: {
            Title: d.titulo, Author: 'Qualifica Vix', Subject: d.subtitulo || d.titulo, Keywords: ['Qualifica Vix', 'relatório', d.modelo].filter(Boolean).join(', '),
            Creator: 'Qualifica Vix — Portal de Gestão Municipal', CreationDate: d.emitido, ModDate: d.emitido,
        },
    });
    const { doc } = ctx;
    const emissao = fmtDataHora(d.emitido);
    let W, H, CW, FUNDO, y = 0;
    let inicioDePagina = true;

    function cabecalho() {
        doc.rect(0, 0, W, 5).fill(COR.navy);
        const lx = MARGEM;
        const larguraLogo = ctx.marca('qualifica', lx, 16, 22);
        let tx = lx;
        if (larguraLogo) {
            tx = lx + larguraLogo + 10;
            doc.moveTo(tx, 17).lineTo(tx, 37).lineWidth(0.6).strokeColor(COR.linha).stroke();
            tx += 10;
            ctx.fonte('M', 8, COR.texto).texto('Prefeitura Municipal de Vitória', tx, 17.5, { lineBreak: false });
            ctx.fonte('R', 7, COR.mudo).texto('Portal de Gestão Municipal', tx, 28.5, { lineBreak: false });
        } else {
            ctx.fonte('B', 10, COR.navy).texto('Qualifica Vix', tx, 16.5, { lineBreak: false });
            ctx.fonte('R', 7, COR.mudo).texto('Prefeitura Municipal de Vitória · Portal de Gestão Municipal', tx, 29, { lineBreak: false });
        }
        const maxTitulo = CW * 0.45;
        ctx.fonte('M', 8.5, COR.navy);
        const t = ctx.caber(d.titulo, maxTitulo);
        doc.text(t, MARGEM + CW - maxTitulo, 17.5, { width: maxTitulo, align: 'right', lineBreak: false });
        ctx.fonte('R', 7, COR.mudo);
        const p = ctx.caber(`Período: ${d.periodo}`, maxTitulo);
        doc.text(p, MARGEM + CW - maxTitulo, 28.5, { width: maxTitulo, align: 'right', lineBreak: false });
        doc.moveTo(MARGEM, 48).lineTo(MARGEM + CW, 48).lineWidth(0.6).strokeColor(COR.linha).stroke();
        doc.rect(MARGEM, 47.4, 42, 1.3).fill(COR.ouro);
    }

    function novaPagina() {
        doc.addPage();
        W = doc.page.width; H = doc.page.height; CW = W - 2 * MARGEM; FUNDO = H - RODAPE;
        cabecalho();
        y = TOPO;
        inicioDePagina = true;
    }
    const cabe = h => y + h <= FUNDO + 0.01;
    function garantir(h) { if (!cabe(h) && !inicioDePagina) novaPagina(); }
    function avancar(h) { y += h; inicioDePagina = false; }
    const util = () => FUNDO - TOPO;

    // -------- bloco de título (primeira página)
    function blocoTitulo() {
        let yy = TOPO + 8;
        const alturaLogo = 30;
        const larguraLogo = ctx.razaoMarca('prefeitura') * alturaLogo;
        let larguraTitulo = CW;
        if (larguraLogo && ctx.marca('prefeitura', MARGEM + CW - larguraLogo, yy, alturaLogo)) larguraTitulo = CW - larguraLogo - 24;
        ctx.fonte('M', 7.5, COR.azul).texto(d.confidencial ? 'DOCUMENTO DE USO RESTRITO' : 'PREFEITURA DE VITÓRIA · QUALIFICA VIX', MARGEM, yy, { lineBreak: false, characterSpacing: 1.2 });
        yy += 15;
        ctx.fonte('B', d.paisagem ? 22 : 20, COR.navy);
        const ht = ctx.altura(d.titulo, larguraTitulo, { lineGap: 1 });
        ctx.texto(d.titulo, MARGEM, yy, { width: larguraTitulo, lineGap: 1 });
        yy += ht + 2;
        if (d.subtitulo) {
            ctx.fonte('R', 11, COR.mudo);
            const hs = ctx.altura(d.subtitulo, larguraTitulo, { lineGap: 1 });
            ctx.texto(d.subtitulo, MARGEM, yy, { width: larguraTitulo, lineGap: 1 });
            yy += hs;
        }
        yy = Math.max(yy, TOPO + 8 + alturaLogo) + 8;
        doc.rect(MARGEM, yy, 40, 1.4).fill(COR.ouro);
        yy += 14;

        // Metadados à esquerda, filtros à direita.
        const mw = d.paisagem ? 230 : 180;
        const bx = MARGEM + mw + 18, bw = CW - mw - 18;
        let my = yy;
        for (const [rotulo, valor] of [['Período', d.periodo], ['Emitido em', emissao], ['Emitido por', d.emitido_por]]) {
            ctx.fonte('M', 6.8, COR.mudo).texto(maiusculas(rotulo), MARGEM, my, { lineBreak: false, characterSpacing: 0.7 });
            my += 10;
            ctx.fonte('R', 9.5, COR.texto);
            const h = ctx.altura(valor, mw);
            ctx.texto(valor, MARGEM, my, { width: mw });
            my += h + 7;
        }
        const pad = 10;
        const filtros = d.filtros.map(f => ({ rotulo: String(f.rotulo ?? ''), valor: fmtCelula(f.valor) }));
        ctx.fonte('M', 8.5);
        const lw = filtros.length ? Math.min(Math.max(...filtros.map(f => ctx.largura(f.rotulo))) + 10, (bw - 2 * pad) * 0.42) : 0;
        const vw = bw - 2 * pad - lw;
        const medidas = filtros.map(f => {
            ctx.fonte('M', 8.5); const hl = ctx.altura(f.rotulo, lw - 8);
            ctx.fonte('R', 8.5); const hv = ctx.altura(f.valor, vw);
            return Math.max(hl, hv) + 3;
        });
        const corpo = filtros.length ? medidas.reduce((a, b) => a + b, 0) - 3 : 11;
        const bh = pad + 14 + corpo + pad;
        doc.rect(bx, yy, bw, bh).fill(COR.fundo);
        doc.rect(bx, yy, 2, bh).fill(COR.navy);
        ctx.fonte('M', 6.8, COR.mudo).texto('FILTROS APLICADOS', bx + pad + 2, yy + pad, { lineBreak: false, characterSpacing: 0.7 });
        let fy = yy + pad + 14;
        if (!filtros.length) {
            ctx.fonte('I', 8.5, COR.texto).texto('Nenhum filtro: todo o cadastro', bx + pad + 2, fy, { width: bw - 2 * pad });
        }
        filtros.forEach((f, i) => {
            ctx.fonte('M', 8.5, COR.texto).texto(f.rotulo, bx + pad + 2, fy, { width: lw - 8 });
            ctx.fonte('R', 8.5, COR.texto).texto(f.valor, bx + pad + 2 + lw, fy, { width: vw - 2 });
            fy += medidas[i];
        });
        y = Math.max(my - 7, yy + bh) + 16;
        doc.moveTo(MARGEM, y).lineTo(MARGEM + CW, y).lineWidth(0.6).strokeColor(COR.linha).stroke();
        y += 20;
        inicioDePagina = true; // a primeira seção não precisa de espaço extra
    }

    // -------- títulos de seção
    function medirTitulo(titulo, descricao) {
        if (!titulo && !descricao) return 0;
        let h = 0;
        if (titulo) { ctx.fonte('B', 11.5); h += ctx.altura(titulo, CW); }
        if (descricao) { ctx.fonte('R', 8.5); h += (titulo ? 2 : 0) + ctx.altura(descricao, CW, { lineGap: 1 }); }
        return h + 9;
    }
    function desenharTitulo(titulo, descricao) {
        if (!titulo && !descricao) return;
        if (titulo) {
            ctx.fonte('B', 11.5, COR.navy);
            const h = ctx.altura(titulo, CW);
            ctx.texto(titulo, MARGEM, y, { width: CW });
            avancar(h);
        }
        if (descricao) {
            ctx.fonte('R', 8.5, COR.mudo);
            const h = ctx.altura(descricao, CW, { lineGap: 1 });
            ctx.texto(descricao, MARGEM, y + (titulo ? 2 : 0), { width: CW, lineGap: 1 });
            avancar(h + (titulo ? 2 : 0));
        }
        avancar(9);
    }
    function desenharContinuacao(titulo) {
        ctx.fonte('M', 8, COR.mudo);
        ctx.texto(ctx.caber(`${titulo || 'Continuação'}${titulo ? ' (continuação)' : ''}`, CW), MARGEM, y, { lineBreak: false });
        avancar(15);
    }
    function espacoAntes() { if (!inicioDePagina) y += 20; }

    // -------- indicadores
    function secIndicadores(sec) {
        const itens = lista(sec.itens);
        if (!itens.length) return;
        const maxCols = CW >= 700 ? 4 : 3;
        const nLinhas = Math.ceil(itens.length / maxCols);
        const cols = Math.max(2, Math.ceil(itens.length / nLinhas));
        const gap = 10, pad = 11, tw = (CW - gap * (cols - 1)) / cols, iw = tw - 2 * pad - 3;
        const tamValor = d.paisagem ? 21 : 19;
        const blocos = itens.map(it => {
            const rotulo = maiusculas(it.rotulo), valor = String(it.valor ?? '—'), detalhe = it.detalhe ? String(it.detalhe) : '';
            ctx.fonte('M', 7, COR.mudo);
            const hr = ctx.altura(rotulo, iw, { characterSpacing: 0.5 });
            let tv = tamValor;
            ctx.fonte('B', tv);
            while (tv > 12 && ctx.largura(valor) > iw) { tv -= 0.5; ctx.fonte('B', tv); }
            const hv = ctx.altura(valor, iw);
            let hd = 0;
            if (detalhe) { ctx.fonte('R', 8); hd = ctx.altura(detalhe, iw, { lineGap: 0.5 }); }
            return { rotulo, valor, detalhe, hr, tv, hv, hd, h: pad + hr + 4 + hv + (detalhe ? 3 + hd : 0) + pad - 2 };
        });
        const linhas = [];
        for (let i = 0; i < blocos.length; i += cols) {
            const b = blocos.slice(i, i + cols);
            linhas.push({ blocos: b, h: Math.max(...b.map(x => x.h)) });
        }
        espacoAntes();
        garantir(medirTitulo(sec.titulo) + linhas[0].h);
        desenharTitulo(sec.titulo);
        linhas.forEach((l, li) => {
            if (li) avancar(gap);
            garantir(l.h);
            l.blocos.forEach((b, i) => {
                const x = MARGEM + i * (tw + gap);
                doc.rect(x, y, tw, l.h).fill(COR.fundo);
                doc.rect(x, y, 2.5, l.h).fill(COR.navy);
                let ty = y + pad;
                ctx.fonte('M', 7, COR.mudo).texto(b.rotulo, x + pad + 3, ty, { width: iw, characterSpacing: 0.5 });
                ty += b.hr + 4;
                ctx.fonte('B', b.tv, COR.navy).texto(b.valor, x + pad + 3, ty, { width: iw });
                ty += b.hv + 3;
                if (b.detalhe) ctx.fonte('R', 8, COR.mudo).texto(b.detalhe, x + pad + 3, ty, { width: iw, lineGap: 0.5 });
            });
            avancar(l.h);
        });
    }

    // -------- barras horizontais
    function secBarras(sec) {
        const itens = lista(sec.itens).map(i => ({ rotulo: String(i?.rotulo ?? ''), valor: Number(i?.valor) || 0 }));
        const pct = sec.formato === 'percentual';
        const fmt = v => (pct ? fmtPercentual(v) : fmtNumero(v));
        const ht = medirTitulo(sec.titulo, sec.descricao);
        espacoAntes();
        if (!itens.length) return semRegistros(sec, ht);
        ctx.fonte('R', 8.5);
        const lw = Math.min(Math.max(Math.max(...itens.map(i => ctx.largura(i.rotulo))) + 12, CW * 0.18), CW * 0.36);
        ctx.fonte('M', 8);
        const vw = Math.max(36, Math.max(...itens.map(i => ctx.largura(fmt(i.valor)))) + 10);
        const bx = MARGEM + lw, bmax = CW - lw - vw;
        const barraH = 10;
        const maximo = Math.max(...itens.map(i => i.valor), 0);
        const dominio = pct ? Math.max(1, maximo) : maximo || 1;
        ctx.fonte('R', 8.5);
        const alturas = itens.map(i => Math.max(ctx.altura(i.rotulo, lw - 12), barraH + 2) + 7);
        const total = ht + alturas.reduce((a, b) => a + b, 0);
        if (total <= util()) garantir(total);
        else garantir(ht + alturas.slice(0, 3).reduce((a, b) => a + b, 0));
        desenharTitulo(sec.titulo, sec.descricao);
        itens.forEach((it, i) => {
            const h = alturas[i];
            if (!cabe(h)) { novaPagina(); desenharContinuacao(sec.titulo); }
            const cy = y + (h - 7) / 2;
            ctx.fonte('R', 8.5, COR.texto);
            const hl = ctx.altura(it.rotulo, lw - 12);
            ctx.texto(it.rotulo, MARGEM, cy - hl / 2 + 0.5, { width: lw - 12 });
            if (pct) doc.rect(bx, cy - barraH / 2, bmax, barraH).fill(COR.fundo);
            const bw = it.valor > 0 ? Math.max(1.5, Math.min(1, it.valor / dominio) * bmax) : 0;
            if (bw) doc.rect(bx, cy - barraH / 2, bw, barraH).fill(COR.azul);
            ctx.fonte('M', 8, COR.texto);
            const lx = pct ? bx + bmax + 6 : bx + bw + 5;
            ctx.texto(fmt(it.valor), lx, ctx.topoCentrado(cy), { lineBreak: false });
            avancar(h);
        });
    }

    // -------- colunas agrupadas (série)
    function passoBonito(v) {
        const exp = Math.pow(10, Math.floor(Math.log10(v)));
        const f = v / exp;
        return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
    }
    function secSerie(sec) {
        const rotulos = lista(sec.rotulos).slice(0, 12).map(r => String(r ?? ''));
        const series = lista(sec.series).slice(0, 2).map(s => ({ nome: String(s?.nome ?? ''), valores: rotulos.map((_, i) => Math.max(0, Number(lista(s?.valores)[i]) || 0)) }));
        const ht = medirTitulo(sec.titulo, sec.descricao);
        espacoAntes();
        if (!rotulos.length || !series.length) return semRegistros(sec, ht);
        const pct = sec.formato === 'percentual';
        const fmt = v => (pct ? fmtPercentual(v) : fmtNumero(v));
        const maximo = Math.max(...series.flatMap(s => s.valores), 0);
        let passo = 1, topoEixo = 1;
        if (maximo > 0) { passo = passoBonito(maximo / 4); topoEixo = passo * Math.ceil(maximo / passo - 1e-9); }
        else { passo = pct ? 0.25 : 1; topoEixo = passo * 4; }
        const ticks = Math.round(topoEixo / passo);
        ctx.fonte('R', 7);
        const fmtTick = v => (pct ? fmtPercentual(v) : (Number.isInteger(passo) ? nf0.format(v) : nf2.format(v)));
        const eixoW = Math.max(...Array.from({ length: ticks + 1 }, (_, k) => ctx.largura(fmtTick(k * passo)))) + 8;
        const px = MARGEM + eixoW, pw = CW - eixoW;
        const plotH = d.paisagem ? 175 : 165;
        const banda = pw / rotulos.length;
        ctx.fonte('R', 7.5);
        const linhaX = doc.currentLineHeight(true);
        const hx = Math.min(3 * linhaX, Math.max(...rotulos.map(r => ctx.altura(r, banda - 4))));
        const legendaH = 16;
        const total = ht + legendaH + 12 + plotH + 6 + hx + 4;
        garantir(total);
        desenharTitulo(sec.titulo, sec.descricao);
        const cores = [COR.navy, COR.serie2];
        // legenda
        let lx = px;
        series.forEach((s, i) => {
            doc.rect(lx, y + 1.5, 8, 8).fill(cores[i]);
            ctx.fonte('R', 8, COR.mudo).texto(s.nome, lx + 12, ctx.topoCentrado(y + 5.5), { lineBreak: false });
            lx += 12 + ctx.largura(s.nome) + 18;
        });
        avancar(legendaH + 12);
        const base = y + plotH;
        // grade e escala
        for (let k = 0; k <= ticks; k++) {
            const v = k * passo, gy = base - (v / topoEixo) * plotH;
            doc.moveTo(px, gy).lineTo(px + pw, gy).lineWidth(k === 0 ? 0.9 : 0.5).strokeColor(k === 0 ? COR.mudo : COR.linha).stroke();
            ctx.fonte('R', 7, COR.mudo);
            const tx = fmtTick(v);
            ctx.texto(tx, MARGEM, ctx.topoCentrado(gy), { width: eixoW - 8, align: 'right', lineBreak: false });
        }
        // colunas
        const nS = series.length, vao = nS > 1 ? 2 : 0;
        const grupoW = banda * (nS > 1 ? 0.72 : 0.56);
        const bw = Math.min(38, (grupoW - vao * (nS - 1)) / nS);
        const gw = bw * nS + vao * (nS - 1);
        rotulos.forEach((r, i) => {
            const gx = px + i * banda + (banda - gw) / 2;
            series.forEach((s, si) => {
                const v = s.valores[i];
                const h = (v / topoEixo) * plotH;
                const x = gx + si * (bw + vao);
                if (h > 0) doc.rect(x, base - Math.max(h, 0.8), bw, Math.max(h, 0.8)).fill(cores[si]);
                ctx.fonte('M', 6.8, COR.texto);
                const rotuloValor = fmt(v);
                const lw = ctx.largura(rotuloValor);
                if (lw <= bw + 6) ctx.texto(rotuloValor, x + bw / 2 - lw / 2, base - h - 10, { lineBreak: false });
            });
            ctx.fonte('R', 7.5, COR.texto);
            ctx.texto(r, px + i * banda + 2, base + 6, { width: banda - 4, align: 'center', height: hx, ellipsis: true });
        });
        avancar(plotH + 6 + hx + 4);
    }

    // -------- tabela
    function semRegistros(sec, ht) {
        garantir((ht ?? medirTitulo(sec.titulo, sec.descricao)) + 18);
        desenharTitulo(sec.titulo, sec.descricao);
        ctx.fonte('I', 9, COR.mudo).texto('Nenhum registro no recorte selecionado.', MARGEM, y, { width: CW });
        avancar(14);
    }

    function secTabela(sec) {
        const linhas = lista(sec.linhas).filter(l => l && typeof l === 'object');
        const ht = medirTitulo(sec.titulo, sec.descricao);
        espacoAntes();
        let colunas = lista(sec.colunas).filter(c => c && c.chave !== undefined);
        if (!colunas.length || !linhas.length) return semRegistros(sec, ht);
        const agrupar = sec.agrupar && linhas.some(l => sec.agrupar in l) ? String(sec.agrupar) : null;
        const colunaGrupo = agrupar ? colunas.find(c => c.chave === agrupar) : null;
        if (agrupar && colunas.length > 1) colunas = colunas.filter(c => c.chave !== agrupar); // o cabeçalho do grupo já mostra o valor
        const numerica = new Map(colunas.map(c => {
            const vals = linhas.map(l => l[c.chave]).filter(v => v !== null && v !== undefined && v !== '');
            return [c.chave, vals.length > 0 && vals.every(v => typeof v === 'number')];
        }));
        const alinhar = c => ({ esquerda: 'left', direita: 'right', centro: 'center' })[c.alinhamento] || (numerica.get(c.chave) ? 'right' : 'left');
        const pesos = colunas.map(c => (Number(c.largura) > 0 ? Number(c.largura) : 1));
        const somaPesos = pesos.reduce((a, b) => a + b, 0);
        const larguras = pesos.map(p => (CW * p) / somaPesos);
        const xs = larguras.map((_, i) => MARGEM + larguras.slice(0, i).reduce((a, b) => a + b, 0));
        const padX = 5, padY = 4.2;
        const corpoTam = d.paisagem ? 8.4 : 8.1;
        const rotuloCol = colunas.find(c => !numerica.get(c.chave))?.chave;
        const limiteLinha = util() - 80;

        function cortarAltura(str, largura, limite) {
            if (ctx.altura(str, largura) <= limite) return str;
            let a = 0, b = str.length;
            while (a < b) { const m = Math.ceil((a + b) / 2); if (ctx.altura(str.slice(0, m) + '…', largura) <= limite) a = m; else b = m - 1; }
            return str.slice(0, a).trimEnd() + '…';
        }
        function medirCelulas(valores, fonte) {
            ctx.fonte(fonte, corpoTam);
            let h = 0;
            const textos = colunas.map((c, i) => {
                let s = valores[i];
                const w = larguras[i] - 2 * padX;
                s = cortarAltura(s, w, limiteLinha);
                h = Math.max(h, ctx.altura(s, w));
                return s;
            });
            return { textos, h: h + 2 * padY };
        }

        // cabeçalho
        const cabecalhos = colunas.map(c => maiusculas(c.titulo ?? c.chave));
        ctx.fonte('M', 7);
        const hCab = Math.max(...cabecalhos.map((s, i) => ctx.altura(s, larguras[i] - 2 * padX, { characterSpacing: 0.3 }))) + 2 * 5;
        function desenharCabecalhoTabela() {
            doc.rect(MARGEM, y, CW, hCab).fill(COR.navy);
            ctx.fonte('M', 7, COR.branco);
            cabecalhos.forEach((s, i) => ctx.texto(s, xs[i] + padX, y + 5, { width: larguras[i] - 2 * padX, align: alinhar(colunas[i]), characterSpacing: 0.3 }));
            avancar(hCab);
        }

        // itens: grupos, linhas, subtotais e total
        const itens = [];
        const algumaNumerica = colunas.some(c => numerica.get(c.chave));
        function subtotal(rows, rotulo) {
            const valores = colunas.map(c => {
                if (numerica.get(c.chave)) {
                    const soma = rows.reduce((a, l) => a + (typeof l[c.chave] === 'number' ? l[c.chave] : 0), 0);
                    return fmtNumero(Math.round(soma * 100) / 100);
                }
                return c.chave === rotuloCol ? `Subtotal — ${rotulo}` : '';
            });
            itens.push({ tipo: 'subtotal', ...medirCelulas(valores, 'M') });
        }
        if (agrupar) {
            let i = 0;
            while (i < linhas.length) {
                const chave = fmtCelula(linhas[i][agrupar]);
                let j = i;
                while (j < linhas.length && fmtCelula(linhas[j][agrupar]) === chave) j++;
                const grupo = linhas.slice(i, j);
                const rotulo = colunaGrupo ? `${colunaGrupo.titulo ?? agrupar}: ${chave}` : chave;
                const contagem = `${nf0.format(grupo.length)} ${grupo.length === 1 ? 'registro' : 'registros'}`;
                ctx.fonte('B', 8.6);
                itens.push({ tipo: 'grupo', rotulo, contagem, h: ctx.altura(rotulo, CW - 2 * padX - 90) + 2 * 5.5 });
                grupo.forEach((l, k) => itens.push({ tipo: 'linha', zebra: k % 2 === 1, ...medirCelulas(colunas.map(c => fmtCelula(l[c.chave])), 'R') }));
                if (algumaNumerica) subtotal(grupo, chave);
                i = j;
            }
        } else {
            linhas.forEach((l, k) => itens.push({ tipo: 'linha', zebra: k % 2 === 1, ...medirCelulas(colunas.map(c => fmtCelula(l[c.chave])), 'R') }));
        }
        if (sec.totais && typeof sec.totais === 'object') {
            const valores = colunas.map(c => {
                const v = sec.totais[c.chave];
                if (v === undefined && c.chave === rotuloCol) return 'Total';
                return v === undefined ? '' : fmtCelula(v);
            });
            itens.push({ tipo: 'total', ...medirCelulas(valores, 'B') });
        }

        function desenharGrupo(it, continuacao) {
            doc.rect(MARGEM, y, CW, it.h).fill(COR.branco);
            doc.rect(MARGEM, y + 3, 2.5, it.h - 6).fill(COR.azul);
            ctx.fonte('B', 8.6, COR.navy).texto(it.rotulo + (continuacao ? ' (continuação)' : ''), MARGEM + padX + 4, y + 5.5, { width: CW - 2 * padX - 90 });
            ctx.fonte('R', 7.5, COR.mudo).texto(it.contagem, MARGEM + CW - 90 - padX, ctx.topoCentrado(y + it.h / 2), { width: 90, align: 'right', lineBreak: false });
            doc.moveTo(MARGEM, y + it.h).lineTo(MARGEM + CW, y + it.h).lineWidth(0.8).strokeColor(COR.navy).stroke();
            avancar(it.h);
        }
        function desenharLinha(it) {
            const estilo = {
                linha: { fonte: 'R', cor: COR.texto, fundo: it.zebra ? COR.fundo : null },
                subtotal: { fonte: 'M', cor: COR.navy, fundo: COR.subtotal },
                total: { fonte: 'B', cor: COR.navy, fundo: COR.subtotal },
            }[it.tipo];
            if (estilo.fundo) doc.rect(MARGEM, y, CW, it.h).fill(estilo.fundo);
            if (it.tipo === 'total') doc.moveTo(MARGEM, y).lineTo(MARGEM + CW, y).lineWidth(1.2).strokeColor(COR.navy).stroke();
            ctx.fonte(estilo.fonte, corpoTam, estilo.cor);
            it.textos.forEach((s, i) => { if (s) ctx.texto(s, xs[i] + padX, y + padY, { width: larguras[i] - 2 * padX, align: alinhar(colunas[i]) }); });
            const fim = y + it.h;
            if (it.tipo === 'total') doc.moveTo(MARGEM, fim).lineTo(MARGEM + CW, fim).lineWidth(1.2).strokeColor(COR.navy).stroke();
            else doc.moveTo(MARGEM, fim).lineTo(MARGEM + CW, fim).lineWidth(0.5).strokeColor(COR.linha).stroke();
            avancar(it.h);
        }

        const primeiro = itens[0].h + (itens[0].tipo === 'grupo' && itens[1] ? itens[1].h : 0);
        garantir(ht + hCab + primeiro);
        desenharTitulo(sec.titulo, sec.descricao);
        desenharCabecalhoTabela();
        let grupoAtual = null;
        itens.forEach((it, i) => {
            let precisa = it.h;
            if (it.tipo === 'grupo' && itens[i + 1]) precisa += itens[i + 1].h; // cabeçalho de grupo nunca fica sozinho
            if (!cabe(precisa)) {
                novaPagina();
                desenharContinuacao(sec.titulo);
                desenharCabecalhoTabela();
                if (grupoAtual && (it.tipo === 'linha' || it.tipo === 'subtotal')) desenharGrupo(grupoAtual, true);
            }
            if (it.tipo === 'grupo') { grupoAtual = it; desenharGrupo(it, false); return; }
            desenharLinha(it);
            if (it.tipo === 'subtotal') grupoAtual = null;
        });
    }

    // -------- texto corrido
    function quebrarLinhas(texto, largura) {
        const out = [];
        for (const par of ctx.t(texto).split('\n')) {
            let linha = '';
            for (const palavra of par.split(/\s+/).filter(Boolean)) {
                const teste = linha ? `${linha} ${palavra}` : palavra;
                if (doc.widthOfString(teste) <= largura) { linha = teste; continue; }
                if (linha) out.push(linha);
                let p = palavra;
                while (doc.widthOfString(p) > largura && p.length > 1) {
                    let k = p.length - 1;
                    while (k > 1 && doc.widthOfString(p.slice(0, k)) > largura) k--;
                    out.push(p.slice(0, k));
                    p = p.slice(k);
                }
                linha = p;
            }
            out.push(linha);
        }
        return out;
    }
    function secTexto(sec) {
        const paragrafos = lista(sec.paragrafos).map(p => String(p ?? '')).filter(p => p.trim());
        espacoAntes();
        ctx.fonte('R', 9.5);
        const lh = doc.currentLineHeight(true) + 2.4;
        garantir(medirTitulo(sec.titulo) + lh * 2);
        desenharTitulo(sec.titulo);
        paragrafos.forEach((p, i) => {
            ctx.fonte('R', 9.5, COR.texto);
            const linhasP = quebrarLinhas(p, CW);
            if (i) avancar(6);
            linhasP.forEach(l => {
                if (!cabe(lh)) novaPagina();
                ctx.fonte('R', 9.5, COR.texto);
                doc.text(l, MARGEM, y, { lineBreak: false });
                avancar(lh);
            });
        });
    }

    // -------- montagem
    novaPagina();
    blocoTitulo();
    for (const sec of d.secoes) {
        switch (sec.tipo) {
            case 'indicadores': secIndicadores(sec); break;
            case 'barras': secBarras(sec); break;
            case 'serie': secSerie(sec); break;
            case 'tabela': secTabela(sec); break;
            case 'texto': secTexto(sec); break;
            case 'quebra': if (!inicioDePagina || y > TOPO + 1) novaPagina(); break;
            default: break;
        }
    }

    // -------- rodapé e marca d'água em todas as páginas
    const { start, count } = doc.bufferedPageRange();
    const notas = [];
    // Identificação discreta da base de apresentação no rodapé (sem marca d'água nem selo de destaque).
    if (d.demonstrativo) notas.push({ texto: 'Base de apresentação, sem dados oficiais', cor: COR.mudo });
    if (d.confidencial) notas.push({ texto: 'Contém dados pessoais — uso restrito (LGPD)', cor: COR.navy });
    for (let i = start; i < start + count; i++) {
        doc.switchToPage(i);
        const pH = doc.page.height, pW = doc.page.width, cw = pW - 2 * MARGEM;
        const ly = pH - 44;
        doc.moveTo(MARGEM, ly).lineTo(MARGEM + cw, ly).lineWidth(0.6).strokeColor(COR.linha).stroke();
        ctx.fonte('M', 7.5, COR.texto);
        doc.text(ctx.t(`Página ${i - start + 1} de ${count}`), MARGEM + cw - 90, pH - 36.5, { width: 90, align: 'right', lineBreak: false });
        ctx.fonte('R', 7, COR.mudo);
        doc.text(ctx.caber(`Qualifica Vix · Prefeitura Municipal de Vitória · Emitido em ${emissao} por ${d.emitido_por}`, cw - 100), MARGEM, pH - 36, { lineBreak: false });
        let nx = MARGEM;
        notas.forEach((n, k) => {
            ctx.fonte('B', 7, n.cor);
            const txt = (k ? '·  ' : '') + n.texto;
            const s = ctx.caber(txt, MARGEM + cw - nx);
            doc.text(s, nx, pH - 26, { lineBreak: false, characterSpacing: n.cor === COR.ouroEscuro ? 0.3 : 0 });
            nx += doc.widthOfString(s, { characterSpacing: n.cor === COR.ouroEscuro ? 0.3 : 0 }) + 10;
        });
    }
    doc.end();
    return ctx.pronto;
}

// ---------------------------------------------------------------- certificado

async function renderCertificado(cert = {}, opts = {}) {
    const QRCode = require('qrcode');
    const validarUrl = String(opts.validarUrl || '');
    const demonstrativo = Boolean(opts.demonstrativo);
    const revogado = cert.status === 'revogado';
    const emitido = dataValida(cert.emitido_em) || new Date();
    const codigo = String(cert.codigo || '');
    const ctx = criarContexto({
        paisagem: true,
        info: {
            Title: `Certificado de conclusão ${codigo}`.trim(), Author: 'Qualifica Vix', Subject: `Certificado de conclusão — ${cert.curso || ''}`,
            Keywords: ['Qualifica Vix', 'certificado', codigo].filter(Boolean).join(', '), Creator: 'Qualifica Vix — Portal de Gestão Municipal',
            CreationDate: emitido, ModDate: emitido,
        },
    });
    const { doc } = ctx;
    doc.addPage();
    const W = doc.page.width, H = doc.page.height, cx = W / 2;

    // Moldura: filete navy externo, filete dourado interno e losangos nos cantos.
    doc.rect(18, 18, W - 36, H - 36).lineWidth(1.6).strokeColor(COR.navy).stroke();
    doc.rect(25, 25, W - 50, H - 50).lineWidth(0.6).strokeColor(COR.ouro).stroke();
    const losango = (x, y, r, cor) => doc.polygon([x, y - r], [x + r, y], [x, y + r], [x - r, y]).fill(cor);
    for (const [x, y] of [[25, 25], [W - 25, 25], [25, H - 25], [W - 25, H - 25]]) { losango(x, y, 5, COR.ouro); losango(x, y, 2, COR.navy); }

    // Logos centralizados.
    const hLogo = 34;
    const rP = ctx.razaoMarca('prefeitura'), rQ = ctx.razaoMarca('qualifica');
    const wP = rP * hLogo, wQ = rQ * hLogo, sep = wP && wQ ? 36 : 0;
    let lx = cx - (wP + sep + wQ) / 2;
    if (wP && ctx.marca('prefeitura', lx, 48, hLogo)) lx += wP;
    if (sep) { doc.moveTo(lx + sep / 2, 50).lineTo(lx + sep / 2, 48 + hLogo - 2).lineWidth(0.6).strokeColor(COR.linha).stroke(); lx += sep; }
    if (wQ) ctx.marca('qualifica', lx, 48, hLogo);
    if (demonstrativo) {
        ctx.fonte('B', 7, COR.vermelho);
        ctx.texto('DEMONSTRATIVO', W - 60 - 120, 40, { width: 120, align: 'right', lineBreak: false, characterSpacing: 1 });
    }

    const cw = W - 140;
    ctx.fonte('M', 8, COR.mudo).texto('PREFEITURA MUNICIPAL DE VITÓRIA · PROGRAMA QUALIFICA VIX', 70, 106, { width: cw, align: 'center', characterSpacing: 1.6, lineBreak: false });
    ctx.fonte('B', 27, COR.navy).texto('CERTIFICADO DE CONCLUSÃO', 70, 124, { width: cw, align: 'center', characterSpacing: 2.5, lineBreak: false });
    const oy = 171;
    doc.moveTo(cx - 70, oy).lineTo(cx - 9, oy).lineWidth(0.7).strokeColor(COR.ouro).stroke();
    doc.moveTo(cx + 9, oy).lineTo(cx + 70, oy).lineWidth(0.7).strokeColor(COR.ouro).stroke();
    losango(cx, oy, 3.5, COR.ouro);

    ctx.fonte('R', 12.5, COR.mudo).texto('Certificamos que', 70, 192, { width: cw, align: 'center', lineBreak: false });
    const nome = String(cert.nome || '—');
    const larguraNome = 640;
    let tn = 28;
    ctx.fonte('B', tn);
    while (tn > 16 && ctx.largura(nome) > larguraNome) { tn -= 1; ctx.fonte('B', tn); }
    ctx.fonte('B', tn, COR.navy);
    const hNome = ctx.altura(nome, larguraNome);
    ctx.texto(nome, cx - larguraNome / 2, 213, { width: larguraNome, align: 'center' });

    const horas = Number(cert.carga_horaria) || 0;
    const turma = [cert.turma_codigo, cert.local ? `(${cert.local})` : ''].filter(Boolean).join(' ');
    const corpo = `concluiu o curso ${cert.curso || '—'}, com carga horária de ${fmtNumero(horas)} ${horas === 1 ? 'hora' : 'horas'}, `
        + `realizado de ${fmtDiaIso(cert.periodo_inicio)} a ${fmtDiaIso(cert.periodo_fim)}${turma ? ` na turma ${turma}` : ''}, `
        + 'no programa Qualifica Vix da Prefeitura Municipal de Vitória.';
    const qr = 88;
    const qrX = W - 62 - qr, qrY = H - 50 - qr - 14;
    const corpoY = 213 + hNome + 14;
    const corpoW = 600;
    let tc = 12.5;
    ctx.fonte('R', tc);
    while (tc > 9.5 && ctx.altura(corpo, corpoW, { lineGap: 4 }) > qrY - 18 - corpoY) { tc -= 0.5; ctx.fonte('R', tc); }
    ctx.fonte('R', tc, COR.texto).texto(corpo, cx - corpoW / 2, corpoY, { width: corpoW, align: 'center', lineGap: 4 });

    // Validação: QR, código e endereço.
    try {
        const png = await QRCode.toBuffer(validarUrl || codigo || 'Qualifica Vix', { errorCorrectionLevel: 'M', margin: 1, width: 300 });
        doc.image(png, qrX, qrY, { width: qr, height: qr });
    } catch {
        doc.rect(qrX, qrY, qr, qr).lineWidth(0.6).strokeColor(COR.linha).stroke();
    }
    ctx.fonte('B', 9, COR.navy).texto(codigo, qrX - 20, qrY + qr + 4, { width: qr + 40, align: 'center', characterSpacing: 0.8, lineBreak: false });
    const bw = 250, bx = qrX - 18 - bw;
    ctx.fonte('R', 8);
    const confira = `Confira a autenticidade em ${validarUrl}`;
    const hConf = ctx.altura(confira, bw, { lineGap: 1.5 });
    const byBase = qrY + qr - hConf;
    ctx.fonte('M', 6.8, COR.mudo).texto('VALIDAÇÃO ONLINE', bx, byBase - 13, { width: bw, align: 'right', characterSpacing: 0.7, lineBreak: false });
    ctx.fonte('R', 8, COR.mudo).texto(confira, bx, byBase, { width: bw, align: 'right', lineGap: 1.5, link: validarUrl || undefined });

    // Bloco inferior esquerdo: local e data, revogação e nota de homologação (sem assinaturas).
    const ex = 62, ew = bx - ex - 20;
    let ey = qrY + 18;
    if (revogado) {
        const motivo = cert.motivo_revogacao ? `Certificado revogado. Motivo: ${cert.motivo_revogacao}` : 'Certificado revogado.';
        ctx.fonte('M', 8.5, COR.vermelho);
        const hm = ctx.altura(motivo, ew);
        ctx.texto(motivo, ex, ey - hm - 6, { width: ew });
    }
    ctx.fonte('M', 10, COR.texto).texto(`Vitória (ES), ${fmtDataExtenso(emitido)}.`, ex, ey, { width: ew });
    ey += 18;
    ctx.fonte('R', 8, COR.mudo).texto(`Carga horária: ${fmtNumero(horas)} ${horas === 1 ? 'hora' : 'horas'} · Código ${codigo}`, ex, ey, { width: ew });
    ey += 16;
    doc.rect(ex, ey, 28, 1).fill(COR.ouro);
    ey += 7;
    ctx.fonte('I', 7.5, COR.mudo).texto('Assinatura e validade oficial dependem de homologação pela Prefeitura Municipal de Vitória.', ex, ey, { width: ew });

    if (revogado) {
        const sx = cx, sy = 318;
        doc.save();
        doc.rotate(-12, { origin: [sx, sy] });
        ctx.fonte('B', 46);
        const tw = ctx.largura('REVOGADO', { characterSpacing: 6 });
        const rw = tw + 40, rh = 66;
        doc.strokeOpacity(0.85).fillOpacity(0.85);
        doc.roundedRect(sx - rw / 2, sy - rh / 2, rw, rh, 6).lineWidth(3).strokeColor(COR.vermelho).stroke();
        doc.roundedRect(sx - rw / 2 + 5, sy - rh / 2 + 5, rw - 10, rh - 10, 4).lineWidth(0.8).strokeColor(COR.vermelho).stroke();
        ctx.fonte('B', 46, COR.vermelho);
        doc.fillOpacity(0.85);
        ctx.texto('REVOGADO', sx - tw / 2, ctx.topoCentrado(sy), { lineBreak: false, characterSpacing: 6 });
        doc.restore();
    }
    if (demonstrativo) ctx.marcaDagua('DOCUMENTO DEMONSTRATIVO — SEM VALIDADE OFICIAL', { cor: COR.vermelho, opacidade: 0.09, fracao: 0.74, maxTamanho: 40 });

    doc.end();
    return ctx.pronto;
}

module.exports = { renderRelatorio, renderCertificado, _interno: { limparTexto, fmtDataHora, fmtDiaIso, fmtNumero, fmtPercentual } };
