import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCheck, Download, FileSpreadsheet, FileWarning, Search, ShieldCheck, XCircle } from 'lucide-react';
import { api, baixar, fmt, qs } from '../api';
import type { Coluna } from '../ui';
import { Alerta, Campo, Chip, Dialogo, ErroCarga, Pagina, Paginacao, Selo, SeletorColunas, Tabela, useAviso, useCarregar, useColunasOcultas, useConfirmar, useFiltros, useSessao } from '../ui';

export interface LinhaInscricao { id: number; protocolo: string; usuario_id: number | null; nome: string; bairro: string | null; vinculo: string | null; vinculo_rotulo: string; elegivel: boolean; turma_id: number; turma: string; turma_codigo: string; local: string; fase_turma: string; situacao: string; situacao_rotulo: string; tom: string; criado_em: string | null; espera_horas: number | null; certificado: string | null; email?: string | null; telefone?: string | null }
type Opcoes = { turmas: { id: number; nome: string; codigo: string }[]; cursos: { id: number; nome: string }[]; bairros: string[]; situacoes: { id: string; rotulo: string }[] };
type Detalhe = { inscricao: LinhaInscricao & { municipio: string | null; local_trabalho?: string | null; elegibilidade: { validada_em: string; por: string; comprovante: string } | null; aceitou_aviso_lgpd: boolean; posicao_fila: number | null; frequencia: { presencas: number; faltas: number; justificadas: number; registradas: number; percentual: number | null } };
  turma: { id: number; nome: string; codigo: string; fase: string; livres: number; vagas: number } | null; transicoes: { para: string; rotulo: string; exige_justificativa: boolean }[];
  historico: { em: string; por: string; de: string; para: string; justificativa?: string; comprovante?: string }[] };

const ROTULO: Record<string, string> = { pendente_validacao: 'Aguardando validação', aguardando_documentacao: 'Aguardando documentação', lista_espera: 'Lista de espera', matriculado: 'Confirmada', concluido: 'Concluída', nao_concluido: 'Não concluída', desistente: 'Evadida', cancelado: 'Cancelada', indeferido: 'Indeferida' };
const ABAS = ['pendente_validacao', 'aguardando_documentacao', 'matriculado', 'lista_espera', 'concluido', 'indeferido', 'cancelado'];
const PADRAO = { situacao: '', turma: '', curso: '', bairro: '', vinculo: '', de: '', ate: '', q: '', atrasadas: '', ordem: '-criado_em', pagina: '1' };

