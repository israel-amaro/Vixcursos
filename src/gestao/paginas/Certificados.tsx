// Certificados: emissão em lote para concluintes, consulta, vias rastreadas e revogação com justificativa.
// O certificado tem código único e QR Code que leva à validação pública; revogar não apaga o registro.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Ban, Download, ExternalLink, QrCode, Search } from 'lucide-react';
import { api, baixar, fmt } from '../api';
import { Abas, Alerta, Dialogo, ErroCarga, EsqueletoPagina, Kpi, Pagina, Paginacao, Selo, Tabela, Vazio, useAviso, useCarregar, useConfirmar, useFiltros, useSessao } from '../ui';
import type { Coluna } from '../ui';

type Via = { em: string; por: string };
type Certificado = {
  codigo: string; inscricao_id: number; turma_id: number; nome: string; curso: string; carga_horaria: number | null; periodo_inicio: string; periodo_fim: string;
  turma_codigo: string; local: string | null; frequencia: number | null; emitido_em: string; emitido_por: string; status: 'valido' | 'revogado';
  revogado_em?: string; revogado_por?: string; motivo_revogacao?: string; vias?: Via[];
};
type Apto = { inscricao_id: number; nome: string; turma_id: number; turma: string; turma_codigo: string };
type Resposta = { certificados: Certificado[]; aptos: Apto[]; totais: { validos: number; revogados: number; aptos: number } };
type Resultado = { emitidos: string[]; recusados: { id: number; erro: string }[] };

