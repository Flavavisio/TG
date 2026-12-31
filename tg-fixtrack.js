(()=>{
'use strict';
const access=window.TGFixAccess,tenant=()=>usuarioLogado.adminId||usuarioLogado.id;
const identity=()=>JSON.stringify([tenant(),usuarioLogado.id,usuarioLogado.role]);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const clean=x=>String(x||'').replace(/\s+/g,' ').trim();
const types=['REX','RBI','RCP','RCCTV','RIN','RSI','RCM','RIE'];
function extract(type,html){
 if(!types.includes(type)||!html)return;
 const root=document.createElement('template');
 root.innerHTML=html;
 const results=[];
 const tables=[...root.content.querySelectorAll('table')];
 for(const el of root.content.querySelectorAll('input[type=radio][checked],select')){
  const option=el.querySelector('option[selected]');
  const result=clean(option?.value||el.value).toUpperCase();
  const row=el.closest('tr'),cell=el.closest('td'),table=el.closest('table');
  if(!row||!cell||!table)continue;
  const desc=clean((row.querySelector('.desc,.sublabel,.label')||row.cells[0])?.textContent);
  const radio=el.type==='radio';
  if(!['NOK','NÃO OK','NÃO CONFORME','NC'].includes(result)&&
     !(result==='X'&&!radio&&['REX','RBI','RCP'].includes(type))&&
     !(type==='RIE'&&result==='N'&&/localização adequada/i.test(desc)))continue;
  const header=table.rows[0]?.cells[cell.cellIndex];
  const unit=radio?clean(row.querySelector('.code')?.textContent):
   clean(header?.querySelector('input')?.value)|| (el.hasAttribute('data-i')?String(Number(el.dataset.i)+1):String(cell.cellIndex));
  const obs=clean(row.querySelector('.obs-input')?.value);
  const label=[unit&&((radio?'Ponto ':'Unidade ')+unit),desc,obs].filter(Boolean).join(' · ');
  results.push({item:'auto-'+tables.indexOf(table)+'-'+row.rowIndex+'-'+cell.cellIndex,descricao:(label||'Não conformidade').slice(0,600)})
 }
 return results
}
const states={aberta:'Aberta',proposta:'Proposta',correcao:'Em correção',validar:'A validar',resolvida:'Resolvida'};
const priorities={avaliar:'Por avaliar',critica:'Crítica',moderada:'Moderada',baixa:'Baixa'};
const view=document.createElement('dialog');view.id='tg-fixtrack';view.setAttribute('aria-label','FixTrack');document.body.append(view);
let user,serial=0,reports=[],items=[],filter='pendentes',query='',pending,loading=false;
const valid=()=>access?.allowed()&&user===identity();
const scoped=k=>(dados[k]||[]).filter(x=>x.adminId===tenant()&&!x.apagadoSuperAdmin);
const report=id=>reports.find(r=>r.id===id);
const client=r=>scoped('clientes').find(c=>c.id===r.clienteId);
const label=r=>[client(r)?.nome||'Cliente indisponível',r.numeroDocumento||r.tipo,r.campos?.equipamentoNome,r.data].filter(Boolean).join(' · ');
const button=(key,title,i='')=>'<button type="button" data-fix="'+key+'" data-i="'+i+'">'+esc(title)+'</button>';
const options=(obj,k)=>Object.entries(obj).map(([v,t])=>'<option value="'+v+'" '+(v===k?'selected':'')+'>'+esc(t)+'</option>').join('');
const manager=()=>valid()&&['admin','subadmin'].includes(usuarioLogado.role);
const table=()=>supa.from('tg_fixtrack_items');
const groups=[['pendentes','Pendentes',r=>r.estado!=='resolvida'],['criticas','Críticas',r=>r.prioridade==='critica'&&r.estado!=='resolvida'],['atraso','Em atraso',r=>r.prazo&&r.prazo<getDataHoje()&&r.estado!=='resolvida'],['validar','A validar',r=>r.estado==='validar'],['resolvidas','Resolvidas',r=>r.estado==='resolvida'],['todas','Todas',()=>true]];
function clear(){serial++;user=null;reports=[];items=[];loading=false;pending=null;view.close();view.replaceChildren()}
function merge(r,entries){
 for(const f of entries){
  if(!f?.descricao||!/^auto-\d+-\d+-\d+$/.test(f.item)||items.some(x=>x.report_id===r.id&&x.item===f.item))continue;
  items.push({admin_id:tenant(),report_id:r.id,item:f.item,descricao:f.descricao,prioridade:'avaliar',estado:'aberta',nota:''})
 }
}
function draw(){
 if(!valid())return clear();
 const list=items.filter(x=>[label(report(x.report_id)),x.descricao,x.nota].join(' ').toLowerCase().includes(query.toLowerCase()));
 view.querySelector('nav').innerHTML=groups.map(([k,t,fn])=>'<button type="button" data-fix="filter" data-i="'+k+'" aria-pressed="'+(filter===k)+'">'+t+'<strong>'+list.filter(fn).length+'</strong></button>').join('');
 const rows=list.filter(groups.find(g=>g[0]===filter)[2]).sort((a,b)=>Number(b.prioridade==='critica')-Number(a.prioridade==='critica')||(a.prazo||'z').localeCompare(b.prazo||'z'));
 view.querySelector('section').innerHTML=rows.map(x=>{
  const r=report(x.report_id),i=items.indexOf(x);
  return '<article><div><span class="fx-'+x.prioridade+'">'+priorities[x.prioridade]+'</span> · '+states[x.estado]+(x.prazo?' · '+esc(x.prazo.split('-').reverse().join('/')):'')+'<h3>'+esc(x.descricao)+'</h3><small>'+esc(label(r))+'</small></div><div>'+button('report','Relatório',i)+button('edit','Acompanhar',i)+'</div></article>'
 }).join('')||'<p>Sem registos para estes filtros.</p>'
}
function dashboard(){
 view.innerHTML='<header><div><h2>FixTrack</h2>Não conformidades</div>'+button('close','Fechar')+'</header><nav></nav><div class="fx-bar"><input type="search" placeholder="Cliente, relatório ou anomalia" aria-label="Pesquisar" value="'+esc(query)+'">'+button('add','Registar anomalia')+button('scan','Analisar relatório')+button('reload','Atualizar')+'</div><section></section>';
 view.querySelector('input').oninput=e=>{query=e.target.value;draw()};draw()
}
async function load(){
 const ticket=++serial;
 view.innerHTML='<p>A consultar os relatórios concluídos…</p>'+button('close','Fechar');
 try{
  const saved=[];
  for(let offset=0;;offset+=500){
   const {data,error}=await table().select('*').eq('admin_id',tenant()).order('report_id').order('item').range(offset,offset+499);
   if(ticket!==serial||!valid())return;
   if(error||!data)throw Error();
   saved.push(...data);if(data.length<500)break
  }
  reports=scoped('relatoriosEspecialidade').filter(r=>!r.rascunho).sort((a,b)=>String(b.data).localeCompare(String(a.data)));
  const ids=new Set(reports.map(r=>r.id));items=saved.filter(x=>ids.has(x.report_id));
  for(const r of reports)if(Array.isArray(r.campos?.fixTrack))merge(r,r.campos.fixTrack);
  dashboard()
 }catch{if(ticket===serial)view.innerHTML='<p>Não foi possível carregar as anomalias.</p>'+button('reload','Tentar novamente')+button('close','Fechar')}
}
function picker(scan){
 const available=reports.filter(r=>!scan||types.includes(r.tipo));
 if(!available.length)return alert('Não há relatórios concluídos disponíveis para esta ação.');
 view.querySelector('section').innerHTML='<form><h3>'+ (scan?'Analisar respostas de um relatório anterior':'Registar anomalia')+'</h3><label>Relatório concluído<select name="report">'+available.map((r,i)=>'<option value="'+i+'">'+esc(label(r))+'</option>').join('')+'</select></label>'+button('cancel','Voltar')+'<button>Continuar</button></form>';
 const form=view.querySelector('form');
 form.onsubmit=async e=>{
  e.preventDefault();if(!valid()||loading)return;
  const r=available[Number(form.elements.report.value)];
  if(!scan)return editor({admin_id:tenant(),report_id:r.id,item:'manual-'+gerarId(),estado:'aberta',prioridade:'avaliar'},true);
  const ticket=serial;loading=true;
  try{
   let html=r.campos?.htmlSnapshot;
   if(!html&&r.campos?.htmlSnapshotPath){
    const url=await _obterUrlStorage(r.campos.htmlSnapshotPath);
    if(!url)throw Error();
    const response=await fetch(url);if(!response.ok)throw Error();html=await response.text()
   }
   if(!html)throw Error();
   if(ticket!==serial||!valid()||!form.isConnected)return;
   const entries=extract(r.tipo,html)||[];
   merge(r,entries);query=r.numeroDocumento||'';filter='todas';dashboard();
   alert(entries.length?'Foram detetadas '+entries.length+' respostas. Guarda o acompanhamento de cada uma para a manter na lista.':'Sem respostas negativas reconhecidas. Confirma o relatório e regista manualmente as restantes anomalias.')
  }catch{if(ticket===serial)alert('Não foi possível ler o relatório. Podes registar a anomalia manualmente.')}
  finally{if(ticket===serial)loading=false}
 }
}
function editor(x,fresh=false){
 const r=report(x.report_id),open=!fresh&&x.estado!=='resolvida'&&client(r);
 view.querySelector('section').innerHTML='<form><h3>'+esc(label(r))+'</h3><label>Anomalia<textarea required maxlength="600" name="description" '+(fresh?'':'readonly')+'>'+esc(x.descricao)+'</textarea></label><div class="fx-fields"><label>Prioridade<select name="priority">'+options(priorities,x.prioridade)+'</select></label><label>Estado<select name="status">'+options(states,x.estado)+'</select></label><label>Prazo<input type="date" name="due" value="'+esc(x.prazo)+'"></label></div><label>Notas e confirmação da correção<textarea maxlength="1500" name="note">'+esc(x.nota)+'</textarea></label>'+button('cancel','Voltar')+'<button>Guardar</button>'+(open?button('os','Preparar OS')+(manager()&&window.TGModules?.allowed('crm')?button('crm','Preparar proposta'):''):'')+'<p role="status"></p></form>';
 const form=view.querySelector('form');
 form.onsubmit=async e=>{
  e.preventDefault();if(!valid()||loading)return;
  const data=new FormData(form),nota=data.get('note').trim(),estado=data.get('status'),descricao=data.get('description').trim();
  if(!descricao||estado==='resolvida'&&!nota)return alert('Preenche a anomalia e indica como foi confirmada a resolução.');
  const fields={prioridade:data.get('priority'),estado,prazo:data.get('due')||null,nota,revisao:(x.revisao||0)+1};
  const ticket=serial;loading=true;form.querySelector('p').textContent='A guardar…';
  try{
   const request=x.revisao?table().update(fields).eq('admin_id',tenant()).eq('report_id',r.id).eq('item',x.item).eq('revisao',x.revisao):
    table().insert({admin_id:tenant(),report_id:r.id,item:x.item,descricao,...fields});
   const result=await request.select('*').single();
   if(ticket!==serial||!valid())return;
   if(result.error||!result.data)throw Error();
   if(fresh)items.push(result.data);else Object.assign(x,result.data);
   filter=estado==='resolvida'?'resolvidas':'pendentes';query='';dashboard()
  }catch{form.querySelector('p').textContent='Não foi possível confirmar a gravação. Verifica a ligação ou atualiza a lista se outra pessoa alterou o registo.'}
  finally{if(ticket===serial)loading=false}
 };
 form.onclick=e=>{
  const a=e.target.closest('button')?.dataset.fix;
  if(!['os','crm'].includes(a)||!valid()||loading)return;
  if(!x.revisao||form.elements.note.value!==x.nota||form.elements.status.value!==x.estado||form.elements.priority.value!==x.prioridade||form.elements.due.value!==(x.prazo||''))return alert('Guarda o acompanhamento antes de continuar.');
  const title='Correção · '+(r.numeroDocumento||r.tipo);
  if(a==='crm'&&manager()&&window.TGModules?.allowed('crm')){
   const frame=document.querySelector('#secao-crm iframe');
   if(frame?.contentDocument?.getElementById('propostaEditor')?.style.display==='block'||frame?.contentWindow?._tgModuleUnsynced||frame?.contentDocument?.querySelector('.modal-overlay.open'))return alert('Conclui primeiro a edição em curso no CRM.');
   pending={user,expires:Date.now()+60000,data:{client:r.clienteId,title,detail:x.descricao,amount:0,period:'Correção a orçamentar'}};
   view.close();window.TGModules.open('crm');
   if(pending)pending.frame=document.querySelector('#secao-crm iframe')?.contentWindow
  }else if(a==='os'){
   const c=client(r);if(!c)return;
   if(r.localId&&!scoped('locais').some(l=>l.id===r.localId&&l.clienteId===c.id))return alert('Confirma a instalação do relatório antes de criar a OS.');
   view.close();abrirModal('servico',null);
   const get=id=>document.getElementById('s_'+id);
   if(!get('cliente')||!get('cliente_busca'))return;
   get('cliente').value=c.id;get('cliente_busca').value=_clienteLabel(c);
   get('cliente_busca').dataset.selecionadoLabel=get('cliente_busca').value;
   _osPreencherMorada();
   if(r.localId){get('local').value=r.localId;_osPreencherMoradaDoLocal(r.localId)}
   get('descricao').value=title+' · '+x.descricao
  }
 }
}
function takeProposal(source,id){
 if(!pending||pending.frame!==source||pending.expires<Date.now()||!manager()||tenant()!==id||!window.TGModules?.authorizeFrame('crm',source))return null;
 const result=pending.data;pending=null;return result
}
view.addEventListener('click',e=>{
 const b=e.target.closest('[data-fix]');if(!b)return;
 const {fix:a,i}=b.dataset;
 if(!valid()||a==='close')return clear();
 if(loading)return;
 if(a==='reload')return load();
 if(a==='filter'){filter=i;draw()}
 if(a==='cancel')dashboard();
 if(a==='add'||a==='scan')picker(a==='scan');
 if(a==='edit')editor(items[i]);
 if(a==='report'){const id=items[i].report_id;clear();_verRelatorioEspecialidadeSnapshot(id,false)}
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-fixtrack]');
 if(!b){if(e.target.closest('#tgSidebar button,#tgSidebar a')&&!e.target.closest('#tgSidebarToggle,[data-grupo-btn]'))clear();return}
 if(!access?.allowed())return;
 const ticket=++serial,who=identity();
 if(b.closest('#tgSidebarNav'))_fecharSidebarMobile();
 if(!await access.refresh(true)||serial!==ticket||!access.allowed()||identity()!==who)return;
 user=who;filter='pendentes';query='';view.show();view.scrollTop=0;load()
},true);
document.addEventListener('keydown',e=>{if(view.open&&e.key==='Escape')clear()});
function validate(){if(!access?.allowed()||user&&user!==identity())clear()}
document.addEventListener('tg:fixtrack-access',validate);
document.addEventListener('tg:interface-updated',validate);
window.TGFixTrack={extract,takeProposal}
})();
