const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('app-principal.js');
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
const definitions = [
    slice('const PLANOS =', '        // Etiqueta pequena'),
    slice('function ehPlanoDemo(', '        function gerarCodigoLicenca('),
    slice('function valorBaseCobradoDe(', '        // ============================================================='),
    slice('const PACKS =', '        function packLimite('),
    slice('const PACK_MODULO_NOME =', '        // O que o pack'),
    slice('function abrirModalCriarAdmin(', '        function fecharModalCriarAdmin('),
].join('\n');

for (const entry of ['index.html', 'login.html']) {
    test(`${entry}: criar administrador exige pack, calcula a validade e permite rever`, async t => {
        const dom = new JSDOM(read(entry), { runScripts: 'outside-only' });
        t.after(() => dom.window.close());
        const win = dom.window;
        const el = selector => win.document.querySelector(selector);
        const click = selector => el(selector).click();
        const form = el('#formCriarAdmin');
        const submit = () => form.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
        const tick = () => new Promise(resolve => setImmediate(resolve));
        const values = [];
        Object.assign(win, {
            usuarioLogado: { role: 'superadmin' },
            escapeHtmlSimples: value => String(value),
            salvarAdmin: async () => {
                values.push(Object.fromEntries(['admin_plano', 'admin_pack', 'admin_pack_escalao',
                    'admin_assist', 'admin_rondas'].map(id => [id, el('#' + id).value])));
            }
        });
        win.eval(`const PRECO_CONTRATOS_MENSAL = 5, PRECO_CONTRATOS_ANUAL = 50, PRECO_FROTA_MENSAL = 5,
            PRECO_FROTA_ANUAL = 50, PRECO_ARMAZEM_MENSAL = 5, PRECO_ARMAZEM_ANUAL = 50,
            PRECO_CRM_MENSAL = 5, PRECO_CRM_ANUAL = 50, PRECO_ASSIST_MENSAL = 5, PRECO_ASSIST_ANUAL = 50,
            PRECO_ERP_MENSAL = 5, PRECO_ERP_ANUAL = 50;
            ${definitions}\n${read('tg-admin-create.js')}`);

        const open = () => win.TGAdminCreate.open();
        const fill = () => {
            el('#admin_nome').value = 'Ana Costa';
            el('#admin_email').value = 'ana@example.invalid';
            el('#admin_senha').value = 'SenhaDeTeste!';
            click('.tg-ac-next');
        };

        open();
        assert.equal(el('#admin_plano_bloco'), null);
        assert.equal(el('#admin_plano').hidden, true);
        assert.equal(el('[data-step="0"]').hidden, false);
        assert.equal(el('button[type="submit"].btn-super').hidden, true);
        fill();
        click('.tg-ac-next');
        assert.equal(el('[data-step="1"]').hidden, false);
        assert.equal(el('.tg-ac-error').hidden, false);
        click('#criarAdminCampos [data-pack="pro_plus"]');
        el('#admin_pack_escalao').value = '25';
        el('#tg-ac-period').value = 'anual';
        el('#tg-ac-period').dispatchEvent(new win.Event('change', { bubbles: true }));
        assert.equal(el('#admin_plano').value, '365_25');
        assert.match(el('.tg-ac-pack-details').textContent, /Pro\+ · 365 dias · até 25 funcionários/);
        assert.equal(el('#admin_crm').closest('.form-group').hidden, true);
        el('#admin_rondas').value = 'anual';
        click('.tg-ac-next');
        assert.equal(el('[data-step="2"]').hidden, false);
        assert.match(el('[data-review="extras"]').textContent, /Rondas/);
        assert.equal(el('[data-review="email"]').textContent, 'ana@example.invalid');
        click('.tg-ac-back');
        assert.equal(el('#tg-ac-period').value, 'anual');
        click('.tg-ac-next');
        submit();
        submit();
        await tick();
        assert.deepEqual(values, [{
            admin_plano: '365_25', admin_pack: 'pro_plus', admin_pack_escalao: '25', admin_assist: '', admin_rondas: 'anual'
        }]);

        open();
        fill();
        click('#criarAdminCampos [data-pack="expert"]');
        el('#admin_pack_escalao').value = '50';
        el('#tg-ac-period').value = 'demo_30';
        el('#tg-ac-period').dispatchEvent(new win.Event('change', { bubbles: true }));
        assert.match(el('.tg-ac-pack-details').textContent, /14 dias · até 5 funcionários · Grátis/);
        click('.tg-ac-next');
        submit();
        await tick();
        assert.equal(values[1].admin_plano, 'demo_30');
        assert.equal(values[1].admin_pack_escalao, '5');

        open();
        el('#admin_eh_distribuidor').click();
        fill();
        assert.equal(el('.tg-ac-pack').hidden, true);
        click('.tg-ac-next');
        assert.match(el('[data-review="configuration"]').textContent, /Distribuidor/);
        submit();
        await tick();
        assert.equal(values[2].admin_pack, '');
    });
}
