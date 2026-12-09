import { BookOpen } from 'lucide-react';

export default function BrandLogo({ className = '' }: { className?: string }) {
  return <span className={'q-wordmark ' + className}>
    <span className="q-mark" aria-hidden="true"><BookOpen strokeWidth={2} size={24} /></span>
    <span>Qualifica <b>Vix</b></span>
  </span>;
}
