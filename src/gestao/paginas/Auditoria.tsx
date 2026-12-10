// Trilha de auditoria: somente acréscimo; quem fez, quando, o quê e o que mudou. Senhas nunca são gravadas.
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, History, Search, ShieldCheck } from 'lucide-react';
import { api, fmt, qs } from '../api';
import { Alerta, Chip, ErroCarga, Esqueleto, Pagina, Paginacao, Vazio, useCarregar, useFiltros, useSessao } from '../ui';

type Entrada = { id: string | number; em: string; ator: { id: number | null; nome: string; perfil: string }; acao: string; entidade: string | null; entidade_id: string | number | null; resumo: string; alteracoes?: Record<string, [unknown, unknown]>; justificativa?: string; origem: string | null };
type Resposta = { total: number; pagina: number; por_pagina: number; entradas: Entrada[]; atores: { id: number; nome: string; perfil: string }[] };

const ACOES: [string, string][] = [
  ['turma.', 'Turmas'], ['curso.', 'Cursos'], ['inscricao.', 'Inscrições'], ['espera.', 'Lista de espera'], ['frequencia.', 'Frequência'], ['certificado.', 'Certificados'],
  ['cidadao.', 'Cidadãos'], ['interessado.', 'Interesse espontâneo'], ['instrutor.', 'Instrutores'], ['faq.', 'FAQ do chatbot'], ['chatbot.', 'Dúvidas do chatbot'],
  ['relatorio.', 'Relatórios'], ['exportacao.', 'Exportações'], ['usuario.', 'Usuários'], ['senha.', 'Senhas'], ['sessao.', 'Sessões'], ['configuracoes.', 'Configurações'],
];
const ENTIDADES: Record<string, string> = { turma: 'Turma', curso: 'Curso', inscricao: 'Inscrição', cidadao: 'Cidadão', usuario: 'Usuário', faq: 'FAQ', instrutor: 'Instrutor', relatorio: 'Relatório', interessado: 'Interesse', configuracao: 'Configuração', certificado: 'Certificado' };
const MONO = { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 11.5 } as const;
const PADRAO = { q: '', acao: '', ator: '', de: '', ate: '', pagina: '1' };

const valor = (v: unknown) => v === null || v === undefined || v === '' ? <i style={{ color: 'var(--g-faint)' }}>vazio</i> : typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : typeof v === 'object' ? JSON.stringify(v) : String(v);
function linkEntidade(e: Entrada) {
  const id = e.entidade_id;
  if (id === null || id === undefined || id === '') return null;
  if (e.entidade === 'turma') return `/turmas/${id}`;
  if (e.entidade === 'cidadao') return `/cidadaos/${id}`;
  if (e.entidade === 'inscricao') return `/inscricoes?id=${id}`;
  if (e.entidade === 'curso') return `/cursos?id=${id}`;
  return null;
}

