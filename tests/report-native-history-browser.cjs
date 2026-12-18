const fs=require('fs'),assert=require('assert/strict'),{chromium}=require('playwright');
const source=fs.readFileSync('app-principal.js','utf8');
const fn=name=>{const i=source.search(new RegExp('        (?:async )?function '+name+'\\('));assert(i>=0,name);return source.slice(i,source.indexOf('\n        }',i)+10)};
const helpers=source.slice(source.indexOf('        function _tgAssinaturasRascunhoRuntime'),source.indexOf('        // O nome fiscal faz parte do branding:'));
const formsCode=helpers+'\n'+['_tgAtualizarNomeFiscalDocumento','_tgPrepararNomeFiscalEspecialidade','_tgPrepararJanelaRelatorio','_abrirModalRelatorioEspecialidade'].map(fn).join('\n')+'\nvar _relEspecOnMessageAtual=null;';
const fillExploration=require('./fixtures/electrical-state.cjs');
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS1kAAAAASUVORK5CYII=';
const scripts=['tg-specialty-catalog.js','tg-equipment-reports.js','tg-specialty-templates.js'].map(x=>fs.readFileSync(x,'utf8'));
async function setup(p){await p.route('**/*',r=>r.abort());await p.setContent('<body></body>');await p.addScriptTag({content:formsCode});await p.evaluate(()=>{
 const os=id=>({id,adminId:'a',clienteId:'c',localId:'l',numeroRegisto:'OS-'+id,funcionariosIds:['f'],tiposTrabalho:[]});
 window.usuarioLogado={id:'a',nome:'Técnico QA',role:'admin'};window.REPORT_TEMPLATES={};window.REPORT_TYPE_DEFS={};window.dados={administradores:[{id:'a',ativo:true,areasNegocio:['avac','limpeza','eletricidade','seguranca'],empresa:'Empresa QA',nomeFiscal:'Empresa Fiscal',nif:'500000000',numeroAnepc:'456'}],clientes:[{id:'c',adminId:'a',nome:'Cliente QA',numeroCliente:'42'}],locais:[{id:'l',adminId:'a',clienteId:'c',nome:'Loja QA',morada:'Rua QA',codigoPostal:'1000-001'}],servicos:[os('first'),os('second'),os('third')],funcionarios:[{id:'f',adminId:'a'}],relatoriosEspecialidade:[],equipamentos:[]};
 let n=0,num=0;window.TIPOS_TRABALHO_GRUPO_INCENDIO=['RSI','TRSI','TRSM'];window.qaWrites=[];window.qaAlerts=[];
 Object.assign(window,{_tenantId:()=> 'a',_licencaValidaTenant:()=>true,adminDoUtilizador:()=>dados.administradores[0],getDataHoje:()=> '2026-12-18',gerarId:()=> 'qa-'+(++n),_numeroSeqPreview:()=>num+1,proximoNumeroRelatorio:async()=>++num,_guardarCacheLocal:()=>{},M:{relatoriosEspecialidade:{to:x=>x}},escapeHtmlSimples:x=>String(x??''),obterNomeFuncionario:()=> 'Técnico QA',alert:m=>qaAlerts.push(m),prompt:()=>null,renderizarTudo:()=>{},TGElectricalLegal:{exportPDF:async()=>({dataUri:'data:application/pdf;base64,JVBERi0xLjQ=',filename:'QA.pdf',pages:4,source:'QA',model:'DGEG.DSEE.Mod_Relatorio_v2024'})}});
 window.supa={from:table=>{let value;const q={insert:v=>(value=v,q),update:v=>(value=v,q),eq:()=>q,select:()=>q,single:async()=>{qaWrites.push(JSON.parse(JSON.stringify(value)));return {data:{id:value.id}}}};return q}};
 });for(const content of scripts)await p.addScriptTag({content});}
