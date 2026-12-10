import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { api, ErroApi, fmt } from '../api';
import { Alerta, Campo, EsqueletoPagina, Pagina, Segmento, useAviso, useCarregar } from '../ui';
import type { Turma } from './Turmas';
import { hojeVix } from './VisaoGeral';

type Opcoes = { cursos: { id: number; nome: string; status: string; carga_horaria: number; modalidade_id: number; frequencia_minima: number }[]; locais: { id: number; nome: string }[]; modalidades: { id: number; nome: string }[]; instrutores: { id: number; nome: string; ativo: boolean; especialidades: string[] }[] };
type Validacao = { erros: string[]; avisos: string[]; aulas: number; primeira?: string; ultima?: string; horas_previstas: number };
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PASSOS = ['Curso', 'Local e agenda', 'Vagas e inscrições', 'Revisão e publicação'];
const mais = (dia: string, n: number) => new Date(Date.parse(dia + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

export default function TurmaAssistente() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const aviso = useAviso();
  const opcoes = useCarregar(s => api<Opcoes>('/api/gestao/opcoes', { sinal: s }), []);
  const existente = useCarregar(s => id ? api<{ turma: Turma & { observacoes: string } }>(`/api/gestao/turmas/${id}`, { sinal: s }) : Promise.resolve(null), [id]);
  const hoje = hojeVix();
  const [passo, setPasso] = useState(0);
  const [f, setF] = useState<Record<string, string | number | number[] | null>>({
    catalogo_id: Number(params.get('curso')) || '', nome: '', local_id: '', modalidade_id: 1, instrutor_id: '', vagas: 20,
    data_inicio: mais(hoje, 21), data_termino: mais(hoje, 56), dias_semana: [1, 3, 5], horario_inicio: '14:00', horario_termino: '17:00', carga_horaria: '',
    data_abertura_inscricao: hoje, data_encerramento_inscricao: mais(hoje, 14), observacoes: '', publicacao: 'rascunho', data_publicacao: '',
  });
  const [validacao, setValidacao] = useState<Validacao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [avisosConfirmados, setAvisosConfirmados] = useState(false);
  useEffect(() => {
    const t = existente.dados?.turma;
    if (!t) return;
    setF({ catalogo_id: t.catalogo_id, nome: t.nome, local_id: t.local_id, modalidade_id: (t as unknown as { modalidade_id: number }).modalidade_id || 1, instrutor_id: t.instrutor_id ?? '', vagas: t.vagas, data_inicio: t.data_inicio, data_termino: t.data_termino,
      dias_semana: t.dias_semana, horario_inicio: t.horario_inicio, horario_termino: t.horario_termino, carga_horaria: t.carga_horaria || '', data_abertura_inscricao: t.abertura || '', data_encerramento_inscricao: t.encerramento_inscricao || '', observacoes: t.observacoes || '', publicacao: 'rascunho', data_publicacao: '' });
  }, [existente.dados]);
  const curso = opcoes.dados?.cursos.find(c => c.id === Number(f.catalogo_id));
  const corpo = useMemo(() => ({ ...f, id: id ? Number(id) : undefined, catalogo_id: Number(f.catalogo_id) || undefined, local_id: Number(f.local_id) || undefined, modalidade_id: Number(f.modalidade_id), instrutor_id: f.instrutor_id === '' ? null : Number(f.instrutor_id), vagas: Number(f.vagas), carga_horaria: f.carga_horaria === '' ? curso?.carga_horaria : Number(f.carga_horaria), nome: f.nome || undefined, data_publicacao: f.publicacao === 'agendar' && f.data_publicacao ? new Date(String(f.data_publicacao)).toISOString() : undefined }), [f, id, curso]);
  useEffect(() => {
    if (passo < 1 || !corpo.catalogo_id || !corpo.local_id) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => api<Validacao>('/api/gestao/turmas/validar', { metodo: 'POST', corpo, sinal: ctrl.signal }).then(v => { setValidacao(v); setAvisosConfirmados(false); }).catch(e => { if (e.name !== 'AbortError') setValidacao({ erros: [(e as Error).message], avisos: [], aulas: 0, horas_previstas: 0 }); }), 350);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [JSON.stringify(corpo), passo]); // eslint-disable-line react-hooks/exhaustive-deps
  const definir = (k: string, v: string | number | number[] | null) => setF(x => ({ ...x, [k]: v }));
  if (!opcoes.dados || (id && !existente.dados)) return <EsqueletoPagina />;
  const podeAvancar = [Boolean(curso), Boolean(f.local_id) && (f.dias_semana as number[]).length > 0, Number(f.vagas) > 0, true][passo];
  async function salvar() {
    setSalvando(true);
    try {
      const r = await api<{ id?: number }>(id ? `/api/gestao/turmas/${id}` : '/api/gestao/turmas', { metodo: id ? 'PUT' : 'POST', corpo: { ...corpo, confirmar_avisos: avisosConfirmados } });
      aviso.ok(id ? 'Turma atualizada.' : f.publicacao === 'publicar' ? 'Turma criada e publicada: o chatbot já oferece esta turma.' : 'Turma criada.');
      navegar(`/turmas/${id || r.id}`);
    } catch (e) {
      const err = e as ErroApi;
      if (err.code === 'avisos') aviso.erro('Revise e confirme os avisos antes de salvar.'); else aviso.erro(e);
    } finally { setSalvando(false); }
  }
  const resumo: [string, string][] = [
    ['Curso', curso?.nome || '—'], ['Nome no site', String(f.nome || curso?.nome || '—')], ['Unidade', opcoes.dados.locais.find(l => l.id === Number(f.local_id))?.nome || '—'],
    ['Modalidade', opcoes.dados.modalidades.find(m => m.id === Number(f.modalidade_id))?.nome || '—'], ['Instrutor', opcoes.dados.instrutores.find(i => i.id === Number(f.instrutor_id))?.nome || 'A definir'],
    ['Aulas', `${fmt.data(String(f.data_inicio))} a ${fmt.data(String(f.data_termino))} · ${(f.dias_semana as number[]).map(d => DIAS[d]).join(', ')} · ${f.horario_inicio}–${f.horario_termino}`],
    ['Carga horária', `${corpo.carga_horaria || '—'} h${validacao ? ` · ${validacao.aulas} aulas (${validacao.horas_previstas} h previstas)` : ''}`], ['Vagas', String(f.vagas)],
    ['Inscrições pelo chatbot', `${fmt.data(String(f.data_abertura_inscricao))} a ${fmt.data(String(f.data_encerramento_inscricao))}`],
  ];
  return <Pagina titulo={id ? 'Editar turma' : 'Nova turma'} subtitulo="Assistente guiado: o servidor confere datas, conflitos de horário do instrutor e da unidade, carga horária e capacidade antes de salvar."
    migalhas={[{ rotulo: 'Turmas', href: '/admin/turmas' }, { rotulo: id ? 'Editar' : 'Nova turma' }]}>
    <ol style={{ display: 'flex', gap: 8, listStyle: 'none', padding: 0, margin: '0 0 18px', flexWrap: 'wrap' }} aria-label="Etapas">{PASSOS.map((p, n) =>
      <li key={p}><button type="button" className="g-btn peq" disabled={n > passo && !podeAvancar} onClick={() => n <= passo + 1 && setPasso(n)} aria-current={n === passo ? 'step' : undefined}
        style={n === passo ? { background: 'var(--g-navy)', color: '#fff', borderColor: 'var(--g-navy)' } : n < passo ? { color: 'var(--g-ok)' } : undefined}>{n < passo ? <Check /> : <span className="g-num">{n + 1}</span>} {p}</button></li>)}</ol>
    <div className="g-grade k21">
      <section className="g-card"><div className="g-card-corpo">
        {passo === 0 && <div style={{ display: 'grid', gap: 16 }}>
          <Campo rotulo="Curso (oferta educacional)" ajuda={<>A turma herda descrição, ementa e carga horária do curso. <Link to="/cursos">Gerenciar catálogo</Link></>}>
            <select className="g-select" value={String(f.catalogo_id)} onChange={e => { const c = opcoes.dados!.cursos.find(x => x.id === Number(e.target.value)); setF(x => ({ ...x, catalogo_id: e.target.value, modalidade_id: c?.modalidade_id || 1, carga_horaria: '' })); }} autoFocus>
              <option value="">Selecione…</option>{opcoes.dados.cursos.filter(c => c.status !== 'arquivado').map(c => <option key={c.id} value={c.id}>{c.nome} · {c.carga_horaria} h</option>)}</select></Campo>
          <Campo rotulo="Nome da turma no site (opcional)" ajuda="Use para diferenciar turmas do mesmo curso, como “Turma noturna — Jardim Camburi”."><input className="g-input" value={String(f.nome)} onChange={e => definir('nome', e.target.value)} placeholder={curso?.nome} maxLength={160} /></Campo>
          {curso && <Alerta tom="info">Frequência mínima para certificado: <b>{curso.frequencia_minima}%</b>. Carga horária padrão: <b>{curso.carga_horaria} h</b>.</Alerta>}
        </div>}
        {passo === 1 && <div className="g-form-grade">
          <div className="inteiro"><Campo rotulo="Unidade ou local das aulas"><select className="g-select" value={String(f.local_id)} onChange={e => definir('local_id', e.target.value)} autoFocus><option value="">Selecione…</option>{opcoes.dados.locais.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo></div>
          <Campo rotulo="Modalidade"><select className="g-select" value={String(f.modalidade_id)} onChange={e => definir('modalidade_id', e.target.value)}>{opcoes.dados.modalidades.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></Campo>
          <Campo rotulo="Instrutor(a)" ajuda="O servidor impede o mesmo instrutor em duas turmas no mesmo horário."><select className="g-select" value={String(f.instrutor_id ?? '')} onChange={e => definir('instrutor_id', e.target.value)}><option value="">A definir</option>{opcoes.dados.instrutores.filter(i => i.ativo).map(i => <option key={i.id} value={i.id}>{i.nome}{i.especialidades.length ? ` · ${i.especialidades.join(', ')}` : ''}</option>)}</select></Campo>
          <Campo rotulo="Primeiro dia de aula"><input type="date" className="g-input" value={String(f.data_inicio)} onChange={e => definir('data_inicio', e.target.value)} /></Campo>
          <Campo rotulo="Último dia de aula"><input type="date" className="g-input" value={String(f.data_termino)} min={String(f.data_inicio)} onChange={e => definir('data_termino', e.target.value)} /></Campo>
          <div className="inteiro"><span className="g-rotulo">Dias da semana</span><div className="g-dias" style={{ marginTop: 6 }} role="group" aria-label="Dias da semana">{DIAS.map((d, n) => <label key={d}><input type="checkbox" checked={(f.dias_semana as number[]).includes(n)} onChange={e => definir('dias_semana', e.target.checked ? [...(f.dias_semana as number[]), n].sort() : (f.dias_semana as number[]).filter(x => x !== n))} /><span>{d}</span></label>)}</div></div>
          <Campo rotulo="Horário de início"><input type="time" className="g-input" value={String(f.horario_inicio)} onChange={e => definir('horario_inicio', e.target.value)} /></Campo>
          <Campo rotulo="Horário de término"><input type="time" className="g-input" value={String(f.horario_termino)} onChange={e => definir('horario_termino', e.target.value)} /></Campo>
          <Campo rotulo="Carga horária (h)" ajuda={`Padrão do curso: ${curso?.carga_horaria || '—'} h`}><input type="number" min={1} className="g-input" value={String(f.carga_horaria)} placeholder={String(curso?.carga_horaria || '')} onChange={e => definir('carga_horaria', e.target.value)} /></Campo>
        </div>}
        {passo === 2 && <div className="g-form-grade">
          <Campo rotulo="Vagas" ajuda="Quando lotar, novas inscrições entram na lista de espera."><input type="number" min={1} max={300} className="g-input" value={String(f.vagas)} onChange={e => definir('vagas', e.target.value)} autoFocus /></Campo>
          <div />
          <Campo rotulo="Abertura das inscrições"><input type="date" className="g-input" value={String(f.data_abertura_inscricao)} onChange={e => definir('data_abertura_inscricao', e.target.value)} /></Campo>
          <Campo rotulo="Último dia de inscrição" ajuda="Precisa ser até o último dia de aula."><input type="date" className="g-input" value={String(f.data_encerramento_inscricao)} onChange={e => definir('data_encerramento_inscricao', e.target.value)} /></Campo>
          <div className="inteiro"><Alerta tom="info">As inscrições acontecem somente pelo chatbot do portal, para quem mora ou trabalha em Vitória (ES). O servidor confere vagas e período a cada inscrição, com o horário de Vitória.</Alerta></div>
          <div className="inteiro"><Campo rotulo="Observações internas (opcional)"><textarea className="g-textarea" value={String(f.observacoes)} onChange={e => definir('observacoes', e.target.value)} maxLength={1000} placeholder="Ex.: sala 3, levar material de higiene, parceria com a unidade." /></Campo></div>
        </div>}
        {passo === 3 && <div style={{ display: 'grid', gap: 16 }}>
          <dl className="g-dl">{resumo.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {!id && <div><span className="g-rotulo">Publicação</span><div style={{ marginTop: 6 }}><Segmento rotulo="Publicação" valor={String(f.publicacao)} aoMudar={v => definir('publicacao', v)} opcoes={[{ id: 'rascunho', rotulo: 'Salvar como rascunho' }, { id: 'publicar', rotulo: 'Publicar agora' }, { id: 'agendar', rotulo: 'Agendar publicação' }]} /></div>
            {f.publicacao === 'agendar' && <div style={{ marginTop: 10, maxWidth: 280 }}><Campo rotulo="Publicar em"><input type="datetime-local" className="g-input" value={String(f.data_publicacao)} onChange={e => definir('data_publicacao', e.target.value)} /></Campo></div>}
            <small style={{ color: 'var(--g-muted)', display: 'block', marginTop: 6 }}>{f.publicacao === 'rascunho' ? 'O rascunho não aparece no site nem no chatbot.' : 'A turma aparece no site e no chatbot; as inscrições seguem o período definido.'}</small></div>}
        </div>}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22, gap: 8 }}>
          {passo > 0 ? <button className="g-btn" onClick={() => setPasso(p => p - 1)}><ArrowLeft /> Voltar</button> : <Link className="g-btn fantasma" to={id ? `/turmas/${id}` : '/turmas'}>Cancelar</Link>}
          {passo < 3 ? <button className="g-btn primario" disabled={!podeAvancar} onClick={() => setPasso(p => p + 1)}>Continuar <ArrowRight /></button>
            : <button className="g-btn primario" disabled={salvando || Boolean(validacao?.erros.length) || (Boolean(validacao?.avisos.length) && !avisosConfirmados)} onClick={salvar}>{salvando ? 'Salvando…' : id ? 'Salvar alterações' : 'Criar turma'}</button>}
        </div>
      </div></section>
      <aside className="g-card" style={{ alignSelf: 'start', position: 'sticky', top: 76 }} aria-live="polite"><div className="g-card-cab"><h2>Conferência automática</h2></div><div className="g-card-corpo" style={{ display: 'grid', gap: 10 }}>
        {passo === 0 || !validacao ? <p style={{ margin: 0, color: 'var(--g-muted)' }}>Escolha o curso e a unidade para conferir datas, conflitos e carga horária em tempo real.</p> : <>
          {validacao.erros.length ? <Alerta tom="perigo" titulo="Corrija antes de salvar"><ul>{validacao.erros.map(e => <li key={e}>{e}</li>)}</ul></Alerta> : <Alerta tom="sucesso" titulo="Sem impedimentos">{validacao.aulas} aulas de {fmt.data(validacao.primeira)} a {fmt.data(validacao.ultima)}, {validacao.horas_previstas} h previstas.</Alerta>}
          {validacao.avisos.length > 0 && <Alerta tom="aviso" titulo="Avisos"><ul>{validacao.avisos.map(a => <li key={a}>{a}</li>)}</ul>
            <label className="g-check" style={{ marginTop: 8 }}><input type="checkbox" checked={avisosConfirmados} onChange={e => setAvisosConfirmados(e.target.checked)} /> Conferi os avisos e quero seguir</label></Alerta>}
        </>}
      </div></aside>
    </div>
  </Pagina>;
}
