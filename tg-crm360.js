const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
const today=(d=new Date())=>d.toLocaleDateString('sv-SE');
const money=n=>n.toLocaleString('pt-PT',{style:'currency',currency:'EUR',maximumFractionDigits:2});
const scoped=k=>(dados[k]||[]).filter(r=>r.adminId===_tenantId());
const manager=()=>['admin','subadmin'].includes(usuarioLogado.role);
const mine=(r,field)=>manager()||r[field]===usuarioLogado.id;
const prop=()=>scoped('propostas').filter(p=>mine(p,'responsavelComercial'));
const closed=p=>['aceite','recusada'].includes(p.estado);
const open=p=>!closed(p)&&p.estado!=='expirada';
const sum=rows=>rows.reduce((s,p)=>s+(Number(p.valor)||0),0);
const tm=()=>manager()?$('cTeam').value:usuarioLogado.id;
const month=()=>$('cMonth').value;
let goals=[],signals=[],invalid=false,goalError=false;
function deny(){
 invalid=true;
 document.body.innerHTML='<main style="padding:40px"><h2>CRM 360 indisponível</h2><p>Confirma a sessão, o perfil e a ativação do extra com o Super Admin.</p><a href="login.html">Voltar à Total Gest</a></main>'
}
export async function authorize(company,uid){
 async function check(){
  try{
   if(invalid||!company||!(manager()||usuarioLogado.role==='vendedor'))throw Error();
   const {data,error}=await supa.from('tg_crm360').select('admin_id').eq('admin_id',company).maybeSingle();
   if(error||data?.admin_id!==company)throw Error();
   return true
  }catch{deny();return false}
 }
 if(!await check())return false;
 supa.auth.onAuthStateChange((_,s)=>{if(s?.user?.id!==uid)deny()});
 setInterval(check,45000);window.addEventListener('focus',check);
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 return true
}
function summary(m){
 const rows=prop().filter(p=>!tm()||p.responsavelComercial===tm());
 const inMonth=t=>t&&today(new Date(t)).slice(0,7)===m;
 const decided=rows.filter(p=>closed(p)&&inMonth(p.dataModificacao));
 const wins=decided.filter(p=>p.estado==='aceite');
 const active=rows.filter(p=>open(p)&&inMonth(p.dataCriacao));
 const rate=decided.length?100*wins.length/decided.length:null;
 return {wins,decided,active,rate,total:sum(wins)}
}
function list(title,rows){
 const panel=$('cList');panel.replaceChildren();
 const h=document.createElement('h2');h.textContent=title;panel.append(h);
 const close=document.createElement('button');close.textContent='Fechar';close.onclick=()=>panel.close();panel.append(close);
 if(!rows.length)panel.append(' Sem registos.');
 for(const [text,info,action] of rows){
  const b=document.createElement('button');b.className='crLine';
  b.innerHTML='<b>'+esc(text)+'</b><span>'+esc(info)+'</span>'+(action?' ›':'');
  b.disabled=!action;b.onclick=()=>{panel.close();action()};panel.append(b)
 }
 if(!panel.open)panel.showModal()
}
const proposal=p=>[p.nome||p.numero||'Proposta',p.estado+' · '+money(Number(p.valor)||0),()=>{mudarTabCRM('propostas');abrirEditorProposta(p.id)}];
const visit=v=>[(v.hora||'—')+' · '+v.nome,v.data,()=>abrirModalVisita(v.id)];
const day=()=>scoped('visitas').filter(v=>mine(v,'responsavelId')&&(!tm()||v.responsavelId===tm())&&v.estado==='planeada'&&v.data>=today()).sort((a,b)=>(a.data+(a.hora||'')).localeCompare(b.data+(b.hora||'')));
function goal(){
 return goals.find(g=>g.mes===month()+'-01'&&g.comercial===tm())?.valor||0
}
function setGoal(){
 if(!manager()||goalError)return;
 $('cAmount').value=goal()||'';$('cStatus').textContent='';
 $('cLabel').textContent=month()+' · '+$('cTeam').selectedOptions[0].text;
 $('cGoal').showModal()
}
async function save(e){
 e.preventDefault();
 if(!manager()||invalid)return;
 const row={admin_id:_tenantId(),mes:month()+'-01',comercial:tm(),valor:Number($('cAmount').value)};
 const b=e.submitter;b.disabled=true;
 try{
  const {data,error}=await supa.from('tg_crm360_metas').upsert(row,{onConflict:'admin_id,mes,comercial'}).select('*').single();
  if(error||!data)throw Error();
  goals=[data,...goals.filter(g=>g.mes!==row.mes||g.comercial!==row.comercial)];
  $('cGoal').close();draw()
 }catch{$('cStatus').textContent='Não foi possível guardar a meta.'}finally{b.disabled=false}
}
function plot(wins,target,total){
 const [y,m]=month().split('-').map(Number),days=new Date(y,m,0).getDate();
 const n=month()===today().slice(0,7)?new Date().getDate():days;
 const max=Math.max(1,target,total);
 let value=0,points='72,184 ';
 for(let d=1;d<=n;d++){
  value+=sum(wins.filter(p=>new Date(p.dataModificacao).getDate()===d));
  points+=(72+510*d/days)+','+(184-158*value/max)+' '
 }
 return `<svg viewBox="0 0 600 216" role="img" aria-label="Vendas acumuladas de ${esc(money(total))}">
 <defs><linearGradient id="sales" x2="0" y2="1"><stop stop-color="#3787ff" stop-opacity=".38"/><stop offset="1" stop-color="#3787ff" stop-opacity=".04"/></linearGradient></defs>
 ${[0,1,2,3,4].map(i=>`<path d="M72 ${184-i*39.5}h510" stroke="#dbe4ef"/><text x="66" y="${188-i*39.5}" text-anchor="end">${(max*i/4).toLocaleString('pt-PT',{notation:'compact',maximumFractionDigits:1})} €</text>`).join('')}
 ${[1,8,15,22,days].map(d=>`<text x="${72+510*d/days}" y="206" text-anchor="middle">${d}</text>`).join('')}
 ${target?`<path d="M72 184 L582 ${184-158*target/max}" stroke="#778aa7" stroke-width="2" stroke-dasharray="7 6"/>`:''}
 <polygon points="${points}${72+510*n/days},184" fill="url(#sales)"/>
 <polyline points="${points}" stroke="#1465ee" stroke-width="4" fill="none" stroke-linejoin="round"/></svg>`
}
const icons=['wallet','file-alt','bullseye','trophy'];
function draw(){
 if(!invalid){
  const expiring=prop().filter(p=>{
   const remaining=p.dataCriacao+p.validadeDias*86400000-Date.now();
   return ['enviada','visualizada'].includes(p.estado)&&remaining>0&&remaining<=7*86400000
  });
  const upcoming=signals.find(([name])=>name==='Propostas a expirar em 7 dias');
  if(upcoming)upcoming[1]=expiring.map(proposal)
 }
 if(invalid||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month()))return;
 const {wins,active,decided,rate,total}=summary(month());
 const target=Number(goal()),percent=target?Math.round(total/target*100):0;
 const cards=[['Vendas do mês',money(total),wins],['Propostas em aberto',money(sum(active)),active],['Taxa de conversão',rate===null?'—':Math.round(rate)+'%',decided],['Negócios ganhos',wins.length,wins]];
 const [year,num]=month().split('-').map(Number);
 const prev=summary(today(new Date(year,num-2,1)).slice(0,7));
 function trend(i){
  const before=[prev.total,sum(prev.active),prev.rate,prev.wins.length][i];
  const now=[total,sum(active),rate,wins.length][i];
  if(now===null||before===null||(!before&&i!==2))return '';
  const delta=Math.round(i===2?now-before:100*(now-before)/before);
  return '<small class="crTrend '+(delta<0?'negative':'')+'">'+(delta>0?'+':'')+delta+(i===2?' p.p.':'%')+' face ao mês anterior</small>'
 }
 const agenda=day().filter(v=>v.data===today());
 $('cGrid').innerHTML=`<div class="crCards">${cards.map(([label,value],i)=>`<button class="crBox"><i class="fas fa-${icons[i]}"></i>${label}<strong>${value}</strong><small>${['Propostas aceites','Criadas no mês','Aceites entre decisões','Ver negócios'][i]} ›</small>${trend(i)}</button>`).join('')}</div>
 <div class="crMid"><article class="crBox"><h3>Evolução das vendas</h3><small>● Vendas acumuladas &nbsp; ${target?'┄ Objetivo':''}</small>${plot(wins,target,total)}</article>
 <article class="crBox"><h3>Objetivo mensal</h3><div class="crProgress"><div style="--pct:${Math.max(0,Math.min(percent,100))}%"><b>${target?percent+'%':'—'}</b></div><div>Meta<strong>${goalError?'Indisponível':target?money(target):'Por definir'}</strong>Por atingir<strong>${target?money(Math.max(0,target-total)):'—'}</strong></div></div>${manager()&&!goalError?'<button id="cSet">Editar objetivo</button>':''}</article></div>
 <div class="crBottom"><article class="crBox"><h3>O meu dia <button id="cAgenda">Ver agenda ↗</button></h3>
 ${agenda.slice(0,4).map(v=>`<button class="crLine"><i class="fas fa-map-marker-alt"></i>${esc(v.hora||'—')} <b>${esc(v.nome)}</b> ›</button>`).join('')||'<p>Sem visitas previstas para hoje.</p>'}
 <button id="cVisit">＋ Agendar visita</button></article>
 <article class="crBox"><h3>Radar comercial <button id="cRadar">Ver todas</button></h3>
 ${signals.map(([label,rows],i)=>`<button class="crLine" ${rows?'':'disabled'}><i class="fas fa-${['video','calendar-check','exclamation-triangle','clock'][i]}"></i><b>${label}</b><em>${rows?rows.length:'—'}</em> ›</button>`).join('')||'<p>A consultar oportunidades…</p>'}</article></div>
 <small>Vendas e decisões pela última alteração da proposta. Agenda e radar à data de hoje. ${manager()?'Radar de toda a empresa.':''}</small>`;
 document.querySelectorAll('.crCards button').forEach((b,i)=>b.onclick=()=>list(cards[i][0],cards[i][2].map(proposal)));
 document.querySelectorAll('.crBottom article:first-child .crLine').forEach((b,i)=>b.onclick=visit(agenda[i])[2]);
 document.querySelectorAll('.crBottom article:last-child .crLine').forEach((b,i)=>b.onclick=()=>list(signals[i][0],signals[i][1]));
 $('cRadar').onclick=radar;$('cVisit').onclick=()=>abrirModalVisita(null);
 $('cAgenda').onclick=agendaList;if($('cSet'))$('cSet').onclick=setGoal
}
function agendaList(){list('Próximas visitas',day().map(visit))}
function radar(){list('Radar comercial',signals.flatMap(([label,rows])=>rows?rows.map(([t,i,f])=>[label+' · '+t,i,f]):[[label,'Indisponível']]))}