export function DecisaoInscricao({ id, aoMudar, compacto }: { id: number; aoMudar: () => void; compacto?: boolean }) {
  const aviso = useAviso();
  const [versao, setVersao] = useState(0);
  const { dados, erro } = useCarregar(s => api<Detalhe>(`/api/gestao/inscricoes/${id}`, { sinal: s }), [id, versao]);
  const [acao, setAcao] = useState<{ para: string; rotulo: string; exige_justificativa: boolean } | null>(null);
  const [just, setJust] = useState('');
  const [comprovacao, setComprovacao] = useState('');
  const [enviando, setEnviando] = useState(false);
  if (erro) return <ErroCarga erro={erro} />;
  if (!dados) return <p style={{ color: 'var(--g-muted)' }}>Carregando…</p>;
  const i = dados.inscricao;
  const abrir = (t: Detalhe['transicoes'][number]) => { setAcao(t); setJust(''); setComprovacao(i.vinculo === 'trabalhador' ? 'trabalho' : 'residencia'); };
  const enviar = async () => {
    if (!acao) return;
    setEnviando(true);
    try {
      await api(`/api/gestao/inscricoes/${id}/situacao`, { metodo: 'POST', corpo: { para: acao.para, justificativa: just || undefined, comprovacao: acao.para === 'matriculado' ? comprovacao : undefined } });
      aviso.ok(`${i.protocolo}: ${ROTULO[acao.para]}.`); setAcao(null); setVersao(v => v + 1); aoMudar();
    } catch (e) { aviso.erro(e); } finally { setEnviando(false); }
  };
  return <div style={{ display: 'grid', gap: 18 }}>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><Selo tom={i.tom}>{i.situacao_rotulo}</Selo>{i.posicao_fila && <Selo tom="info" semPonto>{i.posicao_fila}º na fila</Selo>}{!i.elegivel && <Selo tom="perigo">Sem vínculo com Vitória</Selo>}</div>
    {!i.elegivel && <Alerta tom="perigo" titulo="Fora da regra do programa">O Qualifica Vix atende somente quem mora ou trabalha em Vitória (ES). A confirmação fica bloqueada até que o vínculo seja registrado no cadastro.</Alerta>}
    <dl className="g-dl">
      <dt>Pessoa</dt><dd>{i.usuario_id ? <Link to={`/cidadaos/${i.usuario_id}`}>{i.nome}</Link> : i.nome}</dd>
      <dt>Vínculo declarado</dt><dd>{i.vinculo_rotulo}{i.municipio ? ` · residência em ${i.municipio}` : ''}{i.local_trabalho ? ` · ${i.local_trabalho}` : ''}</dd>
      {i.email !== undefined && <><dt>Contato</dt><dd>{i.email || '—'}{i.telefone ? ` · ${i.telefone}` : ''}</dd></>}
      <dt>Bairro</dt><dd>{i.bairro || '—'}</dd>
      <dt>Turma</dt><dd>{dados.turma ? <Link to={`/turmas/${dados.turma.id}`}>{dados.turma.codigo} · {dados.turma.nome}</Link> : '—'}{dados.turma && <span style={{ color: 'var(--g-muted)' }}> · {dados.turma.livres} vaga(s) livre(s) de {dados.turma.vagas}</span>}</dd>
      <dt>Recebida pelo chatbot</dt><dd>{fmt.quando(i.criado_em)}{i.espera_horas !== null && ` · aguardando há ${i.espera_horas} h`}</dd>
      <dt>Elegibilidade</dt><dd>{i.elegibilidade ? `Comprovante de ${i.elegibilidade.comprovante === 'residencia' ? 'residência' : 'trabalho'} conferido por ${i.elegibilidade.por} em ${fmt.quando(i.elegibilidade.validada_em)}` : 'Ainda não conferida'}</dd>
      <dt>Aviso de privacidade</dt><dd>{i.aceitou_aviso_lgpd ? 'Aceito na inscrição' : 'Não registrado'}</dd>
      {i.frequencia.registradas > 0 && <><dt>Frequência</dt><dd>{fmt.n(i.frequencia.percentual)}% · {i.frequencia.presencas} presença(s), {i.frequencia.faltas} falta(s), {i.frequencia.justificadas} justificada(s)</dd></>}
      {i.certificado && <><dt>Certificado</dt><dd><Link to={`/certificados?codigo=${i.certificado}`}>{i.certificado}</Link></dd></>}
    </dl>
    {dados.transicoes.length > 0 && <div><div className="g-rotulo" style={{ marginBottom: 8 }}>Decidir</div><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{dados.transicoes.map(t =>
      <button key={t.para} className={`g-btn ${t.para === 'matriculado' ? 'primario' : ['indeferido', 'cancelado', 'desistente'].includes(t.para) ? 'perigo' : ''}`} onClick={() => abrir(t)}>{t.rotulo}</button>)}</div></div>}
    {!compacto && <div><div className="g-rotulo" style={{ marginBottom: 10 }}>Histórico da inscrição</div>
      <ol className="g-tempo">
        {dados.historico.map((h, n) => <li key={n}><time>{fmt.quando(h.em)} · {h.por}</time><p>{ROTULO[h.de] || h.de} → <b>{ROTULO[h.para] || h.para}</b>{h.comprovante && ` (comprovante de ${h.comprovante === 'residencia' ? 'residência' : 'trabalho'})`}</p>{h.justificativa && <div className="just">{h.justificativa}</div>}</li>)}
        <li><time>{fmt.quando(i.criado_em)} · Chatbot</time><p>Inscrição recebida com protocolo <b>{i.protocolo}</b></p></li>
      </ol></div>}
    <Dialogo aberto={Boolean(acao)} aoFechar={() => setAcao(null)} titulo={acao?.rotulo || ''} descricao={`${i.protocolo} · ${i.nome}`}
      rodape={<><button className="g-btn" onClick={() => setAcao(null)}>Voltar</button><button className={`g-btn ${acao && ['indeferido', 'cancelado', 'desistente'].includes(acao.para) ? 'perigo-cheio' : 'primario'}`} disabled={enviando || Boolean(acao?.exige_justificativa && just.trim().length < 5)} onClick={enviar}>{enviando ? 'Salvando…' : acao?.rotulo}</button></>}>
      <div style={{ display: 'grid', gap: 14 }}>
        {acao?.para === 'matriculado' && <><Alerta tom="info">Confirme somente depois de conferir o comprovante. A regra é morar <b>ou</b> trabalhar em Vitória (ES).</Alerta>
          <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 8 }}><legend className="g-rotulo" style={{ marginBottom: 6 }}>Comprovante conferido</legend>
            <label className="g-check"><input type="radio" name="comp" checked={comprovacao === 'residencia'} onChange={() => setComprovacao('residencia')} disabled={i.vinculo === 'trabalhador'} /> Comprovante de residência em Vitória</label>
            <label className="g-check"><input type="radio" name="comp" checked={comprovacao === 'trabalho'} onChange={() => setComprovacao('trabalho')} disabled={i.vinculo === 'morador'} /> Comprovante de trabalho em Vitória</label></fieldset></>}
        <Campo rotulo={acao?.exige_justificativa ? 'Justificativa (obrigatória)' : 'Observação (opcional)'} ajuda="Registrada no histórico da inscrição e na trilha de auditoria."><textarea className="g-textarea" value={just} onChange={e => setJust(e.target.value)} maxLength={1000} autoFocus /></Campo>
      </div>
    </Dialogo>
  </div>;
}

