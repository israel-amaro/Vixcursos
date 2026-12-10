// Configurações: regras do programa (auditadas), minha conta (senha, sessões, segundo fator) e ambiente.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { LogOut, Monitor, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { api, fmt } from '../api';
import { NovaSenha } from '../Entrar';
import { Abas, Alerta, ErroCarga, Esqueleto, EsqueletoPagina, Pagina, Selo, useAviso, useCarregar, useConfirmar, useFiltros, useSessao } from '../ui';

type Config = { limite_inscricoes_semestre: number; prazo_confirmacao_horas: number; frequencia_minima_padrao: number; ocupacao_baixa_percentual: number; dias_alerta_inicio: number; demonstracao: boolean; schema_version?: number };
type Regra = keyof Omit<Config, 'demonstracao' | 'schema_version'>;
type SessaoAberta = { atual: boolean; criada_em: string; ultima_atividade: string; agente?: string };

const REGRAS: { chave: Regra; rotulo: string; unidade: string; min: number; max: number; uso: string }[] = [
  { chave: 'limite_inscricoes_semestre', rotulo: 'Inscrições ativas por pessoa', unidade: 'inscrições', min: 1, max: 10, uso: 'Quantas inscrições em andamento uma mesma pessoa pode manter ao mesmo tempo. O chatbot recusa uma nova inscrição quando o limite é atingido e informa o motivo ao cidadão.' },
  { chave: 'prazo_confirmacao_horas', rotulo: 'Prazo para validar uma inscrição', unidade: 'horas', min: 1, max: 168, uso: 'Tempo que a equipe tem para conferir o vínculo com Vitória e validar a inscrição. Depois dele, a inscrição aparece como atrasada na central de Pendências e no filtro de Inscrições.' },
  { chave: 'frequencia_minima_padrao', rotulo: 'Frequência mínima padrão', unidade: '%', min: 50, max: 100, uso: 'Presença mínima para concluir e receber certificado, aplicada aos cursos que não definem a própria. Cursos com frequência própria mantêm o valor cadastrado.' },
  { chave: 'ocupacao_baixa_percentual', rotulo: 'Alerta de baixa ocupação', unidade: '%', min: 10, max: 90, uso: 'Turmas com inscrições abertas abaixo deste percentual de vagas ocupadas, a 7 dias ou menos do fim das inscrições, geram alerta para reforçar a divulgação.' },
  { chave: 'dias_alerta_inicio', rotulo: 'Aviso de início de turma', unidade: 'dias', min: 1, max: 30, uso: 'Com quantos dias de antecedência a central de Pendências avisa sobre turmas prestes a começar, destacando inscrições ainda sem validação e turmas sem instrutor.' },
];

export default function Configuracoes() {
  const filtros = useFiltros('configuracoes', { aba: 'regras' });
  const aba = ['regras', 'conta', 'ambiente'].includes(filtros.valores.aba) ? filtros.valores.aba : 'regras';
  const config = useCarregar(sinal => api<Config>('/api/gestao/configuracoes', { sinal }), []);
  return <Pagina titulo="Configurações" subtitulo="Regras do programa aplicadas pelo servidor, sua conta de acesso e informações do ambiente." migalhas={[{ rotulo: 'Configurações' }]}>
    <Abas abas={[{ id: 'regras', rotulo: 'Regras do programa' }, { id: 'conta', rotulo: 'Minha conta' }, { id: 'ambiente', rotulo: 'Ambiente' }]} ativa={aba} aoMudar={id => filtros.definir({ aba: id })} />
    {aba === 'conta' ? <Conta /> : config.erro && !config.dados ? <ErroCarga erro={config.erro} tentar={config.recarregar} /> : !config.dados ? <EsqueletoPagina linhas={5} />
      : aba === 'regras' ? <Regras config={config.dados} aoSalvar={config.recarregar} /> : <Ambiente config={config.dados} />}
  </Pagina>;
}

