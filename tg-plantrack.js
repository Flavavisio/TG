(async()=>{
'use strict';
const $=id=>document.getElementById(id);
const main=document.querySelector('main');
const say=text=>$('message').textContent=text;
if(!window.supabase)return say('Sem ligação. Verifica a rede e volta a abrir o PlanTrack.');
        const SUPABASE_URL      = 'https://rfniufasivfnrqfntzog.supabase.co';
        const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJmbml1ZmFzaXZmbnJxZm50em9nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE4NzI2MjcsImV4cCI6MjA5NzQ0ODYyN30.1hJ7JBpCKo-Wp93HM5skXVnYk3ghyC7mo0rubbvCXyI';
        const supa = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const db=t=>supa.from(t);
const plans=()=>db('tg_plantrack_plantas');
const points=()=>db('tg_plantrack_pontos');
const opt=(el,rows,name)=>el.replaceChildren(...rows.map(r=>new Option(name(r),r.id)));
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
const date=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'Sem data';
const type=e=>({cctv:'CCTV',intrusao:'Intrusão',controlo_acessos:'Controlo de acessos',incendio:'Incêndio',extintores:'Extintores',avac:'AVAC'})[e.tipo]||e.tipo||'Equipamento';
const name=e=>e.ficha_tecnica?.nome||e.marca||type(e);
let tenant,uid,sites=[],assets=[],pins=[],picked,placing=false,scale=1,locked=false,busy=false;
const floor=()=>$('floor').value;
const site=()=>$('site').value;
const pin=e=>pins.find(p=>p.equipamento_id===e.id);
function block(){
 locked=true;main.hidden=true;$('modal').close();$('image').removeAttribute('src');
 main.replaceChildren();say('PlanTrack indisponível. Confirma a sessão, o perfil e a ativação do extra com o administrador.');
}
async function read(request){
 const {data,error}=await request;
 if(error||locked)throw Error(error?.code==='23505'?'O piso ou marcador já existe. Atualiza antes de continuar.':'Não foi possível concluir a operação. Confirma a ligação e atualiza a página.');
 return data
}
async function all(make){
 const rows=[];
 for(;;){
  const page=await read(make().range(rows.length,rows.length+499));
  rows.push(...page);if(page.length<500)return rows
 }
}
async function permission(){
 const {data}=await supa.auth.getSession();
 if(!data.session||uid&&uid!==data.session.user.id)return false;
 uid=data.session.user.id;
 const role=await read(supa.rpc('tg_papel'));
 if(!['admin','subadmin','encarregado'].includes(role))return false;
 const id=await read(supa.rpc('empresa_do_utilizador_atual'));
 if(!id||tenant&&tenant!==id)return false;
 tenant=id;
 return !!await read(db('tg_plantrack').select('admin_id').eq('admin_id',tenant).maybeSingle())
}
async function run(fn){
 if(locked||busy)return;
 busy=true;main.inert=true;$('upload').inert=true;
 try{await fn()}catch(err){
  if(locked)return;
  if($('modal').open)$('feedback').textContent=err.message;
  else{say(err.message);main.inert=true;main.hidden=true}
 }finally{busy=false;main.inert=false;$('upload').inert=false}
}
function state(e){
 const due=e.due;
 if(!due)return 'none';
 const delta=(Date.parse(due)-Date.parse(new Date().toLocaleDateString('sv-SE')))/86400000;
 if(!Number.isFinite(delta))return 'none';
 return delta<0?'late':delta<=30?'soon':'ok'
}
function render(){
 const q=$('search').value.toLowerCase();
 $('count').textContent=pins.length+' / '+assets.length+' no piso';
 $('pins').replaceChildren();$('list').replaceChildren();
 assets.forEach((e,i)=>{
  const p=pin(e),label=[name(e),type(e),e.numero_serie].filter(Boolean).join(' · ');
  function button(cls){
   const b=document.createElement('button');
   b.className=cls+' '+state(e)+(picked===e?' active':'');
   b.title=label;b.onclick=()=>show(e,cls==='pin');return b
  }
  if(p){
   const b=button('pin');b.textContent=i+1;b.style.left=p.x*100+'%';b.style.top=p.y*100+'%';b.setAttribute('aria-label',label);
   $('pins').append(b)
  }
  if(!label.toLowerCase().includes(q))return;
  const b=button('row');b.innerHTML=(i+1)+' · '+esc(name(e))+'<small>'+esc(type(e))+' · '+esc(e.numero_serie||'Sem série')+' · '+(p?'Na planta':'Por colocar')+'</small>';
  $('list').append(b)
 });
 if(!$('list').childElementCount)$('list').textContent=assets.length?'Sem resultados.':'Sem equipamentos nesta instalação. Regista-os primeiro na Total Gest.'
}
function place(){
 placing=true;say('Toca na planta para posicionar '+name(picked)+'.');
 $('board').scrollIntoView({block:'nearest'});$('move').textContent='Cancelar posição'
}
function show(e,fromPin){
 picked=e;placing=false;render();
 const p=pin(e),detail=$('detail');
 detail.innerHTML='<strong>'+esc(name(e))+'</strong><p>N.º série · '+esc(e.numero_serie||'—')+'<br>Próxima manutenção · '+esc(date(e.due))+'</p>'+
 (floor()?'<button id="move" class="primary">'+(p?'Mover':'Posicionar')+'</button>'+(p?'<button id="unpin" class="danger">Retirar</button>':''):'')+
 '<p>Manutenções</p>'+e.history.map(h=>esc(date(h.data_realizacao))).join(' · ')+
 '<p>Relatórios concluídos</p>'+e.reports.map(r=>'<div>'+esc(r.numero_documento||r.tipo)+' · '+esc(date(r.data))+'</div>').join('')+
 e.issues.map(x=>'<p>FixTrack · '+esc(x.descricao)+'</p>').join('');
 if(!e.history.length)detail.querySelectorAll('p')[1].append(' · Sem registos');
 if(!e.reports.length)detail.querySelectorAll('p')[2].append(' · Sem registos');
 say('Seleciona um equipamento para consultar ou alterar a posição.');
 if($('move'))$('move').onclick=()=>placing?show(e,false):place();
 if(p){
  const photo=document.createElement('div');
  photo.innerHTML='<button id="photo">Fotografia do marcador</button>';
  detail.append(photo);
  $('photo').onclick=()=>run(async()=>{
   const request=q=>q.eq('planta_id',floor()).eq('equipamento_id',e.id);
   const {foto}=await read(request(points().select('foto')).single());
   const img=document.createElement('img');img.alt='Equipamento na instalação';img.style.width='100%';
   photo.replaceChildren(img);img.hidden=!foto;
   if(foto)img.src=foto;
   const remove=document.createElement('button');remove.textContent='Apagar fotografia';remove.hidden=!foto;
   const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';
   input.setAttribute('aria-label','Carregar fotografia do marcador');
   photo.append(input,remove);
   async function savePhoto(data){
    await read(request(points().update({foto:data})).select('x').single());
    if(data)img.src=data;else img.removeAttribute('src');
    img.hidden=remove.hidden=!data;input.value='';say(data?'Fotografia guardada.':'Fotografia removida.')
   }
   input.onchange=()=>run(async()=>{
    if(!input.files.length||(!img.hidden&&!confirm('Substituir a fotografia?')))return;
    try{await savePhoto(await raster(input.files[0],1,true))}
    catch{say('Não foi possível guardar a fotografia. Verifica a ligação e escolhe uma imagem até 20 MB.')}
   });
   remove.onclick=()=>{if(confirm('Apagar esta fotografia?'))run(()=>savePhoto(null))}
  });
  $('unpin').onclick=()=>{if(confirm('Retirar este marcador e a sua fotografia da planta?'))run(async()=>{
   await read(points().delete().eq('planta_id',floor()).eq('equipamento_id',e.id).select('x').single());
   pins=pins.filter(v=>v!==p);reset();render();say('Marcador retirado. O equipamento mantém-se na instalação.')
  })};
  if(!fromPin)$('pins').querySelector('.active')?.scrollIntoView({block:'nearest',inline:'center'})
 }
 if(fromPin||!p)detail.scrollIntoView({block:'nearest'})
}
function reset(){
 picked=null;placing=false;$('detail').replaceChildren()
}
$('image').onclick=ev=>{
 if(!placing||!picked)return;
 const rect=$('image').getBoundingClientRect(),x=(ev.clientX-rect.left)/rect.width,y=(ev.clientY-rect.top)/rect.height;
 run(async()=>{
  const existing=pin(picked);
  const saved=await read((existing?points().update({x,y}).eq('planta_id',floor()).eq('equipamento_id',picked.id):
   points().insert({planta_id:floor(),equipamento_id:picked.id,x,y})).select('planta_id,equipamento_id,x,y').single());
  if(existing)Object.assign(existing,saved);else pins.push(saved);
  show(picked,false);say('Posição guardada.')
 })
};
function zoom(z){
 scale=Math.min(5,Math.max(1,z));$('zoom').textContent=Math.round(scale*100)+'%';
 $('board').style.width=scale*100+'%'
}
$('plus').onclick=()=>zoom(scale+.5);$('minus').onclick=()=>zoom(scale-.5);$('zoom').onclick=()=>zoom(1);
$('search').oninput=render;
async function loadFloor(){
 reset();zoom(1);pins=[];$('image').removeAttribute('src');$('board').hidden=true;
 $('empty').hidden=!!floor();$('remove').hidden=!floor();
 for(const id of ['plus','minus','zoom'])$(id).disabled=!floor();
 if(floor()){
  const [img,rows]=await Promise.all([
   read(plans().select('imagem').eq('id',floor()).single()),
   all(()=>points().select('planta_id,equipamento_id,x,y').eq('planta_id',floor()).order('equipamento_id'))]);
  pins=rows;$('image').src=img.imagem;await $('image').decode();$('board').hidden=false
 }
 $('title').textContent=$('floor').selectedOptions[0]?.text||'Sem planta';
 render();say(site()?'Seleciona um equipamento para consultar a ficha ou posicioná-lo.':'Sem instalações disponíveis.')
}
async function floors(id){
 const list=site()?await all(()=>plans().select('id,piso').eq('local_id',site()).order('piso')):[];
 opt($('floor'),list,r=>r.piso);if(id)$('floor').value=id;
 await loadFloor()
}
async function loadSite(){
 $('search').value='';$('add').disabled=!site();assets=[];say('A carregar a instalação…');
 if(site()){
  const scoped=(table,cols)=>db(table).select(cols).eq('admin_id',tenant).eq('local_id',site()).order('id');
  const [equipment,history,reports]=await Promise.all([
   all(()=>scoped('equipamentos','id,cliente_id,tipo,marca,numero_serie,ficha_tecnica')),
   all(()=>scoped('registos_manutencao','id,equipamento_id,data_realizacao,proxima_data')),
   all(()=>scoped('relatorios_especialidade','id,numero_documento,data,tipo,eq:campos->>equipamentoId').eq('cliente_id',$('client').value).is('rascunho',false))]);
  const issues=[],ids=reports.filter(r=>r.eq).map(r=>r.id);
  for(let i=0;i<ids.length;i+=60)issues.push(...await all(()=>db('tg_fixtrack_items').select('report_id,descricao').eq('admin_id',tenant).in('report_id',ids.slice(i,i+60)).neq('estado','resolvida').order('report_id').order('item')));
  assets=equipment.filter(e=>!e.cliente_id||e.cliente_id===$('client').value);
  for(const e of assets){
   e.history=history.filter(h=>h.equipamento_id===e.id).sort((a,b)=>String(b.data_realizacao).localeCompare(a.data_realizacao));
   e.due=e.history[0]?.proxima_data||e.ficha_tecnica?.manutencao?.proximaData;
   e.reports=reports.filter(r=>r.eq===e.id);
   e.issues=issues.filter(x=>e.reports.some(r=>r.id===x.report_id))
  }
 }
 await floors()
}
async function loadClient(){
 opt($('site'),sites.filter(l=>l.cliente_id===$('client').value),l=>l.nome);
 await loadSite()
}
$('site').onchange=()=>run(loadSite);$('client').onchange=()=>run(loadClient);$('floor').onchange=()=>run(loadFloor);
$('remove').onclick=()=>{
 if(confirm('Eliminar esta planta e todos os marcadores do piso? Os equipamentos serão mantidos.'))run(async()=>{
  await read(plans().delete().eq('id',floor()).select('id').single());await floors()
 })
};
async function raster(file,page,photo=false){
 if(!file||file.size>20*1024*1024)throw Error('Escolhe um ficheiro até 20 MB.');
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 function fit(w,h){
  const ratio=photo?Math.min(1,1100/Math.max(w,h)):3000/Math.max(w,h);
  canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);return ratio
 }
 if(!photo&&file.type==='application/pdf'){
  const pdf=await import('./vendor/pdfjs-5.4.624/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs-5.4.624/pdf.worker.min.mjs',location.href).href;
  const task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false});
  try{
   const doc=await task.promise;
   if(page>doc.numPages)throw Error('O PDF tem '+doc.numPages+' página(s).');
   const sheet=await doc.getPage(page),v=sheet.getViewport({scale:1});
   await sheet.render({canvasContext:ctx,viewport:sheet.getViewport({scale:fit(v.width,v.height)})}).promise
  }finally{await task.destroy()}
 }else{
  if(!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error('Utiliza PNG, JPEG, WebP ou PDF.');
  const bitmap=await createImageBitmap(file);
  fit(bitmap.width,bitmap.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close()
 }
 for(const quality of [.91,.78,.62]){
  const data=canvas.toDataURL('image/jpeg',quality);
  if(data.startsWith('data:image/jpeg;')&&data.length<=(photo?1000000:4000000))return data
 }
 throw Error('A imagem é demasiado grande. Reduz a resolução e tenta novamente.')
}
$('add').onclick=()=>{
 $('upload').reset();$('pageField').hidden=true;$('feedback').textContent='';$('modal').showModal()
};
$('file').onchange=()=>{
 $('page').value=1;$('pageField').hidden=$('file').files[0]?.type!=='application/pdf'
};
$('cancel').onclick=()=>$('modal').close();
$('modal').oncancel=e=>{if(busy)e.preventDefault()};
$('upload').onsubmit=event=>{
 event.preventDefault();
 run(async()=>{
  const piso=$('name').value.trim();if(!piso)throw Error('Preenche o nome do piso.');
  $('feedback').textContent='A preparar a planta…';
  let imagem;
  try{imagem=await raster($('file').files[0],Number($('page').value))}
  catch(error){throw Error(error.message.startsWith('O PDF')?error.message:'Confirma o formato e o tamanho do ficheiro. Usa uma imagem ou PDF sem palavra-passe até 20 MB.')}
  if(locked)return;
  const saved=await read(plans().insert({admin_id:tenant,local_id:site(),piso,imagem}).select('id').single());
  $('modal').close();$('upload').reset();await floors(saved.id)
 })
};
async function check(){
 if(!locked&&!await permission().catch(()=>false))block()
}
await check();if(locked)return;
supa.auth.onAuthStateChange((event,session)=>{if(!session||session.user.id!==uid)block()});
setInterval(check,45000);
window.addEventListener('focus',check);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
await run(async()=>{
 const [clients,locations]=await Promise.all([
  all(()=>db('clientes').select('id,nome').eq('admin_id',tenant).order('nome').order('id')),
  all(()=>db('locais').select('id,nome,cliente_id').eq('admin_id',tenant).order('nome').order('id'))]);
 sites=locations;
 const linked=new Set(sites.map(l=>l.cliente_id));
 opt($('client'),clients.filter(c=>linked.has(c.id)),c=>c.nome);
 await loadClient();main.hidden=false
})
})();
