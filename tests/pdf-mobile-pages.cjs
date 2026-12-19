const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const source = fs.readFileSync('app-principal.js','utf8');
const start = source.indexOf('        function _tgEhTelemovel(');
const end = source.indexOf('\n        }',source.indexOf('        function _tgMostrarPdfNoTelemovel('));
assert(start >= 0 && end > start);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BINARY,args:['--no-sandbox']});
 try {
  for(const [ua,width,height] of [['Macintosh',1024,768],['iPhone',375,812]]) {
   const page=await browser.newPage({viewport:{width,height},hasTouch:true,userAgent:'Mozilla/5.0 ('+ua+') AppleWebKit/605.1.15'});
   page.setDefaultTimeout(5000);
   await page.setContent('<main>Obras</main>');
   await page.addScriptTag({path:'vendor/pdf-lib-1.17.1.min.js'});
   await page.addScriptTag({content:'const escapeHtmlSimples=String;\n'+source.slice(start,end+10)});
   await page.evaluate(async()=>{
    Object.defineProperty(navigator,'maxTouchPoints',{value:5});
    const pdf=await PDFLib.PDFDocument.create();
    for(const [i,label] of ['Resumo','Picagens','Produtos','Custos'].entries()){
     const sheet=pdf.addPage([590+i,842]);
     sheet.drawText(label);
    }
    const original=new Blob([await pdf.save()],{type:'application/pdf'});
    window.originalSize=original.size;
    navigator.canShare=()=>true;
    navigator.share=async ({files})=>{window.shared=await files[0].arrayBuffer()};
    _tgGuardarPdf({output:()=>original,getNumberOfPages:()=>4},'obra.pdf');
   });
   const click=key=>page.locator('[data-acao="'+key+'"]').click();
   async function verify(n){
    await page.getByText('Página '+n+' de 4',{exact:true}).waitFor();
    const result=await page.evaluate(async()=>{
     const frame=document.querySelector('#tgPdfViewer iframe');
     const pdf=await PDFLib.PDFDocument.load(await (await fetch(frame.src)).arrayBuffer());
     return [pdf.getPageCount(),pdf.getPage(0).getWidth(),document.body.scrollWidth<=innerWidth];
    });
    assert.deepEqual(result,[1,589+n,true]);
   }
   await verify(1);
   assert(await page.locator('[data-acao="anterior"]').isDisabled());
   for(const n of [2,3,4]){await click('seguinte');await verify(n)}
   assert(await page.locator('[data-acao="seguinte"]').isDisabled());
   await click('anterior');await verify(3);
   await click('partilhar');
   await page.waitForFunction(()=>window.shared);
   assert.equal(await page.evaluate(async()=> (await PDFLib.PDFDocument.load(shared)).getPageCount()),4);
   const download=page.waitForEvent('download');
   await click('descarregar');
   const file=await download;
   assert.equal(file.suggestedFilename(),'obra.pdf');
   assert.equal(fs.statSync(await file.path()).size,await page.evaluate(()=>originalSize));
   await click('voltar');
   assert.equal(await page.locator('#tgPdfViewer').count(),0);
   console.log('PASS',ua,width,'4 pages, navigation, full share and download');
   await page.close();
  }
 } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
