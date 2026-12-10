// Entrada institucional do Portal de Gestão: e-mail e senha cadastrados no banco, recuperação por link temporário
// e troca obrigatória de senha. Nenhuma credencial fica no navegador além do cookie de sessão HttpOnly.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, BarChart3, Eye, EyeOff, GraduationCap, Lock, ShieldCheck, Users } from 'lucide-react';
import { api, ErroApi } from './api';
import { Alerta } from './ui';

function Arte() {
  return <section className="g-entrar-arte" aria-label="Qualifica Vix · Portal de Gestão Municipal">
    <img src="/imagem/vitoria/terceira-ponte-1280.webp" srcSet="/imagem/vitoria/terceira-ponte-640.webp 640w, /imagem/vitoria/terceira-ponte-1280.webp 1280w, /imagem/vitoria/terceira-ponte-1920.webp 1920w" sizes="55vw" alt="" />
    <div className="g-entrar-marca"><img className="qv" src="/imagem/logo.webp" alt="Qualifica Vix" /><span className="sep" aria-hidden /><img className="pmv" src="/imagem/prefeitura-preto-transparente.webp" alt="Prefeitura de Vitória" /></div>
    <div>
      <h1>Gestão inteligente da <em>qualificação profissional</em> de Vitória.</h1>
      <p>Um ambiente integrado para acompanhar oportunidades, gerenciar turmas, administrar inscrições e transformar dados em decisões.</p>
      <div className="g-entrar-pilares"><span><GraduationCap aria-hidden />Turmas e frequência</span><span><Users aria-hidden />Inscrições do chatbot</span><span><BarChart3 aria-hidden />Relatórios e indicadores</span></div>
    </div>
    <div className="g-entrar-rodape"><span>Qualifica Vix — Portal de Gestão Municipal</span><span>Fotografia: Terceira Ponte, Vitória (ES) · créditos em /creditos</span></div>
  </section>;
}

function CampoSenha({ id, rotulo, valor, aoMudar, autoComplete, invalido, descricao }: { id: string; rotulo: string; valor: string; aoMudar: (v: string) => void; autoComplete: string; invalido?: boolean; descricao?: string }) {
  const [ver, setVer] = useState(false);
  const [caps, setCaps] = useState(false);
  return <div className="g-campo">
    <label htmlFor={id} className="g-rotulo">{rotulo}</label>
    <div className="g-senha">
      <input id={id} className="g-input" type={ver ? 'text' : 'password'} value={valor} onChange={e => aoMudar(e.target.value)} autoComplete={autoComplete} required aria-invalid={invalido || undefined} aria-describedby={descricao}
        onKeyUp={e => setCaps(e.getModifierState('CapsLock'))} maxLength={128} />
      <button type="button" onClick={() => setVer(v => !v)} aria-label={ver ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={ver}>{ver ? <EyeOff /> : <Eye />}</button>
    </div>
    {caps && <span className="g-caps" role="status"><Lock size={13} /> Caps Lock ativado</span>}
  </div>;
}

function Moldura({ children, demo }: { children: ReactNode; demo: boolean }) {
  return <div className="g-entrar">
    <Arte />
    <section className="g-entrar-form"><div className="g-entrar-caixa">
      <span className="restrito"><ShieldCheck aria-hidden /> Acesso restrito aos profissionais autorizados</span>
      {children}
      <div className="g-entrar-aviso">
        {demo && <p style={{ margin: '0 0 8px', color: 'var(--g-warn)', fontWeight: 600 }}>Ambiente de demonstração: todos os dados são fictícios.</p>}
        O acesso é pessoal e registrado. Contas são criadas pela administração do programa; um e-mail Gmail ou institucional só entra depois de autorizado. <Link to="/" reloadDocument>Ir para o portal do cidadão</Link>.
      </div>
    </div></section>
  </div>;
}

function useAmbiente() {
  const [demo, setDemo] = useState(false);
  useEffect(() => { fetch('/api/configuracoes-public', { cache: 'no-store' }).then(r => r.json()).then(d => setDemo(d.demonstracao === true)).catch(() => {}); }, []);
  return demo;
}

export function Entrar({ aoEntrar }: { aoEntrar: () => Promise<void> }) {
  const demo = useAmbiente();
  const [email, setEmail] = useState(() => localStorage.getItem('qv-gestao.email') || '');
  const [senha, setSenha] = useState('');
  const [lembrar, setLembrar] = useState(() => Boolean(localStorage.getItem('qv-gestao.email')));
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const senhaRef = useRef<HTMLDivElement>(null);
  useEffect(() => { document.title = 'Entrar · Portal de Gestão Qualifica Vix'; }, []);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setErro(''); setEnviando(true);
    try {
      await api('/api/gestao/sessao', { metodo: 'POST', corpo: { email, senha } });
      if (lembrar) localStorage.setItem('qv-gestao.email', email.trim()); else localStorage.removeItem('qv-gestao.email');
      await aoEntrar();
    } catch (err) {
      setErro((err as ErroApi).message);
      setSenha('');
      senhaRef.current?.querySelector('input')?.focus();
    } finally { setEnviando(false); }
  }
  return <Moldura demo={demo}>
    <h2>Entrar no Portal de Gestão</h2>
    <p>Use o e-mail e a senha cadastrados pela administração do Qualifica Vix.</p>
    <form onSubmit={enviar} noValidate>
      {erro && <Alerta tom="perigo">{erro}</Alerta>}
      <div className="g-campo"><label htmlFor="email" className="g-rotulo">E-mail</label>
        <input id="email" className="g-input" type="email" inputMode="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required autoFocus={!email} aria-invalid={Boolean(erro) || undefined} placeholder="nome@vitoria.es.gov.br" /></div>
      <div ref={senhaRef}><CampoSenha id="senha" rotulo="Senha" valor={senha} aoMudar={setSenha} autoComplete="current-password" invalido={Boolean(erro)} /></div>
      <div className="g-entrar-linha"><label className="g-check"><input type="checkbox" checked={lembrar} onChange={e => setLembrar(e.target.checked)} /> Lembrar meu e-mail</label><Link to="/recuperar-senha">Esqueci minha senha</Link></div>
      <button className="g-btn primario" disabled={enviando || !email || !senha}>{enviando ? <><span className="g-spin" aria-hidden /> Verificando…</> : 'Entrar'}</button>
    </form>
  </Moldura>;
}

