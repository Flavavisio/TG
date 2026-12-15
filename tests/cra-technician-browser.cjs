const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BINARY?{executablePath:process.env.CHROMIUM_BINARY,args:['--no-sandbox','--disable-dev-shm-usage']}:{} )});
 try{
  for(const role of ['admin','subadmin']){
   const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.setContent('<div id="profile"></div>');
   await page.addScriptTag({content:`
    window.usuarioLogado=${JSON.stringify(role==='admin'?{id:'a',role}:{id:'sub',adminId:'a',role})};
    window.adminDoUtilizador=()=>({areasNegocio:['seguranca']});window.renderizarAlertas=()=>{};
    window.stored={ativo:false,frequencia:'sem',hora:null,dia_semana:null};window.writes=[];
    window.supa={from(table){let payload,tenant;const q={select(){return q},eq(k,v){if(k==='admin_id')tenant=v;return q},order(){return q},range:async()=>({data:[]}),maybeSingle:async()=>({data:{...stored}}),insert(p){payload=p;return q},update(p){payload=p;return q},single:async()=>{writes.push({tenant:tenant||payload.admin_id,payload});stored={...stored,...payload};return {data:{...stored}};}};return q;}};
   `});
   await page.addScriptTag({content:fs.readFileSync('tg-cra-contracts.js','utf8')});
   await page.evaluate(()=>TGCraContracts.configureProfile(document.getElementById('profile')));
   await page.locator('[data-cra-enabled]').check();
   await page.locator('[data-cra-frequency]').selectOption('semanal');
   await page.locator('[data-cra-time]').fill('09:00');
   assert.equal(await page.evaluate(()=>TGCraContracts.saveProfile(document.getElementById('profile'))),true);
   assert.equal(await page.evaluate(()=>writes[0].tenant),'a');
   assert.equal(await page.evaluate(()=>stored.dia_semana),1);
   if(role==='subadmin')assert(await page.locator('[data-cra-models]').isHidden());
   await page.evaluate(()=>TGCraContracts.configureProfile(document.getElementById('profile')));
   await page.locator('[data-cra-enabled]').waitFor();
   assert(await page.locator('[data-cra-enabled]').isChecked());assert.equal(await page.locator('[data-cra-time]').inputValue(),'09:00');
   assert.deepEqual(errors,[]);await page.close();
  }
  for(const [role,width] of [['funcionario',390],['encarregado',390],['funcionario',1440]]){
   const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.setContent('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="cardsGrid"><div class="card-principal" data-card="servicos"></div></div><div id="focus"></div><div id="list"></div></body></html>');
   await page.addStyleTag({content:fs.readFileSync('styles.css','utf8')});
   await page.addStyleTag({content:fs.readFileSync('tg-technician.css','utf8')});
   await page.addScriptTag({content:`
    window.usuarioLogado={id:'f',adminId:'a',role:'${role}'};
    window.dados={clientes:[{id:'c',adminId:'a',nome:'Churrasqueira Jaime'}],locais:[{id:'l',adminId:'a',clienteId:'c',nome:'LOJA 30'}],contratos:[{id:'ct',adminId:'a',clienteId:'c',localId:'l',numero:'INTERNO/42'}],servicos:[{id:'os',adminId:'a',clienteId:'c',localId:'l',funcionariosIds:['f'],data:'2026-12-11',descricao:'Assistência de teste'}],ponto:[],obras:[],obraPontoLonga:[]};
    window.expressAtivo=()=>false;window.adminDoUtilizador=()=>({id:'a'});window._licencaValidaTenant=()=>true;window.getDataHoje=()=> '2026-12-11';window.pontoAssiduidadeAtivo=()=>false;window._pausaAlmocoPendente=()=>null;
   `});
   const main=fs.readFileSync('app-principal.js','utf8');
   await page.addScriptTag({content:['_contratoLocalIds','_contratoAbrangeLocal','_contratosDaInstalacao'].map(name=>main.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'))[0]).join('\n')});
   const source=fs.readFileSync('tg-technician.js','utf8').replace('window.TGTechnician={refresh,jobs,todayJobs,weekJobs,enabled};refresh();','window.TGTechnician={jobs,focusHTML,rowHTML};');
   await page.addScriptTag({content:source});
   await page.evaluate(()=>{const job=TGTechnician.jobs()[0];document.getElementById('focus').innerHTML=TGTechnician.focusHTML(job);document.getElementById('list').innerHTML=TGTechnician.rowHTML(job);});
   assert.deepEqual(await page.locator('#focus .tgt-client').allTextContents(),['Churrasqueira Jaime','Contrato: INTERNO/42','Local da instalação: LOJA 30']);
   const fonts=await page.locator('#focus .tgt-client').evaluateAll(nodes=>nodes.map(node=>{const s=getComputedStyle(node);return [s.fontFamily,s.fontSize,s.fontWeight];}));
   assert.deepEqual(fonts[1],fonts[0]);assert.deepEqual(fonts[2],fonts[0]);
   assert.match(await page.locator('#list .tgt-contract').innerText(),/INTERNO\/42/);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);await page.close();
  }
  process.stdout.write('CRA saved/reopened for admin and subadmin; technician contract/site fonts passed on mobile and PC.\n');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
