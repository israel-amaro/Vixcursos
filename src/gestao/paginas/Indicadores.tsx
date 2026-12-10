import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { api, fmt, qs } from '../api';
import { BarraOcupacao, Chip, ErroCarga, EsqueletoPagina, Kpi, Pagina, Segmento, Selo, useCarregar, useFiltros } from '../ui';
import { BarrasH, Colunas, Composicao } from '../graficos';
import type { Painel } from './VisaoGeral';
import { FASES, mesCurto, periodo } from './VisaoGeral';

type Opcoes = { cursos: { id: number; nome: string }[]; locais: { id: number; nome: string }[]; bairros: string[]; turmas: { id: number }[] };

export default function Indicadores() {
  const { valores, definir, limpar, ativos } = useFiltros('indicadores', { periodo: 'ano', curso: '', local: '', bairro: '', vinculo: '' });
  const filtros = { ...periodo(valores.periodo), curso: valores.curso, local: valores.local, bairro: valores.bairro, vinculo: valores.vinculo };
  const { dados, erro, carregando, recarregar } = useCarregar(s => api<Painel & { turmas?: unknown }>(`/api/gestao/painel${qs(filtros)}`, { sinal: s }), [JSON.stringify(filtros)]);
  const opcoes = useCarregar(s => api<Opcoes>('/api/gestao/opcoes', { sinal: s }), []);
  const t = dados?.totais;
  const varPct = (a?: number, b?: number) => (a === undefined || b === undefined || !b ? null : { valor: a - b, texto: `${a >= b ? '+' : ''}${Math.round(((a - b) / b) * 100)}%` });
  return <Pagina titulo="Indicadores" subtitulo="Análise estratégica da qualificação profissional: demanda, ocupação, resultados acadêmicos e perfil do público, com recortes combináveis."
    acoes={<Link className="g-btn" to={`/relatorios?modelo=executivo${qs(filtros).replace('?', '&')}`}><FileText /> Gerar relatório deste recorte</Link>}>
    <div className="g-filtros">
      <Segmento rotulo="Período" valor={valores.periodo} aoMudar={v => definir({ periodo: v })} opcoes={[{ id: '30', rotulo: '30 dias' }, { id: '90', rotulo: '90 dias' }, { id: 'ano', rotulo: 'Ano' }, { id: 'tudo', rotulo: 'Tudo' }]} />
      <select className="g-select" value={valores.curso} onChange={e => definir({ curso: e.target.value })} aria-label="Curso"><option value="">Todos os cursos</option>{opcoes.dados?.cursos.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
      <select className="g-select" value={valores.local} onChange={e => definir({ local: e.target.value })} aria-label="Unidade"><option value="">Todas as unidades</option>{opcoes.dados?.locais.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
      <select className="g-select" value={valores.bairro} onChange={e => definir({ bairro: e.target.value })} aria-label="Bairro"><option value="">Todos os bairros</option>{opcoes.dados?.bairros.map(b => <option key={b}>{b}</option>)}</select>
      <select className="g-select" value={valores.vinculo} onChange={e => definir({ vinculo: e.target.value })} aria-label="Vínculo"><option value="">Mora ou trabalha</option><option value="morador">Mora em Vitória</option><option value="trabalhador">Trabalha em Vitória</option></select>
    </div>
    {ativos.filter(a => a !== 'periodo').length > 0 && <div className="g-chips">{ativos.filter(a => a !== 'periodo').map(k => <Chip key={k} aoRemover={() => definir({ [k]: '' })}>{k === 'curso' ? opcoes.dados?.cursos.find(c => String(c.id) === valores.curso)?.nome : k === 'local' ? opcoes.dados?.locais.find(l => String(l.id) === valores.local)?.nome : k === 'vinculo' ? (valores.vinculo === 'morador' ? 'Mora em Vitória' : 'Trabalha em Vitória') : valores[k as keyof typeof valores]}</Chip>)}<button className="g-btn fantasma peq" onClick={limpar}>Limpar</button></div>}
    {erro ? <ErroCarga erro={erro} tentar={recarregar} /> : !dados || !t ? <EsqueletoPagina /> : <div style={{ opacity: carregando ? .6 : 1 }}>
      <div className="g-kpis" style={{ ['--cols' as string]: 6 }}>
        <Kpi rotulo="Inscrições no recorte" valor={fmt.n(t.inscricoes)} delta={varPct(t.inscricoes, dados.comparacao?.inscricoes)} detalhe={dados.comparacao ? `vs. ${fmt.data(dados.comparacao.de)}–${fmt.data(dados.comparacao.ate)}` : `${fmt.n(t.pessoas)} pessoas distintas`} />
        <Kpi rotulo="Confirmadas" valor={fmt.n(t.confirmadas)} delta={varPct(t.confirmadas, dados.comparacao?.confirmadas)} detalhe={`${fmt.pct(t.inscricoes ? t.confirmadas / t.inscricoes : null)} das inscrições`} />
        <Kpi rotulo="Concluintes" valor={fmt.n(t.concluidas)} delta={varPct(t.concluidas, dados.comparacao?.concluidas)} detalhe={`conclusão ${fmt.pct(t.taxa_conclusao)} · evasão ${fmt.pct(t.taxa_evasao)}`} />
        <Kpi rotulo="Indeferidas e canceladas" valor={fmt.n(t.indeferidas + t.canceladas)} detalhe={`${fmt.n(t.indeferidas)} indeferidas`} />
        <Kpi rotulo="Vagas em oferta" valor={fmt.n(t.vagas_ofertadas)} detalhe={`${fmt.pct(t.ocupacao)} ocupadas`} />
        <Kpi rotulo="Demanda reprimida" valor={fmt.n(t.lista_espera)} detalhe="pessoas na lista de espera" href="/admin/lista-de-espera" />
      </div>
      <div className="g-grade k21 g-secao">
        <section className="g-card"><div className="g-card-cab"><div><h2>Evolução mensal</h2><p>Os 12 meses até o fim do recorte; os demais filtros continuam aplicados.</p></div></div><div className="g-card-corpo">
          <Colunas rotulo="Evolução mensal de inscrições e confirmações" rotulos={dados.evolucao.map(e => mesCurto(e.mes))} series={[{ nome: 'Inscrições', valores: dados.evolucao.map(e => e.inscricoes) }, { nome: 'Confirmadas', valores: dados.evolucao.map(e => e.confirmadas) }]} /></div></section>
        <section className="g-card"><div className="g-card-cab"><div><h2>Funil da inscrição</h2><p>Do chatbot ao certificado.</p></div></div><div className="g-card-corpo">
          <BarrasH rotulo="Situação das inscrições" itens={dados.por_situacao.map(s => ({ rotulo: s.rotulo, valor: s.total }))} limite={9} /></div></section>
      </div>
      <div className="g-grade k3 g-secao">
        <section className="g-card"><div className="g-card-cab"><h2>Demanda por área</h2></div><div className="g-card-corpo"><BarrasH rotulo="Inscrições por área" itens={dados.por_area.map(a => ({ rotulo: a.rotulo, valor: a.total }))} limite={10} /></div></section>
        <section className="g-card"><div className="g-card-cab"><h2>Distribuição por bairro</h2></div><div className="g-card-corpo"><BarrasH rotulo="Inscrições por bairro" itens={dados.por_bairro.map(a => ({ rotulo: a.rotulo, valor: a.total }))} limite={10} /></div></section>
        <section className="g-card"><div className="g-card-cab"><h2>Perfil do público</h2></div><div className="g-card-corpo" style={{ display: 'grid', gap: 18 }}>
          <div><div className="g-rotulo" style={{ marginBottom: 8 }}>Vínculo com Vitória</div><Composicao partes={dados.por_vinculo.map((v, n) => ({ rotulo: v.rotulo, valor: v.total, cor: ['#0a6aa1', '#c98b2c', '#8796a2'][n] || '#8796a2' }))} /></div>
          <div><div className="g-rotulo" style={{ marginBottom: 8 }}>Faixa etária</div><BarrasH rotulo="Faixa etária" itens={dados.por_faixa_etaria.map(a => ({ rotulo: a.rotulo, valor: a.total }))} limite={8} /></div>
          <div><div className="g-rotulo" style={{ marginBottom: 8 }}>Gênero</div><BarrasH rotulo="Gênero" itens={dados.por_genero.map(a => ({ rotulo: a.rotulo, valor: a.total }))} limite={4} /></div>
        </div></section>
      </div>
      <section className="g-card g-secao"><div className="g-card-cab"><div><h2>Ocupação das turmas em oferta</h2><p>Situação atual das vagas; ordene pela ocupação para achar turmas que precisam de divulgação.</p></div></div>
        <div className="g-tabela-rolagem" style={{ marginTop: 10 }}><table className="g-tabela" aria-label="Ocupação das turmas"><thead><tr><th>Turma</th><th>Fase</th><th className="n">Vagas</th><th>Ocupação</th><th className="n">Fila</th></tr></thead>
          <tbody>{[...dados.ocupacao_turmas].sort((a, b) => a.ocupadas / a.vagas - b.ocupadas / b.vagas).map(o => <tr key={o.id}><td><Link to={`/turmas/${o.id}`}>{o.nome}</Link><span className="sub">{o.codigo}</span></td><td><Selo tom={FASES[o.fase]?.[1]}>{FASES[o.fase]?.[0]}</Selo></td><td className="n g-num">{o.vagas}</td><td><BarraOcupacao ocupadas={o.ocupadas} vagas={o.vagas} /></td><td className="n g-num">{o.lista_espera || '—'}</td></tr>)}</tbody></table></div></section>
      <p style={{ color: 'var(--g-muted)', fontSize: 12.5, marginTop: 14 }}>Mesma base de cálculo do relatório executivo e da visão geral. Indicadores de empregabilidade não são exibidos por falta de dados suficientes.</p>
    </div>}
  </Pagina>;
}
