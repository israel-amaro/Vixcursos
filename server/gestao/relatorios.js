// Central de relatórios. Cada modelo gera UM documento estruturado; prévia (JSON), PDF, Excel e CSV saem dele,
// então os números são idênticos em todos os formatos e iguais aos do painel (mesmas funções de dominio.js).
const express = require('express');
const { localDay } = require('../course-state');
const { clientIp } = require('../rate-limit');
const { entrada } = require('./auditoria');
const D = require('./dominio');
const chatbot = require('./chatbot');
const { csv, xlsx } = require('./exportar');
const { LOCAIS } = require('./router');

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const num = n => (n === null || n === undefined ? '—' : Number(n).toLocaleString('pt-BR'));
const pct = x => (x === null || x === undefined || Number.isNaN(x) ? '—' : `${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
const br = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const razao = (a, b) => (b ? a / b : null);

const modelos = [
    { id: 'executivo', categoria: 'Executivo', titulo: 'Relatório Executivo de Qualificação Profissional', descricao: 'Visão consolidada para o gabinete: inscrições, vagas, ocupação, conclusão, demanda por área e por bairro e atendimento do chatbot.', permissao: 'relatorios.ver', filtros: ['periodo', 'curso', 'local'] },
    { id: 'anual', categoria: 'Prestação de contas', titulo: 'Relatório Anual de Resultados', descricao: 'Prestação de contas do ano: oferta, participação, conclusão, certificados, desempenho por curso e perfil do público.', permissao: 'relatorios.ver', filtros: ['ano'] },
    { id: 'comparativo', categoria: 'Executivo', titulo: 'Relatório Comparativo entre Períodos', descricao: 'Indicadores lado a lado de dois períodos, com variação absoluta e percentual.', permissao: 'relatorios.ver', filtros: ['periodo', 'periodo_b', 'curso'] },
    { id: 'inscricoes', categoria: 'Operacional', titulo: 'Relatório de Inscrições', descricao: 'Inscrições recebidas pelo chatbot por situação, mês e turma.', permissao: 'relatorios.ver', filtros: ['periodo', 'curso', 'turma', 'local', 'situacao', 'vinculo'] },
    { id: 'ocupacao', categoria: 'Operacional', titulo: 'Relatório de Ocupação das Turmas', descricao: 'Vagas ofertadas, ocupadas e livres por turma, com lista de espera.', permissao: 'relatorios.ver', filtros: ['curso', 'local'] },
    { id: 'demanda', categoria: 'Planejamento', titulo: 'Relatório de Demanda Reprimida', descricao: 'Lista de espera, turmas lotadas, procura sem vaga no chatbot e interessados por área: subsídio para abrir novas turmas.', permissao: 'relatorios.ver', filtros: ['periodo', 'curso'] },
    { id: 'bairros', categoria: 'Planejamento', titulo: 'Relatório de Distribuição por Bairros', descricao: 'Inscrições, confirmações e conclusões por bairro de Vitória.', permissao: 'relatorios.ver', filtros: ['periodo', 'curso', 'local'] },
    { id: 'elegibilidade', categoria: 'Operacional', titulo: 'Relatório de Elegibilidade', descricao: 'Moradores e trabalhadores de Vitória, comprovantes conferidos, indeferimentos e tentativas sem vínculo no chatbot.', permissao: 'relatorios.ver', filtros: ['periodo', 'curso'] },
    { id: 'desempenho', categoria: 'Acadêmico', titulo: 'Relatório de Desempenho dos Cursos', descricao: 'Por curso: turmas, vagas, inscrições, ocupação, conclusão, evasão e certificados.', permissao: 'relatorios.ver', filtros: ['periodo', 'local'] },
    { id: 'conclusao', categoria: 'Acadêmico', titulo: 'Relatório de Conclusão e Evasão', descricao: 'Turmas encerradas com concluintes, não concluintes, evasão e frequência média.', permissao: 'relatorios.ver', filtros: ['periodo', 'curso', 'local'] },
    { id: 'certificados', categoria: 'Acadêmico', titulo: 'Relatório de Certificados Emitidos', descricao: 'Certificados válidos e revogados por turma.', permissao: 'relatorios.ver', filtros: ['periodo', 'curso'] },
    { id: 'perfil', categoria: 'Planejamento', titulo: 'Relatório de Perfil dos Participantes', descricao: 'Faixa etária, gênero, vínculo com Vitória e escolaridade, em números agregados.', permissao: 'relatorios.ver', filtros: ['periodo', 'curso', 'situacao'] },
    { id: 'chatbot', categoria: 'Atendimento', titulo: 'Relatório de Atendimento pelo Chatbot', descricao: 'Funil, abandono por etapa, desfechos, turmas mais procuradas e dúvidas sem resposta.', permissao: 'relatorios.ver', filtros: ['periodo'] },
    { id: 'turma', categoria: 'Turma', titulo: 'Relatório Individual de Turma', descricao: 'Ficha completa de uma turma: agenda, vagas, participantes, frequência e resultados.', permissao: 'relatorios.pessoais', filtros: ['turma'], exige: ['turma'], pessoal: true },
    { id: 'frequencia', categoria: 'Turma', titulo: 'Relatório de Frequência', descricao: 'Presenças, faltas e percentual por aluno e por aula registrada.', permissao: 'relatorios.pessoais', filtros: ['turma'], exige: ['turma'], pessoal: true },
    { id: 'lista_presenca', categoria: 'Turma', titulo: 'Lista de Presença', descricao: 'Lista de assinatura da aula, em A4 paisagem, com os alunos confirmados.', permissao: 'relatorios.pessoais', filtros: ['turma', 'data_aula'], exige: ['turma'], pessoal: true },
    { id: 'matriculados', categoria: 'Turma', titulo: 'Relatório de Alunos Matriculados', descricao: 'Alunos com inscrição confirmada por turma, com bairro e vínculo (sem documentos).', permissao: 'relatorios.pessoais', filtros: ['curso', 'turma', 'local'], pessoal: true },
];

const indicadoresSecao = (titulo, t) => ({ tipo: 'indicadores', titulo, itens: [
    { rotulo: 'Inscrições', valor: num(t.inscricoes), detalhe: `${num(t.pessoas)} pessoas distintas` },
    { rotulo: 'Confirmadas', valor: num(t.confirmadas), detalhe: `${num(t.pendentes)} aguardando validação` },
    { rotulo: 'Ocupação das vagas', valor: pct(t.ocupacao), detalhe: `${num(t.vagas_preenchidas)} de ${num(t.vagas_ofertadas)} vagas` },
    { rotulo: 'Taxa de conclusão', valor: pct(t.taxa_conclusao), detalhe: `${num(t.concluidas)} concluintes` },
    { rotulo: 'Evasão', valor: pct(t.taxa_evasao), detalhe: `${num(t.evadidas)} evasões` },
    { rotulo: 'Certificados', valor: num(t.certificados) },
    { rotulo: 'Lista de espera', valor: num(t.lista_espera) },
    { rotulo: 'Turmas em andamento', valor: num(t.turmas_andamento), detalhe: `${num(t.turmas_abertas)} com inscrições abertas` },
] });
const mesRotulo = m => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m.slice(5, 7)) - 1] + '/' + m.slice(2, 4);
const serieMensal = (titulo, evolucao) => ({ tipo: 'serie', titulo, descricao: 'Data da inscrição no horário de Vitória. "Confirmadas" inclui quem depois concluiu ou evadiu.', rotulos: evolucao.map(e => mesRotulo(e.mes)), series: [{ nome: 'Inscrições', valores: evolucao.map(e => e.inscricoes) }, { nome: 'Confirmadas', valores: evolucao.map(e => e.confirmadas) }] });
const barras = (titulo, itens, limite = 12, descricao) => ({ tipo: 'barras', titulo, descricao, itens: itens.slice(0, limite).map(i => ({ rotulo: i.rotulo, valor: i.total })) });

function desempenhoPorCurso(ctx, r) {
    const porCurso = new Map();
    for (const t of r.turmas) {
        const c = porCurso.get(t.catalogo_id) || { curso: t.curso, turmas: 0, vagas: 0, ocupadas: 0, inscricoes: 0, concluidos: 0, nao_concluidos: 0, evadidos: 0, certificados: 0 };
        c.turmas++; if (!['cancelada', 'arquivada'].includes(t.fase)) { c.vagas += t.vagas; c.ocupadas += t.ocupadas; }
        porCurso.set(t.catalogo_id, c);
    }
    for (const i of r.inscricoes) {
        const t = ctx.turmaPorId.get(i.curso_id); const c = porCurso.get(t.catalogo_id);
        c.inscricoes++; const s = D.situacao(i);
        if (s === 'concluido') c.concluidos++; if (s === 'nao_concluido') c.nao_concluidos++; if (s === 'desistente') c.evadidos++;
        if (ctx.certificadoPorInscricao.has(i.id)) c.certificados++;
    }
    return [...porCurso.values()].map(c => { const fin = c.concluidos + c.nao_concluidos + c.evadidos; return { ...c, ocupacao: pct(razao(c.ocupadas, c.vagas)), conclusao: pct(razao(c.concluidos, fin)), evasao: pct(razao(c.evadidos, fin)) }; })
        .sort((a, b) => b.inscricoes - a.inscricoes);
}
const colunasDesempenho = [{ chave: 'curso', titulo: 'Curso', largura: 3 }, { chave: 'turmas', titulo: 'Turmas', alinhamento: 'direita' }, { chave: 'vagas', titulo: 'Vagas', alinhamento: 'direita' }, { chave: 'inscricoes', titulo: 'Inscrições', alinhamento: 'direita' }, { chave: 'ocupacao', titulo: 'Ocupação', alinhamento: 'direita' }, { chave: 'concluidos', titulo: 'Concluintes', alinhamento: 'direita' }, { chave: 'conclusao', titulo: 'Conclusão', alinhamento: 'direita' }, { chave: 'evasao', titulo: 'Evasão', alinhamento: 'direita' }, { chave: 'certificados', titulo: 'Certificados', alinhamento: 'direita' }];
const soma = (linhas, chaves) => Object.fromEntries(chaves.map(k => [k, linhas.reduce((s, l) => s + (Number(l[k]) || 0), 0)]));

function gerar(modelo, ctx, f, extras) {
    const r = D.recorte(ctx, f, { turmasPermitidas: extras.turmasPermitidas });
    const ind = () => D.indicadores(ctx, f, { turmasPermitidas: extras.turmasPermitidas });
    const turmaSelecionada = () => { const t = ctx.turmaPorId.get(f.turma); if (!t) fail(400, 'Selecione a turma.'); return t; };
    switch (modelo.id) {
        case 'executivo': case 'anual': {
            const i = ind();
            const secoes = [indicadoresSecao('Resultados do período', i.totais), serieMensal('Evolução mensal das inscrições', i.evolucao), barras('Inscrições por área profissional', i.por_area, 10)];
            if (modelo.id === 'anual') {
                const linhas = desempenhoPorCurso(ctx, r);
                secoes.push({ tipo: 'tabela', titulo: 'Desempenho por curso', colunas: colunasDesempenho, linhas, totais: { curso: 'Total', ...soma(linhas, ['turmas', 'vagas', 'inscricoes', 'concluidos', 'certificados']) } });
                secoes.push(barras('Participantes por faixa etária', i.por_faixa_etaria, 8));
            }
            secoes.push(barras('Bairros com mais inscrições', i.por_bairro, 10, 'Os 10 bairros com mais inscrições no recorte.'));
            const ativas = i.turmas.filter(t => ['inscricoes_abertas', 'em_andamento', 'futura'].includes(t.fase));
            secoes.push({ tipo: 'tabela', titulo: 'Ocupação das turmas em oferta', colunas: [{ chave: 'codigo', titulo: 'Código' }, { chave: 'nome', titulo: 'Turma', largura: 3 }, { chave: 'fase', titulo: 'Fase', largura: 1.4 }, { chave: 'vagas', titulo: 'Vagas', alinhamento: 'direita' }, { chave: 'ocupadas', titulo: 'Ocupadas', alinhamento: 'direita' }, { chave: 'ocupacao', titulo: 'Ocupação', alinhamento: 'direita' }],
                linhas: ativas.map(t => ({ codigo: t.codigo, nome: t.nome, fase: FASE[t.fase], vagas: t.vagas, ocupadas: t.ocupadas, ocupacao: pct(t.ocupacao) })), totais: { codigo: 'Total', ...soma(ativas, ['vagas', 'ocupadas']), ocupacao: pct(razao(soma(ativas, ['ocupadas']).ocupadas, soma(ativas, ['vagas']).vagas)) } });
            const ch = chatbot.resumo(extras.chatbot, { de: f.de, ate: f.ate });
            secoes.push({ tipo: 'indicadores', titulo: 'Atendimento pelo chatbot (único canal de inscrição)', itens: [{ rotulo: 'Atendimentos', valor: num(ch.totais.atendimentos) }, { rotulo: 'Inscrições concluídas', valor: num(ch.totais.concluidos) }, { rotulo: 'Conversão', valor: pct(ch.totais.conversao) }, { rotulo: 'Sem vínculo com Vitória', valor: num(ch.totais.inelegiveis) }] });
            secoes.push({ tipo: 'texto', titulo: 'Notas metodológicas', paragrafos: ['Todos os números são calculados no momento da emissão a partir do banco do sistema, com datas no horário de Vitória (America/Sao_Paulo).', 'Ocupação considera as turmas não concluídas e não canceladas; conclusão e evasão consideram apenas inscrições com resultado final registrado.', 'Indicadores de empregabilidade não são apresentados porque o sistema ainda não coleta dados suficientes para calculá-los com segurança.'] });
            return secoes;
        }
        case 'comparativo': {
            if (!extras.b?.de || !extras.b?.ate) fail(400, 'Informe também o segundo período.');
            const a = ind().totais, b = D.indicadores(ctx, { ...f, de: extras.b.de, ate: extras.b.ate }, { turmasPermitidas: extras.turmasPermitidas }).totais;
            const linha = (rotulo, k, formato = num) => { const va = a[k], vb = b[k]; const varAbs = (va ?? 0) - (vb ?? 0); return { indicador: rotulo, a: formato(va), b: formato(vb), variacao: formato === pct ? `${varAbs >= 0 ? '+' : ''}${(varAbs * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.` : `${varAbs >= 0 ? '+' : ''}${num(varAbs)}`, relativa: formato === pct || !vb ? '—' : pct(varAbs / vb) }; };
            return [{ tipo: 'tabela', titulo: `Período A (${br(f.de)} a ${br(f.ate)}) × período B (${br(extras.b.de)} a ${br(extras.b.ate)})`, colunas: [{ chave: 'indicador', titulo: 'Indicador', largura: 3 }, { chave: 'a', titulo: 'Período A', alinhamento: 'direita' }, { chave: 'b', titulo: 'Período B', alinhamento: 'direita' }, { chave: 'variacao', titulo: 'Variação', alinhamento: 'direita' }, { chave: 'relativa', titulo: 'Var. %', alinhamento: 'direita' }],
                linhas: [linha('Inscrições', 'inscricoes'), linha('Pessoas distintas', 'pessoas'), linha('Confirmadas', 'confirmadas'), linha('Concluintes', 'concluidas'), linha('Evasões', 'evadidas'), linha('Taxa de conclusão', 'taxa_conclusao', pct), linha('Taxa de evasão', 'taxa_evasao', pct), linha('Certificados', 'certificados'), linha('Lista de espera', 'lista_espera'), linha('Indeferidas', 'indeferidas')] },
                { tipo: 'texto', paragrafos: ['Os períodos consideram a data da inscrição. Indicadores de vagas e ocupação refletem a situação atual das turmas e por isso não entram na comparação.'] }];
        }
        case 'inscricoes': {
            const i = ind();
            const linhas = r.turmas.map(t => { const insc = r.inscricoes.filter(x => x.curso_id === t.id); const c = s => insc.filter(x => D.situacao(x) === s).length; return { codigo: t.codigo, turma: t.nome, curso: t.curso, total: insc.length, pendentes: c('pendente_validacao') + c('aguardando_documentacao'), confirmadas: c('matriculado') + c('concluido') + c('nao_concluido') + c('desistente'), espera: c('lista_espera'), canceladas: c('cancelado') + c('indeferido') }; }).filter(l => l.total);
            return [indicadoresSecao('Resumo', i.totais), barras('Inscrições por situação', i.por_situacao.map(s => ({ rotulo: s.rotulo, total: s.total }))), serieMensal('Inscrições por mês', i.evolucao),
                { tipo: 'tabela', titulo: 'Inscrições por turma', agrupar: 'curso', colunas: [{ chave: 'curso', titulo: 'Curso', largura: 2 }, { chave: 'codigo', titulo: 'Código', largura: 1.2 }, { chave: 'turma', titulo: 'Turma', largura: 2.5 }, { chave: 'total', titulo: 'Total', alinhamento: 'direita' }, { chave: 'pendentes', titulo: 'Pendentes', alinhamento: 'direita' }, { chave: 'confirmadas', titulo: 'Confirmadas', alinhamento: 'direita' }, { chave: 'espera', titulo: 'Espera', alinhamento: 'direita' }, { chave: 'canceladas', titulo: 'Canc./indef.', alinhamento: 'direita' }],
                    linhas: linhas.sort((a, b) => a.curso.localeCompare(b.curso, 'pt-BR')), totais: { curso: 'Total geral', ...soma(linhas, ['total', 'pendentes', 'confirmadas', 'espera', 'canceladas']) } }];
        }
        case 'ocupacao': {
            // Mesmo recorte do painel: turmas em oferta ou em andamento (as concluídas não têm vagas a ocupar).
            const turmas = r.turmas.filter(t => !['cancelada', 'arquivada', 'rascunho', 'concluida'].includes(t.fase));
            const linhas = turmas.map(t => ({ codigo: t.codigo, turma: t.nome, unidade: t.local, fase: FASE[t.fase], vagas: t.vagas, ocupadas: t.ocupadas, livres: t.livres, ocupacao: pct(t.ocupacao), espera: t.lista_espera }));
            const tot = soma(linhas, ['vagas', 'ocupadas', 'livres', 'espera']);
            return [{ tipo: 'indicadores', titulo: 'Situação atual das vagas', itens: [{ rotulo: 'Vagas ofertadas', valor: num(tot.vagas) }, { rotulo: 'Ocupadas', valor: num(tot.ocupadas) }, { rotulo: 'Livres', valor: num(tot.livres) }, { rotulo: 'Ocupação', valor: pct(razao(tot.ocupadas, tot.vagas)) }, { rotulo: 'Lista de espera', valor: num(tot.espera) }, { rotulo: 'Turmas lotadas', valor: num(turmas.filter(t => t.livres === 0 && t.fase !== 'concluida').length) }] },
                { tipo: 'barras', titulo: 'Ocupação por turma em oferta', formato: 'percentual', itens: turmas.filter(t => t.fase !== 'concluida').sort((a, b) => b.ocupacao - a.ocupacao).slice(0, 15).map(t => ({ rotulo: `${t.codigo} · ${t.nome}`, valor: t.ocupacao })) },
                { tipo: 'tabela', titulo: 'Vagas por turma', colunas: [{ chave: 'codigo', titulo: 'Código', largura: 1.2 }, { chave: 'turma', titulo: 'Turma', largura: 2.6 }, { chave: 'unidade', titulo: 'Unidade', largura: 2.6 }, { chave: 'fase', titulo: 'Fase', largura: 1.4 }, { chave: 'vagas', titulo: 'Vagas', alinhamento: 'direita' }, { chave: 'ocupadas', titulo: 'Ocupadas', alinhamento: 'direita' }, { chave: 'livres', titulo: 'Livres', alinhamento: 'direita' }, { chave: 'ocupacao', titulo: '%', alinhamento: 'direita' }, { chave: 'espera', titulo: 'Espera', alinhamento: 'direita' }], linhas, totais: { codigo: 'Total', ...tot, ocupacao: pct(razao(tot.ocupadas, tot.vagas)) } }];
        }
        case 'demanda': {
            const espera = r.turmas.filter(t => t.lista_espera).map(t => ({ codigo: t.codigo, turma: t.nome, curso: t.curso, fase: FASE[t.fase], vagas: t.vagas, espera: t.lista_espera, livres: t.livres })).sort((a, b) => b.espera - a.espera);
            const lotadas = r.turmas.filter(t => t.livres === 0 && ['inscricoes_abertas', 'futura', 'em_andamento'].includes(t.fase));
            const ch = chatbot.resumo(extras.chatbot, { de: f.de, ate: f.ate, nomeTurma: id => ctx.turmaPorId.get(id)?.nome });
            const interesse = D.contar((ctx.state.interessados || []).filter(l => l.status === 'aguardando'), 'perfil_curso');
            const porCurso = D.contar(r.inscricoes.filter(i => D.situacao(i) === 'lista_espera'), i => ctx.turmaPorId.get(i.curso_id)?.curso);
            return [{ tipo: 'indicadores', titulo: 'Demanda não atendida', itens: [{ rotulo: 'Pessoas na lista de espera', valor: num(espera.reduce((s, l) => s + l.espera, 0)) }, { rotulo: 'Turmas lotadas em oferta', valor: num(lotadas.length) }, { rotulo: 'Procura sem vaga no chatbot', valor: num(ch.totais.lotados) }, { rotulo: 'Interessados aguardando', valor: num(interesse.reduce((s, x) => s + x.total, 0)) }] },
                barras('Lista de espera por curso', porCurso, 12, 'Cursos em que a procura superou as vagas: candidatos a novas turmas.'),
                { tipo: 'tabela', titulo: 'Turmas com lista de espera', colunas: [{ chave: 'codigo', titulo: 'Código', largura: 1.2 }, { chave: 'turma', titulo: 'Turma', largura: 3 }, { chave: 'fase', titulo: 'Fase', largura: 1.4 }, { chave: 'vagas', titulo: 'Vagas', alinhamento: 'direita' }, { chave: 'livres', titulo: 'Livres', alinhamento: 'direita' }, { chave: 'espera', titulo: 'Na fila', alinhamento: 'direita' }], linhas: espera, totais: { codigo: 'Total', ...soma(espera, ['vagas', 'livres', 'espera']) } },
                ...(interesse.length ? [barras('Interessados por área (cadastro espontâneo)', interesse, 10)] : []),
                { tipo: 'texto', titulo: 'Leitura recomendada', paragrafos: ['Cursos com fila maior que 50% das vagas da turma indicam demanda para uma nova turma no mesmo bairro ou em unidade próxima.', 'A procura sem vaga no chatbot conta atendimentos que tentaram inscrição em turma sem vaga livre; uma mesma pessoa pode tentar mais de uma vez.'] }];
        }
        case 'bairros': {
            const porBairro = new Map();
            for (const i of r.inscricoes) { const b = i.bairro || 'Não informado'; const x = porBairro.get(b) || { bairro: b, inscricoes: 0, confirmadas: 0, concluintes: 0, trabalhadores: 0 }; x.inscricoes++; const s = D.situacao(i); if (['matriculado', 'concluido', 'nao_concluido', 'desistente'].includes(s)) x.confirmadas++; if (s === 'concluido') x.concluintes++; if (D.vinculoDe(i) === 'trabalhador') x.trabalhadores++; porBairro.set(b, x); }
            const linhas = [...porBairro.values()].sort((a, b) => b.inscricoes - a.inscricoes).map(l => ({ ...l, participacao: pct(razao(l.inscricoes, r.inscricoes.length)) }));
            return [barras('Inscrições por bairro', linhas.map(l => ({ rotulo: l.bairro, total: l.inscricoes })), 15),
                { tipo: 'tabela', titulo: 'Participação por bairro', descricao: 'Para quem trabalha em Vitória e mora em outro município, o bairro informado é o do local de trabalho quando disponível.', colunas: [{ chave: 'bairro', titulo: 'Bairro', largura: 3 }, { chave: 'inscricoes', titulo: 'Inscrições', alinhamento: 'direita' }, { chave: 'participacao', titulo: '% do total', alinhamento: 'direita' }, { chave: 'confirmadas', titulo: 'Confirmadas', alinhamento: 'direita' }, { chave: 'concluintes', titulo: 'Concluintes', alinhamento: 'direita' }, { chave: 'trabalhadores', titulo: 'Trabalham em Vitória', alinhamento: 'direita' }], linhas, totais: { bairro: 'Total', ...soma(linhas, ['inscricoes', 'confirmadas', 'concluintes', 'trabalhadores']), participacao: '100%' } }];
        }
        case 'elegibilidade': {
            const v = D.contar(r.inscricoes, i => D.VINCULO[D.vinculoDe(i)] || 'Não informado');
            const comprovantes = D.contar(r.inscricoes.filter(i => i.elegibilidade?.comprovante), i => ({ residencia: 'Comprovante de residência', trabalho: 'Comprovante de trabalho' }[i.elegibilidade.comprovante]));
            const ch = chatbot.resumo(extras.chatbot, { de: f.de, ate: f.ate });
            const indeferidas = r.inscricoes.filter(i => D.situacao(i) === 'indeferido');
            return [{ tipo: 'indicadores', titulo: 'Regra do programa: morar OU trabalhar em Vitória (ES)', itens: [{ rotulo: 'Moram em Vitória', valor: num(v.find(x => x.rotulo === D.VINCULO.morador)?.total || 0) }, { rotulo: 'Trabalham em Vitória', valor: num(v.find(x => x.rotulo === D.VINCULO.trabalhador)?.total || 0) }, { rotulo: 'Comprovantes conferidos', valor: num(comprovantes.reduce((s, x) => s + x.total, 0)) }, { rotulo: 'Indeferidas', valor: num(indeferidas.length) }, { rotulo: 'Bloqueadas no chatbot por falta de vínculo', valor: num(ch.totais.inelegiveis) }] },
                barras('Vínculo declarado nas inscrições', v), barras('Comprovantes conferidos na validação', comprovantes),
                { tipo: 'texto', paragrafos: ['O chatbot não coleta dados de quem declara não morar nem trabalhar em Vitória; esses atendimentos aparecem apenas como contagem anônima.', 'A confirmação da inscrição no sistema exige o registro do comprovante conferido (residência ou trabalho) compatível com o vínculo declarado.'] }];
        }
        case 'desempenho': {
            const linhas = desempenhoPorCurso(ctx, r);
            return [{ tipo: 'tabela', titulo: 'Indicadores por curso', colunas: colunasDesempenho, linhas, totais: { curso: 'Total', ...soma(linhas, ['turmas', 'vagas', 'inscricoes', 'concluidos', 'certificados']) } },
                { tipo: 'barras', titulo: 'Inscrições por curso', itens: linhas.slice(0, 15).map(l => ({ rotulo: l.curso, valor: l.inscricoes })) }];
        }
        case 'conclusao': {
            const encerradas = r.turmas.filter(t => t.fase === 'concluida');
            const linhas = encerradas.map(t => { const insc = r.inscricoes.filter(i => i.curso_id === t.id); const c = s => insc.filter(i => D.situacao(i) === s).length; const fin = c('concluido') + c('nao_concluido') + c('desistente'); return { codigo: t.codigo, turma: t.nome, termino: br(t.data_termino), matriculas: fin + c('matriculado'), concluintes: c('concluido'), nao_concluintes: c('nao_concluido'), evasao_n: c('desistente'), conclusao: pct(razao(c('concluido'), fin)), evasao: pct(razao(c('desistente'), fin)), frequencia: t.frequencia_media === null ? '—' : `${num(t.frequencia_media)}%` }; });
            const tot = soma(linhas, ['matriculas', 'concluintes', 'nao_concluintes', 'evasao_n']);
            const fin = tot.concluintes + tot.nao_concluintes + tot.evasao_n;
            return [{ tipo: 'indicadores', titulo: 'Resultado das turmas encerradas', itens: [{ rotulo: 'Turmas encerradas', valor: num(encerradas.length) }, { rotulo: 'Concluintes', valor: num(tot.concluintes) }, { rotulo: 'Taxa de conclusão', valor: pct(razao(tot.concluintes, fin)) }, { rotulo: 'Taxa de evasão', valor: pct(razao(tot.evasao_n, fin)) }] },
                { tipo: 'tabela', titulo: 'Conclusão e evasão por turma', colunas: [{ chave: 'codigo', titulo: 'Código', largura: 1.2 }, { chave: 'turma', titulo: 'Turma', largura: 2.6 }, { chave: 'termino', titulo: 'Término' }, { chave: 'matriculas', titulo: 'Matrículas', alinhamento: 'direita' }, { chave: 'concluintes', titulo: 'Concluintes', alinhamento: 'direita' }, { chave: 'nao_concluintes', titulo: 'Não concl.', alinhamento: 'direita' }, { chave: 'evasao_n', titulo: 'Evasões', alinhamento: 'direita' }, { chave: 'conclusao', titulo: 'Conclusão', alinhamento: 'direita' }, { chave: 'evasao', titulo: 'Evasão', alinhamento: 'direita' }, { chave: 'frequencia', titulo: 'Freq. média', alinhamento: 'direita' }], linhas, totais: { codigo: 'Total', ...tot, conclusao: pct(razao(tot.concluintes, fin)), evasao: pct(razao(tot.evasao_n, fin)) } },
                { tipo: 'texto', paragrafos: ['Concluinte: frequência registrada igual ou superior ao mínimo do curso no encerramento da turma. Evasão: abandono registrado pela equipe durante a turma.'] }];
        }
        case 'certificados': {
            const certs = ctx.state.certificados.filter(c => r.turmas.some(t => t.id === c.turma_id) && (!f.de || localDay(c.emitido_em) >= f.de) && (!f.ate || localDay(c.emitido_em) <= f.ate));
            const linhas = r.turmas.map(t => ({ codigo: t.codigo, turma: t.nome, validos: certs.filter(c => c.turma_id === t.id && c.status === 'valido').length, revogados: certs.filter(c => c.turma_id === t.id && c.status === 'revogado').length, carga: t.carga_horaria })).filter(l => l.validos + l.revogados);
            const tot = soma(linhas, ['validos', 'revogados']);
            return [{ tipo: 'indicadores', titulo: 'Certificação', itens: [{ rotulo: 'Certificados válidos', valor: num(tot.validos) }, { rotulo: 'Revogados', valor: num(tot.revogados) }, { rotulo: 'Horas certificadas', valor: num(linhas.reduce((s, l) => s + l.validos * (l.carga || 0), 0)) }] },
                { tipo: 'tabela', titulo: 'Certificados por turma', colunas: [{ chave: 'codigo', titulo: 'Código', largura: 1.2 }, { chave: 'turma', titulo: 'Turma', largura: 3 }, { chave: 'carga', titulo: 'Carga (h)', alinhamento: 'direita' }, { chave: 'validos', titulo: 'Válidos', alinhamento: 'direita' }, { chave: 'revogados', titulo: 'Revogados', alinhamento: 'direita' }], linhas, totais: { codigo: 'Total', ...tot } },
                { tipo: 'texto', paragrafos: ['Cada certificado tem código único e QR Code verificável na página pública de validação. Certificados revogados continuam consultáveis e aparecem como revogados.'] }];
        }
        case 'perfil': {
            const i = ind();
            return [{ tipo: 'indicadores', itens: [{ rotulo: 'Inscrições no recorte', valor: num(i.totais.inscricoes) }, { rotulo: 'Pessoas distintas', valor: num(i.totais.pessoas) }] }, barras('Faixa etária', i.por_faixa_etaria, 8), barras('Gênero', i.por_genero, 6), barras('Vínculo com Vitória', i.por_vinculo), barras('Escolaridade', D.contar(r.inscricoes, 'escolaridade'), 8),
                { tipo: 'texto', paragrafos: ['Dados agregados, sem identificação individual. Categorias "Não informado" indicam campos não coletados pelo canal de inscrição.'] }];
        }
        case 'chatbot': {
            const ch = chatbot.resumo(extras.chatbot, { de: f.de, ate: f.ate, nomeTurma: id => ctx.turmaPorId.get(id)?.nome });
            return [{ tipo: 'indicadores', titulo: 'Atendimento', itens: [{ rotulo: 'Atendimentos', valor: num(ch.totais.atendimentos) }, { rotulo: 'Inscrições concluídas', valor: num(ch.totais.concluidos) }, { rotulo: 'Conversão', valor: pct(ch.totais.conversao) }, { rotulo: 'Abandonos', valor: num(ch.totais.abandonos) }, { rotulo: 'Mensagens', valor: num(ch.totais.mensagens) }, { rotulo: 'Entendimento', valor: pct(ch.totais.taxa_entendimento) }] },
                { tipo: 'barras', titulo: 'Funil do atendimento', itens: ch.funil.map(x => ({ rotulo: x.rotulo, valor: x.total })) },
                { tipo: 'barras', titulo: 'Abandono por etapa', itens: ch.abandono.map(x => ({ rotulo: x.rotulo, valor: x.total })) },
                { tipo: 'barras', titulo: 'Desfechos', itens: ch.desfechos.map(x => ({ rotulo: x.rotulo, valor: x.total })) },
                { tipo: 'tabela', titulo: 'Turmas mais procuradas no assistente', colunas: [{ chave: 'turma', titulo: 'Turma', largura: 4 }, { chave: 'total', titulo: 'Atendimentos', alinhamento: 'direita' }], linhas: ch.mais_procurados },
                { tipo: 'tabela', titulo: 'Dúvidas que o assistente não soube responder', descricao: 'Textos mascarados: números e e-mails são removidos antes de gravar.', colunas: [{ chave: 'texto', titulo: 'Pergunta (mascarada)', largura: 5 }, { chave: 'total', titulo: 'Vezes', alinhamento: 'direita' }], linhas: ch.perguntas_sem_resposta }];
        }
        case 'turma': case 'frequencia': case 'lista_presenca': {
            const t = turmaSelecionada();
            const raw = ctx.state.cursos.find(x => x.id === t.id);
            const chamadas = ctx.chamadasPorTurma.get(t.id) || [];
            const alunos = (ctx.inscricoesPorTurma.get(t.id) || []).filter(i => ['matriculado', 'concluido', 'nao_concluido', 'desistente'].includes(D.situacao(i))).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
            if (modelo.id === 'lista_presenca') {
                const aulas = D.aulasDaTurma(raw);
                const data = extras.data_aula || aulas.find(d => d >= ctx.hoje) || aulas.at(-1);
                if (!aulas.includes(data)) fail(400, 'Escolha uma data de aula desta turma.');
                return [{ tipo: 'texto', paragrafos: [`Turma ${t.codigo} · ${t.nome} · ${t.local}`, `Aula de ${br(data)} (${aulas.indexOf(data) + 1}ª de ${aulas.length}) · ${t.horario_inicio} às ${t.horario_termino} · Instrutor(a): ${t.instrutor || 'a definir'}`] },
                    { tipo: 'tabela', titulo: 'Assinaturas', colunas: [{ chave: 'n', titulo: 'Nº', alinhamento: 'centro', largura: 0.5 }, { chave: 'nome', titulo: 'Nome do aluno', largura: 4 }, { chave: 'protocolo', titulo: 'Protocolo', largura: 1.4 }, { chave: 'assinatura', titulo: 'Assinatura', largura: 5 }],
                        linhas: alunos.filter(i => D.situacao(i) === 'matriculado' || D.situacao(i) === 'concluido').map((i, n) => ({ n: n + 1, nome: i.nome, protocolo: `QV-${String(i.id).padStart(6, '0')}`, assinatura: '' })) },
                    { tipo: 'texto', paragrafos: ['Instrutor(a): ______________________________________    Visto da coordenação: ______________________________', 'Depois da aula, registre a chamada no Portal de Gestão (Frequência) para atualizar os indicadores.'] }];
            }
            const linhasFreq = alunos.map(i => { const fr = D.frequenciaDaInscricao(i, chamadas); return { nome: i.nome, protocolo: `QV-${String(i.id).padStart(6, '0')}`, situacao: D.SITUACOES[D.situacao(i)].rotulo, presencas: fr.presencas, faltas: fr.faltas, justificadas: fr.justificadas, percentual: fr.percentual === null ? '—' : `${num(fr.percentual)}%`, risco: D.situacao(i) === 'matriculado' ? D.riscoEvasao(fr, t.frequencia_minima) || '' : '' }; });
            const colunasFreq = [{ chave: 'nome', titulo: 'Aluno', largura: 3 }, { chave: 'protocolo', titulo: 'Protocolo', largura: 1.3 }, { chave: 'situacao', titulo: 'Situação', largura: 1.4 }, { chave: 'presencas', titulo: 'Pres.', alinhamento: 'direita', largura: 0.7 }, { chave: 'faltas', titulo: 'Faltas', alinhamento: 'direita', largura: 0.7 }, { chave: 'justificadas', titulo: 'Just.', alinhamento: 'direita', largura: 0.7 }, { chave: 'percentual', titulo: 'Freq.', alinhamento: 'direita', largura: 0.8 }, { chave: 'risco', titulo: 'Atenção', largura: 2.2 }];
            const porAula = { tipo: 'serie', titulo: 'Presença por aula registrada', rotulos: chamadas.slice(-12).map(c => br(c.data).slice(0, 5)), series: [{ nome: 'Presentes', valores: chamadas.slice(-12).map(c => Object.values(c.registros || {}).filter(v => v === 'P').length) }, { nome: 'Ausentes', valores: chamadas.slice(-12).map(c => Object.values(c.registros || {}).filter(v => v !== 'P').length) }] };
            if (modelo.id === 'frequencia') return [{ tipo: 'indicadores', itens: [{ rotulo: 'Aulas realizadas', valor: `${t.aulas_realizadas} de ${t.aulas_total}` }, { rotulo: 'Chamadas registradas', valor: num(chamadas.length) }, { rotulo: 'Frequência média', valor: t.frequencia_media === null ? '—' : `${num(t.frequencia_media)}%` }, { rotulo: 'Mínimo para certificado', valor: `${t.frequencia_minima}%` }] }, ...(chamadas.length ? [porAula] : []), { tipo: 'tabela', titulo: 'Frequência por aluno', colunas: colunasFreq, linhas: linhasFreq }];
            const fila = D.filaDeEspera(ctx, t.id);
            return [{ tipo: 'indicadores', titulo: `${t.codigo} · ${FASE[t.fase]}`, itens: [{ rotulo: 'Vagas', valor: num(t.vagas), detalhe: `${t.ocupadas} ocupadas, ${t.livres} livres` }, { rotulo: 'Lista de espera', valor: num(fila.length) }, { rotulo: 'Aulas', valor: `${t.aulas_realizadas}/${t.aulas_total}`, detalhe: t.dias_rotulo }, { rotulo: 'Frequência média', valor: t.frequencia_media === null ? '—' : `${num(t.frequencia_media)}%` }, { rotulo: 'Concluintes', valor: num(t.por_situacao.concluido || 0) }, { rotulo: 'Certificados', valor: num(t.certificados) }] },
                { tipo: 'tabela', titulo: 'Dados da turma', colunas: [{ chave: 'campo', titulo: 'Campo', largura: 1.4 }, { chave: 'valor', titulo: 'Informação', largura: 4 }], linhas: [['Curso', t.curso], ['Área', t.area], ['Unidade', t.local], ['Modalidade', t.modalidade], ['Instrutor(a)', t.instrutor || 'A definir'], ['Período das aulas', `${br(t.data_inicio)} a ${br(t.data_termino)}`], ['Dias e horário', `${t.dias_rotulo} · ${t.horario_inicio} às ${t.horario_termino}`], ['Carga horária', `${t.carga_horaria || '—'} h`], ['Inscrições pelo chatbot', `${br(t.abertura)} a ${br(t.encerramento_inscricao)}`], ['Situação no site', t.situacao_rotulo || '—']].map(([campo, valor]) => ({ campo, valor })) },
                ...(chamadas.length ? [porAula] : []), { tipo: 'tabela', titulo: 'Participantes e frequência', colunas: colunasFreq, linhas: linhasFreq },
                ...(fila.length ? [{ tipo: 'tabela', titulo: 'Lista de espera (ordem de chegada)', colunas: [{ chave: 'pos', titulo: 'Posição', alinhamento: 'centro', largura: 0.7 }, { chave: 'nome', titulo: 'Nome', largura: 3 }, { chave: 'data', titulo: 'Inscrição', largura: 1.2 }], linhas: fila.map((i, n) => ({ pos: n + 1, nome: i.nome, data: br(localDay(i.criado_em)) })) }] : []),
                ...((raw.reagendamentos || []).length || raw.cancelamento ? [{ tipo: 'texto', titulo: 'Ocorrências', paragrafos: [...(raw.reagendamentos || []).map(x => `${br(x.em)} · Reagendada por ${x.por}: ${x.motivo}`), ...(raw.cancelamento ? [`${br(raw.cancelamento.em)} · Cancelada por ${raw.cancelamento.por}: ${raw.cancelamento.motivo}`] : [])] }] : [])];
        }
        case 'matriculados': {
            const linhas = r.inscricoes.filter(i => D.situacao(i) === 'matriculado').map(i => ({ turma: `${ctx.turmaPorId.get(i.curso_id).codigo} · ${ctx.turmaPorId.get(i.curso_id).nome}`, nome: i.nome, protocolo: `QV-${String(i.id).padStart(6, '0')}`, bairro: i.bairro || '—', vinculo: D.VINCULO[D.vinculoDe(i)] || '—', total: 1 }))
                .sort((a, b) => a.turma.localeCompare(b.turma, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'));
            return [{ tipo: 'tabela', titulo: 'Alunos com inscrição confirmada', agrupar: 'turma', colunas: [{ chave: 'turma', titulo: 'Turma', largura: 3 }, { chave: 'nome', titulo: 'Aluno', largura: 3 }, { chave: 'protocolo', titulo: 'Protocolo', largura: 1.3 }, { chave: 'bairro', titulo: 'Bairro', largura: 1.6 }, { chave: 'vinculo', titulo: 'Vínculo', largura: 1.6 }, { chave: 'total', titulo: 'Qtd.', alinhamento: 'direita', largura: 0.6 }], linhas, totais: { turma: 'Total de alunos', total: linhas.length } }];
        }
        default: fail(404, 'Modelo de relatório não encontrado.');
    }
}
const FASE = { planejada: 'Planejada', rascunho: 'Rascunho', futura: 'Inscrições em breve', inscricoes_abertas: 'Inscrições abertas', em_andamento: 'Em andamento', concluida: 'Concluída', cancelada: 'Cancelada', arquivada: 'Arquivada' };

function createRelatoriosRouter(db, staff, options = {}) {
    const now = () => (typeof options.now === 'function' ? options.now() : Date.now());
    const demo = options.demo === true;
    const router = express.Router();
    const { exigirEquipe } = staff;
    const permitido = (req, m) => req.equipe.permissoes.has(m.permissao) && (!m.pessoal || req.equipe.permissoes.has('relatorios.pessoais'));
    const wrap = fn => async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try { await fn(req, res); } catch (e) { if (!e.status || e.status >= 500) console.error('[relatorios]', e.message); res.status(e.status || 503).json({ error: e.status && e.status < 500 ? e.message : 'Não foi possível gerar o relatório.' }); }
    };
    router.get('/api/gestao/relatorios', exigirEquipe, wrap(async (req, res) => res.json(modelos.filter(m => permitido(req, m)))));
    router.get('/api/gestao/relatorios/:modelo', exigirEquipe, wrap(async (req, res) => {
        const modelo = modelos.find(m => m.id === req.params.modelo);
        if (!modelo || !permitido(req, modelo)) fail(404, 'Modelo de relatório não encontrado.');
        const formato = String(req.query.formato || 'json');
        if (!['json', 'pdf', 'xlsx', 'csv'].includes(formato)) fail(400, 'Formato inválido.');
        const consulta = { ...req.query };
        if (modelo.id === 'anual') { const ano = /^\d{4}$/.test(String(req.query.ano || '')) ? String(req.query.ano) : localDay(now()).slice(0, 4); consulta.de = `${ano}-01-01`; consulta.ate = `${ano}-12-31`; }
        const f = D.validarFiltros(consulta);
        for (const k of modelo.exige || []) if (!f[k]) fail(400, 'Selecione a turma para este relatório.');
        const ctx = D.contexto(await db.readState(), now(), { demo });
        const turmasPermitidas = req.equipe.perfil === 'instrutor' ? new Set(ctx.turmas.filter(t => t.instrutor_id === req.equipe.instrutor_id).map(t => t.id)) : null;
        if (turmasPermitidas && f.turma && !turmasPermitidas.has(f.turma)) fail(404, 'Turma não encontrada.');
        const b = req.query.de_b || req.query.ate_b ? D.validarFiltros({ de: req.query.de_b, ate: req.query.ate_b }) : null;
        const dataAula = req.query.data_aula ? String(req.query.data_aula).slice(0, 10) : null;
        const secoes = gerar(modelo, ctx, f, { turmasPermitidas, chatbot: await db.doc('chatbot').read(), b, data_aula: dataAula });
        const nomeOpcao = (lista, id) => lista.find(x => x.id === id);
        const filtros = [
            f.curso && { rotulo: 'Curso', valor: ctx.catalogo.get(f.curso)?.nome || '—' },
            f.turma && { rotulo: 'Turma', valor: `${ctx.turmaPorId.get(f.turma)?.codigo} · ${ctx.turmaPorId.get(f.turma)?.nome}` },
            f.local && { rotulo: 'Unidade', valor: nomeOpcao(LOCAIS, f.local)?.local || '—' },
            f.situacao && { rotulo: 'Situação', valor: D.SITUACOES[f.situacao].rotulo },
            f.bairro && { rotulo: 'Bairro', valor: f.bairro }, f.vinculo && { rotulo: 'Vínculo', valor: D.VINCULO[f.vinculo] },
            b && { rotulo: 'Período B', valor: `${br(b.de)} a ${br(b.ate)}` }, dataAula && { rotulo: 'Aula', valor: br(dataAula) },
            turmasPermitidas && { rotulo: 'Escopo', valor: 'Turmas sob responsabilidade do instrutor' },
        ].filter(Boolean);
        const documento = { modelo: modelo.id, titulo: modelo.titulo, subtitulo: modelo.descricao, periodo: modelo.id === 'anual' ? `Ano de ${f.de.slice(0, 4)}` : f.de || f.ate ? `${f.de ? br(f.de) : 'início'} a ${f.ate ? br(f.ate) : 'hoje'}` : 'Todo o período',
            emitido_em: new Date(now()).toISOString(), emitido_por: `${req.equipe.nome} (${req.equipe.perfil_nome})`, filtros, demonstrativo: demo, confidencial: Boolean(modelo.pessoal),
            orientacao: ['lista_presenca', 'frequencia', 'matriculados', 'ocupacao', 'conclusao', 'desempenho', 'inscricoes', 'anual'].includes(modelo.id) ? 'paisagem' : 'retrato', secoes };
        if (formato !== 'json' || modelo.pessoal) await db.auditLog.append([entrada(req.equipe, formato === 'json' ? 'relatorio.visualizar' : 'relatorio.exportar', { entidade: 'relatorio', entidade_id: modelo.id, resumo: `${formato === 'json' ? 'Visualizou' : `Exportou (${formato.toUpperCase()})`} "${modelo.titulo}"${filtros.length ? ` · ${filtros.map(x => `${x.rotulo}: ${x.valor}`).join('; ').slice(0, 160)}` : ''}`, ip: clientIp(req) }, now())]);
        const arquivo = `qualifica-vix-${modelo.id}-${localDay(now())}`;
        if (formato === 'json') return res.json(documento);
        if (formato === 'pdf') return res.type('application/pdf').attachment(arquivo + '.pdf').send(await require('./pdf').renderRelatorio(documento));
        const tabelas = secoes.filter(s => s.tipo === 'tabela');
        const resumo = secoes.filter(s => s.tipo === 'indicadores').flatMap(s => s.itens.map(i => ({ indicador: i.rotulo, valor: i.valor, detalhe: i.detalhe || '' })))
            .concat(secoes.filter(s => s.tipo === 'barras').flatMap(s => s.itens.map(i => ({ indicador: `${s.titulo}: ${i.rotulo}`, valor: s.formato === 'percentual' ? pct(i.valor) : i.valor, detalhe: '' }))));
        if (formato === 'csv') {
            const t = tabelas[0];
            const conteudo = t ? csv(t.colunas, t.totais ? [...t.linhas, t.totais] : t.linhas) : csv([{ chave: 'indicador', titulo: 'Indicador' }, { chave: 'valor', titulo: 'Valor' }, { chave: 'detalhe', titulo: 'Detalhe' }], resumo);
            return res.attachment(arquivo + '.csv').type('text/csv; charset=utf-8').send(conteudo);
        }
        const cabecalho = [[`Qualifica Vix · ${documento.titulo}`], [`Período: ${documento.periodo} · Emitido em ${new Date(now()).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} por ${documento.emitido_por}`], [filtros.length ? `Filtros: ${filtros.map(x => `${x.rotulo}: ${x.valor}`).join('; ')}` : 'Filtros: nenhum'], ...(demo ? [['Base de apresentação, sem dados oficiais']] : []), ...(modelo.pessoal ? [['Contém dados pessoais — uso restrito (LGPD)']] : []), []];
        const planilhas = [...(resumo.length ? [{ nome: 'Resumo', colunas: [{ chave: 'indicador', titulo: 'Indicador' }, { chave: 'valor', titulo: 'Valor' }, { chave: 'detalhe', titulo: 'Detalhe' }], linhas: resumo, cabecalho }] : []),
            ...tabelas.map((t, n) => ({ nome: t.titulo || `Tabela ${n + 1}`, colunas: t.colunas, linhas: t.totais ? [...t.linhas, t.totais] : t.linhas, cabecalho: resumo.length ? undefined : cabecalho }))];
        res.attachment(arquivo + '.xlsx').type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(xlsx(planilhas.length ? planilhas : [{ nome: 'Relatório', colunas: [{ chave: 'x', titulo: 'Sem dados' }], linhas: [], cabecalho }]));
    }));
    return router;
}

module.exports = { createRelatoriosRouter, modelos, gerar };
