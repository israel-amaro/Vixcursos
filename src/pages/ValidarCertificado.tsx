// Validação pública de certificados do Qualifica Vix: confere o código (ou o QR Code) no registro da Prefeitura.
// Mostra apenas o nome abreviado do participante; nenhum dado de contato ou documento é exibido.
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CircleCheck, CircleX, QrCode, SearchX, ShieldCheck, TriangleAlert } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';

type Resposta = {
  valido: boolean; status?: 'valido' | 'revogado'; codigo?: string; participante?: string; curso?: string; carga_horaria?: number | null;
  periodo_inicio?: string; periodo_fim?: string; turma?: string; emitido_em?: string; demonstrativo?: boolean; revogado_em?: string; motivo_revogacao?: string; mensagem?: string;
};
type Estado = { fase: 'ocioso' } | { fase: 'carregando'; codigo: string } | { fase: 'resultado'; dados: Resposta } | { fase: 'nao_encontrado'; codigo: string; mensagem: string } | { fase: 'erro'; codigo: string };

const FORMATO = /^QV-[A-Z2-9]{4}-[A-Z2-9]{4}$/;
// Maiúsculas, sem caracteres estranhos e com os hífens inseridos: "ab12cd34" -> "QV-AB12-CD34".
function formatarCodigo(valor: string) {
  const bruto = valor.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if ('QV'.startsWith(bruto)) return bruto;
  const corpo = (bruto.startsWith('QV') ? bruto.slice(2) : bruto).slice(0, 8);
  return `QV-${corpo.slice(0, 4)}${corpo.length > 4 ? `-${corpo.slice(4)}` : ''}`;
}
const data = (d?: string) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—');
const instante = (d?: string) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'long', year: 'numeric' }) : '—');

