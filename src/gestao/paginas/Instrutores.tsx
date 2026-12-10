// Instrutores (carga de turmas e agenda) e unidades do catálogo oficial de locais (ocupação e próximas turmas).
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Pencil, Search, UserPlus, Users } from 'lucide-react';
import { api, fmt } from '../api';
import { Abas, Alerta, BarraOcupacao, Campo, Dialogo, ErroCarga, Kpi, Pagina, Selo, Tabela, Vazio, useAviso, useCarregar, useFiltros, useSessao } from '../ui';
import type { Coluna } from '../ui';

type TurmaAgenda = { id: number; nome: string; codigo: string; fase: string; dias: string; horario: string };
type Instrutor = { id: number; nome: string; email: string | null; especialidades: string[]; ativo: boolean; turmas: TurmaAgenda[]; turmas_concluidas: number };
type Turma = { id: number; nome: string; codigo: string; fase: string; local_id: number; local?: string; vagas: number; ocupadas: number; data_inicio: string | null; instrutor: string | null };

const FASES: Record<string, { rotulo: string; tom: string }> = {
  inscricoes_abertas: { rotulo: 'Inscrições abertas', tom: 'sucesso' }, futura: { rotulo: 'Futura', tom: 'info' }, em_andamento: { rotulo: 'Em andamento', tom: 'info' },
  concluida: { rotulo: 'Concluída', tom: 'neutro' }, cancelada: { rotulo: 'Cancelada', tom: 'perigo' }, arquivada: { rotulo: 'Arquivada', tom: 'neutro' }, rascunho: { rotulo: 'Rascunho', tom: 'neutro' },
};
const ATIVAS = ['inscricoes_abertas', 'futura', 'em_andamento'];

export default function Instrutores() {
  const filtros = useFiltros('instrutores', { aba: 'instrutores', q: '', situacao: 'ativos' });
  const aba = filtros.valores.aba === 'unidades' ? 'unidades' : 'instrutores';
  const { pode } = useSessao();
  const [dialogo, setDialogo] = useState<{ aberto: boolean; item?: Instrutor }>({ aberto: false });
  const instrutores = useCarregar(sinal => api<Instrutor[]>('/api/gestao/instrutores', { sinal }), []);
  return <Pagina titulo="Instrutores e unidades" subtitulo="Quem ministra as turmas, com a carga e a agenda de cada um, e a ocupação das unidades onde as aulas acontecem."
    migalhas={[{ rotulo: 'Instrutores e unidades' }]}
    acoes={aba === 'instrutores' && pode('instrutores.editar') && <button className="g-btn primario" onClick={() => setDialogo({ aberto: true })}><UserPlus aria-hidden /> Novo instrutor</button>}>
    <Abas abas={[{ id: 'instrutores', rotulo: 'Instrutores', contagem: instrutores.dados?.filter(i => i.ativo).length }, { id: 'unidades', rotulo: 'Unidades' }]} ativa={aba} aoMudar={id => filtros.definir({ aba: id })} />
    {aba === 'instrutores' ? <ListaInstrutores dados={instrutores} filtros={filtros} editar={i => setDialogo({ aberto: true, item: i })} /> : <Unidades />}
    {pode('instrutores.editar') && <InstrutorDialogo estado={dialogo} aoFechar={() => setDialogo({ aberto: false })} aoSalvar={() => { setDialogo({ aberto: false }); instrutores.recarregar(); }} />}
  </Pagina>;
}

