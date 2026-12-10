// Central de relatórios: catálogo por categoria, filtros do modelo escolhido, prévia fiel ao documento A4
// e exportação em PDF, Excel e CSV. Prévia e arquivos saem do mesmo documento estruturado do servidor,
// então os números são idênticos em todos os formatos e iguais aos do painel.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookmarkPlus, FileDown, FileSearch, FileSpreadsheet, FileText, Lock, Printer, RotateCcw, Search, Trash2 } from 'lucide-react';
import { api, baixar, fmt, qs } from '../api';
import { BarrasH, Colunas } from '../graficos';
import { Alerta, Campo, ErroCarga, Esqueleto, Pagina, Segmento, Selo, Vazio, useAviso, useCarregar } from '../ui';

type Modelo = { id: string; categoria: string; titulo: string; descricao: string; permissao: string; filtros: string[]; exige?: string[]; pessoal?: boolean };
type Opcoes = { hoje: string; cursos: { id: number; nome: string }[]; turmas: { id: number; nome: string; codigo: string; fase: string; catalogo_id: number }[]; locais: { id: number; nome: string }[]; situacoes: { id: string; rotulo: string }[] };
type Coluna = { chave: string; titulo: string; largura?: number; alinhamento?: 'direita' | 'centro' | 'esquerda' };
type Linha = Record<string, unknown>;
type Secao =
  | { tipo: 'indicadores'; titulo?: string; itens: { rotulo: string; valor: string | number; detalhe?: string }[] }
  | { tipo: 'barras'; titulo?: string; descricao?: string; formato?: 'percentual' | 'numero'; itens: { rotulo: string; valor: number }[] }
  | { tipo: 'serie'; titulo?: string; descricao?: string; rotulos: string[]; series: { nome: string; valores: number[] }[] }
  | { tipo: 'tabela'; titulo?: string; descricao?: string; colunas: Coluna[]; linhas: Linha[]; totais?: Linha; agrupar?: string }
  | { tipo: 'texto'; titulo?: string; paragrafos: string[] }
  | { tipo: 'quebra' };
type Documento = { modelo: string; titulo: string; subtitulo?: string; periodo: string; emitido_em: string; emitido_por: string; filtros: { rotulo: string; valor: string }[]; demonstrativo: boolean; confidencial: boolean; orientacao: 'retrato' | 'paisagem'; secoes: Secao[] };
type Filtros = Record<string, string>;
type Salvo = { nome: string; filtros: Filtros; criado_em: string };

const CAMPOS: Record<string, string[]> = { periodo: ['de', 'ate'], periodo_b: ['de_b', 'ate_b'] };
const camposDo = (m: Modelo) => m.filtros.flatMap(f => CAMPOS[f] || [f]);
const paramsDo = (m: Modelo, f: Filtros) => Object.fromEntries(camposDo(m).filter(k => f[k]).map(k => [k, f[k]]));
const VINCULOS = [{ id: 'morador', rotulo: 'Mora em Vitória' }, { id: 'trabalhador', rotulo: 'Trabalha em Vitória' }];
const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const br = (d?: string) => (d ? d.split('-').reverse().join('/') : '');
const MEMORIA = 'qv-gestao.relatorios.salvos';
const LIMITE_LINHAS = 500;

type Preset = 'mes' | 'anterior' | '90' | 'ano' | 'tudo';
const PRESETS: { id: Preset; rotulo: string }[] = [{ id: 'mes', rotulo: 'Este mês' }, { id: 'anterior', rotulo: 'Mês anterior' }, { id: '90', rotulo: 'Últimos 90 dias' }, { id: 'ano', rotulo: 'Este ano' }, { id: 'tudo', rotulo: 'Tudo' }];
function intervalo(p: Preset, hoje: string): [string, string] {
  const y = Number(hoje.slice(0, 4)), m = Number(hoje.slice(5, 7));
  const d = (t: number) => new Date(t).toISOString().slice(0, 10);
  if (p === 'mes') return [`${hoje.slice(0, 8)}01`, hoje];
  if (p === 'anterior') return [d(Date.UTC(y, m - 2, 1)), d(Date.UTC(y, m - 1, 0))];
  if (p === '90') return [d(Date.parse(`${hoje}T12:00:00Z`) - 89 * 86400000), hoje];
  if (p === 'ano') return [`${y}-01-01`, hoje];
  return ['', ''];
}
const umAnoAntes = (d: string) => (d ? `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`.replace(/-02-29$/, '-02-28') : '');

function validar(m: Modelo, f: Filtros): string | null {
  if (m.exige?.includes('turma') && !f.turma) return 'Selecione a turma para este relatório.';
  if (m.filtros.includes('periodo') && f.de && f.ate && f.de > f.ate) return 'A data final precisa ser igual ou posterior à inicial.';
  if (m.filtros.includes('periodo_b')) {
    if (!f.de || !f.ate || !f.de_b || !f.ate_b) return 'Informe as datas dos dois períodos para comparar.';
    if (f.de_b > f.ate_b) return 'No período B, a data final precisa ser igual ou posterior à inicial.';
  }
  return null;
}

