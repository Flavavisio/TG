const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('app-principal.js');
const company = 'A <Manutenção> & "Obras"';

function section(source, start, end) {
    const from = source.indexOf(start);
    const to = source.indexOf(end, from + start.length);
    assert.ok(from >= 0 && to > from);
    return source.slice(from, to);
}

test('company and distributor contacts render as text and update with the active account', () => {
    const dom = new JSDOM('<div id="contactosContent"></div>', { runScripts: 'outside-only' });
    try {
        const { window } = dom;
        const { document } = window;
        window.dados = { administradores: [
            { id: 'empresa-1', empresa: company, distribuidorId: 'distribuidor-1' },
            { id: 'distribuidor-1', empresa: 'Apoio <Rede>', email: 'apoio@example.test' },
            { id: 'empresa-2', empresa: 'Outra empresa' }
        ] };
        window.eval(section(app, 'function escapeHtmlSimples(', 'function escapeArgumentoEvento('));
        window.eval(section(app, 'function atualizarContactos()', 'const CARDS_PERMITIDOS_BLOQUEIO'));
        window.usuarioLogado = { role: 'admin', id: 'empresa-1' };
        window.atualizarContactos();
        assert.equal(document.querySelector('h2').textContent, company);
        assert.match(document.getElementById('contactosContent').textContent, /Apoio <Rede>/);
        assert.equal(document.querySelector('manutenção, rede'), null);
        window.usuarioLogado = { role: 'admin', id: 'empresa-2' };
        window.atualizarContactos();
        assert.equal(document.querySelector('h2').textContent, 'Outra empresa');
        assert.doesNotMatch(document.getElementById('contactosContent').textContent, /apoio@example/);
    } finally {
        dom.window.close();
    }
});

test('CRM errors render as text and their action remains clickable', () => {
    const dom = new JSDOM('<div id="statusToast"></div>', { runScripts: 'outside-only' });
    try {
        const { window } = dom;
        const crm = read('TOTALGEST_CRM.html');
        window.eval(section(crm, 'function mostrarStatusCRM(', 'function _protegerSubmit('));
        let runs = 0;
        window.mostrarStatusCRM(company, { rotulo: 'Tentar de novo', executar: () => runs++ });
        const toast = window.document.getElementById('statusToast');
        assert.equal(toast.firstChild.textContent, company);
        toast.querySelector('button').click();
        assert.equal(runs, 1);
    } finally {
        dom.window.close();
    }
});

test('external library tags use versioned URLs and verify subresource integrity', () => {
    const cdn = /^(?:https:\/\/)(?:cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com)\//;
    for (const file of fs.readdirSync(root).filter(name => name.endsWith('.html'))) {
        const dom = new JSDOM(read(file));
        try {
            for (const tag of dom.window.document.querySelectorAll('script[src], link[rel="stylesheet"]')) {
                const url = tag.getAttribute('src') || tag.getAttribute('href');
                if (!cdn.test(url)) continue;
                assert.match(url, /(?:\/|@)\d+\.\d+\.\d+/, file);
                assert.match(tag.getAttribute('integrity') || '', /^sha384-[A-Za-z0-9+/]{64}$/, file);
                assert.equal(tag.getAttribute('crossorigin'), 'anonymous', file);
            }
        } finally {
            dom.window.close();
        }
    }
});

test('Assist customer search preserves the text and selects the corresponding record', () => {
    const dom = new JSDOM('<input id="cliente_busca"><input id="cliente">', { runScripts: 'outside-only' });
    try {
        const { window } = dom;
        const { document } = window;
        const assist = read('TOTALGEST_ASSIST.html');
        window._clienteBuscaMapa = { [company]: 'cliente-1' };
        window.eval(section(assist, 'function clienteBuscaInput(', 'function clienteBuscaFoco('));
        window.clienteBuscaInput('cliente_busca', 'cliente');
        const option = document.querySelector('.cliente-busca-item');
        assert.equal(option.textContent, company);
        assert.equal(option.childElementCount, 0);
        option.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        assert.equal(document.getElementById('cliente_busca').value, company);
        assert.equal(document.getElementById('cliente').value, 'cliente-1');
    } finally {
        dom.window.close();
    }
});

