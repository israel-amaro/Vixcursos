import { lazy, StrictMode, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import './gestao.css';
import { api, quandoPerderSessao } from './api';
import type { Sessao } from './ui';
import { EsqueletoPagina, ProvedorAvisos, ProvedorConfirmacao, SessaoCtx, useSessao as useMemoSessao } from './ui';
import Shell from './Shell';
import { Entrar, RecuperarSenha, RedefinirSenha, TrocaObrigatoria } from './Entrar';

const VisaoGeral = lazy(() => import('./paginas/VisaoGeral'));
const Pendencias = lazy(() => import('./paginas/Pendencias'));
const Inscricoes = lazy(() => import('./paginas/Inscricoes'));
const ListaEspera = lazy(() => import('./paginas/ListaEspera'));
const Cidadaos = lazy(() => import('./paginas/Cidadaos'));
const CidadaoFicha = lazy(() => import('./paginas/CidadaoFicha'));
const Chatbot = lazy(() => import('./paginas/Chatbot'));
const Cursos = lazy(() => import('./paginas/Cursos'));
const Turmas = lazy(() => import('./paginas/Turmas'));
const TurmaDetalhe = lazy(() => import('./paginas/TurmaDetalhe'));
const TurmaAssistente = lazy(() => import('./paginas/TurmaAssistente'));
const Calendario = lazy(() => import('./paginas/Calendario'));
const Frequencia = lazy(() => import('./paginas/Frequencia'));
const Certificados = lazy(() => import('./paginas/Certificados'));
const Instrutores = lazy(() => import('./paginas/Instrutores'));
const Relatorios = lazy(() => import('./paginas/Relatorios'));
const Indicadores = lazy(() => import('./paginas/Indicadores'));
const Equipe = lazy(() => import('./paginas/Equipe'));
const Auditoria = lazy(() => import('./paginas/Auditoria'));
const Configuracoes = lazy(() => import('./paginas/Configuracoes'));

document.body.classList.add('g-body');

function Inicio() {
  const { pode } = useMemoSessao();
  if (pode('painel.ver')) return <VisaoGeral />;
  if (pode('frequencia.registrar')) return <Navigate to="/frequencia" replace />;
  return <Navigate to="/turmas" replace />;
}

function App() {
  const [sessao, setSessao] = useState<Sessao | null | undefined>(undefined);
  const navegar = useNavigate();
  const carregar = useCallback(async () => {
    try { setSessao(await api<Sessao>('/api/gestao/eu')); } catch { setSessao(null); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { quandoPerderSessao(code => { if (code === 'troca_senha') carregar(); else { setSessao(null); navegar('/entrar', { replace: true }); } }); }, [carregar, navegar]);
  const valor = useMemo(() => ({ sessao: sessao || null, pode: (p: string) => Boolean(sessao?.permissoes.includes(p)), recarregar: carregar }), [sessao, carregar]);
  if (sessao === undefined) return <div style={{ padding: 40 }} aria-busy="true"><EsqueletoPagina /></div>;
  const entrar = async () => { await carregar(); navegar('/', { replace: true }); };
  return <SessaoCtx.Provider value={valor}>
    <Routes>
      <Route path="/entrar" element={sessao ? <Navigate to="/" replace /> : <Entrar aoEntrar={entrar} />} />
      <Route path="/recuperar-senha" element={<RecuperarSenha />} />
      <Route path="/redefinir-senha" element={<RedefinirSenha />} />
      <Route path="*" element={!sessao ? <Navigate to="/entrar" replace /> : sessao.usuario.precisa_trocar_senha ? <TrocaObrigatoria aoConcluir={carregar} /> :
        <Shell><Suspense fallback={<EsqueletoPagina />}><Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/pendencias" element={<Pendencias />} />
          <Route path="/inscricoes" element={<Inscricoes />} />
          <Route path="/lista-de-espera" element={<ListaEspera />} />
          <Route path="/cidadaos" element={<Cidadaos />} />
          <Route path="/cidadaos/:id" element={<CidadaoFicha />} />
          <Route path="/chatbot" element={<Chatbot />} />
          <Route path="/cursos" element={<Cursos />} />
          <Route path="/turmas" element={<Turmas />} />
          <Route path="/turmas/nova" element={<TurmaAssistente />} />
          <Route path="/turmas/:id/editar" element={<TurmaAssistente />} />
          <Route path="/turmas/:id" element={<TurmaDetalhe />} />
          <Route path="/calendario" element={<Calendario />} />
          <Route path="/frequencia" element={<Frequencia />} />
          <Route path="/certificados" element={<Certificados />} />
          <Route path="/instrutores" element={<Instrutores />} />
          <Route path="/relatorios" element={<Relatorios />} />
          <Route path="/indicadores" element={<Indicadores />} />
          <Route path="/equipe" element={<Equipe />} />
          <Route path="/auditoria" element={<Auditoria />} />
          <Route path="/configuracoes" element={<Configuracoes />} />
          <Route path="*" element={<div className="g-vazio"><h3>Página não encontrada</h3><p>O endereço não existe ou mudou.</p></div>} />
        </Routes></Suspense></Shell>} />
    </Routes>
  </SessaoCtx.Provider>;
}

createRoot(document.getElementById('gestao')!).render(<StrictMode><BrowserRouter basename="/admin"><ProvedorAvisos><ProvedorConfirmacao><App /></ProvedorConfirmacao></ProvedorAvisos></BrowserRouter></StrictMode>);
