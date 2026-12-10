// Frequência: a tela de trabalho do instrutor. Primeiro as aulas de hoje, depois as chamadas atrasadas,
// as turmas e os alunos em risco de evasão. A chamada abre numa gaveta pensada para o celular.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarCheck, CalendarClock, ChevronLeft, ChevronRight, CircleCheck, Clock, Flag, MapPin, RotateCcw, Users } from 'lucide-react';
import { api, ErroApi, fmt } from '../api';
import { Alerta, Dialogo, ErroCarga, EsqueletoPagina, Pagina, Selo, Vazio, useAviso, useCarregar, useConfirmar, useSessao } from '../ui';

type TurmaFreq = {
  id: number; nome: string; codigo: string; fase: string; local: string | null; horario: string; dias: string; aula_hoje: boolean;
  aulas_sem_registro: string[]; aulas_realizadas: number; aulas_total: number; frequencia_media: number | null; alunos: number;
};
type Risco = { inscricao_id: number; nome: string; turma_id: number; turma: string; motivo: string; percentual: number | null };
type Resumo = { hoje: string; turmas: TurmaFreq[]; risco: Risco[] };
type Marca = 'P' | 'F' | 'J';
type AlunoChamada = { inscricao_id: number; nome: string; situacao: string; marca: Marca | null; justificativa: string; frequencia: number | null };
type Chamada = { turma: { id: number; nome: string; codigo: string }; data: string; futura: boolean; registrada: boolean; registrado_por: string | null; registrado_em: string | null; alunos: AlunoChamada[] };
type Aula = { data: string; registrada: boolean; realizada: boolean };

