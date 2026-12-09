export type Vinculo = 'morador' | 'trabalhador';
export interface Oferta {
  id: number;
  nome: string;
  categoria?: string;
  modalidade?: string;
  local?: string;
  pre_requisitos?: string;
  data_inicio?: string;
  data_termino?: string;
  data_abertura_inscricao?: string;
  data_encerramento_inscricao?: string;
  aceita_inscricoes: boolean;
  situacao_label?: string;
  vagas_disponiveis: number;
}
export interface Envio {
  curso_id: number;
  vinculo: Vinculo;
  nome: string;
  email: string;
  chave: string;
  confirmado: true;
}

export function normalizar(texto: string) {
  return texto.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// Interpret only explicit declarations. A place mentioned in a question is not a declaration.
export function interpretarVinculo(texto: string): Vinculo | 'nenhum' | null {
  const frase = normalizar(texto).replace(/[.,!]/g, '').replace(/\s+/g, ' ');
  if (/\?|\b(se|talvez|sera|posso|acho|ainda nao sei)\b/.test(frase)) return null;
  if (/^(nenhum(a)?( dos dois)?|nenhum vinculo|nao|nao moro (e nao|nem) trabalho (em|na) vitor?ia)$/.test(frase)) return 'nenhum';
  const trechos = frase.split(/\b(?:mas|porem)\b/);
  for (const trecho of trechos.reverse()) {
    const s = trecho.trim();
    if (/^(eu )?(trabalho|trablaho|trabaho|trabalh[oau]) (em|na) vitor?ia( es)?$/.test(s) || s === 'trabalhador') return 'trabalhador';
    if (/^(eu )?(moro|resido) (em|na) vitor?ia( es)?$/.test(s) || s === 'morador') return 'morador';
  }
  return null;
}

export function formatarData(valor?: string) {
  if (!valor) return 'Não informada';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(valor)) return valor;
  const civil = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (civil) return [civil[3], civil[2], civil[1]].join('/');
  const instante = new Date(valor);
  if (Number.isNaN(instante.getTime())) return 'Não informada';
  return instante.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
}

export async function carregarCatalogo(signal: AbortSignal) {
  const [config, ofertas] = await Promise.all([
    fetch('/api/configuracoes-public', { signal, cache: 'no-store' }),
    fetch('/api/cursos-public', { signal, cache: 'no-store' }),
  ]);
  if (!config.ok || !ofertas.ok) throw new Error('Serviço indisponível');
  const [ambiente, lista] = await Promise.all([config.json(), ofertas.json()]);
  if (typeof ambiente?.demonstracao !== 'boolean' || !Array.isArray(lista) ||
      !lista.every(c => c && Number.isSafeInteger(c.id) && typeof c.nome === 'string' &&
        typeof c.aceita_inscricoes === 'boolean' && Number.isFinite(c.vagas_disponiveis))) {
    throw new Error('Resposta incompleta');
  }
  return { demo: ambiente.demonstracao as boolean, ofertas: lista as Oferta[] };
}

