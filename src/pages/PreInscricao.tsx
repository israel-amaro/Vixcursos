import { lazy, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, MapPin, MessageCircle } from 'lucide-react';
import { carregarCatalogo, formatarData, interpretarVinculo, normalizar } from '../lib/inscricaoChat';
import type { Envio, Oferta, Vinculo } from '../lib/inscricaoChat';
import './inscricao-chat.css';
import { vitoriaPhoto } from '../lib/vitoriaPhotos';

const Cadastro = lazy(() => import('./InscricaoCadastral'));
const prazo = 30 * 60 * 1000;
const storage = 'qualifica-vix.conversa.v1';
type Etapa = 'vinculo' | 'inelegivel' | 'escolha' | 'oferta' | 'nome' | 'email' | 'revisao' | 'concluida' | 'cadastro';
type Catalogo = Awaited<ReturnType<typeof carregarCatalogo>>;

interface Conversa {
  etapa: Etapa;
  curso: number;
  vinculo?: Vinculo;
  nome: string;
  email: string;
  nomeCurso: string;
  chave: string;
  sessao?: string;
  protocolo?: string;
  envio?: Envio;
}
function nova(curso: number): Conversa {
  return { etapa: 'vinculo', curso, nome: '', email: '', nomeCurso: '', chave: crypto.randomUUID(), sessao: crypto.randomUUID() };
}
// Telemetria anônima do atendimento (sem nome, e-mail ou texto digitado): alimenta a Central do chatbot da gestão.
const ETAPA_TELEMETRIA: Partial<Record<Etapa, string>> = { vinculo: 'inicio', escolha: 'escolha', oferta: 'curso', nome: 'dados', email: 'dados', revisao: 'confirmacao', inelegivel: 'inelegivel' };
function registrarEtapa(sessao: string | undefined, etapa: Etapa, curso: number) {
  const nome = ETAPA_TELEMETRIA[etapa];
  if (!sessao || !nome) return;
  try {
    fetch('/api/chat/eventos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ sessao, etapa: nome, curso_id: curso || undefined }) }).catch(() => {});
  } catch { /* telemetria nunca interrompe a conversa */ }
}
function retomar(rota: string, demo: boolean) {
  const vazia = () => nova(Number(rota) || 0);
  if (!demo) return vazia();
  try {
    const memoria = JSON.parse(sessionStorage.getItem(storage) || 'null');
    if (memoria?.rota === rota && memoria.ate > Date.now() && typeof memoria.dados?.chave === 'string' &&
        ['vinculo','inelegivel','escolha','oferta','nome','email','revisao','concluida'].includes(memoria.dados.etapa)) return { sessao: crypto.randomUUID(), ...memoria.dados } as Conversa;
  } catch { /* A navegação continua mesmo em armazenamento restrito. */ }
  return vazia();
}

function ResumoOferta({ curso }: { curso: Oferta }) {
  const linhas = [
    ['Modalidade', curso.modalidade], ['Local', curso.local],
    ['Início das inscrições', formatarData(curso.data_abertura_inscricao)],
    ['Fim das inscrições', formatarData(curso.data_encerramento_inscricao)],
    ['Início do curso', formatarData(curso.data_inicio)], ['Fim do curso', formatarData(curso.data_termino)],
    ['Vagas livres', String(curso.vagas_disponiveis)], ['Requisitos específicos', curso.pre_requisitos || 'Sem requisito adicional registrado'],
  ];
  return <dl className="qv-ficha">{linhas.map(([rotulo, valor]) =>
    <div key={rotulo}><dt>{rotulo}</dt><dd>{valor || 'Não informado'}</dd></div>)}</dl>;
}

function ConversaCurso({ inicial, rota }: { inicial: Catalogo; rota: string }) {
  const [catalogo, setCatalogo] = useState(inicial);
  const [c, setC] = useState(() => retomar(rota, inicial.demo));
  const [texto, setTexto] = useState('');
  const [busca, setBusca] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const trava = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [verFicha, setVerFicha] = useState(false);
  const curso = catalogo.ofertas.find(o => o.id === c.curso);
  const ofertas = catalogo.ofertas.filter(o => o.aceita_inscricoes && o.vagas_disponiveis > 0);
  const visiveis = ofertas.filter(o => normalizar(o.nome + ' ' + (o.categoria || '')).includes(normalizar(busca)));
  const linkCatalogo = '/#cursos-section';

  function atualizar(dados: Partial<Conversa>) {
    setC(prev => ({ ...prev, ...dados }));
    setAviso(''); setTexto(''); setConfirmarSaida(false); setVerFicha(false);
  }
  useEffect(() => {
    if (!catalogo.demo) return;
    const expirar = () => {
      try { sessionStorage.removeItem(storage); } catch { /* sem armazenamento */ }
      setC(nova(Number(rota) || 0)); setTexto(''); setBusca(''); setConfirmarSaida(false);
      setAviso('O prazo da conversa terminou. Confirme seu vínculo para continuar.');
    };
    const ate = Date.now() + prazo;
    try { sessionStorage.setItem(storage, JSON.stringify({ rota, ate, dados: c })); } catch { /* modo privado */ }
    const timer = window.setTimeout(expirar, prazo);
    return () => window.clearTimeout(timer);
  }, [c, rota, catalogo.demo]);
  useEffect(() => { titulo.current?.focus({ preventScroll: true }); }, [c.etapa]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { registrarEtapa(c.sessao, c.etapa, c.curso); }, [c.etapa, c.sessao]);
  async function recarregar() {
    const atualizado = await carregarCatalogo(AbortSignal.timeout(10000));
    if (atualizado.demo !== inicial.demo) throw new Error('Ambiente alterado');
    setCatalogo(atualizado); return atualizado;
  }
  function trocar() {
    setBusca(''); atualizar({ etapa: 'escolha', curso: 0, nomeCurso: '', envio: undefined, chave: crypto.randomUUID() });
  }
  function declarar(v: Vinculo | 'nenhum') {
    // Sem vínculo, nenhum dado pessoal é coletado; a turma escolhida fica guardada caso a pessoa corrija a resposta.
    if (v === 'nenhum') { atualizar({ ...nova(c.curso), sessao: c.sessao, etapa: 'inelegivel' }); return; }
    const escolhida = curso?.aceita_inscricoes && curso.vagas_disponiveis > 0;
    atualizar({ vinculo: v, etapa: escolhida ? 'oferta' : 'escolha', nomeCurso: escolhida ? curso.nome : '', curso: escolhida ? curso.id : 0 });
    if (c.curso && !escolhida) setAviso('A turma selecionada está indisponível. Você pode escolher outra oferta.');
  }
  function selecionar(o: Oferta) { atualizar({ curso: o.id, nomeCurso: o.nome, etapa: 'oferta', chave: crypto.randomUUID(), envio: undefined }); }
  function responder() {
    const valor = texto.trim();
    if (!valor) return;
    if (c.etapa === 'vinculo') {
      const vinculo = interpretarVinculo(valor);
      if (vinculo) declarar(vinculo);
      else setAviso('Qual das opções abaixo descreve seu vínculo com o município de Vitória, no Espírito Santo?');
    } else if (c.etapa === 'nome') {
      // Mesmas regras do servidor (server/chat-enrollment.js).
      if (valor.length < 2 || valor.length > 120 || !/\p{L}/u.test(valor) || /[\p{C}<>]/u.test(valor)) { setAviso('Informe um nome fictício de 2 a 120 caracteres, sem os símbolos < e >.'); return; }
      atualizar({ nome: valor, etapa: 'email' });
    } else if (c.etapa === 'email') {
      if (!/^[a-z0-9][a-z0-9._+-]{0,63}@example\.com$/.test(valor.toLowerCase())) { setAviso('Use um endereço fictício que termine em @example.com.'); return; }
      atualizar({ email: valor.toLowerCase(), etapa: 'revisao' });
    }
  }
  async function confirmar() {
    if (trava.current || !c.vinculo) return;
    trava.current = true; setOcupado(true); setAviso('');
    const envio: Envio = c.envio || { chave: c.chave, curso_id: c.curso, nome: c.nome, email: c.email, vinculo: c.vinculo, confirmado: true };
    setC(prev => ({ ...prev, envio }));
    try {
      const resposta = await fetch('/api/chat/inscricoes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...envio, sessao: c.sessao }), signal: AbortSignal.timeout(12000), cache: 'no-store' });
      const resultado = await resposta.json();
      if (!resposta.ok) {
        if ([400,403,404,409,422].includes(resposta.status)) {
          setC(prev => ({ ...prev, envio: undefined }));
          setAviso(typeof resultado?.error === 'string' ? resultado.error : 'A inscrição foi recusada. Revise a turma e seus dados.');
          await recarregar().catch(() => {});
          return;
        }
        throw new Error('Resposta indisponível');
      }
      if (!/^QV-[A-Za-z0-9-]+$/.test(resultado?.protocolo || '') || resultado.curso_id !== envio.curso_id) throw new Error('Confirmação incompleta');
      atualizar({ etapa: 'concluida', nome: '', email: '', protocolo: resultado.protocolo, envio: undefined });
    } catch {
      setAviso('Ainda não recebemos uma confirmação válida. Tente confirmar novamente com os mesmos dados para recuperar o resultado.');
    } finally { trava.current = false; setOcupado(false); }
  }

  if (c.etapa === 'cadastro' && !inicial.demo && c.curso && c.vinculo) return <Cadastro cursoSelecionado={String(c.curso)} />;
  const fase = ['vinculo','inelegivel'].includes(c.etapa) ? 0 : ['escolha','oferta'].includes(c.etapa) ? 1 : c.etapa === 'concluida' ? 3 : 2;
  const perguntas: Record<Etapa,string> = {
    vinculo: 'Você mora ou trabalha em Vitória?', inelegivel: 'Esta oferta exige vínculo com Vitória.',
    escolha: 'O que você gostaria de aprender?', oferta: c.nomeCurso || 'Confira a turma',
    nome: 'Que nome fictício vamos usar?', email: 'Qual é o e-mail de teste?', revisao: 'Vamos conferir sua inscrição?',
    concluida: 'Inscrição registrada', cadastro: 'Cadastro',
  };
  const mostrarCampo = ['nome','email','vinculo'].includes(c.etapa);
  // Transcrição das respostas já dadas, reconstruída do estado da conversa (nada além do que a pessoa informou).
  const ordem: Etapa[] = ['vinculo','escolha','oferta','nome','email','revisao','concluida'];
  const passou = (e: Etapa) => ordem.indexOf(c.etapa) > ordem.indexOf(e);
  const historico: [string, string][] = [];
  if (c.vinculo && c.etapa !== 'inelegivel') historico.push(['Você mora ou trabalha em Vitória?', c.vinculo === 'morador' ? 'Moro em Vitória.' : 'Trabalho em Vitória.']);
  if (c.nomeCurso && passou('oferta')) historico.push(['Qual turma você escolheu?', c.nomeCurso]);
  if (c.nome && passou('nome')) historico.push(['Nome fictício', c.nome]);
  if (c.email && passou('email')) historico.push(['E-mail de teste', c.email]);
  function reiniciar() { setC(nova(0)); setTexto(''); setAviso(''); setBusca(''); setVerFicha(false); setConfirmarSaida(false); }
  return <main className="qv-atendimento">
    <header className="qv-at-top"><Link to="/" aria-label="Qualifica Vix, página inicial">Qualifica <b>Vix</b></Link><Link to={linkCatalogo}><ArrowLeft size={16}/> Catálogo</Link></header>
    <div className="qv-at-layout">
      <aside className="qv-at-aside"><p className="qv-tipo">Atendimento ao cidadão</p><h1>Inscrição pelo chat</h1>
        <p>Escolha uma turma e acompanhe a confirmação da sua inscrição.</p>
        <ol aria-label="Etapas da inscrição">{['Vínculo com Vitória','Escolha da turma','Dados e confirmação','Protocolo'].map((label,i) =>
          <li key={label} aria-current={fase === i ? 'step' : undefined}><span>{i < fase ? <Check size={14}/> : i+1}</span>{label}</li>)}</ol>
        <p className="qv-local"><MapPin size={16}/> Vitória, Espírito Santo</p>
        <figure className="qv-cidade"><img src={vitoriaPhoto('ilha-do-boi').src} srcSet={vitoriaPhoto('ilha-do-boi').srcSet} sizes="300px" alt="Casas e vegetação da Ilha do Boi, às margens da baía de Vitória." loading="lazy" />
          <figcaption>Ilha do Boi<small>Vitória (ES)</small></figcaption></figure>
      </aside>
      <section className="qv-dialogo" aria-label="Conversa de inscrição">
        <div className="qv-dialogo-top"><span className="qv-bot-icon"><MessageCircle size={21}/></span><div><strong>Assistente de inscrição</strong><small>{inicial.demo ? 'Demonstração com dados fictícios' : 'Qualifica Vix'}</small></div></div>
        <div className="qv-dialogo-body">
          {historico.length > 0 && c.etapa !== 'concluida' && <div className="qv-historico" aria-label="Respostas anteriores">{historico.map(([pergunta, resposta]) =>
            <div key={pergunta} style={{ display: 'contents' }}><p className="qv-balao bot">{pergunta}</p><p className="qv-balao eu">{resposta}</p></div>)}</div>}
          <p className="qv-tipo">Etapa {fase+1} de 4</p><h2 ref={titulo} tabIndex={-1}>{perguntas[c.etapa]}</h2>
          {c.etapa === 'vinculo' && <><p>Olá! Os cursos são exclusivos para quem mora ou trabalha no município de Vitória (ES). Qual é o seu vínculo?</p>
            <div className="qv-acoes">{([['morador','Moro em Vitória'],['trabalhador','Trabalho em Vitória'],['nenhum','Nenhum dos dois']] as const).map(([v,label])=>
              <button key={v} onClick={()=>declarar(v)}>{label}<ChevronRight size={16}/></button>)}</div></>}
          {c.etapa === 'inelegivel' && <><p>Agradecemos seu interesse. Se você mora em outra cidade e trabalha em Vitória, pode se inscrever como trabalhador. Sem nenhum desses vínculos, a inscrição termina aqui.</p><button className="qv-sec" onClick={()=>atualizar({ ...nova(c.curso), etapa: 'vinculo' })}>Corrigir meu vínculo</button></>}
          {c.etapa === 'escolha' && <><p>Estas turmas estão com inscrições abertas e vagas disponíveis.</p>
            <label className="qv-campo">Buscar por curso ou área<input value={busca} onChange={e=>setBusca(e.target.value)} type="search" placeholder="Ex. informática"/></label>
            <div className="qv-acoes">{visiveis.map(o=><button onClick={()=>selecionar(o)} key={o.id}><span><strong>{o.nome}</strong><small>{o.modalidade || 'Modalidade não informada'} · {o.vagas_disponiveis} vagas</small></span><ChevronRight size={16}/></button>)}</div>
            {!visiveis.length && <p role="status">{busca ? 'Nenhuma turma corresponde à sua busca.' : 'Nenhuma oferta está disponível para inscrição no momento.'}</p>}
            <button className="qv-sec" onClick={()=>{void recarregar().then(()=>setAviso('Lista de turmas atualizada.')).catch(()=>setAviso('A atualização falhou. Tente novamente.'));}}>Atualizar turmas</button></>}
          {c.etapa === 'oferta' && <>{curso && <ResumoOferta curso={curso}/>}<p>Para seguir, confirme que deseja esta turma.</p>
            <button className="qv-pri" disabled={!curso?.aceita_inscricoes} onClick={()=>atualizar({ etapa: inicial.demo ? 'nome' : 'cadastro' })}>Escolher esta turma <ArrowRight size={16}/></button></>}
          {c.etapa === 'nome' && <p>Use dados de uma pessoa fictícia. O nome e o e-mail de teste identificam a inscrição no banco local e no painel de gestão. O chat guarda a conversa nesta aba por até 30 minutos de inatividade.</p>}
          {c.etapa === 'email' && <p>Use um endereço terminado em <strong>@example.com</strong>. A demonstração registra o e-mail apenas para identificar inscrições repetidas. Nenhuma mensagem será enviada.</p>}
          {mostrarCampo && <form onSubmit={e=>{e.preventDefault(); responder();}}>
            <label className="qv-campo">{c.etapa === 'vinculo' ? 'Ou escreva seu vínculo' : c.etapa === 'nome' ? 'Nome fictício' : 'E-mail fictício'}
              <input value={texto} maxLength={c.etapa === 'nome' ? 120 : 80} onChange={e=>setTexto(e.target.value)} type={c.etapa === 'email' ? 'email' : 'text'} autoComplete="off" />
            </label><button className="qv-pri" disabled={!texto.trim()} type="submit">Enviar resposta <ArrowRight size={16}/></button></form>}
          {c.etapa === 'nome' && <button className="qv-sec" onClick={()=>atualizar({ nome: 'Pessoa de Demonstração', etapa:'email' })}>Usar nome de exemplo</button>}
          {c.etapa === 'email' && <button className="qv-sec" onClick={()=>atualizar({ email: 'participante.'+c.chave.slice(0,12)+'@example.com', etapa:'revisao' })}>Gerar e-mail de exemplo</button>}
          {c.etapa === 'revisao' && <><dl className="qv-ficha"><div><dt>Turma</dt><dd>{c.nomeCurso}</dd></div><div><dt>Vínculo declarado</dt><dd>{c.vinculo==='morador' ? 'Mora em Vitória' : 'Trabalha em Vitória'}</dd></div><div><dt>Nome fictício</dt><dd>{c.nome}</dd></div><div><dt>E-mail de teste</dt><dd>{c.email}</dd></div></dl>
            <p>Ao confirmar, você autoriza o registro destes dados fictícios para esta turma.</p><button className="qv-pri" disabled={ocupado} onClick={confirmar}>{ocupado ? 'Confirmando…' : 'Confirmar inscrição'} <Check size={16}/></button>
            {!c.envio && <button className="qv-sec" onClick={()=>atualizar({ etapa:'nome', chave:crypto.randomUUID() })}>Corrigir dados</button>}</>}
          {c.etapa === 'concluida' && <><p>Sua inscrição na turma <strong>{c.nomeCurso}</strong> foi registrada no ambiente de demonstração. Guarde o protocolo.</p>
            <div className="qv-protocolo"><small>Protocolo da inscrição</small><strong>{c.protocolo}</strong></div><Link className="qv-pri" to={linkCatalogo}>Voltar ao catálogo <BookOpen size={16}/></Link><button className="qv-sec" onClick={reiniciar}>Iniciar outra inscrição</button></>}
          {aviso && <p className="qv-aviso" role="status">{aviso}</p>}
          {!['vinculo','inelegivel','concluida'].includes(c.etapa) && !c.envio && <div className="qv-ajustes">
            {curso && !['oferta','escolha'].includes(c.etapa) && <button className="qv-sec" onClick={()=>setVerFicha(!verFicha)} aria-expanded={verFicha}>{verFicha ? 'Ocultar detalhes' : 'Consultar detalhes da turma'}</button>}
            {c.etapa!=='escolha' && <button className="qv-sec" onClick={trocar}>Trocar de turma</button>}
            <button className="qv-sec" onClick={()=>setConfirmarSaida(!confirmarSaida)}>Cancelar conversa</button>
            {verFicha && curso && <ResumoOferta curso={curso}/>}
            {confirmarSaida && <div><p>Deseja descartar esta conversa e começar de novo?</p><button className="qv-sec" onClick={reiniciar}>Sim, descartar</button><button className="qv-sec" onClick={()=>setConfirmarSaida(false)}>Continuar conversa</button></div>}
          </div>}
        </div>
      </section>
    </div>
  </main>;
}

export default function PreInscricao() {
  const { id = 'escolher' } = useParams();
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [erro, setErro] = useState(false);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setErro(false); setCatalogo(null);
    carregarCatalogo(AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
      .then(dados=>{if (!controller.signal.aborted) setCatalogo(dados);})
      .catch(()=>{if (!controller.signal.aborted) setErro(true);});
    return ()=>controller.abort();
  }, [vez]);
  if (!catalogo) return <main className="qv-at-estado"><h1>Inscrição pelo chat</h1><p role="status">{erro ? 'O serviço de inscrição está indisponível.' : 'Consultando as turmas disponíveis…'}</p>
    {erro && <button className="qv-pri" onClick={()=>setVez(v=>v+1)}>Tentar novamente</button>}<Link to="/">Voltar ao portal</Link></main>;
  if (!catalogo.demo && /^\d+$/.test(id) && !catalogo.ofertas.find(c=>c.id === Number(id))?.aceita_inscricoes) return <main className="qv-at-estado"><h1>Inscrições Encerradas</h1><p>A turma está indisponível para inscrição.</p><Link to="/#cursos-section">Consultar catálogo</Link></main>;
  return <ConversaCurso key={id} inicial={catalogo} rota={id}/>;
}

