import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Home from './pages/Home';
const Detalhes = lazy(() => import('./pages/Detalhes'));
const PreInscricao = lazy(() => import('./pages/PreInscricao'));
const Sobre = lazy(() => import('./pages/Sobre'));
const VitorugaChat = lazy(() => import('./components/VitorugaChat'));
import './portal.css';

function ScrollToTop() {
  const { pathname, hash, key, state } = useLocation();
  useEffect(() => {
    const section = hash.slice(1) || state?.scrollTo;
    if (section) {
      const frame = requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView());
      return () => cancelAnimationFrame(frame);
    }
    window.scrollTo(0, 0);
  }, [pathname, hash, key, state]);
  return null;
}

function ViewportSize() {
  useEffect(() => {
    const update = () => {
      const viewport = window.visualViewport;
      document.documentElement.style.setProperty('--app-viewport-height', `${viewport?.height ?? window.innerHeight}px`);
      document.documentElement.style.setProperty('--app-viewport-top', `${viewport?.offsetTop ?? 0}px`);
    };
    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, []);
  return null;
}

function FloatingAssistants() {
  const { pathname } = useLocation();
  const [legacy, setLegacy] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch('/api/configuracoes-public', { cache: 'no-store', signal: ctrl.signal }).then(async response => {
      if (response.ok) {
        const data = await response.json();
        if (!ctrl.signal.aborted) setLegacy(data.demonstracao === false);
      }
    }).catch(() => {});
    return () => ctrl.abort();
  }, []);
  if (!legacy || pathname.startsWith('/pre-inscricao/')) return null;
  return <Suspense fallback={null}><VitorugaChat /></Suspense>;
}

function LegacyCourseRedirect({ type }: { type: 'detalhes' | 'pre-inscricao' }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const id = params.get('id');

  if (id) {
    return <Navigate to={`/${type}/${id}`} replace />;
  }

  return <Navigate to="/" replace />;
}

export default function App() {
  return (
    <Router>
      <ScrollToTop />
      <ViewportSize />
      <div className="min-h-screen bg-bg-light text-text-dark font-sans selection:bg-accent selection:text-white antialiased">
        <Suspense fallback={<p role="status">Carregando...</p>}><Routes>
          <Route path="/" element={<Home />} />
          <Route path="/detalhes/:id" element={<Detalhes />} />
          <Route path="/pre-inscricao/:id" element={<PreInscricao />} />
          <Route path="/sobre" element={<Sobre />} />
          <Route path="/detalhes" element={<LegacyCourseRedirect type="detalhes" />} />
          <Route path="/detalhes.html" element={<LegacyCourseRedirect type="detalhes" />} />
          <Route path="/pages/detalhes.html" element={<LegacyCourseRedirect type="detalhes" />} />
          <Route path="/pre_inscricao" element={<LegacyCourseRedirect type="pre-inscricao" />} />
          <Route path="/pre_inscricao.html" element={<LegacyCourseRedirect type="pre-inscricao" />} />
          <Route path="/pages/pre_inscricao.html" element={<LegacyCourseRedirect type="pre-inscricao" />} />
          <Route path="/informacoes" element={<Navigate to="/sobre" replace />} />
          <Route path="/informacoes.html" element={<Navigate to="/sobre" replace />} />
          <Route path="/pages/informacoes.html" element={<Navigate to="/sobre" replace />} />
          <Route path="/pages/index.html" element={<Navigate to="/" replace />} />
          <Route path="/vocacional" element={<Navigate to="/" replace />} />
          <Route path="/vocacional.html" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes></Suspense>
        <FloatingAssistants />
      </div>
    </Router>
  );
}
