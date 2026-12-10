// Ficha do cidadão: vínculo com Vitória, trajetória no programa, certificados, pendências e histórico auditado.
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Award, Pencil } from 'lucide-react';
import { api, ErroApi, fmt } from '../api';
import { Alerta, Campo, Dialogo, ErroCarga, EsqueletoPagina, Kpi, Pagina, Selo, Vazio, useAviso, useCarregar } from '../ui';

type Cidadao = {
  id: number; nome: string; bairro: string | null; municipio: string | null; uf: string; vinculo: string | null; vinculo_rotulo: string; elegivel: boolean;
  local_trabalho: string | null; genero: string | null; escolaridade: string | null; faixa_etaria: string; criado_em: string | null; demonstrativo: boolean; observacoes: string;
  email?: string | null; telefone?: string | null; cpf?: string | null; data_nascimento?: string | null;
};
type Historico = { em: string; por: string; de: string; para: string; justificativa?: string; comprovante?: string };
type Inscricao = {
  id: number; protocolo: string; turma_id: number; turma?: string; turma_codigo?: string; local?: string; situacao: string; situacao_rotulo: string; tom: string; criado_em: string | null; certificado: string | null;
  frequencia: { presencas: number; faltas: number; justificadas: number; registradas: number; percentual: number | null }; historico: Historico[];
};
type Certificado = { codigo: string; curso: string; emitido_em: string | null; status: string };
type Auditoria = { id?: string | number; em: string; ator: { id: number | null; nome: string; perfil: string }; acao: string; resumo: string; justificativa?: string; alteracoes?: Record<string, [unknown, unknown]> };
type Ficha = { cidadao: Cidadao; inscricoes: Inscricao[]; certificados: Certificado[]; pendencias: string[]; historico: Auditoria[]; pode_editar: boolean };

const SITUACOES: Record<string, string> = { pendente_validacao: 'Aguardando validação', aguardando_documentacao: 'Aguardando documentação', lista_espera: 'Lista de espera', matriculado: 'Confirmada', concluido: 'Concluída', nao_concluido: 'Não concluída', desistente: 'Evadida', cancelado: 'Cancelada', indeferido: 'Indeferida' };
const CAMPOS: Record<string, string> = { nome: 'Nome', email: 'E-mail', telefone: 'Telefone', bairro: 'Bairro', vinculo: 'Vínculo', local_trabalho: 'Local de trabalho', observacoes: 'Observações', municipio: 'Município', mora_vitoria: 'Mora em Vitória', trabalha_vitoria: 'Trabalha em Vitória', status: 'Situação' };
const valor = (v: unknown) => v === null || v === undefined || v === '' ? '—' : typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : typeof v === 'object' ? JSON.stringify(v) : SITUACOES[String(v)] || String(v);

