/* Renovações de contratos de manutenção. As datas de visita não determinam a faturação. */
(()=>{
'use strict';
const access=window.TGRenewAccess;
const tenant=()=>usuarioLogado.adminId||usuarioLogado.id;
const identity=()=>JSON.stringify([tenant(),usuarioLogado.id,usuarioLogado.role]);
const manage=()=>access.allowed()&&['admin','subadmin'].includes(usuarioLogado.role)&&moduloContratosAtivo(adminAtual());
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';');
const euro=v=>v==null?'Sem valor':v.toLocaleString('pt-PT',{style:'currency',currency:'EUR'});
const date=s=>s?s.split('-').reverse().join('/'):'Sem validade';
const months={mensal:1,trimestral:3,semestral:6,anual:12};
const period=k=>({mensal:'Mensal',trimestral:'Trimestral',semestral:'Semestral',anual:'Anual',pontual:'Pagamento único'})[k]||'Período por definir';
const billing=c=>c.gestaoManutencao?.comercial?.faturacao||'indefinido';
const value=c=>c.valor!=null&&c.valor!==''&&Number.isFinite(+c.valor)?+c.valor:null;
const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const days=(a,b)=>valid(a)?(Date.parse(a)-Date.parse(b))/86400000:null;
function revision(c,amount,end,cycle){
 if(!c||!manage()||c.adminId!==tenant())return;
 const prev=value(c),expiry=c.validadeContrato||'';
 if(prev===amount&&expiry===end&&billing(c)===cycle)return;
 const history=c.gestaoManutencao?.revisoes;
 return [...(Array.isArray(history)?history:[]),{date:getDataHoje(),prev,amount,expiry,end,cycle,prior:billing(c)}]
}
function collect(){
 if(!access?.allowed())return [];
 const scoped=k=>(dados[k]||[]).filter(x=>x.adminId===tenant()&&!x.apagadoSuperAdmin);
 const clients=new Map(scoped('clientes').map(c=>[c.id,c.nome]));
 const sites=scoped('locais'),today=getDataHoje();
 return scoped('contratos').map(c=>{
  const label=clients.get(c.clienteId)||'Cliente indisponível';
  const site=sites.filter(l=>l.clienteId===c.clienteId&&(l.id===c.localId||c.locaisIds?.includes(l.id))).map(l=>l.nome).join(', ');
  const d=days(c.validadeContrato,today),amount=value(c),cycle=billing(c);
  const monthly=amount!=null&&Object.hasOwn(months,cycle)?amount/months[cycle]:null;
  return {c,label,site,d,amount,cycle,monthly,hasClient:clients.has(c.clienteId)};
 }).sort((a,b)=>(a.d??Infinity)-(b.d??Infinity))
}
const view=document.createElement('dialog');
view.id='tg-renewtrack';view.setAttribute('aria-label','RenewTrack');document.body.append(view);
let user,filter='all',month,day='',query='',rows=[],pending,serial=0;
const active=()=>access?.allowed()&&user===identity();
const groups=[['all','Todos',()=>true],['expired','Expirados',d=>d!=null&&d<0],['30','Hoje a 30 dias',d=>d!=null&&d>=0&&d<=30],['60','31 a 60 dias',d=>d>30&&d<=60],['90','61 a 90 dias',d=>d>60&&d<=90],['none','Sem validade',d=>d==null]];
const fmt=new Intl.DateTimeFormat('pt-PT',{month:'long',year:'numeric',timeZone:'UTC'});
const norm=x=>x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const btn=(a,t,i='')=>'<button type="button" data-action-rt="'+a+'" data-idx="'+i+'">'+esc(t)+'</button>';
function calendar(list){
 const start=new Date(month+'-01T00:00:00Z'),last=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();
 let grid='<b>Seg</b><b>Ter</b><b>Qua</b><b>Qui</b><b>Sex</b><b>Sáb</b><b>Dom</b>';
 grid+='<span></span>'.repeat((start.getUTCDay()+6)%7);
 for(let i=1;i<=last;i++){
  const iso=month+'-'+String(i).padStart(2,'0'),n=list.filter(r=>r.c.validadeContrato===iso).length;
  grid+='<button type="button" data-day="'+iso+'" '+(n?'':'disabled')+' aria-pressed="'+(day===iso)+'" aria-label="'+date(iso)+' · '+n+' contratos">'+i+(n?'<em>'+n+'</em>':'')+'</button>'
 }
 return '<div class="rt-month">'+btn('back','‹')+'<strong>'+fmt.format(start)+'</strong>'+btn('next','›')+'</div><div class="rt-grid">'+grid+'</div>'+btn('month','Ver mês completo')
}
function render(){
 if(!active())return clear();
 rows=collect();
 view.innerHTML='<header><i class="fas fa-calendar-check" aria-hidden="true"></i><div><h2>RenewTrack</h2>Renovações de contratos de manutenção</div>'+btn('close','Fechar')+'</header><input type="search" aria-label="Pesquisar contratos" placeholder="Cliente, instalação ou número de contrato" value="'+esc(query)+'"><nav></nav><div class="rt-body"><aside></aside><section></section></div>';
 view.querySelector('input').oninput=e=>{query=e.target.value;draw()};
 draw()
}
function draw(){
 if(!active())return clear();
 const manager=manage(),list=rows.filter(({c,label,site})=>norm([label,site,c.numero].join(' ')).includes(norm(query.trim())));
 view.querySelector('nav').innerHTML=groups.map(([key,title,fn])=>'<button type="button" data-group="'+key+'" aria-pressed="'+(key===filter)+'">'+title+'<strong>'+list.filter(x=>fn(x.d)).length+'</strong></button>').join('');
 const group=groups.find(g=>g[0]===filter);
 const visible=list.filter(r=>group?group[2](r.d):r.d!=null&&r.c.validadeContrato.startsWith(day||month));
 const priced=visible.filter(r=>r.monthly!=null&&r.d!=null&&r.d>=0&&(!r.c.dataInicio||r.c.dataInicio<=getDataHoje()));
 const total=priced.reduce((t,r)=>t+r.monthly,0);
 view.querySelector('aside').innerHTML=calendar(list)+(manager?'<div class="rt-money">Receita mensal equivalente<strong>'+euro(total)+'</strong>'+priced.length+' de '+visible.length+' contratos da lista em vigor com faturação recorrente definida.</div>':'');
 const title=group?group[1]:day?date(day):fmt.format(new Date(month+'-01'));
 view.querySelector('section').innerHTML='<div class="rt-heading"><h3>'+esc(title)+' · '+visible.length+'</h3>'+btn('reset','Limpar filtros')+'</div>'+visible.map(r=>{
  const {c,label,site,d,amount,cycle}=r,i=rows.indexOf(r);
  const status=d==null?'Sem validade':d<0?'Expirado':d===0?'Termina hoje':d===1?'Falta 1 dia':'Faltam '+d+' dias';
  const history=Array.isArray(c.gestaoManutencao?.revisoes)?c.gestaoManutencao.revisoes:[];
  return '<article><div><strong>'+esc(label)+'</strong><p>'+esc([c.numero,site].filter(Boolean).join(' · '))+'</p></div><div><span class="'+(d==null?'':d<0?'rt-red':d<=30?'rt-gold':'rt-green')+'">'+status+'</span><p>'+esc(d==null?'':date(c.validadeContrato))+'</p></div>'+
  (manager?'<div><strong>'+euro(amount)+'</strong><p>'+esc(period(cycle))+'</p></div><div class="rt-actions">'+btn('edit','Contrato',i)+(r.hasClient?btn('proposal','Propor renovação',i):'')+'</div><details><summary>Histórico de alterações ('+history.length+')</summary>'+
   (history.length?history.slice().reverse().map(h=>'<p>'+esc(date(h.date)+' · '+euro(h.prev)+' ('+period(h.prior)+') → '+euro(h.amount)+' ('+period(h.cycle)+') · '+date(h.expiry)+' → '+date(h.end))+'</p>').join(''):'<p>Sem alterações registadas desde a ativação.</p>')+'</details>':'')+'</article>'
 }).join('')+(visible.length?'':'<p>Sem contratos para estes filtros.</p>')
}
function proposal(r){
 const {c,amount,cycle,label}=r;
 const crm=window.TGModules?.allowed('crm');
 view.querySelector('section').innerHTML='<form><h3>Proposta de renovação · '+esc(c.numero)+'</h3><p>'+esc(label)+' · '+euro(amount)+' · '+esc(period(cycle))+'</p><label>Novo valor por período, sem IVA (€)<input required type="number" step="0.01" min="0" name="amount" value="'+(amount??'')+'"></label><label>Faturação<select name="cycle">'+[...Object.keys(months),'pontual'].map(k=>'<option value="'+k+'" '+(k===cycle?'selected':'')+'>'+period(k)+'</option>').join('')+'<option value="" '+(Object.hasOwn(months,cycle)||cycle==='pontual'?'':'selected')+'>Escolher período</option></select></label><label>Nova validade<input type="date" name="end" required min="'+getDataHoje()+'"></label><p>Revê o valor e a validade. O contrato mantém-se até confirmares a edição na ficha.</p><div class="rt-actions">'+btn('cancel','Voltar')+'<button type="submit">Preparar texto</button>'+(crm?'<button type="submit" value="crm">Criar rascunho no CRM</button>':'')+'</div><textarea hidden readonly aria-label="Texto da proposta"></textarea></form>';
 const form=view.querySelector('form');form.elements.cycle.required=true;
 form.oninput=()=>{form.querySelector('textarea').hidden=true};
 form.onsubmit=e=>{
  e.preventDefault();
  if(!active()||!manage())return clear();
  const data=new FormData(form),end=data.get('end'),price=Number(data.get('amount')),unit=period(data.get('cycle'));
  if(r.d!=null&&end<=c.validadeContrato)return alert('A nova validade deve ser posterior à atual.');
  const title='Renovação do contrato '+c.numero,detail='Propomos a renovação do contrato de manutenção até '+date(end)+', pelo valor de '+euro(price)+' sem IVA ('+unit+').';
  const area=form.querySelector('textarea');area.value=title+'\n\n'+label+'\n'+detail;area.hidden=false;area.select();
  if(e.submitter?.value!=='crm'||!window.TGModules?.allowed('crm'))return;
  const frame=document.querySelector('#secao-crm iframe');
  if(frame?.contentDocument?.getElementById('propostaEditor')?.style.display==='block'||frame?.contentWindow?._tgModuleUnsynced||frame?.contentDocument?.querySelector('.modal-overlay.open'))return alert('Conclui primeiro a edição em curso no CRM.');
  pending={user,expires:Date.now()+60000,data:{client:c.clienteId,title,detail,amount:price,period:unit}};
  view.close();window.TGModules.open('crm');
  if(pending)pending.frame=document.querySelector('#secao-crm iframe')?.contentWindow
 }
}
function takeProposal(source,id){
 if(!pending||pending.frame!==source||pending.expires<Date.now()||!manage()||pending.user!==identity()||tenant()!==id||!window.TGModules?.authorizeFrame('crm',source))return null;
 const result=pending.data;pending=null;return result
}
function clear(){serial++;view.close();view.replaceChildren();rows=[];user=null;pending=null}
view.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||b.type==='submit')return;
 if(!active())return clear();
 const {group,day:iso,actionRt:a,idx}=b.dataset;
 if(a==='close')return clear();
 if(group){filter=group;day=''}
 if(iso){day=iso;filter='month'}
 if(['next','back','month'].includes(a)){
  const dt=new Date(month+'-01');dt.setUTCMonth(dt.getUTCMonth()+(a==='next'?1:a==='back'?-1:0));
  month=dt.toISOString().slice(0,7);day='';filter='month'
 }
 if(a==='reset'){query='';filter='all';day='';month=getDataHoje().slice(0,7);return render()}
 if(a==='edit'||a==='proposal'){
  if(!manage())return;
  const r=collect().find(x=>x.c.id===rows[idx]?.c.id);if(!r)return render();
  if(a==='proposal'&&r.hasClient)return proposal(r);
  clear();return abrirModalContrato(r.c.id)
 }
 draw()
});
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-renewtrack]');
 if(!button){
  if(e.target.closest('#tgSidebar button, #tgSidebar a')&&!e.target.closest('#tgSidebarToggle,[data-grupo-btn]'))clear();
  return
 }
 if(!access?.allowed())return;
 const ticket=++serial,who=identity();
 if(button.closest('#tgSidebarNav'))_fecharSidebarMobile();
 if(!await access.refresh(true)||ticket!==serial||!access.allowed()||identity()!==who)return;
 user=who;query='';filter='all';day='';month=getDataHoje().slice(0,7);render();view.show();view.scrollTop=0
},true);
document.addEventListener('keydown',e=>{if(view.open&&e.key==='Escape')clear()});
function validate(){if(!access?.allowed()||user&&user!==identity())clear()}
document.addEventListener('tg:renewtrack-access',validate);
document.addEventListener('tg:interface-updated',validate);
window.TGRenewTrack={collect,revision,takeProposal}
})();
