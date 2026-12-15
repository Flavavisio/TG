const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{JSDOM}=require('jsdom');
const main=fs.readFileSync('app-principal.js','utf8');
const fn=name=>{const match=main.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'));assert(match,name);return match[0]};
const parsed=new JSDOM(fs.readFileSync('index.html','utf8')).window.document;
const ids=['clientes','crm','contratos','contratos-prestacao'];
for(const file of ['index.html','login.html']){
 const doc=new JSDOM(fs.readFileSync(file,'utf8')).window.document;
 const maintenance=doc.querySelector('[data-card="contratos"]');
 assert.equal(maintenance.nextElementSibling.dataset.card,'contratos-prestacao');
 for(const name of ['app-principal.js','tg-cra-contracts.js','tg-navigation.js']){
  const src=doc.querySelector(`script[src^="${name}?"]`).getAttribute('src');
  assert(fs.readFileSync('sw.js','utf8').includes(src),src+' offline');
 }
}
const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>
 <nav id="tgSidebarNav"></nav><div id="cardsGrid" class="cards-grid"><div class="dashboard-grupos"><div class="grupo-cards" data-grupo="comercial"><div class="grupo-header"><h3>Comercial</h3></div><div class="grupo-grid">${ids.map(id=>parsed.querySelector(`[data-card="${id}"]`).outerHTML).join('')}</div></div></div></div><div id="installation"></div></body></html>`;
const fixture=`
 var usuarioLogado={id:'a',role:'admin'},licensed=true,securityArea=true,stored={ativo:true,frequencia:'sem'};
 var _ultimoUserSidebar='a',_contextoAtual='__inicio';
 var dados={clientes:[{id:'c',adminId:'a',nome:'Churrasqueira Jaime'},{id:'foreign',adminId:'b',nome:'Outra empresa'}],locais:[{id:'l',adminId:'a',clienteId:'c',nome:'LOJA 30'},{id:'foreign-site',adminId:'b',clienteId:'foreign',nome:'Outra instalação'}]};
 function _clienteLabel(c){return c.nome}function _licencaValidaTenant(){return licensed}function adminDoUtilizador(){return {id:'a',areasNegocio:securityArea?['seguranca']:[]}}function adminAtual(){return adminDoUtilizador()}
 function obterLayout(){return 'aurora'}function _layoutUsaSidebarShell(){return true}function _ehPerfilMobile(){return false}function _mostrarInicioConteudo(){}function _atualizarBreadcrumb(){}function _marcarNavAtivo(){}function _montarMenuInferiorMobile(){}function _fecharSidebarMobile(){}function _tituloSecao(id){return id}function _registarUsoSecao(){}function pontoAssiduidadeAtivo(){return true}function expressAtivo(){return false}function moduloCrmAtivo(){return true}function moduloContratosAtivo(){return true}function renderizarAlertas(){}function irParaInicio(){_contextoAtual='__inicio'}
 var model={id:'m',admin_id:'a',nome:'Ligação à CRA',ativo:true,versao:2,checklists:[{nome:'Documentação',itens:[{id:'contact',nome:'Contacto',tipo:'texto',obrigatorio:true},{id:'signed',nome:'Termo assinado',tipo:'documento',obrigatorio:true}]}]};
 var rows=[{id:'existing',admin_id:'a',cliente_id:'c',local_id:'l',numero:'INTERNO/42',nome:'Contrato Jaime',modelo_nome:model.nome,modelo_id:'m',modelo_versao:2,checklists:model.checklists,estado:'vigente',documento:null,respostas:{},revisao:1},
 {id:'complete',admin_id:'a',cliente_id:'c',local_id:null,numero:'CPS-2026-0001',nome:'Contrato completo',modelo_nome:model.nome,modelo_id:'m',modelo_versao:2,checklists:[],estado:'preparacao',documento:'ok',respostas:{},revisao:1},
 {id:'foreign-contract',admin_id:'b',cliente_id:'foreign',local_id:'foreign-site',numero:'SECRET',nome:'Não mostrar',checklists:[],estado:'vigente'}];
 var writes=[],numberCalls=0,failDuplicate=false,failPendencias=true;
 function missing(row){return [...(!row.documento?['Documento do contrato']:[]),...(row.checklists||[]).flatMap(g=>g.itens.filter(i=>i.obrigatorio&&!row.respostas[i.id]).map(i=>g.nome+' · '+i.nome))]}
 var supa={rpc:async name=>({data:name==='tg_cra_proximo_numero'?'CPS-2026-'+String(++numberCalls+1).padStart(4,'0'):true}),from(table){
  let filters=[],mode,values,from=0,to=99;
  const q={select(){return q},eq(k,v){filters.push([k,v]);return q},is(k,v){filters.push([k,v]);return q},order(){return q},range(a,b){from=a;to=b;return q},update(v){mode='update';values=v;return q},insert(v){mode='insert';values=v;return q},single(){return run(true)},maybeSingle(){return run(true)},then(ok,bad){return run(false).then(ok,bad)}};
  async function run(single){
   if(table==='cra_configuracoes')return {data:{...stored}};
   if(table==='cra_pendencias'&&failPendencias)return {error:{code:'42P01',message:'relation perfis does not exist'}};
   let data=table==='cra_modelos'?[model]:table==='cra_pendencias'?rows.filter(r=>r.estado==='vigente'&&missing(r).length).map(r=>({...r,itens:missing(r)})):rows;
   data=data.filter(r=>filters.every(([k,v])=>r[k]===v));
   if(mode){
    if(failDuplicate)return {error:{code:'23505'}};
    writes.push({mode,values:{...values},filters:[...filters]});
    if(mode==='insert'){rows.push({...values,modelo_nome:model.nome,checklists:model.checklists,revisao:1});data=[rows.at(-1)]}
    else {data.forEach(r=>Object.assign(r,values,table==='cra_modelos'?{versao:r.versao+1}:{revisao:r.revisao+1}))}
   }
   return {data:single?(data[0]||null):data.slice(from,to+1)};
  }
  return q;
 },storage:{from(){return {remove:async()=>({data:[]})}}}};
`;
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BINARY?{executablePath:process.env.CHROMIUM_BINARY,args:['--no-sandbox','--disable-dev-shm-usage']}:{} )});
 try{
  for(const [role,width] of [['admin',1440],['subadmin',390]]){
   const page=await browser.newPage({viewport:{width,height:900}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://cps.test/',route=>route.fulfill({contentType:'text/html',body:html}));await page.goto('https://cps.test/');
   for(const name of ['styles.css','tg-cra-contracts.css','tg-navigation.css'])await page.addStyleTag({content:fs.readFileSync(name,'utf8')});
   await page.addScriptTag({content:fixture+['ajustarVisibilidadeCards','construirSidebar','abrirSecao'].map(fn).join('\n')});
   await page.evaluate(role=>{if(role==='subadmin')usuarioLogado={id:'sub',adminId:'a',role};},role);
   await page.addScriptTag({content:fs.readFileSync('tg-cra-contracts.js','utf8')});
   await page.addScriptTag({content:fs.readFileSync('tg-navigation.js','utf8')});
   assert.equal(await page.evaluate(()=>TGCraContracts.prepareList()),false,'saved activation must load first');
   await page.evaluate(()=>TGCraContracts.refresh());
   assert.equal(await page.locator('#tgSidebarNav [data-secao="contratos-prestacao"]').count(),1);
   assert.deepEqual(await page.locator('#tgSidebarNav [data-grupo-sub="comercial"] [data-secao]').evaluateAll(ns=>ns.map(n=>n.dataset.secao)),ids);
   await page.evaluate(()=>abrirSecao('contratos-prestacao'));
   await page.locator('.tg-cps-table tbody tr').first().waitFor();
   assert.equal(await page.locator('.tg-cps-table tbody tr').count(),2);
   assert.match(await page.locator('[data-cps-status]').innerText(),/Não foi possível verificar os ficheiros/);
   assert.match(await page.locator('.tg-cps-table').innerText(),/Documentação por verificar/);
   assert.doesNotMatch(await page.locator('.tg-cps-table').innerText(),/Documentação e informação completas/);
   await page.locator('[data-cps-missing]').selectOption('complete');
   assert.equal(await page.locator('.tg-cps-table tbody tr').count(),0);
   await page.locator('[data-cps-missing]').selectOption('');
   await page.evaluate(()=>{failPendencias=false;return TGCraContracts.refresh()});
   await page.locator('[data-cps-refresh]').click();
   await page.waitForFunction(()=>document.querySelector('[data-cps-status]').textContent==='');
   assert.match(await page.locator('.tg-cps-table').innerText(),/INTERNO\/42/);
   for(const text of ['Documento do contrato','Documentação · Contacto','Documentação · Termo assinado'])assert((await page.locator('.tg-cps-table').innerText()).includes(text));
   assert(!(await page.locator('.tg-cps-table').innerText()).includes('SECRET'));
   assert.equal(await page.locator('[data-cps-models]').count(),role==='admin'?1:0);
   await page.locator('[data-cps-missing]').selectOption('complete');assert.equal(await page.locator('.tg-cps-table tbody tr').count(),1);
   await page.locator('[data-cps-missing]').selectOption('missing');assert.equal(await page.locator('.tg-cps-table tbody tr').count(),1);
   await page.locator('[data-cps-search]').fill('loja 30');assert.equal(await page.locator('.tg-cps-table tbody tr').count(),1);
   await page.evaluate(()=>TGCraContracts.mount(document.getElementById('installation'),'c','l'));
   await page.locator('#installation [data-contract="0"]').waitFor();
   await page.locator('[data-cps-index="0"]').click();
   await page.locator('dialog input[name="numero"]').fill('CLIENTE/77');
   await page.evaluate(()=>TGCraContracts.refresh());assert.equal(await page.locator('dialog input[name="numero"]').inputValue(),'CLIENTE/77');
   await page.locator('dialog [data-answer="contact"] textarea').fill('210000000');
   await page.getByRole('dialog').getByRole('button',{name:'Guardar contrato',exact:true}).click();
   await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
   await page.waitForFunction(()=>document.getElementById('installation').textContent.includes('CLIENTE/77'));
   assert.equal(await page.evaluate(()=>writes[0].mode),'update');
   assert.deepEqual(await page.evaluate(()=>writes[0].filters),[['id','existing'],['revisao',1]]);
   await page.locator('[data-cps-search]').fill('');await page.locator('[data-cps-missing]').selectOption('');
   await page.locator('[data-cps-new]').click();
   assert.equal(await page.locator('dialog select[name="cliente"] option').count(),2);
   await page.locator('dialog select[name="cliente"]').selectOption('c');
   assert.equal(await page.locator('dialog select[name="local"] option').count(),2);
   await page.locator('dialog select[name="local"]').selectOption('l');await page.getByRole('dialog').getByRole('button',{name:'Continuar',exact:true}).click();
   await page.locator('dialog input[name="numero"]').waitFor();assert.match(await page.locator('dialog input[name="numero"]').inputValue(),/^CPS-2026-/);
   await page.locator('dialog input[name="numero"]').fill('INTERNO-EDITADO');await page.locator('dialog select[name="modelo"]').selectOption('m');
   await page.evaluate(()=>failDuplicate=true);await page.getByRole('dialog').getByRole('button',{name:'Guardar contrato',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('dialog [data-status]')?.textContent.includes('Já existe um contrato'));
   assert.equal(await page.locator('dialog input[name="numero"]').inputValue(),'INTERNO-EDITADO');
   await page.evaluate(()=>failDuplicate=false);await page.getByRole('dialog').getByRole('button',{name:'Guardar contrato',exact:true}).click();
   await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
   await page.waitForFunction(()=>document.querySelector('[data-cps-count]').textContent==='3 de 3 contratos');
   const inserted=await page.evaluate(()=>writes.at(-1));assert.equal(inserted.mode,'insert');assert.equal(inserted.values.numero,'INTERNO-EDITADO');assert.equal(inserted.values.local_id,'l');assert.equal(inserted.values.admin_id,'a');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no body overflow at '+width);
   await page.evaluate(()=>failPendencias=true);
   if(role==='admin'){
    await page.locator('[data-cps-models]').click();
    await page.getByRole('button',{name:'Configurar',exact:true}).click();
    await page.locator('dialog input[name="nome"]').fill('Modelo alterado');
    await page.getByRole('button',{name:'Guardar modelo',exact:true}).click();
    await page.waitForFunction(()=>model.versao===3 && document.querySelector('dialog[open] [data-model]'));
    assert.equal(await page.evaluate(()=>model.nome),'Modelo alterado');
    await page.getByRole('button',{name:'Fechar',exact:true}).click();
   }
   await page.evaluate(()=>TGCraContracts.refresh());
   assert.equal(await page.evaluate(()=>TGCraContracts.canOpenList()),true,'failed pending query must not hide menu after model edit');
   await page.locator('[data-cps-refresh]').click();
   await page.waitForFunction(()=>document.querySelector('[data-cps-status]').textContent.includes('Não foi possível verificar os ficheiros'));
   assert.equal(await page.locator('.tg-cps-table tbody tr').count(),3);
   await page.evaluate(()=>{failPendencias=false;return TGCraContracts.refresh()});
   await page.locator('[data-cps-refresh]').click();
   await page.waitForFunction(()=>document.querySelector('[data-cps-status]').textContent==='');
   await page.locator('[data-cps-index="0"]').click();await page.locator('dialog input[name="numero"]').waitFor();
   assert.equal(await page.evaluate(()=>{usuarioLogado={id:'another',adminId:'b',role:'subadmin'};document.dispatchEvent(new Event('tg:interface-updated'));return TGCraContracts.prepareList()}),false);
   assert.equal(await page.locator('dialog[open]').count(),0);assert.equal(await page.locator('#secao-contratos-prestacao').innerText(),'');
   await page.evaluate(()=>TGCraContracts.refresh());
   await page.evaluate(()=>{stored.ativo=false;return TGCraContracts.refresh()});
   assert.equal(await page.locator('#tgSidebarNav [data-secao="contratos-prestacao"]').count(),0);
   assert.equal(await page.evaluate(()=>TGCraContracts.prepareList()),false);
   for(const denied of ['funcionario','encarregado','vendedor','cliente','superadmin']){
    await page.evaluate(r=>{stored.ativo=true;usuarioLogado={id:'x',adminId:'a',role:r};return TGCraContracts.refresh()},denied);
    assert.equal(await page.evaluate(()=>TGCraContracts.prepareList()),false,denied);
   }
   await page.evaluate(()=>{usuarioLogado={id:'a',role:'admin'};securityArea=false;return TGCraContracts.refresh()});assert.equal(await page.evaluate(()=>TGCraContracts.canOpenList()),false);
   await page.evaluate(()=>{securityArea=true;licensed=false;return TGCraContracts.refresh()});assert.equal(await page.evaluate(()=>TGCraContracts.canOpenList()),false);
   assert.deepEqual(errors,[]);await page.close();
  }
  process.stdout.write('CRA menu order, saved activation, role/tenant isolation, list filters, missing items, shared installation edits, editable automatic number and duplicate retry passed on PC and mobile.\n');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
