// Componentes do Portal de Gestão: poucos, consistentes e acessíveis (teclado, foco visível, rótulos).
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, ChevronLeft, ChevronRight, Columns3, Inbox, Info, X, XCircle } from 'lucide-react';
import { ErroApi, rota } from './api';

// ---------- Sessão ----------
export interface Usuario { id: number; nome: string; email: string; perfil: string; perfil_nome: string; instrutor_id: number | null; precisa_trocar_senha: boolean }
export interface Sessao { usuario: Usuario; permissoes: string[]; perfis: Record<string, { nome: string; descricao: string }>; demonstracao: boolean }
export const SessaoCtx = createContext<{ sessao: Sessao | null; pode: (p: string) => boolean; recarregar: () => Promise<void> }>({ sessao: null, pode: () => false, recarregar: async () => {} });
export const useSessao = () => useContext(SessaoCtx);

// ---------- Migalhas e título ----------
export const MigalhasCtx = createContext<(m: { rotulo: string; href?: string }[]) => void>(() => {});
export function Pagina({ titulo, subtitulo, sobretitulo, acoes, migalhas, children }: { titulo: string; subtitulo?: ReactNode; sobretitulo?: ReactNode; acoes?: ReactNode; migalhas?: { rotulo: string; href?: string }[]; children?: ReactNode }) {
  const definir = useContext(MigalhasCtx);
  const chave = JSON.stringify(migalhas || [{ rotulo: titulo }]);
  useEffect(() => { document.title = `${titulo} · Gestão Qualifica Vix`; definir(JSON.parse(chave)); }, [titulo, chave, definir]);
  return <>
    <header className="g-cab">
      <div>{sobretitulo && <div className="g-sobretitulo">{sobretitulo}</div>}<h1>{titulo}</h1>{subtitulo && <p>{subtitulo}</p>}</div>
      {acoes && <div className="g-cab-acoes">{acoes}</div>}
    </header>
    {children}
  </>;
}

// ---------- Avisos (toasts) ----------
type Toast = { id: number; texto: string; erro?: boolean };
const ToastCtx = createContext<{ ok: (t: string) => void; erro: (e: unknown) => void }>({ ok: () => {}, erro: () => {} });
export const useAviso = () => useContext(ToastCtx);
export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Toast[]>([]);
  const remover = (id: number) => setLista(l => l.filter(t => t.id !== id));
  const adicionar = useCallback((texto: string, erro = false) => {
    const id = Date.now() + Math.random();
    setLista(l => [...l.slice(-3), { id, texto, erro }]);
    setTimeout(() => remover(id), erro ? 7000 : 4200);
  }, []);
  const valor = useMemo(() => ({ ok: (t: string) => adicionar(t), erro: (e: unknown) => adicionar(e instanceof Error ? e.message : String(e), true) }), [adicionar]);
  return <ToastCtx.Provider value={valor}>{children}
    <div className="g-toasts" role="status" aria-live="polite">{lista.map(t =>
      <div key={t.id} className={`g-toast${t.erro ? ' erro' : ''}`}>{t.erro ? <XCircle aria-hidden /> : <CheckCircle2 aria-hidden />}<span>{t.texto}</span>
        <button className="g-btn fantasma peq icone" style={{ color: '#fff', marginLeft: 'auto', height: 22 }} onClick={() => remover(t.id)} aria-label="Fechar aviso"><X /></button></div>)}</div>
  </ToastCtx.Provider>;
}

// ---------- Carregamento ----------
export function useCarregar<T>(fn: (sinal: AbortSignal) => Promise<T>, deps: unknown[]) {
  const [estado, setEstado] = useState<{ dados?: T; erro?: ErroApi | Error; carregando: boolean }>({ carregando: true });
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    setEstado(e => ({ ...e, carregando: true, erro: undefined }));
    fn(ctrl.signal).then(dados => setEstado({ dados, carregando: false })).catch(erro => { if (erro.name !== 'AbortError') setEstado(e => ({ ...e, erro, carregando: false })); });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, versao]);
  return { ...estado, recarregar: () => setVersao(v => v + 1) };
}

