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
                licenca: { ativa: true, dataInicio: now - 86400000 * 27, dataExpiracao: now + 86400000 * 3 } },
            { id: 'b', nome: 'Admin B', empresa: 'Empresa <protegida>', email: 'billing@example.invalid', ativo: true,
                licenca: { ativa: false, dataExpiracao: now + 86400000 * 80 } },
        ];
        const calls = [];
        let requestedAmount = '102,49';
        const profiles = [{ registo_id: 'b', email: admins[1].email }];
        Object.assign(win, {
            usuarioLogado: { id: 'superadmin', role: 'superadmin' },
            dados: { administradores: admins, historicoLicencas: [{ adminId: 'a', descricao: 'Licença emitida', dataCriacao: now }] },
            _snap: { administradores: new Map(admins.map(admin => [admin.id, JSON.stringify({ ativo: admin.ativo })])) },
            escapeHtmlSimples: value => String(value ?? '').replace(/[&<>"']/g, char =>
                ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]),
            packDescricao: () => 'Pack Pro+',
            _addonsAtivosDe: () => [],
            _valorTotalLicenca: () => 29.99,
            packDoAdmin: () => 'pro_plus',
            abrirAlterarPackSuper: id => calls.push(['pack', id]),
            _editarDataVencimentoAddon: (id, field) => calls.push(['validade', id, field]),
            guardarDados: async () => {},
            _guardarCacheLocal: async () => {},
            renderizarTudo() {},
            enviarEmailPagamento: async (admin, label, amount, reference) => {
                calls.push(['pagamento', admin.email, label, amount, reference]);
                return { ok: true };
            },
            tgPrompt: async () => requestedAmount,
            alert: message => calls.push(['aviso', message]),
            refPagamento: () => 'TG-TESTE',
            abrirModalCriarAdmin: () => calls.push('formulário existente'),
            irParaInicio() {
                win.document.querySelectorAll('.section-container').forEach(section => section.classList.remove('active'));
                win.document.getElementById('tgHome').style.display = 'block';
            },
            abrirSecao(name) {
                win.document.querySelectorAll('.section-container').forEach(section => section.classList.remove('active'));
                win.document.getElementById('secao-' + name).classList.add('active');
            },
            mostrarToast: () => {},
            tgConfirm: async () => true,
            matchMedia: () => ({ matches: false }),
            supa: {
                from(table) {
                    if (table === 'administradores') {
                        let active, id, previous;
                        return {
                            update(values) { active = values.ativo; return this; },
                            eq(key, value) {
                                if (key === 'id') id = value;
                                if (key === 'ativo') previous = value;
                                return this;
                            },
                            select() { return this; },
                            async maybeSingle() {
                                calls.push(['acesso', id, previous, active]);
                                return { data: { id, ativo: active } };
                            }
                        };
                    }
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
        win.usuarioLogado = null;
        win.eval(read('tg-superadmin.js'));
        assert.equal(el('#tg-superadmin-layout').hidden, true);

        win.usuarioLogado = { role: 'superadmin' };
        win.document.dispatchEvent(new win.Event('tg:interface-updated'));
        assert.equal(win.document.body.dataset.tgSaLayout, 'escolher');
        assert.equal(el('#tg-superadmin-layout').parentElement, win.document.body);
        assert.equal(el('#tg-superadmin-layout').querySelectorAll('button').length, 2);

        assert.equal(el('#tg-superadmin-layout').hidden, false);
        assert.equal(antigo.hidden, true);
        assert.equal(novo.hidden, true);
        click('[data-layout="antigo"]');
        assert.equal(antigo.hidden, false);
        assert.ok(antigo.querySelector('#tabelaAdmins'));
        assert.equal(win.document.body.dataset.tgSaLayout, 'antigo');
        assert.equal(el('#tgHome').style.display, 'block');
        click('#tg-sa-legacy-switch');
        assert.equal(win.document.body.dataset.tgSaLayout, 'escolher');

        click('[data-layout="novo"]');
        await settle();
        assert.equal(antigo.hidden, true);
        assert.equal(novo.hidden, false);
        assert.equal(win.document.body.dataset.tgSaLayout, 'novo');
        assert.equal(el('#tg-sa-navigation').hidden, false);
        assert.equal(el('#tg-sa-navigation').tagName, 'ASIDE');
        assert.equal(el('#tg-sa-menu-toggle').getAttribute('aria-expanded'), 'false');
        click('#tg-sa-menu-toggle');
        assert.equal(el('#tg-sa-menu-toggle').getAttribute('aria-expanded'), 'true');
        el('#tg-sa-navigation nav button').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assert.equal(el('#tg-sa-menu-toggle').getAttribute('aria-expanded'), 'false');
        assert.equal(novo.querySelector('nav'), null);
        click('#tg-sa-navigation [data-value="licencas"]');
        assert.equal(el('#secao-licencas').classList.contains('active'), true);
        assert.equal(el('#tg-sa-navigation').hidden, false);
        click('#tg-sa-navigation [data-action="overview"]');
        assert.equal(el('#secao-superadmin').classList.contains('active'), true);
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
        click('.tg-sa-detail [data-value="summary"]');
        const licenseDates = [...novo.querySelectorAll('.tg-sa-detail dt')];
        const shownDate = label => licenseDates.find(item => item.textContent === label).nextElementSibling.textContent;
        const formatter = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short' });
        assert.equal(shownDate('Início da licença'), formatter.format(admins[0].licenca.dataInicio));
        assert.equal(shownDate('Fim da licença'), formatter.format(admins[0].licenca.dataExpiracao));
        click('[data-action="license-pack"]');
        click('[data-action="license-date"]');
        assert.deepEqual(calls.slice(3, 5), [['pack', 'a'], ['validade', 'a', 'licenca']]);
        click('[data-action="license-email"]');
        await settle();
        assert.deepEqual(calls[5], ['pagamento', admins[0].email, 'Pack Pro+', 102.49, 'TG-TESTE']);
        requestedAmount = '-5';
        click('[data-action="license-email"]');
        await settle();
        assert.equal(calls[6][0], 'aviso');
        click('[data-action="license-access"]');
        await settle();
        assert.deepEqual(calls[7], ['acesso', 'a', true, false]);
        assert.equal(admins[0].ativo, false);
        assert.match(el('.tg-sa-detail').textContent, /Suspensa/);
        click('[data-action="license-access"]');
        await settle();
        assert.deepEqual(calls[8], ['acesso', 'a', false, true]);
        assert.equal(admins[0].ativo, true);

        click('#tg-sa-navigation [data-action="choose"]');
        assert.equal(win.document.body.dataset.tgSaLayout, 'escolher');
        click('[data-layout="antigo"]');
        assert.equal(novo.hidden, true);
        assert.equal(antigo.hidden, false);
        win.usuarioLogado = { role: 'admin' };
        win.document.dispatchEvent(new win.Event('tg:interface-updated'));
        assert.equal(el('#tg-superadmin-layout').hidden, true);
        assert.equal(novo.hidden, true);
        assert.equal(novo.textContent, '');
        assert.equal(win.document.body.hasAttribute('data-tg-sa-layout'), false);
        assert.equal(el('#tg-sa-legacy-switch').hidden, true);
    });
}

test('Super Admin loads only management tables at login and on the 30s refresh', async () => {
    const { runInNewContext } = require('node:vm');
    const source = read('app-principal.js');
    const fn = name => source.match(new RegExp(`^        (?:async )?function ${name}\\([^]*?^        \\}`, 'm'))[0];
    const reads = [];
    const rows = {
        administradores: [{ id: 'a', nome: 'Empresa A' }],
        licencas: [{ admin_id: 'a', data_inicio: '2026-12-01', data_expiracao: '2027-01-01', ativa: true }],
        auditoria: [{ id: 'aud-1', entidade: 'licença', data: '2026-12-01' }],
    };
    let respondWithError = null;
    let onRead = null;
    const context = {
        navigator: { onLine: true },
        document: { hidden: false, querySelector: () => null },
        supa: {
            from(table) {
                return {
                    select() { return this; },
                    gte() { return this; },
                    eq() { return this; },
                    or() { return this; },
                    async range() {
                        reads.push(table);
                        onRead?.(table);
                        return respondWithError === table
                            ? { error: new Error('Rede indisponível') }
                            : { data: rows[table] || [] };
                    },
                };
            },
        },
        _guardarCacheLocal() {},
        renderizarTudo() {},
        _dadosPollEmCurso: false,
        _dadosPollUltima: 0,
        _dadosPollIdentidade: '',
        _dadosPollGeracao: 0,
        _agendaPollPendente: false,
        _ultimasVersoesPorTabela: {},
        _ultimaVersaoConhecida: null,
        _logoutEmCurso: false,
        _painelAtividadeVisivel: () => false,
        _tenantIdAtual: () => null,
        _tabelasQueMudaram() { assert.fail('Super Admin must avoid the tenant-wide fallback'); },
    };
    const tablesAndMappers = source.slice(source.indexOf('        const msToISO ='), source.indexOf('        // -------- carregamento inicial'));
    runInNewContext([
        'let dados, usuarioLogado, _pontoCarregadoDesde, _servicosCarregadoDesde, _folhasCarregadoDesde;',
        'let _syncChain = Promise.resolve(), _falhasSyncConsecutivas = 0, _avisoSyncPersistenteMostrado = false;',
        tablesAndMappers,
        ...['dadosVazios', '_dataCorteMeses', '_buscarPaginadoGenerico', 'carregarDados', '_contarAlteracoesPendentes', '_identidadePollDadosGerais', '_pollDadosGerais'].map(fn),
        'globalThis.signIn = () => { usuarioLogado = { id: "super", role: "superadmin" }; };',
        'globalThis.loadAudit = () => carregarDados(undefined, undefined, undefined, { atualizar: new Set(["auditoria"]), antesDeAplicar: () => !!usuarioLogado });',
        'globalThis.edit = () => { dados.administradores[0].nome = "Edição local"; _syncChain = Promise.resolve(); };',
        'globalThis.pending = _contarAlteracoesPendentes;',
    ].join('\n'), context);
    const management = [
        'administradores', 'funcionarios', 'encarregados', 'pedidos_renovacao', 'ajudas',
        'historico_licencas', 'referencias', 'licencas', 'encarregado_funcionarios',
    ];
    const initial = await context.carregarDados(null, true);
    assert.deepEqual(reads.splice(0), management);
    assert.equal(initial.administradores[0].licenca.dataInicio, Date.parse('2026-12-01'));
    assert.equal(initial.auditoria.length, 0);

    context.signIn();
    await context.loadAudit();
    assert.deepEqual(reads.splice(0), ['auditoria']);
    assert.equal(initial.auditoria[0].id, 'aud-1');

    rows.administradores[0].nome = 'Empresa A atualizada';
    await context._pollDadosGerais();
    assert.deepEqual(reads.splice(0), management);
    assert.equal(initial.administradores[0].nome, 'Empresa A atualizada');
    assert.equal(initial.auditoria[0].id, 'aud-1');
    assert.equal(context.pending(), 0);

    respondWithError = 'auditoria';
    await assert.rejects(context.loadAudit(), /Rede indisponível/);
    assert.equal(initial.auditoria[0].id, 'aud-1');

    respondWithError = null;
    onRead = context.edit;
    await assert.rejects(context.loadAudit(), /alterações locais/);
    assert.equal(initial.administradores[0].nome, 'Edição local');
    assert.equal(context.pending(), 1);
});

for (const entry of ['index.html', 'login.html']) {
    test(`${entry}: alterar pack calcula o anual e guarda o período e os módulos do pack`, async t => {
        const dom = new JSDOM(read(entry), { runScripts: 'outside-only' });
        t.after(() => dom.window.close());
        const win = dom.window;
        const now = Date.now();
        const day = 86400000;
        const admin = {
            id: 'a', nome: 'Empresa de teste', packAtual: 'pro', packEscalao: '5',
            licenca: { codigo: 'TG', plano: '30_5', dias: 30, maxFuncionarios: 5, ativa: false, dataExpiracao: now + 5 * day }
        };
        const legacy = { id: 'b', nome: 'Conta antiga', licenca: { plano: '365_25', dias: 365, maxFuncionarios: 25, dataExpiracao: now + 20 * day } };
        let passwordOk = false;
        let saves = 0;
        Object.assign(win, {
            usuarioLogado: { role: 'superadmin' },
            dados: { administradores: [admin, legacy] },
            escapeHtmlSimples: String,
            alert() {},
            renderizarTudo() {},
            async guardarDados(_, options) { assert.equal(options.exigirServidor, true); saves++; },
            supa: { functions: { async invoke(name) {
                assert.equal(name, 'verificar-senha-superadmin');
                return { data: { ok: passwordOk } };
            } } }
        });
        const app = read('app-principal.js');
        const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
        win.eval([
            slice('function ehPlanoDemo(', '        function gerarCodigoLicenca('),
            slice('function valorBaseCobradoDe(', '        // ============================================================='),
            slice('const PACKS =', '        // Quando o super admin escolhe um pack'),
            slice('let alterarPackAdminId', '        function desativarAdmin('),
            slice('function _renPackFmt(', '        // Total ='),
        ].join('\n'));
        const el = selector => win.document.querySelector(selector);
        const change = (selector, value) => {
            el(selector).value = value;
            el(selector).dispatchEvent(new win.Event('input', { bubbles: true }));
        };
        const submit = async () => {
            el('#modalAlterarPackForm button[type="submit"]').click();
            await new Promise(resolve => setImmediate(resolve));
        };

        win.abrirAlterarPackSuper('a');
        assert.equal(el('#ap_pack').value, 'pro');
        assert.equal(el('#ap_periodo').value, 'mensal');
        assert.equal(el('#ap_pack').parentElement.nextElementSibling.querySelector('select'), el('#ap_periodo'));
        assert.equal(el('#ap_plano'), null);
        assert.match(el('#ap_preco').textContent, /72,49\s*€\/mês/);
        change('#ap_periodo', 'anual');
        assert.match(el('#ap_preco').textContent, /782,89\s*€\/ano/);
        change('#ap_blocos', '1');
        assert.match(el('#ap_preco').textContent, /836,89\s*€\/ano/);
        el('#ap_senha').value = 'teste';
        await submit();
        assert.equal(saves, 0);
        assert.equal(admin.licenca.plano, '30_5');

        passwordOk = true;
        await submit();
        assert.equal(saves, 1);
        assert.equal(admin.licenca.plano, '365_10');
        assert.equal(admin.licenca.dias, 365);
        assert.equal(admin.licenca.maxFuncionarios, 10);
        assert.equal(admin.licenca.dataExpiracao, now + 370 * day);
        assert.equal(admin.licenca.ativa, false);
        assert.equal(admin.assistPlano, 'anual');
        assert.equal(admin.assistExpiracao, admin.licenca.dataExpiracao);
        assert.equal(admin.packBlocos, 1);
        assert.equal(el('#modalAlterarPackOverlay').classList.contains('open'), false);

        win.abrirAlterarPackSuper('b');
        assert.equal(el('#ap_pack').value, '');
        assert.equal(el('#ap_periodo').value, 'anual');
        assert.equal(el('#ap_escalao').value, '25');
        assert.equal(legacy.packAtual, undefined);
    });
}
