// Equipe e permissões: usuários autorizados (e-mail e senha deste portal), perfis fixos no servidor e registro de acessos.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Check, Copy, Ellipsis, KeyRound, LockOpen, Minus, Pencil, Power, Search, ShieldCheck, UserPlus } from 'lucide-react';
import { api, fmt } from '../api';
import { Abas, Alerta, Campo, Dialogo, ErroCarga, EsqueletoPagina, Pagina, Paginacao, Selo, Tabela, Vazio, useAviso, useCarregar, useConfirmar, useFiltros, useSessao } from '../ui';
import type { Coluna } from '../ui';

type Usuario = { id: number; nome: string; email: string; perfil: string; perfil_nome?: string; instrutor_id: number | null; ativo: boolean; bloqueado_ate: number | string | null; ultimo_acesso_em: string | null; criado_em: string | null; precisa_trocar_senha: boolean; possui_senha: boolean; mfa: { habilitado: boolean } };
type Perfil = { id: string; nome: string; descricao: string; permissoes: string[] };
type Dados = { usuarios: Usuario[]; perfis: Perfil[]; permissoes: Record<string, string> };
type Acesso = { em: string; usuario_id: number | null; nome: string | null; resultado: string; origem: string | null };

const RESULTADOS: Record<string, { rotulo: string; tom: string }> = {
  sucesso: { rotulo: 'Entrada realizada', tom: 'sucesso' }, senha_incorreta: { rotulo: 'Senha incorreta', tom: 'aviso' }, credencial_invalida: { rotulo: 'E-mail não autorizado', tom: 'aviso' },
  bloqueio_aplicado: { rotulo: 'Bloqueio aplicado', tom: 'perigo' }, bloqueado: { rotulo: 'Tentativa durante bloqueio', tom: 'perigo' }, conta_desativada: { rotulo: 'Conta desativada', tom: 'neutro' },
  redefinicao_solicitada: { rotulo: 'Redefinição solicitada', tom: 'info' }, senha_redefinida: { rotulo: 'Senha redefinida', tom: 'info' }, mfa_pendente: { rotulo: 'Segundo fator pendente', tom: 'info' },
};
const bloqueio = (u: Usuario) => { const t = u.bloqueado_ate ? (typeof u.bloqueado_ate === 'number' ? u.bloqueado_ate : Date.parse(u.bloqueado_ate)) : 0; return t > Date.now() ? t : 0; };
function situacao(u: Usuario) {
  if (!u.ativo) return { rotulo: 'Desativado', tom: 'neutro' };
  const b = bloqueio(u);
  if (b) return { rotulo: `Bloqueado até ${new Date(b).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}`, tom: 'perigo' };
  if (u.precisa_trocar_senha) return { rotulo: 'Precisa trocar a senha', tom: 'aviso' };
  return { rotulo: 'Ativo', tom: 'sucesso' };
}

