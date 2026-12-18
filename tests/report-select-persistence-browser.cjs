const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const source = fs.readFileSync(process.env.TG_REPORT_SOURCE || 'app-principal.js', 'utf8');
const models = Object.fromEntries([...source.matchAll(/(\w+):\s*"([A-Za-z0-9+/=]{10000,})"/g)]
    .map(([, type, encoded]) => [type, Buffer.from(encoded, 'base64').toString('utf8')]));
const fn = name => {
    const start = source.search(new RegExp('        (?:async )?function ' + name + '\\('));
    assert(start >= 0, name);
    return source.slice(start, source.indexOf('\n        }', start) + 10);
};
const helpers = source.slice(source.indexOf('        function _tgAssinaturasRascunhoRuntime'),
    source.indexOf('        // O nome fiscal faz parte do branding:'));
const prepare = new Function(helpers + ';return _tgPrepararAssinaturasRascunho;')();
const custom = source.slice(source.indexOf('        function _gerarTemplateRelatorioCustom'),
    source.indexOf('        // ===== Relatórios de Especialidade (REX/'));
models.CUSTOM = new Function('escapeHtmlSimples', custom +
    ';return _gerarTemplateRelatorioCustom({nome:"Custom QA",campos:[{id:"qa-select",tipo:"lista",label:"Teste",opcoes:["Inicial","Escolhida"]}]});')(s => String(s ?? ''));

const sign = frame => frame.locator('body').evaluate(() => {
    const c = document.getElementById('sign_tecnico') || document.getElementById('_relCanvasTec');
    if (!c) throw new Error('Missing technician canvas');
    c.getContext('2d').fillRect(5, 5, 12, 12);
    c._relDrawn = true;
    window.TGReportDraftSignatures.remember(c);
});
const selectValues = frame => frame.locator('table.ext select').evaluateAll(nodes => nodes.slice(0, 2).map(el => el.value));

async function rexRoundTrip(browser) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
        await page.setContent('<body></body>');
        await page.addScriptTag({ content: helpers + '\n' +
            fn('_tgAtualizarNomeFiscalDocumento') + '\n' +
            fn('_tgPrepararNomeFiscalEspecialidade') + '\n' +
            fn('_tgPrepararJanelaRelatorio') + '\n' +
            fn('_abrirModalRelatorioEspecialidade') + '\nvar _relEspecOnMessageAtual=null;' });
        await page.evaluate(html => {
            window.REPORT_TEMPLATES = { REX: html };
            window.REPORT_TYPE_DEFS = { REX: { nome: 'Extintores' } };
            const os = id => ({ id, adminId: 'tenant', clienteId: 'cl', localId: 'local' });
            window.dados = {
                servicos: [os('prior'), os('current')], clientes: [{ id: 'cl', nome: 'Cliente QA' }],
                administradores: [{ id: 'tenant' }], relatoriosEspecialidade: []
            };
            window.usuarioLogado = { id: 'tech', adminId: 'tenant', role: 'subadmin', nome: 'QA' };
            let n = 0;
            Object.assign(window, {
                _tenantId: () => 'tenant', _numeroSeqPreview: () => n + 1,
                getDataHoje: () => '2026-12-18', obterNomeFuncionario: () => 'QA',
                escapeHtmlSimples: x => String(x ?? ''), gerarId: () => 'report-' + (++n),
                _uploadTextoStorage: async () => false, _uploadImagemStorage: async () => false,
                guardarDados: async () => {}, renderizarTudo: () => {}, alert: () => {}, prompt: () => null
            });
        }, models.REX);
        async function open(id) {
            await page.evaluate(id => _abrirModalRelatorioEspecialidade(id, 'REX', () => {}), id);
            const frame = page.frameLocator('#re_iframe');
            await frame.locator('#_relBtnRascunho').waitFor();
            // The real editor schedules restoration of historical data after draft restoration.
            await page.waitForTimeout(700);
            return frame;
        }
        async function saved(id, draft) {
            await page.waitForFunction(({ id, draft }) => dados.relatoriosEspecialidade.some(r => r.servicoId === id && !!r.rascunho === draft), { id, draft });
            await page.waitForFunction(() => !document.querySelector('#overlayRelEspec').classList.contains('open'));
            return page.evaluate(({ id, draft }) => dados.relatoriosEspecialidade.find(r => r.servicoId === id && !!r.rascunho === draft), { id, draft });
        }
        // Older completed report has the same registration text but empty combo boxes.
        let frame = await open('prior');
        await frame.locator('table.ext input[type=text]').first().fill('Registo QA');
        await sign(frame);
        await frame.locator('#_relBtnConcluir').click();
        await saved('prior', false);
        frame = await open('current');
        assert.equal(await frame.locator('table.ext input[type=text]').first().inputValue(), 'Registo QA', 'new OS still inherits the prior report');
        await frame.locator('table.ext select').nth(0).selectOption('Pó Químico ABC');
        await frame.locator('table.ext select').nth(1).selectOption('Água');
        await frame.locator('table.ext input[type=text]').nth(1).fill('Novo registo QA');
        // No equipment column is added before saving.
        await frame.locator('#_relBtnRascunho').click();
        const draft = await saved('current', true);
        const state = JSON.parse(draft.campos.estadoRex);
        assert.equal(state.state[state.colIds[0]].tipoAgente, 'Pó Químico ABC');
        assert.equal(state.state[state.colIds[1]].tipoAgente, 'Água');
        frame = await open('current');
        assert.deepEqual(await selectValues(frame), ['Pó Químico ABC', 'Água'], 'draft must override previous completed report');
        assert.equal(await frame.locator('table.ext input[type=text]').nth(1).inputValue(), 'Novo registo QA');
        // Re-render as happens when another column is added and finalize without touching the selectors.
        await frame.locator('body').evaluate(() => addExtintor());
        assert.deepEqual(await selectValues(frame), ['Pó Químico ABC', 'Água']);
        await sign(frame);
        await frame.locator('#_relBtnConcluir').click();
        const final = await saved('current', false);
        const snapshot = await page.evaluate(html => {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            return { values: [...doc.querySelectorAll('table.ext select')].slice(0,2).map(el => el.value),
                registration: doc.querySelectorAll('table.ext input[type=text]')[1].value };
        }, final.campos.htmlSnapshot);
        assert.deepEqual(snapshot.values, ['Pó Químico ABC', 'Água'], 'selected values in final saved HTML');
        assert.equal(snapshot.registration, 'Novo registo QA');
        console.log('PASS REX: previous report inheritance, draft priority, extra extinguisher, final saved values');
    } finally { await page.close(); }
}

