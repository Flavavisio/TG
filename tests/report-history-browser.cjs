const fs=require('fs'),assert=require('assert/strict'),{chromium}=require('playwright');
const source=fs.readFileSync('app-principal.js','utf8');
const models=Object.fromEntries([...source.matchAll(/(\w+):\s*"([A-Za-z0-9+/=]{10000,})"/g)].map(([,t,v])=>[t,Buffer.from(v,'base64').toString('utf8')]));
const fn=name=>{const i=source.search(new RegExp('        (?:async )?function '+name+'\\('));assert(i>=0,name);return source.slice(i,source.indexOf('\n        }',i)+10)};
const helpers=source.slice(source.indexOf('        function _tgAssinaturasRascunhoRuntime'),source.indexOf('        // O nome fiscal faz parte do branding:'));
const custom=source.slice(source.indexOf('        function _gerarTemplateRelatorioCustom'),source.indexOf('        // ===== Relatórios de Especialidade (REX/'));
const formsCode=helpers+'\n'+custom+'\n'+['_tgAtualizarNomeFiscalDocumento','_tgPrepararCabecalhoRIE','_tgPrepararNomeFiscalEspecialidade','_tgPrepararJanelaRelatorio','_tgAdicionarSatisfacaoRelatorio','_abrirModalRelatorioEspecialidade'].map(fn).join('\n')+'\nvar _relEspecOnMessageAtual=null;';
function operation(doc,phase){
 let groups={},fields={};let unnamed=0;
 for(const el of doc.querySelectorAll('input,textarea,select')){
  if((phase&&(el.disabled||el.readOnly))||(['hidden','file','button','submit'].includes(el.type)&&el.id!=='qa-check')||/^sign_|_nome$/i.test(el.id))continue;
  // All equipment fields, real selects and check/radio fields, all observations.
  if(!(el.hasAttribute('data-ri')||el.closest('#mainTable')||el.closest('#sections')||['SELECT','TEXTAREA'].includes(el.tagName)||['radio','checkbox'].includes(el.type)||el.id&&/^qa-|^cell_|^tipoSistema/.test(el.id)))continue;
  let key=el.classList.contains('periodicidadeChk')?'period:'+el.getAttribute('onchange'):el.hasAttribute('data-ri')?'cell:'+el.getAttribute('data-ri')+':'+el.getAttribute('data-i'):el.id||'position:'+unnamed++;
  if(el.type==='radio'){(groups[el.name] ||= []).push(el);continue;}
  if(phase){
    if(el.tagName==='SELECT'){let opts=[...new Set([...el.options].map(o=>o.value))].filter(v=>v!=='');let idx=phase===1?0:phase===2?(el.hasAttribute('data-ri')&&Number(el.dataset.i)%2===0?-1:opts.length-1):-1;el.value=idx<0?'':opts[idx]??'';}
    else if(el.type==='checkbox')el.checked=phase===1;else if(el.id==='qa-check'){window._relSimNao(el.id,phase===1?'sim':'nao');}
    else if(el.type==='number')el.value=String(phase*10+1);
    else if(el.type==='date')el.value='2026-12-0'+phase;
    else if(el.type==='month')el.value='2026-0'+phase;
    else el.value='QA '+phase+' '+key;
    el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));
  }
  fields[key]={kind:el.tagName==='SELECT'?'combo':el.type==='checkbox'?'check':el.tagName==='TEXTAREA'?'observation':'text',v:el.type==='checkbox'?el.checked:el.value};
 }
 for(const [name,els] of Object.entries(groups)){
   if(phase){els.forEach((e,i)=>e.checked=i===(phase-1)%els.length);els.find(e=>e.checked)?.dispatchEvent(new Event('change',{bubbles:true}));}
   fields['radio:'+name]={kind:'radio',v:els.find(e=>e.checked)?.value||''};
 }
 return fields;
}
const results=[];
function compare(a,b,phase){const diff=Object.keys(b).filter(k=>a[k]?.v!==b[k].v);const extra=Object.keys(a).filter(k=>!(k in b));const tally={};for(const k of diff)tally[b[k].kind]=(tally[b[k].kind]||0)+1;let out={phase,checked:Object.keys(b).length,different:diff.length,extra:extra.length,kind:tally,examples:diff.slice(0,3).map(k=>[k,b[k].v,a[k]?.v])};console.log(JSON.stringify(out));return out;}
async function run(browser,type,storage){
 const p=await browser.newPage({viewport:{width:1440,height:950}}),errors=[],alerts=[];
 p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.abort());
 try{
 await p.setContent('<body></body>');await p.addScriptTag({content:formsCode});
 await p.evaluate(({models,type,storage})=>{
    const os=(id,localId)=>({id,adminId:'tenant-qa',clienteId:'cl-qa',localId});
    window.REPORT_TEMPLATES=models; for(const t of ['RCCTV','RIN'])REPORT_TEMPLATES[t]=_tgAdicionarSatisfacaoRelatorio(REPORT_TEMPLATES[t]);window.REPORT_TYPE_DEFS=Object.fromEntries(Object.keys(models).map(t=>[t,{nome:t}]));
    window.dados={servicos:[os('first','site-a'),os('second','site-a'),os('third','site-a'),os('other','site-b')],clientes:[{id:'cl-qa',nome:'Cliente QA'}],administradores:[{id:'tenant-qa'}],relatoriosEspecialidade:[],tiposTrabalhoCustom:[{adminId:'tenant-qa',codigo:'CUSTOM',nome:'Custom QA',campos:[{id:'qa-lista',tipo:'lista',label:'Lista',opcoes:['Inicial','Outro']},{id:'qa-texto',tipo:'text',label:'Texto'},{id:'qa-check',tipo:'checkbox',label:'Check'}]}]};
    window.usuarioLogado={id:'tech-qa',adminId:'tenant-qa',role:'subadmin',nome:'Técnico QA'};
    window.qaStorage={};window.qaSaved=[];window.qaAlerts=[];let n=0;
    Object.assign(window,{_tenantId:()=> 'tenant-qa',_numeroSeqPreview:()=>n+1,getDataHoje:()=> '2026-12-18',obterNomeFuncionario:()=> 'Técnico QA',escapeHtmlSimples:x=>String(x??''),gerarId:()=> 'report-'+(++n),_uploadTextoStorage:async(path,content)=>{if(storage){qaStorage[path]=content;return true}return false},_obterTextoStorage:async path=>qaStorage[path]??null,_uploadImagemStorage:async()=>false,guardarDados:async()=>{qaSaved=JSON.parse(JSON.stringify(dados.relatoriosEspecialidade))},renderizarTudo:()=>{},alert:m=>qaAlerts.push(m),prompt:()=>null,confirm:()=>true});
 },{models,type,storage});
 async function open(id){await p.evaluate(({id,type})=>_abrirModalRelatorioEspecialidade(id,type,()=>{}),{id,type});let f=p.frameLocator('#re_iframe');await f.locator('#_relBtnRascunho').waitFor({timeout:3000});await p.waitForTimeout(650);if(['RSI','RCM','RCCTV','RIN'].includes(type))assert(await f.locator('body').evaluate(()=>{const ids=[...document.querySelectorAll('#sections input[type=radio]')].map(e=>e.id);return ids.length===new Set(ids).size}),'duplicate checklist');return f;}
 const op=(f,phase)=>f.locator('body').evaluate((_,{phase,src})=>(new Function('return ('+src+')')())(document,phase),{phase,src:operation.toString()});
 const snapshot=async r=>r.campos.htmlSnapshot||await p.evaluate(path=>qaStorage[path],r.campos.htmlSnapshotPath);
 const parse=html=>p.evaluate(({html,src})=>(new Function('return ('+src+')')())(new DOMParser().parseFromString(html,'text/html'),0),{html,src:operation.toString()});
 async function save(f,id,draft){
  if(!draft)await f.locator('body').evaluate(()=>{for(const id of ['sign_tecnico','_relCanvasTec','sign_cliente']){const c=document.getElementById(id);if(c){c.getContext('2d').fillRect(5,5,20,12);c._relDrawn=true;window.TGReportDraftSignatures.remember(c);}}});
  await f.locator(draft?'#_relBtnRascunho':'#_relBtnConcluir').click();
  await p.waitForFunction(()=>!document.querySelector('#overlayRelEspec').classList.contains('open'),{},{timeout:3500});
  const r=await p.evaluate(({id,draft})=>qaSaved.find(r=>r.servicoId===id&&!!r.rascunho===draft),{id,draft});assert(r,'record saved');return r;
 }
 const result={type,storage,checks:[]};
 const check=(a,b,name)=>{const c=compare(a,b,type+' '+name);result.checks.push(c);assert.equal(c.different,0,c.phase);if(!name.startsWith('add '))assert.equal(c.extra,0,c.phase);};
 let f=await open('first');const empty=await op(f,0);
 console.log('MODEL',type,storage?'storage':'inline',Object.values(empty).reduce((a,c)=>(a[c.kind]=(a[c.kind]||0)+1,a),{}));
 const first=await op(f,1);let r=await save(f,'first',true);check(await parse(await snapshot(r)),first,'draft stored');
 if(['RSI','RCM','RCCTV','RIN'].includes(type)) {
   await p.evaluate(({r})=>{
     const html=r.campos.htmlSnapshot||qaStorage[r.campos.htmlSnapshotPath];
     const d=new DOMParser().parseFromString(html,'text/html'), sections=d.querySelector('#sections');
     [...sections.children].forEach(sec=>{const clone=sec.cloneNode(true);clone.querySelectorAll('input,select,textarea').forEach(el=>{if(el.type==='radio')el.removeAttribute('checked');else el.removeAttribute('value');});sections.append(clone);});
     d.querySelector('#tg-legacy-form-state')?.remove();
     const legacy='<!doctype html>'+d.documentElement.outerHTML.replace('if (!container.children.length) modelo.forEach','modelo.forEach');
     const draft=dados.relatoriosEspecialidade.find(x=>x.id===r.id);
     if(r.campos.htmlSnapshotPath)qaStorage[r.campos.htmlSnapshotPath]=legacy;else draft.campos.htmlSnapshot=legacy;
   },{r});
 }

 f=await open('first');check(await op(f,0),first,'draft reopened');r=await save(f,'first',false);let firstHTML=await snapshot(r);check(await parse(firstHTML),first,'final stored');
 f=await open('second');assert.equal(await f.locator('body').evaluate(()=>!!document.getElementById('sign_cliente')?._relDrawn),false,'signature must not be copied');check(await op(f,0),Object.fromEntries(Object.entries(first).map(([k,v])=>[k,k==='tg_satisfacao_cliente'?{...v,v:''}:v])),'second imports first');
 let second=await op(f,2);r=await save(f,'second',true);check(await parse(await snapshot(r)),second,'second draft stored');
 f=await open('second');check(await op(f,0),second,'second draft reopened');
 const hasAdd=await f.locator('body').evaluate(()=>typeof window.addCol==='function');
 if(hasAdd){
   await f.locator('body').evaluate(()=>window.addCol());const after=await op(f,0);check(after,second,'add column after reopen');second=await op(f,2);
   r=await save(f,'second',true);f=await open('second');check(await op(f,0),second,'extra column draft reopened');await f.locator('body').evaluate(()=>window.addCol());const after2=await op(f,0);check(after2,second,'add another column after reopening larger draft');assert(Object.keys(after2).length>Object.keys(second).length,'additional column actually created');second=await op(f,2);
   await f.locator('body').evaluate(()=>{window.remCol();window.addCol();});
   assert(await f.locator('body').evaluate(()=>{const cells=[...document.querySelectorAll('[data-ri][data-i]')];const last=Math.max(...cells.map(e=>Number(e.dataset.i)));return cells.filter(e=>Number(e.dataset.i)===last).every(e=>!e.value);}), 'removed equipment values must not resurrect');
   second=await op(f,2);
 }
 r=await save(f,'second',false);check(await parse(await snapshot(r)),second,'second final stored');
 assert.equal(await snapshot(await p.evaluate(()=>qaSaved.find(x=>x.servicoId==='first'&&!x.rascunho))),firstHTML,'original report unchanged');f=await open('third');check(await op(f,0),Object.fromEntries(Object.entries(second).map(([k,v])=>[k,k==='tg_satisfacao_cliente'?{...v,v:''}:v])),'third imports latest');
 f=await open('other');check(await op(f,0),empty,'other installation');
 assert.deepEqual(errors,[],type+' runtime errors');result.errors=errors;results.push(result);
 }catch(e){console.log('FAIL',type,String(e),JSON.stringify(errors),await p.evaluate(()=>window.qaAlerts));results.push({type,storage,fatal:String(e),errors})}finally{await p.close()}
}
(async()=>{let b=await chromium.launch({executablePath:process.env.CHROMIUM_BINARY,args:['--no-sandbox','--disable-dev-shm-usage']});try{const types=Object.keys(models).filter(t=>t!=='REX').concat('CUSTOM');for(const storage of [false,true]){for(let i=0;i<types.length;i+=3)await Promise.all(types.slice(i,i+3).map(t=>run(b,t,storage)));}assert.equal(results.length,types.length*2);assert.deepEqual(results.filter(r=>r.fatal||r.errors.length),[],'all legacy scenarios must pass');console.log('PASS '+results.length+' legacy report cycles / '+results.reduce((n,r)=>n+r.checks.length,0)+' checkpoints');}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
