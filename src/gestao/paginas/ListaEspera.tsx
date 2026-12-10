// Lista de espera por turma (ordem de chegada, promoção pelo servidor) e demanda espontânea por área.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Hourglass, Search, UserCheck } from 'lucide-react';
import { api, fmt } from '../api';
import { BarrasH } from '../graficos';
import { Abas, Alerta, BarraOcupacao, ErroCarga, Esqueleto, EsqueletoPagina, Kpi, Pagina, Paginacao, Selo, Tabela, Vazio, useAviso, useCarregar, useConfirmar, useFiltros, useSessao } from '../ui';
import type { Coluna } from '../ui';

type Linha = { id: number; protocolo: string; usuario_id: number | null; nome: string; bairro: string | null; vinculo_rotulo: string; elegivel: boolean; turma_id: number; turma?: string; turma_codigo?: string; criado_em: string | null };
type Turma = { id: number; nome: string; codigo: string; fase: string; vagas: number; ocupadas: number; livres: number; local?: string; data_inicio?: string | null };
type Interessado = { id: number; nome: string; perfil_curso: string | null; regiao: string | null; status: string; criado_em: string | null; email?: string | null; whatsapp?: string | null };

const FASES: Record<string, { rotulo: string; tom: string }> = {
  inscricoes_abertas: { rotulo: 'Inscrições abertas', tom: 'sucesso' }, futura: { rotulo: 'Futura', tom: 'info' }, em_andamento: { rotulo: 'Em andamento', tom: 'info' },
  concluida: { rotulo: 'Concluída', tom: 'neutro' }, cancelada: { rotulo: 'Cancelada', tom: 'perigo' }, arquivada: { rotulo: 'Arquivada', tom: 'neutro' }, rascunho: { rotulo: 'Rascunho', tom: 'neutro' }, planejada: { rotulo: 'Planejada', tom: 'neutro' },
};
const ENCERRADAS = ['concluida', 'cancelada', 'arquivada'];
const STATUS: Record<string, { rotulo: string; tom: string }> = {
  aguardando: { rotulo: 'Aguardando contato', tom: 'aviso' }, contatado: { rotulo: 'Contatado', tom: 'info' }, inscrito: { rotulo: 'Inscrito', tom: 'sucesso' },
  sem_interesse: { rotulo: 'Sem interesse', tom: 'neutro' }, sem_contato: { rotulo: 'Sem retorno', tom: 'neutro' },
};

// A API limita 100 linhas por página: busca todas as páginas da fila.
async function carregarFila(sinal: AbortSignal) {
  const base = '/api/gestao/inscricoes?situacao=lista_espera&por_pagina=100&ordem=criado_em';
  const primeira = await api<{ total: number; linhas: Linha[] }>(`${base}&pagina=1`, { sinal });
  const linhas = [...primeira.linhas];
  const paginas = Math.ceil(primeira.total / 100);
  for (let p = 2; p <= paginas && p <= 20; p++) linhas.push(...(await api<{ linhas: Linha[] }>(`${base}&pagina=${p}`, { sinal })).linhas);
  return linhas;
}

function useBuscaAdiada(valor: string, aoMudar: (v: string) => void) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => { setTexto(valor); }, [valor]);
  useEffect(() => { if (texto === valor) return; const t = setTimeout(() => aoMudar(texto), 300); return () => clearTimeout(t); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);
  return [texto, setTexto] as const;
}

export default function ListaEspera() {
  const filtros = useFiltros('lista-espera', { aba: 'espera', q: '', status: '', area: '' });
  const aba = filtros.valores.aba === 'interesse' ? 'interesse' : 'espera';
  return <Pagina titulo="Lista de espera e interesse" subtitulo="Quem aguarda vaga em turmas lotadas, por ordem de chegada, e quem pediu aviso de novas turmas. A inscrição acontece somente pelo chatbot."
    migalhas={[{ rotulo: 'Lista de espera' }]}>
    <Abas abas={[{ id: 'espera', rotulo: 'Lista de espera' }, { id: 'interesse', rotulo: 'Interesse espontâneo' }]} ativa={aba} aoMudar={id => filtros.definir({ aba: id, q: '', status: '', area: '' })} />
    {aba === 'espera' ? <Fila filtros={filtros} /> : <Interesse filtros={filtros} />}
  </Pagina>;
}

