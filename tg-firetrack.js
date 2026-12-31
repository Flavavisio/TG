/* FireTrack e SecureTrack — a carteira e os prazos pertencem à Total Gest. Sem persistência paralela. */
(()=>{
'use strict';
let assets;
function loadMap(){
 if(window.makeFTMap)return Promise.resolve();
 if(!assets)assets=Promise.all(['tg-geo.js','tg-firetrack-map.js'].map(src=>new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.async=false;script.src=src+'?v=3';
  script.onload=resolve;script.onerror=reject;document.head.append(script)
 }))).catch(err=>{assets=null;throw err});
 return assets
}
function createTrack(secure){
const name=secure?'SecureTrack':'FireTrack', slug=name.toLowerCase();
const selector='[data-'+slug+']';
const access=secure?window.TGSecureAccess:window.TGFireAccess;
const areas={cctv:'CCTV',intrusao:'Intrusão',controlo_acessos:'Controlo de acessos'};
const reportArea={RCCTV:'cctv',RIN:'intrusao'};
const areaOf=e=>reportArea[e.fichaTecnica?.relatorioEspecialidade]||e.tipo;
let area='';
const codes=new Set(secure?[...Object.keys(reportArea),'RDI']:['REX','RBI','RSI','RCM','RIE','RCP','TRSI','TRSM']);
const accepts=e=>{
 const code=e.fichaTecnica?.relatorioEspecialidade;
 if(secure)return (!code||codes.has(code))&&Object.hasOwn(areas,areaOf(e));
 return code!=='RDI'&&(codes.has(code)||['incendio','extintores'].includes(e.tipo))
};
const allowed=()=>access?.allowed()===true;
const manage=()=>['admin','subadmin'].includes(usuarioLogado?.role)&&moduloContratosAtivo(adminAtual());
const escape=v=>String(v??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';');
function collect(){
 if(!allowed())return [];
 const id=usuarioLogado.adminId||usuarioLogado.id,M=window.TGContractMaintenance;
 const scoped=k=>(dados[k]||[]).filter(r=>r.adminId===id&&!r.apagadoSuperAdmin);
 const clients=new Map(scoped('clientes').map(c=>[c.id,c.nome])), reports=scoped('relatoriosEspecialidade'),orders=scoped('servicos');
 const rows=[],linked=new Set();
 function add(e,c,localId,localName,plan,date){
 const customer=c?.clienteId||e.clienteId;
 if(!clients.has(customer)||e.adminId!==id||!accepts(e)||e.apagadoSuperAdmin)return;
 const key=JSON.stringify([e.id,c?.id,localId,plan?.id]);
 if(rows.some(r=>r.key===key))return;
 linked.add(e.id);
 const os=c&&M.pendingOS(c,localId,plan.id),expired=c?.validadeContrato&&c.validadeContrato<getDataHoje();
 const history=reports.filter(r=>codes.has(r.tipo)&&r.clienteId===customer&&(r.localId||'')===localId&&(r.campos?.equipamentoId||r.equipamentoId)===e.id).sort((a,b)=>String(b.data).localeCompare(String(a.data)));
 const state=estadoManutencao(date,c?.gestaoManutencao?.alertas?.avisoDias??30);
 rows.push({key,e,c,customer,localId,localName,plan,date,os,expired,state,history,client:clients.get(customer),name:e.fichaTecnica?.nome||e.marca||EQUIP_TIPOS[e.tipo]||e.tipo});
 }
 for(const c of scoped('contratos')){
 const plans=M.plans(c),calendar=plans.length?M.schedule(c):[];
 for(const l of _contratoInstalacoes(c)){
 for(const e of _contratoEquipamentos(c,l.id)){
 if(!accepts(e))continue;
 const matches=calendar.filter(s=>s.localId===l.id&&(s.plan.equipamentoId?s.plan.equipamentoId===e.id:s.plan.tipo===e.tipo));
 if(matches.length)for(const m of matches)add(e,c,l.id,l.nome,m.plan,m.data);
 else if(!plans.length)add(e,c,l.id,l.nome,{id:'legacy',periodicidade:c.periodicidade},calcularProximaManutencao(c));
 else add(e,c,l.id,l.nome,{id:'missing'},null);
 }
 }
 }
 const sites=scoped('locais');
 for(const e of scoped('equipamentos')){
 if(linked.has(e.id))continue;
 const l=sites.find(l=>l.id===e.localId&&(!e.clienteId||l.clienteId===e.clienteId));
 if(e.localId&&!l)continue;
 add(!e.clienteId&&l?{...e,clienteId:l.clienteId}:e,null,e.localId||'',l?.nome||'Sede',null,e.fichaTecnica?.manutencao?.proximaData);
 }
 return rows.sort((a,b)=>(a.date||'z').localeCompare(b.date||'z'));
}
const dialog=document.createElement('dialog');dialog.id='tg-'+slug;document.body.append(dialog);
let map;
const newMap=()=>window.makeFTMap?.(()=>dialog.open&&allowed()&&owner===(usuarioLogado.adminId||usuarioLogado.id),name);
let mode='all',query='',rows=[],owner;
function button(action,label,i=''){return '<button type="button" data-ft="'+action+'" data-i="'+i+'">'+escape(label)+'</button>'}
const flame='<svg class="ft-flame" viewBox="0 0 64 72" aria-hidden="true"><defs><linearGradient id="ft-heat" x2="0" y2="1"><stop stop-color="#ffac32"/><stop offset=".54" stop-color="#ff531e"/><stop offset="1" stop-color="#ef2329"/></linearGradient></defs><path fill="url(#ft-heat)" d="M25 1C36 7 47 20 44 34Q50 31 51 21C70 43 58 68 33 70C10 72-4 49 12 27Q11 38 18 40C13 26 33 21 25 1Z"/><path fill="#ffca55" d="M31 70C13 65 15 50 24 41Q23 50 28 51Q36 42 32 30C53 47 48 66 31 70Z"/><path fill="#fff3cd" d="M32 70Q20 65 32 52Q43 64 32 70Z"/></svg>';
const symbols={
 all:secure?'<path d="M12 2 3 6v6q0 6 9 10 9-4 9-10V6zM8 12l3 3 5-6"/>':'<path d="M10 8V5h4v3m-6 4a4 4 0 0 1 4-4h1a4 4 0 0 1 4 4v9H8zM8 13h9M8 18h9M13 5l5-3m-4 3 5 1M10 6C5 6 4 9 4 14m-1 0h2v4H3z"/>',
 due:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 late:'<path d="M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v5m0 3v.2"/>',
 free:'<path d="M12 21H5V3h10l4 4v5M14 3v5h5M8 12h5m-5 4h3m5 0 5 5m0-5-5 5"/>',
 reports:'<path d="M8 5H5v16h14V5h-3M9 3h6v4H9zM8 14l3 3 5-6"/>',
 search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+symbols[k]+'</svg>';
function render(){
 if(!allowed()||owner!==(usuarioLogado.adminId||usuarioLogado.id)){dialog.close();return}
 rows=collect().filter(r=>!area||areaOf(r.e)===area);
 if(mode==='all')map?.prepare(rows,owner);
 const count=fn=>new Set(rows.filter(fn).map(r=>r.e.id)).size;
 const cards=[['all','Equipamentos',count(()=>true)],['due','A vencer',count(r=>r.state.chave==='a_vencer')],['late','Em atraso',count(r=>r.state.chave==='vencido')],['free','Sem contrato',count(r=>!r.c)],['reports',secure?'Relatórios':'Relatórios SCIE',allReports().length]];
 dialog.innerHTML='<header class="ft-brand">'+(secure?
  '<svg class="ft-flame" viewBox="0 0 48 52" aria-hidden="true"><path fill="#37c4fc" d="M24 1 3 9v14q0 18 21 28 21-10 21-28V9z"/><path fill="#103964" d="M24 7 9 13v10q0 14 15 21 15-7 15-21V13z"/><path d="m16 24 6 6 11-12" fill="none" stroke="white" stroke-width="4"/></svg><div><h2>SecureTrack</h2><small>Segurança eletrónica</small></div>':flame+
  '<div><h2>FireTrack <span>SCIE</span></h2><small>Segurança contra incêndios em edifícios</small></div>')+
  button('close','Fechar')+'</header><div class="ft-cards">'+
  cards.map(([k,t,n])=>'<button type="button" data-ft="'+k+'" aria-pressed="'+(mode===k)+'">'+
   icon(k)+'<span>'+t+'<strong>'+n+'</strong></span></button>').join('')+
  '</div>'+(secure?'<div class="st-types">'+[['','Todas as especialidades'],...Object.entries(areas)].map(([key,label])=>'<button type="button" data-area="'+key+'" aria-pressed="'+(area===key)+'">'+label+'</button>').join('')+'</div>':'')+'<label class="ft-search">'+icon('search')+'<input aria-label="Pesquisar '+name+'" placeholder="Pesquisar no '+name+'"  title="Cliente, instalação, equipamento, contrato ou relatório" value="'+escape(query)+'"></label>'+
  (mode==='all'&&map?'<section class="ft-map"></section>':'')+'<div class="ft-results"></div>';
 dialog.querySelector('input').oninput=e=>{query=e.target.value;list()};list()
}
function matchesArea(report){
 if(!area)return true;
 if(report.tipo!=='RDI')return reportArea[report.tipo]===area;
 const equipment=report.campos?.equipamentoId||report.equipamentoId;
 if(equipment)return rows.some(r=>r.e.id===equipment&&r.customer===report.clienteId);
 return {'Alarme de intrusão':'intrusao','Videovigilância':'cctv','Controlo de acessos':'controlo_acessos'}[report.campos?.tipo_sistema]===area
}
function allReports(){
 const id=usuarioLogado.adminId||usuarioLogado.id;
 return (dados.relatoriosEspecialidade||[]).filter(r=>r.adminId===id&&!r.apagadoSuperAdmin&&codes.has(r.tipo)&&matchesArea(r)).sort((a,b)=>String(b.data).localeCompare(String(a.data)))
}
function reportLine(r){
 const id=usuarioLogado.adminId||usuarioLogado.id;
 const client=dados.clientes.find(c=>c.adminId===id&&c.id===r.clienteId)?.nome;
 const os=(dados.servicos||[]).find(o=>o.id===r.servicoId&&o.adminId===id&&o.clienteId===r.clienteId);
 return '<article><div><b>'+escape([r.tipo,r.numeroDocumento,r.rascunho?'Rascunho':''].filter(Boolean).join(' · '))+'</b><p>'+escape([client,r.data,os?.numeroRegisto].filter(Boolean).join(' · '))+'</p></div><div>'+button('report','Ver relatório',escape(r.id))+(os?button('order','Ver OS',escape(os.id)):'')+'</div></article>'
}
function list(){
 if(!allowed()||owner!==(usuarioLogado.adminId||usuarioLogado.id))return dialog.close();
 const match=items=>items.join(' ').toLowerCase().includes(query.toLowerCase());
 const matches=r=>match([r.client,r.localName,r.name,r.e.numeroSerie,secure?areas[areaOf(r.e)]:'',r.c?.numero,r.e.fichaTecnica?.relatorioEspecialidade,r.district,r.town]);
 const visible=mode==='all'&&map?map.draw(dialog.querySelector('.ft-map'),rows.filter(matches),list):matches;
 let html=mode==='reports'?allReports().map(r=>{const line=reportLine(r);return match([line.replace(/<[^>]+>/g,' '),r.numeroDocumento])?line:''}).join(''):rows.map((r,i)=>{
 const {c,e,plan,state,localName,client,os,expired}=r;
 if(mode==='free'&&c||mode==='due'&&state.chave!=='a_vencer'||mode==='late'&&state.chave!=='vencido'||!visible(r))return '';
 const period=plan?.periodicidade||e.fichaTecnica?.manutencao?.periodicidade;
 const action=!c||!manage()?'':button('plan','Contrato',i)+(os?button('os','Ver OS',i):expired||plan.id==='missing'?'':button('create','Criar OS',i));
 return '<article><div><b>'+escape(r.name)+'</b><p>'+escape([client,localName,secure?areas[areaOf(e)]:'',r.parish,r.town,r.district,e.numeroSerie,e.fichaTecnica?.relatorioEspecialidade].filter(Boolean).join(' · '))+'</p><p>'+escape([c?'Contrato '+c.numero:'Sem contrato',c?.validadeContrato?'Validade '+c.validadeContrato.split('-').reverse().join('/'):(c?'Sem validade definida':''),expired?'Expirado':'',period,plan?.id==='missing'?'Sem plano associado':''].filter(Boolean).join(' · '))+'</p></div><div><strong class="ft-'+state.chave+'">'+escape(state.label)+'</strong><p>'+escape(r.date?.split('-').reverse().join('/')||'Sem data')+'</p></div><div>'+button('passport','Instalação',i)+action+button('history','Relatórios ('+r.history.length+')',i)+'</div></article>'
 }).join('');
 dialog.querySelector('.ft-results').innerHTML=html||'<p>Sem registos para estes filtros.</p>'
}
dialog.addEventListener('click',ev=>{
 const filter=ev.target.closest('[data-area]');
 if(secure&&filter){area=filter.dataset.area;mode='all';map=newMap();render();return}
 const b=ev.target.closest('[data-ft]');if(!b)return;
 const {ft,i}=b.dataset;
 if(ft==='close'||!allowed()||owner!==(usuarioLogado.adminId||usuarioLogado.id))return dialog.close();
 if(['all','due','late','free','reports'].includes(ft)){mode=ft;map=newMap();render();return}
 if(ft==='report'||ft==='order'){
 const report=allReports().find(r=>ft==='report'?r.id===i:r.servicoId===i);
 if(!report)return;
 dialog.close();
 if(ft==='report')return _verRelatorioEspecialidadeSnapshot(i,false);
 if(dados.servicos.some(s=>s.adminId===owner&&s.id===i&&s.clienteId===report.clienteId))abrirVerOS(i);
 return
 }
 const r=collect().find(x=>x.key===rows[i]?.key);if(!r)return render();
 if(ft==='history'){dialog.querySelector('.ft-results').innerHTML=button('all','Voltar')+'<h3>'+escape(r.name)+'</h3>'+(r.history.map(reportLine).join('')||'<p>Sem relatórios com ligação individual. Consulta Relatórios para o histórico antigo.</p>');return}
 dialog.close();
 if(ft==='passport')return window.TGPassport.open(r.customer,r.localId);
 if(!r.c||!manage())return;
 if(ft==='plan')return abrirModalContrato(r.c.id);
 if(r.os)return abrirVerOS(r.os.id);
 if(ft==='create'&&!r.expired&&r.plan.id!=='missing')window.TGContractMaintenance.openMaintenance(r.c,r.localId,[r.plan.id]).catch(()=>alert('Não foi possível preparar a OS.'))
});
function refresh(){
 const ok=allowed();
 document.querySelectorAll(selector).forEach(b=>{b.hidden=!ok;b.style.display=ok?'':'none'});
 if(dialog.open)render()
}
document.addEventListener('tg:interface-updated',refresh);
// O menu lateral continua disponível quando o FireTrack ocupa a área de trabalho.
dialog.setAttribute('aria-label',secure?'SecureTrack · Segurança eletrónica':'FireTrack · SCIE');
let opening=0;
document.addEventListener('click',e=>{
 if(!e.target.closest('#tgSidebar')||e.target.closest(selector+',#tgSidebarToggle,[data-grupo-btn],.nx-side-search'))return;
 if(e.target.closest('button,a,[data-secao]')){
  opening++;
  if(dialog.open)dialog.close()
 }
},true);
document.addEventListener('keydown',e=>{
 if(dialog.open&&e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('dialog:modal'))dialog.close()
});
document.addEventListener('tg:'+slug+'-access',()=>{
 if(!allowed()){dialog.close();dialog.replaceChildren();rows=[];map=null;owner=null}
});
document.addEventListener('click',async e=>{
 const button=e.target.closest(selector);
 if(!button||!allowed()||dialog.open)return;
 const request=++opening,actor=usuarioLogado.id,tenant=usuarioLogado.adminId||actor;
 if(button.closest('#tgSidebarNav'))_fecharSidebarMobile();
 const [ok,loaded]=await Promise.all([access.refresh(true),loadMap().then(()=>true,()=>false)]);
 if(request!==opening||!ok||!allowed()||actor!==usuarioLogado.id||tenant!==(usuarioLogado.adminId||usuarioLogado.id)||dialog.open)return;
 area='';owner=tenant;mode='all';query='';map=newMap();render();dialog.show();dialog.scrollTop=0;
 if(!loaded)alert('O mapa não carregou. Podes consultar a lista e voltar a abrir o '+name+'.');
});
window['TG'+name]={collect,refresh};refresh()
}
createTrack(false);
createTrack(true);
})();
