import Header from '../components/Header';
import Hero from '../components/Hero';
import CursosSection from '../components/CursosSection';
import ComoFunciona from '../components/ComoFunciona';
import Footer from '../components/Footer';
import { isOpenCourse, type PublicCourse } from '../components/CourseCard';
import { usePublicCourses } from '../lib/usePublicCourses';

export default function Home() {
  const { courses, loading, error, retry } = usePublicCourses<PublicCourse>();
  return <div className="q-portal">
    <Header />
    <main id="conteudo" tabIndex={-1}>
      <Hero abertas={loading || error ? null : courses.filter(isOpenCourse).length} />
      <CursosSection courses={courses} loading={loading} error={error} retry={retry} />
      <ComoFunciona />
    </main>
    <Footer />
  </div>;
}