function ListaInstrutores({ dados, filtros, editar }: { dados: ReturnType<typeof useCarregar<Instrutor[]>>; filtros: ReturnType<typeof useFiltros<{ aba: string; q: string; situacao: string }>>; editar: (i: Instrutor) => void }) {
  const { pode } = useSessao();
  const { q, situacao } = filtros.valores;
  const lista = dados.dados || [];
  const termo = q.trim().toLowerCase();
  const filtradas = lista.filter(i => (situacao === 'todos' || (situacao === 'inativos' ? !i.ativo : i.ativo)) && (!termo || `${i.nome} ${i.email || ''} ${i.especialidades.join(' ')}`.toLowerCase().includes(termo)));
  const ativos = lista.filter(i => i.ativo);
  const semTurma = ativos.filter(i => !i.turmas.length).length;

  const colunas: Coluna<Instrutor>[] = [
    { chave: 'nome', titulo: 'Instrutor', render: i => <span className="principal">{i.nome}<span className="sub">{i.email || 'Sem e-mail cadastrado'}</span></span> },
    { chave: 'especialidades', titulo: 'Especialidades', render: i => i.especialidades.length ? <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', maxWidth: 260 }}>{i.especialidades.map(e => <span key={e} className="g-tag">{e}</span>)}</span> : '—' },
    { chave: 'carga', titulo: 'Turmas ativas', n: true, render: i => <b className="g-num" style={{ color: i.turmas.length >= 4 ? 'var(--g-warn)' : undefined }} title={i.turmas.length >= 4 ? 'Carga alta: confira conflitos de horário antes de atribuir novas turmas.' : undefined}>{i.turmas.length}</b> },
    { chave: 'agenda', titulo: 'Agenda', render: i => i.turmas.length ? <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 3, minWidth: 240 }}>{i.turmas.map(t =>
      <li key={t.id} style={{ fontSize: 12.5 }}><Link to={`/turmas/${t.id}`} style={{ fontWeight: 600 }}>{t.codigo}</Link> <span style={{ color: 'var(--g-muted)' }}>{t.dias} · {t.horario}</span></li>)}</ul> : <span style={{ color: 'var(--g-muted)' }}>Sem turma ativa</span> },
    { chave: 'concluidas', titulo: 'Concluídas', n: true, render: i => fmt.n(i.turmas_concluidas) },
    { chave: 'situacao', titulo: 'Situação', render: i => <Selo tom={i.ativo ? 'sucesso' : 'neutro'}>{i.ativo ? 'Ativo' : 'Inativo'}</Selo> },
    ...(pode('instrutores.editar') ? [{ chave: 'acoes', titulo: '', largura: 60, render: (i: Instrutor) => <button className="g-btn fantasma peq icone" onClick={() => editar(i)} aria-label={`Editar ${i.nome}`} title="Editar"><Pencil aria-hidden /></button> }] : []),
  ];

  if (dados.erro && !dados.dados) return <ErroCarga erro={dados.erro} tentar={dados.recarregar} />;
  return <>
    {dados.dados && <div className="g-kpis" style={{ marginBottom: 18 }}>
      <Kpi rotulo="Instrutores ativos" valor={fmt.n(ativos.length)} />
      <Kpi rotulo="Turmas ativas atribuídas" valor={fmt.n(ativos.reduce((s, i) => s + i.turmas.length, 0))} />
      <Kpi rotulo="Ativos sem turma" valor={fmt.n(semTurma)} detalhe="disponíveis para novas turmas" />
    </div>}
    <div className="g-filtros">
      <div className="g-busca"><Search aria-hidden /><input className="g-input" type="search" value={q} onChange={e => filtros.definir({ q: e.target.value })} placeholder="Buscar por nome, e-mail ou especialidade" aria-label="Buscar instrutores" /></div>
      <select className="g-select" value={situacao} onChange={e => filtros.definir({ situacao: e.target.value })} aria-label="Filtrar por situação">
        <option value="ativos">Ativos</option><option value="inativos">Inativos</option><option value="todos">Todos</option></select>
    </div>
    <Tabela rotulo="Instrutores" colunas={colunas} linhas={filtradas} chave={i => i.id} carregando={dados.carregando && !dados.dados}
      vazio={lista.length ? <Vazio titulo="Nenhum instrutor encontrado" texto="Ajuste a busca ou a situação." /> : <Vazio icone={<Users aria-hidden />} titulo="Nenhum instrutor cadastrado" texto="Cadastre os instrutores para atribuí-los às turmas e liberar o registro de frequência." />}
      rodape={filtradas.length ? <span className="g-num">{fmt.n(filtradas.length)} instrutor(es)</span> : undefined} />
  </>;
}

