const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('app-principal.js', 'utf8');
const fn = name => {
  const match = source.match(new RegExp('        function ' + name + '\\([^]*?\\n        \\}'));
  assert.ok(match, name);
  return match[0];
};

function setup(role, tipo = 'ferias') {
  const own = role === 'admin' ? 'a' : 'sub';
  const user = { role, id: own, adminId: 'a' };
  const fields = {
    ped_funcionario_id: { value: own },
    ped_dataInicio: { value: '2027-01-04' }, ped_dataFim: { value: '2027-01-05' },
    ped_observacao: { value: '' }, ped_anexo: { files: [] },
    ped_classificacao: { value: 'justificada' }, ped_dia_inteiro: { value: '1' },
    tabelaPedidosFunc: { innerHTML: '' }, emptyPedidosFunc: { style: {} },
    modalPedidoOverlay: { classList: { add() {} } }, modalPedidoTitulo: {},
    pedidoCampos: {}, pedidoSubmitBtn: {},
  };
  const calls = [];
  const c = vm.createContext({
    usuarioLogado: user, pedidoTipo: tipo, _pedidoEditandoId: null, _pedidoAAprovarId: null,
    dados: { pedidos: [], funcionarios: [{ id: 'sub', adminId: 'a' }, { id: 'f', adminId: 'a' }], encarregados: [], servicos: [] },
    document: { getElementById: id => fields[id] },
    _tenantId: () => 'a', _osDoPedido: () => [], gerarId: () => 'new',
    diasUteisFerias: () => 2, feriasDisponiveis: () => 22, getDataHoje: () => '2026-12-22',
    feriasDetalheDisponiveis: () => ({total:22,transitadosRestantes:0}),
    escapeHtmlSimples: String, obterNomeFuncionario: id => id, statusBadge: () => '',
    guardarDados: () => { calls.push('save'); return Promise.resolve(); },
    fecharModalPedido: () => {}, renderizarTudo: () => {}, alert: msg => calls.push(msg),
    registarAuditoria: () => calls.push('audit'), _notificarFuncionario: () => calls.push('notify'),
    confirm: () => true, console,
  });
  vm.runInContext(['_pedidoPodeDecidir','_pedidoPodeEditar','abrirModalPedido','salvarPedido','renderizarPedidosFunc','aprovarPedido','_finalizarAprovacaoPedido','rejeitarPedido','eliminarPedidoFerias'].map(fn).join('\n'), c);
  return { c, fields, calls };
}
const request = (extra = {}) => ({id:'p',adminId:'a',funcionarioId:'sub',tipo:'ferias',status:'pendente_aprov',dataInicio:'2027-01-04',dataFim:'2027-01-05',...extra});

test('Admin, sub-admin, funcionário e encarregado: férias só são criadas aprovadas pelo Admin', async () => {
  for (const role of ['admin','subadmin','funcionario','encarregado']) {
    const { c, fields } = setup(role);
    c.abrirModalPedido('ferias');
    assert.equal(fields.pedidoSubmitBtn.textContent, role === 'admin' ? 'Registar' : 'Enviar Pedido');
    c.salvarPedido({preventDefault(){}});
    assert.equal(c.dados.pedidos.length, 1);
    assert.equal(c.dados.pedidos[0].status, role === 'admin' ? 'aprovado' : 'pendente_aprov');
  }
  const { c, fields } = setup('subadmin');
  fields.ped_funcionario_id.value = 'f';
  c.salvarPedido({preventDefault(){}});
  assert.equal(c.dados.pedidos[0].funcionarioId, 'f');
  assert.equal(c.dados.pedidos[0].status, 'pendente_aprov');
});

test('Nenhum perfil não-Admin decide férias próprias ou alheias, nem através da função interna', () => {
  for (const role of ['subadmin','funcionario','encarregado','superadmin','vendedor']) {
    const { c, calls } = setup(role);
    for (const funcionarioId of ['sub','f']) {
      c.dados.pedidos = [request({funcionarioId})];
      c.aprovarPedido('p'); c._finalizarAprovacaoPedido('p'); c.rejeitarPedido('p');
      assert.equal(c.dados.pedidos[0].status, 'pendente_aprov');
      assert.ok(!calls.includes('save') && !calls.includes('audit'));
    }
  }
});

test('Apenas o Admin da empresa vê e usa os botões de decidir férias', () => {
  for (const role of ['admin','subadmin']) {
    const { c, fields } = setup(role);
    c.dados.pedidos = [request(), request({id:'foreign',adminId:'b'})];
    c.renderizarPedidosFunc();
    assert.equal(fields.tabelaPedidosFunc.innerHTML.includes('onclick="aprovarPedido'), role === 'admin');
    assert.equal(fields.tabelaPedidosFunc.innerHTML.includes('onclick="rejeitarPedido'), role === 'admin');
    assert.match(fields.tabelaPedidosFunc.innerHTML, /A aguardar aprovação do Admin/);
    c.aprovarPedido('foreign'); assert.equal(c.dados.pedidos[1].status, 'pendente_aprov');
    c.aprovarPedido('p'); assert.equal(c.dados.pedidos[0].status, role === 'admin' ? 'aprovado_ped' : 'pendente_aprov');
    c.dados.pedidos[0].status = 'pendente_aprov';
    c.rejeitarPedido('p'); assert.equal(c.dados.pedidos[0].status, role === 'admin' ? 'rejeitado' : 'pendente_aprov');
  }
});

test('Edição pelo sub-admin reabre férias aprovadas e não permite eliminar uma aprovação', () => {
  const { c, fields, calls } = setup('subadmin');
  c.dados.pedidos = [request({status:'aprovado_ped'})];
  c.eliminarPedidoFerias('p');
  assert.equal(c.dados.pedidos.length,1);
  assert.ok(!calls.includes('save'));
  c._pedidoEditandoId = 'p';
  fields.ped_dataFim.value = '2027-01-06';
  c.salvarPedido({preventDefault(){}});
  assert.equal(c.dados.pedidos[0].status,'pendente_aprov');
});

test('As permissões de faltas mantêm-se para sub-admin', () => {
  const { c, fields } = setup('subadmin','falta');
  c.abrirModalPedido('falta');
  assert.equal(fields.pedidoSubmitBtn.textContent,'Registar');
  c.salvarPedido({preventDefault(){}});
  assert.equal(c.dados.pedidos[0].status,'aprovado');
  c.dados.pedidos = [request({tipo:'falta'})];
  assert.equal(c._pedidoPodeDecidir(c.dados.pedidos[0]), true);
  c._finalizarAprovacaoPedido('p');
  assert.equal(c.dados.pedidos[0].status,'aprovado_ped');
});
