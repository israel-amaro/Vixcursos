import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, MapPin } from 'lucide-react';

export interface PublicCourse {
  id: number;
  nome: string;
  categoria: string;
  local: string;
  modalidade?: string;
  vagas_totais: number;
  vagas_disponiveis: number;
  situacao_label?: string;
  aceita_inscricoes?: boolean;
  data_abertura_inscricao?: string;
  data_encerramento_inscricao?: string;
  data_inicio: string;
  data_termino?: string;
  horario_inicio?: string;
  horario_termino?: string;
  idade_min?: string | number;
  idade_max?: string | number;
  descricao?: string;
  ementa?: string;
  competencias?: string;
  pre_requisitos?: string;
  carga_horaria?: number;
}

export const isOpenCourse = (c: PublicCourse) => c.aceita_inscricoes === true && Number(c.vagas_disponiveis) > 0;
export function dateLabel(value?: string) {
  if (!value) return 'A informar';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return value;
  const day = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (day) return [day[3], day[2], day[1]].join('/');
  const instant = Date.parse(value);
  if (!Number.isFinite(instant)) return 'A informar';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(instant);
}
export function shift(value?: string) {
  if (!value || !/^\d{1,2}:\d{2}/.test(value)) return '';
  const h = Number(value.split(':')[0]);
  return h < 12 ? 'Manhã' : h < 18 ? 'Tarde' : 'Noite';
}
export function Status({ course }: { course: PublicCourse }) {
  return <span className={'q-status' + (isOpenCourse(course) ? ' q-open' : '')}>{course.situacao_label || 'Situação indisponível'}</span>;
}
export default function CourseCard({ course }: { course: PublicCourse }) {
  return <article className="q-course">
    <div className="q-coursetop"><span>{course.categoria}</span><Status course={course} /></div>
    <h3><Link to={'/detalhes/' + course.id}>{course.nome}</Link></h3>
    <ul className="q-courseinfo"><li><CalendarDays size={16} aria-hidden="true" /> Início das aulas · {dateLabel(course.data_inicio)}</li>
      <li><MapPin size={16} aria-hidden="true" /> {course.local || 'Local a informar'}</li>
      {isOpenCourse(course) && <li className="q-seats">{course.vagas_disponiveis} {course.vagas_disponiveis === 1 ? 'vaga disponível' : 'vagas disponíveis'}</li>}
    </ul>
    <div className="q-courseactions"><Link to={'/detalhes/' + course.id} aria-label={'Ver detalhes de ' + course.nome}>Ver detalhes <ArrowRight size={15} aria-hidden="true" /></Link>
      {isOpenCourse(course) && <Link className="q-enroll" to={'/pre-inscricao/' + course.id} aria-label={'Inscrever-se em ' + course.nome}>Inscrever-se</Link>}
    </div>
  </article>;
}