async function legacySnapshots(browser) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    try {
        for (const [type, html] of Object.entries(models)) {
            if (type === 'REX') continue; // REX uses the structured draft path tested above.
            const prepared = prepare(html);
            assert.equal(prepare(prepared), prepared, type + ' compatibility upgrade is idempotent');
            // Mimic HTML from already signed draft runtimes shipped before the fix.
            const oldPattern = "[...el.options].forEach(o=>o.removeAttribute('selected')); if(el.selectedOptions[0]) el.selectedOptions[0].setAttribute('selected','selected');";
            const newPattern = "const selecionadas = [...el.options].map(o=>o.selected); [...el.options].forEach((o,i)=>o.toggleAttribute('selected',selecionadas[i])); [...el.options].forEach((o,i)=>{o.selected=selecionadas[i];});";
            const oldDraft = prepared.replaceAll(newPattern, oldPattern);
            await page.setContent('<iframe></iframe><script>window.messages=[];addEventListener("message",e=>messages.push(e.data));</script>');
            await page.locator('iframe').evaluate((frame, content) => frame.srcdoc = content, prepare(oldDraft));
            const frame = page.frameLocator('iframe');
            await frame.locator('#_relBtnRascunho').waitFor();
            const {value:wanted, synthetic} = await frame.locator('body').evaluate(() => {
                let el = [...document.querySelectorAll('select')].find(x => x.options.length > 1 && x.options[1].value !== x.options[0].value);
                // Some forms only have checkboxes; exercise their shared select serializer
                // with a synthetic select when there are no native list controls.
                const synthetic = !el;
                if (!el) { el = document.createElement('select');el.innerHTML='<option value="empty">Initial</option><option value="chosen">Selected</option>';document.body.append(el); }
                // Restored selections are set through HTML attributes, not input interaction.
                el.setAttribute('data-qa-selection','1');
                [...el.options].forEach((o,i)=>o.toggleAttribute('selected',i===1));
                const replacement = document.createElement('div');replacement.innerHTML=el.outerHTML;el.replaceWith(replacement.firstElementChild);
                return { value: document.querySelector('[data-qa-selection]').value, synthetic };
            });
            assert.notEqual(wanted, '', type + ' nonempty selection');
            await frame.locator('#_relBtnRascunho').click();
            await page.waitForFunction(() => messages.some(m=>m.type==='relatorioEspecialidadeRascunho'));
            const selectedIn = (kind) => page.evaluate(kind=>{
                const m=messages.find(x=>x.type===kind);
                return new DOMParser().parseFromString(m.html,'text/html').querySelector('[data-qa-selection]')?.value;
            },kind);
            assert.equal(await selectedIn('relatorioEspecialidadeRascunho'), wanted, type + ' saved draft');
            await sign(frame);
            await frame.locator('#_relBtnConcluir').click();
            await page.waitForFunction(() => messages.some(m=>m.type==='relatorioEspecialidadeConcluido'));
            assert.equal(await selectedIn('relatorioEspecialidadeConcluido'), wanted, type + ' final saved report');
            console.log('PASS '+type+': previous HTML draft upgrade and selected option in draft/final snapshot'+(synthetic?' (synthetic select; template has no native lists)':''));
        }
    } finally { await page.close(); }
}
(async () => {
    const browser = await chromium.launch({ headless:true, executablePath:process.env.CHROMIUM_BINARY, args:['--no-sandbox','--disable-dev-shm-usage'] });
    try { await rexRoundTrip(browser); await legacySnapshots(browser); }
    finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