function lerSalvos(): Record<string, Salvo[]> { try { return JSON.parse(localStorage.getItem(MEMORIA) || '{}') || {}; } catch { return {}; } }

export default function Relatorios() {
  const aviso = useAviso();
  const [params, setParams] = useSearchParams();
  const modelos = useCarregar(s => api<Modelo[]>('/api/gestao/relatorios', { sinal: s }), []);
  const opcoes = useCarregar(s => api<Opcoes>('/api/gestao/opcoes', { sinal: s }), []);
  const [busca, setBusca] = useState('');
  const [filtros, setFiltros] = useState<Filtros>({});
  const [doc, setDoc] = useState<{ documento: Documento; chave: string } | null>(null);
  const [gerando, setGerando] = useState(false);
  const [erroDoc, setErroDoc] = useState<Error | null>(null);
  const [exportando, setExportando] = useState<string | null>(null);
  const [salvos, setSalvos] = useState<Record<string, Salvo[]>>(lerSalvos);
  const [nomeSalvo, setNomeSalvo] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const hoje = opcoes.dados?.hoje || new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const modelo = modelos.dados?.find(m => m.id === params.get('modelo')) || modelos.dados?.[0];
  const consulta = modelo ? paramsDo(modelo, filtros) : {};
  const chave = modelo ? JSON.stringify([modelo.id, consulta]) : '';
  const problema = modelo ? validar(modelo, filtros) : null;
  const definir = (k: string, v: string) => setFiltros(f => ({ ...f, [k]: v }));

  const grupos = useMemo(() => {
    const q = normal(busca.trim());
    const m = new Map<string, Modelo[]>();
    for (const x of modelos.dados || []) {
      if (q && !normal(`${x.titulo} ${x.descricao} ${x.categoria}`).includes(q)) continue;
      m.set(x.categoria, [...(m.get(x.categoria) || []), x]);
    }
    return [...m];
  }, [modelos.dados, busca]);

  const gerar = useCallback(async (m: Modelo, f: Filtros) => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setGerando(true); setErroDoc(null);
    const p = paramsDo(m, f);
    try {
      const documento = await api<Documento>(`/api/gestao/relatorios/${m.id}${qs({ ...p, formato: 'json' })}`, { sinal: c.signal });
      setDoc({ documento, chave: JSON.stringify([m.id, p]) });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') { setErroDoc(e as Error); setDoc(null); }
    } finally { if (ctrl.current === c) setGerando(false); }
  }, []);

  // Ao escolher um modelo: completa padrões úteis e, para relatórios agregados, já mostra a prévia.
  useEffect(() => {
    if (!modelo || opcoes.carregando) return;
    let f = filtros;
    if (modelo.filtros.includes('ano') && !f.ano) f = { ...f, ano: hoje.slice(0, 4) };
    if (modelo.filtros.includes('periodo_b') && !(f.de && f.ate && f.de_b && f.ate_b)) {
      const [de, ate] = f.de && f.ate ? [f.de, f.ate] : intervalo('ano', hoje);
      f = { ...f, de, ate, de_b: umAnoAntes(de), ate_b: umAnoAntes(ate) };
    }
    if (f !== filtros) setFiltros(f);
    setDoc(null); setErroDoc(null);
    if (!modelo.pessoal && !validar(modelo, f)) gerar(modelo, f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelo?.id, opcoes.carregando]);
  useEffect(() => () => ctrl.current?.abort(), []);

  const escolher = (m: Modelo) => {
    const p = new URLSearchParams(params); p.set('modelo', m.id); setParams(p, { replace: true });
    if (window.matchMedia('(max-width: 1100px)').matches) setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const exportar = async (formato: 'pdf' | 'xlsx' | 'csv') => {
    if (!modelo || problema) return;
    setExportando(formato);
    try {
      await baixar(`/api/gestao/relatorios/${modelo.id}${qs({ ...consulta, formato })}`);
      aviso.ok(`${formato === 'xlsx' ? 'Planilha' : formato.toUpperCase()} gerado. A exportação foi registrada na auditoria.`);
    } catch (e) { aviso.erro(e); } finally { setExportando(null); }
  };

  const salvosDoModelo = modelo ? salvos[modelo.id] || [] : [];
  const gravarSalvos = (novo: Record<string, Salvo[]>) => { setSalvos(novo); try { localStorage.setItem(MEMORIA, JSON.stringify(novo)); } catch { /* sem armazenamento */ } };
  const salvar = (e: FormEvent) => {
    e.preventDefault();
    const nome = nomeSalvo.trim().slice(0, 60);
    if (!modelo || !nome) return;
    const lista = [{ nome, filtros: consulta, criado_em: new Date().toISOString() }, ...salvosDoModelo.filter(s => s.nome !== nome)].slice(0, 12);
    gravarSalvos({ ...salvos, [modelo.id]: lista });
    setNomeSalvo('');
    aviso.ok(`Filtros “${nome}” salvos neste navegador.`);
  };
  const aplicar = (s: Salvo) => {
    if (!modelo) return;
    const f = { ...filtros };
    for (const k of camposDo(modelo)) f[k] = s.filtros[k] || '';
    setFiltros(f);
    if (!validar(modelo, f)) gerar(modelo, f);
  };
  const excluir = (s: Salvo) => modelo && gravarSalvos({ ...salvos, [modelo.id]: salvosDoModelo.filter(x => x.nome !== s.nome) });
  const resumo = (f: Filtros) => {
    const o = opcoes.dados;
    const partes: string[] = [];
    if (f.de || f.ate) partes.push(`${br(f.de) || 'início'} a ${br(f.ate) || 'hoje'}`);
    if (f.de_b || f.ate_b) partes.push(`B: ${br(f.de_b)} a ${br(f.ate_b)}`);
    if (f.ano) partes.push(f.ano);
    if (f.curso) partes.push(o?.cursos.find(c => String(c.id) === f.curso)?.nome || 'Curso');
    if (f.turma) partes.push(o?.turmas.find(t => String(t.id) === f.turma)?.codigo || 'Turma');
    if (f.local) partes.push(o?.locais.find(l => String(l.id) === f.local)?.nome || 'Unidade');
    if (f.situacao) partes.push(o?.situacoes.find(s => s.id === f.situacao)?.rotulo || f.situacao);
    if (f.vinculo) partes.push(VINCULOS.find(v => v.id === f.vinculo)?.rotulo || f.vinculo);
    if (f.data_aula) partes.push(`Aula ${br(f.data_aula)}`);
    return partes.join(' · ') || 'Todo o período, sem filtros';
  };

  const temDataAula = Boolean(modelo?.filtros.includes('data_aula') && filtros.turma);
  const aulas = useCarregar(s => (temDataAula ? api<{ aulas: { data: string; registrada: boolean }[] }>(`/api/gestao/turmas/${filtros.turma}`, { sinal: s }).then(r => r.aulas).catch(e => { if (e.name === 'AbortError') throw e; return null; }) : Promise.resolve(null)), [temDataAula, filtros.turma]);
  const turmas = (opcoes.dados?.turmas || []).filter(t => !filtros.curso || !modelo?.filtros.includes('curso') || t.catalogo_id === Number(filtros.curso));
  const desatualizada = Boolean(doc && doc.chave !== chave);
  const orientacao = doc?.documento.orientacao === 'paisagem' ? 'landscape' : 'portrait';

  const campo = (id: string): ReactNode => {
    const o = opcoes.dados;
    switch (id) {
      case 'periodo': return <Periodo key={id} rotulo="Período" ajuda="Considera a data da inscrição, no horário de Vitória." de={filtros.de || ''} ate={filtros.ate || ''} hoje={hoje} aoMudar={(de, ate) => setFiltros(f => ({ ...f, de, ate }))} />;
      case 'periodo_b': return <Periodo key={id} rotulo="Período B (comparação)" de={filtros.de_b || ''} ate={filtros.ate_b || ''} hoje={hoje} semTudo aoMudar={(de, ate) => setFiltros(f => ({ ...f, de_b: de, ate_b: ate }))}
        extra={filtros.de && filtros.ate ? <button type="button" className="g-btn peq fantasma" onClick={() => setFiltros(f => ({ ...f, de_b: umAnoAntes(f.de), ate_b: umAnoAntes(f.ate) }))}>Mesmo período do ano anterior</button> : undefined} />;
      case 'ano': { const y = Number(hoje.slice(0, 4)); return <Campo key={id} rotulo="Ano"><select className="g-select" value={filtros.ano || String(y)} onChange={e => definir('ano', e.target.value)}>{Array.from({ length: 6 }, (_, i) => y - i).map(a => <option key={a} value={a}>{a}{a === y ? ' (até hoje)' : ''}</option>)}</select></Campo>; }
      case 'curso': return <Campo key={id} rotulo="Curso"><select className="g-select" value={filtros.curso || ''} onChange={e => { const v = e.target.value; setFiltros(f => ({ ...f, curso: v, turma: f.turma && v && !o?.turmas.some(t => String(t.id) === f.turma && t.catalogo_id === Number(v)) ? '' : f.turma })); }}>
        <option value="">Todos os cursos</option>{o?.cursos.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Campo>;
      case 'turma': return <Campo key={id} rotulo={modelo?.exige?.includes('turma') ? 'Turma (obrigatória)' : 'Turma'}><select className="g-select" value={filtros.turma || ''} onChange={e => setFiltros(f => ({ ...f, turma: e.target.value, data_aula: '' }))} aria-required={modelo?.exige?.includes('turma')}>
        <option value="">{modelo?.exige?.includes('turma') ? 'Selecione a turma' : 'Todas as turmas'}</option>{turmas.map(t => <option key={t.id} value={t.id}>{t.codigo} · {t.nome}</option>)}</select></Campo>;
      case 'local': return <Campo key={id} rotulo="Unidade"><select className="g-select" value={filtros.local || ''} onChange={e => definir('local', e.target.value)}><option value="">Todas as unidades</option>{o?.locais.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>;
      case 'situacao': return <Campo key={id} rotulo="Situação da inscrição"><select className="g-select" value={filtros.situacao || ''} onChange={e => definir('situacao', e.target.value)}><option value="">Todas as situações</option>{o?.situacoes.map(s => <option key={s.id} value={s.id}>{s.rotulo}</option>)}</select></Campo>;
      case 'vinculo': return <Campo key={id} rotulo="Vínculo com Vitória"><select className="g-select" value={filtros.vinculo || ''} onChange={e => definir('vinculo', e.target.value)}><option value="">Moradores e trabalhadores</option>{VINCULOS.map(v => <option key={v.id} value={v.id}>{v.rotulo}</option>)}</select></Campo>;
      case 'data_aula': return <Campo key={id} rotulo="Data da aula" ajuda={filtros.turma ? 'Sem data, usa a próxima aula da turma.' : 'Escolha a turma primeiro.'}>
        {aulas.dados ? <select className="g-select" value={filtros.data_aula || ''} onChange={e => definir('data_aula', e.target.value)}><option value="">Próxima aula</option>{aulas.dados.map((a, n) => <option key={a.data} value={a.data}>{n + 1}ª aula · {br(a.data)}</option>)}</select>
          : <input type="date" className="g-input" value={filtros.data_aula || ''} onChange={e => definir('data_aula', e.target.value)} disabled={!filtros.turma} />}
      </Campo>;
      default: return null;
    }
  };
  const inteiros = new Set(['periodo', 'periodo_b']);

  return <Pagina titulo="Relatórios" subtitulo="Documentos oficiais de acompanhamento do programa, com prévia antes de exportar. Os números saem do mesmo cálculo do painel.">
    <style>{ESTILO}{`@media print { @page { size: A4 ${orientacao}; margin: 12mm; } }`}</style>
    {modelos.erro && <ErroCarga erro={modelos.erro} tentar={modelos.recarregar} />}
    {modelos.dados && !modelos.dados.length && <div className="g-card"><Vazio icone={<Lock aria-hidden />} titulo="Nenhum relatório disponível" texto="Seu perfil não tem permissão para gerar relatórios." /></div>}

    <div className="rel-grade">
      <aside className="g-card rel-catalogo" aria-label="Catálogo de relatórios">
        <div style={{ padding: 12, borderBottom: '1px solid var(--g-border)' }}>
          <label className="g-filtros" style={{ margin: 0 }}><span className="g-busca" style={{ maxWidth: 'none' }}><Search aria-hidden /><input className="g-input" type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar relatório" aria-label="Buscar relatório" style={{ width: '100%' }} /></span></label>
        </div>
        <nav className="rel-catalogo-lista">
          {modelos.carregando && !modelos.dados && <div style={{ display: 'grid', gap: 12, padding: 10 }}>{Array.from({ length: 8 }, (_, i) => <Esqueleto key={i} h={30} />)}</div>}
          {grupos.map(([cat, lista]) => <div key={cat} role="group" aria-label={cat}>
            <div className="rel-cat">{cat}</div>
            {lista.map(m => <button key={m.id} type="button" className="rel-modelo" aria-current={m.id === modelo?.id ? 'true' : undefined} onClick={() => escolher(m)}>
              <b>{m.titulo}{m.pessoal && <Lock size={12} aria-label="Contém dados pessoais" style={{ marginLeft: 6, verticalAlign: -1, color: 'var(--g-muted)' }} />}</b>
              <small>{m.descricao}</small>
            </button>)}
          </div>)}
          {modelos.dados && busca && !grupos.length && <p style={{ padding: 12, margin: 0, color: 'var(--g-muted)', fontSize: 13 }}>Nenhum relatório com “{busca}”.</p>}
        </nav>
      </aside>

      <div style={{ minWidth: 0, display: 'grid', gap: 16 }}>
        {modelo && <div className="g-card rel-form" ref={formRef} style={{ scrollMarginTop: 76 }}>
          <div className="g-card-cab" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div style={{ minWidth: 0, flex: '1 1 320px' }}>
              <div className="g-sobretitulo" style={{ marginBottom: 4 }}>{modelo.categoria}{modelo.pessoal && <Selo tom="aviso">Dados pessoais</Selo>}</div>
              <h2 style={{ fontSize: 18 }}>{modelo.titulo}</h2>
              <p style={{ fontSize: 13 }}>{modelo.descricao}</p>
            </div>
          </div>
          <form className="g-card-corpo" onSubmit={e => { e.preventDefault(); if (!problema) gerar(modelo, filtros); }} style={{ display: 'grid', gap: 16 }}>
            {modelo.filtros.length ? <div className="g-form-grade">{modelo.filtros.map(id => <div key={id} className={inteiros.has(id) ? 'inteiro' : undefined}>{campo(id)}</div>)}</div>
              : <p style={{ margin: 0, color: 'var(--g-muted)' }}>Este relatório não tem filtros.</p>}
            {modelo.pessoal && <Alerta tom="aviso">Contém nomes de participantes. Use apenas para a finalidade do programa; a visualização e a exportação ficam registradas na trilha de auditoria (LGPD).</Alerta>}
            {problema && <small className="g-erro-campo" role="alert">{problema}</small>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="submit" className="g-btn primario" disabled={Boolean(problema) || gerando}>{gerando ? <span className="g-spin" aria-hidden /> : <FileSearch aria-hidden />} {doc && !desatualizada ? 'Atualizar prévia' : 'Gerar prévia'}</button>
              <span style={{ width: 1, height: 24, background: 'var(--g-border)', margin: '0 4px' }} aria-hidden />
              <div role="group" aria-label="Exportar" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="g-btn" disabled={Boolean(problema) || Boolean(exportando)} onClick={() => exportar('pdf')}>{exportando === 'pdf' ? <span className="g-spin" aria-hidden /> : <FileDown aria-hidden />} PDF</button>
                <button type="button" className="g-btn" disabled={Boolean(problema) || Boolean(exportando)} onClick={() => exportar('xlsx')}>{exportando === 'xlsx' ? <span className="g-spin" aria-hidden /> : <FileSpreadsheet aria-hidden />} Excel</button>
                <button type="button" className="g-btn" disabled={Boolean(problema) || Boolean(exportando)} onClick={() => exportar('csv')} title="O CSV traz a tabela principal do relatório">{exportando === 'csv' ? <span className="g-spin" aria-hidden /> : <FileText aria-hidden />} CSV</button>
                <button type="button" className="g-btn" disabled={!doc} onClick={() => window.print()} title="Imprime a prévia exibida abaixo"><Printer aria-hidden /> Imprimir</button>
              </div>
            </div>
          </form>
          <div className="rel-salvos">
            <div className="g-rotulo">Filtros salvos <small style={{ fontWeight: 400, color: 'var(--g-muted)' }}>· ficam neste navegador</small></div>
            {salvosDoModelo.length ? <ul>{salvosDoModelo.map(s => <li key={s.nome}>
              <button type="button" className="rel-salvo" onClick={() => aplicar(s)} title={`Aplicar: ${resumo(s.filtros)}`}><b>{s.nome}</b><small>{resumo(s.filtros)}</small></button>
              <button type="button" className="g-btn peq icone fantasma" onClick={() => excluir(s)} aria-label={`Excluir filtro salvo ${s.nome}`}><Trash2 /></button>
            </li>)}</ul> : <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--g-muted)' }}>Nenhum conjunto salvo para este relatório.</p>}
            <form onSubmit={salvar} style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <input className="g-input" style={{ height: 32, flex: '1 1 180px', fontSize: 13 }} value={nomeSalvo} onChange={e => setNomeSalvo(e.target.value)} maxLength={60} placeholder="Nome, ex.: Centro, 1º semestre" aria-label="Nome do conjunto de filtros" />
              <button type="submit" className="g-btn peq" disabled={!nomeSalvo.trim() || Boolean(problema)}><BookmarkPlus aria-hidden /> Salvar filtros atuais</button>
            </form>
          </div>
        </div>}

        <div className="g-no-print"><Alerta tom="info">Os números vêm do mesmo cálculo do painel e são idênticos na prévia, no PDF, no Excel e no CSV. Toda exportação, e a visualização de relatórios com dados pessoais, fica registrada na trilha de auditoria.</Alerta></div>

        <section className="rel-doc-wrap" aria-label="Prévia do documento" aria-busy={gerando}>
          {desatualizada && !gerando && <div className="g-no-print" style={{ maxWidth: 980, margin: '0 auto 12px' }}><Alerta tom="aviso">Os filtros mudaram desde esta prévia. <button className="g-btn peq" style={{ marginLeft: 6 }} disabled={Boolean(problema)} onClick={() => modelo && gerar(modelo, filtros)}><RotateCcw aria-hidden /> Atualizar prévia</button></Alerta></div>}
          {erroDoc && !gerando && <div style={{ maxWidth: 980, margin: '0 auto' }}><ErroCarga erro={erroDoc} tentar={modelo && !problema ? () => gerar(modelo, filtros) : undefined} /></div>}
          {gerando && !doc ? <div className="g-doc" style={{ display: 'grid', gap: 14 }} aria-label="Gerando prévia"><Esqueleto h={8} w="30%" /><Esqueleto h={26} w="60%" /><Esqueleto h={14} w="45%" /><div className="tiles">{Array.from({ length: 4 }, (_, i) => <Esqueleto key={i} h={64} r={10} />)}</div>{Array.from({ length: 8 }, (_, i) => <Esqueleto key={i} h={14} w={`${94 - (i % 3) * 12}%`} />)}</div>
            : doc ? <div style={{ opacity: gerando ? .55 : 1, transition: 'opacity .15s' }}><Previa documento={doc.documento} /></div>
              : !erroDoc && <div className="g-doc" style={{ maxWidth: 820 }}><Vazio icone={<FileSearch aria-hidden />} titulo={modelo ? 'Escolha os filtros e gere a prévia' : 'Escolha um relatório'}
                texto={modelo?.pessoal ? 'Relatórios com dados pessoais só são gerados quando você pede, para que cada consulta fique registrada.' : 'A prévia mostra o documento exatamente como sai no PDF, com cabeçalho, filtros e notas.'} /></div>}
        </section>
      </div>
    </div>
  </Pagina>;
}

function Periodo({ rotulo, ajuda, de, ate, hoje, aoMudar, semTudo, extra }: { rotulo: string; ajuda?: string; de: string; ate: string; hoje: string; aoMudar: (de: string, ate: string) => void; semTudo?: boolean; extra?: ReactNode }) {
  const ativo = PRESETS.find(p => { const [a, b] = intervalo(p.id, hoje); return a === de && b === ate; })?.id;
  return <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 8, minWidth: 0 }}>
    <legend className="g-rotulo" style={{ padding: 0, marginBottom: 6 }}>{rotulo}</legend>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <Segmento rotulo={`Atalhos de ${rotulo.toLowerCase()}`} valor={(ativo || 'nenhum') as Preset} aoMudar={p => aoMudar(...intervalo(p, hoje))} opcoes={semTudo ? PRESETS.filter(p => p.id !== 'tudo') : PRESETS} />
      {extra}
    </div>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <input type="date" className="g-input" style={{ width: 'auto', flex: '1 1 150px' }} value={de} max={ate || undefined} onChange={e => aoMudar(e.target.value, ate)} aria-label={`${rotulo}: data inicial`} />
      <span style={{ color: 'var(--g-muted)' }}>a</span>
      <input type="date" className="g-input" style={{ width: 'auto', flex: '1 1 150px' }} value={ate} min={de || undefined} onChange={e => aoMudar(de, e.target.value)} aria-label={`${rotulo}: data final`} />
    </div>
    {ajuda && <small style={{ color: 'var(--g-muted)', fontSize: 12 }}>{ajuda}</small>}
  </fieldset>;
}

// ---------- Prévia fiel ao documento ----------
function Previa({ documento: d }: { documento: Documento }) {
  return <article className="g-doc rel-doc" style={{ maxWidth: d.orientacao === 'paisagem' ? 1120 : 860 }} aria-label={`Prévia: ${d.titulo}`}>
    <div className="g-doc-faixa" />
    <header>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0, flex: '1 1 380px' }}>
          <div className="rel-marca">Prefeitura de Vitória · Qualifica Vix</div>
          <h2>{d.titulo}</h2>
          {d.subtitulo && <p className="meta" style={{ maxWidth: '70ch' }}>{d.subtitulo}</p>}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {d.demonstrativo && <span className="marca-demo">DEMONSTRATIVO</span>}
          {d.confidencial && <span className="marca-demo rel-lgpd">Contém dados pessoais — uso restrito (LGPD)</span>}
        </div>
      </div>
      <dl className="rel-meta">
        <div><dt>Período</dt><dd>{d.periodo}</dd></div>
        <div><dt>Emitido em</dt><dd>{fmt.quando(d.emitido_em)}</dd></div>
        <div><dt>Emitido por</dt><dd>{d.emitido_por}</dd></div>
      </dl>
      <div className="filtros"><b>Filtros aplicados: </b>{d.filtros.length ? d.filtros.map((f, i) => <span key={f.rotulo}>{i > 0 && '; '}{f.rotulo}: {f.valor}</span>) : 'nenhum (todo o programa)'}</div>
      {d.demonstrativo && <p className="meta">Dados fictícios do ambiente de demonstração, sem validade oficial.</p>}
    </header>
    {d.secoes.map((s, i) => <SecaoDoc key={i} secao={s} />)}
    <footer className="rel-rodape">
      <span>Qualifica Vix · Portal de Gestão Municipal · Prefeitura de Vitória (ES)</span>
      <span>Números calculados no momento da emissão, com as mesmas regras do painel. Datas no horário de Vitória.</span>
    </footer>
  </article>;
}

