const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('app-principal.js','utf8');
const fn=name=>{const m=src.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'));assert(m,name);return m[0];};
function setup(){
 const listeners=new Map(),calls=[];
 const c=vm.createContext({console:{warn(){}},Date:{now:()=>c.now},now:100000,navigator:{onLine:true},usuarioLogado:{id:'admin',adminId:'a',role:'admin'},dados:{},modal:false,central:false,agenda:false,home:true,hidden:false,pending:0,changed:['ponto'],calls,_dadosPollTimer:null,_dadosPollEmCurso:false,_dadosPollUltima:0,_dadosPollIdentidade:'',_dadosPollGeracao:0,_agendaPollPendente:false,_ultimasVersoesPorTabela:{},_ultimaVersaoConhecida:null,_falhasSyncConsecutivas:0,_avisoSyncPersistenteMostrado:false,TABELA_PARA_COLUNA:{ponto:'ponto',obra_ponto_longa:'obraPontoLonga',servicos:'servicos',folhas_obra:'folhasObra'},_tenantIdAtual:()=>c.usuarioLogado?.adminId,
 _contarAlteracoesPendentes:()=>c.pending,_tabelasQueMudaram:async()=>{calls.push('versions');c._ultimasVersoesPorTabela={ponto:'new'};return c.changed;},carregarTabelaEspecifica:async col=>{calls.push(col);},carregarDados:async()=>{calls.push('all');},guardarDados:async()=>{calls.push('save');},renderizarTudo:()=>calls.push('render'),renderizarAgendaObras:()=>calls.push('agenda-render'),setInterval:(cb,ms)=>{c.timer=cb;c.interval=ms;return 1;},clearInterval:()=>{c.timer=null;}});
 const surface={addEventListener:(name,cb)=>listeners.set(name,cb),removeEventListener:name=>listeners.delete(name)};
 c.window={...surface};c.document={...surface,get hidden(){return c.hidden;},getElementById:id=>id==='secao-dashboard-central'?{style:{},classList:{contains:()=>c.central}}:id==='secao-agenda-obras'?{style:{},classList:{contains:()=>c.agenda}}:id==='omeudia'?{style:{display:c.home?'block':'none'}}:null,querySelector:q=>q==='.modal-overlay.open'?(c.modal?{}:null):q==='.section-container.active'?(c.home?null:{}):null};
 vm.runInContext(['_agendaPollVisivel','_solicitarAtualizacaoAgenda','_painelAtividadeVisivel','_identidadePollDadosGerais','_pollDadosGerais','_retomarPollDadosGerais','iniciarPollDadosGerais','pararPollDadosGerais'].map(fn).join('\n'),c);
 return {c,calls,listeners};
}
test('home, central dashboard and agenda refresh changed tables within the 2s cadence',async()=>{
 for(const screen of ['home','central','agenda']){const {c,calls}=setup();c.home=screen==='home';c.central=screen==='central';c.agenda=screen==='agenda';await c._pollDadosGerais();assert.deepEqual(calls,['versions','ponto','render']);calls.length=0;c.now+=1000;await c._pollDadosGerais();assert.equal(calls.length,0);c.now+=1000;await c._pollDadosGerais();assert.deepEqual(calls,['versions','ponto','render']);}
});
test('other screens and employee sessions retain the 30s cadence',async()=>{
 for(const employee of [false,true]){const {c,calls}=setup();if(employee)c.usuarioLogado.role='funcionario';else c.home=false;await c._pollDadosGerais();calls.length=0;c.now+=2000;await c._pollDadosGerais();assert.equal(calls.length,0);c.now+=28000;await c._pollDadosGerais();assert(calls.includes('versions'));}
});
test('no changes causes no table reload or interface redraw',async()=>{const {c,calls}=setup();c.changed=[];await c._pollDadosGerais();assert.deepEqual(calls,['versions']);});
test('hidden, offline, signed-out and modal states do not interrupt work',async()=>{
 for(const state of ['hidden','offline','signedout','modal']){const {c,calls}=setup();if(state==='hidden')c.hidden=true;if(state==='offline')c.navigator.onLine=false;if(state==='signedout')c.usuarioLogado=null;if(state==='modal')c.modal=true;await c._pollDadosGerais(true);assert.equal(calls.length,0);}
});
test('pending local edits are saved instead of overwritten',async()=>{const {c,calls}=setup();c.pending=1;await c._pollDadosGerais();assert.deepEqual(calls,['save']);});
test('a write starting during version read defers refresh and restores version stamps',async()=>{const {c,calls}=setup();c._tabelasQueMudaram=async()=>{c.pending=1;c._ultimasVersoesPorTabela={ponto:'new'};return ['ponto'];};await c._pollDadosGerais();assert.equal(calls.length,0);assert.equal(Object.keys(c._ultimasVersoesPorTabela).length,0);});
test('concurrent timer/focus calls share one refresh',async()=>{const {c,calls}=setup();let release;c._tabelasQueMudaram=()=>new Promise(r=>release=r);const running=c._pollDadosGerais();await c._pollDadosGerais(true);release(['ponto']);await running;assert.deepEqual(calls,['ponto','render']);});
test('failed table read retries the same version and waits for all reads',async()=>{const {c,calls}=setup();c.changed=['ponto','servicos'];c.carregarTabelaEspecifica=async col=>{calls.push(col);if(col==='ponto')throw Error('offline');};await c._pollDadosGerais();assert.equal(Object.keys(c._ultimasVersoesPorTabela).length,0);assert(!calls.includes('render'));assert.equal(c._dadosPollEmCurso,false);c.carregarTabelaEspecifica=async col=>calls.push(col);c.now+=2000;await c._pollDadosGerais();assert(calls.includes('render'));});
test('changing accounts during a request never redraws the previous account',async()=>{const {c,calls}=setup();c._tabelasQueMudaram=async()=>{c.usuarioLogado={id:'b',adminId:'b',role:'admin'};return ['ponto'];};await c._pollDadosGerais();assert.equal(calls.length,0);});
test('relation changes trigger one full reload rather than parallel full loads',async()=>{const {c,calls}=setup();c.changed=['licencas','encarregado_funcionarios','ponto'];await c._pollDadosGerais();assert.deepEqual(calls,['versions','all','render']);});
test('resume bypasses cadence, repeated start has one timer and stop removes listeners',async()=>{const {c,calls,listeners}=setup();c.iniciarPollDadosGerais();await new Promise(r=>setImmediate(r));assert.equal(c.interval,2000);assert.equal(listeners.size,3);calls.length=0;c.iniciarPollDadosGerais();listeners.get('focus')();await new Promise(r=>setImmediate(r));assert(calls.includes('versions'));c.pararPollDadosGerais();assert.equal(c._dadosPollTimer,null);assert.equal(listeners.size,0);assert.equal(c._dadosPollGeracao,1);});
test('general redraw includes the visible central dashboard so activity does not remain stale',()=>{assert.match(fn('_renderizarTudoAgora'),/if \(_secaoVisivel\('secao-dashboard-central'\)\) renderizarDashboardCentralSecao\(\)/);});
test('a late table response cannot replace local edits or data after logout',async()=>{
 for(const change of ['edit','logout']){const {c}=setup();let release;c.M={ponto:{tabela:'ponto',from:x=>x,to:x=>x}};c._snap={};c._guardarCacheLocal=()=>{};c._pontoCarregadoDesde='2026-01-01';c.supa={from:()=>({select:()=>({gte(){return this;},eq(){return this;}})})};c._buscarPaginadoGenerico=()=>new Promise(r=>release=r);c.dados.ponto=[{id:'local'}];vm.runInContext(fn('carregarTabelaEspecifica'),c);const request=c.carregarTabelaEspecifica('ponto',true);if(change==='edit')c.pending=1;else c._dadosPollGeracao++;release({data:[{id:'remote'}]});if(change==='edit')await assert.rejects(request);else await request;assert.equal(c.dados.ponto[0].id,'local');}
});


test('agenda refresh shows a confirmed lunch return when the OS status has not synced yet', async()=>{
 const {c,calls}=setup();
 c.home=false;c.agenda=true;
 const date='2026-11-10';
 const os={id:'os',adminId:'a',funcionarioId:'f',status:'pausa para almoço',data:date};
 const pausa={adminId:'a',servicoId:'os',funcionarioId:'f',data:date,entrada:'11:16:22',saida:'13:32:30',pausaAlmoco:true};
 const volta={...pausa,entrada:'13:57:06',saida:null,pausaAlmoco:false};
 c.dados={ponto:[pausa],servicos:[os],funcionarios:[{id:'f',adminId:'a',nome:'Técnico'}],
  pedidos:[{adminId:'a',funcionarioId:'f',tipo:'ferias',status:'aprovado',dataInicio:date,dataFim:date}]};
 c.getDataHoje=()=>date;c._tenantId=()=> 'a';c._agendaVistaObras='dia';
 c.escapeHtmlSimples=value=>value;
 c._calcularConflitos=()=>new Set();c._aplicarFiltrosAgenda=rows=>rows;
 const getElement=c.document.getElementById;
 c.document.getElementById=id=>id==='agendaObrasConteudo'?{}:getElement(id);
 let shown;
 c.renderAgendaDia=(element,rows,hoje,conflitos,readOnly,feriasDoDia)=>{
  shown=rows[0].status;
  assert.match(feriasDoDia(date),/Férias — Técnico/);
 };
 vm.runInContext(['_pessoasTenantAg','_prepararFeriasAgenda','_estadoOSAgenda','renderizarAgendaObras'].map(fn).join('\n'),c);
 c.renderizarTudo=()=>c.renderizarAgendaObras();
 c.renderizarTudo();
 assert.equal(shown,'pausa para almoço');
 await c._pollDadosGerais();
 c.carregarTabelaEspecifica=async col=>{assert.equal(col,'ponto');c.dados.ponto=[pausa,volta];calls.push(col);};
 c.now+=2000;
 await c._pollDadosGerais();
 assert.equal(shown,'em andamento');
 assert.equal(os.status,'pausa para almoço','display does not overwrite the stored OS');
 for(const wrong of [{adminId:'b'},{funcionarioId:'outro'},{servicoId:'outro'},{data:'2026-11-09'},{entrada:'13:30:00'},{saida:'14:30:00'}]){
  assert.equal(c._estadoOSAgenda(os,[pausa,{...volta,...wrong}],date),'pausa para almoço');
 }
 const segundaPausa={...pausa,entrada:'14:30:00',saida:'15:00:00'};
 assert.equal(c._estadoOSAgenda(os,[pausa,volta,segundaPausa],date),'pausa para almoço');
 assert.equal(c._estadoOSAgenda({...os,status:'concluído'},[pausa,volta],date),'concluído');
});

test('opening the agenda refreshes both orders and point records without requiring a changed version',async()=>{
 const {c,calls}=setup();
 c.agenda=true;c.home=false;c.changed=[];
 c._solicitarAtualizacaoAgenda();
 await c._pollDadosGerais();
 assert.deepEqual(calls,['servicos','ponto','agenda-render']);
 assert.equal(c._agendaPollPendente,false);
 c.now+=2000;calls.length=0;await c._pollDadosGerais();
 assert.deepEqual(calls,['versions']);
});

test('returning to an open agenda refreshes stale days with unchanged version stamps',async()=>{
 const {c,calls,listeners}=setup();
 c.agenda=true;c.home=false;c.changed=[];
 c.iniciarPollDadosGerais();await new Promise(r=>setImmediate(r));
 calls.length=0;
 c.hidden=true;listeners.get('visibilitychange')();assert.equal(calls.length,0);
 c.hidden=false;listeners.get('visibilitychange')();await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,['servicos','ponto','agenda-render']);
});

