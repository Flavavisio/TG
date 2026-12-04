const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(process.env.TG_PHOTO_APP||'app-principal.js','utf8');
function extract(name){
 const match=new RegExp('        (?:async )?function '+name+'\\(').exec(source);
 if(!match)return '';
 const tail=source.slice(match.index),next=/\n        (?:async )?function /.exec(tail);
 return next?tail.slice(0,next.index):tail;
}
const code=['_osUrlFoto','_osRenderFotos','_osVerFotoAmpliada','_osBlocoFotosHtml','_verOsMostrar'].map(extract).join('\n');
const base='https://storage.example.invalid';
const modern={bucket:'relatorios-especialidade',storagePath:'tenant/os/os/photo.jpg',nome:'Fotografia'};
function setup(photos=[modern],{deny=false}={}){
 const w=new JSDOM('<body><button id="verOsBtnFotos"></button><div id="verOsConteudo">Relatório anterior</div></body>',{url:'https://totalgest.example/',runScripts:'outside-only'}).window;
 const signed=[],legacy=[];
 w.usuarioLogado={id:'tenant',role:'admin'};
 w.dados={servicos:[{id:'os',adminId:'tenant',status:'concluído',fotos:photos}]};
 w.SUPABASE_URL=base;
 w.anexosTG={urlImagem:async url=>{legacy.push(url);return base+'/signed/legacy.jpg';}};
 w.supa={storage:{from:bucket=>({createSignedUrl:async(path,ttl)=>{
  signed.push({bucket,path,ttl});return deny?{error:new Error('Sem acesso')}:{data:{signedUrl:base+'/signed/photo.jpg'}};
 }})}};
 w._osRemoverFoto=()=>{throw Error('Viewing must not remove photographs');};
 w.eval(code);
 return {w,signed,legacy,ready:()=>new Promise(resolve=>setTimeout(resolve,0)),close:()=>w.close()};
}
test('Fotos (1) abre a galeria de uma OS concluída com fotografia privada sem URL direto',async()=>{
 const t=setup();try{
  assert.doesNotThrow(()=>t.w._verOsMostrar('os','fotos'));
  await t.ready();
  const image=t.w.document.querySelector('#verOsConteudo img');
  assert(image);assert.equal(image.src,base+'/signed/photo.jpg');
  assert.doesNotMatch(t.w.document.getElementById('verOsConteudo').textContent,/Relatório anterior|undefined/);
  assert.deepEqual(t.signed,[{bucket:modern.bucket,path:modern.storagePath,ttl:1800}]);
  assert.equal(t.w.dados.servicos[0].status,'concluído');
  assert.equal(t.w.dados.servicos[0].fotos[0].storagePath,modern.storagePath);
 }finally{t.close();}
});
test('clicar na miniatura amplia a fotografia e Escape fecha a ampliação',async()=>{
 const t=setup();try{
  t.w._verOsMostrar('os','fotos');await t.ready();
  t.w.document.querySelector('[aria-label="Ampliar fotografia 1"]').click();
  const dialog=t.w.document.querySelector('[aria-label="Fotografia ampliada"]');
  assert(dialog);assert.equal(dialog.querySelector('img').src,base+'/signed/photo.jpg');
  t.w.document.activeElement.dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(t.w.document.querySelector('[aria-label="Fotografia ampliada"]'),null);
  assert(t.w.document.querySelector('#verOsConteudo img'));
 }finally{t.close();}
});
test('fotografias antigas continuam a usar a resolução privada dos anexos',async()=>{
 const url=base+'/storage/v1/object/public/anexos-privados/tenant/os_fotos/os/old.jpg';
 const t=setup([{url}]);try{
  t.w._verOsMostrar('os','fotos');await t.ready();
  assert.deepEqual(t.legacy,[url]);assert.equal(t.signed.length,0);
  assert.equal(t.w.document.querySelector('#verOsConteudo img').src,base+'/signed/legacy.jpg');
 }finally{t.close();}
});
test('uma fotografia inválida não impede mostrar as restantes',async()=>{
 const t=setup([{},modern]);try{
  t.w._verOsMostrar('os','fotos');await t.ready();
  assert.match(t.w.document.getElementById('verOsConteudo').textContent,/Não foi possível abrir esta fotografia/);
  assert.equal(t.w.document.querySelectorAll('#verOsConteudo img').length,1);
 }finally{t.close();}
});
test('referências de outra empresa, outra OS ou com travessia nunca são assinadas',async()=>{
 for(const path of ['foreign/os/os/photo.jpg','tenant/os/other/photo.jpg','tenant/os/os/../photo.jpg']){
  const t=setup([{...modern,storagePath:path}]);try{
   t.w._verOsMostrar('os','fotos');await t.ready();
   assert.equal(t.signed.length,0);assert.equal(t.w.document.querySelectorAll('#verOsConteudo img').length,0);
  }finally{t.close();}
 }
});
test('sem permissão a galeria mostra erro sem usar um URL público de alternativa',async()=>{
 const t=setup([modern],{deny:true});try{
  t.w._verOsMostrar('os','fotos');await t.ready();
  assert.match(t.w.document.getElementById('verOsConteudo').textContent,/Não foi possível abrir esta fotografia/);
  assert.equal(t.w.document.querySelectorAll('#verOsConteudo img').length,0);
 }finally{t.close();}
});
test('uma mudança de utilizador durante a assinatura não mostra a fotografia',async()=>{
 const t=setup();try{
  let release;
  t.w.supa.storage.from=()=>({createSignedUrl:()=>new Promise(resolve=>{release=resolve;})});
  t.w._verOsMostrar('os','fotos');t.w.usuarioLogado={id:'another',role:'admin'};
  release({data:{signedUrl:base+'/signed/photo.jpg'}});await t.ready();
  assert.equal(t.w.document.querySelectorAll('#verOsConteudo img').length,0);
 }finally{t.close();}
});