function SecaoDoc({ secao: s }: { secao: Secao }) {
  if (s.tipo === 'quebra') return <div className="rel-quebra" aria-hidden><span>Quebra de página</span></div>;
  const titulo = s.titulo ? <h3>{s.titulo}</h3> : null;
  const descricao = 'descricao' in s && s.descricao ? <p className="meta" style={{ margin: '-4px 0 10px' }}>{s.descricao}</p> : null;
  switch (s.tipo) {
    case 'indicadores': return <section>{titulo ?? <div style={{ height: 18 }} />}<div className="tiles">{s.itens.map(i => <div className="tile" key={i.rotulo}><small>{i.rotulo}</small><b>{typeof i.valor === 'number' ? i.valor.toLocaleString('pt-BR') : i.valor}</b>{i.detalhe && <em>{i.detalhe}</em>}</div>)}</div></section>;
    case 'barras': return <section className="rel-bloco">{titulo}{descricao}<BarrasH itens={s.itens} formato={s.formato === 'percentual' ? 'percentual' : 'numero'} limite={Math.max(1, s.itens.length)} rotulo={s.titulo || 'Distribuição'} /></section>;
    case 'serie': return <section className="rel-bloco">{titulo}{descricao}{s.rotulos.length ? <Colunas rotulos={s.rotulos} series={s.series} rotulo={s.titulo || 'Série'} /> : <p className="meta">Sem dados no período.</p>}</section>;
    case 'texto': return <section>{titulo ?? <div style={{ height: 14 }} />}{s.paragrafos.map((p, i) => <p key={i} style={{ margin: '0 0 8px', fontSize: 13, lineHeight: 1.6, color: 'var(--g-text-2)' }}>{p}</p>)}</section>;
    case 'tabela': return <section>{titulo}{descricao}<TabelaDoc secao={s} /></section>;
    default: return null;
  }
}