export default function CidadaoFicha() {
  const { id } = useParams();
  const dados = useCarregar(sinal => api<Ficha>(`/api/gestao/cidadaos/${id}`, { sinal }), [id]);
  const [editar, setEditar] = useState(false);

  if (dados.erro && !dados.dados) {
    const naoExiste = dados.erro instanceof ErroApi && dados.erro.status === 404;
    return <Pagina titulo="Ficha do cidadão" migalhas={[{ rotulo: 'Cidadãos', href: '/admin/cidadaos' }, { rotulo: 'Ficha' }]}>
      {naoExiste ? <div className="g-card"><Vazio titulo="Cadastro não encontrado" texto="O cadastro não existe ou não está no escopo do seu perfil." acao={<Link className="g-btn" to="/cidadaos"><ArrowLeft aria-hidden /> Voltar para Cidadãos</Link>} /></div>
        : <ErroCarga erro={dados.erro} tentar={dados.recarregar} />}
    </Pagina>;
  }
  if (!dados.dados) return <><Pagina titulo="Carregando ficha…" migalhas={[{ rotulo: 'Cidadãos', href: '/admin/cidadaos' }, { rotulo: 'Ficha' }]} /><EsqueletoPagina /></>;

  const { cidadao: c, inscricoes, certificados, pendencias, historico, pode_editar } = dados.dados;
  const temPii = 'email' in c || 'telefone' in c;
  const cursando = inscricoes.filter(i => i.situacao === 'matriculado').length;
  const concluidos = inscricoes.filter(i => i.situacao === 'concluido').length;
  const validos = certificados.filter(x => x.status === 'valido').length;

  return <Pagina titulo={c.nome}
    sobretitulo={<><span className="g-avatar" aria-hidden style={{ width: 24, height: 24, fontSize: 10 }}>{fmt.iniciais(c.nome)}</span>Ficha do cidadão · cadastro #{c.id}</>}
    subtitulo={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <Selo tom={c.elegivel ? 'sucesso' : 'perigo'}>{c.elegivel ? c.vinculo_rotulo : 'Sem vínculo com Vitória'}</Selo>
      {c.demonstrativo && <Selo tom="ouro">Dado fictício</Selo>}
      <span>{[c.bairro, [c.municipio, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ') || 'Endereço não informado'}</span>
    </span>}
    migalhas={[{ rotulo: 'Cidadãos', href: '/admin/cidadaos' }, { rotulo: c.nome }]}
    acoes={pode_editar && <button className="g-btn" onClick={() => setEditar(true)}><Pencil aria-hidden /> Corrigir cadastro</button>}>

    {!c.elegivel && <div style={{ marginBottom: 16 }}><Alerta tom="perigo" titulo="Sem vínculo com Vitória registrado">
      O Qualifica Vix atende somente quem mora ou trabalha no município de Vitória (ES). Nenhuma inscrição desta pessoa pode ser confirmada enquanto o vínculo não for registrado e comprovado.{pode_editar && ' Se a pessoa informou o vínculo, registre-o em “Corrigir cadastro”.'}
    </Alerta></div>}

    <div className="g-kpis" style={{ marginBottom: 18 }}>
      <Kpi rotulo="Inscrições" valor={fmt.n(inscricoes.length)} />
      <Kpi rotulo="Cursando agora" valor={fmt.n(cursando)} />
      <Kpi rotulo="Cursos concluídos" valor={fmt.n(concluidos)} />
      <Kpi rotulo="Certificados válidos" valor={fmt.n(validos)} />
    </div>

    <div className="g-grade k12" style={{ alignItems: 'start' }}>
      <div className="g-grade">
        <section className="g-card" aria-labelledby="dados">
          <div className="g-card-cab"><h2 id="dados">Dados cadastrais</h2></div>
          <div className="g-card-corpo">
            <dl className="g-dl">
              <dt>Vínculo</dt><dd>{c.vinculo_rotulo}</dd>
              <dt>Bairro</dt><dd>{c.bairro || '—'}</dd>
              <dt>Município</dt><dd>{c.municipio ? `${c.municipio}/${c.uf}` : '—'}</dd>
              {(c.vinculo === 'trabalhador' || c.local_trabalho) && <><dt>Local de trabalho</dt><dd>{c.local_trabalho || '—'}</dd></>}
              {'email' in c && <><dt>E-mail</dt><dd style={{ overflowWrap: 'anywhere' }}>{c.email || '—'}</dd></>}
              {'telefone' in c && <><dt>Telefone</dt><dd>{c.telefone || '—'}</dd></>}
              {'cpf' in c && <><dt>CPF</dt><dd className="g-num">{c.cpf || '—'}</dd></>}
              {'data_nascimento' in c && <><dt>Nascimento</dt><dd>{c.data_nascimento ? (/^\d{4}-/.test(c.data_nascimento) ? fmt.data(c.data_nascimento) : c.data_nascimento) : '—'}</dd></>}
              <dt>Faixa etária</dt><dd>{c.faixa_etaria}</dd>
              <dt>Gênero</dt><dd>{c.genero || '—'}</dd>
              <dt>Escolaridade</dt><dd>{c.escolaridade || '—'}</dd>
              <dt>Cadastro</dt><dd>{fmt.data(c.criado_em)}</dd>
              {c.observacoes && <><dt>Observações</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{c.observacoes}</dd></>}
            </dl>
            {!temPii && <p style={{ margin: '14px 0 0', fontSize: 12.5, color: 'var(--g-muted)' }}>Dados de contato e documentos não aparecem para o seu perfil de acesso.</p>}
          </div>
        </section>

        <section className="g-card" aria-labelledby="pend">
          <div className="g-card-cab"><h2 id="pend">Pendências</h2>{!!pendencias.length && <Selo tom="aviso">{pendencias.length}</Selo>}</div>
          <div className="g-card-corpo">{pendencias.length
            ? <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>{pendencias.map(p => <li key={p}>{p}</li>)}</ul>
            : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Nenhuma inscrição aguardando validação ou documentação.</p>}
            {!!pendencias.length && <Link to="/inscricoes?situacao=pendente_validacao" style={{ display: 'inline-block', marginTop: 10, fontSize: 13 }}>Abrir inscrições para validar</Link>}
          </div>
        </section>

        <section className="g-card" aria-labelledby="cert">
          <div className="g-card-cab"><h2 id="cert">Certificados</h2></div>
          <div className="g-card-corpo">{certificados.length
            ? <ul className="g-lista">{certificados.map(x => <li key={x.codigo} style={{ padding: '9px 0', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <Award size={16} aria-hidden style={{ marginTop: 2, color: 'var(--g-gold)', flex: 'none' }} />
              <div style={{ minWidth: 0, flex: 1 }}><Link to={`/certificados?codigo=${encodeURIComponent(x.codigo)}`} className="g-num" style={{ fontWeight: 600 }}>{x.codigo}</Link>
                <div style={{ fontSize: 12.5, color: 'var(--g-muted)' }}>{x.curso} · emitido em {fmt.data(x.emitido_em)}</div></div>
              <Selo tom={x.status === 'valido' ? 'sucesso' : 'perigo'}>{x.status === 'valido' ? 'Válido' : 'Revogado'}</Selo>
            </li>)}</ul>
            : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Nenhum certificado emitido.</p>}</div>
        </section>
      </div>

      <div className="g-grade">
        <section className="g-card" aria-labelledby="traj">
          <div className="g-card-cab"><div><h2 id="traj">Trajetória no programa</h2><p>Inscrições da mais recente para a mais antiga.</p></div></div>
          <div className="g-card-corpo">{inscricoes.length ? <ol className="g-tempo">{inscricoes.map(i => {
            const f = i.frequencia;
            return <li key={i.id}>
              <time dateTime={i.criado_em || undefined}>{fmt.quando(i.criado_em)} · {i.protocolo}</time>
              <p style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Link to={`/turmas/${i.turma_id}`} style={{ fontWeight: 600 }}>{i.turma || `Turma ${i.turma_id}`}</Link>{i.turma_codigo && <span className="g-tag">{i.turma_codigo}</span>}<Selo tom={i.tom}>{i.situacao_rotulo}</Selo>
              </p>
              <p style={{ fontSize: 12.5, color: 'var(--g-muted)' }}>
                {f.registradas ? <>Frequência <b className="g-num" style={{ color: 'var(--g-text)' }}>{f.percentual?.toLocaleString('pt-BR')}%</b> ({f.presencas} presença(s), {f.faltas} falta(s){f.justificadas ? `, ${f.justificadas} justificada(s)` : ''})</> : 'Sem chamada registrada'}
                {i.local && <> · {i.local}</>}{i.certificado && <> · certificado {i.certificado}</>}
              </p>
              {!!i.historico.length && <details style={{ marginTop: 6 }}>
                <summary style={{ cursor: 'pointer', fontSize: 12.5, color: 'var(--g-blue)' }}>Movimentações da inscrição ({i.historico.length})</summary>
                <ul style={{ margin: '6px 0 0', paddingLeft: 16, fontSize: 12.5, display: 'grid', gap: 4 }}>{i.historico.slice().reverse().map((h, k) => <li key={k}>
                  {fmt.quando(h.em)} · {h.por}: {SITUACOES[h.de] || h.de} → {SITUACOES[h.para] || h.para}{h.comprovante && ` (comprovante de ${h.comprovante === 'residencia' ? 'residência' : 'trabalho'})`}
                  {h.justificativa && <div className="just" style={{ color: 'var(--g-text-2)', background: 'var(--g-sunken)', borderRadius: 8, padding: '4px 8px', marginTop: 3 }}>{h.justificativa}</div>}
                </li>)}</ul>
              </details>}
            </li>;
          })}</ol> : <Vazio titulo="Nenhuma inscrição" texto="Esta pessoa tem cadastro, mas ainda não se inscreveu em nenhuma turma pelo chatbot." />}</div>
        </section>

        <section className="g-card" aria-labelledby="hist">
          <div className="g-card-cab"><div><h2 id="hist">Histórico administrativo</h2><p>Ações da equipe sobre o cadastro e as inscrições, registradas na trilha de auditoria.</p></div></div>
          <div className="g-card-corpo">{historico.length ? <ol className="g-tempo">{historico.map((a, k) => <li key={a.id ?? k}>
            <time dateTime={a.em}>{fmt.quando(a.em)} · {a.ator?.nome || 'Sistema'}</time>
            <p>{a.resumo}</p>
            {a.alteracoes && <ul style={{ margin: '4px 0 0', paddingLeft: 16, fontSize: 12.5, color: 'var(--g-text-2)' }}>{Object.entries(a.alteracoes).map(([campo, [antes, depois]]) =>
              <li key={campo}><b>{CAMPOS[campo] || campo.replace(/_/g, ' ')}</b>: {valor(antes)} → {valor(depois)}</li>)}</ul>}
            {a.justificativa && <div className="just">{a.justificativa}</div>}
          </li>)}</ol> : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Nenhuma ação administrativa registrada.</p>}</div>
        </section>
      </div>
    </div>

    {pode_editar && <Corrigir aberto={editar} cidadao={c} aoFechar={() => setEditar(false)} aoSalvar={() => { setEditar(false); dados.recarregar(); }} />}
  </Pagina>;
}

type Form = { nome: string; email: string; telefone: string; bairro: string; vinculo: string; local_trabalho: string; observacoes: string };
function Corrigir({ aberto, cidadao: c, aoFechar, aoSalvar }: { aberto: boolean; cidadao: Cidadao; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const inicial = useMemo<Form>(() => ({ nome: c.nome, email: c.email || '', telefone: c.telefone || '', bairro: c.bairro || '', vinculo: c.vinculo || '', local_trabalho: c.local_trabalho || '', observacoes: c.observacoes || '' }), [c]);
  const [form, setForm] = useState<Form>(inicial);
  const [justificativa, setJustificativa] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [abertoAntes, setAbertoAntes] = useState(false);
  if (aberto !== abertoAntes) { setAbertoAntes(aberto); if (aberto) { setForm(inicial); setJustificativa(''); setErro(''); } }

  const editaveis = (Object.keys(form) as (keyof Form)[]).filter(k => (k !== 'email' && k !== 'telefone') || k in c);
  const mudancas = Object.fromEntries(editaveis.filter(k => form[k].trim() !== inicial[k].trim()).map(k => [k, form[k].trim()]));
  const n = Object.keys(mudancas).length;
  const def = (k: keyof Form) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!n) { setErro('Nenhum campo foi alterado.'); return; }
    if (mudancas.nome !== undefined && mudancas.nome.length < 3) { setErro('Informe o nome completo.'); return; }
    if (justificativa.trim().length < 5) { setErro('Informe o motivo da correção (mínimo de 5 caracteres).'); return; }
    setErro(''); setEnviando(true);
    try {
      await api(`/api/gestao/cidadaos/${c.id}`, { metodo: 'PATCH', corpo: { ...mudancas, justificativa: justificativa.trim() } });
      aviso.ok(`Cadastro de ${form.nome.trim() || c.nome} corrigido. A alteração foi registrada na auditoria.`);
      aoSalvar();
    } catch (err) { setErro((err as Error).message); } finally { setEnviando(false); }
  }

  return <Dialogo aberto={aberto} aoFechar={aoFechar} titulo="Corrigir cadastro" largo
    descricao="Somente os campos alterados são enviados. Inscrições em aberto passam a refletir o cadastro corrigido."
    rodape={<><span style={{ marginRight: 'auto', alignSelf: 'center', fontSize: 12.5, color: 'var(--g-muted)' }}>{n ? `${n} campo(s) alterado(s)` : 'Nenhuma alteração'}</span>
      <button className="g-btn" onClick={aoFechar} type="button">Cancelar</button>
      <button className="g-btn primario" type="submit" form="form-corrigir" disabled={enviando || !n || justificativa.trim().length < 5}>{enviando ? <><span className="g-spin" aria-hidden /> Salvando…</> : 'Salvar correção'}</button></>}>
    <form id="form-corrigir" onSubmit={enviar} style={{ display: 'grid', gap: 16 }}>
      {erro && <Alerta tom="perigo">{erro}</Alerta>}
      <div className="g-form-grade">
        <div className="inteiro"><Campo rotulo="Nome completo"><input className="g-input" value={form.nome} onChange={def('nome')} maxLength={120} required /></Campo></div>
        {'email' in c && <Campo rotulo="E-mail"><input className="g-input" type="email" value={form.email} onChange={def('email')} maxLength={254} /></Campo>}
        {'telefone' in c && <Campo rotulo="Telefone"><input className="g-input" type="tel" value={form.telefone} onChange={def('telefone')} maxLength={20} /></Campo>}
        <Campo rotulo="Bairro"><input className="g-input" value={form.bairro} onChange={def('bairro')} maxLength={80} /></Campo>
        <Campo rotulo="Vínculo com Vitória" ajuda="O programa atende somente quem mora ou trabalha em Vitória.">
          <select className="g-select" value={form.vinculo} onChange={def('vinculo')}>
            {!inicial.vinculo && <option value="" disabled>Não informado</option>}
            <option value="morador">Mora em Vitória</option><option value="trabalhador">Trabalha em Vitória</option>
          </select></Campo>
        {(form.vinculo === 'trabalhador' || inicial.local_trabalho) && <div className="inteiro"><Campo rotulo="Local de trabalho em Vitória"><input className="g-input" value={form.local_trabalho} onChange={def('local_trabalho')} maxLength={160} /></Campo></div>}
        <div className="inteiro"><Campo rotulo="Observações internas"><textarea className="g-textarea" value={form.observacoes} onChange={def('observacoes')} maxLength={1000} /></Campo></div>
      </div>
      {mudancas.vinculo !== undefined && <Alerta tom="aviso">Registrar o vínculo não confirma inscrições: o comprovante de residência ou de trabalho continua sendo conferido na validação de cada inscrição.</Alerta>}
      <Campo rotulo="Motivo da correção (obrigatório)" ajuda="Fica registrado na trilha de auditoria com os valores anteriores.">
        <textarea className="g-textarea" value={justificativa} onChange={e => setJustificativa(e.target.value)} maxLength={500} placeholder="Ex.: cidadão informou por telefone a grafia correta do nome." required />
      </Campo>
    </form>
  </Dialogo>;
}