// Filtros na URL (compartilháveis e com botão voltar) e lembrados por tela no navegador.
export function useFiltros<T extends Record<string, string>>(chave: string, padrao: T) {
  const [params, setParams] = useSearchParams();
  const memoria = `qv-gestao.filtros.${chave}`;
  useEffect(() => {
    if ([...params.keys()].length) return;
    try { const salvo = JSON.parse(localStorage.getItem(memoria) || 'null'); if (salvo && Object.keys(salvo).length) setParams(salvo, { replace: true }); } catch { /* sem armazenamento */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const valores = { ...padrao } as T;
  for (const k of Object.keys(padrao)) { const v = params.get(k); if (v !== null) (valores as Record<string, string>)[k] = v; }
  for (const [k, v] of params.entries()) if (!(k in valores)) (valores as Record<string, string>)[k] = v;
  const definir = (novos: Partial<T>, { manterPagina = false } = {}) => {
    const prox = new URLSearchParams(params);
    for (const [k, v] of Object.entries(novos)) { if (v === undefined || v === '' || v === padrao[k]) prox.delete(k); else prox.set(k, String(v)); }
    if (!manterPagina && !('pagina' in novos)) prox.delete('pagina');
    setParams(prox, { replace: true });
    const salvar = Object.fromEntries([...prox.entries()].filter(([k]) => !['id', 'pagina'].includes(k)));
    try { localStorage.setItem(memoria, JSON.stringify(salvar)); } catch { /* sem armazenamento */ }
  };
  const limpar = () => { setParams(new URLSearchParams(), { replace: true }); try { localStorage.removeItem(memoria); } catch { /* */ } };
  const ativos = Object.keys(padrao).filter(k => params.get(k) && params.get(k) !== padrao[k] && k !== 'pagina' && k !== 'ordem');
  return { valores, definir, limpar, ativos };
}

// ---------- Peças visuais ----------
export const Selo = ({ tom = 'neutro', children, semPonto }: { tom?: string; children: ReactNode; semPonto?: boolean }) => <span className={`g-selo ${tom}${semPonto ? ' sem-ponto' : ''}`}>{children}</span>;
export const Esqueleto = ({ h = 16, w = '100%', r }: { h?: number; w?: number | string; r?: number }) => <div className="g-esqueleto" style={{ height: h, width: w, borderRadius: r }} aria-hidden />;
export function EsqueletoPagina({ linhas = 6 }: { linhas?: number }) {
  return <div aria-busy="true" aria-label="Carregando">
    <div className="g-kpis" style={{ marginBottom: 18 }}>{Array.from({ length: 4 }, (_, i) => <div className="g-kpi" key={i}><Esqueleto h={12} w="50%" /><div style={{ height: 10 }} /><Esqueleto h={26} w="40%" /></div>)}</div>
    <div className="g-card g-card-corpo" style={{ display: 'grid', gap: 14 }}>{Array.from({ length: linhas }, (_, i) => <Esqueleto key={i} h={14} w={`${92 - (i % 3) * 14}%`} />)}</div>
  </div>;
}
export function Vazio({ titulo, texto, acao, icone }: { titulo: string; texto?: ReactNode; acao?: ReactNode; icone?: ReactNode }) {
  return <div className="g-vazio">{icone || <Inbox aria-hidden />}<h3>{titulo}</h3>{texto && <p>{texto}</p>}{acao}</div>;
}
export function Alerta({ tom = 'info', titulo, children }: { tom?: 'info' | 'aviso' | 'perigo' | 'sucesso'; titulo?: ReactNode; children?: ReactNode }) {
  const Icone = tom === 'perigo' ? XCircle : tom === 'aviso' ? AlertTriangle : tom === 'sucesso' ? CheckCircle2 : Info;
  return <div className={`g-alerta ${tom}`} role={tom === 'perigo' ? 'alert' : undefined}><Icone aria-hidden /><div>{titulo && <b style={{ display: 'block' }}>{titulo}</b>}{children}</div></div>;
}
export function ErroCarga({ erro, tentar }: { erro: Error; tentar?: () => void }) {
  return <Alerta tom="perigo" titulo="Não foi possível carregar">{erro.message} {tentar && <button className="g-btn peq" style={{ marginLeft: 8 }} onClick={tentar}>Tentar de novo</button>}</Alerta>;
}
export function Kpi({ rotulo, valor, detalhe, delta, href, dica }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; delta?: { valor: number; texto?: string } | null; href?: string; dica?: string }) {
  const corpo = <>
    <div className="g-kpi-rotulo" title={dica}>{rotulo}</div>
    <div className="g-kpi-valor">{valor}</div>
    {(detalhe || delta) && <div className="g-kpi-det">{delta && <span className={`g-delta ${delta.valor > 0 ? 'sobe' : delta.valor < 0 ? 'desce' : 'igual'}`}>{delta.texto ?? `${delta.valor > 0 ? '+' : ''}${delta.valor.toLocaleString('pt-BR')}`}</span>}{detalhe}</div>}
  </>;
  return href ? <Link className="g-kpi" to={rota(href)}>{corpo}</Link> : <div className="g-kpi">{corpo}</div>;
}
export function BarraOcupacao({ ocupadas, vagas }: { ocupadas: number; vagas: number }) {
  const p = vagas ? Math.min(1, ocupadas / vagas) : 0;
  return <div className="g-barra-ocup" title={`${ocupadas} de ${vagas} vagas ocupadas`}><div className="trilho"><i className={p >= 1 ? 'cheio' : ''} style={{ width: `${p * 100}%` }} /></div><b>{Math.round(p * 100)}%</b></div>;
}
export function Abas<T extends string>({ abas, ativa, aoMudar }: { abas: { id: T; rotulo: string; contagem?: number }[]; ativa: T; aoMudar: (id: T) => void }) {
  return <div className="g-abas" role="tablist">{abas.map(a =>
    <button key={a.id} role="tab" aria-selected={a.id === ativa} onClick={() => aoMudar(a.id)}>{a.rotulo}{a.contagem !== undefined && <span className="g-nav-cont">{a.contagem.toLocaleString('pt-BR')}</span>}</button>)}</div>;
}
export function Segmento<T extends string>({ opcoes, valor, aoMudar, rotulo }: { opcoes: { id: T; rotulo: string }[]; valor: T; aoMudar: (v: T) => void; rotulo: string }) {
  return <div className="g-segmento" role="group" aria-label={rotulo}>{opcoes.map(o => <button key={o.id} type="button" aria-pressed={o.id === valor} onClick={() => aoMudar(o.id)}>{o.rotulo}</button>)}</div>;
}
export function Campo({ rotulo, ajuda, erro, children }: { rotulo: string; ajuda?: ReactNode; erro?: string; children: ReactNode }) {
  return <label className="g-campo"><span>{rotulo}</span>{children}{erro ? <small className="g-erro-campo">{erro}</small> : ajuda && <small>{ajuda}</small>}</label>;
}

// ---------- Diálogo e gaveta (elemento <dialog> nativo: foco preso, Esc fecha) ----------
export function Dialogo({ aberto, aoFechar, titulo, descricao, children, rodape, largo, gaveta }: { aberto: boolean; aoFechar: () => void; titulo: ReactNode; descricao?: ReactNode; children?: ReactNode; rodape?: ReactNode; largo?: boolean; gaveta?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return <dialog ref={ref} className={`${gaveta ? 'g-gaveta' : 'g-dialogo'}${largo ? ' largo' : ''}`} aria-labelledby={id} onClose={aoFechar} onCancel={e => { e.preventDefault(); aoFechar(); }}
    onClick={e => { if (e.target === ref.current) aoFechar(); }}>
    {aberto && <>
      <div className="g-dialogo-cab"><div><h2 id={id}>{titulo}</h2>{descricao && <p>{descricao}</p>}</div><button className="g-btn fantasma icone" onClick={aoFechar} aria-label="Fechar"><X /></button></div>
      <div className="g-dialogo-corpo">{children}</div>
      {rodape && <div className="g-dialogo-pe">{rodape}</div>}
    </>}
  </dialog>;
}

// Confirmação com justificativa opcional (registrada na auditoria).
type PedidoConfirmacao = { titulo: string; texto?: ReactNode; botao: string; perigo?: boolean; justificativa?: { rotulo: string; minimo: number; placeholder?: string } };
const ConfirmarCtx = createContext<(p: PedidoConfirmacao) => Promise<string | false>>(async () => false);
export const useConfirmar = () => useContext(ConfirmarCtx);
export function ProvedorConfirmacao({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<(PedidoConfirmacao & { resolver: (v: string | false) => void }) | null>(null);
  const [texto, setTexto] = useState('');
  const confirmar = useCallback((p: PedidoConfirmacao) => new Promise<string | false>(resolver => { setTexto(''); setPedido({ ...p, resolver }); }), []);
  const fechar = (v: string | false) => { pedido?.resolver(v); setPedido(null); };
  const curto = pedido?.justificativa && texto.trim().length < pedido.justificativa.minimo;
  return <ConfirmarCtx.Provider value={confirmar}>{children}
    <Dialogo aberto={Boolean(pedido)} aoFechar={() => fechar(false)} titulo={pedido?.titulo} descricao={pedido?.texto}
      rodape={<><button className="g-btn" onClick={() => fechar(false)}>Voltar</button><button className={`g-btn ${pedido?.perigo ? 'perigo-cheio' : 'primario'}`} disabled={Boolean(curto)} onClick={() => fechar(texto.trim() || 'ok')}>{pedido?.botao}</button></>}>
      {pedido?.justificativa ? <Campo rotulo={pedido.justificativa.rotulo} ajuda={`Fica registrada na trilha de auditoria${pedido.justificativa.minimo ? ` (mínimo de ${pedido.justificativa.minimo} caracteres)` : ''}.`}>
        <textarea className="g-textarea" autoFocus value={texto} onChange={e => setTexto(e.target.value)} placeholder={pedido.justificativa.placeholder} maxLength={1000} />
      </Campo> : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Esta ação fica registrada na trilha de auditoria.</p>}
    </Dialogo>
  </ConfirmarCtx.Provider>;
}

// ---------- Tabela ----------
export interface Coluna<T> { chave: string; titulo: string; n?: boolean; render?: (l: T) => ReactNode; ordenavel?: boolean; opcional?: boolean; largura?: number | string }
export function Tabela<T>({ colunas, linhas, chave, aoClicar, selecao, aoSelecionar, ordem, aoOrdenar, carregando, vazio, rodape, ocultas = [], rotulo }: {
  colunas: Coluna<T>[]; linhas: T[]; chave: (l: T) => string | number; aoClicar?: (l: T) => void; selecao?: Set<string | number>; aoSelecionar?: (s: Set<string | number>) => void;
  ordem?: string; aoOrdenar?: (o: string) => void; carregando?: boolean; vazio?: ReactNode; rodape?: ReactNode; ocultas?: string[]; rotulo: string;
}) {
  const visiveis = colunas.filter(c => !ocultas.includes(c.chave));
  const todas = linhas.length > 0 && linhas.every(l => selecao?.has(chave(l)));
  const alternar = (id: string | number) => { if (!selecao || !aoSelecionar) return; const s = new Set(selecao); if (s.has(id)) s.delete(id); else s.add(id); aoSelecionar(s); };
  return <div className="g-tabela-moldura">
    <div className="g-tabela-rolagem">
      <table className="g-tabela" aria-label={rotulo} aria-busy={carregando}>
        <thead><tr>
          {selecao && <th className="sel"><input type="checkbox" className="g-check" aria-label="Selecionar todas as linhas da página" checked={todas} onChange={() => aoSelecionar?.(todas ? new Set([...selecao].filter(id => !linhas.some(l => chave(l) === id))) : new Set([...selecao, ...linhas.map(chave)]))} /></th>}
          {visiveis.map(c => {
            const ativa = ordem?.replace(/^-/, '') === c.chave;
            const desc = ordem?.startsWith('-');
            return <th key={c.chave} className={c.n ? 'n' : ''} style={{ width: c.largura }} aria-sort={ativa ? (desc ? 'descending' : 'ascending') : undefined}>
              {c.ordenavel && aoOrdenar ? <button onClick={() => aoOrdenar(ativa && !desc ? `-${c.chave}` : c.chave)}>{c.titulo}{ativa && (desc ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}</button> : c.titulo}
            </th>;
          })}
        </tr></thead>
        <tbody>
          {carregando && !linhas.length ? Array.from({ length: 6 }, (_, i) => <tr key={i}>{selecao && <td />}{visiveis.map(c => <td key={c.chave}><Esqueleto h={12} w={c.n ? 40 : '70%'} /></td>)}</tr>)
            : linhas.map(l => {
              const id = chave(l);
              return <tr key={id} className={`${aoClicar ? 'clicavel' : ''}${selecao?.has(id) ? ' selecionada' : ''}`} onClick={aoClicar ? e => { if (!(e.target as HTMLElement).closest('input,button,a,select')) aoClicar(l); } : undefined}
                onKeyDown={aoClicar ? e => { if (e.key === 'Enter' && e.target === e.currentTarget) aoClicar(l); } : undefined} tabIndex={aoClicar ? 0 : undefined}>
                {selecao && <td className="sel"><input type="checkbox" className="g-check" aria-label="Selecionar linha" checked={selecao.has(id)} onChange={() => alternar(id)} /></td>}
                {visiveis.map(c => <td key={c.chave} className={c.n ? 'n' : ''}>{c.render ? c.render(l) : String((l as Record<string, unknown>)[c.chave] ?? '—')}</td>)}
              </tr>;
            })}
        </tbody>
      </table>
      {!carregando && !linhas.length && (vazio || <Vazio titulo="Nada encontrado" texto="Ajuste os filtros para ampliar a busca." />)}
    </div>
    {rodape && <div className="g-tabela-rodape">{rodape}</div>}
  </div>;
}
export function Paginacao({ pagina, total, porPagina, aoMudar }: { pagina: number; total: number; porPagina: number; aoMudar: (p: number) => void }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const de = total ? (pagina - 1) * porPagina + 1 : 0, ate = Math.min(total, pagina * porPagina);
  return <><span className="g-num">{de.toLocaleString('pt-BR')}–{ate.toLocaleString('pt-BR')} de {total.toLocaleString('pt-BR')}</span>
    <div className="g-paginacao"><button className="g-btn peq icone" disabled={pagina <= 1} onClick={() => aoMudar(pagina - 1)} aria-label="Página anterior"><ChevronLeft /></button>
      <span className="g-num" style={{ padding: '0 6px' }}>{pagina} / {paginas}</span>
      <button className="g-btn peq icone" disabled={pagina >= paginas} onClick={() => aoMudar(pagina + 1)} aria-label="Próxima página"><ChevronRight /></button></div></>;
}
export function SeletorColunas({ colunas, ocultas, aoMudar }: { colunas: { chave: string; titulo: string; opcional?: boolean }[]; ocultas: string[]; aoMudar: (o: string[]) => void }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); }; document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f); }, []);
  return <div className="g-usuario" ref={ref}>
    <button className="g-btn peq" aria-expanded={aberto} onClick={() => setAberto(a => !a)}><Columns3 /> Colunas</button>
    {aberto && <div className="g-menu" style={{ padding: 10, display: 'grid', gap: 6 }}>{colunas.filter(c => c.opcional).map(c =>
      <label key={c.chave} className="g-check"><input type="checkbox" checked={!ocultas.includes(c.chave)} onChange={e => aoMudar(e.target.checked ? ocultas.filter(x => x !== c.chave) : [...ocultas, c.chave])} />{c.titulo}</label>)}</div>}
  </div>;
}
export function useColunasOcultas(chave: string, padrao: string[] = []) {
  const memoria = `qv-gestao.colunas.${chave}`;
  const [ocultas, setOcultas] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(memoria) || 'null') || padrao; } catch { return padrao; } });
  const definir = (o: string[]) => { setOcultas(o); try { localStorage.setItem(memoria, JSON.stringify(o)); } catch { /* */ } };
  return [ocultas, definir] as const;
}
export const Chip = ({ children, aoRemover }: { children: ReactNode; aoRemover: () => void }) => <span className="g-chip">{children}<button onClick={aoRemover} aria-label="Remover filtro"><X size={13} /></button></span>;
