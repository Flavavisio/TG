/* FireTrack — a carteira e os prazos pertencem à Total Gest. Sem persistência paralela. */
(()=>{
'use strict';
const codes=new Set(['REX','RBI','RSI','RCM','RIE','RCP','TRSI','TRSM']);
const isFire=e=>{
 const code=e.fichaTecnica?.relatorioEspecialidade;
 return code!=='RDI'&&(codes.has(code)||['incendio','extintores'].includes(e.tipo))
};
const allowed=()=>window.TGFireAccess?.allowed()===true;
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
 if(!clients.has(customer)||e.adminId!==id||!isFire(e)||e.apagadoSuperAdmin)return;
 const key=JSON.stringify([e.id,c?.id,localId,plan?.id]);
 if(rows.some(r=>r.key===key))return;
 linked.add(e.id);
 const os=c&&M.pendingOS(c,localId,plan.id),expired=c?.validadeContrato&&c.validadeContrato<getDataHoje();
 const history=reports.filter(r=>codes.has(r.tipo)&&r.clienteId===customer&&(r.localId||'')===localId&&r.equipamentoId===e.id).sort((a,b)=>String(b.data).localeCompare(String(a.data)));
 const state=estadoManutencao(date,c?.gestaoManutencao?.alertas?.avisoDias??30);
 rows.push({key,e,c,customer,localId,localName,plan,date,os,expired,state,history,client:clients.get(customer),name:e.fichaTecnica?.nome||e.marca||EQUIP_TIPOS[e.tipo]||e.tipo});
 }
 for(const c of scoped('contratos')){
 const plans=M.plans(c),calendar=plans.length?M.schedule(c):[];
 for(const l of _contratoInstalacoes(c)){
 for(const e of _contratoEquipamentos(c,l.id)){
 if(!isFire(e))continue;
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
 const l=sites.find(l=>l.id===e.localId&&l.clienteId===e.clienteId);
 if(e.localId&&!l)continue;
 add(e,null,e.localId||'',l?.nome||'Sede',null,e.fichaTecnica?.manutencao?.proximaData);
 }
 return rows.sort((a,b)=>(a.date||'z').localeCompare(b.date||'z'));
}
const dialog=document.createElement('dialog');dialog.id='tg-firetrack';document.body.append(dialog);
let map;
const newMap=()=>window.makeFTMap?.(()=>dialog.open&&allowed()&&owner===(usuarioLogado.adminId||usuarioLogado.id));
let mode='all',query='',rows=[],owner;
function button(action,label,i=''){return '<button type="button" data-ft="'+action+'" data-i="'+i+'">'+escape(label)+'</button>'}
function render(){
 if(!allowed()||owner!==(usuarioLogado.adminId||usuarioLogado.id)){dialog.close();return}
 rows=collect();
 if(mode==='all')map?.prepare(rows,owner);
 const count=fn=>new Set(rows.filter(fn).map(r=>r.e.id)).size;
 const cards=[['all','Equipamentos',count(()=>true)],['due','A vencer',count(r=>r.state.chave==='a_vencer')],['late','Em atraso',count(r=>r.state.chave==='vencido')],['free','Sem contrato',count(r=>!r.c)],['reports','Relatórios SCIE',allReports().length]];
 dialog.innerHTML='<header><div><small>TOTAL GEST / MANUTENÇÃO</small><h2>FireTrack · SCIE</h2></div>'+button('close','Fechar')+'</header><div class="ft-cards">'+cards.map(([k,t,n])=>'<button type="button" data-ft="'+k+'" aria-pressed="'+(mode===k)+'">'+t+'<strong>'+n+'</strong></button>').join('')+'</div><input aria-label="Pesquisar FireTrack" placeholder="Cliente, instalação, equipamento, contrato ou relatório" value="'+escape(query)+'">'+(mode==='all'&&map?'<section class="ft-map"></section>':'')+'<div class="ft-results"></div>';
 dialog.querySelector('input').oninput=e=>{query=e.target.value;list()};list()
}
function allReports(){
 const id=usuarioLogado.adminId||usuarioLogado.id;
 return (dados.relatoriosEspecialidade||[]).filter(r=>r.adminId===id&&!r.apagadoSuperAdmin&&codes.has(r.tipo)).sort((a,b)=>String(b.data).localeCompare(String(a.data)))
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
 const matches=r=>match([r.client,r.localName,r.name,r.e.numeroSerie,r.c?.numero,r.e.fichaTecnica?.relatorioEspecialidade,r.district,r.town]);
 const visible=mode==='all'&&map?map.draw(dialog.querySelector('.ft-map'),rows.filter(matches),list):matches;
 let html=mode==='reports'?allReports().map(r=>{const line=reportLine(r);return match([line.replace(/<[^>]+>/g,' '),r.numeroDocumento])?line:''}).join(''):rows.map((r,i)=>{
 const {c,e,plan,state,localName,client,os,expired}=r;
 if(mode==='free'&&c||mode==='due'&&state.chave!=='a_vencer'||mode==='late'&&state.chave!=='vencido'||!visible(r))return '';
 const period=plan?.periodicidade||e.fichaTecnica?.manutencao?.periodicidade;
 const action=!c||!manage()?'':button('plan','Contrato',i)+(os?button('os','Ver OS',i):expired||plan.id==='missing'?'':button('create','Criar OS',i));
 return '<article><div><b>'+escape(r.name)+'</b><p>'+escape([client,localName,r.parish,r.town,r.district,e.numeroSerie,e.fichaTecnica?.relatorioEspecialidade].filter(Boolean).join(' · '))+'</p><p>'+escape([c?'Contrato '+c.numero:'Sem contrato',c?.validadeContrato?'Validade '+c.validadeContrato.split('-').reverse().join('/'):(c?'Sem validade definida':''),expired?'Expirado':'',period,plan?.id==='missing'?'Sem plano associado':''].filter(Boolean).join(' · '))+'</p></div><div><strong class="ft-'+state.chave+'">'+escape(state.label)+'</strong><p>'+escape(r.date?.split('-').reverse().join('/')||'Sem data')+'</p></div><div>'+button('passport','Instalação',i)+action+button('history','Relatórios ('+r.history.length+')',i)+'</div></article>'
 }).join('');
 dialog.querySelector('.ft-results').innerHTML=html||'<p>Sem registos para estes filtros.</p>'
}
dialog.addEventListener('click',ev=>{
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
 if(ft==='history'){dialog.querySelector('.ft-results').innerHTML=button('all','Voltar')+'<h3>'+escape(r.name)+'</h3>'+(r.history.map(reportLine).join('')||'<p>Sem relatórios com ligação individual. Consulta Relatórios SCIE para o histórico antigo.</p>');return}
 dialog.close();
 if(ft==='passport')return window.TGPassport.open(r.customer,r.localId);
 if(!r.c||!manage())return;
 if(ft==='plan')return abrirModalContrato(r.c.id);
 if(r.os)return abrirVerOS(r.os.id);
 if(ft==='create'&&!r.expired&&r.plan.id!=='missing')window.TGContractMaintenance.openMaintenance(r.c,r.localId,[r.plan.id]).catch(()=>alert('Não foi possível preparar a OS.'))
});
function refresh(){
 const ok=allowed();
 document.querySelectorAll('[data-firetrack]').forEach(b=>{b.hidden=!ok;b.style.display=ok?'':'none'});
 if(dialog.open)render()
}
document.addEventListener('tg:interface-updated',refresh);
// O menu lateral continua disponível quando o FireTrack ocupa a área de trabalho.
dialog.setAttribute('aria-label','FireTrack · SCIE');
let opening=0;
document.addEventListener('click',e=>{
 if(!e.target.closest('#tgSidebar')||e.target.closest('[data-firetrack],#tgSidebarToggle,[data-grupo-btn],.nx-side-search'))return;
 if(e.target.closest('button,a,[data-secao]')){
  opening++;
  if(dialog.open)dialog.close()
 }
},true);
document.addEventListener('keydown',e=>{
 if(dialog.open&&e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('dialog:modal'))dialog.close()
});
let assets;
function loadMap(){
 if(window.makeFTMap)return Promise.resolve();
 if(!assets)assets=Promise.all(['tg-geo.js','tg-firetrack-map.js'].map(src=>new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.async=false;script.src=src+'?v=2';
  script.onload=resolve;script.onerror=reject;document.head.append(script)
 }))).catch(err=>{assets=null;throw err});
 return assets
}
document.addEventListener('tg:firetrack-access',()=>{
 if(!allowed()){dialog.close();dialog.replaceChildren();rows=[];map=null;owner=null}
});
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-firetrack]');
 if(!button||!allowed()||dialog.open)return;
 const request=++opening,actor=usuarioLogado.id,tenant=usuarioLogado.adminId||actor;
 if(button.closest('#tgSidebarNav'))_fecharSidebarMobile();
 const [ok,loaded]=await Promise.all([TGFireAccess.refresh(true),loadMap().then(()=>true,()=>false)]);
 if(request!==opening||!ok||!allowed()||actor!==usuarioLogado.id||tenant!==(usuarioLogado.adminId||usuarioLogado.id)||dialog.open)return;
 owner=tenant;mode='all';query='';map=newMap();render();dialog.show();dialog.scrollTop=0;
 if(!loaded)alert('O mapa não carregou. Podes consultar a lista e voltar a abrir o FireTrack.');
});
window.TGFireTrack={collect,refresh};refresh()
})();