function Regras({ config, aoSalvar }: { config: Config; aoSalvar: () => void }) {
  const { pode } = useSessao();
  const aviso = useAviso();
  const editar = pode('configuracoes.editar');
  const original = Object.fromEntries(REGRAS.map(r => [r.chave, String(config[r.chave])])) as Record<Regra, string>;
  const [form, setForm] = useState(original);
  const [base, setBase] = useState(config);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  if (base !== config) { setBase(config); setForm(original); }
  const invalido = (r: (typeof REGRAS)[number]) => { const v = Number(form[r.chave]); return form[r.chave] === '' || !Number.isInteger(v) || v < r.min || v > r.max; };
  const mudadas = REGRAS.filter(r => form[r.chave] !== original[r.chave]);
  const algumInvalido = REGRAS.some(invalido);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!mudadas.length || algumInvalido) return;
    setErro(''); setEnviando(true);
    try {
      await api('/api/gestao/configuracoes', { metodo: 'PUT', corpo: Object.fromEntries(mudadas.map(r => [r.chave, Number(form[r.chave])])) });
      aviso.ok(`${mudadas.length} regra(s) atualizada(s). A mudança vale a partir de agora e foi registrada na auditoria.`);
      aoSalvar();
    } catch (err) { setErro((err as Error).message); } finally { setEnviando(false); }
  }

  return <form onSubmit={enviar}>
    {!editar && <div style={{ marginBottom: 16 }}><Alerta tom="info">Somente leitura para o seu perfil. Alterações nas regras são feitas pelo superadministrador.</Alerta></div>}
    {erro && <div style={{ marginBottom: 16 }}><Alerta tom="perigo">{erro}</Alerta></div>}
    <div className="g-card">
      <ul className="g-lista">{REGRAS.map(r => {
        const mudou = form[r.chave] !== original[r.chave];
        const ruim = invalido(r);
        return <li key={r.chave} style={{ display: 'flex', gap: 20, padding: '16px 18px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <label htmlFor={`r-${r.chave}`} style={{ fontWeight: 600, display: 'flex', gap: 8, alignItems: 'center' }}>{r.rotulo}{mudou && <Selo tom="aviso">Alterada</Selo>}</label>
            <p id={`d-${r.chave}`} style={{ margin: '3px 0 0', color: 'var(--g-muted)', fontSize: 13, maxWidth: '70ch' }}>{r.uso}</p>
          </div>
          <div style={{ flex: 'none', display: 'grid', gap: 4, justifyItems: 'end' }}>
            {editar ? <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input id={`r-${r.chave}`} className="g-input g-num" type="number" inputMode="numeric" min={r.min} max={r.max} step={1} value={form[r.chave]} aria-describedby={`d-${r.chave} f-${r.chave}`} aria-invalid={ruim || undefined}
                onChange={e => setForm(f => ({ ...f, [r.chave]: e.target.value }))} style={{ width: 96, textAlign: 'right' }} />
              <span style={{ color: 'var(--g-muted)', fontSize: 13, minWidth: 74 }}>{r.unidade}</span>
            </div> : <b id={`r-${r.chave}`} className="g-num" style={{ fontSize: 18 }}>{fmt.n(config[r.chave])} <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--g-muted)' }}>{r.unidade}</span></b>}
            <small id={`f-${r.chave}`} style={{ fontSize: 12, color: ruim ? 'var(--g-danger)' : 'var(--g-faint)' }}>{ruim ? `Use um número inteiro de ${r.min} a ${r.max}.` : `De ${r.min} a ${r.max}`}</small>
          </div>
        </li>;
      })}</ul>
      {editar && <div className="g-dialogo-pe" style={{ borderRadius: '0 0 14px 14px', alignItems: 'center' }}>
        <span style={{ marginRight: 'auto', fontSize: 12.5, color: 'var(--g-muted)' }}>{mudadas.length ? `${mudadas.length} alteração(ões) não salva(s). Toda mudança fica registrada na auditoria.` : 'Toda mudança fica registrada na auditoria, com o valor anterior.'}</span>
        <button type="button" className="g-btn" disabled={!mudadas.length || enviando} onClick={() => setForm(original)}><RotateCcw aria-hidden /> Desfazer</button>
        <button type="submit" className="g-btn primario" disabled={!mudadas.length || algumInvalido || enviando}>{enviando ? <><span className="g-spin" aria-hidden /> Salvando…</> : <><Save aria-hidden /> Salvar regras</>}</button>
      </div>}
    </div>
  </form>;
}

function descreverAgente(agente?: string) {
  const a = agente || '';
  const navegador = /Edg\//.test(a) ? 'Edge' : /OPR\//.test(a) ? 'Opera' : /Firefox\//.test(a) ? 'Firefox' : /Chrome\//.test(a) ? 'Chrome' : /Safari\//.test(a) ? 'Safari' : null;
  const sistema = /Windows/.test(a) ? 'Windows' : /Android/.test(a) ? 'Android' : /iPhone|iPad/.test(a) ? 'iOS' : /Mac OS X/.test(a) ? 'macOS' : /Linux/.test(a) ? 'Linux' : null;
  return navegador || sistema ? [navegador, sistema].filter(Boolean).join(' · ') : 'Dispositivo não identificado';
}

function Conta() {
  const { sessao } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const sessoes = useCarregar(sinal => api<SessaoAberta[]>('/api/gestao/eu/sessoes', { sinal }), []);
  const [chaveSenha, setChaveSenha] = useState(0);
  const [encerrando, setEncerrando] = useState(false);
  if (!sessao) return null;
  const u = sessao.usuario;
  const outras = (sessoes.dados || []).filter(s => !s.atual).length;

  async function encerrarOutras() {
    if (!(await confirmar({ titulo: 'Encerrar as outras sessões?', botao: 'Encerrar sessões', texto: `${outras} sessão(ões) em outros navegadores ou dispositivos serão encerradas. Esta sessão continua aberta.` }))) return;
    setEncerrando(true);
    try { const r = await api<{ removidas: number }>('/api/gestao/eu/sessoes', { metodo: 'DELETE' }); aviso.ok(`${r.removidas} sessão(ões) encerrada(s).`); sessoes.recarregar(); }
    catch (e) { aviso.erro(e); } finally { setEncerrando(false); }
  }

  return <div className="g-grade k2" style={{ alignItems: 'start' }}>
    <div className="g-grade">
      <section className="g-card" aria-labelledby="perfil">
        <div className="g-card-cab"><h2 id="perfil">Seu acesso</h2></div>
        <div className="g-card-corpo">
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 14 }}>
            <span className="g-avatar" aria-hidden style={{ width: 44, height: 44, fontSize: 15 }}>{fmt.iniciais(u.nome)}</span>
            <div style={{ minWidth: 0 }}><b style={{ display: 'block' }}>{u.nome}</b><span style={{ color: 'var(--g-muted)', fontSize: 13, overflowWrap: 'anywhere' }}>{u.email}</span></div>
          </div>
          <dl className="g-dl">
            <dt>Perfil</dt><dd>{u.perfil_nome}</dd>
            <dt>O que este perfil faz</dt><dd style={{ fontWeight: 400 }}>{sessao.perfis[u.perfil]?.descricao || '—'}</dd>
            <dt>Permissões</dt><dd>{sessao.permissoes.length}</dd>
          </dl>
          <p style={{ margin: '14px 0 0', fontSize: 12.5, color: 'var(--g-muted)' }}>Nome, e-mail e perfil são alterados pelo superadministrador em Equipe e permissões.</p>
        </div>
      </section>
      <section className="g-card" aria-labelledby="mfa">
        <div className="g-card-cab"><h2 id="mfa" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><ShieldCheck size={17} aria-hidden /> Verificação em duas etapas</h2><Selo tom="neutro">Em homologação</Selo></div>
        <div className="g-card-corpo"><p style={{ margin: 0, color: 'var(--g-text-2)' }}>Estrutura preparada no servidor; a ativação depende de homologação. Enquanto isso, use uma senha longa e exclusiva e encerre sessões em dispositivos que você não usa mais.</p></div>
      </section>
      <section className="g-card" aria-labelledby="sessoes">
        <div className="g-card-cab"><div><h2 id="sessoes">Sessões abertas</h2><p>Sessões expiram após 30 minutos sem uso ou 8 horas no total.</p></div></div>
        <div className="g-card-corpo">
          {sessoes.erro && !sessoes.dados ? <ErroCarga erro={sessoes.erro} tentar={sessoes.recarregar} />
            : !sessoes.dados ? <div style={{ display: 'grid', gap: 10 }} aria-busy="true"><Esqueleto h={14} w="70%" /><Esqueleto h={14} w="55%" /></div>
              : <ul className="g-lista">{sessoes.dados.map((s, i) => <li key={i} style={{ display: 'flex', gap: 12, padding: '10px 0', alignItems: 'flex-start' }}>
                <Monitor size={18} aria-hidden style={{ color: 'var(--g-muted)', marginTop: 2, flex: 'none' }} />
                <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{descreverAgente(s.agente)}{s.atual && <Selo tom="sucesso">Esta sessão</Selo>}</b>
                  <span style={{ fontSize: 12.5, color: 'var(--g-muted)' }}>Entrou em {fmt.quando(s.criada_em)} · última atividade {fmt.relativo(s.ultima_atividade)}</span></div>
              </li>)}</ul>}
          {sessoes.dados && <button className="g-btn" style={{ marginTop: 12 }} disabled={!outras || encerrando} onClick={encerrarOutras}><LogOut aria-hidden /> {outras ? `Encerrar as outras sessões (${outras})` : 'Nenhuma outra sessão aberta'}</button>}
        </div>
      </section>
    </div>
    <section className="g-card" aria-label="Alterar senha">
      <div className="g-card-corpo" style={{ display: 'grid', gap: 12 }}>
        <style>{'.g-conta-senha h2{font-size:15px;margin:0;font-weight:650;letter-spacing:-.01em}.g-conta-senha>p{margin:-8px 0 0;color:var(--g-muted);font-size:12.5px}.g-conta-senha form{display:grid;gap:14px;max-width:420px}.g-conta-senha form>.g-btn{justify-self:start}'}</style>
        <div style={{ display: 'grid', gap: 14 }} className="g-conta-senha">
          <NovaSenha key={chaveSenha} comAtual titulo="Alterar senha" texto="Ao salvar, as outras sessões abertas com a sua conta são encerradas."
            aoSalvar={async (atual, nova) => {
              await api('/api/gestao/senha/alterar', { metodo: 'POST', corpo: { atual, nova } });
              aviso.ok('Senha alterada. As outras sessões foram encerradas.');
              setChaveSenha(k => k + 1);
              sessoes.recarregar();
            }} />
        </div>
      </div>
    </section>
  </div>;
}