export default function Equipe() {
  const { pode } = useSessao();
  const filtros = useFiltros('equipe', { aba: 'usuarios', q: '', perfil: '', situacao: '', resultado: '' });
  const abas = [{ id: 'usuarios', rotulo: 'Usuários' }, { id: 'perfis', rotulo: 'Perfis e permissões' }, ...(pode('auditoria.ver') ? [{ id: 'acessos', rotulo: 'Acessos' }] : [])];
  const aba = abas.some(a => a.id === filtros.valores.aba) ? filtros.valores.aba : 'usuarios';
  const dados = useCarregar(sinal => pode('usuarios.gerir') ? api<Dados>('/api/gestao/usuarios', { sinal }) : Promise.resolve(null), []);
  const [novo, setNovo] = useState(false);
  const [senha, setSenha] = useState<{ nome: string; senha: string; novo?: boolean } | null>(null);

  if (!pode('usuarios.gerir')) return <Pagina titulo="Equipe e permissões" migalhas={[{ rotulo: 'Equipe e permissões' }]}>
    <div className="g-card"><Vazio icone={<ShieldCheck aria-hidden />} titulo="Acesso restrito" texto="Somente o superadministrador gerencia usuários e perfis. Procure a administração do programa se precisar de acesso." /></div></Pagina>;

  return <Pagina titulo="Equipe e permissões" subtitulo="Somente e-mails cadastrados aqui entram no portal. Cada pessoa recebe um perfil com permissões definidas no servidor; toda mudança é auditada."
    migalhas={[{ rotulo: 'Equipe e permissões' }]}
    acoes={aba === 'usuarios' && <button className="g-btn primario" onClick={() => setNovo(true)} disabled={!dados.dados}><UserPlus aria-hidden /> Novo usuário</button>}>
    <Abas abas={abas.map(a => ({ ...a, contagem: a.id === 'usuarios' ? dados.dados?.usuarios.filter(u => u.ativo).length : undefined }))} ativa={aba} aoMudar={id => filtros.definir({ aba: id, q: '', perfil: '', situacao: '', resultado: '' })} />
    {dados.erro && !dados.dados ? <ErroCarga erro={dados.erro} tentar={dados.recarregar} />
      : aba === 'acessos' ? <Acessos filtros={filtros} />
        : !dados.dados ? <EsqueletoPagina />
          : aba === 'perfis' ? <Perfis dados={dados.dados} />
            : <Usuarios dados={dados.dados} filtros={filtros} recarregar={dados.recarregar} mostrarSenha={setSenha} />}
    {dados.dados && <NovoUsuario aberto={novo} perfis={dados.dados.perfis} aoFechar={() => setNovo(false)}
      aoCriar={(nome, s) => { setNovo(false); dados.recarregar(); setSenha({ nome, senha: s, novo: true }); }} />}
    <SenhaUnica estado={senha} aoFechar={() => setSenha(null)} />
  </Pagina>;
}

type FiltrosEquipe = ReturnType<typeof useFiltros<{ aba: string; q: string; perfil: string; situacao: string; resultado: string }>>;

function MenuLinha({ rotulo, itens }: { rotulo: string; itens: { rotulo: string; icone: ReactNode; acao: () => void; perigo?: boolean }[] }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAberto(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc);
    ref.current?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus();
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);
  if (!itens.length) return null;
  return <div className="g-usuario" ref={ref} style={{ display: 'inline-block' }}>
    <button className="g-btn fantasma peq icone" aria-haspopup="menu" aria-expanded={aberto} aria-label={rotulo} onClick={() => setAberto(a => !a)}><Ellipsis aria-hidden /></button>
    {aberto && <div className="g-menu" role="menu" style={{ minWidth: 220 }}>{itens.map(i =>
      <button key={i.rotulo} role="menuitem" onClick={() => { setAberto(false); i.acao(); }} style={i.perigo ? { color: 'var(--g-danger)' } : undefined}>{i.icone}{i.rotulo}</button>)}</div>}
  </div>;
}

