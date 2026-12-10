import { Link } from 'react-router-dom';
import Header from '../components/Header';
import Footer from '../components/Footer';
import credits from '../lib/photoCredits.json';
import { vitoriaPlaces } from '../lib/vitoriaPhotos';

const courseLabels: Record<string, string> = {
  panificacao: 'Aula de panificação', confeitaria: 'Aula de confeitaria', 'paineis-eletricos': 'Aula de instalações elétricas',
  informatica: 'Sala de inclusão digital', programacao: 'Aula de informática', costura: 'Oficina de costura',
  administrativo: 'Auxiliar administrativa', manicure: 'Salão-escola de beleza', recepcao: 'Recepção e atendimento',
};
const label = (c: { slug: string; tipo: string }) => (c.tipo === 'vitoria' ? (vitoriaPlaces as Record<string, string>)[c.slug] : courseLabels[c.slug]) || c.slug;

type Credit = { slug: string; tipo: string; titulo: string; autor: string; licenca: string; licenca_url: string; fonte: string };
const folder = (c: Credit) => (c.tipo === 'vitoria' ? 'vitoria' : 'cursos');

export default function Creditos() {
  const list = credits as Credit[];
  const group = (tipo: string) => list.filter(c => c.tipo === tipo);
  return (
    <div className="flex min-h-screen flex-col bg-[var(--canvas)]">
      <Header />
      <main id="conteudo" className="mx-auto w-full max-w-6xl flex-grow px-4 py-14 sm:px-6">
        <p className="text-[13px] font-bold uppercase tracking-wide text-[var(--brand)]">Transparência</p>
        <h1 className="editorial-caps mt-2 text-5xl text-[var(--ink)] sm:text-6xl">Créditos das fotos</h1>
        <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-[var(--ink-soft)]">
          Além das fotos das turmas do próprio programa, o portal usa imagens com licença livre do Wikimedia Commons. Cada uma está listada abaixo com autoria, licença e fonte original. Algumas foram recortadas e comprimidas para a web.
        </p>
        {([['vitoria', 'Paisagens de Vitória (ES)'], ['curso', 'Aulas e formação profissional']] as const).map(([tipo, titulo]) => (
          <section key={tipo} className="mt-12" aria-labelledby={`cred-${tipo}`}>
            <h2 id={`cred-${tipo}`} className="text-xl font-bold text-[var(--ink)]">{titulo}</h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group(tipo).map(c => (
                <li key={c.slug} className="overflow-hidden border border-[var(--line)] bg-white">
                  <img src={`/imagem/${folder(c)}/${c.slug}-640.webp`} alt="" loading="lazy" className="aspect-[3/2] w-full object-cover" />
                  <div className="p-4 text-[14px] leading-relaxed text-[var(--ink-soft)]">
                    <p className="font-semibold text-[var(--ink)]">{label(c)}</p>
                    <p className="text-[13px]">Arquivo: {c.titulo.replace(/\.(jpe?g|png)$/i, '')}</p>
                    <p>Autoria: {c.autor || 'não informada'}</p>
                    <p>Licença: {c.licenca_url ? <a className="underline underline-offset-2" href={c.licenca_url} target="_blank" rel="noopener noreferrer">{c.licenca}</a> : c.licenca}</p>
                    <a className="mt-1 inline-block font-semibold text-[var(--brand)] underline-offset-2 hover:underline" href={c.fonte} target="_blank" rel="noopener noreferrer">Ver no Wikimedia Commons ↗</a>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="mt-12"><Link to="/" className="font-semibold text-[var(--brand)] underline-offset-4 hover:underline">Voltar ao início</Link></p>
      </main>
      <Footer />
    </div>
  );
}
