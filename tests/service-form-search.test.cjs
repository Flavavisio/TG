const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const main=fs.readFileSync('app-principal.js','utf8');
const native=name=>main.match(new RegExp('        function '+name+'\\([^]*?\\n        \\}'))[0];
function setup(){const w=new JSDOM('<div class="ff-hero"><div class="ff-hero-fields"><input id="s_cliente_busca"><input type="hidden" id="s_cliente" value="old"><select id="s_status"></select></div></div>',{runScripts:'outside-only',pretendToBeVisual:true}).window;w._clienteBuscaMapa=Object.fromEntries(Array.from({length:30},(_,i)=>['Cliente '+i,'c'+i]));w.eval(['clienteBuscaInput','clienteBuscaFoco','clienteBuscaEsconder'].map(native).join('\n'));return w;}
function installationForm(prefix,role){
 const inputId=prefix+'_cliente_busca',line=main.split('\n').find(s=>s.includes('id="'+inputId+'"'));
 const w=new JSDOM(`<div><input id="${inputId}"><input type="hidden" id="${prefix}_cliente"><select id="${prefix}_local"><option value="">Sede</option><option value="__novo__">Nova</option></select></div>
 <input id="s_morada"><input id="s_numero_porta"><input id="s_codigo_postal"><input id="s_cidade"><input id="s_freguesia"><div id="s_novo_local"></div><div id="ct_novo_local"></div>`,{runScripts:'outside-only',pretendToBeVisual:true}).window;
 w.usuarioLogado=role==='admin'?{id:'a',role}:{id:'sub',adminId:'a',role};
 w.dados={clientes:[{id:'c1',adminId:'a',numeroCliente:'101',nome:'Cliente com duas lojas',morada:'Sede A'},{id:'c2',adminId:'a',numeroCliente:'102',nome:'Cliente com três lojas',morada:'Sede B'},{id:'c0',adminId:'a',nome:'Sem instalações',morada:'Sede C'},{id:'foreign',adminId:'b',nome:'Outra empresa'}],
 locais:[{id:'l1',adminId:'a',clienteId:'c1',nome:'Loja 1',morada:'Rua 1'},{id:'l2',adminId:'a',clienteId:'c1',nome:'Loja 2',morada:'Rua 2'},{id:'l3',adminId:'a',clienteId:'c2',nome:'Loja 3'},{id:'l4',adminId:'a',clienteId:'c2',nome:'Loja 4'},{id:'l5',adminId:'a',clienteId:'c2',nome:'Loja 5'},{id:'foreign-site',adminId:'b',clienteId:'foreign',nome:'Instalação de outra empresa'}]};
 for(const name of ['_renderListaEquipContrato','_ctRenderCobertura','_ctCoberturaChange','_atualizarSelectEquipDisponivel'])w[name]=()=>{};
 w.eval('var _ctEquipamentosAtuais=[];'+['_clienteLabel','_preencherDatalistClientes','clienteBuscaInput','clienteBuscaFoco','clienteBuscaEsconder','_osPreencherMorada','_osPreencherMoradaDoLocal','_foPreencherLocaisCliente','onClienteContratoChange','onLocalContratoChange','escapeHtmlSimples'].map(native).join('\n'));
 w._preencherDatalistClientes();
 const input=w.document.getElementById(inputId);
 input.onfocus=()=>w.eval(line.match(/onfocus="([^"]*)"/)[1]);
 input.oninput=()=>w.eval(line.match(/oninput="([^"]*)"/)[1]);
 const select=id=>{const option=[...w.document.querySelectorAll('.cliente-busca-item')].find(el=>w._clienteBuscaMapa[el.textContent]===id);assert(option,id+' appears in the customer results');option.click()};
 const locations=()=>[...w.document.getElementById(prefix+'_local').options].map(o=>o.value);
 return {w,input,select,locations};
}
for(const role of ['admin','subadmin'])for(const prefix of ['s','fo','ct'])test(prefix+' updates installations on initial focus and refocus for any customer ('+role+')',()=>{
 const {w,input,select,locations}=installationForm(prefix,role);try{
  input.focus();select('c1');assert.deepEqual(locations(),['','l1','l2','__novo__']);
  if(prefix==='s'){w._osPreencherMoradaDoLocal('l2');assert.equal(w.document.getElementById('s_morada').value,'Rua 2')}
  input.blur();input.focus();select('c1');assert.deepEqual(locations(),['','l1','l2','__novo__']);
  input.value='102';input.dispatchEvent(new w.Event('input'));input.blur();input.focus();select('c2');assert.deepEqual(locations(),['','l3','l4','l5','__novo__']);
  if(prefix==='s')assert.equal(w.document.getElementById('s_morada').value,'Sede B');
  input.value='Sem instalações';input.dispatchEvent(new w.Event('input'));input.blur();input.focus();select('c0');assert.deepEqual(locations(),['','__novo__']);
  assert.equal(w.document.getElementById(prefix+'_cliente').value,'c0');
  assert(!w._clienteBuscaMapa['Outra empresa']);
 }finally{w.close()}
});
test('a pending blur does not hide a reopened customer list or a newly opened form',async()=>{
 const w=setup();try{
  const input=w.document.getElementById('s_cliente_busca');
  w.clienteBuscaInput(input.id,'s_cliente');w.clienteBuscaEsconder(input.id);w.clienteBuscaFoco(input.id);
  await new Promise(r=>setTimeout(r,240));assert.equal(w.document.getElementById(input.id+'_dd').style.display,'block');
  w.clienteBuscaEsconder(input.id);input.parentElement.innerHTML='<input id="s_cliente_busca"><input type="hidden" id="s_cliente">';
  w.clienteBuscaFoco(input.id);await new Promise(r=>setTimeout(r,240));
  assert.equal(w.document.getElementById(input.id+'_dd').style.display,'block');
  w.clienteBuscaEsconder(input.id);await new Promise(r=>setTimeout(r,240));assert.equal(w.document.getElementById(input.id+'_dd').style.display,'none');
 }finally{w.close()}
});
test('results follow the editable field in normal flow, keep the existing client map and support long literal names',()=>{
 const w=setup();try{const input=w.document.getElementById('s_cliente_busca');w._clienteBuscaMapa={'003 - Empresa <img src=x> com um nome extenso & filial':'c'};input.value='Empresa';w.clienteBuscaInput(input.id,'s_cliente');const dd=w.document.getElementById(input.id+'_dd');assert(dd.classList.contains('cliente-busca-resultados'));assert.equal(input.nextElementSibling,dd);assert.equal(dd.style.position,'');assert.equal(dd.querySelector('img'),null);assert.match(dd.textContent,/<img src=x>/);dd.querySelector('button').click();assert.equal(w.document.getElementById('s_cliente').value,'c');assert.equal(input.value,'003 - Empresa <img src=x> com um nome extenso & filial');assert.equal(dd.style.display,'none');}finally{w.close();}
});
test('starting a pointer gesture does not select a customer; click selects the scrolled result and runs the existing callback',()=>{
 const w=setup();try{let calls=0;const input=w.document.getElementById('s_cliente_busca');w.clienteBuscaInput(input.id,'s_cliente',()=>calls++);const item=w.document.querySelectorAll('.cliente-busca-item')[29];item.dispatchEvent(new w.MouseEvent('mousedown',{bubbles:true,cancelable:true}));assert.equal(w.document.getElementById('s_cliente').value,'');assert.equal(calls,0);item.click();assert.equal(w.document.getElementById('s_cliente').value,'c29');assert.equal(input.value,'Cliente 29');assert.equal(calls,1);w.clienteBuscaFoco(input.id);assert.equal(w.document.getElementById('s_cliente').value,'c29');input.value='Outro';w.clienteBuscaInput(input.id,'s_cliente');assert.equal(w.document.getElementById('s_cliente').value,'');assert.match(w.document.getElementById(input.id+'_dd').textContent,/Sem clientes encontrados/);}finally{w.close();}
});
test('keyboard viewport resize fits the OS modal and scrolls the active field without changing its text or zoom',async()=>{
 const w=new JSDOM('<div id="modalOverlay" class="open"><div class="modal"><input id="s_cliente_busca" value="Texto em edição"></div></div>',{url:'https://example.invalid',runScripts:'outside-only',pretendToBeVisual:true}).window;
 try{w.matchMedia=()=>({matches:false});const events={},viewport={height:700,offsetTop:0,scale:1,addEventListener:(type,fn)=>events[type]=fn};Object.defineProperty(w,'visualViewport',{value:viewport});let scrolled=0;const input=w.document.getElementById('s_cliente_busca');input.scrollIntoView=()=>scrolled++;w.eval(fs.readFileSync('tg-form-focus.js','utf8'));input.focus();await new Promise(r=>w.requestAnimationFrame(r));viewport.height=340;viewport.offsetTop=20;events.resize();await new Promise(r=>w.requestAnimationFrame(r));assert.equal(w.document.documentElement.style.getPropertyValue('--tg-form-visible-height'),'340px');assert.equal(w.document.documentElement.style.getPropertyValue('--tg-form-visible-top'),'20px');assert(scrolled>0);assert.equal(input.value,'Texto em edição');assert.equal(viewport.scale,1);assert.equal(w.document.querySelector('meta[name=viewport]'),null);}finally{w.close();}
});
test('search and staff list have separate touch-scroll areas and all main app assets share the new version',()=>{
 const mainAsset=fs.readFileSync('login.html','utf8').match(/app-principal\.js\?v=[^"]+/)?.[0];
 assert(mainAsset);
 const css=fs.readFileSync('tg-form-focus.css','utf8');assert.match(css,/\.cliente-busca-resultados\{[^}]*position:relative[^}]*overflow-y:auto[^}]*touch-action:pan-y/);assert.match(css,/#modalOverlay #s_func_checkboxes\{[^}]*overflow-y:auto[^}]*touch-action:pan-y/);assert(css.includes('caret-color:#152a52'));for(const name of ['index.html','login.html','sw.js'])for(const asset of ['tg-form-focus.js?v=1.3.0-service-search','tg-form-focus.css?v=1.3.0-service-search',mainAsset])assert(fs.readFileSync(name,'utf8').includes(asset),name+' '+asset);
});
