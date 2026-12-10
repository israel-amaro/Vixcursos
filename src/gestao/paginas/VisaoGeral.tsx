import { Link } from 'react-router-dom';
import { ArrowRight, FileText } from 'lucide-react';
import { api, fmt, qs, rota } from '../api';
import { BarraOcupacao, ErroCarga, EsqueletoPagina, Kpi, Pagina, Segmento, Selo, useCarregar, useFiltros, useSessao } from '../ui';
import { BarrasH, Colunas, Funil } from '../graficos';

export interface Totais { cidadaos: number; pessoas: number; inscricoes: number; pendentes: number; aguardando_documentacao: number; confirmadas: number; alunos_ativos: number; lista_espera: number; canceladas: number; indeferidas: number; concluidas: number; evadidas: number; nao_concluidas: number; taxa_conclusao: number | null; taxa_evasao: number | null; certificados: number; cursos_disponiveis: number; turmas_abertas: number; turmas_andamento: number; turmas_futuras: number; turmas_concluidas: number; vagas_ofertadas: number; vagas_preenchidas: number; ocupacao: number | null }
export interface Pendencia { id: string; gravidade: 'alta' | 'media' | 'baixa'; modulo: string; titulo: string; descricao: string; quantidade: number; link: string; turma_id?: number }
export interface TurmaResumo { id: number; codigo: string; nome: string; fase: string; situacao_rotulo?: string; data_inicio: string; data_termino: string; local: string; vagas: number; ocupadas: number; livres: number; lista_espera: number; instrutor: string | null; horario_inicio: string; horario_termino: string; dias_rotulo: string }
export interface Painel { totais: Totais; evolucao: { mes: string; inscricoes: number; confirmadas: number }[]; por_area: { rotulo: string; total: number }[]; por_bairro: { rotulo: string; total: number }[]; por_vinculo: { rotulo: string; total: number }[]; por_faixa_etaria: { rotulo: string; total: number }[]; por_genero: { rotulo: string; total: number }[]; por_situacao: { id: string; rotulo: string; total: number }[]; comparacao: { de: string; ate: string; inscricoes: number; confirmadas: number; concluidas: number } | null; chatbot: { totais: { atendimentos: number; concluidos: number; conversao: number | null; inelegiveis: number }; funil: { etapa: string; rotulo: string; total: number }[] }; pendencias: Pendencia[]; proximas: TurmaResumo[]; hoje: string; ocupacao_turmas: { id: number; nome: string; codigo: string; vagas: number; ocupadas: number; lista_espera: number; fase: string }[] }