export default function Inscricoes() {
  const { pode } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [params, setParams] = useSearchParams();
  const { valores, definir, limpar, ativos } = useFiltros('inscricoes', PADRAO);
  const [busca, setBusca] = useState(valores.q);
  const [selecao, setSelecao] = useState<Set<string | number>>(new Set());
  const [ocultas, setOcultas] = useColunasOcultas('inscricoes', ['local']);
  const [versao, setVersao] = useState(0);
  const filtros = { situacao: valores.situacao, turma: valores.turma, curso: valores.curso, bairro: valores.bairro, vinculo: valores.vinculo, de: valores.de, ate: valores.ate, q: valores.q, atrasadas: valores.atrasadas };
  useEffect(() => { const t = setTimeout(() => { if (busca !== valores.q) definir({ q: busca }); }, 300); return () => clearTimeout(t); }, [busca]); // eslint-disable-line react-hooks/exhaustive-deps
  const { dados, erro, carregando, recarregar } = useCarregar(s => api<{ total: number; pagina: number; por_pagina: number; linhas: LinhaInscricao[] }>(`/api/gestao/inscricoes${qs({ ...filtros, ordem: valores.ordem, pagina: valores.pagina })}`, { sinal: s }), [JSON.stringify(valores), versao]);
  const contagem = useCarregar(s => api<{ contagem: Record<string, number>; total: number }>(`/api/gestao/inscricoes${qs({ ...filtros, situacao: '', por_pagina: 10 })}`, { sinal: s }), [JSON.stringify({ ...filtros, situacao: '' }), versao]);
  const opcoes = useCarregar(s => api<Opcoes>('/api/gestao/opcoes', { sinal: s }), []);
  const aberta = params.get('id');
  const fechar = () => { const p = new URLSearchParams(params); p.delete('id'); setParams(p, { replace: true }); };
  const atualizar = () => { setVersao(v => v + 1); };
  const linhas = dados?.linhas || [];
  const selecionadas = linhas.filter(l => selecao.has(l.id));

  async function lote(para: string, rotulo: string, exige: boolean) {
    const ids = [...selecao].map(Number);
    let justificativa: string | false = 'ok';
    if (exige || para !== 'matriculado') justificativa = await confirmar({ titulo: `${rotulo}: ${ids.length} inscrição(ões)`, texto: 'Inscrições que não podem receber esta decisão são relatadas e permanecem como estão.', botao: rotulo, perigo: exige, justificativa: { rotulo: exige ? 'Justificativa (obrigatória)' : 'Observação', minimo: exige ? 5 : 0 } });
    else justificativa = await confirmar({ titulo: `Confirmar ${ids.length} inscrição(ões)`, texto: 'Declaro que conferi o comprovante de residência (moradores) ou de trabalho (trabalhadores) em Vitória de cada pessoa selecionada.', botao: 'Confirmar inscrições' });
    if (!justificativa) return;
    try {
      const grupos = para === 'matriculado' ? [['residencia', selecionadas.filter(l => l.vinculo === 'morador').map(l => l.id)], ['trabalho', selecionadas.filter(l => l.vinculo === 'trabalhador').map(l => l.id)]] as const : [[undefined, ids]] as const;
      let sucesso = 0; const falhas: string[] = [];
      for (const [comprovacao, lista] of grupos) {
        if (!lista.length) continue;
        const r = await api<{ sucesso: number; resultados: { id: number; ok: boolean; erro?: string }[] }>('/api/gestao/inscricoes/lote', { metodo: 'POST', corpo: { ids: lista, para, justificativa: justificativa === 'ok' ? undefined : justificativa, comprovacao } });
        sucesso += r.sucesso; falhas.push(...r.resultados.filter(x => !x.ok).map(x => `QV-${String(x.id).padStart(6, '0')}: ${x.erro}`));
      }
      const semVinculo = para === 'matriculado' ? selecionadas.filter(l => !l.vinculo).length : 0;
      if (falhas.length || semVinculo) aviso.erro(`${sucesso} atualizada(s). ${falhas.length + semVinculo} não mudaram: ${falhas.slice(0, 2).join('; ')}${semVinculo ? ' Sem vínculo registrado não pode ser confirmada.' : ''}`);
      else aviso.ok(`${sucesso} inscrição(ões) atualizadas.`);
      setSelecao(new Set()); atualizar();
    } catch (e) { aviso.erro(e); }
  }

  const colunas: Coluna<LinhaInscricao>[] = [
    { chave: 'protocolo', titulo: 'Protocolo', ordenavel: true, render: l => <span className="g-num" style={{ fontWeight: 600 }}>{l.protocolo}</span> },
    { chave: 'nome', titulo: 'Pessoa', ordenavel: true, render: l => <><span className="principal">{l.nome}</span><span className="sub">{l.bairro || 'Bairro não informado'}</span></> },
    { chave: 'email', titulo: 'Contato', opcional: true, render: l => l.email === undefined ? <span style={{ color: 'var(--g-faint)' }}>restrito</span> : <span className="sub" style={{ fontSize: 12.5 }}>{l.email || '—'}</span> },
    { chave: 'turma', titulo: 'Turma', ordenavel: true, render: l => <><span>{l.turma}</span><span className="sub">{l.turma_codigo}</span></> },
    { chave: 'local', titulo: 'Unidade', opcional: true, render: l => <span style={{ fontSize: 12.5 }}>{l.local}</span> },
    { chave: 'vinculo', titulo: 'Vínculo', opcional: true, render: l => <Selo tom={l.elegivel ? 'neutro' : 'perigo'} semPonto>{l.vinculo === 'morador' ? 'Mora' : l.vinculo === 'trabalhador' ? 'Trabalha' : 'Sem vínculo'}</Selo> },
    { chave: 'situacao_rotulo', titulo: 'Situação', ordenavel: true, render: l => <Selo tom={l.tom}>{l.situacao_rotulo}</Selo> },
    { chave: 'criado_em', titulo: 'Recebida', ordenavel: true, render: l => <><span className="g-num">{fmt.data(l.criado_em || '')}</span>{l.espera_horas !== null && l.espera_horas > 48 && <span className="sub" style={{ color: 'var(--g-danger)' }}>há {Math.floor(l.espera_horas / 24)} dias</span>}</> },
  ];
  const chips: [string, string][] = ativos.filter(k => k !== 'situacao').map(k => [k, k === 'turma' ? opcoes.dados?.turmas.find(t => String(t.id) === valores.turma)?.codigo || valores.turma : k === 'curso' ? opcoes.dados?.cursos.find(c => String(c.id) === valores.curso)?.nome || valores.curso : k === 'atrasadas' ? 'Fora do prazo de validação' : k === 'vinculo' ? (valores.vinculo === 'morador' ? 'Mora em Vitória' : 'Trabalha em Vitória') : k === 'de' ? `Desde ${fmt.data(valores.de)}` : k === 'ate' ? `Até ${fmt.data(valores.ate)}` : k === 'q' ? `“${valores.q}”` : valores[k as keyof typeof valores]]);
  const exportar = (f: 'csv' | 'xlsx') => baixar(`/api/gestao/inscricoes.${f}${qs(filtros)}`).then(() => aviso.ok('Exportação gerada e registrada na auditoria.')).catch(aviso.erro);

  return <Pagina titulo="Inscrições" subtitulo="Todas as inscrições recebidas pelo chatbot, o único canal de inscrição do cidadão. Valide o vínculo com Vitória, decida com justificativa e acompanhe a fila."
    acoes={<><button className="g-btn" onClick={() => exportar('csv')}><Download /> CSV</button><button className="g-btn" onClick={() => exportar('xlsx')}><FileSpreadsheet /> Excel</button></>}>
    <div className="g-abas" role="tablist" aria-label="Situação">
      <button role="tab" aria-selected={!valores.situacao} onClick={() => definir({ situacao: '' })}>Todas<span className="g-nav-cont">{fmt.n(contagem.dados?.total)}</span></button>
      {ABAS.map(s => <button key={s} role="tab" aria-selected={valores.situacao === s} onClick={() => definir({ situacao: s })}>{ROTULO[s]}<span className="g-nav-cont">{fmt.n(contagem.dados?.contagem[s] || 0)}</span></button>)}
    </div>
    <div className="g-filtros">
      <div className="g-busca"><Search aria-hidden /><input className="g-input" placeholder="Nome, protocolo ou e-mail" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar inscrições" /></div>
      <select className="g-select" value={valores.curso} onChange={e => definir({ curso: e.target.value, turma: '' })} aria-label="Curso"><option value="">Todos os cursos</option>{opcoes.dados?.cursos.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
      <select className="g-select" value={valores.turma} onChange={e => definir({ turma: e.target.value })} aria-label="Turma"><option value="">Todas as turmas</option>{opcoes.dados?.turmas.map(t => <option key={t.id} value={t.id}>{t.codigo} · {t.nome}</option>)}</select>
      <select className="g-select" value={valores.bairro} onChange={e => definir({ bairro: e.target.value })} aria-label="Bairro"><option value="">Todos os bairros</option>{opcoes.dados?.bairros.map(b => <option key={b}>{b}</option>)}</select>
      <select className="g-select" value={valores.vinculo} onChange={e => definir({ vinculo: e.target.value })} aria-label="Vínculo"><option value="">Mora ou trabalha</option><option value="morador">Mora em Vitória</option><option value="trabalhador">Trabalha em Vitória</option></select>
      <input type="date" className="g-input" value={valores.de} onChange={e => definir({ de: e.target.value })} aria-label="Recebidas desde" />
      <input type="date" className="g-input" value={valores.ate} onChange={e => definir({ ate: e.target.value })} aria-label="Recebidas até" />
      <label className="g-check" style={{ fontSize: 13 }}><input type="checkbox" checked={valores.atrasadas === '1'} onChange={e => definir({ atrasadas: e.target.checked ? '1' : '' })} /> Fora do prazo</label>
      <SeletorColunas colunas={colunas} ocultas={ocultas} aoMudar={setOcultas} />
    </div>
    {chips.length > 0 && <div className="g-chips">{chips.map(([k, r]) => <Chip key={k} aoRemover={() => { definir({ [k]: '' }); if (k === 'q') setBusca(''); }}>{r}</Chip>)}<button className="g-btn fantasma peq" onClick={() => { limpar(); setBusca(''); }}>Limpar filtros</button></div>}
    {erro ? <ErroCarga erro={erro} tentar={recarregar} /> :
      <Tabela<LinhaInscricao> rotulo="Inscrições" colunas={colunas} ocultas={ocultas} linhas={linhas} chave={l => l.id} carregando={carregando}
        selecao={pode('inscricoes.decidir') ? selecao : undefined} aoSelecionar={setSelecao}
        ordem={valores.ordem} aoOrdenar={o => definir({ ordem: o })} aoClicar={l => { const p = new URLSearchParams(params); p.set('id', String(l.id)); setParams(p, { replace: true }); }}
        rodape={dados && <Paginacao pagina={dados.pagina} total={dados.total} porPagina={dados.por_pagina} aoMudar={p => definir({ pagina: String(p) }, { manterPagina: true })} />} />}
    {selecao.size > 0 && <div className="g-lote" role="region" aria-label="Ações em lote">
      <b>{selecao.size} selecionada(s)</b>
      <button className="g-btn primario" onClick={() => lote('matriculado', 'Confirmar', false)}><ShieldCheck /> Confirmar</button>
      <button className="g-btn" onClick={() => lote('aguardando_documentacao', 'Solicitar documentação', false)}><FileWarning /> Pedir documentação</button>
      <button className="g-btn" onClick={() => lote('indeferido', 'Indeferir', true)}><XCircle /> Indeferir</button>
      <button className="g-btn" onClick={() => lote('cancelado', 'Cancelar', true)}><CheckCheck /> Cancelar</button>
      <button className="g-btn fantasma" style={{ color: '#fff' }} onClick={() => setSelecao(new Set())}>Limpar</button>
    </div>}
    <Dialogo gaveta aberto={Boolean(aberta)} aoFechar={fechar} titulo={aberta ? `Inscrição QV-${aberta.padStart(6, '0')}` : ''} descricao="Recebida pelo chatbot">
      {aberta && <DecisaoInscricao id={Number(aberta)} aoMudar={atualizar} />}
    </Dialogo>
  </Pagina>;
}