test('agenda refresh waits for local edits and retries after a failed read',async()=>{
 const {c,calls}=setup();c.agenda=true;c.home=false;c.pending=1;
 c._solicitarAtualizacaoAgenda();await c._pollDadosGerais();
 assert.deepEqual(calls,['save']);assert(c._agendaPollPendente);
 c.pending=0;c.now+=2000;calls.length=0;
 c.carregarTabelaEspecifica=async col=>{calls.push(col);if(col==='ponto')throw Error('offline');};
 await c._pollDadosGerais();assert.deepEqual(calls,['servicos','ponto']);assert(c._agendaPollPendente);
 c.now+=2000;calls.length=0;c.carregarTabelaEspecifica=async col=>calls.push(col);
 await c._pollDadosGerais();assert.deepEqual(calls,['servicos','ponto','agenda-render']);assert(!c._agendaPollPendente);
});

test('agenda request queued during an existing poll is not lost',async()=>{
 const {c,calls}=setup();c.agenda=true;c.home=false;
 let release;c._tabelasQueMudaram=()=>new Promise(r=>release=r);
 const previous=c._pollDadosGerais();c._solicitarAtualizacaoAgenda();release([]);await previous;
 assert(c._agendaPollPendente);
 c.now+=2000;await c._pollDadosGerais();assert.deepEqual(calls,['servicos','ponto','agenda-render']);
});

