const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const source = fs.readFileSync('app-principal.js','utf8');
const prep = source.slice(source.indexOf('        function _tgPrepararJanelaRelatorio('),source.indexOf('        async function _abrirModalRelatorioEspecialidade('));
const delivery = fs.readFileSync('tg-report-delivery.js','utf8').replace('window.TGReportDelivery = {','window.TGReportDelivery = { snapshotPdf,');
const models = Object.fromEntries([...source.matchAll(/(\w+):\s*"([A-Za-z0-9+/=]{10000,})"/g)].map(([,t,v])=>[t,Buffer.from(v,'base64').toString('utf8')]));
const artifact = process.env.QA_PDF_DIR;
if (artifact) fs.mkdirSync(artifact,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BINARY,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try {
  const catalog=await browser.newPage({viewport:{width:1440,height:950}});
  catalog.setDefaultTimeout(15000);
  await catalog.route('**/*',r=>r.abort());
  await catalog.setContent('<body></body>');
  for(const path of ['tg-specialty-catalog.js','tg-specialty-templates.js']) await catalog.addScriptTag({path});
  const native=await catalog.evaluate(()=>TGNativeReportModels.models);
  const variants=[...Object.entries(models).map(([type,html])=>({name:type,html})),
    ...Object.entries(native).flatMap(([type,variants])=>Object.entries(variants).map(([name,html],i)=>({name:type+'-'+i,html,native:true,model:name}))),
    {name:'CUSTOM',html:'<html><head><style>.sheet{max-width:900px;margin:auto}td{border:1px solid #444}</style></head><body><main class="sheet"><h1>Relatório personalizado</h1><p>Observações da intervenção</p><table><tbody>'+Array.from({length:100},(_,i)=>'<tr><td>Verificação '+i+'</td><td>Em conformidade</td></tr>').join('')+'</tbody></table><textarea>Observações muito extensas</textarea></main></body></html>'}];
  await catalog.close();
  // The actual application serializes reports before exporting them. For legacy
  // models reproduce the persisted HTML and for native models use their serializer.
  for(const variant of variants) {
   if(process.env.QA_ONLY && !variant.name.startsWith(process.env.QA_ONLY))continue;
   const page=await browser.newPage({viewport:variant.name==='REX'?{width:390,height:844}:{width:1440,height:950}});
   page.setDefaultTimeout(15000);
   await page.route('**/*',r=>r.abort());
   await page.setContent(variant.html);
   await page.evaluate(({name,native})=>{
    if(name==='REX') for(let i=0;i<5;i++) addExtintor();
    if(['RBI','RIE','RCP'].includes(name)) for(let i=0;i<12;i++) addCol();
    for(const [i,el] of [...document.querySelectorAll('input,textarea,select')].entries()){
     if(el.type==='hidden'||el.type==='file')continue;
     if(el.tagName==='SELECT'){el.selectedIndex=el.options.length-1;}
     else if(el.type==='date')el.value='2026-12-22';
     else if(el.type==='number')el.value='12';
     else if(el.type==='radio'||el.type==='checkbox')continue;
     else if(el.tagName==='TEXTAREA')el.value='Observações de teste com acentuação e espaço entre palavras. '.repeat(24);
     else el.value='QA '+i+' – exemplo';
     if(el.tagName==='SELECT')[...el.options].forEach(o=>o.toggleAttribute('selected',o.selected));
     else if(el.tagName==='TEXTAREA')el.textContent=el.value;
     else el.setAttribute('value',el.value);
    }
    if(native){
     const name=document.querySelector('#sign_tecnico_nome');if(name)name.value='Técnico QA';
     const c=document.querySelector('#sign_tecnico');
     if(c){const ctx=c.getContext('2d');ctx.fillRect(10,20,50,5);const field=document.querySelector('#native-sign-tecnico');if(field)field.value=c.toDataURL('image/png');}
     document.querySelectorAll('.seg').forEach(seg=>{const el=seg.querySelector('input');if(el)el.checked=true;});
    }
   },variant);
   const html=await page.evaluate(isNative=>{
    if(isNative)return TGNativeSheet.serialize(true).html;
    const clone=document.documentElement.cloneNode(true);clone.querySelectorAll('script').forEach(el=>el.remove());
    return '<!doctype html>'+clone.outerHTML;
   },!!variant.native);
   await page.setContent('<body></body>');
   for(const path of ['vendor/pdf-lib-1.17.1.min.js','vendor/html2canvas-1.4.1.min.js'])await page.addScriptTag({path});
   await page.addScriptTag({content:prep+'\n'+delivery});
   const result=await page.evaluate(async({html,name,save})=>{
    // User interface zoom must not alter the exported page geometry.
    document.documentElement.style.zoom=name==='REX'?'80%':'100%';
    const report=_tgPrepararJanelaRelatorio(html,true);
    const original=window.html2canvas;
    const slices=[];let total=0,logical=[],zoom=[],overflow=0,cuts=[];
    window.html2canvas=async(sheet,options)=>{
     const doc=sheet.ownerDocument,win=doc.defaultView,top=sheet.getBoundingClientRect().top;
     if(!slices.length){
      total=Math.ceil(Math.max(sheet.scrollHeight,sheet.getBoundingClientRect().height));
      logical=[...sheet.querySelectorAll('.print-page,.paper.annex')].map(e=>Math.floor(e.getBoundingClientRect().top-top)).filter(n=>n>0);
      zoom=[...sheet.querySelectorAll('#pages,.sheet,.paper,.print-page'),sheet,doc.documentElement].map(e=>win.getComputedStyle(e).zoom);
      overflow=sheet.scrollWidth-options.width;
     }
     slices.push([options.y,options.height]);const end=options.y+options.height;
     if(end<total&&!logical.includes(end)){
      cuts.push(...[...sheet.querySelectorAll('tr')].filter(e=>{let r=e.getBoundingClientRect();return r.top-top<end-1&&r.bottom-top>end+1&&r.height<options.width*277/190}).map(e=>e.textContent.slice(0,40)));
     }
     return original(sheet,options);
    };
    const blob=await TGReportDelivery.snapshotPdf(report,name), bytes=new Uint8Array(await blob.arrayBuffer());
    const pdf=await PDFLib.PDFDocument.load(bytes);
    const data=save?await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob)}):null;
    return {slices,total,logical,zoom,overflow,cuts,pages:pdf.getPageCount(),size:blob.size,data};
   },{html,name:variant.name,save:!!artifact});
   assert(result.pages>=1 && result.size>1000,variant.name+' valid PDF');
   assert(result.zoom.every(z=>Number(z)===1),variant.name+' glyphs rendered at natural scale');
   assert.equal(result.overflow<=2,true,variant.name+' horizontal clipping: '+result.overflow);
   assert.equal(result.pages,result.slices.length);
   assert.equal(result.slices[0][0],0);
   assert.equal(result.slices.at(-1)[0]+result.slices.at(-1)[1],result.total);
   for(let i=1;i<result.slices.length;i++)assert.equal(result.slices[i][0],result.slices[i-1][0]+result.slices[i-1][1],variant.name+' continuity');
   for(const y of result.logical)assert(result.slices.some(([start])=>start===y),variant.name+' each equipment group / annex starts a page');
   assert.deepEqual(result.cuts,[],variant.name+' no table row split');
   if(artifact)fs.writeFileSync(artifact+'/'+variant.name+'.pdf',Buffer.from(result.data,'base64'));
   console.log('PASS',variant.name,variant.model||'',result.pages,'pages (no zoom, overflow or split rows)');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