function Usuarios({ dados, filtros, recarregar, mostrarSenha }: { dados: Dados; filtros: FiltrosEquipe; recarregar: () => void; mostrarSenha: (s: { nome: string; senha: string }) => void }) {
  const { sessao } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [editar, setEditar] = useState<Usuario | null>(null);
  const { q, perfil, situacao: sit } = filtros.valores;
  const termo = q.trim().toLowerCase();
  const nomePerfil = (id: string) => dados.perfis.find(p => p.id === id)?.nome || id;
  const instrutores = useInstrutores(dados.usuarios.some(u => u.perfil === 'instrutor'));
  const nomeInstrutor = (id: number) => instrutores.dados?.find(i => i.id === id)?.nome || `Instrutor #${id}`;
  const filtrados = dados.usuarios.filter(u => (!termo || `${u.nome} ${u.email}`.toLowerCase().includes(termo)) && (!perfil || u.perfil === perfil)
    && (!sit || (sit === 'ativos' ? u.ativo : sit === 'desativados' ? !u.ativo : sit === 'bloqueados' ? Boolean(bloqueio(u)) : u.ativo && u.precisa_trocar_senha)));

  async function alternarAtivo(u: Usuario) {
    const desativar = u.ativo;
    const justificativa = await confirmar({
      titulo: desativar ? `Desativar ${u.nome}?` : `Reativar ${u.nome}?`, botao: desativar ? 'Desativar acesso' : 'Reativar acesso', perigo: desativar,
      texto: desativar ? 'A pessoa perde o acesso imediatamente e as sessões abertas são encerradas. O histórico e a autoria das ações ficam preservados.' : 'A pessoa volta a entrar com o e-mail e a senha atuais. Se não lembrar a senha, gere uma senha temporária.',
      justificativa: { rotulo: 'Motivo', minimo: 5, placeholder: desativar ? 'Ex.: servidor transferido de secretaria.' : 'Ex.: retorno de licença.' },
    });
    if (!justificativa) return;
    try { await api(`/api/gestao/usuarios/${u.id}`, { metodo: 'PATCH', corpo: { ativo: !desativar, justificativa } }); aviso.ok(desativar ? `Acesso de ${u.nome} desativado.` : `Acesso de ${u.nome} reativado.`); recarregar(); }
    catch (e) { aviso.erro(e); }
  }
  async function senhaTemporaria(u: Usuario) {
    if (!(await confirmar({ titulo: `Gerar senha temporária para ${u.nome}?`, botao: 'Gerar senha', texto: 'A senha atual deixa de valer, as sessões abertas são encerradas e a pessoa precisará criar uma senha pessoal no próximo acesso. Entregue a senha temporária por um canal seguro.' }))) return;
    try { const r = await api<{ senha_temporaria: string }>(`/api/gestao/usuarios/${u.id}/senha-temporaria`, { metodo: 'POST' }); recarregar(); mostrarSenha({ nome: u.nome, senha: r.senha_temporaria }); }
    catch (e) { aviso.erro(e); }
  }
  async function desbloquear(u: Usuario) {
    try { await api(`/api/gestao/usuarios/${u.id}/desbloquear`, { metodo: 'POST' }); aviso.ok(`${u.nome} desbloqueado. As tentativas foram zeradas.`); recarregar(); }
    catch (e) { aviso.erro(e); }
  }

  const colunas: Coluna<Usuario>[] = [
    { chave: 'nome', titulo: 'Nome', render: u => <span className="principal">{u.nome}{u.id === sessao?.usuario.id && <> <span className="g-tag">Você</span></>}<span className="sub">{u.email}</span></span> },
    { chave: 'perfil', titulo: 'Perfil', render: u => <span>{u.perfil_nome || nomePerfil(u.perfil)}{u.perfil === 'instrutor' && u.instrutor_id && <span className="sub">{nomeInstrutor(u.instrutor_id)}</span>}</span> },
    { chave: 'situacao', titulo: 'Situação', render: u => { const s = situacao(u); return <Selo tom={s.tom}>{s.rotulo}</Selo>; } },
    { chave: 'ultimo', titulo: 'Último acesso', render: u => u.ultimo_acesso_em ? <span title={fmt.quando(u.ultimo_acesso_em)}>{fmt.relativo(u.ultimo_acesso_em)}</span> : <span style={{ color: 'var(--g-muted)' }}>Nunca entrou</span> },
    { chave: 'acoes', titulo: '', largura: 56, render: u => {
      const proprio = u.id === sessao?.usuario.id;
      return <MenuLinha rotulo={`Ações para ${u.nome}`} itens={[
        { rotulo: 'Editar nome e perfil', icone: <Pencil size={16} aria-hidden />, acao: () => setEditar(u) },
        ...(!proprio && u.ativo ? [{ rotulo: 'Gerar senha temporária', icone: <KeyRound size={16} aria-hidden />, acao: () => senhaTemporaria(u) }] : []),
        ...(bloqueio(u) ? [{ rotulo: 'Desbloquear agora', icone: <LockOpen size={16} aria-hidden />, acao: () => desbloquear(u) }] : []),
        ...(!proprio ? [{ rotulo: u.ativo ? 'Desativar acesso' : 'Reativar acesso', icone: <Power size={16} aria-hidden />, acao: () => alternarAtivo(u), perigo: u.ativo }] : []),
      ]} />;
    } },
  ];

  return <>
    <div className="g-filtros">
      <div className="g-busca"><Search aria-hidden /><input className="g-input" type="search" value={q} onChange={e => filtros.definir({ q: e.target.value })} placeholder="Buscar por nome ou e-mail" aria-label="Buscar usuários" /></div>
      <select className="g-select" value={perfil} onChange={e => filtros.definir({ perfil: e.target.value })} aria-label="Filtrar por perfil">
        <option value="">Todos os perfis</option>{dados.perfis.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
      <select className="g-select" value={sit} onChange={e => filtros.definir({ situacao: e.target.value })} aria-label="Filtrar por situação">
        <option value="">Todas as situações</option><option value="ativos">Ativos</option><option value="troca">Precisam trocar a senha</option><option value="bloqueados">Bloqueados</option><option value="desativados">Desativados</option></select>
    </div>
    <Tabela rotulo="Usuários da equipe" colunas={colunas} linhas={filtrados} chave={u => u.id}
      vazio={<Vazio titulo="Nenhum usuário encontrado" texto="Ajuste a busca ou os filtros." />}
      rodape={<span className="g-num">{fmt.n(filtrados.length)} de {fmt.n(dados.usuarios.length)} usuário(s)</span>} />
    <EditarUsuario usuario={editar} perfis={dados.perfis} proprio={editar?.id === sessao?.usuario.id} aoFechar={() => setEditar(null)} aoSalvar={() => { setEditar(null); recarregar(); }} />
  </>;
}

function useInstrutores(ativo: boolean) {
  return useCarregar(sinal => ativo ? api<{ instrutores: { id: number; nome: string; ativo: boolean }[] }>('/api/gestao/opcoes', { sinal }).then(r => r.instrutores) : Promise.resolve([]), [ativo]);
}

function CamposPerfil({ perfis, perfil, instrutor, aoPerfil, aoInstrutor, bloqueado }: { perfis: Perfil[]; perfil: string; instrutor: string; aoPerfil: (v: string) => void; aoInstrutor: (v: string) => void; bloqueado?: boolean }) {
  const instrutores = useInstrutores(perfil === 'instrutor');
  const atual = perfis.find(p => p.id === perfil);
  return <>
    <Campo rotulo="Perfil de acesso" ajuda={bloqueado ? 'Você não pode mudar o próprio perfil.' : atual?.descricao}>
      <select className="g-select" value={perfil} onChange={e => aoPerfil(e.target.value)} disabled={bloqueado}>{perfis.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
    </Campo>
    {perfil === 'instrutor' && <Campo rotulo="Instrutor vinculado" ajuda="O usuário verá somente as turmas deste instrutor." erro={instrutores.erro?.message}>
      <select className="g-select" value={instrutor} onChange={e => aoInstrutor(e.target.value)} disabled={instrutores.carregando}>
        <option value="">{instrutores.carregando ? 'Carregando…' : 'Selecione o instrutor'}</option>
        {(instrutores.dados || []).filter(i => i.ativo || String(i.id) === instrutor).map(i => <option key={i.id} value={i.id}>{i.nome}{i.ativo ? '' : ' (inativo)'}</option>)}
      </select></Campo>}
  </>;
}

function EditarUsuario({ usuario, perfis, proprio, aoFechar, aoSalvar }: { usuario: Usuario | null; perfis: Perfil[]; proprio: boolean; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const [form, setForm] = useState({ nome: '', perfil: '', instrutor: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [atual, setAtual] = useState<Usuario | null>(null);
  if (usuario !== atual) { setAtual(usuario); if (usuario) { setErro(''); setForm({ nome: usuario.nome, perfil: usuario.perfil, instrutor: usuario.instrutor_id ? String(usuario.instrutor_id) : '' }); } }
  const valido = form.nome.trim().length >= 3 && (form.perfil !== 'instrutor' || Boolean(form.instrutor));
  const mudouPerfil = usuario && form.perfil !== usuario.perfil;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!usuario || !valido) return;
    setErro(''); setEnviando(true);
    try {
      await api(`/api/gestao/usuarios/${usuario.id}`, { metodo: 'PATCH', corpo: { nome: form.nome.trim(), perfil: form.perfil, ...(form.perfil === 'instrutor' ? { instrutor_id: Number(form.instrutor) } : {}) } });
      aviso.ok(`Cadastro de ${form.nome.trim()} atualizado.`);
      aoSalvar();
    } catch (err) { setErro((err as Error).message); } finally { setEnviando(false); }
  }
  return <Dialogo aberto={Boolean(usuario)} aoFechar={aoFechar} titulo="Editar usuário" descricao={usuario?.email}
    rodape={<><button className="g-btn" type="button" onClick={aoFechar}>Cancelar</button><button className="g-btn primario" type="submit" form="form-editar-usuario" disabled={enviando || !valido}>{enviando ? <><span className="g-spin" aria-hidden /> Salvando…</> : 'Salvar'}</button></>}>
    <form id="form-editar-usuario" onSubmit={enviar} style={{ display: 'grid', gap: 14 }}>
      {erro && <Alerta tom="perigo">{erro}</Alerta>}
      <Campo rotulo="Nome completo"><input className="g-input" value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} maxLength={120} required /></Campo>
      <CamposPerfil perfis={perfis} perfil={form.perfil} instrutor={form.instrutor} bloqueado={proprio} aoPerfil={v => setForm(f => ({ ...f, perfil: v }))} aoInstrutor={v => setForm(f => ({ ...f, instrutor: v }))} />
      {mudouPerfil && <Alerta tom="aviso">Ao mudar o perfil, as sessões abertas desta pessoa são encerradas e ela precisa entrar de novo.</Alerta>}
    </form>
  </Dialogo>;
}

function NovoUsuario({ aberto, perfis, aoFechar, aoCriar }: { aberto: boolean; perfis: Perfil[]; aoFechar: () => void; aoCriar: (nome: string, senha: string) => void }) {
  const [form, setForm] = useState({ nome: '', email: '', perfil: 'operador', instrutor: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [antes, setAntes] = useState(false);
  if (aberto !== antes) { setAntes(aberto); if (aberto) { setErro(''); setForm({ nome: '', email: '', perfil: perfis.some(p => p.id === 'operador') ? 'operador' : perfis[0]?.id || '', instrutor: '' }); } }
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
  const valido = form.nome.trim().length >= 3 && emailOk && (form.perfil !== 'instrutor' || Boolean(form.instrutor));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!valido) { setErro('Preencha nome, e-mail válido e perfil.'); return; }
    setErro(''); setEnviando(true);
    try {
      const r = await api<{ usuario: Usuario; senha_temporaria: string }>('/api/gestao/usuarios', { metodo: 'POST', corpo: { nome: form.nome.trim(), email: form.email.trim(), perfil: form.perfil, ...(form.perfil === 'instrutor' ? { instrutor_id: Number(form.instrutor) } : {}) } });
      aoCriar(r.usuario.nome, r.senha_temporaria);
    } catch (err) { setErro((err as Error).message); } finally { setEnviando(false); }
  }
  return <Dialogo aberto={aberto} aoFechar={aoFechar} titulo="Novo usuário" descricao="O acesso é feito com e-mail e senha deste portal. Não é login com Google: a conta Gmail serve apenas como identificação."
    rodape={<><button className="g-btn" type="button" onClick={aoFechar}>Cancelar</button><button className="g-btn primario" type="submit" form="form-novo-usuario" disabled={enviando || !valido}>{enviando ? <><span className="g-spin" aria-hidden /> Criando…</> : 'Criar usuário'}</button></>}>
    <form id="form-novo-usuario" onSubmit={enviar} style={{ display: 'grid', gap: 14 }}>
      {erro && <Alerta tom="perigo">{erro}</Alerta>}
      <Campo rotulo="Nome completo"><input className="g-input" value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} maxLength={120} autoFocus required /></Campo>
      <Campo rotulo="E-mail" ajuda="Institucional (@vitoria.es.gov.br) ou Gmail. Somente e-mails autorizados aqui conseguem entrar." erro={form.email && !emailOk ? 'E-mail inválido.' : undefined}>
        <input className="g-input" type="email" inputMode="email" autoComplete="off" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} maxLength={254} required aria-invalid={(Boolean(form.email) && !emailOk) || undefined} /></Campo>
      <CamposPerfil perfis={perfis} perfil={form.perfil} instrutor={form.instrutor} aoPerfil={v => setForm(f => ({ ...f, perfil: v }))} aoInstrutor={v => setForm(f => ({ ...f, instrutor: v }))} />
      <Alerta tom="info">Ao criar, o sistema gera uma senha temporária exibida uma única vez. No primeiro acesso a pessoa é obrigada a criar uma senha pessoal.</Alerta>
    </form>
  </Dialogo>;
}