export default function Auditoria() {
  const { pode, sessao } = useSessao();
  const filtros = useFiltros('auditoria', PADRAO);
  const { q, acao, ator, de, ate } = filtros.valores;
  const pagina = Math.max(1, Number(filtros.valores.pagina) || 1);
  const [busca, setBusca] = useState(q);
  const [abertas, setAbertas] = useState<Set<string | number>>(new Set());
  useEffect(() => { setBusca(q); }, [q]);
  useEffect(() => { if (busca === q) return; const t = setTimeout(() => filtros.definir({ q: busca }), 300); return () => clearTimeout(t); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);
  const periodoInvalido = Boolean(de && ate && de > ate);
  const dados = useCarregar(sinal => pode('auditoria.ver') && !periodoInvalido ? api<Resposta>(`/api/gestao/auditoria${qs({ q, acao, ator, de, ate, pagina })}`, { sinal }) : Promise.resolve(null), [q, acao, ator, de, ate, pagina, periodoInvalido]);

  if (!pode('auditoria.ver')) return <Pagina titulo="Auditoria" migalhas={[{ rotulo: 'Auditoria' }]}>
    <div className="g-card"><Vazio icone={<ShieldCheck aria-hidden />} titulo="Acesso restrito" texto="A trilha de auditoria é consultada pelo superadministrador e pelo perfil Auditor." /></div></Pagina>;

  const r = dados.dados;
  const perfil = (id: string) => sessao?.perfis[id]?.nome || (id === 'sistema' ? 'Sistema' : id);
  const alternar = (id: string | number) => setAbertas(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const rotuloAcao = (a: string) => ACOES.find(([p]) => a.startsWith(p))?.[1];
  const chips = filtros.ativos;
  const rotuloChip = (k: string) => k === 'q' ? `Busca: “${q}”` : k === 'acao' ? `Área: ${rotuloAcao(acao) || acao}` : k === 'ator' ? `Pessoa: ${r?.atores.find(a => String(a.id) === ator)?.nome || ator}` : k === 'de' ? `De ${fmt.data(de)}` : k === 'ate' ? `Até ${fmt.data(ate)}` : k;
  const limpar = () => filtros.definir({ q: '', acao: '', ator: '', de: '', ate: '' });

  return <Pagina titulo="Auditoria" subtitulo="Registro de tudo o que a equipe fez no portal: quem, quando, o quê e o que mudou." migalhas={[{ rotulo: 'Auditoria' }]}>
    <div style={{ marginBottom: 16 }}><Alerta tom="info" titulo="Trilha somente de acréscimo">Os registros não podem ser editados nem apagados, nem pelo superadministrador. Senhas, tokens e documentos nunca são gravados; campos sensíveis aparecem como [protegido] e a origem é um identificador anônimo do IP.</Alerta></div>
    <div className="g-filtros">
      <div className="g-busca"><Search aria-hidden /><input className="g-input" type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar no resumo, pessoa ou ação" aria-label="Buscar na auditoria" /></div>
      <select className="g-select" value={acao} onChange={e => filtros.definir({ acao: e.target.value })} aria-label="Filtrar por área">
        <option value="">Todas as áreas</option>{ACOES.map(([p, rot]) => <option key={p} value={p}>{rot}</option>)}</select>
      <select className="g-select" value={ator} onChange={e => filtros.definir({ ator: e.target.value })} aria-label="Filtrar por pessoa">
        <option value="">Todas as pessoas</option>{(r?.atores || []).slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}</select>
      <label className="g-check" style={{ gap: 6 }}><span style={{ fontSize: 12.5, color: 'var(--g-muted)' }}>De</span><input className="g-input" type="date" value={de} max={ate || undefined} onChange={e => filtros.definir({ de: e.target.value })} style={{ minWidth: 0, width: 150 }} /></label>
      <label className="g-check" style={{ gap: 6 }}><span style={{ fontSize: 12.5, color: 'var(--g-muted)' }}>até</span><input className="g-input" type="date" value={ate} min={de || undefined} onChange={e => filtros.definir({ ate: e.target.value })} style={{ minWidth: 0, width: 150 }} /></label>
    </div>
    {!!chips.length && <div className="g-chips">{chips.map(k => <Chip key={k} aoRemover={() => filtros.definir({ [k]: '' })}>{rotuloChip(k)}</Chip>)}<button className="g-btn fantasma peq" onClick={limpar}>Limpar tudo</button></div>}
    {periodoInvalido ? <Alerta tom="aviso">A data final precisa ser igual ou posterior à inicial.</Alerta>
      : dados.erro ? <ErroCarga erro={dados.erro} tentar={dados.recarregar} />
        : <div className="g-tabela-moldura">
          <div className="g-tabela-rolagem">
            <table className="g-tabela" aria-label="Trilha de auditoria" aria-busy={dados.carregando}>
              <thead><tr><th style={{ width: 36 }}><span className="g-sr">Detalhes</span></th><th>Quando</th><th>Quem</th><th>Ação</th><th>Resumo</th></tr></thead>
              <tbody>
                {!r ? Array.from({ length: 8 }, (_, i) => <tr key={i}><td /><td><Esqueleto h={12} w={110} /></td><td><Esqueleto h={12} w={120} /></td><td><Esqueleto h={12} w={100} /></td><td><Esqueleto h={12} w="80%" /></td></tr>)
                  : r.entradas.map(e => {
                    const temDetalhe = Boolean((e.alteracoes && Object.keys(e.alteracoes).length) || e.justificativa || e.entidade || e.origem);
                    const aberta = abertas.has(e.id);
                    const link = linkEntidade(e);
                    return <Fragment key={e.id}>
                      <tr className={temDetalhe ? 'clicavel' : ''} onClick={temDetalhe ? ev => { if (!(ev.target as HTMLElement).closest('a,button')) alternar(e.id); } : undefined}>
                        <td style={{ paddingRight: 0 }}>{temDetalhe && <button className="g-btn fantasma peq icone" style={{ width: 26, height: 26 }} aria-expanded={aberta} aria-controls={`det-${e.id}`} aria-label={aberta ? 'Ocultar detalhes' : 'Ver detalhes'} onClick={() => alternar(e.id)}>{aberta ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}</button>}</td>
                        <td style={{ whiteSpace: 'nowrap' }} title={fmt.relativo(e.em)}>{fmt.quando(e.em)}</td>
                        <td><span className="principal" style={{ whiteSpace: 'nowrap' }}>{e.ator?.nome || 'Sistema'}</span><span className="sub">{perfil(e.ator?.perfil || 'sistema')}</span></td>
                        <td><span className="g-tag" style={MONO}>{e.acao}</span>{rotuloAcao(e.acao) && <span className="sub">{rotuloAcao(e.acao)}</span>}</td>
                        <td style={{ minWidth: 260 }}>{e.resumo}{e.justificativa && !aberta && <span className="sub">Com justificativa</span>}</td>
                      </tr>
                      {aberta && <tr id={`det-${e.id}`}><td /><td colSpan={4} style={{ background: '#fafbfc' }}>
                        <div style={{ display: 'grid', gap: 10, maxWidth: 880 }}>
                          {e.alteracoes && Object.keys(e.alteracoes).length > 0 && <div><div className="g-rotulo" style={{ marginBottom: 4 }}>Alterações</div>
                            <table style={{ borderCollapse: 'collapse', fontSize: 13 }}><tbody>{Object.entries(e.alteracoes).map(([campo, par]) => {
                              const [antes, depois] = Array.isArray(par) ? par : [undefined, par];
                              return <tr key={campo}><td style={{ padding: '3px 14px 3px 0', color: 'var(--g-muted)', border: 0, whiteSpace: 'nowrap', verticalAlign: 'top' }}>{campo.replace(/_/g, ' ')}</td>
                                <td style={{ padding: '3px 0', border: 0, overflowWrap: 'anywhere' }}><span style={{ textDecoration: 'line-through', color: 'var(--g-muted)' }}>{valor(antes)}</span> <span aria-label="mudou para">→</span> <b style={{ fontWeight: 600 }}>{valor(depois)}</b></td></tr>;
                            })}</tbody></table></div>}
                          {e.justificativa && <div><div className="g-rotulo" style={{ marginBottom: 4 }}>Justificativa</div><div style={{ background: '#fff', border: '1px solid var(--g-border)', borderRadius: 8, padding: '7px 10px', whiteSpace: 'pre-wrap' }}>{e.justificativa}</div></div>}
                          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--g-muted)' }}>
                            {e.entidade && <span>Registro: {link ? <Link to={link}>{ENTIDADES[e.entidade] || e.entidade}{e.entidade_id !== null ? ` #${e.entidade_id}` : ''}</Link> : <>{ENTIDADES[e.entidade] || e.entidade}{e.entidade_id !== null && e.entidade_id !== undefined ? ` #${e.entidade_id}` : ''}</>}</span>}
                            {e.origem && <span>Origem anônima: <span style={MONO}>{e.origem}</span></span>}
                            <span>Registro de auditoria nº <span className="g-num">{String(e.id).slice(0, 24)}</span></span>
                          </div>
                        </div>
                      </td></tr>}
                    </Fragment>;
                  })}
              </tbody>
            </table>
            {r && !r.entradas.length && (chips.length ? <Vazio titulo="Nenhum registro no recorte" texto="Ajuste a busca, a área, a pessoa ou o período." acao={<button className="g-btn" onClick={limpar}>Limpar filtros</button>} />
              : <Vazio icone={<History aria-hidden />} titulo="Nenhum registro ainda" texto="As ações da equipe aparecem aqui assim que acontecem." />)}
          </div>
          {r && r.total > 0 && <div className="g-tabela-rodape"><Paginacao pagina={pagina} total={r.total} porPagina={r.por_pagina} aoMudar={p => { setAbertas(new Set()); filtros.definir({ pagina: String(p) }, { manterPagina: true }); }} /></div>}
        </div>}
  </Pagina>;
}
