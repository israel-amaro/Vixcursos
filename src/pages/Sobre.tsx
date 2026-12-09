import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Header from '../components/Header';
import Footer from '../components/Footer';

export default function Sobre() {
  return <div className="q-portal"><Header /><main id="conteudo" tabIndex={-1} className="q-wrap q-about">
    <div><p className="q-kicker"><span aria-hidden="true" /> A proposta</p><h1>Sobre o<br/><em>Qualifica Vix.</em></h1></div>
    <div className="q-prose"><p className="q-lead">O Qualifica Vix demonstra como um município pode reunir a oferta de formação profissional e acompanhar as inscrições em um único lugar.</p>
      <h2>Para quem são os cursos?</h2><p>Para quem mora ou trabalha no município de Vitória, no Espírito Santo. Quem mora em outra cidade e trabalha em Vitória também pode participar.</p>
      <h2>O que é demonstrativo?</h2><p>Este ambiente apresenta uma proposta tecnológica com um catálogo, um assistente de inscrição e uma área de gestão. As turmas e os indicadores da demonstração são fictícios.</p>
      <h2>Como se inscrever?</h2><p>Abra uma turma no catálogo, consulte suas informações e inicie a conversa pelo botão de inscrição. O assistente verifica a disponibilidade ao confirmar.</p>
      <Link className="q-btn" to="/#cursos-section">Explorar o catálogo <ArrowRight size={18} aria-hidden="true" /></Link>
    </div>
  </main><Footer /></div>;
}
