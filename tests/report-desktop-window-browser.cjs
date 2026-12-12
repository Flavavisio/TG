const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync('app-principal.js','utf8');
const start=source.indexOf('        function _tgPrepararJanelaRelatorio(');
const end=source.indexOf('        async function _abrirModalRelatorioEspecialidade(',start);
assert(start>=0&&end>start,'Shared report layout helper exists');
const helper=source.slice(start,end);
const markup=source.slice(end).match(/overlay\.innerHTML = (`[\s\S]*?`);/)[1];
const shell=new Function('requisito','def','tipoCustomDef','tipo','equipamentoId','escapeHtmlSimples','return '+markup)(null,{nome:'Declaração de Instalação'},null,'RDI',null,x=>String(x));
const models=Object.fromEntries([...source.matchAll(/(\w+):\s*"([A-Za-z0-9+/=]{10000,})"/g)].map(([,type,b64])=>[type,Buffer.from(b64,'base64').toString('utf8')]));
models.AVAC=fs.readFileSync('templates/native-specialty.html','utf8');
models.SCIE=fs.readFileSync('templates/scie-term.html','utf8');
models.CUSTOM='<head><style>body{margin:0;padding:24px}.sheet{max-width:900px;margin:auto}</style></head><body><main class="sheet"><input value="Custom"></main></body>';
const stripScripts=html=>html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const near=(actual,expected,label)=>assert(Math.abs(actual-expected)<3,label+': '+actual+' ≠ '+expected);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_BINARY,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  await page.setContent('<style>'+fs.readFileSync('styles.css','utf8')+'</style><div id="overlayRelEspec" class="modal-overlay open">'+shell+'</div>');
  await page.addScriptTag({content:helper});
  await page.evaluate(()=>{
   const frame=document.createElement('iframe');frame.id='re_iframe';frame.style='width:100%;height:100%;border:0;display:block';
   document.getElementById('re_iframe_wrap').append(frame);
  });
  for(const viewport of [{width:1440,height:900},{width:1024,height:768}]){
   await page.setViewportSize(viewport);
   for(const zoom of [100,90,80]){
    await page.evaluate(zoom=>{document.documentElement.style.zoom=zoom+'%';document.documentElement.style.setProperty('--tg-zoom-compensa',(10000/zoom)+'%');},zoom);
    const box=await page.locator('#overlayRelEspec > .modal').boundingBox();
    near(box.x,0,'left');near(box.y,0,'top');near(box.width,viewport.width,'window width at '+zoom+'%');near(box.height,viewport.height,'window height at '+zoom+'%');
    const close=await page.locator('#overlayRelEspec .modal-header button').boundingBox();
    assert(close.x>=0&&close.x+close.width<=viewport.width+1&&close.y>=0&&close.y+close.height<viewport.height,'close remains in window');
   }
  }
  await page.setViewportSize({width:1440,height:900});
  await page.evaluate(()=>{document.documentElement.style.zoom='100%';document.documentElement.style.setProperty('--tg-zoom-compensa','100%');});
  for(const [type,html] of Object.entries(models)){
   await page.locator('#re_iframe').evaluate((frame,html)=>new Promise(resolve=>{frame.addEventListener('load',resolve,{once:true});frame.srcdoc=_tgPrepararJanelaRelatorio(html);}),type==='REX'?html:stripScripts(html));
   const frame=page.frameLocator('#re_iframe');
   await frame.locator('#tg-report-desktop-layout').waitFor({state:'attached'});
   const measure=()=>frame.locator('body').evaluate(body=>{
    const target=body.querySelector('.sheet,.paper,.print-page')||body;
    return {width:target.getBoundingClientRect().width,viewport:body.ownerDocument.defaultView.innerWidth,maxWidth:getComputedStyle(target).maxWidth};
   });
   const desktop=await measure();assert(desktop.width>=desktop.viewport-36,type+' uses available width');
   // Filling uses the original controls; a repeated layout pass preserves values.
   await frame.locator('body').evaluate(body=>{const input=body.querySelector('input[type=text],input:not([type]),textarea');if(input)input.value='Layout QA';});
   const before=await frame.locator('input').first().getAttribute('id');
   assert.equal(await page.evaluate(html=>_tgPrepararJanelaRelatorio(_tgPrepararJanelaRelatorio(html))===_tgPrepararJanelaRelatorio(html),html),true);
   assert.equal(await frame.locator('#tg-report-desktop-layout').count(),1);
   assert.equal(await frame.locator('input').first().getAttribute('id'),before);
   // Removing the screen-only style must not change the print geometry.
   await page.emulateMedia({media:'print'});const print=await measure();
   await frame.locator('#tg-report-desktop-layout').evaluate(style=>style.remove());
   const originalPrint=await measure();near(print.width,originalPrint.width,type+' print width');
   await page.emulateMedia({media:'screen'});
   console.log('PASS '+type+': desktop width, original controls, print geometry');
  }
  // Mobile keeps the existing compact modal rather than the desktop expansion.
  await page.setViewportSize({width:390,height:844});
  const mobile=await page.locator('#overlayRelEspec > .modal').boundingBox();
  assert(mobile.width<390&&mobile.height<844,'mobile layout is retained');
  console.log('PASS fullscreen at desktop widths and 80/90/100% app zoom; mobile retained');

  await page.setViewportSize({width:1440,height:900});
  await page.setContent('<button onclick="window.reportWindow=window.open()">Ver relatório</button>');
  await page.addScriptTag({content:fs.readFileSync('tg-report-delivery.js','utf8')});
  const official=fs.readFileSync('templates/dgeg/relatorio-exploracao-31-2026.pdf');
  const popup=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Ver relatório'}).click();
  const desktopReport=await popup;
  await page.evaluate(base64=>{
   window.dados={clientes:[{id:'client',adminId:'tenant',nome:'Cliente de teste',email:'cliente@example.test'}]};
   window._licencaValidaTenant=()=>true;
   window._podeGerirRegisto=record=>record.adminId==='tenant';
   reportWindow.document.body.innerHTML='<main></main>';
   const report={id:'1',tipo:'REX',clienteId:'client',adminId:'tenant'};
   const html='<a data-native-official-pdf href="data:application/pdf;base64,'+base64+'">PDF</a>';
   TGReportDelivery.specialtyMenu(reportWindow,reportWindow.document.querySelector('main'),report,html,()=>{});
   reportWindow.document.addEventListener('click',event=>{
    if (!event.target.matches('[data-open-email]')) return;
    reportWindow.emailClick={href:event.target.getAttribute('href'),trusted:event.isTrusted,cancelled:event.defaultPrevented};
    event.preventDefault();
   });
  },official.toString('base64'));
  await desktopReport.getByText('Exportar',{exact:true}).click();
  const openEmail=desktopReport.getByRole('link',{name:'Abrir e-mail',exact:true});
  assert.equal(await openEmail.count(),0,'the email action is hidden before preparing the PDF');
  const downloaded=desktopReport.waitForEvent('download');
  await desktopReport.getByRole('button',{name:'Preparar e-mail ao cliente'}).click();
  const download=await downloaded;
  assert.equal(download.suggestedFilename(),'Relatorio_REX_1.pdf');
  assert.deepEqual(fs.readFileSync(await download.path()),official);
  assert.match(await desktopReport.getByRole('status').innerText(),/Anexe «Relatorio_REX_1.pdf»/);
  await openEmail.focus();
  await openEmail.press('Enter');
  const click=await desktopReport.evaluate(()=>window.emailClick);
  assert(click.trusted&&!click.cancelled,'the browser can follow a user-activated email link');
  const message=new URL(click.href);
  assert.equal(message.protocol,'mailto:');
  assert.equal(message.pathname,'cliente@example.test');
  assert.match(message.searchParams.get('body'),/Relatorio_REX_1.pdf/);
  const emlDownload=desktopReport.waitForEvent('download');
  await desktopReport.getByRole('button',{name:'Descarregar e-mail com PDF'}).click();
  const eml=await emlDownload;
  assert.equal(eml.suggestedFilename(),'Relatorio_REX_1.eml');
  const draft=fs.readFileSync(await eml.path(),'utf8');
  assert.match(draft,/^X-Unsent: 1\r\nTo: cliente@example\.test\r\n/);
  const subject=[...draft.matchAll(/=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=/g)].map(match=>Buffer.from(match[1],'base64').toString()).join('');
  assert.equal(subject,'Relatório REX — 1');
  assert.match(draft,/Content-Disposition: attachment; filename="Relatorio_REX_1.pdf"/);
  const attachment=draft.match(/Content-Disposition: attachment[^\r]+\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]+?)\r\n--totalgest_relatorio_pdf--/)[1];
  assert.deepEqual(Buffer.from(attachment,'base64'),official);
  await page.evaluate(()=>{dados.clientes[0].email='';});
  await openEmail.click();
  assert.deepEqual(await desktopReport.evaluate(()=>window.emailClick),{href:null,trusted:true,cancelled:true});
  assert.match(await desktopReport.getByRole('status').innerText(),/Confirme o endereço/);
  await page.evaluate(()=>{
   dados.clientes[0].email='cliente@example.test';
   window.html2canvas=async ()=>({toDataURL:()=>'',width:800,height:120});
   window.jspdf={jsPDF:class {
    setProperties(properties){window.snapshotPdfProperties=properties;}
    addImage(){}
    output(){return new Blob(['%PDF-1.4'],{type:'application/pdf'});}
   }};
   const container=reportWindow.document.querySelector('main');
   container.replaceChildren();
   const report={id:'2',tipo:'AVAC',clienteId:'client',adminId:'tenant'};
   TGReportDelivery.specialtyMenu(reportWindow,container,report,'<main style="height:120px">Relatório técnico</main>',()=>{});
  });
  await desktopReport.getByText('Exportar',{exact:true}).click();
  const renderedPdf=desktopReport.waitForEvent('download');
  await desktopReport.getByRole('button',{name:'Preparar e-mail ao cliente'}).click();
  assert.equal((await renderedPdf).suggestedFilename(),'Relatorio_AVAC_2.pdf');
  assert.deepEqual(await page.evaluate(()=>window.snapshotPdfProperties),{title:'Relatório AVAC — 2'});
  assert(await openEmail.isVisible());
  console.log('PASS PDF, ligação de e-mail na janela de PC e mensagem .eml com anexo original');
  await desktopReport.close();
  await page.close();
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
