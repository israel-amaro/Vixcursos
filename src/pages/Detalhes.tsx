import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Bookmark, MapPin } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { dateLabel, isOpenCourse, Status, type PublicCourse } from '../components/CourseCard';

function requirements(c: PublicCourse) {
  const parts = [c.pre_requisitos];
  if (Number(c.idade_min) > 0) parts.push('Idade mínima de ' + c.idade_min + ' anos.');
  if (Number(c.idade_max) > 0) parts.push('Idade máxima de ' + c.idade_max + ' anos.');
  return parts.filter(Boolean).join(' ') || 'Nenhum requisito adicional informado na oferta.';
}
export default function Detalhes() {
  const { id } = useParams();
  const [course, setCourse] = useState<PublicCourse | null>(null);
  const [issue, setIssue] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setCourse(null); setIssue('');
    async function fetchCourse() {
      try {
        const response = await fetch('/api/cursos-public/' + encodeURIComponent(id || ''), { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
        if (!response.ok) throw new Error(response.status === 404 ? 'Esta turma não está disponível no catálogo.' : 'Não foi possível consultar esta turma.');
        const data = await response.json();
        if (!data?.id || typeof data.nome !== 'string') throw new Error('A consulta retornou dados incompletos.');
        if (!controller.signal.aborted) setCourse(data);
      } catch (e) { if (!controller.signal.aborted) setIssue(e instanceof Error && e.name === 'Error' ? e.message : 'A conexão falhou. Tente consultar a turma novamente.'); }
    }
    void fetchCourse();
    return () => controller.abort();
  }, [id, attempt]);
  return <div className="q-portal"><Header /><main className="q-wrap q-detail" id="conteudo" tabIndex={-1}>
    <Link className="q-back" to="/#cursos-section"><ArrowLeft size={16} aria-hidden="true" /> Voltar ao catálogo</Link>
    {issue ? <div className="q-message"><h1>Consulta da turma</h1><p role="alert">{issue}</p><button className="q-btn" onClick={() => setAttempt(n => n + 1)}>Tentar novamente</button></div> : !course ? <p role="status" className="q-message">Buscando as informações da turma…</p> : <>
      <header className="q-detailhead"><p className="q-kicker"><span aria-hidden="true" /> {course.categoria || 'Curso de qualificação'}</p><h1>{course.nome}</h1><Status course={course} /></header>
      <div className="q-detailgrid"><div className="q-prose">
        <h2>Sobre o curso</h2><p>{course.descricao || course.ementa || 'Descrição a informar.'}</p>
        {course.ementa && course.ementa !== course.descricao && <><h2>Conteúdo das aulas</h2><p>{course.ementa}</p></>}
        {course.competencias && course.competencias !== course.ementa && course.competencias !== course.descricao && <><h2>Competências</h2><p>{course.competencias}</p></>}
        <h2>Quem pode participar</h2><p>Exclusivo para quem mora ou trabalha no município de Vitória (ES).</p><p>{requirements(course)}</p>
      </div><aside className="q-facts"><h2><Bookmark size={21} aria-hidden="true" /> Informações da turma</h2>
        <dl>{[
          ['Abertura das inscrições', dateLabel(course.data_abertura_inscricao)],
          ['Encerramento das inscrições', dateLabel(course.data_encerramento_inscricao)],
          ['Início das aulas', dateLabel(course.data_inicio)], ['Término das aulas', dateLabel(course.data_termino)],
          ['Horário', [course.horario_inicio, course.horario_termino].filter(Boolean).join(' às ') || 'A informar'],
          ['Local', course.local || 'A informar'], ['Modalidade', course.modalidade || 'A informar'],
          ...(course.carga_horaria ? [['Carga horária', course.carga_horaria + ' h']] : []),
          ['Vagas livres', String(course.vagas_disponiveis ?? 'A informar')]
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {isOpenCourse(course) && <Link className="q-btn" to={'/pre-inscricao/' + course.id}>Inscrever-se pelo assistente <ArrowRight size={18} aria-hidden="true" /></Link>}
        <p className="q-demoline"><MapPin size={15} aria-hidden="true" /> Horário de Vitória (ES)</p>
      </aside></div>
    </>}
  </main><Footer /></div>;
}
