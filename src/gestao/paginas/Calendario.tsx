// Calendário: aulas de cada turma (mesma regra de dominio.js/aulasDaTurma), janelas de inscrição pelo chatbot
// e marcos de início e término. Grade mensal no computador; agenda por padrão em telas pequenas.
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../api';
import { Dialogo, ErroCarga, EsqueletoPagina, Pagina, Segmento, Vazio, useCarregar, useFiltros } from '../ui';

type Turma = {
  id: number; nome: string; codigo: string; fase: string; local: string | null; local_id: number; instrutor: string | null; instrutor_id: number | null; catalogo_id: number;
  data_inicio: string | null; data_termino: string | null; dias_semana: number[]; horario_inicio: string | null; horario_termino: string | null;
  abertura: string | null; encerramento_inscricao: string | null; carga_horaria: number | null;
};
type Opcoes = { hoje: string; cursos: { id: number; nome: string }[]; locais: { id: number; nome: string }[]; instrutores: { id: number; nome: string }[]; turmas: { id: number; nome: string; codigo: string }[] };
type Tipo = 'aula' | 'inscricao' | 'marco';
type Evento = { data: string; tipo: Tipo; turma: Turma; titulo: string; detalhe: string; hora: string; ordem: number };

const DIA = 86400000;
const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const CAMADAS: { id: Tipo; rotulo: string; cor: string; fundo: string }[] = [
  { id: 'aula', rotulo: 'Aulas', cor: 'var(--g-blue)', fundo: 'var(--g-blue-50)' },
  { id: 'inscricao', rotulo: 'Inscrições', cor: 'var(--g-gold)', fundo: 'var(--g-gold-50)' },
  { id: 'marco', rotulo: 'Início e término', cor: 'var(--g-faint)', fundo: 'var(--g-neutral-50)' },
];
const minutos = (h?: string | null) => { const m = /^(\d{2}):(\d{2})/.exec(h || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const utc = (d: string) => Date.parse(`${d}T12:00:00Z`);

// Espelha server/gestao/dominio.js#aulasDaTurma: dias da semana no período, limitado pela carga horária.
function aulasDaTurma(t: Turma) {
  if (!t.data_inicio || !t.data_termino || t.data_termino < t.data_inicio) return [];
  const dias = t.dias_semana && t.dias_semana.length ? t.dias_semana : [1, 2, 3, 4, 5];
  const duracao = (minutos(t.horario_termino) ?? 0) - (minutos(t.horario_inicio) ?? 0);
  const limite = t.carga_horaria && duracao > 0 ? Math.ceil((Number(t.carga_horaria) * 60) / duracao) : Infinity;
  const datas: string[] = [];
  for (let x = utc(t.data_inicio); x <= utc(t.data_termino) && datas.length < limite && datas.length < 400; x += DIA) if (dias.includes(new Date(x).getUTCDay())) datas.push(iso(x));
  return datas;
}
const mesDe = (d: string) => d.slice(0, 7);
const somarMes = (m: string, n: number) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 15)); return d.toISOString().slice(0, 7); };
const nomeMes = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const diaExtenso = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const hhmm = (h?: string | null) => (h ? h.slice(0, 5) : '');

