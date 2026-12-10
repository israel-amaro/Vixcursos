import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, Copy, Pencil, Plus, Search } from 'lucide-react';
import { api, fmt } from '../api';
import { Campo, Dialogo, ErroCarga, Pagina, Segmento, Selo, Tabela, useAviso, useCarregar, useConfirmar, useSessao } from '../ui';

type Curso = { id: number; nome: string; area_id: number; area: string; modalidade_id: number; modalidade: string; carga_horaria: number; frequencia_minima: number; status: string; descricao: string; ementa: string; competencias: string; pre_requisitos: string; publico_alvo?: string; turmas: number; turmas_ativas: number; vagas: number; inscricoes: number; lista_espera: number; taxa_conclusao: number | null };
type Opcoes = { areas: { id: number; nome: string }[]; modalidades: { id: number; nome: string }[] };
const VAZIO = { nome: '', area_id: '', modalidade_id: '1', carga_horaria: '40', frequencia_minima: '75', status: 'ativo', descricao: '', ementa: '', competencias: '', pre_requisitos: '', publico_alvo: 'Pessoas que moram ou trabalham em Vitória (ES).' };

export default function Cursos() {
  const { pode } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('ativo');
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [editando, setEditando] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);
  const { dados, erro, carregando, recarregar } = useCarregar(s => api<Curso[]>('/api/gestao/cursos', { sinal: s }), []);
  const opcoes = useCarregar(s => api<Opcoes>('/api/gestao/opcoes', { sinal: s }), []);
  const abrir = (c?: Curso) => { setEditando(c?.id ?? null); setForm(c ? Object.fromEntries(Object.keys(VAZIO).map(k => [k, String((c as unknown as Record<string, unknown>)[k] ?? '')])) : { ...VAZIO }); };
  useEffect(() => { const id = Number(params.get('id')); const c = dados?.find(x => x.id === id); if (c && pode('cursos.editar')) { abrir(c); const p = new URLSearchParams(params); p.delete('id'); setParams(p, { replace: true }); } }, [dados]); // eslint-disable-line react-hooks/exhaustive-deps
  const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const lista = (dados || []).filter(c => (status === 'todos' || c.status === status) && (!q || norm(`${c.nome} ${c.area}`).includes(norm(q))));
  async function salvar() {
    if (!form) return;
    setSalvando(true);
    try {
      const corpo = { ...form, area_id: Number(form.area_id), modalidade_id: Number(form.modalidade_id), carga_horaria: Number(form.carga_horaria), frequencia_minima: Number(form.frequencia_minima) };
      await api(editando ? `/api/gestao/cursos/${editando}` : '/api/gestao/cursos', { metodo: editando ? 'PUT' : 'POST', corpo });
      aviso.ok(editando ? 'Curso atualizado.' : 'Curso criado. Agora abra a primeira turma.'); setForm(null); recarregar();
    } catch (e) { aviso.erro(e); } finally { setSalvando(false); }
  }
  const acao = async (c: Curso, tipo: 'duplicar' | 'arquivar' | 'reativar') => {
    if (tipo === 'arquivar' && !(await confirmar({ titulo: `Arquivar "${c.nome}"`, texto: 'O curso sai das opções de novas turmas. Turmas e relatórios antigos continuam disponíveis.', botao: 'Arquivar' }))) return;
    try {
      if (tipo === 'duplicar') await api(`/api/gestao/cursos/${c.id}/duplicar`, { metodo: 'POST' });
      else await api(`/api/gestao/cursos/${c.id}`, { metodo: 'PUT', corpo: { ...c, status: tipo === 'arquivar' ? 'arquivado' : 'ativo' } });
      aviso.ok({ duplicar: 'Cópia criada como rascunho.', arquivar: 'Curso arquivado.', reativar: 'Curso reativado.' }[tipo]); recarregar();
    } catch (e) { aviso.erro(e); }
  };
  return <Pagina titulo="Cursos" subtitulo="Catálogo de ofertas educacionais. Cada curso pode ter várias turmas com datas, unidades e instrutores diferentes."
    acoes={pode('cursos.editar') && <button className="g-btn primario" onClick={() => abrir()}><Plus /> Novo curso</button>}>
    <div className="g-filtros">
      <div className="g-busca"><Search aria-hidden /><input className="g-input" placeholder="Buscar curso ou área" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar cursos" /></div>
      <Segmento rotulo="Situação" valor={status} aoMudar={setStatus} opcoes={[{ id: 'ativo', rotulo: 'Ativos' }, { id: 'rascunho', rotulo: 'Rascunhos' }, { id: 'arquivado', rotulo: 'Arquivados' }, { id: 'todos', rotulo: 'Todos' }]} />
    </div>
    {erro ? <ErroCarga erro={erro} tentar={recarregar} /> : <Tabela<Curso> rotulo="Cursos" linhas={lista} chave={c => c.id} carregando={carregando}
      colunas={[
        { chave: 'nome', titulo: 'Curso', render: c => <><span className="principal">{c.nome}</span><span className="sub">{c.area} · {c.modalidade} · {c.carga_horaria} h · frequência mínima {c.frequencia_minima}%</span></> },
        { chave: 'turmas', titulo: 'Turmas', n: true, render: c => <Link to={`/turmas?curso=${c.id}`}>{c.turmas_ativas} ativas · {c.turmas}</Link> },
        { chave: 'inscricoes', titulo: 'Inscrições', n: true, render: c => fmt.n(c.inscricoes) },
        { chave: 'lista_espera', titulo: 'Fila', n: true, render: c => c.lista_espera ? <Selo tom="info" semPonto>{c.lista_espera}</Selo> : '—' },
        { chave: 'taxa_conclusao', titulo: 'Conclusão', n: true, render: c => fmt.pct(c.taxa_conclusao) },
        { chave: 'status', titulo: 'Situação', render: c => <Selo tom={c.status === 'ativo' ? 'sucesso' : c.status === 'rascunho' ? 'aviso' : 'neutro'}>{{ ativo: 'Ativo', rascunho: 'Rascunho', arquivado: 'Arquivado' }[c.status]}</Selo> },
        ...(pode('cursos.editar') ? [{ chave: 'acoes', titulo: '', render: (c: Curso) => <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
          {c.status !== 'arquivado' && <Link className="g-btn peq" to={`/turmas/nova?curso=${c.id}`}><Plus /> Turma</Link>}
          <button className="g-btn peq icone" title="Editar" aria-label={`Editar ${c.nome}`} onClick={() => abrir(c)}><Pencil /></button>
          <button className="g-btn peq icone" title="Duplicar" aria-label={`Duplicar ${c.nome}`} onClick={() => acao(c, 'duplicar')}><Copy /></button>
          {c.status === 'arquivado' ? <button className="g-btn peq" onClick={() => acao(c, 'reativar')}>Reativar</button> : <button className="g-btn peq icone" title="Arquivar" aria-label={`Arquivar ${c.nome}`} onClick={() => acao(c, 'arquivar')}><Archive /></button>}
        </div> }] : []),
      ]} />}
    <Dialogo largo aberto={form !== null} aoFechar={() => setForm(null)} titulo={editando ? 'Editar curso' : 'Novo curso'} descricao="Os textos aparecem no detalhe das turmas no portal do cidadão."
      rodape={<><button className="g-btn" onClick={() => setForm(null)}>Voltar</button><button className="g-btn primario" disabled={salvando || !form?.nome || !form?.area_id} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar curso'}</button></>}>
      {form && <div className="g-form-grade">
        <div className="inteiro"><Campo rotulo="Nome do curso"><input className="g-input" value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} maxLength={160} autoFocus /></Campo></div>
        <Campo rotulo="Área profissional"><select className="g-select" value={form.area_id} onChange={e => setForm({ ...form, area_id: e.target.value })}><option value="">Selecione…</option>{opcoes.dados?.areas.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></Campo>
        <Campo rotulo="Modalidade padrão"><select className="g-select" value={form.modalidade_id} onChange={e => setForm({ ...form, modalidade_id: e.target.value })}>{opcoes.dados?.modalidades.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></Campo>
        <Campo rotulo="Carga horária (h)"><input type="number" min={4} className="g-input" value={form.carga_horaria} onChange={e => setForm({ ...form, carga_horaria: e.target.value })} /></Campo>
        <Campo rotulo="Frequência mínima para certificado (%)"><input type="number" min={50} max={100} className="g-input" value={form.frequencia_minima} onChange={e => setForm({ ...form, frequencia_minima: e.target.value })} /></Campo>
        <Campo rotulo="Situação"><select className="g-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option value="ativo">Ativo</option><option value="rascunho">Rascunho</option><option value="arquivado">Arquivado</option></select></Campo>
        <Campo rotulo="Público-alvo"><input className="g-input" value={form.publico_alvo} onChange={e => setForm({ ...form, publico_alvo: e.target.value })} maxLength={500} /></Campo>
        <div className="inteiro"><Campo rotulo="Descrição curta"><textarea className="g-textarea" value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} maxLength={2000} /></Campo></div>
        <div className="inteiro"><Campo rotulo="Ementa"><textarea className="g-textarea" value={form.ementa} onChange={e => setForm({ ...form, ementa: e.target.value })} maxLength={6000} /></Campo></div>
        <Campo rotulo="Competências desenvolvidas"><textarea className="g-textarea" value={form.competencias} onChange={e => setForm({ ...form, competencias: e.target.value })} maxLength={3000} /></Campo>
        <Campo rotulo="Pré-requisitos" ajuda="Informativo. A regra de elegibilidade (morar ou trabalhar em Vitória) vale para todos os cursos."><textarea className="g-textarea" value={form.pre_requisitos} onChange={e => setForm({ ...form, pre_requisitos: e.target.value })} maxLength={1000} /></Campo>
      </div>}
    </Dialogo>
  </Pagina>;
}