export function RecuperarSenha() {
  const demo = useAmbiente();
  const [email, setEmail] = useState('');
  const [estado, setEstado] = useState<{ ok?: string; erro?: string; enviando?: boolean }>({});
  useEffect(() => { document.title = 'Recuperar senha · Portal de Gestão Qualifica Vix'; }, []);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEstado({ enviando: true });
    try { const r = await api<{ mensagem: string }>('/api/gestao/senha/esqueci', { metodo: 'POST', corpo: { email } }); setEstado({ ok: r.mensagem }); }
    catch (err) { setEstado({ erro: (err as Error).message }); }
  }
  return <Moldura demo={demo}>
    <h2>Recuperar acesso</h2>
    <p>Informe o e-mail da sua conta. Se ele estiver autorizado, você recebe um link para criar uma nova senha, válido por 30 minutos.</p>
    {estado.ok ? <><Alerta tom="sucesso">{estado.ok}{demo && <> Na demonstração, o link aparece no terminal do servidor (caixa de saída simulada).</>}</Alerta><p><Link to="/entrar"><ArrowLeft size={14} style={{ verticalAlign: -2 }} /> Voltar para a entrada</Link></p></>
      : <form onSubmit={enviar}>
        {estado.erro && <Alerta tom="perigo">{estado.erro}</Alerta>}
        <div className="g-campo"><label htmlFor="email" className="g-rotulo">E-mail</label><input id="email" className="g-input" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required autoFocus /></div>
        <button className="g-btn primario" disabled={estado.enviando || !email}>{estado.enviando ? 'Enviando…' : 'Enviar link de redefinição'}</button>
        <Link to="/entrar"><ArrowLeft size={14} style={{ verticalAlign: -2 }} /> Voltar para a entrada</Link>
      </form>}
  </Moldura>;
}