function usePequena() {
  const [pequena, setPequena] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => { const m = window.matchMedia('(max-width: 640px)'); const f = () => setPequena(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return pequena;
}

export default function Calendario() {
  const pequena = usePequena();
  const { valores: f, definir, limpar, ativos } = useFiltros('calendario', { mes: '', vista: '', turma: '', curso: '', local: '', instrutor: '', ocultas: '' });
  const turmas = useCarregar(s => api<Turma[]>('/api/gestao/turmas', { sinal: s }), []);
  const opcoes = useCarregar(s => api<Opcoes>('/api/gestao/opcoes', { sinal: s }), []);
  const [dia, setDia] = useState<string | null>(null);

  const hoje = opcoes.dados?.hoje || new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const mes = /^\d{4}-\d{2}$/.test(f.mes) ? f.mes : mesDe(hoje);
  const vista = (f.vista || (pequena ? 'agenda' : 'mes')) as 'mes' | 'agenda';
  const ocultas = new Set(f.ocultas.split(',').filter(Boolean));

  const eventos = useMemo(() => {
    const out: Evento[] = [];
    for (const t of turmas.dados || []) {
      if (['cancelada', 'arquivada'].includes(t.fase)) continue;
      if ((f.turma && t.id !== Number(f.turma)) || (f.curso && t.catalogo_id !== Number(f.curso)) || (f.local && t.local_id !== Number(f.local)) || (f.instrutor && t.instrutor_id !== Number(f.instrutor))) continue;
      const rot = t.codigo || t.nome;
      const aulas = aulasDaTurma(t);
      aulas.forEach((d, n) => out.push({ data: d, tipo: 'aula', turma: t, hora: hhmm(t.horario_inicio), ordem: 3, titulo: `${hhmm(t.horario_inicio)} ${rot}`,
        detalhe: `${t.nome} · aula ${n + 1} de ${aulas.length} · ${hhmm(t.horario_inicio)}–${hhmm(t.horario_termino)}${t.local ? ` · ${t.local}` : ''}${t.instrutor ? ` · ${t.instrutor}` : ''}` }));
      if (t.abertura) out.push({ data: t.abertura, tipo: 'inscricao', turma: t, hora: '', ordem: 1, titulo: `Abrem inscrições · ${rot}`, detalhe: `${t.nome}: inscrições pelo chatbot de ${t.abertura.split('-').reverse().join('/')} a ${(t.encerramento_inscricao || '').split('-').reverse().join('/') || '—'}` });
      if (t.encerramento_inscricao) out.push({ data: t.encerramento_inscricao, tipo: 'inscricao', turma: t, hora: '', ordem: 1, titulo: `Encerram inscrições · ${rot}`, detalhe: `${t.nome}: último dia de inscrição pelo chatbot` });
      if (t.data_inicio) out.push({ data: t.data_inicio, tipo: 'marco', turma: t, hora: '', ordem: 0, titulo: `Início · ${rot}`, detalhe: `${t.nome}: primeira aula` });
      if (t.data_termino) out.push({ data: t.data_termino, tipo: 'marco', turma: t, hora: '', ordem: 0, titulo: `Término · ${rot}`, detalhe: `${t.nome}: último dia de aula` });
    }
    return out.sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem || a.hora.localeCompare(b.hora) || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  }, [turmas.dados, f.turma, f.curso, f.local, f.instrutor]);

  const porDia = useMemo(() => {
    const m = new Map<string, Evento[]>();
    for (const e of eventos) { if (ocultas.has(e.tipo)) continue; const l = m.get(e.data) || []; l.push(e); m.set(e.data, l); }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventos, f.ocultas]);

  // Grade de 6 semanas (ou 5) a partir do domingo anterior ao dia 1.
  const celulas = useMemo(() => {
    const inicio = utc(`${mes}-01`);
    const primeiro = inicio - new Date(inicio).getUTCDay() * DIA;
    const fimMes = utc(`${somarMes(mes, 1)}-01`) - DIA;
    const total = Math.ceil(((fimMes - primeiro) / DIA + 1) / 7) * 7;
    return Array.from({ length: total }, (_, i) => iso(primeiro + i * DIA));
  }, [mes]);
  const doMes = [...porDia.entries()].filter(([d]) => mesDe(d) === mes).sort((a, b) => a[0].localeCompare(b[0]));
  const contagem = (tipo: Tipo) => doMes.reduce((s, [, l]) => s + l.filter(e => e.tipo === tipo).length, 0);
  const alternarCamada = (id: Tipo) => { const n = new Set(ocultas); if (n.has(id)) n.delete(id); else n.add(id); definir({ ocultas: [...n].join(',') }); };
  const turmasFiltro = (opcoes.dados?.turmas || []).filter(t => !f.curso || (turmas.dados || []).some(x => x.id === t.id && x.catalogo_id === Number(f.curso)));
  const erro = turmas.erro || opcoes.erro;
  const filtrando = ativos.some(k => ['turma', 'curso', 'local', 'instrutor'].includes(k));

  const evento = (e: Evento, compacto = true): ReactNode => <Link key={`${e.tipo}-${e.turma.id}-${e.titulo}`} to={`/turmas/${e.turma.id}`} className={`g-cal-ev ${e.tipo}`} title={e.detalhe}>
    {compacto ? e.titulo : <><b style={{ fontWeight: 600 }}>{e.titulo}</b><span style={{ display: 'block', whiteSpace: 'normal', opacity: .85 }}>{e.detalhe}</span></>}
  </Link>;

  return <Pagina titulo="Calendário" subtitulo="Aulas, janelas de inscrição pelo chatbot e marcos das turmas. As datas de aula seguem os dias da semana e a carga horária de cada turma."
    acoes={<Segmento rotulo="Visualização" valor={vista} aoMudar={v => definir({ vista: v })} opcoes={[{ id: 'mes', rotulo: 'Mês' }, { id: 'agenda', rotulo: 'Agenda' }]} />}>
    {erro && <ErroCarga erro={erro} tentar={() => { turmas.recarregar(); opcoes.recarregar(); }} />}
    <div className="g-filtros">
      <select className="g-select" value={f.curso} onChange={e => definir({ curso: e.target.value, turma: '' })} aria-label="Curso">
        <option value="">Todos os cursos</option>{opcoes.dados?.cursos.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </select>
      <select className="g-select" value={f.turma} onChange={e => definir({ turma: e.target.value })} aria-label="Turma">
        <option value="">Todas as turmas</option>{turmasFiltro.map(t => <option key={t.id} value={t.id}>{t.codigo} · {t.nome}</option>)}
      </select>
      <select className="g-select" value={f.local} onChange={e => definir({ local: e.target.value })} aria-label="Unidade">
        <option value="">Todas as unidades</option>{opcoes.dados?.locais.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
      </select>
      <select className="g-select" value={f.instrutor} onChange={e => definir({ instrutor: e.target.value })} aria-label="Instrutor">
        <option value="">Todos os instrutores</option>{opcoes.dados?.instrutores.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}
      </select>
      {filtrando && <button className="g-btn peq fantasma" onClick={() => definir({ turma: '', curso: '', local: '', instrutor: '' })}>Limpar filtros</button>}
    </div>

    <div className="g-card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', flexWrap: 'wrap', borderBottom: '1px solid var(--g-border)' }}>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <button className="g-btn icone" onClick={() => definir({ mes: somarMes(mes, -1) })} aria-label="Mês anterior"><ChevronLeft /></button>
          <button className="g-btn icone" onClick={() => definir({ mes: somarMes(mes, 1) })} aria-label="Próximo mês"><ChevronRight /></button>
          <button className="g-btn" onClick={() => definir({ mes: '' })} disabled={mes === mesDe(hoje)}>Hoje</button>
        </div>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 650, textTransform: 'capitalize', minWidth: 150 }} aria-live="polite">{nomeMes(mes)}</h2>
        <div role="group" aria-label="Camadas do calendário" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
          {CAMADAS.map(c => <button key={c.id} type="button" className="g-btn peq" aria-pressed={!ocultas.has(c.id)} onClick={() => alternarCamada(c.id)}
            style={ocultas.has(c.id) ? { color: 'var(--g-faint)', textDecoration: 'line-through' } : { background: c.fundo, borderColor: c.cor }}>
            <i aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: ocultas.has(c.id) ? 'var(--g-border-strong)' : c.cor, display: 'inline-block' }} />
            {c.rotulo} <span className="g-num" style={{ color: 'var(--g-muted)', fontWeight: 500 }}>{ocultas.has(c.id) ? '' : contagem(c.id)}</span>
          </button>)}
        </div>
      </div>

      {(turmas.carregando && !turmas.dados) ? <div style={{ padding: 16 }}><EsqueletoPagina linhas={6} /></div>
        : vista === 'mes' ? <div style={{ overflowX: 'auto' }}>
          <div className="g-cal" style={{ borderLeft: 0, minWidth: pequena ? 0 : 700 }}>
            {SEMANA.map(s => <div key={s} className="cab" aria-hidden>{s}</div>)}
            {celulas.map(d => {
              const lista = porDia.get(d) || [];
              const fora = mesDe(d) !== mes;
              const classe = [fora ? 'fora' : '', d === hoje ? 'hoje' : ''].filter(Boolean).join(' ');
              return <div key={d} className={classe}>
                <button type="button" className="dia" onClick={() => setDia(d)} aria-label={`${diaExtenso(d)}${d === hoje ? ' (hoje)' : ''}: ${lista.length ? `${lista.length} evento(s)` : 'sem eventos'}`} aria-current={d === hoje ? 'date' : undefined}
                  style={{ border: 0, cursor: 'pointer', background: d === hoje ? undefined : 'transparent', color: d === hoje ? undefined : 'inherit', font: 'inherit', fontWeight: 600, fontSize: 12 }}>{Number(d.slice(8))}</button>
                {lista.slice(0, 3).map(e => evento(e))}
                {lista.length > 3 && <button type="button" className="g-cal-mais" onClick={() => setDia(d)} style={{ border: 0, background: 'none', cursor: 'pointer' }}>+{lista.length - 3} mais</button>}
              </div>;
            })}
          </div>
        </div>
        : doMes.length ? <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>{doMes.map(([d, lista]) =>
          <li key={d} style={{ display: 'grid', gridTemplateColumns: '64px minmax(0,1fr)', gap: 12, padding: '12px 14px', borderBottom: '1px solid #eef2f5', background: d === hoje ? 'var(--g-blue-50)' : undefined }}>
            <div style={{ textAlign: 'center' }} aria-current={d === hoje ? 'date' : undefined}>
              <div style={{ fontSize: 11.5, color: 'var(--g-muted)', fontWeight: 600, textTransform: 'uppercase' }}>{SEMANA[new Date(utc(d)).getUTCDay()]}</div>
              <div className="g-num" style={{ fontSize: 22, fontWeight: 650, lineHeight: 1.1, color: d === hoje ? 'var(--g-navy)' : undefined }}>{Number(d.slice(8))}</div>
              {d === hoje && <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--g-navy)' }}>Hoje</div>}
            </div>
            <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>{lista.map(e => evento(e, false))}</div>
          </li>)}</ol>
          : <Vazio icone={<CalendarDays aria-hidden />} titulo="Nada neste mês" texto={filtrando || ocultas.size ? 'Nenhum evento para os filtros e camadas escolhidos.' : 'Não há aulas, inscrições ou marcos neste mês.'}
            acao={filtrando || ocultas.size ? <button className="g-btn" onClick={limpar}>Limpar filtros e camadas</button> : undefined} />}
    </div>
    <p style={{ fontSize: 12.5, color: 'var(--g-muted)', marginTop: 10 }}>Turmas canceladas e arquivadas não aparecem. Reagendamentos já se refletem nas datas da turma. Clique em um evento para abrir a turma.</p>

    <Dialogo aberto={Boolean(dia)} aoFechar={() => setDia(null)} titulo={dia ? diaExtenso(dia) : ''} descricao={dia ? `${(porDia.get(dia) || []).length} evento(s)` : undefined}>
      {dia && ((porDia.get(dia) || []).length ? <div style={{ display: 'grid', gap: 6 }}>{(porDia.get(dia) || []).map(e => evento(e, false))}</div>
        : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Nenhum evento neste dia com as camadas e filtros atuais.</p>)}
    </Dialogo>
  </Pagina>;
}