function Unidades() {
  const dados = useCarregar(async sinal => {
    const [turmas, opcoes] = await Promise.all([api<Turma[]>('/api/gestao/turmas', { sinal }), api<{ locais: { id: number; nome: string }[]; hoje: string }>('/api/gestao/opcoes', { sinal })]);
    return { turmas, opcoes };
  }, []);
  const linhas = useMemo(() => {
    if (!dados.dados) return [];
    const { turmas, opcoes } = dados.dados;
    const mapa = new Map<number, { id: number; nome: string; turmas: Turma[] }>();
    for (const l of opcoes.locais) mapa.set(l.id, { id: l.id, nome: l.nome, turmas: [] });
    for (const t of turmas) { if (!mapa.has(t.local_id)) mapa.set(t.local_id, { id: t.local_id, nome: t.local || `Local ${t.local_id}`, turmas: [] }); mapa.get(t.local_id)!.turmas.push(t); }
    return [...mapa.values()].map(u => {
      const ativas = u.turmas.filter(t => ATIVAS.includes(t.fase));
      const proximas = u.turmas.filter(t => ['inscricoes_abertas', 'futura'].includes(t.fase)).sort((a, b) => String(a.data_inicio).localeCompare(String(b.data_inicio)));
      return { ...u, ativas: ativas.length, andamento: ativas.filter(t => t.fase === 'em_andamento').length, vagas: ativas.reduce((s, t) => s + t.vagas, 0), ocupadas: ativas.reduce((s, t) => s + t.ocupadas, 0), concluidas: u.turmas.filter(t => t.fase === 'concluida').length, proximas };
    }).sort((a, b) => b.ativas - a.ativas || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [dados.dados]);
  type Unidade = (typeof linhas)[number];
  const colunas: Coluna<Unidade>[] = [
    { chave: 'nome', titulo: 'Unidade', render: u => <span className="principal">{u.nome}<span className="sub">{u.concluidas ? `${fmt.n(u.concluidas)} turma(s) concluída(s)` : 'Nenhuma turma concluída'}</span></span> },
    { chave: 'ativas', titulo: 'Turmas ativas', n: true, render: u => u.ativas ? <b>{fmt.n(u.ativas)}</b> : '0' },
    { chave: 'andamento', titulo: 'Em andamento', n: true, render: u => fmt.n(u.andamento) },
    { chave: 'vagas', titulo: 'Vagas', n: true, render: u => u.vagas ? <span className="g-num">{fmt.n(u.ocupadas)} / {fmt.n(u.vagas)}</span> : '—' },
    { chave: 'ocupacao', titulo: 'Ocupação', render: u => u.vagas ? <BarraOcupacao ocupadas={u.ocupadas} vagas={u.vagas} /> : <span style={{ color: 'var(--g-muted)' }}>Sem turma ativa</span> },
    { chave: 'proximas', titulo: 'Próximas turmas', render: u => u.proximas.length ? <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 3, minWidth: 220 }}>{u.proximas.slice(0, 3).map(t =>
      <li key={t.id} style={{ fontSize: 12.5 }}><Link to={`/turmas/${t.id}`} style={{ fontWeight: 600 }}>{t.nome}</Link> <span style={{ color: 'var(--g-muted)' }}>· {fmt.data(t.data_inicio)}</span> <Selo tom={FASES[t.fase]?.tom}>{FASES[t.fase]?.rotulo || t.fase}</Selo></li>)}
      {u.proximas.length > 3 && <li style={{ fontSize: 12, color: 'var(--g-muted)' }}>+ {u.proximas.length - 3} turma(s)</li>}</ul> : <span style={{ color: 'var(--g-muted)' }}>—</span> },
  ];
  if (dados.erro && !dados.dados) return <ErroCarga erro={dados.erro} tentar={dados.recarregar} />;
  const comTurma = linhas.filter(u => u.ativas);
  return <>
    <div style={{ marginBottom: 16 }}><Alerta tom="info">A lista de unidades vem do catálogo oficial de locais da Prefeitura. Para incluir ou renomear uma unidade, solicite a atualização do catálogo à administração do sistema.</Alerta></div>
    {dados.dados && <div className="g-kpis" style={{ marginBottom: 18 }}>
      <Kpi rotulo="Unidades com turma ativa" valor={`${fmt.n(comTurma.length)} de ${fmt.n(linhas.length)}`} />
      <Kpi rotulo="Vagas em turmas ativas" valor={fmt.n(comTurma.reduce((s, u) => s + u.vagas, 0))} />
      <Kpi rotulo="Ocupação média" valor={fmt.pct(comTurma.reduce((s, u) => s + u.vagas, 0) ? comTurma.reduce((s, u) => s + u.ocupadas, 0) / comTurma.reduce((s, u) => s + u.vagas, 0) : null)} detalhe="vagas ocupadas ÷ ofertadas" />
    </div>}
    <Tabela rotulo="Unidades e ocupação" colunas={colunas} linhas={linhas} chave={u => u.id} carregando={dados.carregando && !dados.dados}
      vazio={<Vazio icone={<Building2 aria-hidden />} titulo="Nenhuma unidade no catálogo" texto="O catálogo oficial de locais está vazio. Solicite a carga das unidades à administração." />} />
  </>;
}