function SenhaUnica({ estado, aoFechar }: { estado: { nome: string; senha: string; novo?: boolean } | null; aoFechar: () => void }) {
  const [copiada, setCopiada] = useState(false);
  useEffect(() => { setCopiada(false); }, [estado]);
  async function copiar() {
    if (!estado) return;
    try { await navigator.clipboard.writeText(estado.senha); setCopiada(true); } catch { setCopiada(false); }
  }
  return <Dialogo aberto={Boolean(estado)} aoFechar={aoFechar} titulo={estado?.novo ? 'Usuário criado' : 'Senha temporária gerada'} descricao={estado ? `Senha temporária de ${estado.nome}.` : undefined}
    rodape={<button className="g-btn primario" onClick={aoFechar}>Já entreguei a senha</button>}>
    {estado && <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input className="g-input g-num" readOnly value={estado.senha} aria-label="Senha temporária" onFocus={e => e.target.select()} style={{ fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 16, letterSpacing: '.04em', height: 44 }} />
        <button className="g-btn" onClick={copiar} style={{ height: 44 }} aria-live="polite">{copiada ? <><Check aria-hidden /> Copiada</> : <><Copy aria-hidden /> Copiar</>}</button>
      </div>
      <Alerta tom="aviso" titulo="Esta senha não será exibida de novo">Entregue-a pessoalmente ou por um canal seguro; não envie junto com o e-mail de acesso. No primeiro acesso a pessoa será obrigada a criar uma senha pessoal. Se a senha se perder, gere outra.</Alerta>
    </div>}
  </Dialogo>;
}

