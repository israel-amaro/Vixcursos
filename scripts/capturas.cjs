// Capturas de evidência do ambiente demonstrativo em seis larguras.
// Uso: npm run demo:start (em outro terminal) e depois
//   node scripts/capturas.cjs [pasta-de-saida] [url-base]
const { chromium } = require('@playwright/test');
const path = require('node:path');
const fs = require('node:fs');

const out = path.resolve(process.argv[2] || 'docs/evidencias/depois');
const base = process.argv[3] || 'http://127.0.0.1:4173';
const widths = [375, 390, 768, 1024, 1440, 1920];
const pages = [['inicio', '/'], ['detalhe', '/detalhes/1'], ['assistente', '/pre-inscricao/1'], ['sobre', '/sobre'], ['creditos', '/creditos']];

(async () => {
    fs.mkdirSync(out, { recursive: true });
    const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
    const problems = [];
    for (const width of widths) {
        const context = await browser.newContext({ viewport: { width, height: width < 768 ? 812 : 900 }, reducedMotion: 'reduce' });
        const page = await context.newPage();
        page.on('console', m => { if (m.type() === 'error') problems.push(`${width}px console: ${m.text()}`); });
        page.on('requestfailed', r => problems.push(`${width}px falha de rede: ${r.url()}`));
        for (const [name, url] of pages) {
            await page.goto(base + url, { waitUntil: 'networkidle' });
            // Rola até o fim para carregar imagens lazy antes da captura de página inteira.
            await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } window.scrollTo(0, 0); });
            await page.waitForTimeout(1500);
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            if (overflow > 0) problems.push(`${width}px ${name}: rolagem horizontal de ${overflow}px`);
            await page.screenshot({ path: path.join(out, `${name}-${width}.png`), fullPage: name !== 'assistente' });
        }
        await context.close();
    }
    await browser.close();
    console.log(problems.length ? problems.join('\n') : 'Sem erros de console, falhas de rede ou rolagem horizontal.');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
