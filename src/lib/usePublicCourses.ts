import { useEffect, useState } from 'react';

export function usePublicCourses<T>() {
  const [courses, setCourses] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        const response = await fetch('/api/cursos-public', { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data) || data.some(c => !c || !Number.isInteger(c.id) || typeof c.nome !== 'string')) throw new Error();
        if (!controller.signal.aborted) { setCourses(data); setError(''); }
      } catch {
        if (!controller.signal.aborted) { setCourses([]); setError('Não foi possível consultar as turmas. Verifique a conexão e tente novamente.'); }
      } finally { pending = false; if (!controller.signal.aborted) setLoading(false); }
    }
    const onVisible = () => { if (!document.hidden) void refresh(); };
    void refresh();
    const timer = window.setInterval(onVisible, 30000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible); };
  }, [attempt]);
  return { courses, loading, error, retry: () => { setLoading(true); setError(''); setAttempt(n => n + 1); } };
}