const results=[];
async function run(b,type,code){
 const p=await b.newPage({viewport:{width:1440,height:950}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 try{
 await setup(p);await p.evaluate(code=>dados.servicos.forEach(os=>os.tiposTrabalho=[code]),code);
 async function open(id){await p.evaluate(({id,type,code})=>_abrirModalRelatorioEspecialidade(id,type,()=>{},null,code),{id,type,code});let f=p.frameLocator('#re_iframe');await f.locator('#_relBtnRascunho').waitFor({timeout:3000});await p.waitForTimeout(500);return f;}
 const read=f=>f.locator('body').evaluate(()=>window.TGNativeSheet.state());
 const edit=(f,phase)=>f.locator('body').evaluate((_,{phase,png,code,fill})=>{
  const get=id=>document.getElementById(id);
  if(code==='TRSI'||code==='TRSM'){
   const vals={'sign_tecnico_nome':'Técnico QA','scie-tech-nif':'200000000','scie-equipment':'Equipamento QA '+phase,'scie-equipment-list':'Lista QA '+phase,'scie-certificates':'Certificado QA '+phase,'scie-maintenance':'Manutenção QA '+phase};
   for(const [id,value] of Object.entries(vals)){const el=get(id);if(el){el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));}}
   get('scie-confirm').checked=true;get('native-sign-tecnico').value=png;
  }else{
   for(const el of document.querySelectorAll('[data-native-label]')){
     if(el.tagName==='SELECT'){let opts=[...el.options].filter(o=>o.value);el.value=opts[phase===1?0:opts.length-1]?.value||'';}
     else if(el.type==='number')el.value=String(phase*10+1);
     else if(el.type==='date')el.value='2026-12-0'+phase;
     else el.value='QA '+phase+' '+el.id;
   }
   for(const seg of document.querySelectorAll('.seg'))seg.querySelectorAll('input')[phase===1?0:1].checked=true;
   get('native-work').value='Trabalho QA '+phase;get('native-observations').value='Observações QA '+phase;
   get('native-result').selectedIndex=phase;get('native-client-status').value='Cliente ausente';
   if(get('native-satisfaction'))get('native-satisfaction').selectedIndex=phase;
   get('native-sign-tecnico').value=png;
   if(code==='Relatório de exploração'){for(const el of document.querySelectorAll('[id^=electric-]'))if('value' in el)el.value='';new Function('return ('+fill+')')()(window);get('electric-observations').value='Observações exploração QA '+phase;}
  }
  return window.TGNativeSheet.state();
 },{phase,png,code,fill:fillExploration.toString()});
 const cmp=(actual,expected)=>{let diff=[];for(const [k,v] of Object.entries(expected.values)){if(k==='native-numero')continue;if(actual.values[k]!==v)diff.push([k,v,actual.values[k]]);}for(const [k,v] of Object.entries(expected.answers)){if(actual.answers[k]!==v)diff.push([k,v,actual.answers[k]]);}return diff;};
 async function save(f,id,draft){
  if(!draft){const e=await f.locator('body').evaluate(()=>window.TGNativeSheet.validate(true));assert.deepEqual(e,[],'validation');}
  await f.locator(draft?'#_relBtnRascunho':'#_relBtnConcluir').click();
  try{await p.waitForFunction(()=>!document.querySelector('#overlayRelEspec').classList.contains('open'),{},{timeout:3500});}catch(e){throw Error(await f.locator('#native-status').textContent());}
  const r=await p.evaluate(({id,draft})=>dados.relatoriosEspecialidade.find(r=>r.servicoId===id&&!!r.rascunho===draft),{id,draft});assert(r);return r;
 }
 const result={type,code,checks:[]};
 const check=(name,a,b)=>{const diff=cmp(a,b);result.checks.push({name,diff});assert.deepEqual(diff,[],type+' '+code+' '+name);};
 let f=await open('first');const first=await edit(f,1);
 let r=await save(f,'first',true);check('draft stored',r.campos.estadoNativo,first);
 f=await open('first');check('draft reopened',await read(f),first);
 r=await save(f,'first',false);check('final stored',r.campos.estadoNativo,first);
 f=await open('second');let secondInitial=await read(f);
 const historical=await p.evaluate(({type,code})=>TGNativeReportModels.historyValues(dados.servicos[1],type,null,code),{type,code});result.inherits={work:secondInitial.values['native-work']||secondInitial.values['scie-equipment']||'',answers:Object.keys(secondInitial.answers).length,signature:!!secondInitial.techSignature,identification:Object.keys(historical).length};assert.equal(result.inherits.work,'');assert.equal(result.inherits.answers,0);assert.equal(result.inherits.signature,false);for(const [id,value] of Object.entries(historical)){if(id==='electric-site_address')assert.equal(secondInitial.values[id],'Rua QA','current OS address takes priority');else assert.equal(secondInitial.values[id],value,id+' identification');}if(!['TRSI','TRSM'].includes(type))assert(Object.keys(historical).length>0,'prior stable identification must be available');
 for(const scope of [{localId:'other'},{clienteId:'other'},{adminId:'other'}]){
  assert.deepEqual(await p.evaluate(({type,code,scope})=>TGNativeReportModels.historyValues({...dados.servicos[1],...scope},type,null,code),{type,code,scope}),{},'scope isolation');
 }
 assert.deepEqual(await p.evaluate(({type,code})=>TGNativeReportModels.historyValues(dados.servicos[1],type,'other-equipment',code),{type,code}),{},'equipment isolation');
 const second=await edit(f,2);r=await save(f,'second',true);check('second draft stored',r.campos.estadoNativo,second);
 f=await open('second');check('second draft reopened',await read(f),second);
 r=await save(f,'second',false);check('second final stored',r.campos.estadoNativo,second);
 result.fields=Object.keys(first.values).length;result.answers=Object.keys(first.answers).length;assert.deepEqual(errors,[],code+' runtime errors');result.errors=errors;console.log(JSON.stringify({type,code,fields:result.fields,answers:result.answers,checks:result.checks.map(c=>[c.name,c.diff.length,c.diff.slice(0,3)]),inherits:result.inherits,errors}));results.push(result);
 }catch(e){console.log('FAIL',type,code,String(e),JSON.stringify(errors),await p.evaluate(()=>qaAlerts));results.push({type,code,fatal:String(e),errors})}finally{await p.close()}
}
(async()=>{let b=await chromium.launch({executablePath:process.env.CHROMIUM_BINARY,args:['--no-sandbox','--disable-dev-shm-usage']});try{const p=await b.newPage();await setup(p);let models=await p.evaluate(()=>Object.entries(TGNativeReportModels.models).flatMap(([t,m])=>Object.keys(m).map(c=>[t,c])));await p.close();if(process.env.QA_ONLY)models=models.filter(([,c])=>c===process.env.QA_ONLY);for(let i=0;i<models.length;i+=3)await Promise.all(models.slice(i,i+3).map(([t,c])=>run(b,t,c)));assert.equal(results.length,models.length);assert.deepEqual(results.filter(r=>r.fatal||r.errors.length),[],'all native cycles must pass');console.log('PASS '+results.length+' native report cycles / '+results.reduce((n,r)=>n+r.checks.length,0)+' draft/final checkpoints');}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