test('agenda refresh after switching account does not render previous data',async()=>{
 const {c,calls}=setup();c.agenda=true;c.home=false;
 c._solicitarAtualizacaoAgenda();
 c.carregarTabelaEspecifica=async col=>{calls.push(col);c.usuarioLogado={id:'b',adminId:'b',role:'admin'};};
 await c._pollDadosGerais();assert(!calls.includes('agenda-render'));
});

test('fresh remote records restore yesterday and today individually without duplicating a multi-day order',async()=>{
 const {c}=setup();c.agenda=true;c.home=false;c.changed=[];
 const order={id:'os',adminId:'a',obraId:'w',data:'2026-12-15',duracaoDias:4,status:'stand by'};
 const point=date=>({adminId:'a',servicoId:'os',funcionarioId:'t',data:date,entrada:'08:00',saida:'17:00'});
 c.getDataHoje=()=> '2026-12-16';
 c.dados={servicos:[order],ponto:[]};
 vm.runInContext(['_agendaDataConclusao','_agendaEstadoDia'].map(fn).join('\n'),c);
 const days=['2026-12-15','2026-12-16','2026-12-17','2026-12-18'];
 assert.deepEqual(days.map(d=>c._agendaEstadoDia(order,d)),['não realizada','planeada','planeada','planeada']);
 c.carregarTabelaEspecifica=async col=>{if(col==='ponto')c.dados.ponto=[point(days[0]),point(days[1])];};
 let shown;c.renderizarAgendaObras=()=>{shown=days.map(d=>c._agendaEstadoDia(c.dados.servicos[0],d));};
 c._solicitarAtualizacaoAgenda();await c._pollDadosGerais();
 assert.deepEqual(shown,['terminado por hoje','terminado por hoje','planeada','planeada']);
 assert.equal(c.dados.servicos.length,1);
});