export default function ValidarCertificado() {
  const { codigo: param } = useParams();
  const navegar = useNavigate();
  const [codigo, setCodigo] = useState(() => formatarCodigo(param || ''));
  const [erroCampo, setErroCampo] = useState('');
  const [estado, setEstado] = useState<Estado>({ fase: 'ocioso' });
  const [versao, setVersao] = useState(0);
  const resultadoRef = useRef<HTMLDivElement>(null);
  const idCampo = useId();

  useEffect(() => { document.title = 'Validar certificado · Qualifica Vix'; }, []);

  useEffect(() => {
    const c = formatarCodigo(param || '');
    setCodigo(c);
    if (!param) { setEstado({ fase: 'ocioso' }); return; }
    if (!FORMATO.test(c)) { setEstado({ fase: 'nao_encontrado', codigo: c, mensagem: 'O código informado não está no formato QV-XXXX-XXXX.' }); return; }
    const ctrl = new AbortController();
    setEstado({ fase: 'carregando', codigo: c });
    fetch(`/api/certificados/validar/${encodeURIComponent(c)}`, { headers: { Accept: 'application/json' }, signal: ctrl.signal, cache: 'no-store' })
      .then(async r => {
        const dados: Resposta = await r.json().catch(() => ({ valido: false }));
        if (r.status === 404) setEstado({ fase: 'nao_encontrado', codigo: c, mensagem: dados.mensagem || 'Código não encontrado. Confira os caracteres e tente novamente.' });
        else if (!r.ok) setEstado({ fase: 'erro', codigo: c });
        else setEstado({ fase: 'resultado', dados });
      })
      .catch(e => { if (e.name !== 'AbortError') setEstado({ fase: 'erro', codigo: c }); });
    return () => ctrl.abort();
  }, [param, versao]);

  useEffect(() => { if (estado.fase !== 'ocioso' && estado.fase !== 'carregando') resultadoRef.current?.focus({ preventScroll: false }); }, [estado.fase]);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!FORMATO.test(codigo)) { setErroCampo('Digite o código completo no formato QV-XXXX-XXXX (letras e números, sem 0, 1, I ou O).'); return; }
    setErroCampo('');
    if (codigo === formatarCodigo(param || '')) setVersao(v => v + 1);
    else navegar(`/validar/${codigo}`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--canvas)]">
      <Header />
      <main id="conteudo" className="mx-auto w-full max-w-3xl flex-grow px-4 py-14 sm:px-6">
        <p className="text-[13px] font-bold uppercase tracking-wide text-[var(--brand)]">Autenticidade</p>
        <h1 className="editorial-caps mt-2 text-5xl text-[var(--ink)] sm:text-6xl">Validar certificado</h1>
        <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-[var(--ink-soft)]">
          Confira se um certificado do Qualifica Vix foi emitido pela Prefeitura de Vitória. Digite o código impresso no certificado ou aponte a câmera para o QR Code.
        </p>

        <form onSubmit={enviar} noValidate className="mt-8 border border-[var(--line)] bg-white p-5 sm:p-6" aria-describedby={`${idCampo}-ajuda`}>
          <label htmlFor={idCampo} className="block text-[14px] font-semibold text-[var(--ink)]">Código do certificado</label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input id={idCampo} value={codigo} onChange={e => { setCodigo(formatarCodigo(e.target.value)); setErroCampo(''); }}
              inputMode="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} placeholder="QV-XXXX-XXXX"
              aria-invalid={Boolean(erroCampo)} aria-describedby={`${idCampo}-ajuda${erroCampo ? ` ${idCampo}-erro` : ''}`}
              className="h-12 w-full flex-1 border border-[var(--line)] bg-white px-4 font-mono text-[18px] tracking-[0.12em] text-[var(--ink)] outline-none transition-colors placeholder:text-[#a3a69c] focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/25 aria-[invalid=true]:border-[var(--vitoria-red)]" />
            <button type="submit" disabled={estado.fase === 'carregando'} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-7 text-[15px] font-semibold text-white transition-colors hover:bg-[var(--brand-press)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 disabled:opacity-60">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" /> {estado.fase === 'carregando' ? 'Consultando…' : 'Validar'}
            </button>
          </div>
          <p id={`${idCampo}-ajuda`} className="mt-2 flex items-center gap-2 text-[13px] text-[var(--ink-soft)]"><QrCode className="h-4 w-4 flex-shrink-0" aria-hidden="true" /> O código fica no rodapé do certificado, ao lado do QR Code. Os hífens são inseridos automaticamente.</p>
          {erroCampo && <p id={`${idCampo}-erro`} role="alert" className="mt-2 text-[14px] font-semibold text-[#b42318]">{erroCampo}</p>}
        </form>

        <div ref={resultadoRef} tabIndex={-1} aria-live="polite" className="mt-6 outline-none">
          {estado.fase === 'carregando' && <div className="border border-[var(--line)] bg-white p-6" aria-busy="true">
            <div className="h-4 w-40 animate-pulse bg-[#e7ebee]" /><div className="mt-4 h-7 w-2/3 animate-pulse bg-[#e7ebee]" /><div className="mt-6 grid gap-3 sm:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <div key={i} className="h-10 animate-pulse bg-[#f0f3f5]" />)}</div>
            <span className="sr-only">Consultando o registro de certificados…</span>
          </div>}
          {estado.fase === 'resultado' && <Resultado dados={estado.dados} />}
          {estado.fase === 'nao_encontrado' && <div className="border border-[var(--line)] border-t-4 border-t-[#8a8d86] bg-white p-6">
            <div className="flex items-start gap-3"><SearchX className="mt-1 h-7 w-7 flex-shrink-0 text-[#6c6e70]" aria-hidden="true" />
              <div><h2 className="text-xl font-bold text-[var(--ink)]">Código não encontrado</h2>
                <p className="mt-1 text-[15px] leading-relaxed text-[var(--ink-soft)]">{estado.mensagem}</p>
                <p className="mt-3 text-[14px] text-[var(--ink-soft)]">Consultado: <span className="font-mono font-semibold text-[var(--ink)]">{estado.codigo || '—'}</span>. Atenção a letras e números parecidos: o código não usa 0, 1, I nem O.</p></div></div>
          </div>}
          {estado.fase === 'erro' && <div className="border border-[var(--line)] border-t-4 border-t-[var(--wait)] bg-white p-6">
            <div className="flex items-start gap-3"><TriangleAlert className="mt-1 h-7 w-7 flex-shrink-0 text-[var(--wait)]" aria-hidden="true" />
              <div><h2 className="text-xl font-bold text-[var(--ink)]">Não foi possível consultar agora</h2>
                <p className="mt-1 text-[15px] text-[var(--ink-soft)]">Verifique sua conexão e tente novamente em instantes.</p>
                <button type="button" onClick={() => setVersao(v => v + 1)} className="mt-3 font-semibold text-[var(--brand)] underline-offset-4 hover:underline">Tentar de novo</button></div></div>
          </div>}
        </div>

        <section className="mt-10 grid gap-4 border-t border-[var(--line)] pt-8 text-[14px] leading-relaxed text-[var(--ink-soft)] sm:grid-cols-2" aria-label="Sobre a validação">
          <div><h2 className="text-[15px] font-bold text-[var(--ink)]">Privacidade</h2><p className="mt-1">A consulta mostra apenas o primeiro nome e as iniciais do participante. Nenhum dado de contato, CPF ou documento é exibido.</p></div>
          <div><h2 className="text-[15px] font-bold text-[var(--ink)]">Certificado revogado</h2><p className="mt-1">Quando a Prefeitura revoga um certificado, o código continua consultável e passa a aparecer como revogado, com o motivo.</p></div>
        </section>
        <p className="mt-10"><Link to="/" className="font-semibold text-[var(--brand)] underline-offset-4 hover:underline">Voltar ao início</Link></p>
      </main>
      <Footer />
    </div>
  );
}