export const FASES: Record<string, [string, string]> = { inscricoes_abertas: ['Inscrições abertas', 'sucesso'], em_andamento: ['Em andamento', 'info'], futura: ['Aguardando início', 'neutro'], concluida: ['Concluída', 'neutro'], cancelada: ['Cancelada', 'perigo'], arquivada: ['Arquivada', 'neutro'], rascunho: ['Rascunho', 'aviso'], planejada: ['Planejada', 'neutro'] };
export const mesCurto = (m: string) => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m.slice(5, 7)) - 1] + (m.slice(5, 7) === '01' ? `/${m.slice(2, 4)}` : '');
export const hojeVix = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const menosDias = (dia: string, n: number) => new Date(Date.parse(dia + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);
export function periodo(p: string) {
  const hoje = hojeVix();
  if (p === '30') return { de: menosDias(hoje, 29), ate: hoje };
  if (p === '90') return { de: menosDias(hoje, 89), ate: hoje };
  if (p === 'ano') return { de: `${hoje.slice(0, 4)}-01-01`, ate: hoje };
  return {};
}
const delta = (atual: number, anterior?: number) => (anterior === undefined ? null : { valor: atual - anterior, texto: anterior ? `${atual >= anterior ? '+' : ''}${Math.round(((atual - anterior) / anterior) * 100)}%` : undefined });

export function ListaPendencias({ itens, limite }: { itens: Pendencia[]; limite?: number }) {
  const lista = limite ? itens.slice(0, limite) : itens;
  if (!lista.length) return <div className="g-vazio" style={{ padding: 28 }}><h3>Tudo em dia</h3><p>Nenhuma situação exige ação agora.</p></div>;
  return <ul className="g-lista">{lista.map(p => <li key={p.id}><Link className="g-pend" to={rota(p.link)}>
    <span className={`marca ${p.gravidade}`} aria-label={`Prioridade ${p.gravidade}`} />
    <div><b>{p.titulo}</b><span>{p.descricao}</span></div>
    <span className="modulo"><span className="g-tag">{p.modulo}</span></span>
  </Link></li>)}</ul>;
}

export default function VisaoGeral() {
  const { sessao } = useSessao();
  const { valores, definir } = useFiltros('visao-geral', { periodo: 'ano' });
  const filtros = periodo(valores.periodo);
  const { dados, erro, carregando, recarregar } = useCarregar(s => api<Painel>(`/api/gestao/painel${qs(filtros)}`, { sinal: s }), [valores.periodo]);
  const primeiroNome = sessao?.usuario.nome.split(' ')[0];
  const rotuloPeriodo = { '30': 'nos últimos 30 dias', '90': 'nos últimos 90 dias', ano: 'neste ano', tudo: 'em todo o histórico' }[valores.periodo] || '';
  return <Pagina titulo="Visão geral" sobretitulo={<>Olá, {primeiroNome} · {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' })}</>}
    subtitulo="Situação dos programas de qualificação profissional de Vitória, calculada agora a partir do banco."
    acoes={<><Segmento rotulo="Período" valor={valores.periodo} aoMudar={v => definir({ periodo: v })} opcoes={[{ id: '30', rotulo: '30 dias' }, { id: '90', rotulo: '90 dias' }, { id: 'ano', rotulo: 'Ano' }, { id: 'tudo', rotulo: 'Tudo' }]} />
      <Link className="g-btn" to={`/relatorios?modelo=executivo${filtros.de ? `&de=${filtros.de}&ate=${filtros.ate}` : ''}`}><FileText /> Relatório executivo</Link></>}>
    {erro ? <ErroCarga erro={erro} tentar={recarregar} /> : !dados ? <EsqueletoPagina /> : <div style={{ opacity: carregando ? .6 : 1, transition: 'opacity .15s' }}>
      <div className="g-kpis">
        <Kpi rotulo={`Inscrições ${rotuloPeriodo}`} valor={fmt.n(dados.totais.inscricoes)} delta={delta(dados.totais.inscricoes, dados.comparacao?.inscricoes)} detalhe={dados.comparacao ? 'vs. período anterior' : `${fmt.n(dados.totais.pessoas)} pessoas`} href="/admin/inscricoes" />
        <Kpi rotulo="Aguardando validação" valor={fmt.n(dados.totais.pendentes)} detalhe={`${fmt.n(dados.totais.aguardando_documentacao)} com documentação pendente`} href="/admin/inscricoes?situacao=pendente_validacao" />
        <Kpi rotulo="Alunos em aula agora" valor={fmt.n(dados.totais.alunos_ativos)} detalhe={`${fmt.n(dados.totais.turmas_andamento)} turmas em andamento`} href="/admin/turmas?fase=em_andamento" />
        <Kpi rotulo="Ocupação das vagas" valor={fmt.pct(dados.totais.ocupacao)} detalhe={`${fmt.n(dados.totais.vagas_preenchidas)} de ${fmt.n(dados.totais.vagas_ofertadas)} vagas em oferta`} href="/admin/indicadores" />
        <Kpi rotulo="Taxa de conclusão" valor={fmt.pct(dados.totais.taxa_conclusao)} detalhe={`evasão ${fmt.pct(dados.totais.taxa_evasao)}`} dica="Concluintes sobre inscrições com resultado final (concluída, não concluída ou evadida)." />
        <Kpi rotulo="Lista de espera" valor={fmt.n(dados.totais.lista_espera)} detalhe="demanda acima das vagas" href="/admin/lista-de-espera" />
        <Kpi rotulo="Certificados válidos" valor={fmt.n(dados.totais.certificados)} detalhe={`${fmt.n(dados.totais.concluidas)} concluintes`} href="/admin/certificados" />
        <Kpi rotulo="Cursos com inscrições abertas" valor={fmt.n(dados.totais.cursos_disponiveis)} detalhe={`${fmt.n(dados.totais.turmas_abertas)} turmas · ${fmt.n(dados.totais.turmas_futuras)} futuras`} href="/admin/turmas?fase=inscricoes_abertas" />
      </div>

      <div className="g-grade k21 g-secao">
        <section className="g-card"><div className="g-card-cab"><div><h2>Evolução mensal das inscrições</h2><p>Recebidas pelo chatbot e confirmadas pela equipe, últimos 12 meses.</p></div></div>
          <div className="g-card-corpo"><Colunas rotulo="Inscrições e confirmações por mês" rotulos={dados.evolucao.map(e => mesCurto(e.mes))} series={[{ nome: 'Inscrições', valores: dados.evolucao.map(e => e.inscricoes) }, { nome: 'Confirmadas', valores: dados.evolucao.map(e => e.confirmadas) }]} /></div></section>
        <section className="g-card"><div className="g-card-cab"><div><h2>Precisa de atenção</h2><p>Gerado a partir das regras do programa.</p></div><Link className="g-btn fantasma peq" to="/pendencias">Ver todas <ArrowRight /></Link></div>
          <div style={{ paddingTop: 8 }}><ListaPendencias itens={dados.pendencias} limite={6} /></div></section>
      </div>

      <div className="g-grade k3 g-secao">
        <section className="g-card"><div className="g-card-cab"><div><h2>Demanda por área</h2><p>Inscrições no período.</p></div></div><div className="g-card-corpo"><BarrasH rotulo="Inscrições por área profissional" itens={dados.por_area.map(a => ({ rotulo: a.rotulo, valor: a.total }))} limite={7} /></div></section>
        <section className="g-card"><div className="g-card-cab"><div><h2>Bairros de Vitória</h2><p>Onde estão os inscritos.</p></div></div><div className="g-card-corpo"><BarrasH rotulo="Inscrições por bairro" itens={dados.por_bairro.map(a => ({ rotulo: a.rotulo, valor: a.total }))} limite={7} /></div></section>
        <section className="g-card"><div className="g-card-cab"><div><h2>Atendimento pelo chatbot</h2><p>{fmt.n(dados.chatbot.totais.atendimentos)} atendimentos · conversão {fmt.pct(dados.chatbot.totais.conversao)}</p></div><Link className="g-btn fantasma peq" to="/chatbot">Detalhes <ArrowRight /></Link></div>
          <div className="g-card-corpo"><Funil etapas={dados.chatbot.funil.map(f => ({ rotulo: f.rotulo, total: f.total }))} />
            <p style={{ margin: '12px 0 0', fontSize: 12.5, color: 'var(--g-muted)' }}>{fmt.n(dados.chatbot.totais.inelegiveis)} pessoas sem vínculo com Vitória foram orientadas sem coleta de dados.</p></div></section>
      </div>

      <section className="g-card g-secao"><div className="g-card-cab"><div><h2>Turmas em oferta e em andamento</h2><p>Próximos inícios primeiro.</p></div><Link className="g-btn fantasma peq" to="/turmas">Todas as turmas <ArrowRight /></Link></div>
        <div className="g-tabela-rolagem" style={{ marginTop: 10 }}><table className="g-tabela" aria-label="Próximas turmas"><thead><tr><th>Turma</th><th>Fase</th><th>Início</th><th>Unidade</th><th>Ocupação</th><th className="n">Fila</th></tr></thead>
          <tbody>{dados.proximas.map(t => <tr key={t.id}><td><Link to={`/turmas/${t.id}`} className="principal" style={{ color: 'inherit', textDecoration: 'none' }}>{t.nome}</Link><span className="sub">{t.codigo} · {t.dias_rotulo} {t.horario_inicio}–{t.horario_termino}</span></td>
            <td><Selo tom={FASES[t.fase]?.[1]}>{FASES[t.fase]?.[0] || t.fase}</Selo></td><td className="g-num">{fmt.data(t.data_inicio)}</td><td style={{ maxWidth: 240 }}>{t.local}</td>
            <td><BarraOcupacao ocupadas={t.ocupadas} vagas={t.vagas} /></td><td className="n g-num">{t.lista_espera || '—'}</td></tr>)}</tbody></table></div></section>
      <p style={{ color: 'var(--g-muted)', fontSize: 12.5, marginTop: 14 }}>Indicadores de empregabilidade não são exibidos porque o sistema ainda não coleta dados suficientes para calculá-los com segurança. Base: {fmt.n(dados.totais.cidadaos)} cidadãos cadastrados.</p>
    </div>}
  </Pagina>;
}