const celula = (v: unknown, vazio = '—') => (v === null || v === undefined ? vazio : typeof v === 'number' ? v.toLocaleString('pt-BR') : String(v));
function TabelaDoc({ secao: s }: { secao: Extract<Secao, { tipo: 'tabela' }> }) {
  const visiveis = s.agrupar ? s.colunas.filter(c => c.chave !== s.agrupar) : s.colunas;
  const total = visiveis.reduce((a, c) => a + (c.largura || 1), 0);
  const alinhar = (c: Coluna) => (c.alinhamento === 'direita' ? 'right' : c.alinhamento === 'centro' ? 'center' : 'left') as 'right' | 'center' | 'left';
  const linhas = s.linhas.slice(0, LIMITE_LINHAS);
  const numericas = visiveis.filter(c => c.alinhamento === 'direita' && s.linhas.length > 0 && s.linhas.every(l => typeof l[c.chave] === 'number'));
  const alta = visiveis.some(c => c.chave === 'assinatura');
  const linha = (l: Linha, k: string | number) => <tr key={k}>{visiveis.map(c => <td key={c.chave} style={{ textAlign: alinhar(c), height: alta ? 34 : undefined, fontVariantNumeric: c.alinhamento === 'direita' ? 'tabular-nums' : undefined }}>{celula(l[c.chave])}</td>)}</tr>;

  let corpo: ReactNode[];
  if (s.agrupar) {
    const grupos = new Map<string, Linha[]>();
    for (const l of linhas) { const g = celula(l[s.agrupar], 'Sem grupo'); grupos.set(g, [...(grupos.get(g) || []), l]); }
    corpo = [...grupos].flatMap(([g, ls]) => [
      <tr key={`g-${g}`} className="grupo"><td colSpan={visiveis.length}>{g} <span style={{ fontWeight: 500, opacity: .75 }}>· {ls.length} linha(s)</span></td></tr>,
      ...ls.map((l, i) => linha(l, `${g}-${i}`)),
      ...(numericas.length && ls.length > 1 ? [<tr key={`s-${g}`} className="subtotal">{visiveis.map((c, i) => <td key={c.chave} style={{ textAlign: alinhar(c) }}>{numericas.includes(c) ? ls.reduce((t, l) => t + (Number(l[c.chave]) || 0), 0).toLocaleString('pt-BR') : i === 0 ? 'Subtotal' : ''}</td>)}</tr>] : []),
    ]);
  } else corpo = linhas.map((l, i) => linha(l, i));

  return <div style={{ overflowX: 'auto' }}>
    <table>
      <colgroup>{visiveis.map(c => <col key={c.chave} style={{ width: `${((c.largura || 1) / total) * 100}%` }} />)}</colgroup>
      <thead><tr>{visiveis.map(c => <th key={c.chave} scope="col" style={{ textAlign: alinhar(c) }}>{c.titulo}</th>)}</tr></thead>
      <tbody>
        {s.linhas.length ? corpo : <tr><td colSpan={visiveis.length} style={{ textAlign: 'center', color: 'var(--g-muted)', padding: 16 }}>Sem registros no recorte.</td></tr>}
        {s.totais && s.linhas.length > 0 && <tr className="total">{visiveis.map((c, i) => <td key={c.chave} style={{ textAlign: alinhar(c) }}>{celula(s.totais![c.chave] ?? (i === 0 ? (s.agrupar ? s.totais![s.agrupar] : undefined) ?? 'Total' : undefined), '')}</td>)}</tr>}
      </tbody>
    </table>
    {s.linhas.length > LIMITE_LINHAS && <p className="meta">A prévia mostra as primeiras {LIMITE_LINHAS.toLocaleString('pt-BR')} de {s.linhas.length.toLocaleString('pt-BR')} linhas. O PDF e o Excel trazem todas.</p>}
  </div>;
}