export async function pages(make){
 const rows=[];
 for(;;){
  const {data,error}=await make().range(rows.length,rows.length+499);
  if(error||!data)throw Error();
  rows.push(...data);if(data.length<500)return rows
 }
}
async function scan(){
 const tid=_tenantId();
 const source=(table,cols)=>supa.from(table).select(cols).eq('admin_id',tid);
 signals=[['Propostas a expirar em 7 dias',[]]];
 if(!manager())return;
 const clients=new Map(scoped('clientes').map(c=>[c.id,c.nome]));
 const offer=(id,text)=>[clients.get(id)||'Cliente por confirmar',text,()=>{
  abrirModalOportunidade(null);$('oport_nome').value=text;
  if(clients.has(id))$('oport_cliente').value=id
 }];
 const end=new Date();end.setDate(end.getDate()+30);
 const [contracts,equipment,sites,fix]=await Promise.all([
  pages(()=>source('contratos','id,numero,cliente_id,equipamento_id,equipamentos_ids,validade_contrato').order('id')),
  pages(()=>source('equipamentos','id,cliente_id,local_id,marca,numero_serie').eq('tipo','cctv').order('id')),
  pages(()=>source('locais','id,cliente_id').order('id')),
  pages(()=>source('tg_fixtrack_items','report_id,descricao').eq('estado','aberta').order('report_id').order('item'))
 ].map(p=>p.catch(()=>null)));
 const linked=new Set(contracts?.filter(c=>!c.validade_contrato||c.validade_contrato>=today()).flatMap(c=>[c.equipamento_id,...(Array.isArray(c.equipamentos_ids)?c.equipamentos_ids:[])]));
 const site=new Map(sites?.map(l=>[l.id,l.cliente_id]));
 const cctv=contracts&&sites&&equipment?equipment.filter(e=>!linked.has(e.id)).map(e=>offer(e.cliente_id||site.get(e.local_id),'Confirmar manutenção CCTV · '+(e.marca||'')+' '+(e.numero_serie||''))):null;
 const renew=contracts?.filter(c=>c.validade_contrato>=today()&&c.validade_contrato<=today(end)).map(c=>offer(c.cliente_id,'Renovar contrato '+(c.numero||'')+' · '+c.validade_contrato));
 signals.unshift(['CCTV sem contrato associado',cctv],['Contratos a vencer em 30 dias',renew]);
 if(fix?.length){
  try{
   const ids=[...new Set(fix.map(f=>f.report_id))],reports=new Map();
   for(let i=0;i<ids.length;i+=50){
    const rows=await pages(()=>source('relatorios_especialidade','id,cliente_id').in('id',ids.slice(i,i+50)).order('id'));
    rows.forEach(r=>reports.set(r.id,r.cliente_id))
   }
   signals.splice(2,0,['Anomalias em aberto',fix.map(f=>offer(reports.get(f.report_id),'Correção · '+f.descricao))])
  }catch{signals.push(['Anomalias em aberto',null])}
 }
}
function customers(){
 const records=scoped('clientes');
 return records.map(c=>[c.nome,c.telefone||c.email||'',()=>{
  const rows=prop().filter(p=>p.clienteId===c.id).map(proposal);
  list(c.nome,[['Contacto',c.telefone||c.email||'—'],['Nova oportunidade','Criar',()=>{abrirModalOportunidade(null);$('oport_cliente').value=c.id}],...rows])
 }])
}
function search(e){
 if(e.key!=='Enter')return;
 const q=e.target.value.trim().toLowerCase();if(!q)return;
 const leads=scoped('leads').filter(l=>mine(l,'responsavelComercial')).map(l=>[l.empresa,'Lead',()=>abrirModalLead(l.id)]);
 list('Resultados da pesquisa',[...customers(),...leads,...prop().map(proposal)].filter(r=>r.slice(0,2).join(' ').toLowerCase().includes(q)))
}
export async function mount(){
 if(invalid)return;
 const css=document.createElement('link');css.rel='stylesheet';css.href='tg-crm360.css?v=1';document.head.append(css);
 document.title='CRM 360 · Total Gest';document.body.classList.add('crm360');
 document.querySelector('.crm-sidebar .txt').firstChild.textContent='Total Gest';
 document.querySelector('.crm-sidebar .txt small').textContent='CRM 360';
 document.querySelector('.crm-sidebar-footer a').href='login.html';
 document.querySelectorAll('#secao-oportunidades .stat-card .lbl').forEach((el,i)=>el.textContent=['Valor total','Valor ponderado'][i]);
 const nav=document.querySelector('.crm-nav');nav.replaceChildren();
 const menus=[
 ['crm360','Visão geral','house'],['day','O meu dia','calendar-day',agendaList],
 ['customers','Clientes','users',()=>list('Clientes',customers())],['leads','Leads','address-book'],
 ['oportunidades','Oportunidades','bullseye'],['radar','Radar comercial','satellite-dish',radar],
 ['mapa','Mapa comercial','map'],['propostas','Propostas','file-alt'],
 ...(manager()?[['orders','Encomendas','shopping-cart',()=>list('Encomendas',scoped('encomendas').map(r=>[r.numero||r.data,r.estado,()=>_gerarPdfEncomendaCRM(r)]))]]:[]),
 ['activity','Atividades','phone',()=>list('Atividades',scoped('atividadesComerciais').filter(a=>mine(a,'responsavel')).map(a=>[a.tipo,a.resultado||a.proximaAcao]))],
 ['target','Objetivos','trophy',()=>{mudarTabCRM('crm360');if(manager())setGoal();else document.querySelector('.crProgress').scrollIntoView()}],
 ['comissoes','Comissões','coins'],['dashboard-comercial','Análise','chart-line'],
 ...(manager()?[['settings','Modelo de proposta','gear',()=>abrirPersonalizacaoProposta()]]:[])
 ];
 for(const [key,text,icon,action] of menus){
  const b=document.createElement('button');b.type='button';b.className='crm-nav-item';b.dataset.tab=key;
  b.innerHTML='<i class="fas fa-'+icon+'"></i>'+text;
  b.onclick=()=>{_crmFecharMenu();if(action)action();else mudarTabCRM(key)};nav.append(b)
 }
 _crmMeta.crm360={titulo:'CRM 360',icone:'fa-chart-line',botao:''};
 document.querySelector('.crm-topbar h1').insertAdjacentHTML('afterend','<input id="cSearch" type="search" placeholder="Pesquisar no CRM ↵" aria-label="Pesquisar no CRM">');
 $('cSearch').onkeydown=search;
 document.querySelector('.crm-body').insertAdjacentHTML('afterbegin',`<section class="secao-crm" id="secao-crm360">
 <div class="crTools"><h2>Visão geral</h2><input id="cMonth" type="month" aria-label="Mês"><select id="cTeam" aria-label="Comercial"></select><button id="cNew">＋ Nova oportunidade</button></div>
 <div id="cGrid"></div></section>`);
 document.body.insertAdjacentHTML('beforeend',`<dialog id="cList"></dialog><dialog id="cGoal"><form>
 <h2>Objetivo mensal</h2><p id="cLabel"></p><label>Vendas em euros <input type="number" step=".01" min="0" max="999999999999.99" id="cAmount" required></label>
 <p id="cStatus"></p><button type="button" id="cCancel">Cancelar</button> <button type="submit">Guardar</button></form></dialog>`);
 $('cMonth').value=today().slice(0,7);$('cMonth').onchange=()=>{if(!month())$('cMonth').value=today().slice(0,7);draw()};
 const people=manager()?[{id:'',nome:'Toda a equipa'},..._pessoasParaAtribuir(_tenantId())]:[usuarioLogado];
 $('cTeam').replaceChildren(...people.map(p=>new Option(p.nome,p.id)));$('cTeam').onchange=draw;
 $('cNew').onclick=()=>{abrirModalOportunidade(null);if(tm())$('oport_responsavel').value=tm()};
 $('cGoal').querySelector('form').onsubmit=save;$('cCancel').onclick=()=>$('cGoal').close();
 window.atualizarCRM360=draw;
 mudarTabCRM('crm360');
 await Promise.all([scan(),pages(()=>supa.from('tg_crm360_metas').select('*').eq('admin_id',_tenantId()).order('mes').order('comercial')).then(rows=>goals=rows).catch(()=>goalError=true)]);
 draw()
}
