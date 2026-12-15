const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync('app-principal.js','utf8');
const pick=name=>{
 const start=source.indexOf('        function '+name+'(');assert.notEqual(start,-1,name);
 const line=source.slice(start,source.indexOf('\n',start));
 return line.endsWith(' }')?line:source.slice(start,source.indexOf('\n        }',start)+10);
};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_BINARY,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const role of ['admin','subadmin','encarregado','funcionario'])for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390,isMobile:width===390}),errors=[];
   page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
   await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="modalOverlay" class="modal-overlay"><div class="modal"><h3 id="modalTitulo"></h3><div id="modalCampos"></div><div class="modal-actions"><button id="modalSubmitBtn"></button></div></div></div>');
   for(const name of ['styles.css','responsive-device.css','tg-form-focus.css'])await page.addStyleTag({content:fs.readFileSync(name,'utf8')});
   await page.addScriptTag({content:`
    var usuarioLogado={id:'a',role:'admin'},entidadeAtual,idEditando;
    var dados={administradores:[{id:'a'}],funcionarios:[{id:'f',adminId:'a',nome:'Técnico'}],encarregados:[{id:'enc',adminId:'a',nome:'Encarregado',funcionariosIds:['f']}],servicos:[],
     clientes:[{id:'c1',adminId:'a',numeroCliente:'101',nome:'Cliente com duas lojas',morada:'Sede A'},{id:'c2',adminId:'a',numeroCliente:'102',nome:'Cliente com três lojas',morada:'Sede B'},{id:'c0',adminId:'a',nome:'Sem instalações',morada:'Sede C'},{id:'foreign',adminId:'b',nome:'Outra empresa'}],
     locais:[{id:'l1',adminId:'a',clienteId:'c1',nome:'Loja 1',morada:'Rua 1'},{id:'l2',adminId:'a',clienteId:'c1',nome:'Loja 2',morada:'Rua 2'},{id:'l3',adminId:'a',clienteId:'c2',nome:'Loja 3'},{id:'l4',adminId:'a',clienteId:'c2',nome:'Loja 4'},{id:'l5',adminId:'a',clienteId:'c2',nome:'Loja 5'},{id:'foreign-site',adminId:'b',clienteId:'foreign',nome:'Instalação de outra empresa'}]};
    var adminAtual=()=>dados.administradores[0],getDataHoje=()=> '2026-12-11';
    var getFuncionariosByAdmin=id=>dados.funcionarios.filter(f=>f.adminId===id),_pessoasParaAtribuir=getFuncionariosByAdmin;
    var moduloContratosAtivo=()=>false,moduloArmazemAtivo=()=>false,obrasAvancadoAtivo=()=>false,expressAtivo=()=>false;
    var _sIniciarTagsDescricao=()=>{},_sRenderTiposTrabalho=()=>{};
    var guardarDados=()=>{throw Error('This regression test must not save records')};
    ${['_osFimPlaneado','_osDiaPlaneado','abrirModal','_clienteLabel','_preencherDatalistClientes','clienteBuscaInput','clienteBuscaFoco','clienteBuscaEsconder','_osPreencherMorada','_osPreencherMoradaDoLocal','escapeHtmlSimples','_tenantId'].map(pick).join('\n')}
   `});
   await page.evaluate(role=>{
    usuarioLogado=role==='admin'?{id:'a',role}:role==='encarregado'?{id:'enc',adminId:'a',role,nome:'Encarregado'}:{id:'f',adminId:'a',role,nome:'Técnico'};
    abrirModal('servico',null);
   },role);
   await page.locator('#s_descricao').fill('Manutenção já preenchida');
   await page.locator('#s_cliente_busca').click();
   await page.locator('.cliente-busca-item').filter({hasText:'101 - Cliente com duas lojas'}).click();
   assert.deepEqual(await page.locator('#s_local option').evaluateAll(ns=>ns.map(n=>n.value)),['','l1','l2','__novo__'],role+' '+width+' initial focus');
   await page.locator('#s_local').focus();await page.locator('#s_local').selectOption('l2');assert.equal(await page.locator('#s_morada').inputValue(),'Rua 2');
   await page.locator('#s_cliente_busca').click();await page.locator('.cliente-busca-item').filter({hasText:'101 - Cliente com duas lojas'}).click();
   assert.equal(await page.locator('#s_local option').count(),4,'refocus keeps customer installations available');
   await page.locator('#s_cliente_busca').fill('102');await page.locator('#s_descricao').click();
   await page.waitForTimeout(250);await page.locator('#s_cliente_busca').click();
   await page.locator('.cliente-busca-item').filter({hasText:'102 - Cliente com três lojas'}).click();
   assert.deepEqual(await page.locator('#s_local option').evaluateAll(ns=>ns.map(n=>n.value)),['','l3','l4','l5','__novo__']);
   assert.equal(await page.locator('#s_morada').inputValue(),'Sede B');assert.equal(await page.locator('#s_cliente').inputValue(),'c2');
   await page.locator('#s_local').focus();await page.locator('#s_local').selectOption('__novo__');assert(await page.locator('#s_novo_local').isVisible());
   await page.locator('#s_cliente_busca').fill('Sem instalações');await page.locator('#s_descricao').click();
   await page.waitForTimeout(250);await page.locator('#s_cliente_busca').click();await page.locator('.cliente-busca-item').filter({hasText:'Sem instalações'}).click();
   assert.deepEqual(await page.locator('#s_local option').evaluateAll(ns=>ns.map(n=>n.value)),['','__novo__']);
   assert.equal(await page.locator('#s_descricao').inputValue(),'Manutenção já preenchida');
   assert.equal(await page.locator('#s_data').inputValue(),'2026-12-11');
   assert(!(await page.locator('#s_local').innerText()).includes('Outra empresa'));assert.deepEqual(errors,[]);
   await page.close();
  }
  process.stdout.write('OS installations: initial selection, refocus, search/refocus, changing customers and customers without sites passed for four roles on PC and mobile; existing draft preserved.\n');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