function Resultado({ dados: d }: { dados: Resposta }) {
  const revogado = d.status === 'revogado';
  const demo = Boolean(d.demonstrativo);
  const tom = revogado ? { borda: 'border-t-[#b42318]', cor: 'text-[#b42318]', fundo: 'bg-[#fdecea]' } : demo ? { borda: 'border-t-[var(--wait)]', cor: 'text-[var(--wait)]', fundo: 'bg-[var(--wait-bg)]' } : { borda: 'border-t-[var(--open)]', cor: 'text-[var(--open)]', fundo: 'bg-[var(--open-bg)]' };
  const Icone = revogado ? CircleX : demo ? TriangleAlert : CircleCheck;
  const titulo = revogado ? 'Certificado revogado' : demo ? 'Certificado demonstrativo, sem validade oficial' : 'Certificado válido';
  const texto = revogado ? 'Este certificado foi emitido, mas a Prefeitura de Vitória o revogou. Ele não comprova a conclusão do curso.'
    : demo ? 'O código existe no ambiente de demonstração do Qualifica Vix. Os dados são fictícios e o documento não tem validade oficial.'
      : 'Este certificado foi emitido pela Prefeitura de Vitória no programa Qualifica Vix e está ativo no registro.';
  return <article className={`border border-[var(--line)] border-t-4 ${tom.borda} bg-white`} aria-labelledby="validacao-titulo">
    <div className={`flex items-start gap-3 p-6 ${tom.fundo}`}>
      <Icone className={`mt-0.5 h-8 w-8 flex-shrink-0 ${tom.cor}`} aria-hidden="true" />
      <div>
        <h2 id="validacao-titulo" className={`text-2xl font-bold ${tom.cor}`}>{titulo}</h2>
        <p className="mt-1 text-[15px] leading-relaxed text-[var(--ink)]">{texto}</p>
        {demo && revogado && <p className="mt-2 text-[14px] font-semibold text-[var(--wait)]">Certificado demonstrativo, sem validade oficial.</p>}
      </div>
    </div>
    {revogado && <div className="border-t border-[var(--line)] px-6 py-4 text-[15px]">
      <p><span className="font-semibold text-[var(--ink)]">Revogado em:</span> {instante(d.revogado_em)}</p>
      {d.motivo_revogacao && <p className="mt-1"><span className="font-semibold text-[var(--ink)]">Motivo:</span> {d.motivo_revogacao}</p>}
    </div>}
    <dl className="grid gap-x-8 gap-y-4 border-t border-[var(--line)] p-6 text-[15px] sm:grid-cols-2">
      {([
        ['Participante', d.participante],
        ['Curso', d.curso],
        ['Carga horária', d.carga_horaria ? `${d.carga_horaria} horas` : '—'],
        ['Período', `${data(d.periodo_inicio)} a ${data(d.periodo_fim)}`],
        ['Turma', d.turma],
        ['Emitido em', instante(d.emitido_em)],
      ] as [string, string | undefined][]).map(([rotulo, valor]) => <div key={rotulo}>
        <dt className="text-[13px] font-semibold uppercase tracking-wide text-[var(--ink-soft)]">{rotulo}</dt>
        <dd className="mt-0.5 font-semibold text-[var(--ink)]">{valor || '—'}</dd>
      </div>)}
      <div className="sm:col-span-2">
        <dt className="text-[13px] font-semibold uppercase tracking-wide text-[var(--ink-soft)]">Código</dt>
        <dd className="mt-0.5 font-mono text-[17px] font-semibold tracking-[0.1em] text-[var(--ink)]">{d.codigo}</dd>
      </div>
    </dl>
    <p className="border-t border-[var(--line)] px-6 py-4 text-[13px] text-[var(--ink-soft)]">Por privacidade, o nome aparece abreviado. Para confirmar a identidade, compare com um documento apresentado pelo titular.</p>
  </article>;
}
