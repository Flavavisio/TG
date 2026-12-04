/* Inquéritos independentes por OS: ligação, dashboard e histórico do cliente. */
(function(){
'use strict';
if(window.TGOSSurveys)return;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const user=()=>typeof usuarioLogado!=='undefined'?usuarioLogado:null;
const tenant=()=>['admin','subadmin'].includes(user()?.role)?String(user().adminId||user().id):null;
const records=()=>typeof dados==='undefined'?{}:dados||{};
const yes=()=>tenant()&&typeof supa!=='undefined'&&!!supa?.from;
const base=location.origin+location.pathname.replace(/[^/]*$/,'')+'inquerito-satisfacao.html?token=';
const label=n=>Number(n)<=2?'Insatisfeito':Number(n)===3?'Neutro':'Satisfeito';
const stamp=v=>v?new Date(v).toLocaleDateString('pt-PT'):'—';
const completedOS=id=>(records().servicos||[]).find(os=>
 os.status==='concluído'&&String(os.id)===String(id)&&String(os.adminId)===tenant());
let cache={owner:'',at:0,items:[]},warned='';
async function fetchRows(force=false){
 const t=tenant();if(!yes())return [];
 if(!force&&cache.owner===t&&Date.now()-cache.at<20000)return cache.items;
 const {data,error}=await supa.from('inqueritos_satisfacao_os').select('*').eq('admin_id',t).order('criado_em',{ascending:false}).limit(2000);
 if(error)throw error;
 cache={owner:t,at:Date.now(),items:data||[]};return cache.items;
}
function surveyUrl(row){return base+encodeURIComponent(row.token);}
function uuidToken(){
 const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
async function linkForOS(osId){
 if(!yes())throw Error('Não tem permissões para gerar o link.');
 const os=completedOS(osId);
 if(!os?.clienteId)throw Error('O inquérito só está disponível para uma OS concluída com cliente.');
 const existing=(await fetchRows()).find(r=>String(r.servico_id)===String(os.id));
 if(existing){
  if(new Date(existing.expira_em).getTime()<Date.now())throw Error('O link desta OS expirou. É necessário criar um novo inquérito.');
  return existing;
 }
 const snapshot=await window.TGSurveyConfig?.snapshot();
 if(!snapshot)throw Error('Não foi possível carregar a configuração do inquérito.');
 const payload={admin_id:tenant(),servico_id:os.id,cliente_id:os.clienteId,token:uuidToken(),formulario_snapshot:snapshot};
 const {data,error}=await supa.from('inqueritos_satisfacao_os').insert(payload).select('*').single();
 if(error){
   const rows=await fetchRows(true);const other=rows.find(r=>String(r.servico_id)===String(os.id));
   if(other)return other;
   throw Error(error.message||'Não foi possível gerar o link.');
 }
 cache.at=0;return data;
}
function shareDialog(link){
 document.getElementById('tgSurveyShare')?.remove();
 const overlay=document.createElement('div');overlay.id='tgSurveyShare';overlay.className='tg-sat-warning';
 overlay.innerHTML='<div class="tg-sat-warning-card" role="dialog" aria-modal="true" aria-label="Enviar inquérito"><h3 style="color:#183b69"><i class="fas fa-star"></i> Enviar inquérito ao cliente</h3><p>Copie o link ou abra o WhatsApp para enviar o inquérito relativo a esta OS.</p><label for="tgSurveyLink">Ligação do inquérito</label><input id="tgSurveyLink" style="width:100%;padding:10px;border:1px solid #cad5e4;border-radius:8px;margin:8px 0" readonly><div style="display:flex;gap:9px;flex-wrap:wrap"><button type="button" class="btn btn-outline" data-share-copy>Copiar link</button><button type="button" class="btn btn-success" data-share-whatsapp>WhatsApp</button><button type="button" class="btn" data-share-close>Fechar</button></div></div>';
 document.body.append(overlay);const input=overlay.querySelector('#tgSurveyLink');input.value=link;
 overlay.querySelector('[data-share-close]').addEventListener('click',()=>overlay.remove());
 overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.remove();});
 overlay.querySelector('[data-share-copy]').addEventListener('click',async()=>{
  try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(link);else{input.select();if(!document.execCommand('copy'))throw Error('Cópia indisponível');}toast('Link copiado.');}
  catch(e){input.focus();input.select();toast('Selecione e copie o link apresentado.',true);}
 });
 overlay.querySelector('[data-share-whatsapp]').addEventListener('click',()=>{
  const message='Obrigado pela sua confiança. Agradecemos a sua avaliação do serviço realizado: '+link;
  window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
 });
 input.focus();input.select();
}
async function copyLink(osId,button){
 const isCurrent=()=>!button||button.isConnected&&!!button.closest('#modalGenericoOverlay.open.modal-veros');
 if(button)button.disabled=true;
 try{
  const row=await linkForOS(osId);
  if(isCurrent()&&completedOS(osId))shareDialog(surveyUrl(row));
 }catch(e){if(isCurrent())toast(e.message||'Erro ao gerar link.',true);}
 finally{if(button)button.disabled=false;}
}
function toast(message,error=false){
 let node=document.getElementById('tg-survey-toast');if(!node){node=document.createElement('div');node.id='tg-survey-toast';document.body.append(node);}
 node.textContent=message;node.className=error?'tg-survey-toast is-error':'tg-survey-toast';node.hidden=false;
 clearTimeout(window.__tgSurveyToastTimer);window.__tgSurveyToastTimer=setTimeout(()=>node.hidden=true,6500);
}
function mountOS(){
 const slot=document.querySelector('#modalGenericoOverlay.open.modal-veros [data-survey-os-slot]');
 if(!slot)return;
 const osId=slot.dataset.surveyOsSlot;
 if(!yes()||!completedOS(osId)){
  slot.replaceChildren();
  return;
 }
 if(slot.firstElementChild)return;
 const host=document.createElement('div');
 host.className='tg-survey-actions';
 host.dataset.surveyOsAction='';
 slot.append(host);
 host.innerHTML='<strong><i class="fas fa-star"></i> Inquérito de satisfação</strong><p>Envie um link personalizado ao cliente após a intervenção.</p><button type="button" class="btn btn-outline" data-sat-os-button>Enviar inquérito</button><button type="button" class="btn btn-outline" data-sat-view-response disabled>Ver resposta</button><small data-sat-os-state>Inquérito respondido: Não</small>';
 const send=host.querySelector('[data-sat-os-button]');
 send.addEventListener('click',()=>copyLink(osId,send));
 host.querySelector('[data-sat-view-response]').addEventListener('click',()=>showOSResponse(osId));
 fetchRows(true).then(rows=>{
  if(!host.isConnected)return;
  const row=rows.find(r=>String(r.servico_id)===osId);
  const answered=!!row?.respondido_em;
  host.querySelector('[data-sat-os-state]').textContent='Inquérito respondido: '+(answered?'Sim':'Não');
  host.querySelector('[data-sat-view-response]').disabled=!answered;
  send.disabled=answered;
  send.textContent=answered?'Já respondido':'Enviar inquérito';
 }).catch(()=>{if(host.isConnected)host.querySelector('[data-sat-os-state]').textContent='Não foi possível consultar o estado';});
}
function customerName(id){return (records().clientes||[]).find(x=>String(x.id)===String(id)&&String(x.adminId)===tenant())?.nome||'Cliente';}
function rowsForCustomer(rows,id){return rows.filter(r=>String(r.cliente_id)===String(id));}
function technician(os){return (records().funcionarios||[]).find(p=>p.id===os?.funcionarioId)?.nome||(records().encarregados||[]).find(p=>p.id===os?.funcionarioId)?.nome||'—';}
function showOSResponse(osId){
 if(!tenant())return;
 const os=completedOS(osId);
 if(!os)return;
 const overlay=document.createElement('div');overlay.className='tg-sat-warning';overlay.id='tgOsSurveyResponse';
 const frame=document.createElement('div');frame.className='tg-sat-warning-card tg-sat-response-dialog';
 frame.setAttribute('role','dialog');frame.setAttribute('aria-modal','true');frame.setAttribute('aria-label','Resposta ao inquérito da OS');
 frame.innerHTML='<h3 style="color:#173b68"><i class="fas fa-star"></i> Inquérito da OS '+esc(os.numeroRegisto||os.id)+'</h3><div data-os-survey-response><p>A carregar resposta do cliente…</p></div><button type="button" class="btn btn-outline" data-os-survey-close>Fechar</button>';
 overlay.append(frame);document.getElementById('tgOsSurveyResponse')?.remove();document.body.append(overlay);
 const close=()=>overlay.remove();
 frame.querySelector('[data-os-survey-close]').addEventListener('click',close);
 overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
 fetchRows(true).then(rows=>{
  if(!overlay.isConnected)return;
  const row=rows.find(r=>String(r.servico_id)===String(os.id));
  const target=frame.querySelector('[data-os-survey-response]');
  target.innerHTML=row?.respondido_em?rowHtml(row):'<p>O inquérito ainda não foi respondido.</p>';
 }).catch(()=>{if(overlay.isConnected)frame.querySelector('[data-os-survey-response]').textContent='Não foi possível carregar a resposta.';});
}
function rowHtml(r){
 const os=(records().servicos||[]).find(x=>String(x.id)===String(r.servico_id));
 const rating=r.avaliacao_geral;const mark=rating===null?'<span class="tg-sat-pill">Pendente</span>':'<span class="tg-sat-pill '+(rating<=2?'bad':'good')+'">'+rating+'/5 · '+label(rating)+'</span>';
 return '<article class="tg-sat-record"><div class="tg-sat-record-head"><strong>OS '+esc(os?.numeroRegisto||r.servico_id||'apagada')+'</strong>'+mark+'</div><div class="tg-sat-record-meta">'+esc(stamp(os?.data||r.criado_em))+' · Técnico: '+esc(technician(os))+'</div>'+
 (r.respondido_em?'<div class="tg-sat-five">'+
 surveyQuestionsFor(r).map(q=>{
  const value=surveyAnswer(r,q),observation=negativeObservation(r,q,value);
  return '<span>'+esc(q.label)+': <b>'+esc(value==null?'—':displayAnswer(value)+(q.type==='rating'?'/5':''))+'</b>'+
   (observation?'<small class="tg-sat-observation">'+esc(observation)+'</small>':'')+'</span>';
 }).join('')+
 '</div><p>'+esc(r.comentario||'Sem comentários.')+'</p><small>Respondido em '+esc(stamp(r.respondido_em))+'</small>':'<p>A aguardar resposta do cliente.</p>')+'</article>';
}
async function openCustomer(id){
 const container=document.getElementById('wsClienteConteudo');if(!container||!yes())return;
 container.innerHTML='<div class="tg-sat-wait">A carregar avaliações do cliente…</div>';
 try{
  const rows=rowsForCustomer(await fetchRows(true),id);
  if(!container.isConnected||document.getElementById('wsClienteOverlay')?.dataset.clienteAtual!==id)return;
  const rated=rows.filter(x=>x.respondido_em);const negatives=rated.filter(x=>x.avaliacao_geral<=2);
  container.innerHTML='<section class="tg-sat-client"><header><div><small>FICHA DO CLIENTE</small><h2>Satisfação</h2><p>'+esc(customerName(id))+'</p></div><span>'+rated.length+' avaliações · '+negatives.length+' negativas</span></header>'+
  (rows.length?rows.map(rowHtml).join(''):'<p>Este cliente ainda não tem inquéritos de satisfação associados a OS.</p>')+'</section>';
 }catch(e){container.innerHTML='<p class="tg-sat-error">Não foi possível consultar a satisfação. '+esc(e.message)+'</p>';}
}
let tabObservedOverlay=null;
let tabObserver=null;
function observeClientNavigation(){
 const overlay=document.getElementById('wsClienteOverlay');
 if(!overlay||overlay===tabObservedOverlay)return;
 tabObserver?.disconnect();
 tabObservedOverlay=overlay;
 tabObserver=new MutationObserver(mutations=>{
  // Executa no microtask da alteração do DOM, antes do próximo desenho.
  if(!tenant()||!overlay.isConnected||!overlay.classList.contains('open'))return;
  if(!mutations.some(m=>m.type==='childList'&&(m.addedNodes.length||m.removedNodes.length)))return;
  if(!overlay.querySelector('[data-tg-survey-tab]'))injectCustomerTab();
 });
 tabObserver.observe(overlay,{childList:true,subtree:true});
}
function injectCustomerTab(){
 const overlay=document.getElementById('wsClienteOverlay');if(!overlay||!tenant())return;
 observeClientNavigation();
 const buttons=[...overlay.querySelectorAll('button,[role="tab"]')];
 const summary=buttons.find(x=>/^(resumo|visão geral)$/i.test(x.textContent.trim())||x.dataset.aba==='resumo');
 const history=buttons.find(x=>/^hist[oó]rico$/i.test(x.textContent.trim())||x.dataset.aba==='historico');
 const reference=summary||history;if(!reference||overlay.querySelector('[data-tg-survey-tab]'))return;
 const tab=document.createElement('button');tab.type='button';tab.className=reference.className;tab.dataset.tgSurveyTab='';tab.dataset.aba='satisfacao';tab.innerHTML='<i class="fas fa-star"></i> Satisfação';
 if(overlay.dataset.abaAtual==='satisfacao')tab.classList.add('ativo','active');
 if(summary)summary.after(tab);else history.before(tab);
 tab.addEventListener('click',event=>{
  event.preventDefault();event.stopPropagation();
  const id=overlay.dataset.clienteAtual;if(!id)return;
  overlay.dataset.abaAtual='satisfacao';
  buttons.forEach(x=>x.classList.remove('ativo','active'));tab.classList.add('ativo','active');
  openCustomer(id);
 });
}
const surveyQuestions=[
 ['avaliacao_tecnico','Atendimento e profissionalismo do técnico'],
 ['avaliacao_execucao','Qualidade da execução do serviço ou obra'],
 ['avaliacao_pontualidade','Pontualidade e cumprimento dos horários'],
 ['avaliacao_limpeza','Organização e limpeza no final da intervenção'],
 ['avaliacao_geral','Satisfação geral com o serviço']
].map(([id,label])=>({id,label,type:'rating'}));
function surveyQuestionsFor(row){
 const questions=row.formulario_snapshot?.perguntas;
 return Array.isArray(questions)&&questions.length?questions.filter(q=>q?.id&&q.label&&['rating','yesno','text'].includes(q.type)):surveyQuestions;
}
function surveyAnswer(row,question){
 return Object.hasOwn(row,question.id)?row[question.id]:row.respostas_personalizadas?.[question.id];
}
const displayAnswer=value=>value===true?'Sim':value===false?'Não':value??'';
const negativeRating=(question,value)=>question.type==='rating'&&[1,2].includes(Number(value));
function negativeObservation(row,question,value){
 return negativeRating(question,value)?row.respostas_personalizadas?.['$observacoes_negativas']?.[question.id]||'':'';
}
async function fetchAnsweredRows(company){
 const fields=['id','cliente_id','servico_id','respondido_em','comentario','formulario_snapshot','respostas_personalizadas',
  ...surveyQuestions.map(q=>q.id),'os:servicos(numero_registo,data,funcionario_id,admin_id)','cliente:clientes(nome,admin_id)'];
 const query=supa.from('inqueritos_satisfacao_os').select(fields.join(',')).eq('admin_id',company)
  .not('respondido_em','is',null).order('respondido_em',{ascending:false}).order('id');
 const {data,error}=await _buscarPaginadoGenerico(query);
 if(error)throw error;
 return data;
}
function answerExportRows(rows,company,focused){
 const result=[];
 for(const row of rows){
  const os=String(row.os?.admin_id)===company?row.os:null;
  const customer=String(row.cliente?.admin_id)===company?row.cliente.nome:customerName(row.cliente_id);
  const meta=[row.id,os?.numero_registo||row.servico_id||'',os?.data||'',customer,row.cliente_id,
   technician({funcionarioId:os?.funcionario_id}),row.respondido_em,row.avaliacao_geral];
  for(const question of surveyQuestionsFor(row)){
   const value=surveyAnswer(row,question);
   const negative=negativeRating(question,value);
   const text=question.type==='text'&&typeof value==='string'&&value.trim();
   if(focused&&!negative&&!text)continue;
   result.push([...meta,question.label,displayAnswer(value),negative?'Sim':'',negativeObservation(row,question,value),'']);
  }
  if(row.comentario?.trim())result.push([...meta,'Comentários ou sugestões','','','',row.comentario]);
 }
 return result;
}
function downloadAnswers(rows,filename){
 const columns=['ID do inquérito','OS','Data da OS','Cliente','ID do cliente','Técnico','Data da resposta','Nota geral',
  'Pergunta','Resposta','Nota negativa','Observação da nota negativa','Comentários ou sugestões'];
 const cell=value=>'"'+String(value??'').replace(/^(?:[\s\uFEFF]*[=+@-]|[\t\r\n])/,"'$&").replace(/"/g,'""')+'"';
 const csv='\uFEFF'+[columns,...rows].map(row=>row.map(cell).join(';')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
 const link=document.createElement('a');
 link.href=url;link.download=filename;
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function expandSurveyDashboard(){
 if(!yes())return;
 const company=tenant(),actor=user()?.id;
 document.getElementById('tgSurveyDashboardModal')?.remove();
 const overlay=document.createElement('div');
 overlay.id='tgSurveyDashboardModal';overlay.className='tg-sat-warning tg-os-survey-modal';
 const panel=document.createElement('div');
 panel.className='tg-os-survey-modal-panel';
 panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
 panel.setAttribute('aria-label','Detalhes de satisfação dos inquéritos');
 panel.innerHTML='<header><div><small>INQUÉRITOS DAS ORDENS DE SERVIÇO</small><h2>Satisfação dos Inquéritos</h2><p>Classificações de cada pergunta, exclusivamente de inquéritos respondidos por link.</p></div><button type="button" data-survey-modal-close aria-label="Fechar">✕</button></header><div data-survey-modal-content> A carregar avaliações… </div>';
 overlay.append(panel);document.body.append(overlay);
 const close=()=>{document.removeEventListener('keydown',escape);overlay.remove();};
 panel.querySelector('[data-survey-modal-close]').addEventListener('click',close);
 overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
 const escape=e=>{if(e.key==='Escape')close();};
 document.addEventListener('keydown',escape);
 panel.querySelector('[data-survey-modal-close]').focus();
 try{
  const rows=await fetchAnsweredRows(company);
  const canAccess=()=>overlay.isConnected&&tenant()===company&&user()?.id===actor;
  if(!canAccess()){close();return;}
  const content=panel.querySelector('[data-survey-modal-content]');
  const groups=new Map();
  for(const row of rows){
   for(const q of surveyQuestionsFor(row)){
    const key=q.id+':'+q.label+':'+q.type;
    if(!groups.has(key))groups.set(key,{id:q.id,title:q.label,type:q.type,values:[]});
    const v=surveyAnswer(row,q);
    if(v!==undefined&&v!==null&&v!=='')groups.get(key).values.push(v);
   }
  }
  const all=[...groups.values()];
  content.innerHTML='<div class="tg-os-survey-modal-summary"><strong>'+rows.length+'</strong> inquéritos respondidos · '+all.length+' perguntas / versões</div>'+
  '<div class="tg-os-survey-export"><button type="button" class="btn btn-outline" data-survey-export-all>Descarregar todas as respostas (CSV)</button>'+
  '<button type="button" class="btn btn-outline" data-survey-export-focused>Descarregar negativas e sugestões (CSV)</button></div>'+
  '<div class="tg-os-survey-question-grid">'+all.map(q=>{
   const valid=q.type==='rating'?q.values.map(Number).filter(n=>Number.isInteger(n)&&n>=1&&n<=5):q.values;
   const avg=q.type==='rating'&&valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:0;
   const counts=q.type==='rating'?[1,2,3,4,5].map(n=>valid.filter(v=>v===n).length):q.type==='yesno'?[valid.filter(v=>v===false).length,valid.filter(v=>v===true).length]:[];
   const names=q.type==='rating'?['1 ★','2 ★','3 ★','4 ★','5 ★']:['Não','Sim'];
   const max=Math.max(1,...counts);
   const title=q.type==='rating'?(valid.length?avg.toLocaleString('pt-PT',{minimumFractionDigits:1,maximumFractionDigits:1}):'—')+' / 5':
     valid.length+' respostas';
   return '<section class="tg-os-survey-question"><div class="tg-os-survey-question-top"><strong>'+esc(q.title)+'</strong><b>'+esc(title)+'</b></div>'+
     (q.type==='text'?'<p class="tg-sat-source">Pergunta de texto livre: apenas o total de respostas é apresentado neste resumo.</p>':
       '<div class="tg-os-survey-question-chart">'+counts.map((n,i)=>'<div class="tg-os-survey-question-row"><small>'+esc(names[i])+'</small><div class="tg-os-survey-bar-track"><div class="tg-os-survey-bar-fill rating-'+(q.type==='rating'?i+1:3+i*2)+'" style="width:'+(100*n/max)+'%"></div></div><span>'+n+'</span></div>').join('')+'</div>')+'</section>';
  }).join('')+'</div>'+
  '<p class="tg-sat-source">O CSV de negativas e sugestões inclui notas 1 e 2, as respetivas observações, respostas de texto livre e comentários gerais.</p>';
  const allButton=content.querySelector('[data-survey-export-all]');
  const focusedButton=content.querySelector('[data-survey-export-focused]');
  allButton.disabled=!rows.length;
  focusedButton.disabled=!rows.some(row=>row.comentario?.trim()||surveyQuestionsFor(row).some(q=>{
   const answer=surveyAnswer(row,q);
   return negativeRating(q,answer)||q.type==='text'&&typeof answer==='string'&&answer.trim();
  }));
  for(const [button,focused,filename] of [
   [allButton,false,'inqueritos-satisfacao.csv'],
   [focusedButton,true,'inqueritos-negativas-e-sugestoes.csv']
  ])button.addEventListener('click',()=>{
   if(canAccess())downloadAnswers(answerExportRows(rows,company,focused),filename);
  });
 }catch(e){if(overlay.isConnected)panel.querySelector('[data-survey-modal-content]').textContent='Não foi possível carregar as avaliações. Tente novamente.';}
}
async function dashboard(){
 if(!yes())return;
 const parent=document.getElementById('hdcSatisfacao');if(!parent?.isConnected)return;
 let mount=document.getElementById('tgOsSatisfactionDashboard');
 // Os inquéritos têm um cartão independente, nunca fazem parte do indicador dos Reports.
 if(!mount){
  mount=document.createElement('section');mount.id='tgOsSatisfactionDashboard';mount.className='hdc-card tg-os-satisfaction-card';
  parent.insertAdjacentElement('afterend',mount);
 }
 try{
  const rows=await fetchRows();if(!mount.isConnected)return;
  const rated=rows.filter(r=>r.respondido_em);
  const neg=rated.filter(r=>Number(r.avaliacao_geral)<=2).sort((a,b)=>String(b.respondido_em).localeCompare(String(a.respondido_em)));
  const avg=rated.length?(rated.reduce((acc,r)=>acc+Number(r.avaliacao_geral),0)/rated.length).toFixed(1).replace('.',','):'—';
  const count=Array.from({length:5},(_,i)=>rated.filter(r=>Number(r.avaliacao_geral)===i+1).length);
  const max=Math.max(1,...count);
  mount.innerHTML='<header class="tg-os-survey-heading"><h4><i class="fas fa-chart-column"></i> Satisfação dos Inquéritos</h4><button type="button" class="btn btn-outline" data-sat-expand title="Expandir inquéritos">Expandir <i class="fas fa-expand"></i></button></header>'+
   '<div class="tg-sat-metrics"><span><b>'+rated.length+'</b> respostas</span><span><b>'+avg+'</b> média / 5</span><span class="'+(neg.length?'negative':'')+'"><b>'+neg.length+'</b> negativas</span></div>'+
   '<div class="tg-os-survey-chart" role="img" aria-label="Distribuição das avaliações gerais dos inquéritos por estrelas">'+count.map((n,i)=>'<div class="tg-os-survey-bar-row"><span>'+String(i+1)+' ★</span><div class="tg-os-survey-bar-track"><div class="tg-os-survey-bar-fill rating-'+String(i+1)+'" style="width:'+(100*n/max)+'%"></div></div><b>'+n+'</b></div>').join('')+'</div>'+
   '<p class="tg-sat-source">Respostas aos inquéritos das OS · Escala 1 a 5</p>';
  mount.querySelector('[data-sat-expand]')?.addEventListener('click',expandSurveyDashboard);
 }catch(e){mount.textContent='Não foi possível atualizar os inquéritos.';}
}

// A tabela das OS não apresenta coluna de inquéritos; os detalhes pertencem à própria OS.
function removeLegacySurveyColumn(){
 const tbody=document.getElementById('tabelaServicos');
 const table=tbody?.closest('table');
 if(!table)return;
 table.querySelectorAll('[data-sat-os-heading],[data-sat-os-cell]').forEach(el=>el.remove());
}
// Show the most recently ANSWERED survey, not the survey of the most recently
// scheduled OS. Keep the create-OS form untouched until the operator decides.
let warningRequest=0,warningOverlay=null;
function dismissWarning(){
 if(warningOverlay){warningOverlay.remove();warningOverlay=null;}
}
async function warnCustomer(id,select){
 if(!yes()||!id||id===warned)return false;
 const request=++warningRequest;
 dismissWarning();
 try{
  const services=new Map((records().servicos||[]).filter(s=>String(s.adminId)===tenant()).map(s=>[String(s.id),s]));
  const responses=(await fetchRows(true)).filter(r=>String(r.cliente_id)===String(id)&&r.respondido_em)
   .sort((a,b)=>String(b.respondido_em).localeCompare(String(a.respondido_em))
    ||String(b.criado_em||'').localeCompare(String(a.criado_em||'')));
  if(request!==warningRequest||select&&(!select.isConnected||String(select.value)!==String(id)))return false;
  const last=responses[0],rating=Number(last?.avaliacao_geral);
  if(!last||!Number.isFinite(rating)||rating>2)return false;
  const os=services.get(String(last.servico_id));
  const box=document.createElement('div');
  box.className='tg-sat-warning';
  box.innerHTML='<div class="tg-sat-warning-card" role="alertdialog" aria-modal="true" aria-labelledby="tgSatWarningTitle" aria-describedby="tgSatWarningBody" tabindex="-1">'+
   '<h3 id="tgSatWarningTitle"><i class="fas fa-triangle-exclamation"></i> Atenção — último inquérito negativo</h3>'+
   '<p id="tgSatWarningBody">O último inquérito preenchido pelo cliente <strong>'+esc(customerName(id))+
   '</strong> foi de caráter negativo (<strong>'+esc(rating)+'/5</strong>).</p>'+
   '<p>OS '+esc(os?.numeroRegisto||last.servico_id||'apagada')+' · '+esc(stamp(last.respondido_em))+'</p>'+
   (last.comentario?'<p>'+esc(last.comentario)+'</p>':'')+
   '<p>Deseja continuar a registar esta ordem de serviço?</p>'+
   '<div class="tg-sat-warning-actions"><button type="button" class="btn btn-outline" data-sat-cancel>Cancelar</button><button type="button" class="btn btn-primary" data-sat-ok>OK — Continuar</button></div></div>';
  document.body.append(box);warningOverlay=box;
  const cancel=()=>{
   if(warningOverlay!==box)return;
   warned='';
   dismissWarning();
   // Cancel the selected customer rather than saving a new OS.
   // Keep the draft form open so the operator can choose another customer.
   if(select?.isConnected&&String(select.value)===String(id)){
    select.value='';
    select.dispatchEvent(new Event('change',{bubbles:true}));
    select.focus();
   }
  };
  const approve=()=>{if(warningOverlay!==box)return;warned=id;dismissWarning();select?.focus();};
  box.querySelector('[data-sat-cancel]').addEventListener('click',cancel);
  box.querySelector('[data-sat-ok]').addEventListener('click',approve);
  box.addEventListener('click',event=>{if(event.target===box)cancel();});
  const onEscape=event=>{
   if(event.key==='Escape'&&warningOverlay===box){
    event.preventDefault();event.stopPropagation();cancel();
   }
  };
  document.addEventListener('keydown',onEscape,true);
  const originalRemove=box.remove.bind(box);
  box.remove=()=>{document.removeEventListener('keydown',onEscape,true);originalRemove();};
  box.querySelector('[data-sat-cancel]').focus();
  return true;
 }catch(error){
  console.warn('Satisfação: falha a consultar alerta',error);
  return false;
 }
}
function watchCustomerSelect(event){
 if(!tenant())return;
 const target=event.target;if(!(target instanceof HTMLSelectElement))return;
 const id=(target.id||'')+' '+(target.name||'');if(!/cliente/i.test(id)||/filtro|pesquisa/i.test(id))return;
 const value=target.value;
 // Invalidate pending queries when a customer is changed or cleared.
 warningRequest++;dismissWarning();
 if(!(records().clientes||[]).some(c=>String(c.id)===value))return;
 const nearby=target.closest('.modal-overlay,.modal,[role="dialog"],.section-container');
 const text=nearby?.textContent?.slice(0,700)||'';
 if(!/nova ordem|nova os|criar os|ordem de servi|novo servi/i.test(text)&&!target.closest('#modalGenericoOverlay,[id*=modalServ],[id*=modalOS]'))return;
 warned='';
 warnCustomer(value,target);
}
let ticking=false;
function refresh(){
 if(ticking)return;ticking=true;setTimeout(()=>{ticking=false;injectCustomerTab();mountOS();removeLegacySurveyColumn();if(document.getElementById('hdcSatisfacao')&&!document.getElementById('tgOsSatisfactionDashboard'))dashboard();},200);
}
document.addEventListener('change',watchCustomerSelect,true);
document.addEventListener('tg:interface-updated',()=>{cache.at=0;refresh();dashboard();removeLegacySurveyColumn();});
document.addEventListener('click',event=>{
 if(event.target.closest('[data-tg-survey-tab]'))return;
 const action=event.target.closest('button,a,[role="button"]');
 if(action&&/nova os|nova ordem de servi|criar ordem de servi|novo servi/i.test((action.textContent||'').trim())){
  warned='';
  setTimeout(()=>{
   const selectors=[...document.querySelectorAll('select[id*="cliente" i],select[name*="cliente" i]')];
   const visible=selectors.filter(el=>el.getClientRects().length&&el.value&&(records().clientes||[]).some(c=>String(c.id)===String(el.value)));
   const last=visible.at(-1);if(last)warnCustomer(last.value,last);
  },450);
 }
 // Não esperar pelo timeout do clique: o observador repõe o separador antes do paint.
 observeClientNavigation();
 setTimeout(refresh,0);
});
document.addEventListener('DOMContentLoaded',()=>{
 observeClientNavigation();
 refresh();
 setInterval(()=>{if(tenant()){injectCustomerTab();removeLegacySurveyColumn();}if(document.getElementById('hdcSatisfacao'))dashboard();},30000);
});
window.TGOSSurveys={mountOS,linkForOS,copyLink,openCustomer,fetchRows,dashboard,warnCustomer,showOSResponse};
})();
