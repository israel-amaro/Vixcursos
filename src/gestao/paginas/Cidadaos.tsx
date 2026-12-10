// Cidadãos atendidos: busca, filtros por bairro, vínculo e trajetória; possíveis duplicados para conferência humana.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, GitMerge, Search, Users } from 'lucide-react';
import { api, fmt, qs } from '../api';
import { Abas, Alerta, Chip, ErroCarga, Esqueleto, Pagina, Paginacao, SeletorColunas, Selo, Tabela, Vazio, useAviso, useCarregar, useColunasOcultas, useConfirmar, useFiltros, useSessao } from '../ui';
import type { Coluna } from '../ui';

type Linha = { id: number; nome: string; bairro: string | null; municipio: string | null; vinculo: string | null; vinculo_rotulo: string; elegivel: boolean; inscricoes: number; ativas: number; concluidos: number; cursando: number; criado_em: string | null; email?: string | null; telefone?: string | null };
type Resposta = { total: number; pagina: number; por_pagina: number; linhas: Linha[] };
type Grupo = { motivo: string; chave: string; pessoas: { id: number; nome: string; bairro: string | null; criado_em: string | null; email?: string | null }[] };

const VINCULOS: Record<string, string> = { morador: 'Mora em Vitória', trabalhador: 'Trabalha em Vitória' };
const TRAJETORIAS: Record<string, string> = { cursando: 'Cursando agora', concluintes: 'Com curso concluído', sem_inscricao: 'Sem inscrição' };
const PADRAO = { aba: 'lista', q: '', bairro: '', vinculo: '', trajetoria: '', pagina: '1' };

export default function Cidadaos() {
  const filtros = useFiltros('cidadaos', PADRAO);
  const aba = filtros.valores.aba === 'duplicados' ? 'duplicados' : 'lista';
  const duplicados = useCarregar(sinal => api<{ grupos: Grupo[] }>('/api/gestao/cidadaos/duplicados', { sinal }), []);
  return <Pagina titulo="Cidadãos" subtitulo="Pessoas cadastradas pelo chatbot e a trajetória de cada uma no programa. O Qualifica Vix atende quem mora ou trabalha em Vitória (ES)."
    migalhas={[{ rotulo: 'Cidadãos' }]}>
    <Abas abas={[{ id: 'lista', rotulo: 'Cadastros' }, { id: 'duplicados', rotulo: 'Possíveis duplicados', contagem: duplicados.dados?.grupos.length }]} ativa={aba} aoMudar={id => filtros.definir({ aba: id })} />
    {aba === 'lista' ? <Lista filtros={filtros} /> : <Duplicados dados={duplicados} />}
  </Pagina>;
}

