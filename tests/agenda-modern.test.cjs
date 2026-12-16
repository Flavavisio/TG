const fs=require('node:fs'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom'); const {test}=require('node:test');
const source=fs.readFileSync('app-principal.js','utf8');
function fn(name){const start=source.search(new RegExp('        (?:async )?function '+name+'\\('));assert(start>=0,name);const lineEnd=source.indexOf('\n',start);if(source.slice(start,lineEnd).trim().endsWith('}'))return source.slice(start,lineEnd);const end=source.indexOf('\n        }',start);return source.slice(start,end+10)}

test('four agenda views preserve daily and per-technician states, selection and actual durations',()=>{
 const dom=new JSDOM('<div id="secao-agenda-obras"><span id="agendaObrasLabel"></span><select id="ag_filtro_resp"><option value="__todos">Todos</option></select><select id="ag_filtro_estado"><option value="__todos">Todos</option></select><div id="agendaObrasConteudo"></div></div>',{runScripts:'outside-only'});
 const w=dom.window, q=s=>w.document.querySelector(s), qa=s=>Array.from(w.document.querySelectorAll(s));
 w.eval(`
 var usuarioLogado={role:'admin'},_agendaSelecaoModerna=null,_agendaVistaObras='semana',_semanaAgenda=new Date('2026-12-16T12:00:00').getTime(),calls=[];
 var dados={ponto:[{adminId:'a',servicoId:'multi',funcionarioId:'t1',data:'2026-12-15',entrada:'08:00',saida:'17:00'},{adminId:'a',servicoId:'multi',funcionarioId:'t1',data:'2026-12-16',entrada:'08:00',saida:'12:00'},{adminId:'a',servicoId:'multi',funcionarioId:'t2',data:'2026-12-16',entrada:'08:00'}]};
 const jobs=[{id:'multi',adminId:'a',obraId:'w',data:'2026-12-15',duracaoDias:4,status:'em andamento',funcionariosIds:['t1','t2'],numeroRegisto:'OS-MULTI',clienteId:'c'}, {id:'one',adminId:'a',data:'2026-12-16',hora:'15:15',duracao:45,status:'pendente',funcionarioId:'t1',numeroRegisto:'OS-ONE',clienteId:'c'}];
 const pessoas=[{id:'t1',nome:'Vanda Ribeiro'},{id:'t2',nome:'João Silva'}];
 const _tenantId=()=> 'a',getDataHoje=()=> '2026-12-16',_nomeClienteOS=()=> 'Churrasqueira Jaime',_agendaLocalInstalacao=()=> 'LOJA 30',_tipoOSResumoDetalhado=s=>s.obraId?'Obra — TESTE':'OS',obterNomeFuncionario=id=>id,_osBloqueada=s=>s.status==='concluído',abrirVerOS=id=>calls.push('open:'+id),abrirModal=(t,id)=>calls.push('edit:'+id),abrirEditarAtribuidosOS=id=>calls.push('assign:'+id),novaOSNoDia=d=>calls.push('new:'+d);
 ${['_segundaDaSemana','_fmtDataAg','_horaMin','_ordenarPorHora','_osFimPlaneado','_agendaDataConclusao','_osDiaPlaneado','_agendaEstadoDia','_agendaFiltroDia','escapeHtmlSimples','escapeArgumentoEvento','_agendaModernaEstado','_agendaModernaSegmentos','_renderAgendaModerna'].map(fn).join('\n')}
 function render(v){_agendaVistaObras=v;_renderAgendaModerna(document.getElementById('agendaObrasConteudo'),jobs,getDataHoje(),new Set(),pessoas,()=> '');}
 `);
 w.render('semana');
 assert.equal(qa('.agm-span').length,1);
 assert.equal(qa('.agm-day-state').length,4);
 assert.equal(qa('.agm-day-state')[1].textContent,'Em andamento');
 qa('.agm-day-state')[1].click();
 assert.match(q('.agm-details').textContent,/LOJA 30/);
 q('[data-agm-open]').click();assert.equal(w.calls[0],'open:multi');
 w.render('gantt');assert.equal(qa('.agm-span').length,2);
 assert.equal(qa('.agm-person')[0].querySelectorAll('.agm-day-state')[1].textContent,'Terminado por hoje');
 assert.equal(qa('.agm-person')[1].querySelectorAll('.agm-day-state')[1].textContent,'Em andamento');
 w.render('dia');assert.equal(qa('.agm-event[data-agm-select="multi"]').length,2);
 assert.match(q('.agm-event[data-agm-select="one"]').textContent,/15:15 – 16:00/);
 w.render('mes');assert.equal(qa('.agm-month-day').length,35);
 assert.equal(qa('.agm-span').length,1);
 q('.agm-date[data-agm-date="2026-12-16"]').click();
 assert.match(q('.agm-details').textContent,/OS-ONE/);
 dom.window.close();
});