type Filtros = ReturnType<typeof useFiltros<{ aba: string; q: string; status: string; area: string }>>;

function Fila({ filtros }: { filtros: Filtros }) {
  const { pode } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [promovendo, setPromovendo] = useState<number | null>(null);
  const dados = useCarregar(async sinal => {
    const [linhas, turmas] = await Promise.all([carregarFila(sinal), api<Turma[]>('/api/gestao/turmas', { sinal })]);
    return { linhas, turmas };
  }, []);
  const [busca, setBusca] = useBuscaAdiada(filtros.valores.q, q => filtros.definir({ q }));

  const grupos = useMemo(() => {
    if (!dados.dados) return [];
    const turmas = new Map(dados.dados.turmas.map(t => [t.id, t]));
    const mapa = new Map<number, Linha[]>();
    for (const l of dados.dados.linhas) { if (!mapa.has(l.turma_id)) mapa.set(l.turma_id, []); mapa.get(l.turma_id)!.push(l); }
    return [...mapa].map(([id, fila]) => {
      const t = turmas.get(id);
      const ordenada = fila.slice().sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)) || a.id - b.id);
      const aceita = t && !ENCERRADAS.includes(t.fase);
      const promoviveis = aceita ? Math.min(t.livres, ordenada.length) : 0;
      return { id, turma: t, nome: t?.nome || ordenada[0]?.turma || `Turma ${id}`, codigo: t?.codigo || ordenada[0]?.turma_codigo || '', fila: ordenada, promoviveis };
    }).sort((a, b) => b.promoviveis - a.promoviveis || b.fila.length - a.fila.length || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [dados.dados]);

  const q = filtros.valores.q.trim().toLowerCase();
  const visiveis = q ? grupos.map(g => (`${g.nome} ${g.codigo}`.toLowerCase().includes(q) ? g : { ...g, fila: g.fila.filter(l => `${l.nome} ${l.protocolo}`.toLowerCase().includes(q)) })).filter(g => g.fila.length) : grupos;

  if (dados.erro && !dados.dados) return <ErroCarga erro={dados.erro} tentar={dados.recarregar} />;
  if (!dados.dados) return <EsqueletoPagina />;

  const total = grupos.reduce((s, g) => s + g.fila.length, 0);
  const possiveis = grupos.reduce((s, g) => s + g.promoviveis, 0);
  const livres = grupos.reduce((s, g) => s + (g.turma && !ENCERRADAS.includes(g.turma.fase) ? g.turma.livres : 0), 0);

  async function promover(g: (typeof grupos)[number]) {
    const ok = await confirmar({ titulo: `Promover ${g.promoviveis} pessoa(s) da fila?`, botao: 'Promover',
      texto: <>As primeiras {g.promoviveis} pessoa(s) da fila de <b>{g.nome}</b>, por ordem de chegada, passam para “Aguardando validação”. A vaga só é confirmada depois da conferência do vínculo com Vitória.</> });
    if (!ok) return;
    setPromovendo(g.id);
    try {
      const r = await api<{ promovidas: number }>(`/api/gestao/turmas/${g.id}/promover`, { metodo: 'POST', corpo: {} });
      aviso.ok(`${r.promovidas} pessoa(s) promovida(s) em ${g.codigo || g.nome}. Elas aparecem em Inscrições para validação.`);
      dados.recarregar();
    } catch (e) { aviso.erro(e); } finally { setPromovendo(null); }
  }

  return <>
    <div className="g-kpis" style={{ marginBottom: 18 }}>
      <Kpi rotulo="Pessoas na fila" valor={fmt.n(total)} detalhe={`em ${fmt.n(grupos.length)} turma(s)`} />
      <Kpi rotulo="Promoções possíveis agora" valor={fmt.n(possiveis)} detalhe="vagas livres com fila" dica="Menor valor entre vagas livres e pessoas na fila, somado por turma." />
      <Kpi rotulo="Vagas livres em turmas com fila" valor={fmt.n(livres)} />
    </div>
    <div className="g-filtros">
      <div className="g-busca"><Search aria-hidden /><input className="g-input" type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar turma, código, pessoa ou protocolo" aria-label="Buscar na lista de espera" /></div>
    </div>
    {dados.erro && <div style={{ marginBottom: 14 }}><ErroCarga erro={dados.erro} tentar={dados.recarregar} /></div>}
    {!grupos.length ? <div className="g-card"><Vazio icone={<Hourglass aria-hidden />} titulo="Ninguém aguarda vaga" texto="Quando uma turma lota, as próximas inscrições do chatbot entram aqui por ordem de chegada." /></div>
      : !visiveis.length ? <div className="g-card"><Vazio titulo="Nada encontrado" texto="Nenhuma turma ou pessoa corresponde à busca." acao={<button className="g-btn" onClick={() => filtros.definir({ q: '' })}>Limpar busca</button>} /></div>
        : <div style={{ display: 'grid', gap: 26, gridTemplateColumns: 'minmax(0, 1fr)' }}>{visiveis.map(g => {
          const t = g.turma;
          const fase = t ? FASES[t.fase] || { rotulo: t.fase, tom: 'neutro' } : null;
          const encerrada = !t || ENCERRADAS.includes(t.fase);
          const motivo = encerrada ? 'A turma não aceita mais participantes.' : t.livres === 0 ? 'Sem vaga livre. A promoção fica disponível quando uma vaga for liberada por cancelamento, indeferimento ou ampliação de vagas.' : null;
          const colunas: Coluna<Linha>[] = [
            { chave: 'pos', titulo: 'Posição', n: true, largura: 80, render: l => <b className="g-num">{g.fila.indexOf(l) + 1}º</b> },
            { chave: 'nome', titulo: 'Pessoa', render: l => <span className="principal">{l.usuario_id && pode('cidadaos.ver') ? <Link to={`/cidadaos/${l.usuario_id}`}>{l.nome}</Link> : l.nome}{g.fila.indexOf(l) < g.promoviveis && <> <Selo tom="sucesso">Próxima vaga</Selo></>}<span className="sub">{l.protocolo}</span></span> },
            { chave: 'bairro', titulo: 'Bairro', render: l => l.bairro || '—' },
            { chave: 'vinculo', titulo: 'Vínculo', render: l => <Selo tom={l.elegivel ? 'neutro' : 'perigo'}>{l.elegivel ? l.vinculo_rotulo : 'Sem vínculo'}</Selo> },
            { chave: 'criado_em', titulo: 'Na fila desde', render: l => <span title={fmt.quando(l.criado_em)}>{fmt.quando(l.criado_em)}<span className="sub">{fmt.relativo(l.criado_em)}</span></span> },
          ];
          return <section key={g.id} aria-labelledby={`fila-${g.id}`}>
            <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 10 }}>
              <div style={{ minWidth: 0 }}>
                <h2 id={`fila-${g.id}`} style={{ fontSize: 15, margin: 0, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Link to={`/turmas/${g.id}`} style={{ color: 'var(--g-text)' }}>{g.nome}</Link>{g.codigo && <span className="g-tag">{g.codigo}</span>}{fase && <Selo tom={fase.tom}>{fase.rotulo}</Selo>}
                </h2>
                <p style={{ margin: '3px 0 0', color: 'var(--g-muted)', fontSize: 12.5 }}>{fmt.n(g.fila.length)} na fila{t ? ` · ${fmt.n(t.livres)} vaga(s) livre(s) de ${fmt.n(t.vagas)}` : ''}{t?.local ? ` · ${t.local}` : ''}{t?.data_inicio ? ` · início ${fmt.data(t.data_inicio)}` : ''}</p>
              </div>
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                {t && <div style={{ width: 160 }}><BarraOcupacao ocupadas={t.ocupadas} vagas={t.vagas} /></div>}
                {pode('inscricoes.decidir') && <button className="g-btn primario peq" disabled={!g.promoviveis || promovendo === g.id} onClick={() => promover(g)} aria-describedby={motivo ? `motivo-${g.id}` : undefined}>
                  {promovendo === g.id ? <span className="g-spin" aria-hidden /> : <UserCheck aria-hidden />}{g.promoviveis ? `Promover ${g.promoviveis === 1 ? 'próximo da fila' : `${g.promoviveis} próximos da fila`}` : 'Promover próximo da fila'}
                </button>}
              </div>
            </div>
            {motivo && pode('inscricoes.decidir') && <p id={`motivo-${g.id}`} style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--g-muted)' }}>{motivo}</p>}
            <Tabela rotulo={`Fila de espera de ${g.nome}`} colunas={colunas} linhas={g.fila} chave={l => l.id} />
          </section>;
        })}</div>}
  </>;
}

