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
