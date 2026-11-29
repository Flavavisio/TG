const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const surveyScript = readFileSync('tg-os-surveys.js', 'utf8');
const app = readFileSync('app-principal.js', 'utf8');
const openOS = app.slice(app.indexOf('function abrirVerOS(osId)'), app.indexOf('function _saldosPlanoOS(os)'));
const surveySelector = '[data-survey-os-action]';

function setup() {
    const { window } = new JSDOM(`
        <div id="modalGenericoOverlay" class="modal-overlay">
            <div class="modal">
                <h2 id="modalGenericoTitulo"></h2>
                <form id="modalGenericoForm"><div id="modalGenericoCampos"></div></form>
            </div>
        </div>
        <div id="wsClienteOverlay" class="ws-os-overlay"><div id="wsClienteConteudo"></div></div>
    `, { url: 'https://totalgest.example/login.html', runScripts: 'outside-only' });
    Object.assign(window, {
        usuarioLogado: { id: 'company-1', role: 'admin' },
        dados: {
            servicos: [
                { id: 'completed', adminId: 'company-1', status: 'concluído', clienteId: 'customer-1' },
                { id: 'pending', adminId: 'company-1', status: 'pendente', clienteId: 'customer-1' },
                { id: 'other-company', adminId: 'company-2', status: 'concluído', clienteId: 'customer-2' }
            ]
        },
        obterNomeCliente: () => 'Cliente',
        _osMapaInfo: () => null,
        expressAtivo: () => true,
        adminDoUtilizador: () => null,
        _podeGerirRegisto: () => true,
        _verOsMostrar: () => {},
        escapeHtmlSimples: String
    });
    const query = {
        select() { return this; },
        eq() { return this; },
        order() { return this; },
        limit: async () => ({
            data: [{ servico_id: 'completed', token: 'example', expira_em: '2099-01-01' }],
            error: null
        })
    };
    window.supa = { from: () => query };
    window.eval(surveyScript);
    window.eval(openOS);
    return { window, query };
}

test('os detalhes da OS só mostram o inquérito quando está concluída e pertence à empresa', async () => {
    const { window } = setup();
    try {
        window.abrirVerOS('completed');
        assert(window.document.querySelector('#modalGenericoCampos ' + surveySelector));
        window.TGOSSurveys.mountOS();
        assert.equal(window.document.querySelectorAll(surveySelector).length, 1);

        for (const id of ['pending', 'other-company']) {
            window.abrirVerOS(id);
            assert.equal(window.document.querySelector(surveySelector), null);
            await assert.rejects(window.TGOSSurveys.linkForOS(id), /OS concluída/);
        }
    } finally {
        window.close();
    }
});

test('o inquérito de uma OS anterior não passa para os formulários nem para a ficha do cliente', async () => {
    const { window, query } = setup();
    try {
        const { document } = window;
        const overlay = document.getElementById('modalGenericoOverlay');
        const campos = document.getElementById('modalGenericoCampos');
        for (const title of [
            'Nova obra', 'Nova assistência', 'Nova ordem de serviço', 'Nova folha de obra',
            'Novo veículo', 'Novo artigo', 'Novo fornecedor', 'Nova requisição', 'Novo cliente',
            'Ficha do cliente', 'Novo contrato de manutenção'
        ]) {
            window.abrirVerOS('completed');
            if (title === 'Ficha do cliente') {
                overlay.classList.remove('open', 'modal-veros');
                document.getElementById('wsClienteOverlay').classList.add('open');
            } else {
                campos.textContent = title;
            }
            document.dispatchEvent(new window.Event('tg:interface-updated'));
            await new Promise(resolve => setTimeout(resolve, 225));
            assert.equal(document.querySelector('.open ' + surveySelector), null, title);
        }

        window.abrirVerOS('completed');
        let finishRequest;
        const response = new Promise(resolve => { finishRequest = resolve; });
        query.limit = () => response;
        document.querySelector('[data-sat-os-button]').click();
        campos.textContent = 'Nova obra';
        finishRequest({ data: [{ servico_id: 'completed', token: 'example', expira_em: '2099-01-01' }] });
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(document.getElementById('tgSurveyShare'), null);
    } finally {
        window.close();
    }
});
