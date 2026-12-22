const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const src=fs.readFileSync('app-principal.js','utf8');
const helpers=src.slice(src.indexOf('        function _acaoPendenciasAlerta('),src.indexOf('        // ==================== ARMAZÉM / STOCK',src.indexOf('        function _acaoPendenciasAlerta(')));
const browserTest=fs.readFileSync('tests/alert-destinations-browser.cjs','utf8');
const fixture=browserTest.split('await page.addScriptTag({content:`')[1].split('`+helpers')[0];
function setup(){const dom=new JSDOM('<div id="alertasPendencias"></div>',{runScripts:'dangerously'});dom.window.eval(fixture+src.match(/        function _osComRelatoriosPorTerminar\([^]*?\n        \}/)[0]+helpers);return dom.window;}
const json=x=>JSON.parse(JSON.stringify(x));
test('clicking a grouped pending alert includes exactly those OS and opens the chosen OS',()=>{
 const w=setup();w.renderizarAlertas();w.document.querySelector('.alerta-linha').click();
 const buttons=w.document.querySelectorAll('#tgPendenciasOverlay button');assert.equal(buttons.length,3);
 assert.match(buttons[1].textContent,/OS um/);assert.match(buttons[2].textContent,/OS dois/);
 buttons[2].click();assert.deepEqual(json(w.calls),[['os','two']]);assert(!w.document.getElementById('tgPendenciasOverlay'));w.close();
});
test('a single OS opens directly and old/missing/foreign IDs never open another record',()=>{
 const w=setup();w._abrirPendenciasAlerta('servico',['one']);assert.deepEqual(json(w.calls),[['os','one']]);
 for(const user of [{role:'admin',id:'tenant'},{role:'subadmin',id:'sub',adminId:'tenant'},{role:'funcionario',id:'f',adminId:'tenant'}]){
  w.usuarioLogado=user;w.calls=[];w._abrirPendenciasAlerta('servico',['foreign','missing']);assert.equal(w.calls[0][0],'erro');
 }
 w.close();
});
test('opening a request is read-only and approval applies only to the selected request',()=>{
 const w=setup();w.dados.pedidos=[{id:'p',adminId:'tenant',tipo:'ferias',funcionarioId:'f',dataInicio:'2026-11-01',dataFim:'2026-11-02',status:'pendente_aprov'}];
 w._abrirPendenciasAlerta('pedido',['p']);assert.deepEqual(json(w.calls),[]);
 [...w.document.querySelectorAll('#tgPendenciasOverlay button')].find(b=>b.textContent==='Aprovar').click();
 assert.deepEqual(json(w.calls),[['aprovar','p']]);w.close();
});
test('portal assistance shows that request without creating an OS merely by opening it',()=>{
 const w=setup();w.dados.assistencias=[{id:'a',adminId:'tenant',assunto:'Alarme',descricao:'Verificar sensor'}];
 w._abrirPendenciasAlerta('assistencia',['a']);assert.deepEqual(json(w.calls),[]);
 assert.match(w.document.getElementById('tgPendenciasOverlay').textContent,/Verificar sensor/);w.close();
});
test('mobile accordion and keyboard activation lead to the same filtered group; Escape closes it',()=>{
 const w=setup();w.mobile=true;w.renderizarAlertas();w.document.querySelector('.alertas-h').click();
 assert(w.document.querySelector('.alertas-card').classList.contains('aberto'));
 w.document.querySelector('.alerta-linha').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
 const overlay=w.document.getElementById('tgPendenciasOverlay');assert(overlay);
 overlay.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert(!w.document.getElementById('tgPendenciasOverlay'));w.close();
});
test('draft report alert survives OS completion, opens that OS reports, then disappears after completion',()=>{
 const w=setup();w._tiposEspecialidadePendentes=()=>[];w._verOsMostrar=(id,tab)=>w.calls.push(['tab',id,tab]);
 const os=w.dados.servicos.find(s=>s.id==='one');os.status='concluído';w.dados.relatoriosEspecialidade=[{id:'r',adminId:'tenant',servicoId:'one',tipo:'RIN',rascunho:true}];
 w.renderizarAlertas();const alert=[...w.document.querySelectorAll('.alerta-linha')].find(a=>a.textContent.includes('relatórios por terminar'));assert(alert);alert.click();assert.deepEqual(json(w.calls),[['os','one'],['tab','one','relatorios']]);
 w.dados.relatoriosEspecialidade[0].rascunho=false;w.renderizarAlertas();assert(!w.document.getElementById('alertasPendencias').textContent.includes('relatórios por terminar'));assert.equal(os.status,'concluído');w.close();
});