function forca(s: string) {
  let p = 0;
  if (s.length >= 10) p++; if (s.length >= 14) p++; if (/[A-Z]/.test(s) && /[a-z]/.test(s)) p++; if (/\d/.test(s)) p++; if (/[^A-Za-z0-9]/.test(s)) p++;
  return Math.min(4, p);
}
function NovaSenha({ aoSalvar, comAtual, titulo, texto }: { aoSalvar: (atual: string, nova: string) => Promise<void>; comAtual?: boolean; titulo: string; texto: string }) {
  const [atual, setAtual] = useState(''); const [nova, setNova] = useState(''); const [conf, setConf] = useState('');
  const [erro, setErro] = useState(''); const [enviando, setEnviando] = useState(false);
  const f = forca(nova);
  const rotulos = ['Muito fraca', 'Fraca', 'Razoável', 'Boa', 'Forte'];
  const cores = ['#b42318', '#b42318', '#9a5800', '#0a6aa1', '#17784a'];
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (nova !== conf) { setErro('A confirmação não confere com a nova senha.'); return; }
    setErro(''); setEnviando(true);
    try { await aoSalvar(atual, nova); } catch (err) { setErro((err as Error).message); } finally { setEnviando(false); }
  }
  return <>
    <h2>{titulo}</h2><p>{texto}</p>
    <form onSubmit={enviar}>
      {erro && <Alerta tom="perigo">{erro}</Alerta>}
      {comAtual && <CampoSenha id="atual" rotulo="Senha atual" valor={atual} aoMudar={setAtual} autoComplete="current-password" />}
      <div><CampoSenha id="nova" rotulo="Nova senha" valor={nova} aoMudar={setNova} autoComplete="new-password" descricao="dica-senha" />
        <div className="g-forca" aria-hidden><i style={{ width: `${(f / 4) * 100}%`, background: cores[f] }} /></div>
        <small id="dica-senha" style={{ color: 'var(--g-muted)', fontSize: 12 }}>{nova ? `${rotulos[f]}. ` : ''}Mínimo de 10 caracteres. Prefira uma frase com palavras que só você associa.</small></div>
      <CampoSenha id="conf" rotulo="Confirme a nova senha" valor={conf} aoMudar={setConf} autoComplete="new-password" invalido={Boolean(conf) && conf !== nova} />
      <button className="g-btn primario" disabled={enviando || nova.length < 10 || (comAtual && !atual)}>{enviando ? 'Salvando…' : 'Salvar nova senha'}</button>
    </form>
  </>;
}

export function RedefinirSenha() {
  const demo = useAmbiente();
  const token = useMemo(() => window.location.hash.replace(/^#/, ''), []);
  const [feito, setFeito] = useState(false);
  const navegar = useNavigate();
  useEffect(() => { document.title = 'Nova senha · Portal de Gestão Qualifica Vix'; if (token) history.replaceState(null, '', window.location.pathname); }, [token]);
  return <Moldura demo={demo}>
    {!/^[a-f0-9]{64}$/.test(token) ? <><h2>Link inválido</h2><Alerta tom="aviso">Este link de redefinição está incompleto ou expirou.</Alerta><p><Link to="/recuperar-senha">Solicitar um novo link</Link></p></>
      : feito ? <><h2>Senha alterada</h2><Alerta tom="sucesso">Sua nova senha foi salva e as sessões anteriores foram encerradas.</Alerta><button className="g-btn primario" style={{ width: '100%', marginTop: 16 }} onClick={() => navegar('/entrar')}>Entrar com a nova senha</button></>
        : <NovaSenha titulo="Criar nova senha" texto="Escolha uma senha nova para a sua conta. O link só pode ser usado uma vez."
          aoSalvar={async (_a, nova) => { await api('/api/gestao/senha/redefinir', { metodo: 'POST', corpo: { token, nova } }); setFeito(true); }} />}
  </Moldura>;
}

export function TrocaObrigatoria({ aoConcluir }: { aoConcluir: () => Promise<void> }) {
  const demo = useAmbiente();
  return <Moldura demo={demo}>
    <NovaSenha comAtual titulo="Defina sua senha pessoal" texto="Você entrou com uma senha temporária. Para continuar, crie uma senha que só você conheça."
      aoSalvar={async (atual, nova) => { await api('/api/gestao/senha/alterar', { metodo: 'POST', corpo: { atual, nova } }); await aoConcluir(); }} />
  </Moldura>;
}
export { NovaSenha };
