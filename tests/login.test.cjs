const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '../app-principal.js'), 'utf8');
const login = source.match(/^        async function login\(e\) \{[^]*?^        \}/m)[0];

const cases = [
    { role: 'admin', company: 'empresa-a', input: ' Admin@empresa-a.test ' },
    { role: 'subadmin', company: 'empresa-a', input: 'sub@empresa-a.test' },
    { role: 'funcionario', company: 'empresa-b', input: 'tecnico@empresa-b.test' },
    { role: 'cliente', company: 'empresa-b', input: '123456789', email: 'portal@empresa-b.test' },
];

for (const { role, company, input, email = input.trim().toLowerCase() } of cases) {
    test(`login for ${role} loads the authenticated company and profile`, async () => {
        const dom = new JSDOM('<input id="loginEmail"><input id="loginSenha">', { runScripts: 'outside-only' });
        try {
            const { window } = dom;
            const calls = [];
            const user = { id: 'test-' + role };
            const client = role === 'cliente' ? 'cliente-b' : undefined;
            Object.assign(window, {
                supa: {
                    auth: { async signInWithPassword(credentials) {
                        calls.push(['auth', credentials.email, credentials.password]);
                        return { data: { user, session: { refresh_token: 'test-session' } } };
                    } },
                    functions: { async invoke(name, { body }) {
                        calls.push([name, body.nif]);
                        return { data: { situacao: 'uma', emailTecnico: email } };
                    } },
                },
                async _obterTenantDoUser(id) {
                    calls.push(['tenant', id]);
                    return { tenantId: company, superAdmin: false, clienteId: client };
                },
                async recarregarDadosSessao(...args) { calls.push(['reload', ...args]); },
                async aplicarSessaoAuth(record) {
                    calls.push(['profile', record.id]);
                    window.usuarioLogado = { nome: 'Utilizador de teste', empresa: company, role };
                    return true;
                },
                _guardarContaLocal(address, token, name, tenant) { calls.push(['store', address, token, name, tenant]); },
                fecharModalLogin() { calls.push(['close']); },
                renderizarTudo() { calls.push(['render', window.usuarioLogado.role]); },
                alert(message) { calls.push(['message', message]); },
            });
            window.document.getElementById('loginEmail').value = input;
            window.document.getElementById('loginSenha').value = 'fixture-password';
            window.eval(login);
            await window.login({ preventDefault() { calls.push(['prevent']); } });
            assert.deepEqual(calls, [
                ['prevent'],
                ...(client ? [['resolver-login-cliente', input]] : []),
                ['auth', email, 'fixture-password'],
                ['tenant', user.id],
                ['reload', company, false, client],
                ['profile', user.id],
                ['store', email, 'test-session', 'Utilizador de teste', company],
                ['close'],
                ['render', role],
                ['message', 'Bem-vindo, Utilizador de teste!'],
            ]);
        } finally {
            dom.window.close();
        }
    });
}

test('invalid credentials leave the login open and never load company data', async () => {
    const dom = new JSDOM('<input id="loginEmail" value="admin@empresa-a.test"><input id="loginSenha" value="invalid">', {
        runScripts: 'outside-only',
    });
    try {
        const { window } = dom;
        const calls = [];
        window.supa = { auth: { async signInWithPassword() {
            calls.push('auth');
            return { error: { message: 'Invalid login credentials' } };
        } } };
        window._obterTenantDoUser = () => calls.push('tenant');
        window.recarregarDadosSessao = () => calls.push('reload');
        window.fecharModalLogin = () => calls.push('close');
        window.alert = message => calls.push(message);
        window.eval(login);
        await window.login({ preventDefault() {} });
        assert.deepEqual(calls, ['auth', 'Credenciais inválidas ou conta sem acesso.']);
    } finally {
        dom.window.close();
    }
});
