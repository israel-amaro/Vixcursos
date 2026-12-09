import HeroAction from './HeroAction';
import { heroImages } from '../lib/courseImages';

export default function Hero({ courses }: { courses: { vagas_disponiveis: number; aceita_inscricoes?: boolean }[] }) {
  const open = courses.filter(course => course.aceita_inscricoes !== false && course.vagas_disponiveis > 0);
  return (
    <section aria-labelledby="hero-title" className="course-hero">
      <div className="course-hero-photos" aria-hidden="true">
        <img src={heroImages[1].src} srcSet={heroImages[1].srcSet} sizes="(min-width: 810px) 25vw, 50vw" alt="" fetchPriority="high" />
        <img src={heroImages[2].src} srcSet={heroImages[2].srcSet} sizes="(min-width: 810px) 25vw, 50vw" alt="" fetchPriority="high" />
        <img src={heroImages[0].src} srcSet={heroImages[0].srcSet} sizes="25vw" alt="" loading="lazy" decoding="async" className="hero-extra-photo" />
        <img src={heroImages[3].src} srcSet={heroImages[3].srcSet} sizes="25vw" alt="" loading="lazy" decoding="async" className="hero-extra-photo" />
      </div>
      <div className="course-hero-shade" />
      <div className="course-hero-content">
        <p className="course-hero-location">Qualifica Vix · Prefeitura de Vitória</p>
        <h1 id="hero-title">
          <span className="hero-line"><span>Cursos gratuitos</span></span>
          <span className="hero-line"><span>para quem faz</span></span>
          <span className="hero-line"><span>Vitória.</span></span>
        </h1>
        <p className="course-hero-description">
          Qualificação profissional oferecida pela Prefeitura, exclusiva para quem <strong>mora ou trabalha em Vitória (ES)</strong>. Escolha seu curso e faça a inscrição em poucos minutos.
        </p>
        <div className="course-hero-cta">
          <HeroAction />
          <p className="course-hero-count" aria-live="polite">
            <span aria-hidden="true" />
            {open.length > 0
              ? `${open.length} ${open.length === 1 ? 'curso com inscrições abertas agora' : 'cursos com inscrições abertas agora'}`
              : 'Novas turmas em breve'}
          </p>
        </div>
      </div>
    </section>
  );
}
