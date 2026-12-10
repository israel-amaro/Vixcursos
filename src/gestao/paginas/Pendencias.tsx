import { Link, useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { api, fmt } from '../api';
import { ErroCarga, EsqueletoPagina, Pagina, Segmento, Selo, Tabela, useCarregar, useSessao } from '../ui';
import type { Pendencia } from './VisaoGeral';
import { ListaPendencias } from './VisaoGeral';

type Risco = { inscricao_id: number; nome?: string; turma_id: number; turma: string; motivo: string; percentual: number | null };

export default function Pendencias() {
  const { pode } = useSessao();
  const [params, setParams] = useSearchParams();
  const modulo = params.get('modulo') || 'todos';
  const { dados, erro, carregando, recarregar } = useCarregar(s => api<{ itens: Pendencia[]; risco: Risco[] }>('/api/gestao/pendencias', { sinal: s }), []);
  const modulos = [...new Set(dados?.itens.map(i => i.modulo) || [])];
  const itens = (dados?.itens || []).filter(i => modulo === 'todos' || i.modulo === modulo);
  const grupos: [string, string, Pendencia[]][] = [['alta', 'Prioridade alta', itens.filter(i => i.gravidade === 'alta')], ['media', 'Acompanhar nesta semana', itens.filter(i => i.gravidade === 'media')], ['baixa', 'Para conhecimento', itens.filter(i => i.gravidade === 'baixa')]];
  return <Pagina titulo="Central de pendências" subtitulo="Tudo o que pede ação da equipe, calculado a partir das regras do programa: prazos de validação, vagas liberadas com fila, frequência sem registro, turmas sem fechamento e certificados a emitir."
    acoes={<button className="g-btn" onClick={recarregar} disabled={carregando}><RefreshCw /> Atualizar</button>}>
    {erro ? <ErroCarga erro={erro} tentar={recarregar} /> : !dados ? <EsqueletoPagina /> : <>
      <div className="g-filtros"><Segmento rotulo="Módulo" valor={modulo} aoMudar={v => setParams(v === 'todos' ? {} : { modulo: v }, { replace: true })} opcoes={[{ id: 'todos', rotulo: `Todos (${dados.itens.length})` }, ...modulos.map(m => ({ id: m, rotulo: `${m} (${dados.itens.filter(i => i.modulo === m).length})` }))]} /></div>
      <div className="g-grade" style={{ gap: 16 }}>{grupos.filter(([, , l]) => l.length).map(([id, titulo, lista]) =>
        <section className="g-card" key={id}><div className="g-card-cab"><h2>{titulo}</h2><Selo tom={id === 'alta' ? 'perigo' : id === 'media' ? 'aviso' : 'info'} semPonto>{lista.length}</Selo></div><div style={{ paddingTop: 8 }}><ListaPendencias itens={lista} /></div></section>)}
        {!itens.length && <section className="g-card"><ListaPendencias itens={[]} /></section>}
      </div>
      {dados.risco.length > 0 && <section className="g-secao">
        <div className="g-card-cab" style={{ padding: '6px 0 12px' }}><div><h2>Alunos em risco de evasão</h2><p>Critério transparente: frequência abaixo do mínimo do curso após 3 aulas, ou duas faltas seguidas sem justificativa.</p></div></div>
        <Tabela<Risco> rotulo="Alunos em risco de evasão" linhas={dados.risco} chave={r => r.inscricao_id}
          colunas={[
            { chave: 'nome', titulo: 'Aluno', render: r => r.nome ? <span className="principal">{r.nome}</span> : <span style={{ color: 'var(--g-muted)' }}>Nome restrito ao perfil</span> },
            { chave: 'turma', titulo: 'Turma', render: r => <Link to={`/turmas/${r.turma_id}?aba=participantes`}>{r.turma}</Link> },
            { chave: 'motivo', titulo: 'Motivo' },
            { chave: 'percentual', titulo: 'Frequência', n: true, render: r => r.percentual === null ? '—' : `${fmt.n(r.percentual)}%` },
            ...(pode('inscricoes.ver') ? [{ chave: 'acao', titulo: '', render: (r: Risco) => <Link className="g-btn peq" to={`/inscricoes?id=${r.inscricao_id}`}>Abrir inscrição</Link> }] : []),
          ]} />
      </section>}
    </>}
  </Pagina>;
}