function Lista({ filtros }: { filtros: ReturnType<typeof useFiltros<typeof PADRAO>> }) {
  const navegar = useNavigate();
  const { q, bairro, vinculo, trajetoria } = filtros.valores;
  const pagina = Math.max(1, Number(filtros.valores.pagina) || 1);
  const [busca, setBusca] = useState(q);
  useEffect(() => { setBusca(q); }, [q]);
  useEffect(() => { if (busca === q) return; const t = setTimeout(() => filtros.definir({ q: busca }), 300); return () => clearTimeout(t); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);
  const opcoes = useCarregar(sinal => api<{ bairros: string[] }>('/api/gestao/opcoes', { sinal }), []);
  const dados = useCarregar(sinal => api<Resposta>(`/api/gestao/cidadaos${qs({ q, bairro, vinculo, trajetoria, pagina, por_pagina: 25 })}`, { sinal }), [q, bairro, vinculo, trajetoria, pagina]);
  const [ocultas, setOcultas] = useColunasOcultas('cidadaos', ['telefone']);
  const linhas = dados.dados?.linhas || [];
  const temContato = linhas.some(l => 'email' in l);

  const colunas: Coluna<Linha>[] = [
    { chave: 'nome', titulo: 'Nome', render: l => <span className="principal">{l.nome}<span className="sub">{[l.bairro, l.municipio && l.municipio !== 'Vitória' ? l.municipio : null].filter(Boolean).join(' · ') || 'Bairro não informado'}</span></span> },
    { chave: 'vinculo', titulo: 'Vínculo com Vitória', render: l => <Selo tom={l.elegivel ? 'sucesso' : 'perigo'}>{l.elegivel ? l.vinculo_rotulo : 'Sem vínculo registrado'}</Selo> },
    { chave: 'inscricoes', titulo: 'Inscrições', n: true, render: l => fmt.n(l.inscricoes) },
    { chave: 'ativas', titulo: 'Ativas', n: true, render: l => fmt.n(l.ativas) },
    { chave: 'concluidos', titulo: 'Concluídos', n: true, render: l => l.concluidos ? <b>{fmt.n(l.concluidos)}</b> : '0' },
    ...(temContato ? [
      { chave: 'email', titulo: 'E-mail', opcional: true, render: (l: Linha) => l.email || '—' },
      { chave: 'telefone', titulo: 'Telefone', opcional: true, render: (l: Linha) => l.telefone || '—' },
    ] : []),
    { chave: 'criado_em', titulo: 'Cadastro', opcional: true, render: l => fmt.data(l.criado_em) },
  ];

  const chips = filtros.ativos.filter(k => k !== 'aba');
  const rotuloChip = (k: string) => k === 'q' ? `Busca: “${q}”` : k === 'bairro' ? `Bairro: ${bairro}` : k === 'vinculo' ? VINCULOS[vinculo] || vinculo : k === 'trajetoria' ? TRAJETORIAS[trajetoria] || trajetoria : k;

  return <>
    <div className="g-filtros">
      <div className="g-busca"><Search aria-hidden /><input className="g-input" type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder={temContato ? 'Buscar por nome, bairro ou e-mail' : 'Buscar por nome ou bairro'} aria-label="Buscar cidadãos" /></div>
      <select className="g-select" value={bairro} onChange={e => filtros.definir({ bairro: e.target.value })} aria-label="Filtrar por bairro">
        <option value="">Todos os bairros</option>{(opcoes.dados?.bairros || []).map(b => <option key={b} value={b}>{b}</option>)}</select>
      <select className="g-select" value={vinculo} onChange={e => filtros.definir({ vinculo: e.target.value })} aria-label="Filtrar por vínculo com Vitória">
        <option value="">Todos os vínculos</option>{Object.entries(VINCULOS).map(([id, r]) => <option key={id} value={id}>{r}</option>)}</select>
      <select className="g-select" value={trajetoria} onChange={e => filtros.definir({ trajetoria: e.target.value })} aria-label="Filtrar por trajetória">
        <option value="">Toda trajetória</option>{Object.entries(TRAJETORIAS).map(([id, r]) => <option key={id} value={id}>{r}</option>)}</select>
      <div style={{ marginLeft: 'auto' }}><SeletorColunas colunas={colunas} ocultas={ocultas} aoMudar={setOcultas} /></div>
    </div>
    {!!chips.length && <div className="g-chips">{chips.map(k => <Chip key={k} aoRemover={() => filtros.definir({ [k]: '' })}>{rotuloChip(k)}</Chip>)}
      <button className="g-btn fantasma peq" onClick={() => filtros.definir({ q: '', bairro: '', vinculo: '', trajetoria: '' })}>Limpar tudo</button></div>}
    {dados.erro ? <ErroCarga erro={dados.erro} tentar={dados.recarregar} />
      : <Tabela rotulo="Cidadãos cadastrados" colunas={colunas} ocultas={ocultas} linhas={linhas} chave={l => l.id} carregando={dados.carregando}
        aoClicar={l => navegar(`/cidadaos/${l.id}`)}
        vazio={chips.length ? <Vazio titulo="Ninguém encontrado" texto="Nenhum cadastro corresponde aos filtros. Revise a grafia ou remova algum filtro."
          acao={<button className="g-btn" onClick={() => filtros.definir({ q: '', bairro: '', vinculo: '', trajetoria: '' })}>Limpar filtros</button>} />
          : <Vazio icone={<Users aria-hidden />} titulo="Nenhum cadastro ainda" texto="Os cadastros são criados quando alguém se inscreve pelo chatbot do portal." />}
        rodape={dados.dados && dados.dados.total > 0 ? <Paginacao pagina={pagina} total={dados.dados.total} porPagina={dados.dados.por_pagina} aoMudar={p => filtros.definir({ pagina: String(p) }, { manterPagina: true })} /> : undefined} />}
    {!temContato && dados.dados && linhas.length > 0 && <p style={{ fontSize: 12.5, color: 'var(--g-muted)', margin: '10px 2px 0' }}>Dados de contato não aparecem para o seu perfil de acesso.</p>}
  </>;
}

function Duplicados({ dados }: { dados: ReturnType<typeof useCarregar<{ grupos: Grupo[] }>> }) {
  const { pode } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function ignorar(g: Grupo) {
    const justificativa = await confirmar({ titulo: 'Marcar como pessoas diferentes?', botao: 'São pessoas diferentes',
      texto: <>Os {g.pessoas.length} cadastros ({g.pessoas.map(p => p.nome).join(', ')}) deixam de aparecer nesta lista. Nenhum dado é alterado ou unido.</>,
      justificativa: { rotulo: 'Como você confirmou que são pessoas diferentes?', minimo: 5, placeholder: 'Ex.: datas de nascimento e endereços diferentes, confirmado por telefone.' } });
    if (!justificativa) return;
    setOcupado(g.chave);
    try { await api('/api/gestao/cidadaos/duplicados/ignorar', { metodo: 'POST', corpo: { chave: g.chave, justificativa } }); aviso.ok('Grupo marcado como pessoas diferentes.'); dados.recarregar(); }
    catch (e) { aviso.erro(e); } finally { setOcupado(null); }
  }

  return <>
    <div style={{ marginBottom: 16 }}><Alerta tom="info" titulo="O sistema nunca une cadastros automaticamente">
      Os grupos abaixo têm o mesmo e-mail, o mesmo CPF ou o mesmo nome completo. Compare as fichas: se forem a mesma pessoa, corrija os dados manualmente com justificativa; se forem pessoas diferentes, marque o grupo para que ele deixe de aparecer.
    </Alerta></div>
    {dados.erro ? <ErroCarga erro={dados.erro} tentar={dados.recarregar} />
      : !dados.dados ? <div className="g-card g-card-corpo" style={{ display: 'grid', gap: 14 }} aria-busy="true">{[80, 60, 70].map(w => <Esqueleto key={w} h={14} w={`${w}%`} />)}</div>
        : !dados.dados.grupos.length ? <div className="g-card"><Vazio icone={<GitMerge aria-hidden />} titulo="Nenhum possível duplicado" texto="Não há cadastros com e-mail, CPF ou nome completo repetidos pendentes de conferência." /></div>
          : <div style={{ display: 'grid', gap: 14 }}>{dados.dados.grupos.map(g =>
            <section key={g.chave} className="g-card" aria-label={`${g.motivo}: ${g.pessoas.map(p => p.nome).join(', ')}`}>
              <div className="g-card-cab"><div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><Selo tom="aviso">{g.motivo}</Selo><span style={{ color: 'var(--g-muted)', fontSize: 12.5 }}>{g.pessoas.length} cadastros</span></div>
                {pode('cidadaos.editar') && <button className="g-btn peq" disabled={ocupado === g.chave} onClick={() => ignorar(g)}>São pessoas diferentes</button>}</div>
              <div className="g-card-corpo" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                {g.pessoas.map(p => <div key={p.id} style={{ border: '1px solid var(--g-border)', borderRadius: 10, padding: '10px 12px', minWidth: 0 }}>
                  <b style={{ display: 'block', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nome}</b>
                  <dl className="g-dl" style={{ fontSize: 12.5, marginTop: 6, gap: '3px 10px' }}>
                    <dt>Cadastro</dt><dd>#{p.id}</dd>
                    <dt>Bairro</dt><dd>{p.bairro || '—'}</dd>
                    <dt>Criado em</dt><dd>{fmt.data(p.criado_em)}</dd>
                    {'email' in p && <><dt>E-mail</dt><dd style={{ overflowWrap: 'anywhere' }}>{p.email || '—'}</dd></>}
                  </dl>
                  <Link to={`/cidadaos/${p.id}`} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', marginTop: 8, fontSize: 13, fontWeight: 600 }}>Abrir ficha <ArrowUpRight size={13} aria-hidden /></Link>
                </div>)}
              </div>
            </section>)}</div>}
  </>;
}
