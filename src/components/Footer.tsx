import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import BrandLogo from './BrandLogo';

export default function Footer() {
  return <footer className="q-footer"><div className="q-wrap q-footerinner">
    <div><Link to="/" aria-label="Qualifica Vix, página inicial"><BrandLogo /></Link><p>Demonstração de proposta tecnológica para Vitória (ES).</p></div>
    <nav aria-label="Rodapé"><Link to="/sobre">Sobre a proposta</Link><a href="/admin/login.html">Área de gestão <ArrowUpRight size={16} aria-hidden="true" /></a></nav>
  </div></footer>;
}