function Ambiente({ config }: { config: Config }) {
  const demo = config.demonstracao;
  return <div className="g-grade k2" style={{ alignItems: 'start' }}>
    <section className="g-card" aria-labelledby="amb">
      <div className="g-card-cab"><h2 id="amb">Este ambiente</h2>{demo ? <Selo tom="aviso">Demonstração</Selo> : <Selo tom="sucesso">Produção</Selo>}</div>
      <div className="g-card-corpo">
        <dl className="g-dl">
          <dt>Tipo</dt><dd>{demo ? 'Demonstração com dados fictícios' : 'Operação com dados oficiais'}</dd>
          <dt>Versão do esquema de dados</dt><dd className="g-num">{config.schema_version ? `v${config.schema_version}` : '—'}</dd>
          <dt>Fuso das datas</dt><dd>America/Sao_Paulo (Vitória)</dd>
          <dt>Canal de inscrição</dt><dd>Somente o chatbot do portal</dd>
        </dl>
      </div>
    </section>
    <div style={{ display: 'grid', gap: 12 }}>
      {demo ? <Alerta tom="aviso" titulo="Ambiente de demonstração">Banco isolado com pessoas, turmas e números fictícios. Nada daqui é enviado para a base oficial, e o ambiente se recusa a iniciar em modo de produção. Use-o para treinamento e apresentação.</Alerta>
        : <Alerta tom="sucesso" titulo="Ambiente de produção">Conectado à base oficial do programa. Cada alteração é validada pelo servidor e registrada na trilha de auditoria.</Alerta>}
      <Alerta tom="info" titulo="Prontidão para produção">As regras de elegibilidade, vagas e inscrição rodam no servidor, com auditoria e senhas protegidas por hash. Antes da operação oficial: provedor de dados configurado, HTTPS, envio de e-mail para redefinição de senha, usuários reais cadastrados pela administração e homologação da verificação em duas etapas.</Alerta>
    </div>
  </div>;
}
