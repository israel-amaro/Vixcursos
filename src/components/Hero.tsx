import { ArrowDown, ArrowRight, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Hero({ abertas }: { abertas: number | null }) {
  return <section aria-labelledby="hero-title" className="q-hero">
    <div className="q-wrap q-herogrid">
      <div className="q-herocopy" data-enter>
        <p className="q-kicker"><span aria-hidden="true" /> Qualificação profissional</p>
        <h1 id="hero-title">Aprenda um<br/><em>novo ofício.</em></h1>
        <p className="q-lead">Cursos exclusivos para quem <strong>mora ou trabalha em Vitória (ES).</strong> Encontre uma turma e faça sua inscrição pelo assistente.</p>
        <div className="q-actions"><Link className="q-btn" to="/#cursos-section" aria-label="Encontrar meu curso no catálogo">Encontrar cursos <ArrowRight size={19} aria-hidden="true" /></Link><Link className="q-textlink" to="/#como-funciona">Como se inscrever <ArrowDown size={15} aria-hidden="true" /></Link></div>
        <p className="q-demoline"><MapPin size={15} aria-hidden="true" /> Vitória, ES <span aria-hidden="true">/</span> Ambiente demonstrativo</p>
      </div>
      <div className="q-herophoto">
        <img src="/imagem/cursos/confeccao-1200.webp" srcSet="/imagem/cursos/confeccao-640.webp 640w, /imagem/cursos/confeccao-1200.webp 1200w" sizes="(max-width: 740px) 100vw, 50vw" alt="Profissional trabalhando em uma máquina de costura." fetchPriority="high" />
        {abertas !== null && <div className="q-photofact"><span className="q-factnumber">{String(abertas).padStart(2, '0')}</span><span>{abertas === 1 ? 'turma com inscrição aberta' : 'turmas com inscrição aberta'}</span></div>}
      </div>
    </div>
  </section>;
}
