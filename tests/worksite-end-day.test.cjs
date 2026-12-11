const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app-principal.js', 'utf8');
const fn = name => source.match(new RegExp('        (?:async )?function ' + name + '\\([^]*?\\n        \\}'))[0];

function setup(terminou) {
    const obra = { id: 'obra', adminId: 'tenant', nome: 'Instalação', estado: 'ativa' };
    const dados = { obras: [obra], servicos: [], folhasObra: [], obraPontoLonga: [
        { id: 'p1', obraId: 'obra', funcionarioId: 'tecnico', entrada: '09:00', saida: null },
        { id: 'p2', obraId: 'obra', funcionarioId: 'colega', entrada: '09:00', saida: null }
    ] };
    const values = { fo_descricao: 'Instalação de equipamentos', fo_obra: 'obra', fo_obra_desc: 'Instalação', fo_horas: '8', fo_data: '2026-12-11', fo_materiais: '', folhaObrigDescricao: 'Instalação de equipamentos' };
    const elements = Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { value, tagName: 'INPUT' }]));
    elements.modalFolhaObrigOverlay = { classList: { remove() {} } };
    const alerts = [], saved = [], reports = [];
    const ctx = vm.createContext({
        dados, usuarioLogado: { id: 'tecnico', adminId: 'tenant', role: 'funcionario' },
        document: { getElementById: id => elements[id] || null, querySelectorAll: () => [] },
        entidadeAtual: 'folha', idEditando: null, _foHorasCorrigidasManualmente: false, _foMatExtra: [],
        _folhaOSPendente: null, _folhaObraPendente: { obraId: 'obra', terminou },
        _folhaObrigModo: 'obra', _folhaObrigObraId: 'obra', _folhaObrigOsId: null,
        _folhaObrigUsouMateriais: false, _folhaObrigTerminou: terminou,
        _submissoesMateriaisPendentes: new Map(), _rascunhosMateriaisFolha: new Map(),
        _horasPicadasObra: () => 8, _folhaObrigCalcularHoras: () => 8,
        _contextoMateriaisFolha: () => ({ adminId: 'tenant', item: obra }),
        _quiosqueAgendaValidarMateriais: () => [], _materializarConsumo: () => [], _textoMateriaisSelecionados: () => '',
        _vincularPicagensFolha() {}, _aplicarConsumoFolha() {}, capturarAssinatura: () => null,
        gerarId: () => 'folha', getDataHoje: () => '2026-12-11',
        async _confirmarSubmissaoMateriais(chave, concluir) { saved.push(JSON.parse(JSON.stringify(dados))); await concluir(); },
        _obraLongaRegistarSaida() { dados.obraPontoLonga[0].saida = '17:00'; },
        _descarregarRelatorioObra: id => reports.push(id),
        registarAuditoria() {}, fecharModal() {}, renderizarTudo() {}, renderizarAgendaObras() {},
        alert: msg => alerts.push(msg), mostrarErro: msg => assert.fail(msg)
    });
    vm.runInContext(fn('_salvarFormularioInterno') + '\n' + fn('_salvarFolhaObrigatoriaInterno'), ctx);
    return { ctx, obra, dados, alerts, saved, reports };
}

for (const flow of ['_salvarFormularioInterno', '_salvarFolhaObrigatoriaInterno']) {
    test(flow + ': end of day saves the sheet and keeps the work active', async () => {
        const t = setup(false);
        await t.ctx[flow]({});
        assert.equal(t.saved[0].obras[0].estado, 'ativa');
        assert.equal(t.dados.folhasObra.length, 1);
        assert.equal(t.dados.folhasObra[0].horasTrabalhadas, 8);
        assert.equal(t.obra.dataConclusao, undefined);
        assert.equal(t.dados.obraPontoLonga[1].saida, null);
        assert.equal(t.reports.length, 0);
        assert.match(t.alerts.at(-1), /continua ativa/);
    });
    test(flow + ': explicit completion still concludes the work', async () => {
        const t = setup(true);
        await t.ctx[flow]({});
        assert.equal(t.saved[0].obras[0].estado, 'concluida');
        assert.equal(t.obra.dataConclusao, '2026-12-11');
        assert.equal(t.dados.folhasObra.length, 1);
    });
}

test('a standalone sheet preserves an explicitly suspended work', async () => {
    const t = setup(false);
    t.obra.estado = 'suspensa';
    t.ctx._folhaObraPendente = null;
    await t.ctx._salvarFormularioInterno({});
    assert.equal(t.saved[0].obras[0].estado, 'suspensa');
});
