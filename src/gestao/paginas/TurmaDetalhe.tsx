import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Award, CalendarClock, ClipboardList, Copy, Eye, EyeOff, FileText, Pencil, Printer, UserPlus, XOctagon } from 'lucide-react';
import { api, baixar, fmt } from '../api';
import { Abas, Alerta, Campo, Dialogo, ErroCarga, EsqueletoPagina, Kpi, Pagina, Selo, Tabela, Vazio, useAviso, useCarregar, useConfirmar, useSessao } from '../ui';
import type { LinhaInscricao } from './Inscricoes';
import { DecisaoInscricao } from './Inscricoes';
import type { Turma } from './Turmas';
import { FASES, hojeVix } from './VisaoGeral';

type Participante = LinhaInscricao & { frequencia: { presencas: number; faltas: number; justificadas: number; registradas: number; percentual: number | null }; risco: string | null; posicao_fila: number | null };
type Detalhe = { turma: Turma & { observacoes: string; data_publicacao: string | null }; curso: { id: number; nome: string; carga_horaria: number; frequencia_minima: number; descricao: string; ementa: string; pre_requisitos: string } | null;
  participantes: Participante[]; aulas: { data: string; registrada: boolean; realizada: boolean }[]; historico: { id: number; em: string; ator: { nome: string }; acao: string; resumo: string; justificativa?: string }[] };
