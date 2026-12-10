import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { api, fmt } from '../api';
import type { Coluna } from '../ui';
import { BarraOcupacao, ErroCarga, Pagina, Segmento, Selo, SeletorColunas, Tabela, useCarregar, useColunasOcultas, useFiltros, useSessao } from '../ui';
import { FASES } from './VisaoGeral';

export interface Turma { id: number; codigo: string; nome: string; catalogo_id: number; curso: string; area: string; local_id: number; local: string; modalidade: string; instrutor_id: number | null; instrutor: string | null; data_inicio: string; data_termino: string; horario_inicio: string; horario_termino: string; dias_semana: number[]; dias_rotulo: string; abertura: string | null; encerramento_inscricao: string | null; carga_horaria: number | null; status: string; situacao: string; situacao_rotulo: string; aceita_inscricoes: boolean; publicado: boolean; fase: string; vagas: number; ocupadas: number; livres: number; ocupacao: number; por_situacao: Record<string, number>; lista_espera: number; total_inscricoes: number; aulas_total: number; aulas_realizadas: number; aulas_sem_registro: string[]; frequencia_minima: number; frequencia_media: number | null; certificados: number; cancelamento: { em: string; por: string; motivo: string } | null; reagendamentos: { em: string; por: string; motivo: string; de: Record<string, unknown>; para: Record<string, unknown> }[] }
type Opcoes = { cursos: { id: number; nome: string }[]; locais: { id: number; nome: string }[]; instrutores: { id: number; nome: string }[] };

const FASE_FILTRO = [{ id: '', rotulo: 'Todas' }, { id: 'inscricoes_abertas', rotulo: 'Inscrições abertas' }, { id: 'em_andamento', rotulo: 'Em andamento' }, { id: 'futura', rotulo: 'Aguardando início' }, { id: 'concluida', rotulo: 'Concluídas' }, { id: 'rascunho', rotulo: 'Rascunhos' }, { id: 'cancelada', rotulo: 'Canceladas' }];

