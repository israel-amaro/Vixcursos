import { useMemo, useRef, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import CourseCard, { isOpenCourse, shift, type PublicCourse } from './CourseCard';

const synonyms: Record<string, string[]> = {
  cozinha: ['gastronom', 'cozinha', 'confeit', 'panific'], comida: ['gastronom'], bolo: ['confeit'], pao: ['panific'],
  cabelo: ['beleza', 'cabele', 'barbe'], barba: ['barbe'], unha: ['manicure', 'beleza'], maquiagem: ['beleza', 'estetica'],
  computador: ['informat', 'tecnolog'], celular: ['informat', 'tecnolog'], ti: ['informat', 'tecnolog', 'program'],
  costura: ['confec', 'costura', 'moda'], roupa: ['confec', 'moda'], luz: ['eletric'], eletrica: ['eletric'],
  obra: ['constru'], pedreiro: ['constru'], escritorio: ['administ'], vendas: ['administ', 'comerc'], idoso: ['saude', 'cuidador'],
  moto: ['moto', 'veicul', 'mecanic'], carro: ['veicul', 'mecanic'],
};
const normalize = (text: string) => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const clearFilters = { category: '', shift: '', place: '', age: '' };
const pageSize = 6;
type Props = { courses: PublicCourse[]; loading: boolean; error: string; retry: () => void };

export default function CursosSection({ courses, loading, error, retry }: Props) {
  const [query, setQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [filters, setFilters] = useState(clearFilters);
  const [draft, setDraft] = useState(clearFilters);
  const [count, setCount] = useState(pageSize);
  const sheet = useRef<HTMLDialogElement>(null);
  const options = (key: 'categoria' | 'local') => [...new Set(courses.map(c => c[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const result = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return courses.filter(c => {
      if (openOnly && !isOpenCourse(c)) return false;
      if (filters.category && filters.category !== c.categoria || filters.place && filters.place !== c.local || filters.shift && filters.shift !== shift(c.horario_inicio)) return false;
      const age = Number(filters.age);
      if (age > 0 && (Number(c.idade_min) > age || Number(c.idade_max) > 0 && Number(c.idade_max) < age)) return false;
      const text = normalize([c.nome, c.categoria, c.descricao, c.local].join(' '));
      return words.every(w => text.includes(w) || synonyms[w]?.some(v => text.includes(v)));
    }).sort((a,b) => Number(isOpenCourse(b)) - Number(isOpenCourse(a)) || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [courses, query, openOnly, filters]);
  const active = Object.values(filters).filter(Boolean).length;
  function reset() { setQuery(''); setOpenOnly(false); setFilters(clearFilters); setCount(pageSize); }
  return <section id="cursos-section" aria-labelledby="cursos-title" className="q-catalog"><div className="q-wrap">
    <p className="q-kicker"><span aria-hidden="true" /> Catálogo de formação</p>
    <div className="q-cataloghead"><h2 id="cursos-title">Encontre sua turma.</h2><p>Cursos para quem mora ou trabalha em Vitória (ES).</p></div>
    <div className="q-tools"><div className="q-search"><Search size={19} aria-hidden="true" /><label className="sr-only" htmlFor="buscar-curso">Buscar por curso, área ou local</label><input type="search" id="buscar-curso" placeholder="Buscar por curso, área ou local" value={query} onChange={e => { setQuery(e.target.value); setCount(pageSize); }} /></div>
      <button type="button" className="q-filterbtn" aria-haspopup="dialog" onClick={() => { setDraft(filters); sheet.current?.showModal(); }}><SlidersHorizontal size={17} aria-hidden="true" /> Filtros{active > 0 && ' (' + active + ')'}</button>
    </div>
    <div className="q-resultline"><div role="group" className="q-tabs" aria-label="Situação da turma">
      <button aria-pressed={!openOnly} onClick={() => { setOpenOnly(false); setCount(pageSize); }}>Todas as turmas</button>
      <button aria-pressed={openOnly} onClick={() => { setOpenOnly(true); setCount(pageSize); }}>Inscrições abertas</button></div>
      <p role="status">{loading ? 'Carregando turmas…' : error ? '' : result.length + (result.length === 1 ? ' turma encontrada' : ' turmas encontradas')}</p>
    </div>
    {error ? <div className="q-message"><p role="alert">{error}</p><button className="q-textlink" onClick={retry}>Tentar novamente</button></div> : !loading && <>
      {result.length > 0 ? <div className="q-courses">{result.slice(0,count).map(c => <CourseCard key={c.id} course={c} />)}</div> : <div className="q-message"><h3>Nenhuma turma encontrada</h3><p>{courses.length ? 'Experimente outra busca ou remova os filtros.' : 'O catálogo ainda não tem ofertas publicadas.'}</p></div>}
      <div className="q-listactions">{count < result.length && <button className="q-btn q-outline" onClick={() => setCount(n => n + pageSize)}>Mostrar mais turmas</button>}
        {(active > 0 || query || openOnly) && <button className="q-textlink" onClick={reset}>Limpar filtros</button>}</div>
    </>}
    <dialog ref={sheet} className="q-drawer q-filters" aria-labelledby="q-filtros">
      <form onSubmit={e => { e.preventDefault(); setFilters(draft); setCount(pageSize); sheet.current?.close(); }}>
        <div className="q-drawertop"><h3 id="q-filtros">Filtrar turmas</h3><button type="button" onClick={() => sheet.current?.close()} aria-label="Fechar filtros"><X /></button></div>
        {([['category','Área de formação',options('categoria')], ['place','Local',options('local')], ['shift','Turno',['Manhã','Tarde','Noite']]] as const).map(([key, label, values]) =>
          <label key={key}>{label}<select value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })}><option value="">Qualquer</option>{values.map(v => <option key={v}>{v}</option>)}</select></label>)}
        <label>Filtrar pela idade<input type="number" inputMode="numeric" min="0" placeholder="Opcional" value={draft.age} onChange={e => setDraft({ ...draft, age: e.target.value })} /></label>
        <div className="q-actions"><button type="submit" className="q-btn">Aplicar filtros</button><button type="button" className="q-textlink" onClick={() => setDraft(clearFilters)}>Limpar</button></div>
      </form>
    </dialog>
  </div></section>;
}
