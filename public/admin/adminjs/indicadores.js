const byId = id => document.getElementById(id);
const form = byId('filter');
const report = byId('report');
const message = byId('status');
const formatted = new Intl.NumberFormat('pt-BR');
const statusNames = { pendente_validacao: 'Aguardando validação', matriculado: 'Matriculada', concluido: 'Concluída', desistente: 'Desistência', cancelado: 'Cancelada', inscrito: 'Inscrita' };
let activeRequest;

function options(select, list) {
    select.replaceChildren(select.options[0], ...list.map(([key, label]) => new Option(label, key)));
}
function distribution(node, groups) {
    node.replaceChildren();
    const max = Math.max(1, ...groups.map(item => item.total));
    for (const item of groups) {
        const li = document.createElement('li'), count = document.createElement('strong'), bar = document.createElement('meter');
        count.textContent = formatted.format(item.total);
        bar.max = max;
        bar.value = item.total;
        bar.setAttribute('aria-hidden', 'true');
        li.append(item.nome, count, bar);
        node.append(li);
    }
    if (!groups.length) {
        const empty = document.createElement('li');
        empty.textContent = 'Nenhuma inscrição no recorte.';
        node.append(empty);
    }
}
async function update() {
    activeRequest?.abort();
    const controller = activeRequest = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    const query = new URLSearchParams(new FormData(form));
    report.hidden = true;
    message.textContent = 'Carregando indicadores…';
    try {
        const response = await fetch('/api/admin/demo/indicadores?' + query, { signal, cache: 'no-store' });
        if (response.status === 401) return location.replace('/admin/login.html');
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Indicadores indisponíveis.');
        if (controller.signal.aborted) return;
        options(byId('curso'), data.opcoes.cursos.map(c => [c.id, c.nome]));
        options(byId('situacao'), data.opcoes.situacoes.map(key => [key, statusNames[key] || key]));
        byId('curso').value = query.get('curso') || '';
        byId('situacao').value = query.get('situacao') || '';
        for (const key of ['abertas','capacidade','livres','inscricoes','pessoas']) byId(key).textContent = formatted.format(data.totais[key]);
        byId('ocupacao').textContent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 }).format(data.totais.ocupacao);
        byId('ocupacaoInfo').textContent = formatted.format(data.totais.ocupadas) + ' vagas ocupadas de ' + formatted.format(data.totais.capacidade) + ' ofertadas nas turmas selecionadas.';
        distribution(byId('areas'), data.areas);
        distribution(byId('vinculos'), data.vinculos);
        const rows = data.turmas.map(course => {
            const row = document.createElement('tr');
            for (const [index, value] of [course.nome,course.situacao,course.capacidade,course.ocupadas,course.livres,course.inscricoes].entries()) {
                const cell = document.createElement(index === 0 ? 'th' : 'td');
                if (index === 0) cell.scope = 'row';
                cell.textContent = String(value);
                row.append(cell);
            }
            return row;
        });
        byId('turmas').replaceChildren(...rows);
        byId('csv').href = '/api/admin/demo/indicadores.csv?' + query;
        report.hidden = false;
        message.textContent = data.totais.inscricoes ? 'Indicadores atualizados.' : 'Nenhuma inscrição neste recorte. Altere os filtros para consultar outro período.';
    } catch (error) {
        if (!controller.signal.aborted) message.textContent = 'Falha ao consultar os indicadores. ' + (error.message || '') + ' Aplique os filtros para tentar novamente.';
    }
}
form.addEventListener('submit', event => { event.preventDefault(); update(); });
form.addEventListener('reset', () => setTimeout(update, 0));
byId('sair').addEventListener('click', async () => {
    try {
        const response = await fetch('/api/admin/logout', { method: 'POST', signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error();
        location.replace('/admin/login.html');
    } catch { message.textContent = 'Falha ao encerrar a sessão. Tente sair outra vez.'; }
});
update();