const MARCAS: { id: Marca; rotulo: string }[] = [{ id: 'P', rotulo: 'Presente' }, { id: 'F', rotulo: 'Falta' }, { id: 'J', rotulo: 'Falta justificada' }];
const SITUACAO: Record<string, { rotulo: string; tom: string }> = {
  concluido: { rotulo: 'Concluída', tom: 'sucesso' }, nao_concluido: { rotulo: 'Não concluída', tom: 'neutro' }, desistente: { rotulo: 'Evadida', tom: 'perigo' },
};
const diaSemana = (data: string) => new Date(`${data}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const diaLongo = (data: string) => new Date(`${data}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const ultimo = <T,>(l: T[]) => l[l.length - 1];

export default function Frequencia() {
  const { pode } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [params, setParams] = useSearchParams();
  const { dados, erro, carregando, recarregar } = useCarregar(s => api<Resumo>('/api/gestao/frequencia', { sinal: s }), []);
  const [alvo, setAlvo] = useState<{ turma: number; data: string | null } | null>(null);
  const [encerrando, setEncerrando] = useState<number | null>(null);
  const [encerrada, setEncerrada] = useState<{ turma: TurmaFreq; concluido: number; nao_concluido: number } | null>(null);
  const riscoRef = useRef<HTMLHeadingElement>(null);
  const tratouParams = useRef(false);

  // ?turma=ID abre a chamada pendente daquela turma; ?risco=1 leva à lista de risco.
  useEffect(() => {
    if (!dados || tratouParams.current) return;
    tratouParams.current = true;
    const id = Number(params.get('turma'));
    if (id) {
      const t = dados.turmas.find(x => x.id === id);
      if (t) setAlvo({ turma: id, data: t.aula_hoje ? dados.hoje : ultimo(t.aulas_sem_registro) || null });
      else aviso.erro('Turma não encontrada entre as suas turmas com frequência aberta.');
    }
    if (params.get('risco') === '1') setTimeout(() => { riscoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); riscoRef.current?.focus({ preventScroll: true }); }, 60);
  }, [dados, params, aviso]);

  const fecharChamada = () => {
    setAlvo(null);
    if (params.has('turma')) { const p = new URLSearchParams(params); p.delete('turma'); setParams(p, { replace: true }); }
  };

  const encerrar = async (t: TurmaFreq) => {
    const ok = await confirmar({ titulo: `Encerrar ${t.codigo}?`, botao: 'Encerrar turma',
      texto: <>Os {t.alunos} aluno(s) confirmados passam a <b>concluintes</b> se atingiram a frequência mínima, ou a <b>não concluintes</b> caso contrário. Concluintes ficam aptos ao certificado.</> });
    if (!ok) return;
    setEncerrando(t.id);
    try {
      let r: { concluido: number; nao_concluido: number };
      try { r = await api(`/api/gestao/turmas/${t.id}/encerrar`, { metodo: 'POST', corpo: {} }); }
      catch (e) {
        if (!(e instanceof ErroApi && e.code === 'sem_chamada')) throw e;
        const seguir = await confirmar({ titulo: 'Há aulas sem chamada', texto: e.message, botao: 'Encerrar assim mesmo', perigo: true });
        if (!seguir) return;
        r = await api(`/api/gestao/turmas/${t.id}/encerrar`, { metodo: 'POST', corpo: { confirmar: true } });
      }
      setEncerrada({ turma: t, concluido: r.concluido, nao_concluido: r.nao_concluido });
      aviso.ok(`${t.codigo} encerrada.`);
      recarregar();
    } catch (e) { aviso.erro(e); } finally { setEncerrando(null); }
  };

  if (!pode('frequencia.registrar')) return <Pagina titulo="Frequência"><Vazio titulo="Sem acesso" texto="Seu perfil não registra frequência." /></Pagina>;

  const hoje = dados?.hoje || '';
  const deHoje = dados?.turmas.filter(t => t.aula_hoje) || [];
  const pendentes = (dados?.turmas.filter(t => t.aulas_sem_registro.length) || []).sort((a, b) => b.aulas_sem_registro.length - a.aulas_sem_registro.length);
  const totalPendentes = pendentes.reduce((s, t) => s + t.aulas_sem_registro.length, 0);

  return <Pagina titulo="Frequência" subtitulo="Registre a chamada no dia da aula e acompanhe quem precisa de atenção. Toda marcação fica registrada na trilha de auditoria."
    acoes={<button className="g-btn" onClick={recarregar} disabled={carregando}><RotateCcw aria-hidden /> Atualizar</button>}>
    {erro && <ErroCarga erro={erro} tentar={recarregar} />}
    {!dados && carregando && <EsqueletoPagina linhas={5} />}
    {encerrada && <div style={{ marginBottom: 16 }}><Alerta tom="sucesso" titulo={`${encerrada.turma.codigo} encerrada`}>
      {encerrada.concluido} concluinte(s) e {encerrada.nao_concluido} sem a frequência mínima.
      {pode('certificados.ver') && encerrada.concluido > 0 && <> <Link to={`/certificados?turma=${encerrada.turma.id}`}>Ver concluintes aptos ao certificado</Link></>}
    </Alerta></div>}

    {dados && <>
      <section aria-labelledby="f-hoje">
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
          <h2 id="f-hoje" style={{ fontSize: 16, margin: 0 }}>Aulas de hoje</h2>
          <span style={{ color: 'var(--g-muted)', fontSize: 13 }}>{hoje && diaLongo(hoje)}</span>
        </div>
        {deHoje.length ? <div className="g-grade k3">{deHoje.map(t =>
          <article key={t.id} className="g-card" style={{ padding: 16, display: 'grid', gap: 12 }}>
            <div>
              <div className="g-sobretitulo" style={{ marginBottom: 2 }}>{t.codigo}</div>
              <h3 style={{ margin: 0, fontSize: 16, lineHeight: 1.3 }}>{t.nome}</h3>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', color: 'var(--g-muted)', fontSize: 12.5, marginTop: 6 }}>
                <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><Clock size={14} aria-hidden />{t.horario}</span>
                {t.local && <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><MapPin size={14} aria-hidden />{t.local}</span>}
                <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><Users size={14} aria-hidden />{t.alunos} aluno(s)</span>
              </div>
            </div>
            <button className="g-btn primario" style={{ height: 48, fontSize: 15, width: '100%' }} onClick={() => setAlvo({ turma: t.id, data: hoje })}>
              <CalendarCheck aria-hidden /> Fazer chamada de hoje
            </button>
          </article>)}</div>
          : <div className="g-card g-card-corpo" style={{ color: 'var(--g-muted)' }}>Nenhuma aula prevista para hoje nas suas turmas.</div>}
      </section>

      <section className="g-secao" aria-labelledby="f-pend" style={{ marginTop: 26 }}>
        <h2 id="f-pend" style={{ fontSize: 16, margin: '0 0 10px' }}>Chamadas pendentes {totalPendentes > 0 && <Selo tom="aviso">{totalPendentes} aula(s)</Selo>}</h2>
        {pendentes.length ? <div className="g-card"><ul className="g-lista">{pendentes.map(t => {
          const datas = t.aulas_sem_registro.slice().reverse();
          return <li key={t.id} style={{ padding: '12px 16px', display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
              <b style={{ fontWeight: 600 }}>{t.nome} <span className="g-tag">{t.codigo}</span></b>
              <span style={{ color: t.aulas_sem_registro.length > 2 ? 'var(--g-danger)' : 'var(--g-warn)', fontSize: 12.5, fontWeight: 600 }}>{t.aulas_sem_registro.length} aula(s) sem chamada</span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label={`Aulas sem chamada de ${t.nome}`}>
              {datas.slice(0, 8).map(d => <button key={d} className="g-btn peq" style={{ height: 36 }} onClick={() => setAlvo({ turma: t.id, data: d })} aria-label={`Registrar chamada de ${diaLongo(d)}`}>{diaSemana(d)}</button>)}
              {datas.length > 8 && <button className="g-btn peq fantasma" style={{ height: 36 }} onClick={() => setAlvo({ turma: t.id, data: ultimo(datas) })}>+{datas.length - 8} mais antigas</button>}
            </div>
          </li>;
        })}</ul></div> : <div className="g-card g-card-corpo" style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--g-ok)' }}><CircleCheck size={18} aria-hidden /> Todas as aulas realizadas têm chamada registrada.</div>}
      </section>

      <section aria-labelledby="f-turmas" style={{ marginTop: 26 }}>
        <h2 id="f-turmas" style={{ fontSize: 16, margin: '0 0 10px' }}>Minhas turmas</h2>
        {dados.turmas.length ? <div className="g-grade k2">{dados.turmas.map(t => {
          const progresso = t.aulas_total ? t.aulas_realizadas / t.aulas_total : 0;
          return <article key={t.id} className="g-card" style={{ padding: 16, display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0 }}>
                <Link to={`/turmas/${t.id}`} style={{ fontWeight: 650, color: 'var(--g-text)', textDecoration: 'none' }}>{t.nome}</Link>
                <div style={{ color: 'var(--g-muted)', fontSize: 12.5 }}>{t.codigo} · {t.dias} · {t.horario}</div>
              </div>
              {t.fase === 'concluida' ? <Selo tom="neutro">Aulas encerradas</Selo> : <Selo tom="info">Em andamento</Selo>}
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--g-muted)', marginBottom: 4 }}>
                <span>{t.aulas_realizadas} de {t.aulas_total} aulas</span>
                <span>Frequência média <b className="g-num" style={{ color: 'var(--g-text)' }}>{t.frequencia_media === null ? '—' : `${t.frequencia_media.toLocaleString('pt-BR')}%`}</b></span>
              </div>
              <div className="g-barra-ocup" style={{ minWidth: 0 }}><div className="trilho"><i style={{ width: `${progresso * 100}%` }} /></div></div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="g-btn peq" style={{ height: 36 }} onClick={() => setAlvo({ turma: t.id, data: t.aula_hoje ? hoje : null })}><CalendarClock aria-hidden /> Abrir chamada</button>
              {t.fase === 'concluida' && <button className="g-btn peq primario" style={{ height: 36 }} disabled={encerrando === t.id} onClick={() => encerrar(t)}>
                {encerrando === t.id ? <span className="g-spin" aria-hidden /> : <Flag aria-hidden />} Encerrar turma</button>}
            </div>
          </article>;
        })}</div> : <div className="g-card"><Vazio titulo="Nenhuma turma com frequência aberta" texto="As turmas aparecem aqui quando começam as aulas." /></div>}
      </section>

      <section aria-labelledby="f-risco" style={{ marginTop: 26 }}>
        <h2 id="f-risco" ref={riscoRef} tabIndex={-1} style={{ fontSize: 16, margin: '0 0 4px', scrollMarginTop: 80 }}>Alunos em risco de evasão {dados.risco.length > 0 && <Selo tom="perigo">{dados.risco.length}</Selo>}</h2>
        <p style={{ margin: '0 0 10px', color: 'var(--g-muted)', fontSize: 13 }}>Critério: frequência abaixo do mínimo do curso depois de 3 aulas registradas, ou duas faltas seguidas sem justificativa. Procure o aluno antes da próxima aula.</p>
        <div className="g-card" style={params.get('risco') === '1' ? { boxShadow: 'var(--g-ring)' } : undefined}>
          {dados.risco.length ? <ul className="g-lista">{dados.risco.map(r =>
            <li key={r.inscricao_id} style={{ display: 'flex', gap: 12, padding: '11px 16px', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="g-avatar" aria-hidden>{fmt.iniciais(r.nome)}</span>
              <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                <b style={{ fontWeight: 600, display: 'block' }}>{r.nome}</b>
                <Link to={`/turmas/${r.turma_id}`} style={{ fontSize: 12.5 }}>{r.turma}</Link>
              </div>
              <Selo tom={r.motivo.startsWith('Duas') ? 'aviso' : 'perigo'}>{r.motivo}</Selo>
            </li>)}</ul>
            : <Vazio titulo="Nenhum aluno em risco" texto="Ninguém está abaixo do mínimo nem com duas faltas seguidas sem justificativa." icone={<CircleCheck aria-hidden />} />}
        </div>
      </section>
    </>}

    {alvo && <ChamadaGaveta turmaId={alvo.turma} dataInicial={alvo.data} aoFechar={fecharChamada} aoSalvar={() => { fecharChamada(); recarregar(); }} />}
  </Pagina>;
}

function ChamadaGaveta({ turmaId, dataInicial, aoFechar, aoSalvar }: { turmaId: number; dataInicial: string | null; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [data, setData] = useState<string | null>(dataInicial);
  const aulas = useCarregar(s => api<{ aulas: Aula[] }>(`/api/gestao/turmas/${turmaId}`, { sinal: s }).then(r => r.aulas).catch(e => { if (e.name === 'AbortError') throw e; return null; }), [turmaId]);
  const chamada = useCarregar<Chamada | null>(s => (data ? api<Chamada>(`/api/gestao/turmas/${turmaId}/chamada/${data}`, { sinal: s }) : Promise.resolve(null)), [turmaId, data]);
  const [marcas, setMarcas] = useState<Record<number, Marca>>({});
  const [just, setJust] = useState<Record<number, string>>({});
  const [original, setOriginal] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const lista = useRef<HTMLDivElement>(null);

  // Sem data escolhida: a aula realizada mais recente sem chamada, senão a última realizada.
  useEffect(() => {
    if (data || !aulas.dados) return;
    const realizadas = aulas.dados.filter(a => a.realizada);
    const escolha = ultimo(realizadas.filter(a => !a.registrada)) || ultimo(realizadas) || aulas.dados[0];
    if (escolha) setData(escolha.data);
  }, [aulas.dados, data]);

  useEffect(() => {
    const c = chamada.dados;
    if (!c) return;
    const m: Record<number, Marca> = {}, j: Record<number, string> = {};
    for (const a of c.alunos) if (a.situacao === 'matriculado' && a.marca) { m[a.inscricao_id] = a.marca; if (a.justificativa) j[a.inscricao_id] = a.justificativa; }
    setMarcas(m); setJust(j); setOriginal(JSON.stringify([m, j])); setTentou(false);
  }, [chamada.dados]);

  const c = chamada.dados;
  const ativos = useMemo(() => (c?.alunos || []).filter(a => a.situacao === 'matriculado'), [c]);
  const outros = (c?.alunos || []).filter(a => a.situacao !== 'matriculado');
  const marcados = ativos.filter(a => marcas[a.inscricao_id]).length;
  const semJust = ativos.filter(a => marcas[a.inscricao_id] === 'J' && !(just[a.inscricao_id] || '').trim()).length;
  const presentes = ativos.filter(a => marcas[a.inscricao_id] === 'P').length;
  const sujo = Boolean(c) && JSON.stringify([marcas, just]) !== original;

  const descartar = async () => !sujo || Boolean(await confirmar({ titulo: 'Descartar marcações?', texto: 'As marcações desta chamada ainda não foram salvas.', botao: 'Descartar', perigo: true }));
  const fechar = async () => { if (await descartar()) aoFechar(); };
  const irPara = async (d: string) => { if (d !== data && await descartar()) setData(d); };
  const marcar = (id: number, m: Marca) => setMarcas(x => ({ ...x, [id]: m }));
  const todosPresentes = () => setMarcas(x => { const n = { ...x }; for (const a of ativos) if (!n[a.inscricao_id]) n[a.inscricao_id] = 'P'; return n; });

  const salvar = async () => {
    if (!c || !data) return;
    setTentou(true);
    if (marcados < ativos.length || semJust) {
      const alvo = lista.current?.querySelector<HTMLElement>('[data-pendente="1"] button, [data-pendente="1"] input');
      alvo?.focus();
      return;
    }
    setSalvando(true);
    try {
      const registros: Record<number, Marca> = {}, justificativas: Record<number, string> = {};
      for (const a of ativos) { registros[a.inscricao_id] = marcas[a.inscricao_id]; if (marcas[a.inscricao_id] === 'J') justificativas[a.inscricao_id] = just[a.inscricao_id].trim(); }
      await api(`/api/gestao/turmas/${turmaId}/chamada/${data}`, { metodo: 'PUT', corpo: { registros, justificativas } });
      aviso.ok(`Chamada de ${fmt.dataCurta(data)} salva: ${presentes} presente(s) de ${ativos.length}.`);
      aoSalvar();
    } catch (e) { aviso.erro(e); } finally { setSalvando(false); }
  };

  const idx = aulas.dados && data ? aulas.dados.findIndex(a => a.data === data) : -1;
  const anterior = aulas.dados && idx > 0 ? aulas.dados[idx - 1] : null;
  const proxima = aulas.dados && idx >= 0 && idx < aulas.dados.length - 1 ? aulas.dados[idx + 1] : null;
  const pendentesTexto = ativos.length - marcados;

  return <Dialogo aberto gaveta aoFechar={fechar} titulo={c ? c.turma.nome : 'Chamada'}
    descricao={c ? <>{c.turma.codigo} · {diaLongo(c.data)}</> : data ? diaLongo(data) : 'Escolha a aula'}
    rodape={c && <>
      <span style={{ marginRight: 'auto', alignSelf: 'center', fontSize: 13, color: 'var(--g-muted)' }} aria-live="polite"><b className="g-num" style={{ color: 'var(--g-text)' }}>{marcados} de {ativos.length}</b> marcados</span>
      <button className="g-btn" onClick={fechar}>Cancelar</button>
      <button className="g-btn primario" onClick={salvar} disabled={salvando || c.futura || !ativos.length}>{salvando && <span className="g-spin" aria-hidden />}{c.registrada ? 'Salvar correção' : 'Salvar chamada'}</button>
    </>}>
    <div style={{ display: 'grid', gap: 14 }}>
      {aulas.dados && aulas.dados.length > 0 && <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
        <button className="g-btn icone" style={{ height: 38 }} disabled={!anterior} onClick={() => anterior && irPara(anterior.data)} aria-label="Aula anterior"><ChevronLeft /></button>
        <label className="g-campo" style={{ flex: 1 }}><span>Aula</span>
          <select className="g-select" value={data || ''} onChange={e => irPara(e.target.value)}>
            {!data && <option value="">Escolha</option>}
            {aulas.dados.map((a, n) => <option key={a.data} value={a.data}>{`${n + 1}ª · ${diaSemana(a.data)} · ${a.registrada ? 'registrada' : a.realizada ? 'sem chamada' : 'futura'}`}</option>)}
          </select>
        </label>
        <button className="g-btn icone" style={{ height: 38 }} disabled={!proxima} onClick={() => proxima && irPara(proxima.data)} aria-label="Próxima aula"><ChevronRight /></button>
      </div>}

      {chamada.erro && <ErroCarga erro={chamada.erro} tentar={chamada.recarregar} />}
      {chamada.carregando && <div aria-busy="true" style={{ display: 'grid', gap: 8 }}>{Array.from({ length: 6 }, (_, i) => <div key={i} className="g-esqueleto" style={{ height: 62, borderRadius: 12 }} />)}</div>}

      {c && !chamada.carregando && <>
        {c.futura && <Alerta tom="aviso" titulo="Aula futura">A chamada só pode ser registrada no dia da aula ou depois.</Alerta>}
        {c.registrada && <Alerta tom="info">Registrada por {c.registrado_por || '—'} em {fmt.quando(c.registrado_em)}. A correção fica registrada na auditoria.</Alerta>}
        {tentou && (pendentesTexto > 0 || semJust > 0) && <Alerta tom="perigo">
          {pendentesTexto > 0 && <>Falta marcar {pendentesTexto} aluno(s). </>}{semJust > 0 && <>Informe o motivo de {semJust} falta(s) justificada(s).</>}
        </Alerta>}

        {ativos.length > 0 && !c.futura && <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div className="g-barra-ocup" style={{ flex: '1 1 160px' }} aria-hidden><div className="trilho"><i style={{ width: `${(marcados / ativos.length) * 100}%`, background: marcados === ativos.length ? 'var(--g-ok)' : undefined }} /></div></div>
          <button className="g-btn" style={{ height: 40 }} onClick={todosPresentes} disabled={marcados === ativos.length}><CircleCheck aria-hidden /> {marcados ? 'Marcar restantes como presentes' : 'Marcar todos presentes'}</button>
        </div>}

        {ativos.length ? <div className="g-chamada" ref={lista}>{ativos.map(a => {
          const m = marcas[a.inscricao_id];
          const faltaJust = m === 'J' && !(just[a.inscricao_id] || '').trim();
          return <div key={a.inscricao_id} className="g-aluno" style={{ flexWrap: 'wrap', borderColor: tentou && (!m || faltaJust) ? 'var(--g-danger)' : undefined }} data-pendente={!m || faltaJust ? '1' : undefined}>
            <div className="nome">
              <b>{a.nome}</b>
              <small>{a.frequencia === null ? 'Sem registros anteriores' : `Frequência ${a.frequencia.toLocaleString('pt-BR')}%`}</small>
            </div>
            <div className="g-marcas" role="group" aria-label={`Marcação de ${a.nome}`}>
              {MARCAS.map(x => <button key={x.id} type="button" className={x.id} aria-pressed={m === x.id} disabled={c.futura} onClick={() => marcar(a.inscricao_id, x.id)} title={x.rotulo} aria-label={`${x.rotulo}: ${a.nome}`}>{x.id}</button>)}
            </div>
            {m === 'J' && <input className="g-input" style={{ flexBasis: '100%' }} value={just[a.inscricao_id] || ''} maxLength={300} placeholder="Motivo da falta (ex.: atestado médico)"
              aria-label={`Justificativa da falta de ${a.nome}`} aria-invalid={tentou && faltaJust} onChange={e => { const v = e.target.value; setJust(x => ({ ...x, [a.inscricao_id]: v })); }} />}
          </div>;
        })}</div> : <Vazio titulo="Nenhum aluno confirmado" texto="Só alunos com inscrição confirmada entram na chamada." />}

        {outros.length > 0 && <div>
          <div className="g-rotulo" style={{ margin: '4px 0 8px' }}>Fora da chamada</div>
          <div className="g-chamada">{outros.map(a => <div key={a.inscricao_id} className="g-aluno" style={{ opacity: .62, background: 'var(--g-sunken)' }}>
            <div className="nome"><b>{a.nome}</b><small>{a.marca ? `Marcação registrada: ${MARCAS.find(x => x.id === a.marca)?.rotulo}` : 'Sem marcação nesta aula'}</small></div>
            <Selo tom={SITUACAO[a.situacao]?.tom || 'neutro'}>{SITUACAO[a.situacao]?.rotulo || a.situacao}</Selo>
          </div>)}</div>
        </div>}

        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--g-muted)' }}><b>P</b> presente · <b>F</b> falta · <b>J</b> falta justificada (exige motivo). Todos os alunos confirmados precisam de marcação para salvar.</p>
      </>}
      {!data && !aulas.carregando && !aulas.dados?.length && <Vazio titulo="Sem aulas previstas" texto="Esta turma não tem aulas no período cadastrado." />}
    </div>
  </Dialogo>;
}
