const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync('app-principal.js','utf8');
function fn(name){const start=source.search(new RegExp('        (?:async )?function '+name+'\\('));assert(start>=0,name);const lineEnd=source.indexOf('\n',start);if(source.slice(start,lineEnd).trim().endsWith('}'))return source.slice(start,lineEnd);const end=source.indexOf('\n        }',start);return source.slice(start,end+10)}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_BINARY||undefined,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 const html=fs.readFileSync('index.html','utf8');
 const section=html.slice(html.indexOf('<div id="secao-agenda-obras"'),html.indexOf('<!-- ARMAZÉM: Stock / Artigos -->',html.indexOf('<div id="secao-agenda-obras"')));
 await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">'+section.replace('class="section-container"','class="section-container" style="display:block"'));
 await page.addStyleTag({path:'styles.css'});
 await page.addScriptTag({content:`
 var usuarioLogado={role:'admin',id:'a'},_agendaSelecaoModerna=null,_agendaVistaObras='semana',_semanaAgenda=new Date('2026-12-16T12:00:00').getTime(),calls=[];
 var dados={ponto:[{adminId:'a',servicoId:'multi',funcionarioId:'t1',data:'2026-12-15',entrada:'08:00',saida:'17:00'},{adminId:'a',servicoId:'multi',funcionarioId:'t1',data:'2026-12-16',entrada:'08:00',saida:'12:00'},{adminId:'a',servicoId:'multi',funcionarioId:'t2',data:'2026-12-16',entrada:'08:00'}]};
 const jobs=[{id:'multi',adminId:'a',obraId:'w',data:'2026-12-15',duracaoDias:4,status:'em andamento',funcionariosIds:['t1','t2'],numeroRegisto:'OS-MULTI',clienteId:'c',localId:'l1'}, {id:'one',adminId:'a',data:'2026-12-16',hora:'15:15',duracao:45,status:'pendente',funcionarioId:'t1',numeroRegisto:'OS-ONE',clienteId:'c',localId:'l2',contratoId:'ct'}];
 dados.clientes=[{id:'c',adminId:'a'}];dados.locais=[{id:'l1',adminId:'a',clienteId:'c'},{id:'l2',adminId:'a',clienteId:'c'}];
 dados.contratos=[{id:'ct',adminId:'a',clienteId:'c',localId:'l2',numero:'CT-123'},{id:'ct2',adminId:'a',clienteId:'c',localId:'l1',numero:'CT-456'},{id:'ct3',adminId:'a',clienteId:'c',localId:'l1',numero:'CT-789'},{id:'foreign',adminId:'b',clienteId:'c',localId:'l1',numero:'SECRET'},{id:'expired',adminId:'a',clienteId:'c',localId:'l1',numero:'OLD',validadeContrato:'2026-01-01'}];
 const pessoas=[{id:'t1',nome:'Vanda Ribeiro'},{id:'t2',nome:'João Silva'}]; dados.servicos=jobs; dados.pedidos=[];
 const _pessoasTenantAg=()=>pessoas, _calcularConflitos=()=>new Set();
 function renderAgendaDia(cont){cont.innerHTML='legacy';calls.push('legacy-day');} function renderAgendaMes(){calls.push('legacy-month');} function renderAgendaGantt(){calls.push('legacy-gantt');}
 const _tenantId=()=> 'a',getDataHoje=()=> '2026-12-16',_nomeClienteOS=()=> 'Churrasqueira Jaime',_agendaLocalInstalacao=()=> 'LOJA 30',_tipoOSResumoDetalhado=s=>s.obraId?'Obra — TESTE':'OS',obterNomeFuncionario=id=>id,_osBloqueada=s=>s.status==='concluído',abrirVerOS=id=>calls.push('open:'+id),abrirModal=(t,id)=>calls.push('edit:'+id),abrirEditarAtribuidosOS=id=>calls.push('assign:'+id),novaOSNoDia=d=>calls.push('new:'+d);
 ${['_segundaDaSemana','_fmtDataAg','_horaMin','_ordenarPorHora','_osFimPlaneado','_agendaDataConclusao','_osDiaPlaneado','_agendaEstadoDia','_agendaFiltroDia','escapeHtmlSimples','escapeArgumentoEvento','_agendaModernaEstado','_agendaModernaSegmentos','_contratoLocalIds','_contratoAbrangeLocal','_contratosDaInstalacao','_agendaContratos','_agendaContratoTexto','_agendaContratoHTML','_renderAgendaModerna','_aplicarFiltrosAgenda','_estadoOSAgenda','_prepararFeriasAgenda','renderizarAgendaObras','_escolherVistaAgendaObras','_atualizarSeletorVistaAgenda','agendaObrasSemana','prepararAgendaObras','agendaDragStart','agendaDragEnd','agendaDragOver','agendaDragLeave','agendaDrop','agendaDropGantt'].map(fn).join('\n')}
 var _agendaDragId=null,saves=0,notices=[],alerts=[];
 const guardarDados=()=>saves++, _bloquearSeAusenteEmOS=()=>false, _notificarAlteracaoOS=(s,d,h,ids)=>notices.push({id:s.id,d,h,ids}),tgEscolher=async()=>null;
 alert=x=>alerts.push(x);
 function render(v){_agendaVistaObras=v;renderizarAgendaObras();} prepararAgendaObras();
 `});
 await page.evaluate(()=>render('semana'));
 assert.equal(await page.locator('.agm-details').isVisible(),false);
 await page.locator('.agm-head-select[data-agm-date="2026-12-16"]').click();
 assert.match(await page.locator('.agm-details').innerText(),/OS-ONE/);
 assert.match(await page.locator('.agm-details').innerText(),/CT-123/);
 await page.locator('.agm-head-select[data-agm-date="2026-12-16"]').click();
 assert.equal(await page.locator('.agm-details').isVisible(),false);
 await page.locator('.agm-head-select[data-agm-date="2026-12-17"]').click();
 assert.match(await page.locator('.agm-details').innerText(),/Sem ordens|OS-MULTI/);
 await page.locator('#agendaObrasLabel').click();
 assert.equal(await page.locator('.agm-details').isVisible(),false);
 // Real desktop drag on the same day. Existing duration and assignment must survive.
 const target=page.locator('.agm-cell[data-agm-cell-day="2026-12-16"][ondrop*="14:00"]');
 await page.locator('.agm-main [data-agm-select="one"]').dragTo(target);
 assert.deepEqual(await page.evaluate(()=>({data:jobs[1].data,hora:jobs[1].hora,duracao:jobs[1].duracao,tech:jobs[1].funcionarioId,saves,notice:notices[0]})),{data:'2026-12-16',hora:'14:00',duracao:45,tech:'t1',saves:1,notice:{id:'one',d:'2026-12-16',h:'15:15',ids:['t1']}});
 // Restore fixture so the remaining regression checks retain their original expected values.
 await page.evaluate(()=>{jobs[1].hora='15:15';render('semana')});
 assert.equal(await page.locator('.agm-span').count(),1);
 assert.match(await page.locator('.agm-span').innerText(),/CT-456 · CT-789/);
 assert.equal(await page.locator('.agm-main [data-agm-select="one"] .agenda-os-contract').innerText(),'N.º contrato: CT-123');
 assert.equal(await page.locator('.agm-day-state').count(),4);
 assert.equal(await page.locator('.agm-day-state').nth(1).innerText(),'Em andamento');
 await page.locator('.agm-day-state').nth(1).click();
 assert.match(await page.locator('.agm-details').innerText(),/LOJA 30/);
 await page.getByRole('button',{name:'Abrir OS'}).click();
 assert.deepEqual(await page.evaluate(()=>calls),['open:multi']);
 await page.screenshot({path:'/tmp/agenda-modern-week.png'});
 await page.locator('#agVistaSeletor [data-vista=gantt]').click();
 assert.equal(await page.locator('.agm-span').count(),2);
 assert.equal(await page.locator('.agm-person').nth(0).locator('.agm-day-state').nth(1).innerText(),'Terminado por hoje');
 assert.equal(await page.locator('.agm-person').nth(1).locator('.agm-day-state').nth(1).innerText(),'Em andamento');
 await page.screenshot({path:'/tmp/agenda-modern-gantt.png'});
 await page.evaluate(()=>{_semanaAgenda=new Date('2026-12-16T12:00:00').getTime();render('dia')});
 assert.equal(await page.locator('.agm-event[data-agm-select="multi"]').count(),2);
 assert.match(await page.locator('.agm-event[data-agm-select="one"]').innerText(),/15:15 – 16:00/);
 await page.screenshot({path:'/tmp/agenda-modern-day.png'});
 await page.locator('#agVistaSeletor [data-vista=mes]').click();
 assert.equal(await page.locator('.agm-month-day').count(),35);
 assert.equal(await page.locator('.agm-span').count(),1);
 await page.locator('.agm-date[data-agm-date="2026-12-16"]').click();
 assert.match(await page.locator('.agm-details').innerText(),/OS-ONE/);
 await page.screenshot({path:'/tmp/agenda-modern-month.png'});
 await page.locator('#ag_filtro_pesquisa').fill('CT-123');
 assert.equal(await page.locator('.agm-span').count(),0);
 assert.equal(await page.locator('.agm-event[data-agm-select="one"]').count(),2); // one in month, one in selected-date details
 await page.locator('#ag_filtro_pesquisa').fill('');
 await page.locator('#ag_filtro_tipo').selectOption('obra');
 assert.equal(await page.locator('.agm-span').count(),1);
 assert.equal(await page.locator('.agm-event[data-agm-select="one"]').count(),0);
 await page.locator('#ag_filtro_tipo').selectOption('__todos');
 for (const width of [1600,1200,900]) {
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>render('semana'));
   const measure=await page.evaluate(()=>{const main=document.querySelector('.agm-main'),panel=document.querySelector('.agm-details'),r=main.getBoundingClientRect(),p=panel.getBoundingClientRect();return {left:r.left,right:r.right,panelRight:p.right,viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth};});
   assert(measure.left>=0 && measure.right<=width+1 && measure.panelRight<=width+1,JSON.stringify(measure));
   assert(measure.scrollWidth<=width+1,JSON.stringify(measure));
 }
 await page.setViewportSize({width:820,height:1180});
 await page.evaluate(()=>render('dia'));
 assert((await page.evaluate(()=>calls)).includes('legacy-day'));
 await page.setViewportSize({width:1600,height:1000});
 await page.evaluate(()=>{usuarioLogado.role='funcionario';usuarioLogado.id='t1';render('dia')});
 assert.equal((await page.evaluate(()=>calls)).filter(x=>x==='legacy-day').length,2);
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS four layouts, multi-day span, per-technician states, exact schedule, detail actions, month selection');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
