// Casca da área de gestão: navegação lateral recolhível por permissão, cabeçalho com migalhas,
// busca global (Ctrl/⌘+K) e menu do usuário.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Award, BarChart3, BookOpen, Bot, CalendarDays, ChevronRight, ClipboardCheck, FileText, Gauge, GraduationCap, History, Hourglass, KeyRound, LayoutDashboard, ListChecks, LogOut, PanelLeftClose, PanelLeftOpen, Search, Settings, ShieldCheck, Users, UserSquare2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api, fmt, rota } from './api';
import { MigalhasCtx, useSessao } from './ui';

type ItemNav = { href: string; rotulo: string; icone: LucideIcon; perm: string | string[] | null; fim?: boolean; contador?: boolean; semInstrutor?: boolean };
export const NAV: { grupo: string; itens: ItemNav[] }[] = [
  { grupo: 'Principal', itens: [
    { href: '/admin', rotulo: 'Visão geral', icone: LayoutDashboard, perm: 'painel.ver', fim: true },
    { href: '/admin/pendencias', rotulo: 'Pendências', icone: ListChecks, perm: 'pendencias.ver', contador: true },
  ] },
  { grupo: 'Atendimento', itens: [
    { href: '/admin/inscricoes', rotulo: 'Inscrições', icone: ClipboardCheck, perm: 'inscricoes.ver' },
    { href: '/admin/lista-de-espera', rotulo: 'Lista de espera', icone: Hourglass, perm: 'inscricoes.ver', semInstrutor: true },
    { href: '/admin/cidadaos', rotulo: 'Cidadãos', icone: Users, perm: 'cidadaos.ver' },
    { href: '/admin/chatbot', rotulo: 'Chatbot', icone: Bot, perm: 'chatbot.ver' },
  ] },
  { grupo: 'Acadêmico', itens: [
    { href: '/admin/cursos', rotulo: 'Cursos', icone: BookOpen, perm: 'cursos.ver', semInstrutor: true },
    { href: '/admin/turmas', rotulo: 'Turmas', icone: GraduationCap, perm: 'cursos.ver' },
    { href: '/admin/calendario', rotulo: 'Calendário', icone: CalendarDays, perm: 'cursos.ver' },
    { href: '/admin/frequencia', rotulo: 'Frequência', icone: Gauge, perm: 'frequencia.registrar' },
    { href: '/admin/certificados', rotulo: 'Certificados', icone: Award, perm: 'certificados.ver' },
    { href: '/admin/instrutores', rotulo: 'Instrutores e unidades', icone: UserSquare2, perm: 'cursos.ver', semInstrutor: true },
  ] },
  { grupo: 'Gestão', itens: [
    { href: '/admin/relatorios', rotulo: 'Relatórios', icone: FileText, perm: ['relatorios.ver', 'relatorios.pessoais'] },
    { href: '/admin/indicadores', rotulo: 'Indicadores', icone: BarChart3, perm: 'painel.ver' },
    { href: '/admin/equipe', rotulo: 'Equipe e permissões', icone: ShieldCheck, perm: 'usuarios.gerir' },
    { href: '/admin/auditoria', rotulo: 'Auditoria', icone: History, perm: 'auditoria.ver' },
    { href: '/admin/configuracoes', rotulo: 'Configurações', icone: Settings, perm: null },
  ] },
];

type Resultado = { tipo: string; titulo: string; detalhe?: string; link: string };

