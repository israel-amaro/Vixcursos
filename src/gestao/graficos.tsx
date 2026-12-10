// Gráficos leves em SVG/HTML. Paleta validada (scripts do skill dataviz): série 1 #0a6aa1, série 2 #c98b2c.
// Regras: um eixo, barras finas com ponta arredondada de 4px ancoradas na base, legenda para 2+ séries,
// rótulos seletivos, dica ao passar o mouse/foco e tabela equivalente para leitores de tela.
import { useState } from 'react';
import type { ReactNode } from 'react';

export const CORES = ['#0a6aa1', '#c98b2c'];
const fmtN = (v: number) => v.toLocaleString('pt-BR');

function useDica() {
  const [dica, setDica] = useState<{ x: number; y: number; conteudo: ReactNode } | null>(null);
  const mostrar = (e: { clientX: number; clientY: number }, conteudo: ReactNode) => setDica({ x: e.clientX + 14, y: e.clientY + 14, conteudo });
  const doFoco = (el: Element, conteudo: ReactNode) => { const r = el.getBoundingClientRect(); setDica({ x: r.right + 8, y: r.top, conteudo }); };
  const elemento = dica && <div className="g-dica" style={{ left: Math.min(dica.x, window.innerWidth - 270), top: Math.min(dica.y, window.innerHeight - 80) }} role="tooltip">{dica.conteudo}</div>;
  return { mostrar, doFoco, esconder: () => setDica(null), elemento };
}

// Barras horizontais: magnitude por categoria (uma série, sem legenda: o título nomeia).
export function BarrasH({ itens, formato = 'numero', limite = 10, rotulo }: { itens: { rotulo: string; valor: number; href?: string }[]; formato?: 'numero' | 'percentual'; limite?: number; rotulo: string }) {
  const lista = itens.slice(0, limite);
  const max = Math.max(...lista.map(i => i.valor), formato === 'percentual' ? 1 : 0, 1);
  const f = (v: number) => (formato === 'percentual' ? `${Math.round(v * 100)}%` : fmtN(v));
  if (!lista.length) return <p style={{ color: 'var(--g-muted)', margin: 0 }}>Sem dados no recorte.</p>;
  return <div className="g-hbar" role="list" aria-label={rotulo}>
    {lista.map(i => <div className="g-hbar-linha" role="listitem" key={i.rotulo} title={`${i.rotulo}: ${f(i.valor)}`}>
      <span className="rot">{i.href ? <a href={i.href}>{i.rotulo}</a> : i.rotulo}</span>
      <span className="trilho"><i style={{ width: `${(i.valor / max) * 100}%` }} /></span>
      <span className="val">{f(i.valor)}</span>
    </div>)}
    {itens.length > limite && <small style={{ color: 'var(--g-muted)' }}>+ {itens.length - limite} categoria(s) com valores menores</small>}
  </div>;
}

