// Real form and detail views with synthetic data; no production writes.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_BINARY ? { executablePath: process.env.CHROMIUM_BINARY, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {}) });
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        const main = fs.readFileSync('app-principal.js', 'utf8');
        const testSource = fs.readFileSync('tests/contract-maintenance.test.cjs', 'utf8');
        const fixture = testSource.slice(testSource.indexOf(' w.usuarioLogado='), testSource.indexOf(" w.eval('var")).replaceAll('w.', 'window.');
        const names = [...testSource.match(/w\.eval\('var[^]*?\+\[([^]*?)\]\.map\(fn\)/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
        names.push('_contratosDaInstalacao', '_contratoSistemasLabel', '_contratosInstalacaoHTML', 'abrirVerOS', '_abrirObraLongaDetalheReal');
        const functions = names.map(name => main.match(new RegExp('        (?:async )?function ' + name + '\\([^]*?\\n        \\}'))[0]).join('\n');
        await page.setContent('<html lang="pt"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="modalContratoOverlay" class="modal-overlay"><div class="modal" style="max-width:900px"><h2 id="modalContratoTitulo"></h2><div class="modal-body" id="modalContratoCampos"></div></div></div><div id="modalGerarOSCampos"></div><div id="modalGerarOSOverlay"></div><div id="modalGenericoOverlay" class="modal-overlay"><div class="modal"><h2 id="modalGenericoTitulo"></h2><form id="modalGenericoForm"><div id="modalGenericoCampos"></div><div class="modal-actions"><button class="btn-success">Fechar</button></div></form></div></div></body></html>');
        await page.addStyleTag({ content: fs.readFileSync('styles.css', 'utf8') });
        await page.addScriptTag({ content: fixture + '\nvar contratoEditandoId=null,contratoNovoId=null,_ctEquipamentosAtuais=[],gerarOSContratoId=null,registoContratoId=null;\n' + functions });
        await page.addScriptTag({ content: fs.readFileSync('tg-contract-maintenance.js', 'utf8') });
        await page.evaluate(() => { c.locaisIds = ['l']; c.equipamentosIds = ['e1', 'e3']; abrirModalContrato('ct'); });
        assert(await page.locator('#ct_numero').isVisible());
        assert.equal(await page.locator('#ct_numero').inputValue(), 'CT-1');
        await page.locator('#ct_numero').fill('INTERNO/42');
        await page.evaluate(() => salvarContrato());
        assert.equal(await page.evaluate(() => c.numero), 'INTERNO/42');
        await page.evaluate(() => abrirModalContrato('ct'));
        assert.equal(await page.locator('#ct_numero').inputValue(), 'INTERNO/42');
        await page.setViewportSize({ width: 390, height: 844 });
        assert(await page.locator('#ct_numero').isVisible());
        const bounds = await page.locator('#ct_numero').boundingBox();
        assert(bounds.x >= 0 && bounds.x + bounds.width <= 391);

        await page.evaluate(() => {
            document.getElementById('modalContratoOverlay').classList.remove('open');
            window.usuarioLogado = { id: 'f', adminId: 'a', role: 'funcionario' };
            window.dados.servicos.push({ id: 'os', adminId: 'a', clienteId: 'c', localId: 'l', contratoId: 'ct', numeroRegisto: 'OS-1' });
            window._osMapaInfo = () => null; window.obterNomeCliente = () => 'Cliente';
            window.adminDoUtilizador = () => admin; window.expressAtivo = () => false;
            window._podeGerirRegisto = () => false; window._verOsMostrar = () => {};
            abrirVerOS('os');
        });
        assert.match(await page.locator('#modalGenericoCampos .tg-contract-references').innerText(), /INTERNO\/42.*CCTV/);
        assert.equal(await page.locator('#modalGenericoCampos input').count(), 0);
        await page.evaluate(() => {
            window.dados.obras = [{ id: 'obra', adminId: 'a', clienteId: 'c', localId: 'l', nome: 'Obra', estado: 'ativa' }];
            window.totalHorasObra = () => 0; window.obrasAvancadoAtivo = () => false;
            window._nomesAtribuidosObraColorido = () => 'Técnico'; window._moradaCompletaObra = () => 'Rua';
            window._formatarTempoTrabalhado = () => '0 h'; window._botaoPontoObraHTML = () => '';
            window._obraAutosMedicaoDisponiveis = () => false; window._podeFinalizarObra = () => false;
            window._verObraMostrar = () => {}; _abrirObraLongaDetalheReal('obra');
        });
        assert.match(await page.locator('#modalGenericoCampos .tg-contract-references').innerText(), /INTERNO\/42/);
        await page.setViewportSize({ width: 1280, height: 900 });
        assert(await page.locator('#modalGenericoCampos .tg-contract-references').isVisible());
        assert.deepEqual(errors, []);
        process.stdout.write('Editable contract form and technician OS/work references passed on desktop and mobile.\n');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