test('excedentes e materiais extra das OS geram alerta com acesso aos materiais e respeitam a empresa',()=>{
 const w=setup();
 try {
  w.moduloArmazemAtivo=()=>true;
  w._tiposEspecialidadePendentes=()=>[];
  w._verOsMostrar=(id,tab)=>w.calls.push(['tab',id,tab]);
  w.eval(src.match(/        function _saldosPlanoOS\([^]*?\n        \}/)[0]);
  w.dados.servicos=[{id:'one',adminId:'tenant',status:'concluído',materiaisPlano:[{artigoId:'disco',qtdPrevista:5}]},
   {id:'two',adminId:'tenant',materiaisPlano:[]},{id:'foreign',adminId:'other',materiaisPlano:[]}];
  w.dados.movimentosStock=[
   {id:'m1',adminId:'tenant',tipo:'saida',origemTipo:'os',origemId:'one',artigoId:'disco',quantidade:6},
   {id:'m2',adminId:'tenant',tipo:'saida',origemTipo:'os',origemId:'two',artigoId:'extra',quantidade:1},
   {id:'m3',adminId:'other',tipo:'saida',origemTipo:'os',origemId:'foreign',artigoId:'extra',quantidade:1}];
  w.dados.movimentosStock.push({...w.dados.movimentosStock[0]});
  w.renderizarAlertas();
  const alerta=[...w.document.querySelectorAll('.alerta-linha')].find(a=>a.textContent.includes('2 OS com excedente de materiais'));
  assert(alerta);alerta.click();
  w.document.querySelectorAll('#tgPendenciasOverlay button')[1].click();
  assert.deepEqual(json(w.calls),[['os','one'],['tab','one','materiais']]);
  w.dados.servicos[0].materiaisPlano[0].qtdPrevista=6;
  w.dados.movimentosStock=w.dados.movimentosStock.filter(m=>m.origemId!=='two');
  w.renderizarAlertas();assert(!w.document.getElementById('alertasPendencias').textContent.includes('OS com excedente'));
 } finally {w.close();}
});


test('um alerta por obra agrupa excedentes e extras e abre diretamente os materiais', () => {
 const w = setup();
 try {
  w.moduloArmazemAtivo = () => true;
  w._tiposEspecialidadePendentes = () => [];
  w._saldosPlanoOS = () => [];
  w.abrirObraLongaDetalhe = (id, aba) => w.calls.push(['obra', id, aba]);
  w.dados.obras = [{ id: 'obra', adminId: 'tenant', nome: 'Instalação' }];
  w.dados.obraMateriais = [
   { adminId: 'tenant', obraId: 'obra', qtdPrevista: '9', qtdConsumida: '10' },
   { adminId: 'tenant', obraId: 'obra', qtdPrevista: 0, qtdConsumida: 2 },
   { adminId: 'tenant', obraId: 'eliminada', qtdPrevista: 0, qtdConsumida: 2 },
   { adminId: 'outra', obraId: 'obra', qtdPrevista: 0, qtdConsumida: 2 }
  ];
  w.renderizarAlertas();
  const alerta = [...w.document.querySelectorAll('.alerta-linha')].find(a => a.textContent.includes('1 obra com excedente de materiais'));
  assert(alerta);
  alerta.click();
  assert.deepEqual(json(w.calls), [['obra', 'obra', 'materiais']]);
  w.dados.obraMateriais[0].qtdPrevista = 10;
  w.dados.obraMateriais[1].qtdConsumida = 0;
  w.renderizarAlertas();
  assert(!w.document.getElementById('alertasPendencias').textContent.includes('excedente de materiais'));
 } finally { w.close(); }
});

test('sub-admin consulta pedidos de férias sem decidir; continua a decidir faltas',()=>{
 const w=setup();
 try{
  w.usuarioLogado={role:'subadmin',id:'sub',adminId:'tenant'};
  w.dados.pedidos=[{id:'p',adminId:'tenant',tipo:'ferias',funcionarioId:'sub',status:'pendente_aprov'},{id:'f',adminId:'tenant',tipo:'falta',funcionarioId:'sub',status:'pendente_aprov'}];
  w._abrirPendenciasAlerta('pedido',['p']);
  const buttons=()=>[...w.document.querySelectorAll('#tgPendenciasOverlay button')].map(b=>b.textContent);
  assert(!buttons().includes('Aprovar'));assert(!buttons().includes('Rejeitar'));
  assert.match(w.document.getElementById('tgPendenciasOverlay').textContent,/A aguardar aprovação do Admin/);
  w._abrirPendenciasAlerta('pedido',['f']);assert(buttons().includes('Aprovar'));
 }finally{w.close();}
});