type Aba = 'participantes' | 'espera' | 'frequencia' | 'certificados' | 'historico' | 'dados';
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function TurmaDetalhe() {
  const { id } = useParams();
  const { pode } = useSessao();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const aba = (params.get('aba') as Aba) || 'participantes';
  const [versao, setVersao] = useState(0);
  const [inscricao, setInscricao] = useState<number | null>(null);
  const [duplicar, setDuplicar] = useState<string | null>(null);
  const [reagendar, setReagendar] = useState<Record<string, string> | null>(null);
  const [selecao, setSelecao] = useState<Set<string | number>>(new Set());
  const { dados, erro, recarregar } = useCarregar(s => api<Detalhe>(`/api/gestao/turmas/${id}`, { sinal: s }), [id, versao]);
  const atualizar = () => setVersao(v => v + 1);
  if (erro) return <Pagina titulo="Turma" migalhas={[{ rotulo: 'Turmas', href: '/admin/turmas' }, { rotulo: 'Turma' }]}><ErroCarga erro={erro} tentar={recarregar} /></Pagina>;
  if (!dados) return <EsqueletoPagina />;
  const t = dados.turma;
  const mudarAba = (a: Aba) => { const p = new URLSearchParams(params); p.set('aba', a); setParams(p, { replace: true }); };
  const executar = async (rotulo: string, fn: () => Promise<unknown>, ok: string) => { try { await fn(); aviso.ok(ok); atualizar(); } catch (e) { aviso.erro(e); } void rotulo; };
  const publicacao = async (acao: string, rotulo: string, texto: string) => {
    if (!(await confirmar({ titulo: rotulo, texto, botao: rotulo }))) return;
    await executar(rotulo, () => api(`/api/gestao/turmas/${t.id}/publicacao`, { metodo: 'POST', corpo: { acao } }), `${rotulo}: concluído.`);
  };
  const cancelar = async () => {
    const motivo = await confirmar({ titulo: `Cancelar a turma ${t.codigo}`, texto: `As ${t.ocupadas + t.lista_espera} inscrições ativas e em fila serão canceladas com este motivo e a turma sai do chatbot. A ação fica registrada e não pode ser desfeita.`, botao: 'Cancelar turma', perigo: true, justificativa: { rotulo: 'Motivo do cancelamento', minimo: 10 } });
    if (motivo) await executar('Cancelar', () => api(`/api/gestao/turmas/${t.id}/cancelar`, { metodo: 'POST', corpo: { motivo } }), 'Turma cancelada.');
  };
  const promover = async () => {
    if (!(await confirmar({ titulo: 'Promover da lista de espera', texto: `Até ${Math.min(t.livres, t.lista_espera)} pessoa(s), na ordem de chegada, passam para "Aguardando validação" e ocupam as vagas livres.`, botao: 'Promover' }))) return;
    await executar('Promover', () => api(`/api/gestao/turmas/${t.id}/promover`, { metodo: 'POST', corpo: {} }), 'Fila atualizada.');
  };
  const encerrar = async () => {
    const corpo: { confirmar?: boolean } = {};
    if (!(await confirmar({ titulo: 'Encerrar turma', texto: `Cada aluno confirmado recebe "Concluída" se a frequência registrada for de pelo menos ${t.frequencia_minima}% ou "Não concluída" caso contrário.`, botao: 'Encerrar turma' }))) return;
    try { const r = await api<{ concluido: number; nao_concluido: number }>(`/api/gestao/turmas/${t.id}/encerrar`, { metodo: 'POST', corpo }); aviso.ok(`Turma encerrada: ${r.concluido} concluinte(s), ${r.nao_concluido} sem frequência mínima.`); atualizar(); }
    catch (e) {
      const err = e as { code?: string; message: string };
      if (err.code === 'sem_chamada' && await confirmar({ titulo: 'Há aulas sem chamada', texto: err.message, botao: 'Encerrar assim mesmo', perigo: true })) {
        try { const r = await api<{ concluido: number; nao_concluido: number }>(`/api/gestao/turmas/${t.id}/encerrar`, { metodo: 'POST', corpo: { confirmar: true } }); aviso.ok(`Turma encerrada: ${r.concluido} concluinte(s), ${r.nao_concluido} sem frequência mínima.`); atualizar(); } catch (e2) { aviso.erro(e2); }
      } else if (err.code !== 'sem_chamada') aviso.erro(e);
    }
  };
  const emitir = async (ids: number[]) => {
    try { const r = await api<{ emitidos: string[]; recusados: { id: number; erro: string }[] }>('/api/gestao/certificados', { metodo: 'POST', corpo: { inscricao_ids: ids } }); aviso.ok(`${r.emitidos.length} certificado(s) emitido(s).${r.recusados.length ? ` ${r.recusados.length} recusado(s).` : ''}`); setSelecao(new Set()); atualizar(); } catch (e) { aviso.erro(e); }
  };
  const confirmados = dados.participantes.filter(p => ['matriculado', 'concluido', 'nao_concluido', 'desistente'].includes(p.situacao));
  const fila = dados.participantes.filter(p => p.situacao === 'lista_espera').sort((a, b) => (a.posicao_fila || 0) - (b.posicao_fila || 0));
  const outros = dados.participantes.filter(p => !confirmados.includes(p) && !fila.includes(p));
  const aptos = dados.participantes.filter(p => p.situacao === 'concluido' && !p.certificado);
  const editavel = pode('cursos.editar') && !['cancelada', 'arquivada'].includes(t.fase);
  const hoje = hojeVix();
  const proximaAula = dados.aulas.find(a => a.data >= hoje);
  return <Pagina titulo={t.nome} sobretitulo={<><span className="g-num">{t.codigo}</span><Selo tom={FASES[t.fase]?.[1]}>{FASES[t.fase]?.[0]}</Selo>{t.publicado && t.status !== 'cancelado' ? <Selo tom={t.aceita_inscricoes ? 'sucesso' : 'neutro'} semPonto>No site: {t.situacao_rotulo}</Selo> : <Selo tom="aviso" semPonto>Fora do site</Selo>}</>}
    subtitulo={<>{t.local} · {t.dias_rotulo}, {t.horario_inicio}–{t.horario_termino} · {fmt.data(t.data_inicio)} a {fmt.data(t.data_termino)} · {t.instrutor ? `Instrutor(a) ${t.instrutor}` : 'sem instrutor definido'}</>}
    migalhas={[{ rotulo: 'Turmas', href: '/admin/turmas' }, { rotulo: t.codigo }]}
    acoes={<>
      {(pode('relatorios.pessoais')) && <button className="g-btn" onClick={() => baixar(`/api/gestao/relatorios/turma?turma=${t.id}&formato=pdf`).catch(aviso.erro)}><FileText /> Relatório da turma</button>}
      {pode('relatorios.pessoais') && proximaAula && <button className="g-btn" onClick={() => baixar(`/api/gestao/relatorios/lista_presenca?turma=${t.id}&data_aula=${proximaAula.data}&formato=pdf`).catch(aviso.erro)}><Printer /> Lista de presença</button>}
      {editavel && <Link className="g-btn" to={`/turmas/${t.id}/editar`}><Pencil /> Editar</Link>}
      {pode('cursos.editar') && <button className="g-btn" onClick={() => setDuplicar(hoje)}><Copy /> Duplicar</button>}
    </>}>
    {t.cancelamento && <Alerta tom="perigo" titulo={`Cancelada em ${fmt.quando(t.cancelamento.em)} por ${t.cancelamento.por}`}>{t.cancelamento.motivo}</Alerta>}
    {t.status === 'rascunho' && <Alerta tom="aviso" titulo="Rascunho">Esta turma ainda não aparece no site nem no chatbot. {editavel && <button className="g-btn peq primario" style={{ marginLeft: 8 }} onClick={() => publicacao('publicar', 'Publicar agora', 'A turma passa a aparecer no site e no chatbot, com inscrições conforme o período definido.')}>Publicar agora</button>}</Alerta>}
    {t.fase === 'concluida' && (t.por_situacao.matriculado || 0) > 0 && <Alerta tom="aviso" titulo="Turma terminou sem fechamento">{t.por_situacao.matriculado} aluno(s) ainda constam como confirmados. {pode('frequencia.registrar') && <button className="g-btn peq primario" style={{ marginLeft: 8 }} onClick={encerrar}>Encerrar turma</button>}</Alerta>}
    <div className="g-kpis" style={{ marginTop: t.cancelamento || t.status === 'rascunho' || t.fase === 'concluida' ? 14 : 0, ['--cols' as string]: 6 }}>
      <Kpi rotulo="Vagas ocupadas" valor={`${t.ocupadas}/${t.vagas}`} detalhe={`${t.livres} livre(s) · ${Math.round(t.ocupacao * 100)}%`} />
      <Kpi rotulo="Lista de espera" valor={fmt.n(t.lista_espera)} detalhe={t.lista_espera && t.livres ? 'há vaga para promover' : 'por ordem de chegada'} />
      <Kpi rotulo="Aguardando validação" valor={fmt.n((t.por_situacao.pendente_validacao || 0) + (t.por_situacao.aguardando_documentacao || 0))} detalhe={`${t.por_situacao.aguardando_documentacao || 0} com documentação pendente`} />
      <Kpi rotulo="Aulas" valor={`${t.aulas_realizadas}/${t.aulas_total}`} detalhe={t.aulas_sem_registro.length ? `${t.aulas_sem_registro.length} sem chamada` : 'chamadas em dia'} />
      <Kpi rotulo="Frequência média" valor={t.frequencia_media === null ? '—' : `${fmt.n(t.frequencia_media)}%`} detalhe={`mínimo ${t.frequencia_minima}% para certificado`} />
      <Kpi rotulo="Concluintes · certificados" valor={`${t.por_situacao.concluido || 0} · ${t.certificados}`} detalhe={aptos.length ? `${aptos.length} a emitir` : 'em dia'} />
    </div>
    <div className="g-secao"><Abas<Aba> ativa={aba} aoMudar={mudarAba} abas={[{ id: 'participantes', rotulo: 'Participantes', contagem: confirmados.length + outros.length }, { id: 'espera', rotulo: 'Lista de espera', contagem: fila.length }, { id: 'frequencia', rotulo: 'Aulas e frequência', contagem: t.aulas_total }, { id: 'certificados', rotulo: 'Certificados', contagem: t.certificados }, { id: 'historico', rotulo: 'Histórico' }, { id: 'dados', rotulo: 'Dados e ações' }]} /></div>

    {aba === 'participantes' && (dados.participantes.length ? <Tabela<Participante> rotulo="Participantes da turma" linhas={[...confirmados, ...outros]} chave={p => p.id} aoClicar={pode('inscricoes.ver') ? p => setInscricao(p.id) : undefined}
      colunas={[
        { chave: 'nome', titulo: 'Participante', render: p => <><span className="principal">{p.nome}</span><span className="sub">{p.protocolo} · {p.bairro || '—'}</span></> },
        { chave: 'vinculo', titulo: 'Vínculo', render: p => <Selo tom={p.elegivel ? 'neutro' : 'perigo'} semPonto>{p.vinculo === 'morador' ? 'Mora' : p.vinculo === 'trabalhador' ? 'Trabalha' : 'Sem vínculo'}</Selo> },
        { chave: 'situacao', titulo: 'Situação', render: p => <Selo tom={p.tom}>{p.situacao_rotulo}</Selo> },
        { chave: 'freq', titulo: 'Frequência', n: true, render: p => p.frequencia.registradas ? <span className="g-num" style={{ color: p.frequencia.percentual !== null && p.frequencia.percentual < t.frequencia_minima ? 'var(--g-danger)' : undefined, fontWeight: 600 }}>{fmt.n(p.frequencia.percentual)}%</span> : '—' },
        { chave: 'faltas', titulo: 'Faltas', n: true, render: p => p.frequencia.registradas ? `${p.frequencia.faltas}${p.frequencia.justificadas ? ` + ${p.frequencia.justificadas} just.` : ''}` : '—' },
        { chave: 'risco', titulo: 'Atenção', render: p => p.risco ? <Selo tom="aviso">{p.risco}</Selo> : p.certificado ? <Link to={`/certificados?codigo=${p.certificado}`}>{p.certificado}</Link> : '' },
      ]} /> : <div className="g-card"><Vazio titulo="Nenhuma inscrição ainda" texto="As inscrições chegam pelo chatbot enquanto o período de inscrição estiver aberto." icone={<UserPlus />} /></div>)}

    {aba === 'espera' && <>
      {pode('inscricoes.decidir') && fila.length > 0 && <div className="g-filtros"><button className="g-btn primario" disabled={!t.livres} onClick={promover}>Promover {Math.min(t.livres, fila.length) || ''} da fila</button><span style={{ color: 'var(--g-muted)', fontSize: 13 }}>{t.livres ? `${t.livres} vaga(s) livre(s).` : 'Sem vaga livre: a promoção fica disponível quando alguém cancelar ou for indeferido.'}</span></div>}
      {fila.length ? <Tabela<Participante> rotulo="Lista de espera" linhas={fila} chave={p => p.id} aoClicar={pode('inscricoes.ver') ? p => setInscricao(p.id) : undefined}
        colunas={[{ chave: 'posicao_fila', titulo: 'Posição', render: p => <b className="g-num">{p.posicao_fila}º</b> }, { chave: 'nome', titulo: 'Pessoa', render: p => <><span className="principal">{p.nome}</span><span className="sub">{p.protocolo}</span></> }, { chave: 'bairro', titulo: 'Bairro' }, { chave: 'criado_em', titulo: 'Chegada', render: p => fmt.quando(p.criado_em) }]} />
        : <div className="g-card"><Vazio titulo="Ninguém na lista de espera" texto="Quando a turma lota, novas inscrições pelo chatbot entram aqui por ordem de chegada." /></div>}
    </>}

    {aba === 'frequencia' && <div className="g-grade k12">
      <section className="g-card"><div className="g-card-cab"><h2>Agenda</h2>{pode('frequencia.registrar') && <Link className="g-btn peq" to={`/frequencia?turma=${t.id}`}><ClipboardList /> Fazer chamada</Link>}</div>
        <ul className="g-lista" style={{ marginTop: 8, maxHeight: 460, overflowY: 'auto' }}>{dados.aulas.map((a, n) => <li key={a.data} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 18px', fontSize: 13 }}>
          <span className="g-num" style={{ width: 28, color: 'var(--g-muted)' }}>{n + 1}ª</span><span className="g-num">{fmt.data(a.data)} · {DIAS[new Date(a.data + 'T12:00:00Z').getUTCDay()]}</span>
          <span style={{ marginLeft: 'auto' }}>{a.registrada ? <Selo tom="sucesso">Registrada</Selo> : a.realizada ? (pode('frequencia.registrar') ? <Link to={`/frequencia?turma=${t.id}&data=${a.data}`}><Selo tom="perigo">Sem chamada</Selo></Link> : <Selo tom="perigo">Sem chamada</Selo>) : <Selo tom="neutro">Prevista</Selo>}</span></li>)}</ul></section>
      <section className="g-card"><div className="g-card-cab"><div><h2>Frequência por aluno</h2><p>Presenças sobre aulas registradas. Faltas justificadas ficam registradas, mas não contam como presença.</p></div></div>
        <div className="g-card-corpo" style={{ display: 'grid', gap: 8 }}>{confirmados.length ? confirmados.map(p => <div key={p.id} className="g-hbar-linha" style={{ gridTemplateColumns: 'minmax(140px, 40%) 1fr 70px' }}>
          <span className="rot">{p.nome}</span><span className="trilho"><i style={{ width: `${p.frequencia.percentual || 0}%`, background: p.frequencia.percentual !== null && p.frequencia.percentual < t.frequencia_minima ? 'var(--g-gold)' : undefined }} /></span><span className="val">{p.frequencia.registradas ? `${fmt.n(p.frequencia.percentual)}%` : '—'}</span></div>) : <Vazio titulo="Sem alunos confirmados" />}
          <small style={{ color: 'var(--g-muted)' }}>Em dourado: abaixo do mínimo de {t.frequencia_minima}%.</small></div></section>
    </div>}

    {aba === 'certificados' && <>
      {pode('certificados.emitir') && aptos.length > 0 && <div className="g-filtros"><button className="g-btn primario" onClick={() => emitir(selecao.size ? [...selecao].map(Number) : aptos.map(a => a.id))}><Award /> Emitir {selecao.size || aptos.length} certificado(s)</button><span style={{ color: 'var(--g-muted)', fontSize: 13 }}>Somente concluintes com frequência mínima, depois do fim da turma.</span></div>}
      <Tabela<Participante> rotulo="Concluintes" linhas={dados.participantes.filter(p => p.situacao === 'concluido')} chave={p => p.id} selecao={pode('certificados.emitir') && aptos.length ? selecao : undefined} aoSelecionar={s => setSelecao(new Set([...s].filter(x => aptos.some(a => a.id === x))))}
        vazio={<Vazio titulo="Nenhum concluinte ainda" texto={t.fase === 'concluida' ? 'Encerre a turma para registrar a conclusão.' : 'Os certificados ficam disponíveis depois do encerramento da turma.'} />}
        colunas={[{ chave: 'nome', titulo: 'Concluinte', render: p => <span className="principal">{p.nome}</span> }, { chave: 'freq', titulo: 'Frequência', n: true, render: p => `${fmt.n(p.frequencia.percentual)}%` },
          { chave: 'certificado', titulo: 'Certificado', render: p => p.certificado ? <Link to={`/certificados?codigo=${p.certificado}`}>{p.certificado}</Link> : <Selo tom="aviso">A emitir</Selo> }]} />
    </>}

    {aba === 'historico' && <section className="g-card g-card-corpo">
      {t.reagendamentos.length > 0 && <><h3 style={{ marginTop: 0, fontSize: 14 }}>Reagendamentos</h3><ol className="g-tempo">{t.reagendamentos.map((r, n) => <li key={n}><time>{fmt.quando(r.em)} · {r.por}</time><p>De {fmt.data(String(r.de.data_inicio))}–{fmt.data(String(r.de.data_termino))} para <b>{fmt.data(String(r.para.data_inicio))}–{fmt.data(String(r.para.data_termino))}</b></p><div className="just">{r.motivo}</div></li>)}</ol></>}
      {dados.historico.length ? <ol className="g-tempo">{dados.historico.map(h => <li key={h.id}><time>{fmt.quando(h.em)} · {h.ator.nome}</time><p>{h.resumo}</p>{h.justificativa && <div className="just">{h.justificativa}</div>}</li>)}</ol>
        : <Vazio titulo="Sem histórico visível" texto="O histórico administrativo aparece para perfis com acesso à auditoria ou à edição de turmas." />}
    </section>}

    {aba === 'dados' && <div className="g-grade k2">
      <section className="g-card"><div className="g-card-cab"><h2>Dados da turma</h2></div><div className="g-card-corpo"><dl className="g-dl">
        <dt>Curso</dt><dd>{dados.curso ? <Link to={`/cursos?id=${dados.curso.id}`}>{dados.curso.nome}</Link> : t.curso}</dd><dt>Área</dt><dd>{t.area}</dd><dt>Modalidade</dt><dd>{t.modalidade}</dd>
        <dt>Carga horária</dt><dd>{t.carga_horaria} h em {t.aulas_total} aulas</dd><dt>Inscrições pelo chatbot</dt><dd>{fmt.data(t.abertura)} a {fmt.data(t.encerramento_inscricao)}</dd>
        <dt>Publicação</dt><dd>{t.data_publicacao ? fmt.quando(t.data_publicacao) : 'Não publicada'}</dd><dt>Frequência mínima</dt><dd>{t.frequencia_minima}%</dd>
        {t.observacoes && <><dt>Observações</dt><dd>{t.observacoes}</dd></>}</dl></div></section>
      {pode('cursos.editar') && <section className="g-card"><div className="g-card-cab"><div><h2>Ações da turma</h2><p>Toda ação fica registrada com autor e data.</p></div></div><div className="g-card-corpo" style={{ display: 'grid', gap: 10 }}>
        {t.status === 'rascunho' && <button className="g-btn primario" onClick={() => publicacao('publicar', 'Publicar agora', 'A turma passa a aparecer no site e no chatbot.')}><Eye /> Publicar agora</button>}
        {t.status === 'ativo' && t.fase !== 'concluida' && t.ocupadas === 0 && <button className="g-btn" onClick={() => publicacao('despublicar', 'Retirar do site', 'A turma volta a ser rascunho e deixa de aparecer no chatbot.')}><EyeOff /> Retirar do site</button>}
        {t.status === 'ativo' && t.aceita_inscricoes && <button className="g-btn" onClick={() => publicacao('esgotar', 'Encerrar inscrições agora', 'O chatbot deixa de aceitar inscrições para esta turma, mesmo com vagas livres.')}>Encerrar inscrições agora</button>}
        {t.status === 'esgotado' && <button className="g-btn" onClick={() => publicacao('reabrir', 'Reabrir inscrições', 'O chatbot volta a aceitar inscrições dentro do período definido.')}>Reabrir inscrições</button>}
        {!['cancelada', 'arquivada', 'concluida'].includes(t.fase) && <button className="g-btn" onClick={() => setReagendar({ data_inicio: t.data_inicio, data_termino: t.data_termino, horario_inicio: t.horario_inicio, horario_termino: t.horario_termino, dias_semana: t.dias_semana.join(','), data_encerramento_inscricao: t.encerramento_inscricao || '', motivo: '' })}><CalendarClock /> Reagendar com justificativa</button>}
        {['concluida', 'cancelada'].includes(t.fase) && <button className="g-btn" onClick={() => publicacao('arquivar', 'Arquivar turma', 'A turma sai das listas operacionais, mas continua nos relatórios e no histórico.')}>Arquivar</button>}
        {!['cancelada', 'arquivada', 'concluida'].includes(t.fase) && <button className="g-btn perigo" onClick={cancelar}><XOctagon /> Cancelar turma</button>}
      </div></section>}
    </div>}

    <Dialogo gaveta aberto={inscricao !== null} aoFechar={() => setInscricao(null)} titulo={inscricao ? `Inscrição QV-${String(inscricao).padStart(6, '0')}` : ''} descricao={`${t.codigo} · ${t.nome}`}>
      {inscricao !== null && <DecisaoInscricao id={inscricao} aoMudar={atualizar} />}
    </Dialogo>
    <Dialogo aberto={duplicar !== null} aoFechar={() => setDuplicar(null)} titulo="Duplicar turma" descricao="Cria um rascunho com a mesma configuração e todas as datas deslocadas. Revise antes de publicar."
      rodape={<><button className="g-btn" onClick={() => setDuplicar(null)}>Voltar</button><button className="g-btn primario" onClick={async () => { try { const r = await api<{ id: number }>(`/api/gestao/turmas/${t.id}/duplicar`, { metodo: 'POST', corpo: { data_inicio: duplicar } }); aviso.ok('Rascunho criado.'); setDuplicar(null); navegar(`/turmas/${r.id}`); } catch (e) { aviso.erro(e); } }}>Criar rascunho</button></>}>
      <Campo rotulo="Primeiro dia de aula da nova turma"><input type="date" className="g-input" min={hoje} value={duplicar || ''} onChange={e => setDuplicar(e.target.value)} /></Campo>
    </Dialogo>
    <Dialogo largo aberto={reagendar !== null} aoFechar={() => setReagendar(null)} titulo="Reagendar turma" descricao="A mudança e o motivo ficam no histórico da turma. Avise os participantes confirmados."
      rodape={<><button className="g-btn" onClick={() => setReagendar(null)}>Voltar</button><button className="g-btn primario" disabled={(reagendar?.motivo || '').trim().length < 10} onClick={async () => {
        if (!reagendar) return;
        try { await api(`/api/gestao/turmas/${t.id}/reagendar`, { metodo: 'POST', corpo: { ...reagendar, dias_semana: reagendar.dias_semana.split(',').filter(Boolean).map(Number) } }); aviso.ok('Turma reagendada.'); setReagendar(null); atualizar(); } catch (e) { aviso.erro(e); }
      }}>Salvar reagendamento</button></>}>
      {reagendar && <div className="g-form-grade">
        <Campo rotulo="Primeiro dia de aula"><input type="date" className="g-input" value={reagendar.data_inicio} onChange={e => setReagendar({ ...reagendar, data_inicio: e.target.value })} /></Campo>
        <Campo rotulo="Último dia de aula"><input type="date" className="g-input" value={reagendar.data_termino} onChange={e => setReagendar({ ...reagendar, data_termino: e.target.value })} /></Campo>
        <Campo rotulo="Início"><input type="time" className="g-input" value={reagendar.horario_inicio} onChange={e => setReagendar({ ...reagendar, horario_inicio: e.target.value })} /></Campo>
        <Campo rotulo="Término"><input type="time" className="g-input" value={reagendar.horario_termino} onChange={e => setReagendar({ ...reagendar, horario_termino: e.target.value })} /></Campo>
        <div className="inteiro"><span className="g-rotulo">Dias da semana</span><div className="g-dias" style={{ marginTop: 6 }}>{DIAS.map((d, n) => <label key={d}><input type="checkbox" checked={reagendar.dias_semana.split(',').includes(String(n))} onChange={e => { const s = new Set(reagendar.dias_semana.split(',').filter(Boolean)); if (e.target.checked) s.add(String(n)); else s.delete(String(n)); setReagendar({ ...reagendar, dias_semana: [...s].sort().join(',') }); }} /><span>{d}</span></label>)}</div></div>
        <Campo rotulo="Fim das inscrições"><input type="date" className="g-input" value={reagendar.data_encerramento_inscricao} onChange={e => setReagendar({ ...reagendar, data_encerramento_inscricao: e.target.value })} /></Campo>
        <div className="inteiro"><Campo rotulo="Motivo (obrigatório)"><textarea className="g-textarea" value={reagendar.motivo} onChange={e => setReagendar({ ...reagendar, motivo: e.target.value })} /></Campo></div>
      </div>}
    </Dialogo>
  </Pagina>;
}