const POR_PAGINA = 20;
const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function Certificados() {
  const { pode, sessao } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const emite = pode('certificados.emitir');
  const { valores: f, definir } = useFiltros('certificados', { aba: '', q: '', status: '', turma: '', codigo: '', pagina: '1' });
  const { dados, erro, carregando, recarregar } = useCarregar(s => api<Resposta>('/api/gestao/certificados', { sinal: s }), []);
  const [selecao, setSelecao] = useState<Set<number>>(new Set());
  const [emitindo, setEmitindo] = useState(false);
  const [resultado, setResultado] = useState<(Resultado & { nomes: Record<number, string> }) | null>(null);
  const [detalhe, setDetalhe] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<string | null>(null);

  // ?codigo=QV-... vira busca na aba de emitidos e abre o detalhe.
  useEffect(() => {
    if (!f.codigo) return;
    const codigo = f.codigo.toUpperCase();
    definir({ q: codigo, aba: 'emitidos', codigo: '' });
    setDetalhe(codigo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.codigo]);

  const turmaId = Number(f.turma) || 0;
  const aba = (f.aba || (dados && emite && dados.aptos.length ? 'aptos' : 'emitidos')) as 'aptos' | 'emitidos';
  const turmas = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of dados?.certificados || []) m.set(c.turma_id, `${c.turma_codigo} · ${c.curso}`);
    for (const a of dados?.aptos || []) if (!m.has(a.turma_id)) m.set(a.turma_id, `${a.turma_codigo} · ${a.turma}`);
    return [...m].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  }, [dados]);

  const emitidos = useMemo(() => {
    const q = normal(f.q.trim());
    return (dados?.certificados || []).filter(c => (!turmaId || c.turma_id === turmaId) && (!f.status || c.status === f.status) && (!q || normal(`${c.codigo} ${c.nome} ${c.curso} ${c.turma_codigo}`).includes(q)));
  }, [dados, f.q, f.status, turmaId]);
  const aptos = (dados?.aptos || []).filter(a => !turmaId || a.turma_id === turmaId);
  const grupos = useMemo(() => {
    const m = new Map<number, { turma: string; codigo: string; itens: Apto[] }>();
    for (const a of aptos) { const g = m.get(a.turma_id) || { turma: a.turma, codigo: a.turma_codigo, itens: [] }; g.itens.push(a); m.set(a.turma_id, g); }
    return [...m.entries()];
  }, [aptos]);
  const pagina = Math.max(1, Number(f.pagina) || 1);
  const visiveis = emitidos.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const vias = (dados?.certificados || []).reduce((s, c) => s + (c.vias?.length || 0), 0);
  const horas = (dados?.certificados || []).filter(c => c.status === 'valido').reduce((s, c) => s + (c.carga_horaria || 0), 0);
  const atual = detalhe ? dados?.certificados.find(c => c.codigo === detalhe) : undefined;

  const alternar = (ids: number[], marcar: boolean) => setSelecao(s => { const n = new Set(s); for (const id of ids) { if (marcar) n.add(id); else n.delete(id); } return n; });

  const emitir = async () => {
    const ids = [...selecao];
    if (!ids.length) return;
    const ok = await confirmar({ titulo: `Emitir ${ids.length} certificado(s)?`, botao: 'Emitir certificados',
      texto: 'O sistema confere de novo a conclusão e a frequência mínima de cada pessoa. Cada certificado recebe um código único com QR Code de validação.' });
    if (!ok) return;
    setEmitindo(true);
    const nomes = Object.fromEntries((dados?.aptos || []).map(a => [a.inscricao_id, a.nome]));
    try {
      const r = await api<Resultado>('/api/gestao/certificados', { metodo: 'POST', corpo: { inscricao_ids: ids } });
      setResultado({ ...r, nomes });
      setSelecao(new Set());
      aviso.ok(`${r.emitidos.length} certificado(s) emitido(s).`);
      recarregar();
    } catch (e) { aviso.erro(e); } finally { setEmitindo(false); }
  };

  const baixarPdf = async (c: Certificado) => {
    setBaixando(c.codigo);
    try {
      await baixar(`/api/gestao/certificados/${c.codigo}.pdf`);
      const via = (c.vias?.length || 0) + 1;
      aviso.ok(via > 1 ? `PDF gerado. Reemissão registrada (via ${via}).` : 'PDF gerado. Primeira via registrada.');
      recarregar();
    } catch (e) { aviso.erro(e); } finally { setBaixando(null); }
  };

  const revogar = async (c: Certificado) => {
    const motivo = await confirmar({ titulo: `Revogar ${c.codigo}?`, botao: 'Revogar certificado', perigo: true,
      texto: <>O certificado de <b>{c.nome}</b> continua consultável na validação pública, marcado como revogado com o motivo informado. Esta ação não pode ser desfeita.</>,
      justificativa: { rotulo: 'Motivo da revogação', minimo: 10, placeholder: 'Ex.: emitido para a turma errada; será reemitido após correção.' } });
    if (!motivo) return;
    try {
      await api(`/api/gestao/certificados/${c.codigo}/revogar`, { metodo: 'POST', corpo: { motivo } });
      aviso.ok(`${c.codigo} revogado.`);
      recarregar();
    } catch (e) { aviso.erro(e); }
  };

  const colunas: Coluna<Certificado>[] = [
    { chave: 'codigo', titulo: 'Código', render: c => <><span className="principal g-num" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12.5 }}>{c.codigo}</span><span className="sub">{fmt.data(c.emitido_em)}</span></> },
    { chave: 'nome', titulo: 'Participante', render: c => <><span className="principal">{c.nome}</span><span className="sub">{c.curso}</span></> },
    { chave: 'turma_codigo', titulo: 'Turma', render: c => <Link to={`/turmas/${c.turma_id}`}>{c.turma_codigo}</Link> },
    { chave: 'carga_horaria', titulo: 'Carga', n: true, render: c => (c.carga_horaria ? `${c.carga_horaria} h` : '—') },
    { chave: 'frequencia', titulo: 'Freq.', n: true, render: c => (c.frequencia === null || c.frequencia === undefined ? '—' : `${c.frequencia.toLocaleString('pt-BR')}%`) },
    { chave: 'status', titulo: 'Situação', render: c => (c.status === 'valido' ? <Selo tom="sucesso">Válido</Selo> : <span title={c.motivo_revogacao}><Selo tom="perigo">Revogado</Selo></span>) },
    { chave: 'vias', titulo: 'Vias', n: true, render: c => <span title="Cada download do PDF é registrado como uma via">{c.vias?.length || 0}</span> },
    { chave: 'acoes', titulo: 'Ações', render: c => <div style={{ display: 'flex', gap: 4 }}>
      <button className="g-btn peq icone" onClick={() => baixarPdf(c)} disabled={baixando === c.codigo} aria-label={`Baixar PDF de ${c.codigo}`} title="Baixar PDF (registra uma via)">{baixando === c.codigo ? <span className="g-spin" aria-hidden /> : <Download />}</button>
      <a className="g-btn peq icone" href={`/validar/${c.codigo}`} target="_blank" rel="noopener noreferrer" aria-label={`Abrir validação pública de ${c.codigo} em nova aba`} title="Abrir validação pública"><ExternalLink /></a>
      {emite && c.status === 'valido' && <button className="g-btn peq icone perigo" onClick={() => revogar(c)} aria-label={`Revogar ${c.codigo}`} title="Revogar"><Ban /></button>}
    </div> },
  ];

  return <Pagina titulo="Certificados" subtitulo="Emita certificados para concluintes, gere vias em PDF e revogue com justificativa. A validação pública confirma a autenticidade pelo código ou QR Code.">
    {erro && <ErroCarga erro={erro} tentar={recarregar} />}
    {!dados && carregando && <EsqueletoPagina />}
    {dados && <>
      <div className="g-kpis" style={{ marginBottom: 16 }}>
        <Kpi rotulo="Certificados válidos" valor={fmt.n(dados.totais.validos)} detalhe={`${fmt.n(horas)} horas certificadas`} />
        <Kpi rotulo="Aptos a receber" valor={fmt.n(dados.totais.aptos)} detalhe="Concluintes sem certificado" />
        <Kpi rotulo="Revogados" valor={fmt.n(dados.totais.revogados)} detalhe="Continuam consultáveis" />
        <Kpi rotulo="Vias geradas" valor={fmt.n(vias)} detalhe="Downloads registrados" />
      </div>

      <div style={{ marginBottom: 16 }}><Alerta tom="info" titulo="Como funciona">
        Cada certificado tem código único no formato QV-XXXX-XXXX e QR Code que abre a página pública de validação, que mostra apenas o nome abreviado. Cada download do PDF fica registrado como via. Revogar mantém o registro e passa a exibi-lo como revogado.
        {sessao?.demonstracao && <> No ambiente de demonstração os PDFs saem com a marca d’água “sem validade oficial”.</>}
      </Alerta></div>

      {resultado && <div style={{ marginBottom: 16 }}><Alerta tom={resultado.recusados.length ? 'aviso' : 'sucesso'} titulo={`${resultado.emitidos.length} emitido(s)${resultado.recusados.length ? `, ${resultado.recusados.length} recusado(s)` : ''}`}>
        {resultado.emitidos.length > 0 && <>Códigos: {resultado.emitidos.join(', ')}.</>}
        {resultado.recusados.length > 0 && <ul>{resultado.recusados.map(r => <li key={r.id}>{resultado.nomes[r.id] || `Inscrição ${r.id}`}: {r.erro}</li>)}</ul>}
        <button className="g-btn peq fantasma" style={{ marginTop: 6 }} onClick={() => setResultado(null)}>Fechar</button>
      </Alerta></div>}

      <Abas abas={[{ id: 'aptos', rotulo: 'Aptos a receber', contagem: dados.aptos.length }, { id: 'emitidos', rotulo: 'Emitidos', contagem: dados.certificados.length }]} ativa={aba} aoMudar={id => definir({ aba: id })} />

      <div className="g-filtros">
        {aba === 'emitidos' && <label className="g-busca"><Search aria-hidden /><input className="g-input" type="search" value={f.q} onChange={e => definir({ q: e.target.value })} placeholder="Código ou nome" aria-label="Buscar por código ou nome" /></label>}
        <select className="g-select" value={f.turma} onChange={e => definir({ turma: e.target.value })} aria-label="Turma">
          <option value="">Todas as turmas</option>
          {turmas.map(([id, rot]) => <option key={id} value={id}>{rot}</option>)}
        </select>
        {aba === 'emitidos' && <select className="g-select" value={f.status} onChange={e => definir({ status: e.target.value })} aria-label="Situação">
          <option value="">Todas as situações</option><option value="valido">Válidos</option><option value="revogado">Revogados</option>
        </select>}
      </div>

      {aba === 'aptos' ? <>
        {!emite && aptos.length > 0 && <div style={{ marginBottom: 12 }}><Alerta tom="info">Seu perfil consulta os concluintes; a emissão é feita pela coordenação.</Alerta></div>}
        {grupos.length ? <div style={{ display: 'grid', gap: 14 }}>{grupos.map(([id, g]) => {
          const ids = g.itens.map(i => i.inscricao_id);
          const todos = ids.every(i => selecao.has(i)), algum = ids.some(i => selecao.has(i));
          return <section key={id} className="g-card" aria-labelledby={`apt-${id}`}>
            <div className="g-card-cab" style={{ paddingBottom: 12, borderBottom: '1px solid var(--g-border)' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}>
                {emite && <input type="checkbox" className="g-check" style={{ width: 16, height: 16, accentColor: 'var(--g-navy)' }} checked={todos} ref={el => { if (el) el.indeterminate = algum && !todos; }}
                  onChange={() => alternar(ids, !todos)} aria-label={`Selecionar todos de ${g.codigo}`} />}
                <div style={{ minWidth: 0 }}><h3 id={`apt-${id}`}>{g.turma}</h3><p>{g.codigo} · {g.itens.length} concluinte(s)</p></div>
              </div>
              <Link to={`/turmas/${id}`} className="g-btn peq fantasma">Ver turma</Link>
            </div>
            <ul className="g-lista">{g.itens.map(a => <li key={a.inscricao_id}>
              {emite ? <label className="g-check" style={{ display: 'flex', padding: '10px 18px', width: '100%' }}>
                <input type="checkbox" checked={selecao.has(a.inscricao_id)} onChange={e => alternar([a.inscricao_id], e.target.checked)} />{a.nome}
              </label> : <div style={{ padding: '10px 18px' }}>{a.nome}</div>}
            </li>)}</ul>
          </section>;
        })}</div> : <div className="g-card"><Vazio icone={<Award aria-hidden />} titulo="Nenhum concluinte aguardando certificado" texto="Concluintes aparecem aqui depois que a turma é encerrada na tela de Frequência." /></div>}
        {emite && selecao.size > 0 && <div className="g-lote" role="region" aria-label="Ações em lote">
          <span><b className="g-num">{selecao.size}</b> selecionado(s)</span>
          <button className="g-btn peq" onClick={() => setSelecao(new Set())}>Limpar</button>
          <button className="g-btn primario" onClick={emitir} disabled={emitindo}>{emitindo ? <span className="g-spin" aria-hidden /> : <Award aria-hidden />} Emitir certificados ({selecao.size})</button>
        </div>}
      </> : <Tabela rotulo="Certificados emitidos" colunas={colunas} linhas={visiveis} chave={c => c.codigo} aoClicar={c => setDetalhe(c.codigo)} carregando={carregando}
        vazio={<Vazio icone={<QrCode aria-hidden />} titulo={dados.certificados.length ? 'Nenhum certificado no filtro' : 'Nenhum certificado emitido'} texto={dados.certificados.length ? 'Confira o código ou limpe os filtros.' : 'Os certificados emitidos aparecem aqui.'} />}
        rodape={emitidos.length > POR_PAGINA ? <Paginacao pagina={pagina} total={emitidos.length} porPagina={POR_PAGINA} aoMudar={p => definir({ pagina: String(p) }, { manterPagina: true })} /> : undefined} />}
    </>}

    <Dialogo aberto={Boolean(atual)} gaveta aoFechar={() => setDetalhe(null)} titulo={atual?.codigo} descricao={atual && <>{atual.nome} · {atual.curso}</>}
      rodape={atual && <>
        {emite && atual.status === 'valido' && <button className="g-btn perigo" style={{ marginRight: 'auto' }} onClick={() => revogar(atual)}><Ban aria-hidden /> Revogar</button>}
        <a className="g-btn" href={`/validar/${atual.codigo}`} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden /> Validação pública</a>
        <button className="g-btn primario" onClick={() => baixarPdf(atual)} disabled={baixando === atual.codigo}>{baixando === atual.codigo ? <span className="g-spin" aria-hidden /> : <Download aria-hidden />} Baixar PDF</button>
      </>}>
      {atual && <div style={{ display: 'grid', gap: 18 }}>
        {atual.status === 'revogado' ? <Alerta tom="perigo" titulo="Certificado revogado">Revogado em {fmt.quando(atual.revogado_em)} por {atual.revogado_por || '—'}. Motivo: {atual.motivo_revogacao || '—'}</Alerta>
          : <Alerta tom="sucesso" titulo="Certificado válido">A validação pública confirma este código.</Alerta>}
        <dl className="g-dl">
          <dt>Participante</dt><dd>{atual.nome}</dd>
          <dt>Curso</dt><dd>{atual.curso}</dd>
          <dt>Turma</dt><dd><Link to={`/turmas/${atual.turma_id}`}>{atual.turma_codigo}</Link>{atual.local ? ` · ${atual.local}` : ''}</dd>
          <dt>Período</dt><dd>{fmt.data(atual.periodo_inicio)} a {fmt.data(atual.periodo_fim)}</dd>
          <dt>Carga horária</dt><dd>{atual.carga_horaria ? `${atual.carga_horaria} horas` : '—'}</dd>
          <dt>Frequência</dt><dd>{atual.frequencia === null || atual.frequencia === undefined ? '—' : `${atual.frequencia.toLocaleString('pt-BR')}%`}</dd>
          <dt>Emitido</dt><dd>{fmt.quando(atual.emitido_em)} por {atual.emitido_por}</dd>
        </dl>
        <div>
          <h3 style={{ fontSize: 14, margin: '0 0 10px' }}>Vias geradas ({atual.vias?.length || 0})</h3>
          {atual.vias?.length ? <ol className="g-tempo">{atual.vias.slice().reverse().map((v, n) => <li key={v.em + n}>
            <time>{fmt.quando(v.em)}</time><p>{atual.vias!.length - n === 1 ? 'Primeira via' : `Reemissão (via ${atual.vias!.length - n})`} por {v.por}</p>
          </li>)}</ol> : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Nenhum PDF gerado ainda.</p>}
        </div>
      </div>}
    </Dialogo>
  </Pagina>;
}
