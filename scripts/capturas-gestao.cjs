// Capturas do Portal de Gestão com a demo no ar. Uso:
//   node scripts/capturas-gestao.cjs <email> <senha> [pasta] [larguras separadas por vírgula]
// Relata erros de console, falhas de rede e rolagem horizontal.
const { chromium } = require('@playwright/test');
const path = require('node:path');
const fs = require('node:fs');
const [email, senha, pasta = 'docs/evidencias/gestao', larguras = '1440,390'] = process.argv.slice(2);
const base = process.env.QV_BASE || 'http://127.0.0.1:4173';
const rotas = (process.env.QV_ROTAS || 'visao-geral:/admin,pendencias:/admin/pendencias,inscricoes:/admin/inscricoes,inscricao:/admin/inscricoes?id=1,turmas:/admin/turmas,turma:/admin/turmas/14,turma-espera:/admin/turmas/22?aba=espera,nova-turma:/admin/turmas/nova,cursos:/admin/cursos,indicadores:/admin/indicadores,cidadaos:/admin/cidadaos,ficha:/admin/cidadaos/13,lista-espera:/admin/lista-de-espera,chatbot:/admin/chatbot,calendario:/admin/calendario,frequencia:/admin/frequencia,certificados:/admin/certificados,instrutores:/admin/instrutores,relatorios:/admin/relatorios,equipe:/admin/equipe,auditoria:/admin/auditoria,configuracoes:/admin/configuracoes').split(',').map(x => x.split(/:(.+)/));
(async () => {
  const out = path.resolve(pasta); fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  const problemas = [];
  for (const w of larguras.split(',').map(Number)) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 768 ? 844 : 900 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error' && !/status of 401/.test(m.text())) problemas.push(`${w}px console: ${m.text()}`); });
    page.on('pageerror', e => problemas.push(`${w}px erro: ${e.message}`));
    page.on('requestfailed', r => { if (!r.url().includes('/api/chat/eventos')) problemas.push(`${w}px rede: ${r.url()} ${r.failure()?.errorText}`); });
    await page.goto(base + '/admin/entrar');
    await page.waitForSelector('#email');
    await page.screenshot({ path: path.join(out, `entrar-${w}.png`) });
    await page.fill('#email', email); await page.fill('#senha', senha);
    await page.click('button:has-text("Entrar")');
    await page.waitForURL(u => !u.pathname.endsWith('/entrar'), { timeout: 15000 });
    for (const [nome, rota] of rotas) {
      await page.goto(base + rota, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) problemas.push(`${w}px ${nome}: rolagem horizontal de ${overflow}px`);
      await page.screenshot({ path: path.join(out, `${nome}-${w}.png`), fullPage: true });
    }
    await ctx.close();
  }
  await browser.close();
  console.log(problemas.length ? problemas.join('\n') : 'Sem erros de console, falhas de rede ou rolagem horizontal.');
})().catch(e => { console.error(e.message); process.exitCode = 1; });
