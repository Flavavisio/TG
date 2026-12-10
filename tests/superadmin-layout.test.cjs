const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

for (const entry of ['index.html', 'login.html']) {
    test(`${entry}: Super Admin escolhe o layout e trata acessos na ficha da empresa`, async t => {
        const dom = new JSDOM(read(entry), { runScripts: 'outside-only' });
        t.after(() => dom.window.close());
        const win = dom.window;
        const now = Date.now();
        const admins = [
            { id: 'a', nome: 'Admin A', empresa: 'Climatização Litoral', nif: '509123456', email: 'admin@example.invalid', ativo: true,
                licenca: { ativa: true, dataExpiracao: now + 86400000 * 3 } },
            { id: 'b', nome: 'Admin B', empresa: 'Empresa <protegida>', email: 'billing@example.invalid', ativo: true,
                licenca: { ativa: false, dataExpiracao: now + 86400000 * 80 } },
        ];
        const calls = [];
        const profiles = [{ registo_id: 'b', email: admins[1].email }];
        Object.assign(win, {
            usuarioLogado: { id: 'superadmin', role: 'superadmin' },
            dados: { administradores: admins, historicoLicencas: [{ adminId: 'a', descricao: 'Licença emitida', dataCriacao: now }] },
            _snap: { administradores: new Map(admins.map(admin => [admin.id, {}])) },
            escapeHtmlSimples: value => String(value ?? '').replace(/[&<>"']/g, char =>
                ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]),
            packDescricao: () => 'Pack Pro+',
            _addonsAtivosDe: () => [],
            _valorTotalLicenca: () => 29.99,
            refPagamento: () => 'TG-TESTE',
            abrirModalCriarAdmin: () => calls.push('formulário existente'),
            mostrarToast: () => {},
            tgConfirm: async () => true,
            matchMedia: () => ({ matches: false }),
            supa: {
                from(table) {
                    assert.equal(table, 'perfis');
                    return {
                        select() { return this; },
                        eq() { return this; },
                        order() { return this; },
                        async range() { return { data: profiles.slice() }; }
                    };
                },
                functions: {
                    async invoke(name, { body }) {
                        calls.push([name, { ...body }]);
                        if (name === 'quick-service') profiles.push({ registo_id: 'a', email: admins[0].email });
                        return { data: { ok: true } };
                    }
                }
            }
        });
        const el = selector => win.document.querySelector(selector);
        const click = selector => el(selector).click();
        const settle = () => new Promise(resolve => setImmediate(resolve));
        const antigo = el('#tg-superadmin-antigo');
        const novo = el('#tg-superadmin-novo');
        el('#secao-superadmin').classList.add('active');
        win.eval(read('tg-superadmin.js'));

        assert.equal(el('#tg-superadmin-layout').hidden, false);
        assert.equal(antigo.hidden, true);
        assert.equal(novo.hidden, true);
        click('[data-layout="antigo"]');
        assert.equal(antigo.hidden, false);
        assert.ok(antigo.querySelector('#tabelaAdmins'));

        click('[data-layout="novo"]');
        await settle();
        assert.equal(antigo.hidden, true);
        assert.equal(novo.hidden, false);
        assert.match(novo.textContent, /Login por criar/);
        assert.match(novo.textContent, /Pagamento pendente/);
        assert.match(novo.textContent, /Empresa <protegida>/);
        assert.equal(novo.querySelector('protegida'), null);

        const search = el('.tg-sa-search');
        search.value = '509123456';
        search.dispatchEvent(new win.Event('input', { bubbles: true }));
        assert.equal(novo.querySelectorAll('tbody tr').length, 1);
        click('[data-action="open-access"]');
        click('[data-action="create-login"]');
        await settle();
        assert.match(el('.tg-sa-detail').textContent, /Login registado/);
        assert.deepEqual(calls[0], ['quick-service', { acao: 'criar-login-admin', registoId: 'a' }]);
        click('[data-action="send-access"]');
        await settle();
        assert.deepEqual(calls[1], ['recuperar-password', { email: admins[0].email }]);
        click('[data-action="tab"][data-value="history"]');
        assert.match(el('.tg-sa-detail').textContent, /Licença emitida/);
        click('[data-action="create"]');
        assert.equal(calls[2], 'formulário existente');

        click('[data-layout="antigo"]');
        assert.equal(novo.hidden, true);
        assert.equal(antigo.hidden, false);
        win.usuarioLogado = { role: 'admin' };
        win.document.dispatchEvent(new win.Event('tg:interface-updated'));
        assert.equal(el('#tg-superadmin-layout').hidden, true);
        assert.equal(novo.hidden, true);
        assert.equal(novo.textContent, '');
    });
}
