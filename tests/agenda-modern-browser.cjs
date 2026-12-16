const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync('app-principal.js','utf8');
function fn(name){const start=source.search(new RegExp('        (?:async )?function '+name+'\\('));assert(start>=0,name);const lineEnd=source.indexOf('\n',start);if(source.slice(start,lineEnd).trim().endsWith('}'))return source.slice(start,lineEnd);const end=source.indexOf('\n        }',start);return source.slice(start,end+10)}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_BINARY||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.setContent('<div id="secao-agenda-obras"><span id="agendaObrasLabel"></span><select id="ag_filtro_resp"><option value="__todos">Todos</option></select><select id="ag_filtro_estado"><option value="__todos">Todos</option></select><div id="agendaObrasConteudo"></div></div>');
 await page.addStyleTag({path:'styles.css'});
 await page.addScriptTag({content:`
 var usuarioLogado={role:'admin'},_agendaSelecaoModerna=null,_agendaVistaObras='semana',_semanaAgenda=new Date('2026-12-16T12:00:00').getTime(),calls=[];
 var dados={ponto:[{adminId:'a',servicoId:'multi',funcionarioId:'t1',data:'2026-12-15',entrada:'08:00',saida:'17:00'},{adminId:'a',servicoId:'multi',funcionarioId:'t1',data:'2026-12-16',entrada:'08:00',saida:'12:00'},{adminId:'a',servicoId:'multi',funcionarioId:'t2',data:'2026-12-16',entrada:'08:00'}]};
 const jobs=[{id:'multi',adminId:'a',obraId:'w',data:'2026-12-15',duracaoDias:4,status:'em andamento',funcionariosIds:['t1','t2'],numeroRegisto:'OS-MULTI',clienteId:'c'}, {id:'one',adminId:'a',data:'2026-12-16',hora:'15:15',duracao:45,status:'pendente',funcionarioId:'t1',numeroRegisto:'OS-ONE',clienteId:'c'}];
 const pessoas=[{id:'t1',nome:'Vanda Ribeiro'},{id:'t2',nome:'João Silva'}];
 const _tenantId=()=> 'a',getDataHoje=()=> '2026-12-16',_nomeClienteOS=()=> 'Churrasqueira Jaime',_agendaLocalInstalacao=()=> 'LOJA 30',_tipoOSResumoDetalhado=s=>s.obraId?'Obra — TESTE':'OS',obterNomeFuncionario=id=>id,_osBloqueada=s=>s.status==='concluído',abrirVerOS=id=>calls.push('open:'+id),abrirModal=(t,id)=>calls.push('edit:'+id),abrirEditarAtribuidosOS=id=>calls.push('assign:'+id),novaOSNoDia=d=>calls.push('new:'+d);
 ${['_segundaDaSemana','_fmtDataAg','_horaMin','_ordenarPorHora','_osFimPlaneado','_agendaDataConclusao','_osDiaPlaneado','_agendaEstadoDia','_agendaFiltroDia','escapeHtmlSimples','escapeArgumentoEvento','_agendaModernaEstado','_agendaModernaSegmentos','_renderAgendaModerna'].map(fn).join('\n')}
 function render(v){_agendaVistaObras=v;_renderAgendaModerna(document.getElementById('agendaObrasConteudo'),jobs,getDataHoje(),new Set(),pessoas,()=> '');}
 `});
 await page.evaluate(()=>render('semana'));
 assert.equal(await page.locator('.agm-span').count(),1);
 assert.equal(await page.locator('.agm-day-state').count(),4);
 assert.equal(await page.locator('.agm-day-state').nth(1).innerText(),'Em andamento');
 await page.locator('.agm-day-state').nth(1).click();
 assert.match(await page.locator('.agm-details').innerText(),/LOJA 30/);
 await page.getByRole('button',{name:'Abrir OS'}).click();
 assert.deepEqual(await page.evaluate(()=>calls),['open:multi']);
 await page.screenshot({path:'/tmp/agenda-modern-week.png'});
 await page.evaluate(()=>render('gantt'));
 assert.equal(await page.locator('.agm-span').count(),2);
 assert.equal(await page.locator('.agm-person').nth(0).locator('.agm-day-state').nth(1).innerText(),'Terminado por hoje');
 assert.equal(await page.locator('.agm-person').nth(1).locator('.agm-day-state').nth(1).innerText(),'Em andamento');
 await page.evaluate(()=>render('dia'));
 assert.equal(await page.locator('.agm-event[data-agm-select="multi"]').count(),2);
 assert.match(await page.locator('.agm-event[data-agm-select="one"]').innerText(),/15:15 – 16:00/);
 await page.evaluate(()=>render('mes'));
 assert.equal(await page.locator('.agm-month-day').count(),35);
 assert.equal(await page.locator('.agm-span').count(),1);
 await page.locator('.agm-date[data-agm-date="2026-12-16"]').click();
 assert.match(await page.locator('.agm-details').innerText(),/OS-ONE/);
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS four layouts, multi-day span, per-technician states, exact schedule, detail actions, month selection');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