function Paleta({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [ativo, setAtivo] = useState(0);
  const navegar = useNavigate();
  const { pode } = useSessao();
  const atalhos: Resultado[] = useMemo(() => NAV.flatMap(g => g.itens).filter(i => !i.perm || (Array.isArray(i.perm) ? i.perm.some(pode) : pode(i.perm))).map(i => ({ tipo: 'Ir para', titulo: i.rotulo, link: i.href })), [pode]);
  useEffect(() => { const d = ref.current; if (!d) return; if (aberta && !d.open) { d.showModal(); setQ(''); setAtivo(0); } if (!aberta && d.open) d.close(); }, [aberta]);
  useEffect(() => {
    if (q.trim().length < 2) { setResultados([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(() => api<{ resultados: Resultado[] }>(`/api/gestao/busca?q=${encodeURIComponent(q)}`, { sinal: ctrl.signal }).then(r => { setResultados(r.resultados); setAtivo(0); }).catch(() => {}), 180);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q]);
  const lista = q.trim().length < 2 ? atalhos : [...resultados, ...atalhos.filter(a => a.titulo.toLowerCase().includes(q.toLowerCase()))];
  const ir = (r?: Resultado) => { if (!r) return; fechar(); navegar(rota(r.link)); };
  return <dialog ref={ref} className="g-paleta" aria-label="Busca global" onClose={fechar} onClick={e => { if (e.target === ref.current) fechar(); }}>
    {aberta && <>
      <div className="g-paleta-campo"><Search aria-hidden /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar pessoa, protocolo (QV-000123), turma, código de certificado ou tela…" aria-label="Termo de busca"
        onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo(a => Math.min(a + 1, lista.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo(a => Math.max(a - 1, 0)); } if (e.key === 'Enter') ir(lista[ativo]); }} /><span className="g-kbd">Esc</span></div>
      <ul role="listbox">{lista.length ? lista.map((r, i) => <li key={r.tipo + r.link + i}><button role="option" aria-selected={i === ativo} onMouseEnter={() => setAtivo(i)} onClick={() => ir(r)}><span className="tipo">{r.tipo}</span><span>{r.titulo}</span>{r.detalhe && <small>{r.detalhe}</small>}</button></li>)
        : <li style={{ padding: '18px 12px', color: 'var(--g-muted)' }}>Nada encontrado para “{q}”.</li>}</ul>
      <div className="g-paleta-pe"><span><span className="g-kbd">↑↓</span> navegar</span><span><span className="g-kbd">Enter</span> abrir</span><span>Resultados respeitam o seu perfil de acesso.</span></div>
    </>}
  </dialog>;
}

export default function Shell({ children }: { children: ReactNode }) {
  const { sessao, pode } = useSessao();
  const [recolhida, setRecolhida] = useState(() => localStorage.getItem('qv-gestao.menu') === 'recolhido');
  const [menuMovel, setMenuMovel] = useState(false);
  const [paleta, setPaleta] = useState(false);
  const [menuUsuario, setMenuUsuario] = useState(false);
  const [migalhas, setMigalhas] = useState<{ rotulo: string; href?: string }[]>([]);
  const [pendencias, setPendencias] = useState<number | null>(null);
  const local = useLocation();
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setMenuMovel(false); setMenuUsuario(false); }, [local.pathname]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaleta(true); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); setRecolhida(r => { localStorage.setItem('qv-gestao.menu', r ? 'aberto' : 'recolhido'); return !r; }); }
    };
    const fora = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuUsuario(false); };
    window.addEventListener('keydown', tecla); document.addEventListener('mousedown', fora);
    return () => { window.removeEventListener('keydown', tecla); document.removeEventListener('mousedown', fora); };
  }, []);
  useEffect(() => {
    if (!pode('pendencias.ver')) return;
    api<{ itens: { gravidade: string }[] }>('/api/gestao/pendencias').then(r => setPendencias(r.itens.filter(i => i.gravidade === 'alta').length)).catch(() => {});
  }, [local.pathname, pode]);
  const alternar = () => { setRecolhida(r => { localStorage.setItem('qv-gestao.menu', r ? 'aberto' : 'recolhido'); return !r; }); };
  const sair = async () => { await api('/api/gestao/sessao', { metodo: 'DELETE' }).catch(() => {}); window.location.replace('/admin/entrar'); };
  const instrutor = sessao?.usuario.perfil === 'instrutor';
  if (!sessao) return null;
  return <MigalhasCtx.Provider value={setMigalhas}>
    <a className="g-skip" href="#g-principal">Pular para o conteúdo</a>
    <div className={`g-app${recolhida ? ' recolhida' : ''}${menuMovel ? ' menu-aberto' : ''}`}>
      <aside className="g-side" aria-label="Navegação da gestão">
        <Link to="/" className="g-side-marca" aria-label="Qualifica Vix · Portal de Gestão Municipal, ir para o início">
          <img className="logo" src="/imagem/marca/qualifica-vix-negativo-320.webp" srcSet="/imagem/marca/qualifica-vix-negativo-320.webp 1x, /imagem/marca/qualifica-vix-negativo-640.webp 2x" width={112} height={49} alt="" />
          <img className="simbolo" src="/imagem/marca/qualifica-vix-simbolo-64.png" srcSet="/imagem/marca/qualifica-vix-simbolo-64.png 1x, /imagem/marca/qualifica-vix-simbolo-128.png 2x" width={32} height={32} alt="" />
          <small>Portal de Gestão</small>
        </Link>
        <nav>{NAV.map(g => {
          const itens = g.itens.filter(i => (!i.perm || (Array.isArray(i.perm) ? i.perm.some(pode) : pode(i.perm))) && !(instrutor && i.semInstrutor));
          if (!itens.length) return null;
          return <div key={g.grupo}><div className="g-side-grupo">{g.grupo}</div>{itens.map(i => {
            const Icone = i.icone;
            return <NavLink key={i.href} to={rota(i.href)} end={i.fim} className={({ isActive }) => `g-nav${isActive ? ' ativo' : ''}`} title={recolhida ? i.rotulo : undefined}>
              <Icone aria-hidden /><span>{i.rotulo}</span>{i.contador && pendencias ? <b className="g-nav-cont" aria-label={`${pendencias} pendências de prioridade alta`}>{pendencias}</b> : null}
            </NavLink>;
          })}</div>;
        })}</nav>
      </aside>
      {menuMovel && <div className="g-veu" onClick={() => setMenuMovel(false)} />}
      <div className="g-main">
        <header className="g-top">
          <button className="g-btn fantasma icone g-menu-btn" onClick={() => (window.matchMedia('(max-width: 980px)').matches ? setMenuMovel(true) : alternar())}
            aria-label={recolhida ? 'Expandir menu lateral' : 'Recolher menu lateral'} aria-expanded={!recolhida} title={recolhida ? 'Expandir menu (Ctrl+B)' : 'Recolher menu (Ctrl+B)'}>{recolhida ? <PanelLeftOpen /> : <PanelLeftClose />}</button>
          <nav className="g-migalhas" aria-label="Você está em">
            <Link to="/">Gestão</Link>
            {migalhas.map((m, i) => <span key={m.rotulo + i} style={{ display: 'contents' }}><ChevronRight size={14} aria-hidden />{m.href && i < migalhas.length - 1 ? <Link to={rota(m.href)}>{m.rotulo}</Link> : <span aria-current={i === migalhas.length - 1 ? 'page' : undefined}>{m.rotulo}</span>}</span>)}
          </nav>
          <button className="g-busca-btn" onClick={() => setPaleta(true)} aria-label="Buscar (Ctrl+K)"><Search size={16} /><span>Buscar pessoas, turmas, protocolos…</span><kbd>Ctrl K</kbd></button>
          <div className="g-usuario" ref={menuRef}>
            <button onClick={() => setMenuUsuario(m => !m)} aria-expanded={menuUsuario} aria-haspopup="menu"><span className="g-avatar" aria-hidden>{fmt.iniciais(sessao.usuario.nome)}</span><span className="g-usuario-nome"><b>{sessao.usuario.nome}</b><small>{sessao.usuario.perfil_nome}</small></span></button>
            {menuUsuario && <div className="g-menu" role="menu">
              <div style={{ padding: '8px 10px 4px', fontSize: 12.5, color: 'var(--g-muted)' }}>{sessao.usuario.email}</div><hr />
              <Link role="menuitem" to="/configuracoes?aba=conta"><KeyRound size={16} /> Minha conta e senha</Link>
              <a role="menuitem" href="/" target="_blank" rel="noreferrer"><BookOpen size={16} /> Ver o portal do cidadão</a><hr />
              <button role="menuitem" onClick={sair}><LogOut size={16} /> Sair</button>
            </div>}
          </div>
        </header>
        <main id="g-principal" className="g-conteudo" tabIndex={-1}>{children}</main>
      </div>
    </div>
    <Paleta aberta={paleta} fechar={() => setPaleta(false)} />
  </MigalhasCtx.Provider>;
}
