import { useRef } from 'react';
import { ArrowUpRight, Menu, MessageCircle, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import BrandLogo from './BrandLogo';

export default function Header() {
  const menu = useRef<HTMLDialogElement>(null);
  const links = <>
    <Link to="/#cursos-section">Catálogo de cursos</Link>
    <Link to="/#como-funciona">Como se inscrever</Link>
    <Link to="/sobre">Sobre</Link>
  </>;
  return <>
    <a className="q-skip" href="#conteudo">Pular para o conteúdo</a>
    <header className="q-header"><div className="q-wrap q-headrow">
      <Link to="/" aria-label="Qualifica Vix, página inicial"><BrandLogo /></Link>
      <nav className="q-desknav" aria-label="Principal">{links}</nav>
      <Link className="q-headchat" to="/pre-inscricao/escolher"><MessageCircle size={17} aria-hidden="true" /> Assistente</Link>
      <button className="q-menubtn" aria-haspopup="dialog" onClick={() => menu.current?.showModal()} aria-label="Abrir menu de navegação"><Menu aria-hidden="true" /></button>
    </div></header>
    <dialog ref={menu} className="q-drawer" aria-labelledby="q-menu-heading">
      <div className="q-drawertop"><h2 id="q-menu-heading">Menu</h2><button onClick={() => menu.current?.close()} aria-label="Fechar menu"><X /></button></div>
      <nav aria-label="Navegação móvel" onClick={() => menu.current?.close()}>{links}<a href="/admin/login.html">Área de gestão <ArrowUpRight size={17} /></a></nav>
    </dialog>
  </>;
}