const ESTILO = `
.rel-grade { display: grid; grid-template-columns: minmax(250px, 300px) minmax(0, 1fr); gap: 18px; align-items: start; }
.rel-grade > * { min-width: 0; }
.rel-catalogo { position: sticky; top: calc(var(--g-top) + 14px); max-height: calc(100vh - var(--g-top) - 28px); display: flex; flex-direction: column; overflow: hidden; }
.rel-catalogo-lista { overflow-y: auto; padding: 4px 8px 10px; scrollbar-width: thin; }
.rel-cat { font-size: 10.5px; letter-spacing: .09em; text-transform: uppercase; color: var(--g-faint); font-weight: 650; padding: 12px 10px 4px; }
.rel-modelo { display: block; width: 100%; text-align: left; border: 0; background: none; padding: 8px 10px; border-radius: 9px; cursor: pointer; color: var(--g-text); margin: 1px 0; }
.rel-modelo:hover { background: var(--g-sunken); }
.rel-modelo[aria-current='true'] { background: var(--g-blue-50); box-shadow: inset 3px 0 0 var(--g-navy); }
.rel-modelo b { display: block; font-weight: 600; font-size: 13.5px; line-height: 1.35; }
.rel-modelo small { color: var(--g-muted); font-size: 12px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 2px; }
.rel-salvos { border-top: 1px solid var(--g-border); padding: 14px 18px 16px; background: #fafbfc; border-radius: 0 0 var(--g-radius-lg) var(--g-radius-lg); }
.rel-salvos ul { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.rel-salvos li { display: inline-flex; align-items: center; background: #fff; border: 1px solid var(--g-border); border-radius: 10px; padding-right: 2px; max-width: 100%; }
.rel-salvo { border: 0; background: none; text-align: left; padding: 5px 4px 5px 10px; cursor: pointer; min-width: 0; color: var(--g-text); }
.rel-salvo b { display: block; font-size: 12.5px; font-weight: 600; }
.rel-salvo small { display: block; font-size: 11.5px; color: var(--g-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 260px; }
.rel-salvo:hover b { color: var(--g-blue); }
.rel-doc-wrap { background: #e8edf2; border-radius: var(--g-radius-lg); padding: 26px 18px; min-height: 280px; }
.rel-doc .rel-marca { font-size: 11px; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; color: var(--g-blue); margin-bottom: 6px; }
.rel-doc .rel-meta { display: flex; flex-wrap: wrap; gap: 6px 28px; margin: 16px 0 0; font-size: 12.5px; }
.rel-doc .rel-meta dt { color: var(--g-muted); font-size: 11.5px; }
.rel-doc .rel-meta dd { margin: 0; font-weight: 600; }
.rel-doc .rel-lgpd { color: var(--g-danger); border-color: #f5c6c1; background: var(--g-danger-50); letter-spacing: 0; }
.rel-doc section { break-inside: avoid-page; }
.rel-doc .rel-bloco { max-width: 760px; }
.rel-doc tr.subtotal td { font-weight: 600; background: #f3f7fa; color: var(--g-text-2); }
.rel-doc thead { display: table-header-group; }
.rel-quebra { border-top: 1px dashed var(--g-border-strong); margin: 30px 0 18px; text-align: center; height: 0; }
.rel-quebra span { position: relative; top: -9px; background: #fff; padding: 0 8px; font-size: 11px; color: var(--g-faint); }
.rel-rodape { margin-top: 30px; padding-top: 12px; border-top: 1px solid var(--g-border); display: flex; justify-content: space-between; gap: 6px 20px; flex-wrap: wrap; font-size: 11.5px; color: var(--g-muted); }
@media (max-width: 1100px) {
  .rel-grade { grid-template-columns: minmax(0, 1fr); }
  .rel-catalogo { position: static; max-height: 340px; }
}
@media (max-width: 640px) { .rel-doc-wrap { padding: 12px 0; background: none; } .rel-doc .g-doc-faixa { margin: -8px 0 18px; } }
@media print {
  .g-cab, .rel-catalogo, .rel-form, .g-toasts { display: none !important; }
  .rel-grade { display: block; }
  .rel-doc-wrap { background: none; padding: 0; min-height: 0; }
  .rel-doc { max-width: none !important; }
  .rel-doc tr { break-inside: avoid; }
  .rel-doc th, .rel-doc tr.grupo td, .rel-doc .marca-demo { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .rel-quebra { break-after: page; border: 0; margin: 0; }
  .rel-quebra span { display: none; }
}
`;