test('article selectors pass stored names without losing apostrophes and backslashes', () => {
    const dom = new JSDOM('<input id="qsa_busca_artigo"><div id="qsa_resultados_artigos"></div>', { runScripts: 'outside-only' });
    try {
        const { window } = dom;
        const { document } = window;
        const name = "Chave d'água \\ 10 mm";
        window._qsaArtigosCache = [{ id: 'artigo-1', nome: name }];
        window.eval(section(app, 'function escapeHtmlSimples(', 'function escapeArgumentoEvento('));
        window.eval(app.match(/function escapeArgumentoEvento\([^\n]+/)[0]);
        window.eval(section(app, 'function _quiosqueAgendaFiltrarArtigos(', 'function _quiosqueAgendaEscolherArtigo('));
        const selected = [];
        window._quiosqueAgendaEscolherArtigo = (...args) => selected.push(args);
        window._quiosqueAgendaFiltrarArtigos();
        const option = document.querySelector('#qsa_resultados_artigos > div');
        assert.equal(option.textContent, name);
        window.eval(option.getAttribute('onmousedown'));
        assert.deepEqual(selected, [['artigo-1', name]]);
    } finally {
        dom.window.close();
    }
});

test('OS details display the stored number and client name as text', () => {
    const dom = new JSDOM(`
        <div id="modalGenericoOverlay">
            <h2 id="modalGenericoTitulo"></h2><div id="modalGenericoCampos"></div>
        </div>
    `, { runScripts: 'outside-only' });
    try {
        const { window } = dom;
        Object.assign(window, {
            dados: { servicos: [{ id: 'os-1', numeroRegisto: 'OS <100>', clienteId: 'cliente-1' }] },
            obterNomeCliente: () => company,
            _osMapaInfo: () => null,
            adminDoUtilizador: () => null,
            expressAtivo: () => true,
            _podeGerirRegisto: () => false,
            _verOsMostrar: () => {},
        });
        window.eval(section(app, 'function escapeHtmlSimples(', 'function escapeArgumentoEvento('));
        window.eval(section(app, 'function abrirVerOS(', 'function _saldosPlanoOS('));
        window.abrirVerOS('os-1');
        const title = window.document.getElementById('modalGenericoTitulo');
        assert.equal(title.textContent.trim(), 'OS OS <100> — ' + company);
        assert.equal(title.childElementCount, 1);
        assert.ok(window.document.getElementById('modalGenericoOverlay').classList.contains('open'));
    } finally {
        dom.window.close();
    }
});

test('contract installation choices preserve addresses, names and option values', () => {
    const dom = new JSDOM('<select id="ct_cliente"><option value="cliente-1"></option></select><select id="ct_local"></select>', {
        runScripts: 'outside-only',
    });
    try {
        const { window } = dom;
        Object.assign(window, {
            usuarioLogado: { id: 'empresa-1', role: 'admin' },
            dados: {
                clientes: [{ id: 'cliente-1', morada: 'Rua <Central> & Filhos' }],
                locais: [
                    { id: 'local-"1"', adminId: 'empresa-1', clienteId: 'cliente-1', nome: company },
                    { id: 'local-2', adminId: 'empresa-2', clienteId: 'cliente-1', nome: 'Outra empresa' },
                ],
            },
            _ctRenderCobertura: () => {},
            onLocalContratoChange: () => {},
        });
        window.eval(section(app, 'function escapeHtmlSimples(', 'function escapeArgumentoEvento('));
        window.eval(section(app, 'function onClienteContratoChange(', 'let _ctEquipamentosAtuais'));
        window.onClienteContratoChange();
        const options = Array.from(window.document.getElementById('ct_local').options);
        assert.deepEqual(options.map(option => option.value), ['', 'local-"1"', '__novo__']);
        assert.deepEqual(options.slice(0, 2).map(option => option.textContent), ['Sede — Rua <Central> & Filhos', company]);
    } finally {
        dom.window.close();
    }
});

test('Rondas preserves a normal shift colour and falls back for invalid stored colours', () => {
    const dom = new JSDOM('<div id="listaTiposTurno"></div>', { runScripts: 'outside-only' });
    try {
        const { window } = dom;
        const rounds = read('TOTALGEST_RONDAS.html');
        for (const helper of ['escapeHtmlSimples', 'escapeArgumentoEvento']) {
            window.eval(rounds.match(new RegExp('function ' + helper + '\\([^\\n]+'))[0]);
        }
        window.eval(section(rounds, 'function _corTipoTurno(', 'function abrirModalTipoTurno('));
        window._tenantId = () => 'empresa-1';
        window.dados = { rondasTurnosTipo: [
            { id: 'turno-1', adminId: 'empresa-1', nome: company, cor: '#123456', horaInicio: '22:00', horaFim: '07:00' },
            { id: 'turno-2', adminId: 'empresa-1', nome: 'Diurno', cor: 'indefinida', horaInicio: '09:00', horaFim: '18:00' }
        ] };
        window.renderizarTiposTurno();
        const [good, fallback] = window.document.querySelectorAll('#listaTiposTurno > div');
        assert.match(good.getAttribute('style'), /#123456/);
        assert.match(fallback.getAttribute('style'), /#0f766e/);
        assert.ok(good.textContent.includes(company));
    } finally {
        dom.window.close();
    }
});


test('analytics prints error text without treating it as markup', async () => {
    const dom = new JSDOM('<div id="an_resumo"></div>', { runScripts: 'outside-only' });
    try {
        const { window } = dom;
        window._anInicioPeriodo = () => new Date();
        window._anPeriodoAtual = 'dia';
        window.console = { warn() {} };
        window.supa = { from() { throw new Error(company); } };
        window.eval(section(app, 'function escapeHtmlSimples(', 'function escapeArgumentoEvento('));
        window.eval(section(app, 'async function renderizarAnalyticsSite(', 'function _anRenderizarConteudo('));
        await window.renderizarAnalyticsSite();
        const message = window.document.querySelector('#an_resumo > div');
        assert.ok(message.textContent.includes(company));
        assert.equal(message.childElementCount, 0);
    } finally {
        dom.window.close();
    }
});