function InstrutorDialogo({ estado, aoFechar, aoSalvar }: { estado: { aberto: boolean; item?: Instrutor }; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const [form, setForm] = useState({ nome: '', email: '', especialidades: '', ativo: true });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aberto, setAberto] = useState(false);
  if (estado.aberto !== aberto) {
    setAberto(estado.aberto);
    if (estado.aberto) { setErro(''); const i = estado.item; setForm({ nome: i?.nome || '', email: i?.email || '', especialidades: (i?.especialidades || []).join(', '), ativo: i ? i.ativo : true }); }
  }
  const emailOk = !form.email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
  const valido = form.nome.trim().length >= 3 && emailOk;
  const turmasAtivas = estado.item?.turmas.length || 0;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!valido) { setErro(emailOk ? 'Informe o nome do instrutor (mínimo de 3 caracteres).' : 'E-mail inválido.'); return; }
    setErro(''); setEnviando(true);
    const corpo = { nome: form.nome.trim(), email: form.email.trim(), especialidades: form.especialidades.split(',').map(s => s.trim()).filter(Boolean), ativo: form.ativo };
    try {
      if (estado.item) await api(`/api/gestao/instrutores/${estado.item.id}`, { metodo: 'PUT', corpo });
      else await api('/api/gestao/instrutores', { metodo: 'POST', corpo });
      aviso.ok(estado.item ? `Cadastro de ${corpo.nome} atualizado.` : `${corpo.nome} cadastrado. Já pode ser atribuído às turmas.`);
      aoSalvar();
    } catch (err) { setErro((err as Error).message); } finally { setEnviando(false); }
  }

  return <Dialogo aberto={estado.aberto} aoFechar={aoFechar} titulo={estado.item ? 'Editar instrutor' : 'Novo instrutor'}
    descricao="O cadastro do instrutor não dá acesso ao portal. Para que ele registre frequência, crie um usuário com perfil Instrutor em Equipe e permissões."
    rodape={<><button className="g-btn" type="button" onClick={aoFechar}>Cancelar</button><button className="g-btn primario" type="submit" form="form-instrutor" disabled={enviando || !valido}>{enviando ? <><span className="g-spin" aria-hidden /> Salvando…</> : 'Salvar'}</button></>}>
    <form id="form-instrutor" onSubmit={enviar} style={{ display: 'grid', gap: 14 }}>
      {erro && <Alerta tom="perigo">{erro}</Alerta>}
      <Campo rotulo="Nome completo"><input className="g-input" value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} maxLength={120} autoFocus required /></Campo>
      <Campo rotulo="E-mail (opcional)" erro={emailOk ? undefined : 'E-mail inválido.'}><input className="g-input" type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} maxLength={254} aria-invalid={!emailOk || undefined} /></Campo>
      <Campo rotulo="Especialidades" ajuda="Separe por vírgulas. Até 8 especialidades."><input className="g-input" value={form.especialidades} onChange={e => setForm(f => ({ ...f, especialidades: e.target.value }))} placeholder="Ex.: Informática, Atendimento ao cliente" /></Campo>
      <label className="g-check"><input type="checkbox" checked={form.ativo} onChange={e => setForm(f => ({ ...f, ativo: e.target.checked }))} /> Ativo (pode ser atribuído a novas turmas)</label>
      {estado.item && !form.ativo && turmasAtivas > 0 && <Alerta tom="aviso">Este instrutor tem {turmasAtivas} turma(s) ativa(s). Desativar não remove o vínculo com elas; defina outro instrutor em cada turma.</Alerta>}
    </form>
  </Dialogo>;
}