// Colunas agrupadas (até 2 séries) ao longo do tempo.
export function Colunas({ rotulos, series, altura = 220, rotulo }: { rotulos: string[]; series: { nome: string; valores: number[] }[]; altura?: number; rotulo: string }) {
  const dica = useDica();
  const L = 720, topo = 14, base = altura - 26, esq = 34;
  const max = Math.max(1, ...series.flatMap(s => s.valores));
  const passo = Math.pow(10, Math.floor(Math.log10(max)));
  const teto = Math.ceil(max / passo) * passo;
  const marcas = [0, 0.25, 0.5, 0.75, 1].map(f => Math.round(teto * f));
  const banda = (L - esq) / rotulos.length;
  const larg = Math.min(18, (banda - 10) / series.length - 2);
  const y = (v: number) => base - (v / teto) * (base - topo);
  const ultimo = rotulos.length - 1;
  return <div className="g-grafico">
    <svg viewBox={`0 0 ${L} ${altura}`} role="img" aria-label={rotulo}>
      {marcas.map(m => <g key={m}><line className="grade" x1={esq} x2={L} y1={y(m)} y2={y(m)} /><text x={esq - 6} y={y(m) + 4} textAnchor="end">{fmtN(m)}</text></g>)}
      <line className="eixo" x1={esq} x2={L} y1={base} y2={base} />
      {rotulos.map((r, i) => {
        const x0 = esq + i * banda + (banda - (larg + 2) * series.length) / 2;
        const conteudo = <><b>{r}</b>{series.map(s => <div key={s.nome}>{s.nome}: {fmtN(s.valores[i])}</div>)}</>;
        return <g key={r} className="alvo" tabIndex={0} onMouseMove={e => dica.mostrar(e, conteudo)} onMouseLeave={dica.esconder} onFocus={e => dica.doFoco(e.currentTarget, conteudo)} onBlur={dica.esconder} aria-label={`${r}: ${series.map(s => `${s.nome} ${s.valores[i]}`).join(', ')}`}>
          <rect x={esq + i * banda} y={topo} width={banda} height={base - topo} fill="transparent" />
          {series.map((s, k) => {
            const v = s.valores[i], h = Math.max(v ? 2 : 0, base - y(v));
            const x = x0 + k * (larg + 2);
            return <path key={s.nome} className="marca" fill={CORES[k]} d={h > 4 ? `M${x},${base}V${base - h + 4}q0,-4 4,-4h${larg - 8}q4,0 4,4V${base}Z` : `M${x},${base}v${-h}h${larg}v${h}Z`} />;
          })}
          <text x={esq + i * banda + banda / 2} y={altura - 8} textAnchor="middle">{r}</text>
          {i === ultimo && series[0] && <text x={x0 + larg / 2} y={y(series[0].valores[i]) - 6} textAnchor="middle" style={{ fill: 'var(--g-text)', fontWeight: 600 }}>{fmtN(series[0].valores[i])}</text>}
        </g>;
      })}
    </svg>
    {series.length > 1 && <div className="g-legenda">{series.map((s, k) => <span key={s.nome}><i style={{ background: CORES[k] }} />{s.nome}</span>)}</div>}
    <div className="g-sr"><table><caption>{rotulo}</caption><thead><tr><th>Período</th>{series.map(s => <th key={s.nome}>{s.nome}</th>)}</tr></thead>
      <tbody>{rotulos.map((r, i) => <tr key={r}><td>{r}</td>{series.map(s => <td key={s.nome}>{s.valores[i]}</td>)}</tr>)}</tbody></table></div>
    {dica.elemento}
  </div>;
}

// Funil: etapas sucessivas com conversão relativa ao início.
export function Funil({ etapas }: { etapas: { rotulo: string; total: number }[] }) {
  const inicio = etapas[0]?.total || 0;
  return <div className="g-funil" role="list" aria-label="Funil do atendimento">{etapas.map(e =>
    <div className="g-funil-etapa" role="listitem" key={e.rotulo}>
      <span>{e.rotulo}</span>
      <span className="trilho"><i style={{ width: `${inicio ? (e.total / inicio) * 100 : 0}%` }} /></span>
      <span className="val"><b className="g-num">{fmtN(e.total)}</b><small>{inicio ? `${Math.round((e.total / inicio) * 100)}%` : ''}</small></span>
    </div>)}</div>;
}

// Composição em uma barra (partes de um todo), com legenda e rótulos.
export function Composicao({ partes }: { partes: { rotulo: string; valor: number; cor: string }[] }) {
  const total = partes.reduce((s, p) => s + p.valor, 0) || 1;
  return <div>
    <div style={{ display: 'flex', gap: 2, height: 12, borderRadius: 6, overflow: 'hidden', background: 'var(--g-sunken)' }} role="img" aria-label={partes.map(p => `${p.rotulo}: ${p.valor}`).join(', ')}>
      {partes.filter(p => p.valor).map(p => <i key={p.rotulo} title={`${p.rotulo}: ${fmtN(p.valor)}`} style={{ width: `${(p.valor / total) * 100}%`, background: p.cor }} />)}
    </div>
    <div className="g-legenda">{partes.map(p => <span key={p.rotulo}><i style={{ background: p.cor }} />{p.rotulo} <b className="g-num">{fmtN(p.valor)}</b></span>)}</div>
  </div>;
}