function Interesse({ filtros }: { filtros: Filtros }) {
  const { pode } = useSessao();
  const aviso = useAviso();
  const dados = useCarregar(sinal => api<Interessado[]>('/api/gestao/interessados', { sinal }), []);
  const [alterados, setAlterados] = useState<Record<number, string>>({});
  const [salvando, setSalvando] = useState<number | null>(null);
  const [pagina, setPagina] = useState(1);
  const [busca, setBusca] = useBuscaAdiada(filtros.valores.q, q => filtros.definir({ q }));
  const { status, area } = filtros.valores;
  const q = filtros.valores.q.trim().toLowerCase();
  useEffect(() => { setPagina(1); }, [q, status, area]);

  const lista = useMemo(() => (dados.dados || []).map(l => ({ ...l, status: alterados[l.id] ?? l.status })), [dados.dados, alterados]);
  const areas = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lista) { const k = l.perfil_curso || 'Não informada'; m.set(k, (m.get(k) || 0) + 1); }
    return [...m].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
  }, [lista]);
  const filtradas = lista.filter(l => (!status || l.status === status) && (!area || (l.perfil_curso || 'Não informada') === area) && (!q || `${l.nome} ${l.regiao || ''} ${l.email || ''}`.toLowerCase().includes(q)));
  const temContato = lista.some(l => 'email' in l || 'whatsapp' in l);
  const POR = 25;

  async function mudar(l: Interessado, novo: string) {
    const antes = l.status;
    setAlterados(a => ({ ...a, [l.id]: novo }));
    setSalvando(l.id);
    try { await api(`/api/gestao/interessados/${l.id}`, { metodo: 'PUT', corpo: { status: novo } }); aviso.ok(`Situação de ${l.nome} atualizada para “${STATUS[novo]?.rotulo || novo}”.`); }
    catch (e) { setAlterados(a => ({ ...a, [l.id]: antes })); aviso.erro(e); } finally { setSalvando(null); }
  }

  if (dados.erro && !dados.dados) return <ErroCarga erro={dados.erro} tentar={dados.recarregar} />;

  const colunas: Coluna<Interessado>[] = [
    { chave: 'nome', titulo: 'Pessoa', render: l => <span className="principal">{l.nome}<span className="sub">{l.regiao || 'Região não informada'}</span></span> },
    { chave: 'perfil_curso', titulo: 'Área de interesse', render: l => l.perfil_curso || '—' },
    ...(temContato ? [{ chave: 'contato', titulo: 'Contato', render: (l: Interessado) => <span>{l.email || '—'}{l.whatsapp && <span className="sub">{l.whatsapp}</span>}</span> }] : []),
    { chave: 'criado_em', titulo: 'Registrado', render: l => <span title={fmt.quando(l.criado_em)}>{fmt.data(l.criado_em)}<span className="sub">{fmt.relativo(l.criado_em)}</span></span> },
    { chave: 'status', titulo: 'Situação', render: l => pode('inscricoes.decidir')
      ? <select className="g-select" style={{ height: 32, minWidth: 170, fontSize: 13 }} value={l.status} disabled={salvando === l.id} onChange={e => mudar(l, e.target.value)} aria-label={`Situação de ${l.nome}`}>
        {Object.entries(STATUS).map(([id, s]) => <option key={id} value={id}>{s.rotulo}</option>)}</select>
      : <Selo tom={STATUS[l.status]?.tom}>{STATUS[l.status]?.rotulo || l.status}</Selo> },
  ];

  return <>
    <div style={{ marginBottom: 16 }}><Alerta tom="info">Pedidos de aviso feitos por quem não encontrou turma aberta na área desejada. Este registro não é inscrição: quando houver turma, a pessoa se inscreve pelo chatbot, que confere o vínculo com Vitória.</Alerta></div>
    <div className="g-grade k21" style={{ alignItems: 'start' }}>
      <div style={{ minWidth: 0 }}>
        <div className="g-filtros">
          <div className="g-busca"><Search aria-hidden /><input className="g-input" type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome ou região" aria-label="Buscar interessados" /></div>
          <select className="g-select" value={status} onChange={e => filtros.definir({ status: e.target.value })} aria-label="Filtrar por situação">
            <option value="">Todas as situações</option>{Object.entries(STATUS).map(([id, s]) => <option key={id} value={id}>{s.rotulo}</option>)}</select>
          <select className="g-select" value={area} onChange={e => filtros.definir({ area: e.target.value })} aria-label="Filtrar por área">
            <option value="">Todas as áreas</option>{areas.map(a => <option key={a.rotulo} value={a.rotulo}>{a.rotulo}</option>)}</select>
          {(status || area || q) && <button className="g-btn fantasma peq" onClick={() => filtros.definir({ status: '', area: '', q: '' })}>Limpar filtros</button>}
        </div>
        <Tabela rotulo="Interesse espontâneo" colunas={colunas} linhas={filtradas.slice((pagina - 1) * POR, pagina * POR)} chave={l => l.id} carregando={dados.carregando && !dados.dados}
          vazio={lista.length ? <Vazio titulo="Nada encontrado" texto="Ajuste a busca ou os filtros." /> : <Vazio titulo="Nenhum pedido de aviso" texto="Quando alguém pedir para ser avisado de novas turmas no portal, o registro aparece aqui." />}
          rodape={filtradas.length > POR ? <Paginacao pagina={pagina} total={filtradas.length} porPagina={POR} aoMudar={setPagina} /> : filtradas.length ? <span className="g-num">{fmt.n(filtradas.length)} registro(s)</span> : undefined} />
      </div>
      <div className="g-card">
        <div className="g-card-cab"><div><h2>Demanda por área</h2><p>Todos os pedidos registrados. Ajuda a decidir onde abrir novas turmas.</p></div></div>
        <div className="g-card-corpo">{dados.dados ? <BarrasH rotulo="Pedidos de aviso por área de interesse" itens={areas} limite={12} /> : <div style={{ display: 'grid', gap: 12 }} aria-busy="true">{[70, 55, 40, 30].map(w => <Esqueleto key={w} h={12} w={`${w}%`} />)}</div>}
          {!!lista.length && <p style={{ margin: '14px 0 0', fontSize: 12.5, color: 'var(--g-muted)' }}>{fmt.n(lista.filter(l => l.status === 'aguardando').length)} pessoa(s) ainda aguardam contato. <Link to="/turmas">Ver turmas <ArrowUpRight size={12} style={{ verticalAlign: -1 }} /></Link></p>}
        </div>
      </div>
    </div>
  </>;
}
