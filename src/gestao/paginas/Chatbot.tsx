// Atendimento pelo chatbot (único canal público de inscrição): funil, abandono, desfechos, dúvidas sem resposta e FAQ.
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, MessageSquarePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, fmt, qs } from '../api';
import { BarrasH, Funil } from '../graficos';
import { Alerta, Campo, Dialogo, ErroCarga, EsqueletoPagina, Kpi, Pagina, Segmento, Selo, Vazio, useAviso, useCarregar, useConfirmar, useFiltros, useSessao } from '../ui';

type Etapa = { etapa: string; rotulo: string; total: number };
type Pergunta = { chave: string; texto: string; total: number; primeira: string; ultima?: string };
type Faq = { id: number; pergunta: string; resposta: string; ordem: number };
type Registro = { id?: string | number; em: string; ator: { nome: string }; acao: string; resumo: string };
type Resumo = {
  totais: { atendimentos: number; concluidos: number; conversao: number | null; inelegiveis: number; fora_prazo: number; lotados: number; erros: number; abandonos: number; mensagens: number; nao_entendidas: number; taxa_entendimento: number | null };
  funil: Etapa[]; abandono: Etapa[]; desfechos: { id: string; rotulo: string; total: number }[];
  mais_procurados: { curso_id: number; turma: string; total: number }[]; perguntas_sem_resposta: Pergunta[];
  faq: Faq[]; historico_faq: Registro[]; fonte: string;
};

const PERIODOS = [{ id: '7', rotulo: '7 dias' }, { id: '30', rotulo: '30 dias' }, { id: '90', rotulo: '90 dias' }, { id: 'ano', rotulo: 'Este ano' }, { id: 'tudo', rotulo: 'Tudo' }] as const;
const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
function intervalo(periodo: string) {
  const hoje = hojeSP();
  if (periodo === 'tudo') return { de: '', ate: '' };
  if (periodo === 'ano') return { de: `${hoje.slice(0, 4)}-01-01`, ate: hoje };
  const dias = Number(periodo) || 30;
  const de = new Date(Date.parse(`${hoje}T12:00:00Z`) - (dias - 1) * 86400000).toISOString().slice(0, 10);
  return { de, ate: hoje };
}