export default function Turmas() {
  const { pode } = useSessao();
  const navegar = useNavigate();
  const { valores, definir, limpar, ativos } = useFiltros('turmas', { fase: '', q: '', curso: '', local: '', instrutor: '', ordem: 'data_inicio' });
  const [ocultas, setOcultas] = useColunasOcultas('turmas', ['instrutor']);
  const { dados, erro, carregando, recarregar } = useCarregar(s => api<Turma[]>('/api/gestao/turmas', { sinal: s }), []);
  const opcoes = useCarregar(s => api<Opcoes>('/api/gestao/opcoes', { sinal: s }), []);
  const [q, setQ] = useState(valores.q);
  const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const filtradas = (dados || []).filter(t => (!valores.fase || t.fase === valores.fase) && (!q || norm(`${t.nome} ${t.codigo} ${t.local} ${t.instrutor || ''}`).includes(norm(q)))
    && (!valores.curso || String(t.catalogo_id) === valores.curso) && (!valores.local || String(t.local_id) === valores.local) && (!valores.instrutor || String(t.instrutor_id) === valores.instrutor));
  const campo = valores.ordem.replace(/^-/, ''), dir = valores.ordem.startsWith('-') ? -1 : 1;
  filtradas.sort((a, b) => dir * (campo === 'ocupacao' ? a.ocupacao - b.ocupacao : String((a as unknown as Record<string, unknown>)[campo] ?? '').localeCompare(String((b as unknown as Record<string, unknown>)[campo] ?? ''), 'pt-BR')));
  const contagem = (fase: string) => (dados || []).filter(t => !fase || t.fase === fase).length;
  const colunas: Coluna<Turma>[] = [
    { chave: 'codigo', titulo: 'Código', ordenavel: true, render: t => <span className="g-num" style={{ fontWeight: 600 }}>{t.codigo}</span> },
    { chave: 'nome', titulo: 'Turma', ordenavel: true, render: t => <><span className="principal">{t.nome}</span><span className="sub">{t.dias_rotulo} · {t.horario_inicio}–{t.horario_termino} · {t.carga_horaria || '—'} h</span></> },
    { chave: 'local', titulo: 'Unidade', opcional: true, render: t => <span style={{ fontSize: 12.5 }}>{t.local}</span> },
    { chave: 'instrutor', titulo: 'Instrutor', opcional: true, render: t => t.instrutor || <Selo tom="aviso">Sem instrutor</Selo> },
    { chave: 'data_inicio', titulo: 'Período', ordenavel: true, render: t => <span className="g-num" style={{ whiteSpace: 'nowrap' }}>{fmt.data(t.data_inicio)} – {fmt.dataCurta(t.data_termino)}</span> },
    { chave: 'ocupacao', titulo: 'Ocupação', ordenavel: true, render: t => <BarraOcupacao ocupadas={t.ocupadas} vagas={t.vagas} /> },
    { chave: 'lista_espera', titulo: 'Fila', n: true, opcional: true, render: t => t.lista_espera ? <Selo tom="info" semPonto>{t.lista_espera}</Selo> : '—' },
    { chave: 'fase', titulo: 'Situação', render: t => <Selo tom={FASES[t.fase]?.[1]}>{t.fase === 'inscricoes_abertas' && !t.livres ? 'Lotada' : FASES[t.fase]?.[0] || t.fase}</Selo> },
  ];
  return <Pagina titulo="Turmas" subtitulo="Cada turma é uma execução de um curso, com datas, horário, unidade, instrutor e vagas. O chatbot oferece apenas turmas publicadas com inscrições abertas."
    acoes={pode('cursos.editar') && <Link className="g-btn primario" to="/turmas/nova"><Plus /> Nova turma</Link>}>
    <div className="g-filtros" style={{ marginBottom: 12 }}><Segmento rotulo="Fase" valor={valores.fase} aoMudar={v => definir({ fase: v })} opcoes={FASE_FILTRO.map(f => ({ id: f.id, rotulo: `${f.rotulo} ${dados ? contagem(f.id) : ''}` }))} /></div>
    <div className="g-filtros">
      <div className="g-busca"><Search aria-hidden /><input className="g-input" placeholder="Turma, código, unidade ou instrutor" value={q} onChange={e => { setQ(e.target.value); definir({ q: e.target.value }); }} aria-label="Buscar turmas" /></div>
      <select className="g-select" value={valores.curso} onChange={e => definir({ curso: e.target.value })} aria-label="Curso"><option value="">Todos os cursos</option>{opcoes.dados?.cursos.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
      <select className="g-select" value={valores.local} onChange={e => definir({ local: e.target.value })} aria-label="Unidade"><option value="">Todas as unidades</option>{opcoes.dados?.locais.filter(l => dados?.some(t => t.local_id === l.id)).map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
      {pode('instrutores.editar') && <select className="g-select" value={valores.instrutor} onChange={e => definir({ instrutor: e.target.value })} aria-label="Instrutor"><option value="">Todos os instrutores</option>{opcoes.dados?.instrutores.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}</select>}
      <SeletorColunas colunas={colunas} ocultas={ocultas} aoMudar={setOcultas} />
      {ativos.length > 0 && <button className="g-btn fantasma peq" onClick={() => { limpar(); setQ(''); }}>Limpar filtros</button>}
    </div>
    {erro ? <ErroCarga erro={erro} tentar={recarregar} /> :
      <Tabela<Turma> rotulo="Turmas" colunas={colunas} ocultas={ocultas} linhas={filtradas} chave={t => t.id} carregando={carregando} ordem={valores.ordem} aoOrdenar={o => definir({ ordem: o })}
        aoClicar={t => navegar(`/turmas/${t.id}`)} rodape={dados && <span>{filtradas.length} de {dados.length} turmas · {fmt.n(filtradas.reduce((s, t) => s + t.vagas, 0))} vagas · {fmt.n(filtradas.reduce((s, t) => s + t.ocupadas, 0))} ocupadas</span>} />}
  </Pagina>;
}
