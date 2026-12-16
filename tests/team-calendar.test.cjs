
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync('app-principal.js','utf8');
function fn(name){const start=source.search(new RegExp('        (?:async )?function '+name+'\\('));assert(start>=0,name);const lineEnd=source.indexOf('\n',start);if(source.slice(start,lineEnd).trim().endsWith('}'))return source.slice(start,lineEnd);const end=source.indexOf('\n        }',start);return source.slice(start,end+10)}
function setup(){
 const dom=new JSDOM('<div id="secao-calendario-equipa"><span id="calMesLabel"></span><div id="calEquipaTools"></div><div id="calEquipaLayout"><div><div><table id="tabelaCalendarioEquipa"></table></div><div id="calEquipaAnual" hidden></div></div><aside id="calEquipaResumo" hidden></aside></div><p id="emptyCalendarioEquipa"></p></div><select id="ped_funcionario_id"><option value="a">Admin</option><option value="f1">Vanda</option></select><input id="ped_dataInicio" type="date"><input id="ped_dataFim" type="date">',{runScripts:'outside-only'});
 const w=dom.window;
 w.eval(`
 var usuarioLogado={role:'admin',id:'a'},_calEquipaState={},_calMesRef=new Date(2026,11,1),calls=[];
 var dados={administradores:[{id:'a',concelho:'Lisboa'}],funcionarios:[{id:'f1',adminId:'a',nome:'Vanda',cargo:'Técnica'},{id:'f2',adminId:'a',nome:'André',cargo:'Comercial'},{id:'f3',adminId:'a',nome:'João',cargo:'Técnica'},{id:'s',adminId:'a',nome:'Suspenso',suspenso:true},{id:'foreign',adminId:'b',nome:'SEGREDO'}],encarregados:[],pedidos:[
 {id:'p1',adminId:'a',funcionarioId:'f1',tipo:'ferias',status:'aprovado',dataInicio:'2026-12-15',dataFim:'2026-12-17'},
 {id:'p2',adminId:'a',funcionarioId:'f2',tipo:'falta',classificacaoFalta:'justificada',diaInteiro:true,status:'aprovado',dataInicio:'2026-12-16',dataFim:'2026-12-16'},
 {id:'p3',adminId:'a',funcionarioId:'f3',tipo:'falta',classificacaoFalta:'justificada',diaInteiro:false,horaInicio:'10:00',horaFim:'11:00',status:'aprovado',dataInicio:'2026-12-18',dataFim:'2026-12-18'},
 {id:'p4',adminId:'a',funcionarioId:'f3',tipo:'ferias',status:'pendente_aprov',dataInicio:'2026-12-16',dataFim:'2026-12-16'},
 {id:'p5',adminId:'b',funcionarioId:'f3',tipo:'ferias',status:'aprovado',dataInicio:'2026-12-16',dataFim:'2026-12-16'}]};
 const _tenantId=()=>usuarioLogado.role==='admin'?usuarioLogado.id:usuarioLogado.adminId;
 const getDataHoje=()=> '2026-12-16',feriadoMunicipal=()=>null,feriasDetalheDisponiveis=()=>({total:19});
 const abrirModalPedido=t=>calls.push('new:'+t),abrirModalEditarPedido=id=>calls.push('edit:'+id),eliminarPedidoFerias=id=>calls.push('delete:'+id),verificarOSnoPeriodo=()=>calls.push('check');
 window.TGSupervisorHome={people:()=>[{id:'f1'}]};
 ${['_ymd','_pascoa','feriadosNacionais','_feriadosSet','diasUteisFerias','escapeHtmlSimples','renderizarCalendarioEquipa','calMudarMes','calIrParaHoje','_funcionarioAusenteEm'].map(fn).join('\n')}
 `);
 w.renderizarCalendarioEquipa();return w;
}
test('monthly calendar counts approved, tenant-scoped absences and preserves manager actions, filters and annual navigation',()=>{
 const w=setup(),d=w.document,q=s=>d.querySelector(s),qa=s=>[...d.querySelectorAll(s)];
 try{
 assert.equal(qa('#tabelaCalendarioEquipa tbody tr').length,3);
 assert.deepEqual(qa('.cal-stat strong').map(x=>x.textContent),['3','1','1','1']);
 assert.equal(q('#calEquipaResumo').hidden,true);
 assert.match(q('[data-cal-day="2026-12-08"]').parentElement.className,/cal-national/);
 q('thead [data-cal-day="2026-12-16"]').click();
 assert.match(q('#calEquipaResumo').textContent,/Vanda/);assert.match(q('#calEquipaResumo').textContent,/André/);assert.doesNotMatch(q('#calEquipaResumo').textContent,/SEGREDO|Suspenso/);
 assert.equal(qa('[data-cal-edit]').length,2);
 q('[data-cal-edit="p1"]').click();assert.equal(w.calls.at(-1),'edit:p1');
 q('thead [data-cal-day="2026-12-16"]').click();assert.equal(q('#calEquipaResumo').hidden,true);
 q('[data-cal-date="2026-12-18"][data-cal-id="f3"]').click();assert.match(q('#calEquipaResumo').textContent,/10:00–11:00/);
 assert.equal(w.eval('_funcionarioAusenteEm("f2","2026-12-16").tipo'),'falta');assert.equal(w.eval('_funcionarioAusenteEm("f3","2026-12-18")'),null);
 const table=q('#tabelaCalendarioEquipa'),start=q('[data-cal-id="f1"][data-cal-date="2026-12-21"]'),end=q('[data-cal-id="f1"][data-cal-date="2026-12-23"]');
 table.onpointerdown({target:start,pointerType:'mouse',button:0});table.onpointerover({target:end,buttons:1});table.onpointerup();
 assert.match(q('#calEquipaResumo').textContent,/2026-12-21 a 2026-12-23/);q('[data-cal-create="ferias"]').click();
 assert.equal(q('#ped_funcionario_id').value,'f1');assert.equal(q('#ped_dataInicio').value,'2026-12-21');assert.equal(q('#ped_dataFim').value,'2026-12-23');assert.equal(w.calls.at(-2),'new:ferias');
 const search=q('[data-cal-search]');search.value='andre';search.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(qa('#tabelaCalendarioEquipa tbody tr').length,1);
 search.value='';search.dispatchEvent(new w.Event('input',{bubbles:true}));q('[data-cal-view="ano"]').click();
 assert.equal(q('#calEquipaAnual').hidden,false);assert.equal(qa('.cal-year tbody tr').length,3);q('.cal-year thead [data-cal-month="1"]').click();
 assert.equal(q('#calMesLabel').textContent,'Fevereiro 2026');assert.equal(qa('#tabelaCalendarioEquipa thead [data-cal-day]').length,28);
 w.calMudarMes(1);assert.equal(q('#calMesLabel').textContent,'Março 2026');
 w.eval('usuarioLogado={role:"encarregado",id:"e",adminId:"a"};_calMesRef=new Date(2026,11,1);renderizarCalendarioEquipa()');
 assert.equal(qa('#tabelaCalendarioEquipa tbody tr').length,1);assert.equal(q('[data-cal-new]'),null);
 q('thead [data-cal-day="2026-12-16"]').click();assert.equal(qa('[data-cal-edit]').length,0);assert.equal(qa('[data-cal-delete]').length,0);
 }finally{w.close()}
});
