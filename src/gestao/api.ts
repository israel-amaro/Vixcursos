// Cliente da API de gestão: cabeçalho anti-CSRF em toda alteração, sem cache, erros legíveis.
export class ErroApi extends Error {
  status: number; code?: string; avisos?: string[]; dados?: Record<string, unknown>;
  constructor(mensagem: string, status: number, code?: string, avisos?: string[], dados?: Record<string, unknown>) { super(mensagem); this.status = status; this.code = code; this.avisos = avisos; this.dados = dados; }
}

let aoPerderSessao: ((code?: string) => void) | null = null;
export function quandoPerderSessao(fn: (code?: string) => void) { aoPerderSessao = fn; }

export async function api<T = unknown>(rota: string, opcoes: { metodo?: string; corpo?: unknown; sinal?: AbortSignal } = {}): Promise<T> {
  const metodo = opcoes.metodo || 'GET';
  let resposta: Response;
  try {
    resposta = await fetch(rota, {
      method: metodo, cache: 'no-store', credentials: 'same-origin', signal: opcoes.sinal,
      headers: { Accept: 'application/json', ...(opcoes.corpo !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(metodo !== 'GET' ? { 'X-QV-Gestao': '1' } : {}) },
      body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ErroApi('Sem conexão com o servidor. Confira a rede e tente novamente.', 0);
  }
  const tipo = resposta.headers.get('content-type') || '';
  const dados = tipo.includes('json') ? await resposta.json().catch(() => ({})) : {};
  if (!resposta.ok) {
    if ((resposta.status === 401 && dados.code === 'sessao') || (resposta.status === 403 && dados.code === 'troca_senha')) aoPerderSessao?.(dados.code);
    throw new ErroApi(dados.error || 'Não foi possível concluir a operação.', resposta.status, dados.code, dados.avisos, dados);
  }
  return dados as T;
}

// Download autenticado (PDF, Excel, CSV): mantém o nome de arquivo do servidor.
export async function baixar(rota: string) {
  const resposta = await fetch(rota, { credentials: 'same-origin', cache: 'no-store' });
  if (!resposta.ok) {
    const dados = await resposta.json().catch(() => ({}));
    throw new ErroApi(dados.error || 'Não foi possível gerar o arquivo.', resposta.status);
  }
  const nome = /filename="?([^";]+)"?/.exec(resposta.headers.get('content-disposition') || '')?.[1] || 'qualifica-vix';
  const url = URL.createObjectURL(await resposta.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Links vindos do servidor ("/admin/turmas/3") viram rotas do roteador com base "/admin".
export const rota = (link: string) => link.replace(/^\/admin(?=\/|$|\?)/, '') || '/';

export const qs =(obj: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

// Formatação pt-BR (datas civis sem fuso; instantes no horário de Vitória).
export const fmt = {
  n: (v?: number | null) => (v === null || v === undefined ? '—' : v.toLocaleString('pt-BR')),
  pct: (v?: number | null, casas = 0) => (v === null || v === undefined || Number.isNaN(v) ? '—' : `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: casas })}%`),
  data: (v?: string | null) => (v ? v.slice(0, 10).split('-').reverse().join('/') : '—'),
  dataCurta: (v?: string | null) => (v ? v.slice(5, 10).split('-').reverse().join('/') : '—'),
  quando: (v?: string | null) => (v ? new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—'),
  relativo: (v?: string | null) => {
    if (!v) return '—';
    const s = (Date.now() - Date.parse(v)) / 1000;
    if (s < 60) return 'agora';
    if (s < 3600) return `há ${Math.floor(s / 60)} min`;
    if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
    if (s < 86400 * 30) return `há ${Math.floor(s / 86400)} d`;
    return fmt.data(new Date(v).toISOString());
  },
  iniciais: (nome: string) => nome.split(/\s+/).filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase(),
};