export default function Chatbot() {
  const { pode } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const filtros = useFiltros('chatbot', { periodo: '30' });
  const periodo = PERIODOS.some(p => p.id === filtros.valores.periodo) ? filtros.valores.periodo : '30';
  const { de, ate } = intervalo(periodo);
  const dados = useCarregar(sinal => api<Resumo>(`/api/gestao/chatbot${qs({ de, ate })}`, { sinal }), [de, ate]);
  const [faq, setFaq] = useState<{ aberto: boolean; item?: Faq; pergunta?: string; chave?: string }>({ aberto: false });
  const [tratando, setTratando] = useState<string | null>(null);
  const editar = pode('chatbot.editar');

  async function resolver(p: Pergunta, silencioso = false) {
    setTratando(p.chave);
    try { await api('/api/gestao/chatbot/perguntas/resolver', { metodo: 'POST', corpo: { chave: p.chave } }); if (!silencioso) aviso.ok('Dúvida marcada como tratada. Se voltar a ser feita, reaparece na lista.'); dados.recarregar(); }
    catch (e) { aviso.erro(e); } finally { setTratando(null); }
  }
  async function remover(f: Faq) {
    if (!(await confirmar({ titulo: 'Remover esta pergunta da FAQ?', texto: <>“{f.pergunta}” deixa de ser usada pelo assistente imediatamente. A remoção fica registrada na auditoria.</>, botao: 'Remover', perigo: true }))) return;
    try { await api(`/api/gestao/chatbot/faq/${f.id}`, { metodo: 'DELETE' }); aviso.ok('Pergunta removida da FAQ.'); dados.recarregar(); } catch (e) { aviso.erro(e); }
  }

  const cab = <Segmento rotulo="Período" opcoes={PERIODOS.map(p => ({ id: p.id, rotulo: p.rotulo }))} valor={periodo} aoMudar={v => filtros.definir({ periodo: v })} />;
  const pagina = (conteudo: ReactNode) => <Pagina titulo="Chatbot" subtitulo="O assistente do portal é o único canal público de inscrição. Acompanhe onde as pessoas desistem, o que não foi entendido e mantenha a FAQ."
    migalhas={[{ rotulo: 'Chatbot' }]} acoes={cab}>{conteudo}</Pagina>;

  if (dados.erro && !dados.dados) return pagina(<ErroCarga erro={dados.erro} tentar={dados.recarregar} />);
  if (!dados.dados) return pagina(<EsqueletoPagina />);
  const r = dados.dados;
  const t = r.totais;
  const recorte = periodo === 'tudo' ? 'desde o início' : `de ${fmt.data(de)} a ${fmt.data(ate)}`;

  return pagina(<div aria-busy={dados.carregando}>
    <div style={{ marginBottom: 16 }}><Alerta tom="info" titulo="Fonte das respostas">{r.fonte} Nenhum dado pessoal é registrado na telemetria; perguntas não entendidas têm números e e-mails mascarados.</Alerta></div>

    <div className="g-kpis" style={{ marginBottom: 18 }}>
      <Kpi rotulo="Atendimentos" valor={fmt.n(t.atendimentos)} detalhe={recorte} />
      <Kpi rotulo="Inscrições concluídas" valor={fmt.n(t.concluidos)} detalhe="com protocolo emitido" />
      <Kpi rotulo="Conversão" valor={fmt.pct(t.conversao, 1)} detalhe="concluídas ÷ atendimentos" />
      <Kpi rotulo="Sem vínculo com Vitória" valor={fmt.n(t.inelegiveis)} detalhe="não moram nem trabalham no município" dica="Pessoas orientadas pelo assistente de que o programa é exclusivo para quem mora ou trabalha em Vitória." />
      <Kpi rotulo="Abandonos" valor={fmt.n(t.abandonos)} detalhe="saíram sem desfecho" />
      <Kpi rotulo="Entendimento" valor={fmt.pct(t.taxa_entendimento, 1)} detalhe={`${fmt.n(t.nao_entendidas)} de ${fmt.n(t.mensagens)} mensagens não entendidas`} />
    </div>

    <div className="g-grade k2">
      <section className="g-card"><div className="g-card-cab"><div><h2>Funil do atendimento</h2><p>Quantos atendimentos chegaram a cada etapa; percentual sobre o início.</p></div></div>
        <div className="g-card-corpo">{t.atendimentos ? <Funil etapas={r.funil.map(e => ({ rotulo: e.rotulo, total: e.total }))} /> : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Nenhum atendimento no período.</p>}</div></section>
      <section className="g-card"><div className="g-card-cab"><div><h2>Abandono por etapa</h2><p>Última etapa alcançada por quem saiu sem concluir.</p></div></div>
        <div className="g-card-corpo"><BarrasH rotulo="Abandonos por etapa" itens={r.abandono.filter(e => e.total).map(e => ({ rotulo: e.rotulo, valor: e.total }))} /></div></section>
      <section className="g-card"><div className="g-card-cab"><div><h2>Desfechos</h2><p>Como os atendimentos terminaram.</p></div></div>
        <div className="g-card-corpo"><BarrasH rotulo="Desfechos dos atendimentos" itens={r.desfechos.filter(d => d.total).sort((a, b) => b.total - a.total).map(d => ({ rotulo: d.rotulo, valor: d.total }))} /></div></section>
      <section className="g-card"><div className="g-card-cab"><div><h2>Turmas mais procuradas</h2><p>Turmas escolhidas no assistente, com ou sem inscrição.</p></div></div>
        <div className="g-card-corpo" style={{ paddingTop: 10 }}>{r.mais_procurados.length
          ? <table className="g-tabela" aria-label="Turmas mais procuradas no chatbot"><thead><tr><th>Turma</th><th className="n">Atendimentos</th></tr></thead>
            <tbody>{r.mais_procurados.map(m => <tr key={m.curso_id}><td><Link to={`/turmas/${m.curso_id}`}>{m.turma}</Link></td><td className="n">{fmt.n(m.total)}</td></tr>)}</tbody></table>
          : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Nenhuma turma escolhida no período.</p>}</div></section>
    </div>

    <section className="g-card g-secao" aria-labelledby="duvidas">
      <div className="g-card-cab"><div><h2 id="duvidas">Dúvidas sem resposta</h2><p>Mensagens que o assistente não entendeu, agrupadas e ordenadas pela frequência. Todo o histórico, independentemente do período.</p></div>
        {!!r.perguntas_sem_resposta.length && <Selo tom="aviso">{r.perguntas_sem_resposta.length}</Selo>}</div>
      {r.perguntas_sem_resposta.length ? <ul className="g-lista" style={{ marginTop: 8 }}>{r.perguntas_sem_resposta.map(p => <li key={p.chave} style={{ display: 'flex', gap: 12, padding: '11px 18px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}><b style={{ fontWeight: 600 }}>“{p.texto}”</b>
          <div style={{ fontSize: 12.5, color: 'var(--g-muted)' }}><span className="g-num">{fmt.n(p.total)}</span> {p.total === 1 ? 'vez' : 'vezes'} · última {fmt.relativo(p.ultima || p.primeira)}</div></div>
        {editar && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="g-btn peq" onClick={() => setFaq({ aberto: true, pergunta: p.texto, chave: p.chave })}><MessageSquarePlus aria-hidden /> Criar resposta na FAQ</button>
          <button className="g-btn fantasma peq" disabled={tratando === p.chave} onClick={() => resolver(p)}><Check aria-hidden /> Marcar como tratada</button>
        </div>}
      </li>)}</ul> : <Vazio titulo="Nenhuma dúvida pendente" texto="Tudo o que foi perguntado ao assistente foi entendido ou já foi tratado." />}
    </section>

    <div className="g-grade k21 g-secao" style={{ alignItems: 'start' }}>
      <section className="g-card" aria-labelledby="faq">
        <div className="g-card-cab"><div><h2 id="faq">Perguntas frequentes</h2><p>Respostas usadas pelo assistente, na ordem em que aparecem para o cidadão.</p></div>
          {editar && <button className="g-btn primario peq" onClick={() => setFaq({ aberto: true })}><Plus aria-hidden /> Nova pergunta</button>}</div>
        {r.faq.length ? <ol className="g-lista" style={{ marginTop: 8 }}>{r.faq.map(f => <li key={f.id} style={{ display: 'flex', gap: 12, padding: '12px 18px', alignItems: 'flex-start' }}>
          <span className="g-tag g-num" title="Ordem de exibição" style={{ marginTop: 2 }}>{f.ordem}</span>
          <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600 }}>{f.pergunta}</b>
            <p style={{ margin: '3px 0 0', color: 'var(--g-text-2)', fontSize: 13, whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{f.resposta}</p></div>
          {editar && <div style={{ display: 'flex', gap: 2, flex: 'none' }}>
            <button className="g-btn fantasma peq icone" onClick={() => setFaq({ aberto: true, item: f })} aria-label={`Editar “${f.pergunta}”`} title="Editar"><Pencil aria-hidden /></button>
            <button className="g-btn fantasma peq icone" onClick={() => remover(f)} aria-label={`Remover “${f.pergunta}”`} title="Remover"><Trash2 aria-hidden /></button>
          </div>}
        </li>)}</ol> : <Vazio titulo="FAQ vazia" texto="Inclua perguntas frequentes para que o assistente responda dúvidas comuns sobre o programa." acao={editar ? <button className="g-btn" onClick={() => setFaq({ aberto: true })}><Plus aria-hidden /> Nova pergunta</button> : undefined} />}
      </section>
      <section className="g-card" aria-labelledby="hist-faq">
        <div className="g-card-cab"><div><h2 id="hist-faq">Alterações recentes</h2><p>Inclusões, edições e remoções na FAQ.</p></div></div>
        <div className="g-card-corpo">{r.historico_faq.length ? <ol className="g-tempo">{r.historico_faq.map((h, k) => <li key={h.id ?? k}>
          <time dateTime={h.em}>{fmt.quando(h.em)} · {h.ator?.nome || 'Sistema'}</time><p>{h.resumo}</p></li>)}</ol>
          : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Nenhuma alteração registrada.</p>}</div>
      </section>
    </div>

    {editar && <FaqDialogo estado={faq} proximaOrdem={Math.max(0, ...r.faq.map(f => f.ordem)) + 1} aoFechar={() => setFaq({ aberto: false })}
      aoSalvar={async criadaDeDuvida => {
        setFaq({ aberto: false });
        if (criadaDeDuvida) { await resolver({ chave: criadaDeDuvida } as Pergunta, true); aviso.ok('Resposta incluída na FAQ e dúvida marcada como tratada.'); }
        else dados.recarregar();
      }} />}
  </div>);
}

function FaqDialogo({ estado, proximaOrdem, aoFechar, aoSalvar }: { estado: { aberto: boolean; item?: Faq; pergunta?: string; chave?: string }; proximaOrdem: number; aoFechar: () => void; aoSalvar: (chave?: string) => void }) {
  const aviso = useAviso();
  const [form, setForm] = useState({ pergunta: '', resposta: '', ordem: '0' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aberto, setAberto] = useState(false);
  if (estado.aberto !== aberto) {
    setAberto(estado.aberto);
    if (estado.aberto) { setErro(''); setForm(estado.item ? { pergunta: estado.item.pergunta, resposta: estado.item.resposta, ordem: String(estado.item.ordem) } : { pergunta: estado.pergunta || '', resposta: '', ordem: String(Math.min(999, proximaOrdem)) }); }
  }
  const ordem = Number(form.ordem);
  const valido = form.pergunta.trim().length >= 5 && form.resposta.trim().length >= 5 && Number.isInteger(ordem) && ordem >= 0 && ordem <= 999;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!valido) { setErro('Preencha a pergunta e a resposta (mínimo de 5 caracteres) e uma ordem de 0 a 999.'); return; }
    setErro(''); setEnviando(true);
    const corpo = { pergunta: form.pergunta.trim(), resposta: form.resposta.trim(), ordem };
    try {
      if (estado.item) await api(`/api/gestao/chatbot/faq/${estado.item.id}`, { metodo: 'PUT', corpo });
      else await api('/api/gestao/chatbot/faq', { metodo: 'POST', corpo });
      if (!estado.chave) aviso.ok(estado.item ? 'Pergunta atualizada. O assistente usa a nova resposta na próxima mensagem.' : 'Pergunta incluída na FAQ.');
      aoSalvar(estado.chave);
    } catch (err) { setErro((err as Error).message); } finally { setEnviando(false); }
  }

  return <Dialogo aberto={estado.aberto} aoFechar={aoFechar} titulo={estado.item ? 'Editar pergunta' : 'Nova pergunta na FAQ'} largo
    descricao={estado.chave ? 'Criada a partir de uma dúvida não entendida. Reescreva a pergunta como o cidadão a faria e responda com informações oficiais.' : 'Use linguagem simples. Não inclua datas ou vagas de turmas: o assistente consulta esses dados direto do servidor.'}
    rodape={<><button className="g-btn" type="button" onClick={aoFechar}>Cancelar</button><button className="g-btn primario" type="submit" form="form-faq" disabled={enviando || !valido}>{enviando ? <><span className="g-spin" aria-hidden /> Salvando…</> : 'Salvar'}</button></>}>
    <form id="form-faq" onSubmit={enviar} style={{ display: 'grid', gap: 14 }}>
      {erro && <Alerta tom="perigo">{erro}</Alerta>}
      <Campo rotulo="Pergunta" ajuda={`${form.pergunta.length}/300`}><input className="g-input" value={form.pergunta} onChange={e => setForm(f => ({ ...f, pergunta: e.target.value }))} maxLength={300} autoFocus required /></Campo>
      <Campo rotulo="Resposta" ajuda={`${form.resposta.length}/3000 · os símbolos < e > não são aceitos.`}><textarea className="g-textarea" style={{ minHeight: 140 }} value={form.resposta} onChange={e => setForm(f => ({ ...f, resposta: e.target.value }))} maxLength={3000} required /></Campo>
      <div style={{ maxWidth: 200 }}><Campo rotulo="Ordem de exibição" ajuda="0 a 999; menor aparece primeiro."><input className="g-input" type="number" min={0} max={999} step={1} value={form.ordem} onChange={e => setForm(f => ({ ...f, ordem: e.target.value }))} /></Campo></div>
    </form>
  </Dialogo>;
}
