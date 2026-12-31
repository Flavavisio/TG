(()=>{
'use strict';
const geo=window.FTGeo, districts=window.FTDistricts;
if(!geo||!districts)return;
const unknown='Sem distrito', islands=['Madeira','Açores'];
const labels={vencido:'Vencido',a_vencer:'Por vencer',sem:'Sem data',em_dia:'OK'};
const colors={vencido:'#d74040',a_vencer:'#f5ad29',em_dia:'#119574',sem:'#7c8da4'};
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
function inside([x,y],ring){
 let hit=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[c,d]=ring[j];
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
 }
 return hit
}
function coordinates(site){
 const pin=String(site?.pinMapa||'').match(/(?:^|@|[?&]q=|!3d)\s*(\d{2}\.\d+)(?:,\s*|!4d)(-\d{1,2}\.\d+)/);
 return pin?[pin[2]*10000,pin[1]*10000]:null
}
function locate(site){
 const pt=coordinates(site);
 if(pt){
  const found=geo.find(g=>g[3].some(r=>inside(pt,r)));
  if(found)return found
 }
 const district=districts.find(d=>norm(d[0])===norm(site?.distrito))?.[0];
 for(const value of [site?.concelho,site?.cidade,site?.morada?.split(',').pop()]){
  const town=norm(value).replace(/^.*\b\d{4}-\d{3}\s*/,'');
  const matches=geo.filter(([d,m])=>(!district||d===district)&&norm(m)===town);
  if(matches.length===1)return matches[0]
 }
 return [district||unknown,'Sem concelho']
}
const parishData=new Map(),unassigned='Sem freguesia';
function parishFor(site,items){
 const pt=coordinates(site);
 if(pt){
  const found=items.filter(g=>g[3].reduce((hit,ring)=>hit!==inside(pt,ring),false));
  if(found.length===1)return found[0][1]
 }
 const town=norm(items[0]?.[0]);
 const hints=[site?.localidade,site?.cidade,...String(site?.morada||'').split(',').reverse()];
 for(const v of [site?.freguesia,...hints.filter(v=>norm(v)!==town)]){
  const item=items.find(g=>norm(g[1])===norm(v));
  if(item)return item[1]
 }
 return unassigned
}
// Place a callout beside small polygons when names would overlap.
function placeLabels(entries){
 const boxes=[],ctx=document.createElement('canvas').getContext('2d');
 ctx.font='700 12px system-ui';
 let lines='',text='';
 for(const {cx,cy,name,n} of entries.sort((a,b)=>b.n-a.n||a.cy-b.cy)){
  const short=name.replace(/^União das freguesias (de |do |da |dos |das )?/i,'UF ').replace(/ *[(].*$/,'');
  const label=(short.length>26?short.slice(0,24)+'…':short)+(n?' · '+n:'');
  const half=Math.ceil(ctx.measureText(label).width/2)+4;
  let best=Infinity,x,y;
  for(let dy=-420;dy<=420;dy+=7){
   const b=cy+dy;
   if(b<10||b>428||dy*dy>=best)continue;
   for(let dx=-410;dx<=410;dx+=5){
    const a=Math.max(half+2,Math.min(418-half,cx+dx));
    const score=(a-cx)**2+dy**2;
    if(score>=best||boxes.some(r=>Math.abs(r.x-a)<half+r.half&&Math.abs(r.y-b)<18))continue;
    best=score;x=a;y=b
   }
  }
  if(!Number.isFinite(best))continue;
  boxes.push({x,y,half});
  if(best>100)lines+='<path d="M'+cx+','+cy+' L'+x+','+y+'" stroke="#59728b" stroke-width="1" pointer-events="none"/><circle cx="'+cx+'" cy="'+cy+'" r="2" fill="#334e68" pointer-events="none"/>';
  text+='<text class="ft-label" data-zone="'+name+'" x="'+x+'" y="'+(y+4)+'"><title>'+name+'</title>'+label+'</text>'
 }
 return lines+text
}
function shapes(items,x,y,w,h,counts,selected,detail){
 let left=Infinity,top=-Infinity,right=-Infinity,bottom=Infinity;
 for(const item of items)for(const ring of item[3])for(const [a,b] of ring){
  left=Math.min(left,a);right=Math.max(right,a);top=Math.max(top,b);bottom=Math.min(bottom,b)
 }
 const scale=Math.min(w/((right-left)*.77),h/(top-bottom));
 const project=([a,b])=>[+(x+w/2+(a-(right+left)/2)*.77*scale).toFixed(1),+(y+h/2+((top+bottom)/2-b)*scale).toFixed(1)];
 let paths='',texts='';const entries=[];
 for(const [,name,center,rings] of items){
  const info=counts.get(name),n=info?.size||0;
  const [cx,cy]=project(center), title=name+' · '+n;
  const path=rings.map(r=>'M'+r.map(project).join('L')+'Z').join('');
  paths+='<path fill-rule="evenodd" data-zone="'+name+'" aria-label="'+title+'" d="'+path+'" fill="'+(colors[worst(info)]||'#dae3ec')+'" stroke="'+(name===selected?'#172845':'white')+'" stroke-width="'+(name===selected?3:1.3)+'"><title>'+title+'</title></path>';
  if(detail){if(w>100)entries.push({cx,cy,name,n});continue}
  const offsets={'Bragança':[12,0],'Vila Real':[0,9],'Braga':[-10,-2],'Aveiro':[-9,2],'Santarém':[-12,-5],'Portalegre':[8,4]};
  const [dx,dy]=detail?[0,0]:offsets[name]||[0,0];
  texts+='<text x="'+(cx+dx)+'" y="'+(cy+4+dy)+'">'+name+(n?' · '+n:'')+'</text>'
 }
 return paths+texts+(entries.length?placeLabels(entries):'')
}
function worst(contracts){
 const states=new Set(contracts?.values());
 return Object.keys(labels).find(k=>states.has(k))
}
function aggregate(rows){
 const result=new Map();
 for(const r of rows){
  const old=result.get(r.c.id);
  if(!old||Object.keys(labels).indexOf(r.status)<Object.keys(labels).indexOf(old))result.set(r.c.id,r.status)
 }
 return result
}
function mapView(counts,d,m,parishes,f){
 const detail=d&&d!==unknown;
 let svg=parishes?shapes(parishes,15,20,390,395,counts,f,true):detail?shapes(geo.filter(g=>g[0]===d),14,15,392,410,counts,m,true):
 shapes(districts.filter(g=>!islands.includes(g[0])),120,10,290,420,counts,'',false);
 if(!detail)islands.forEach((name,i)=>{
  const y=170*i+52;
  const island=districts.find(g=>g[0]===name).slice();
  if(!i)island[3]=island[3].filter(r=>r[0][1]>325000);
  svg+='<rect data-zone="'+name+'" x="4" y="'+y+'" width="112" height="140" rx="10" fill="white"/>'+shapes([island],10,y+6,100,92,counts,'',true)+'<text x="60" y="'+(y+120)+'">'+name+' · '+(counts.get(name)?.size||0)+'</text>'
 });
 return '<svg viewBox="0 0 420 440" aria-label="Mapa de '+(parishes?m:detail?d:'Portugal')+'">'+svg+'</svg>'
}
const exportsPT={late:'Manutenções vencidas',expired:'Contratos vencidos',month:'Manutenções do mês'};
function reportRows(rows,type,month){
 const result=[],seen=new Set();
 for(const r of rows){
  const expiry=r.c.validadeContrato;
  if(type==='expired'){
   const key=JSON.stringify([r.c.id,r.localId]);
   if(r.expired&&!seen.has(key)){seen.add(key);result.push({r,date:expiry})}
   continue
  }
  if(type==='late'){
   if(r.state.chave==='vencido')result.push({r,date:r.date});
   continue
  }
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))continue;
  const period=r.plan?.periodicidade;
  const repeat=['semanal','quinzenal','mensal','trimestral','semestral','anual'].includes(period);
  // A primeira data vem do plano. As seguintes são previsões, sem criar OS.
  for(let date=r.date;date&&date.slice(0,7)<=month&&(!expiry||date<=expiry);){
   if(date.slice(0,7)===month)result.push({r,date,forecast:date!==r.date});
   if(!repeat)break;
   const next=avancarPeriodicidade(date,period);
   if(!next||next<=date)break;
   date=next
  }
 }
 return result.sort((a,b)=>a.date.localeCompare(b.date)||a.r.client.localeCompare(b.r.client,'pt'))
}
function download(items,type,scope,month,name){
 const contract=type==='expired';
 const header=['Distrito / Região','Concelho','Freguesia','Cliente','Instalação','Contrato','Validade do contrato','Estado do contrato'];
 if(!contract)header.push('Equipamento','N.º de série','Periodicidade','Data de manutenção','Origem','Estado da manutenção','OS');
 const lines=items.map(({r,date,forecast})=>{
  const line=[r.district,r.town,r.parish,r.client,r.localName,r.c.numero,r.c.validadeContrato,labels[r.valid.chave]];
  if(!contract)line.push(r.name,r.e.numeroSerie,r.plan?.periodicidade,date,forecast?'Previsão':'Plano',labels[estadoManutencao(date,r.c.gestaoManutencao?.alertas?.avisoDias??30).chave],forecast?'':r.os?.numeroRegisto);
  return line
 });
 function cell(value){
  const s=String(value??'').replace(/[\r\n\t]/g,' ').replace(/"/g,'""');
  return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s+'"'
 }
 const csv=[header,...lines].map(row=>row.map(cell).join(';')).join('\r\n');
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
 link.download=[name,scope,exportsPT[type],type==='month'?month:getDataHoje()].join('_').replace(/ /g,'-')+'.csv';
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

window.makeFTMap=(allowedNow,name='FireTrack')=>{
 const prefKey='tg.'+name.toLowerCase()+'.district.'+JSON.stringify([usuarioLogado.adminId||usuarioLogado.id,usuarioLogado.id]);
 let favorite='',type='late',month=getDataHoje().slice(0,7);
 try{
  const saved=localStorage.getItem(prefKey);
  if(districts.some(g=>g[0]===saved))favorite=saved
 }catch{}

 let d=favorite,m='',f='',loading='',failed='',zoom=1,status='',validity=false;
 const cache=new Map();
 function prepare(rows,owner){
  const scoped=key=>(dados[key]||[]).filter(s=>s.adminId===owner&&!s.apagadoSuperAdmin);
  const clients=new Map(scoped('clientes').map(s=>[s.id,s])),sites=new Map(scoped('locais').map(s=>[s.id,s]));
  const locations=new Map();
  for(const r of rows){
   const site=r.localId?sites.get(r.localId):clients.get(r.customer);
   const target=r.localId&&site?.clienteId!==r.customer?null:site;
   if(!locations.has(target))locations.set(target,locate(target));
   [r.district,r.town]=locations.get(target);
   r.site=target;
   r.valid=estadoManutencao(r.c?.validadeContrato,r.c?.gestaoManutencao?.alertas?.avisoDias??30)
  }
  cache.clear()
 }
 function draw(el,rows,update){
  const detail=d&&d!==unknown;
  if(detail&&!parishData.has(d)&&loading!==d&&failed!==d){
   const key=loading=d;
   fetch('ft-geo/'+norm(key).replace(/[^a-z]/g,'')+'.json?v=2025').then(res=>{
    if(!res.ok)throw Error();
    return res.json()
   }).then(data=>{
    parishData.set(key,data);cache.clear()
   }).catch(()=>{failed=key}).finally(()=>{
    if(loading===key)loading='';
    if(d===key&&el.isConnected&&allowedNow())update()
   })
  }
  const parishes=parishData.get(d)?.[m];
  const zone=r=>parishes?r.parish:detail?r.town:r.district;
  const contracts=rows.filter(r=>r.c);
  for(const r of contracts)r.status=(validity?r.valid:r.state).chave;
  const within=contracts.filter(r=>!d||r.district===d);
  const byTown=within.filter(r=>!m||r.town===m);
  for(const r of within){
   const items=parishData.get(r.district)?.[r.town];
   r.parish=items?parishFor(r.site,items):''
  }
  const local=byTown.filter(r=>!f||r.parish===f);
  const all=aggregate(local);
  const filtered=new Set(local.filter(r=>!status||all.get(r.c.id)===status));
  const counts=new Map();
  for(const r of parishes?byTown:detail?within:contracts){
   const k=zone(r);
   if(!counts.has(k))counts.set(k,[]);
   counts.get(k).push(r)
  }
  for(const [k,group] of counts){
   const summary=aggregate(group);
   if(status)for(const [id,s] of summary)if(s!==status)summary.delete(id);
   counts.set(k,summary)
  }
  const opts=(names,val)=>names.sort((a,b)=>a.localeCompare(b,'pt')).map(k=>'<option '+(val===k?'selected':'')+'>'+k+'</option>').join('');
  const chip=(key,label,n)=>'<button data-state="'+key+'" aria-pressed="'+(status===key)+'"><i style="background:'+(colors[key]||'#234266')+'"></i>'+label+' <b>'+n+'</b></button>';
  const key=JSON.stringify([d,m,f,!!parishes,status,validity,contracts.map(r=>r.key)]);
  if(!cache.has(key)){if(cache.size>6)cache.clear();cache.set(key,mapView(counts,d,m,parishes,f))}
  const towns=geo.filter(g=>g[0]===d).map(g=>g[1]);
  if(within.some(r=>r.town==='Sem concelho'))towns.push('Sem concelho');
  const zones=parishes?parishes.map(g=>g[1]):towns;
  if(parishes&&counts.has(unassigned))zones.push(unassigned);
  const tools=detail?'<div class="ft-map-tools">'+(m?'<button data-back>← '+d+'</button>':'')+'<button data-zoom="1" aria-label="Ampliar">+</button><button data-zoom="-1" aria-label="Reduzir">−</button></div>':'';
  const previous=el.querySelector('.ft-pan');
  const offset=previous?[previous.scrollLeft,previous.scrollTop]:[0,0];
  el.innerHTML='<div class="ft-chart">'+tools+'<div class="ft-pan">'+cache.get(key)+'</div><small>DGT · CAOP '+(parishes?'2025 ':'')+'simplificada</small></div><div class="ft-side"><small>'+(name==='FireTrack'?'CONTRATOS SCIE':'SEGURANÇA ELETRÓNICA')+'</small><h3>'+(f||m||d||'Portugal')+' · '+aggregate(filtered).size+'</h3>'+
  '<select aria-label="Prazo" data-choose="date"><option>Próxima manutenção</option><option '+(validity?'selected':'')+'>Validade do contrato</option></select>'+
  '<div class="ft-chips">'+chip('','Todos',all.size)+['vencido','a_vencer','em_dia','sem'].map(k=>chip(k,labels[k],[...all.values()].filter(s=>s===k).length)).join('')+'</div>'+
  '<select aria-label="Distrito ou região" data-choose="district"><option value="">Portugal inteiro</option>'+opts([...districts.map(g=>g[0]),unknown],d)+'</select>'+
  (detail?'<select aria-label="Concelho" data-choose="town"><option value="">Todos os concelhos</option>'+opts(towns,m)+'</select>':'')+
  (parishes?'<select aria-label="Freguesia" data-choose="parish"><option value="">Todas as freguesias</option>'+opts(zones,f)+'</select>':'')+
  (detail&&failed===d?'<button data-retry>Não foi possível carregar as freguesias. Tentar de novo</button>':detail&&loading===d?'<p>A carregar freguesias…</p>':'')+
  (detail?'<button data-favorite aria-pressed="'+(favorite===d)+'">'+(favorite===d?'★ Remover preferido':'☆ Definir '+d+' como preferido')+'</button>':'')+
  (favorite&&favorite!==d?'<button data-home>★ '+favorite+'</button>':'')+
  (parishes?'<h4>Freguesias de '+m+'</h4>':detail?'<h4>Concelhos de '+d+'</h4>':'')+
  '<p>'+(parishes?'Seleciona uma freguesia':detail?'Seleciona um concelho':'Seleciona um distrito ou região para ampliar')+'. A cor indica o prazo mais urgente.</p><div class="ft-zones">'+
  (detail?zones.map(k=>[k,counts.get(k)||new Map()]):[...counts].filter(([,v])=>v.size)).sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0],'pt')).map(([k,v])=>'<button data-zone="'+k+'" aria-pressed="'+((parishes?f:detail?m:d)===k)+'"><i style="background:'+(colors[worst(v)]||'#dae3ec')+'"></i>'+k+' · '+v.size+'</button>').join('')+'</div>'+
  '<button data-reset>Ver Portugal</button> <button data-list>Ver lista ↓</button></div>';
  const scope=[d,m,f].filter(Boolean).join(' · ')||'Portugal';
  const panel=document.createElement('div');
  panel.className='ft-download';
  panel.innerHTML='<div><b>Exportar · '+scope+'</b><p>Usa a zona e a pesquisa, independentemente da cor selecionada.</p></div>'+
   '<select aria-label="Tipo de exportação" data-export>'+Object.entries(exportsPT).map(([k,label])=>'<option value="'+k+'" '+(type===k?'selected':'')+'>'+label+'</option>').join('')+'</select>'+
   '<input type="month" aria-label="Mês de manutenção" placeholder="AAAA-MM" min="1900-01" max="2100-12">'+
   '<button type="button" data-save>Descarregar CSV</button><small role="status"></small>';
  el.append(panel);
  const input=panel.querySelector('input'),save=panel.querySelector('button');
  input.value=month;
  function preview(){
   input.hidden=type!=='month';
   const items=reportRows(local,type,month);
   save.disabled=!items.length;
   panel.querySelector('small').textContent=(items.length?items.length+(items.length===1?' registo':' registos'):'Sem registos')+
    (type==='month'?' · Inclui previsões pela periodicidade até ao fim do contrato.':type==='expired'?' · Uma linha por contrato e instalação.':' · Uma linha por equipamento e plano.');
   save.onclick=()=>{
    if(items.length&&allowedNow())download(items,type,scope,month,name)
   }
  }
  input.oninput=()=>{month=input.value;preview()};
  panel.querySelector('select').onchange=e=>{type=e.target.value;preview()};
  panel.onchange=e=>e.stopPropagation();
  preview();
  function select(v){
   if(parishes)f=f===v?'':v;
   else if(detail){m=m===v?'':v;f='';zoom=1}
   else{d=v;m=f='';zoom=1}
  }
  const pan=el.querySelector('.ft-pan');
  function scale(){
   const svg=pan.querySelector('svg');
   svg.style.width=zoom*100+'%';
   svg.style.maxHeight=zoom===1?'var(--ft-map-height)':'none'
  }
  scale();
  if(previous&&zoom>1)pan.scrollTo(...offset);
  el.onclick=e=>{
   const b=e.target.closest('[data-zone],[data-state],[data-reset],[data-list],[data-favorite],[data-home],[data-back],[data-zoom],[data-retry]');if(!b)return;
   if(b.dataset.zoom){
    zoom=Math.min(4,Math.max(1,zoom+Number(b.dataset.zoom)*.5));
    scale();return
   }
   if(b.hasAttribute('data-list'))return el.nextElementSibling.scrollIntoView({block:'start'});
   if(b.hasAttribute('data-favorite')){
    const next=favorite===d?'':d;
    try{
     if(next)localStorage.setItem(prefKey,next);else localStorage.removeItem(prefKey);
     favorite=next
    }catch{alert('Não foi possível guardar a preferência neste navegador.');return}
   }else if(b.hasAttribute('data-back')){m=f='';zoom=1}
   else if(b.hasAttribute('data-retry'))failed='';
   else if(b.hasAttribute('data-home')){d=favorite;m=f='';zoom=1}
   else if(b.hasAttribute('data-reset')){d=m=f=status='';zoom=1}
   else if(b.hasAttribute('data-state'))status=b.dataset.state;
   else select(b.dataset.zone);
   update();
   if(b.hasAttribute('data-zone')&&!b.closest('svg')&&b.tagName==='BUTTON'&&el.getBoundingClientRect().top<0)el.scrollIntoView({block:'start'})
  };
  el.onchange=e=>{
   const s=e.target;
   if(s.dataset.choose==='date'){validity=!!s.selectedIndex;status=''}
   else if(s.dataset.choose==='district'){d=s.value;m=f='';zoom=1}
   else if(s.dataset.choose==='parish')f=s.value;
   else {m=s.value;f='';zoom=1}
   update()
  };
  return r=>filtered.has(r)||(!r.c&&!d&&!status&&!validity)
 }
 return {draw,prepare}
}
})();