test('daily team summary includes the same multi-day work as agenda, with daily state and time, no duplicates',()=>{
 const {c}=setup(); const hoje='2026-12-17';
 c.getDataHoje=()=>hoje;
 const order={id:'os-multi',adminId:'a',obraId:'w',data:'2026-12-15',duracaoDias:4,status:'em andamento',funcionarioId:'t',numeroRegisto:'OS-MULTI',clienteId:'c'};
 const point=(data,saida)=>({adminId:'a',servicoId:order.id,funcionarioId:'t',data,entrada:'08:00',saida});
 c.dados={servicos:[order,{...order,id:'other-tenant',adminId:'b'},{...order,id:'future',data:'2026-12-18'},{...order,id:'cancelled',status:'cancelado'}, {id:'ordinary',adminId:'a',data:hoje,status:'concluído',clienteId:'c'}],
 obras:[{id:'w',adminId:'a',nome:'Obra real'},{id:'legacy',adminId:'a',nome:'Obra sem OS'}],
 ponto:[point('2026-12-16','17:00'),point(hoje,null)],
 obraPontoLonga:[{adminId:'a',obraId:'w',entrada:'08:00'},{adminId:'a',obraId:'legacy',entrada:'08:00'}]};
 c.escapeHtmlSimples=v=>String(v);c.obterNomeFuncionario=id=>id;c.obterNomeCliente=()=> 'Cliente';c._agendaLocalInstalacao=()=> 'LOJA 30';c._osComRelatoriosPorTerminar=()=>[];c._kmPercorridosOS=()=>0;
 c._tempoAcumuladoServicoHTML=(ps,id,label)=>{if(label==='Tempo hoje:')assert(ps.every(p=>p.data===hoje));return label;};
 c.Date=Date;
 vm.runInContext(['_osFimPlaneado','_agendaDataConclusao','_osDiaPlaneado','_agendaEstadoDia','_estadoOSAgenda','_htmlResumoEquipaHoje'].map(fn).join('\n'),c);
 const html=()=>c._htmlResumoEquipaHoje('a',hoje);
 let h=html();assert.match(h,/Obra real — Cliente/);assert.match(h,/OS-MULTI · LOJA 30/);assert.match(h,/Em andamento/);assert.match(h,/Tempo hoje:/);assert.match(h,/Obra sem OS/);assert.match(h,/Concluído/);
 assert.equal((h.match(/abrirVerOS\('os-multi'\)/g)||[]).length,1);assert.doesNotMatch(h,/abrirObraLongaDetalhe\('w'\)|other-tenant|future|cancelled/);
 c.dados.ponto[1].saida='10:00';assert.match(html(),/Terminado por hoje/);
 c.dados.ponto[1].pausaAlmoco=true;assert.match(html(),/Em pausa/);
 c.dados.ponto.pop();assert.match(html(),/Planeada/);
 order.status='concluído';order.checklist={__tgAgendaConclusao:'2026-12-16'};
 c.dados.obraPontoLonga=[];assert.doesNotMatch(html(),/OS-MULTI/);
});
test('management home hides unused works panel and keeps personal open work escape route',()=>{
 const renderer=fn('renderizarOMeuDia');
 assert.match(renderer,/const obrasNaHome = _vejoTudo \? minhasObras\.filter\(o => _obraTemPontoAbertoMeu\(o.id\)\) : minhasObras;/);
 assert.match(renderer,/_expressoMeuDia \|\| \(_vejoTudo && !obrasNaHome.length\)/);
 assert.match(fn('_tgmAplicarGrelhaDesktop'),/temObras \? ' "obras obras"' : ''/);
});
test('only active agenda items pulse, with reduced-motion opt-out',()=>{
 const css=fs.readFileSync('styles.css','utf8');
 assert.match(css,/\.agm-event\.agm-active,\s*\.agm-day-state \.agm-badge\.agm-active,\s*\.agm-details \.agm-badge\.agm-active\s*\{\s*animation: agmIntervencaoAtiva/);
 assert.match(css,/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*animation: none/);
});