function Perfis({ dados }: { dados: Dados }) {
  const permissoes = Object.entries(dados.permissoes);
  const ativos = (id: string) => dados.usuarios.filter(u => u.perfil === id && u.ativo).length;
  return <>
    <div style={{ marginBottom: 16 }}><Alerta tom="info">Os perfis são definidos no servidor, que confere a permissão em cada operação. Mudanças nesta matriz exigem uma nova versão do sistema, com revisão.</Alerta></div>
    <div className="g-tabela-moldura">
      <div className="g-tabela-rolagem"><table className="g-tabela" aria-label="Perfis de acesso">
        <thead><tr><th>Perfil</th><th>Para quem</th><th className="n">Permissões</th><th className="n">Usuários ativos</th></tr></thead>
        <tbody>{dados.perfis.map(p => <tr key={p.id}><td className="principal" style={{ whiteSpace: 'nowrap' }}>{p.nome}</td><td style={{ color: 'var(--g-text-2)', minWidth: 260 }}>{p.descricao}{p.id === 'instrutor' && ' Enxerga apenas as próprias turmas.'}</td><td className="n">{p.permissoes.length}</td><td className="n">{ativos(p.id)}</td></tr>)}</tbody>
      </table></div>
    </div>
    <h2 style={{ fontSize: 15, margin: '24px 0 10px' }}>Matriz de permissões</h2>
    <div className="g-tabela-moldura">
      <div className="g-tabela-rolagem"><table className="g-tabela" aria-label="Matriz de permissões por perfil">
        <thead><tr><th style={{ minWidth: 260 }}>Permissão</th>{dados.perfis.map(p => <th key={p.id} style={{ textAlign: 'center' }}>{p.nome}</th>)}</tr></thead>
        <tbody>{permissoes.map(([id, descricao]) => <tr key={id}>
          <td><span style={{ fontWeight: 500 }}>{descricao}</span><span className="sub" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 11.5 }}>{id}</span></td>
          {dados.perfis.map(p => { const tem = p.permissoes.includes(id); return <td key={p.id} style={{ textAlign: 'center' }} aria-label={tem ? 'Sim' : 'Não'}>
            {tem ? <Check size={16} aria-hidden style={{ color: 'var(--g-ok)' }} /> : <Minus size={14} aria-hidden style={{ color: 'var(--g-border-strong)' }} />}</td>; })}
        </tr>)}</tbody>
      </table></div>
    </div>
  </>;
}

