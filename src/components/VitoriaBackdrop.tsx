// Ilustrações em traço de cartões-postais de Vitória (ES), usadas como fundo decorativo.
// "light": traço azul sobre branco (some no fundo claro com multiply).
// "dark": traço azul sobre preto (some no fundo escuro com screen).
const art = {
  palacio: { src: '/imagem/palacioanchieta.webp', tone: 'light', label: 'Palácio Anchieta' },
  ponte: { src: '/imagem/terceira_ponte.webp', tone: 'light', label: 'Terceira Ponte' },
  praca: { src: '/imagem/pracadopapa.webp', tone: 'dark', label: 'Praça do Papa' },
  santuario: { src: '/imagem/santuario.webp', tone: 'dark', label: 'Santuário de Santo Antônio' },
} as const;

export type VitoriaArt = keyof typeof art;

export default function VitoriaBackdrop({ name, className = '', caption = false }: { name: VitoriaArt; className?: string; caption?: boolean }) {
  const item = art[name];
  return (
    <div className={`vitoria-backdrop vitoria-backdrop-${item.tone} ${className}`} aria-hidden={!caption}>
      <img src={item.src} alt="" loading="lazy" decoding="async" />
      {caption && <span className="vitoria-backdrop-caption">{item.label} · Vitória (ES)</span>}
    </div>
  );
}
