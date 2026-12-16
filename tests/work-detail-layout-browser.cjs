const fs=require('fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync('tests/work-detail-layout.test.cjs','utf8');
// Reutiliza a mesma fixture da bateria DOM sem registar os seus testes neste processo.
const pre=source.slice(0,source.indexOf("\ntest('"));
const {fixture,data,setup,native,nav}=new Function('require',pre+'\nreturn {fixture,data,setup,native,nav};')(require);
const init=setup.toString().replace(/const w=new JSDOM\([^\n]*\).window;/,'const w=window;');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BINARY || undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});try{
for(const [width,height] of [[1440,900],[820,1180],[390,844],[320,640]]){
 const page=await browser.newPage({viewport:{width,height}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+fs.readFileSync('styles.css','utf8')+fs.readFileSync('tg-navigation.css','utf8')+fs.readFileSync('tg-technician.css','utf8')+'</style>'+fixture);
 await page.addScriptTag({content:'var data='+JSON.stringify(data)+';var native='+JSON.stringify(native)+';var nav='+JSON.stringify(nav)+';('+init+')("admin");_abrirObraLongaDetalheReal("w","resumo");'});
 if(width<=600)await page.evaluate(()=>document.body.classList.add('tgt-active'));
 await page.waitForTimeout(300);
 const result=await page.evaluate(()=>{const modal=document.querySelector('#modalGenericoOverlay>.modal'),menu=document.querySelector('.tgn-work-tabs'),content=document.getElementById('verObraConteudo'),r=modal.getBoundingClientRect(),m=menu.getBoundingClientRect(),c=content.getBoundingClientRect(),fields=document.getElementById('modalGenericoCampos'),footer=document.getElementById('modalGenericoAcoes');return{r:[r.x,r.y,r.width,r.height],menu:[m.x,m.y,m.width,m.height],content:[c.x,c.y,c.width,c.height],fieldsScroll:fields.scrollWidth-fields.clientWidth,footer:footer.getBoundingClientRect().bottom,viewport:[innerWidth,innerHeight],buttons:menu.querySelectorAll('button').length}});
 console.log(width,result);
 assert.equal(result.buttons,11);assert(result.r[0]>=-1);assert(result.r[1]>=-1);assert(result.r[0]+result.r[2]<=width+1);assert(result.footer<=height+1);assert(result.fieldsScroll<=1);
 assert(width>1050?result.content[0]>result.menu[0]+result.menu[2]-1:result.content[1]>=result.menu[1]+result.menu[3]-1);
 await page.screenshot({path:'/tmp/tg-work-'+width+'.png'});
 await page.locator('#verObraBtnMateriais').click();assert.equal(await page.locator('#verObraConteudo').textContent(),'Materiais');
 await page.locator('#verObraBtnFinanceiro').click();assert.equal(await page.locator('#verObraConteudo').textContent(),'Financeiro');
 await page.locator('[data-tgn-work-photos]').click();assert(await page.evaluate(()=>calls.includes('fotos:w')));
 await page.locator('#verObraBtnFolhas').click();
 await page.locator('#verObraConteudo button[onclick*="abrirFolhaDetalhe"]').click();
 assert(await page.evaluate(()=>calls.includes('folha:folha1')));assert(!await page.evaluate(()=>calls.includes('finalizar:w')));
 await page.locator('#modalGenericoAcoes button[type="submit"]').click();assert(await page.evaluate(()=>calls.includes('finalizar:w')));
 assert.deepEqual(errors,[]);await page.close();
}
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