function Acessos({ filtros }: { filtros: FiltrosEquipe }) {
  const dados = useCarregar(sinal => api<Acesso[]>('/api/gestao/acessos', { sinal }), []);
  const [pagina, setPagina] = useState(1);
  const { resultado, q } = filtros.valores;
  const termo = q.trim().toLowerCase();
  useEffect(() => { setPagina(1); }, [resultado, termo]);
  const lista = useMemo(() => (dados.dados || []).map((a, i) => ({ ...a, i })).filter(a => (!resultado || (resultado === 'falhas' ? a.resultado !== 'sucesso' : a.resultado === resultado)) && (!termo || String(a.nome || '').toLowerCase().includes(termo))), [dados.dados, resultado, termo]);
  const POR = 50;
  const colunas: Coluna<Acesso & { i: number }>[] = [
    { chave: 'em', titulo: 'Quando', render: a => <span title={fmt.relativo(a.em)} style={{ whiteSpace: 'nowrap' }}>{fmt.quando(a.em)}</span> },
    { chave: 'nome', titulo: 'Usuário', render: a => a.nome ? <span className="principal">{a.nome}</span> : <span style={{ color: 'var(--g-muted)' }}>E-mail não cadastrado</span> },
    { chave: 'resultado', titulo: 'Resultado', render: a => <Selo tom={RESULTADOS[a.resultado]?.tom}>{RESULTADOS[a.resultado]?.rotulo || a.resultado}</Selo> },
    { chave: 'origem', titulo: 'Origem (anonimizada)', render: a => <span className="g-num" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 12, color: 'var(--g-muted)' }}>{a.origem || '—'}</span> },
  ];
  if (dados.erro && !dados.dados) return <ErroCarga erro={dados.erro} tentar={dados.recarregar} />;
  return <>
    <div style={{ marginBottom: 16 }}><Alerta tom="info">Últimas 500 tentativas de entrada e redefinição de senha. A origem é um identificador irreversível do endereço IP, que permite agrupar tentativas sem guardar o IP. Senhas digitadas nunca são registradas.</Alerta></div>
    <div className="g-filtros">
      <div className="g-busca"><Search aria-hidden /><input className="g-input" type="search" value={q} onChange={e => filtros.definir({ q: e.target.value })} placeholder="Buscar por nome" aria-label="Buscar acessos por nome" /></div>
      <select className="g-select" value={resultado} onChange={e => filtros.definir({ resultado: e.target.value })} aria-label="Filtrar por resultado">
        <option value="">Todos os resultados</option><option value="falhas">Somente falhas e alertas</option>{Object.entries(RESULTADOS).map(([id, r]) => <option key={id} value={id}>{r.rotulo}</option>)}</select>
    </div>
    <Tabela rotulo="Registro de acessos" colunas={colunas} linhas={lista.slice((pagina - 1) * POR, pagina * POR)} chave={a => a.i} carregando={dados.carregando && !dados.dados}
      vazio={<Vazio titulo="Nenhum acesso encontrado" texto={(dados.dados || []).length ? 'Ajuste a busca ou o filtro de resultado.' : 'As tentativas de entrada aparecem aqui assim que acontecem.'} />}
      rodape={lista.length ? <Paginacao pagina={pagina} total={lista.length} porPagina={POR} aoMudar={setPagina} /> : undefined} />
  </>;
}
