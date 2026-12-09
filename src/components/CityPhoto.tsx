import { vitoriaPhoto, type VitoriaPhotoName } from '../lib/vitoriaPhotos';

// Fotografia de Vitória como fundo, com véu na cor da marca para garantir a leitura do conteúdo.
// tone="deep": azul institucional forte (texto branco). tone="side": véu forte à esquerda, foto visível à direita.
export default function CityPhoto({ name, tone = 'deep', caption = true, className = '', priority = false }: {
  name: VitoriaPhotoName; tone?: 'deep' | 'side' | 'soft'; caption?: boolean; className?: string; priority?: boolean;
}) {
  const photo = vitoriaPhoto(name);
  return (
    <div className={`city-photo city-photo-${tone} ${className}`} aria-hidden="true">
      <img src={photo.src} srcSet={photo.srcSet} sizes="100vw" style={{ objectPosition: photo.focus }} alt="" loading={priority ? 'eager' : 'lazy'} decoding="async" fetchPriority={priority ? 'high' : 'auto'} />
      {caption && <span className="city-photo-caption">{photo.place} · Vitória (ES)</span>}
    </div>
  );
}
