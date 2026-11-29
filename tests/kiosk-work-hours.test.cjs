const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {criar:criarAnexos}=require('../tg-anexos.js');
const source=fs.readFileSync('app-principal.js','utf8');
const fn=name=>source.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'))[0];
const own=x=>({adminId:'a',...x});
const clock=(id,person,date,entry,exit,extra={})=>own({id,funcionarioId:person,data:date,entrada:entry,saida:exit,...extra});
const sheet=(id,person,date,hours,extra={})=>own({id,funcionarioId:person,data:date,horasTrabalhadas:hours,descricao:'Trabalho',obraId:'w',...extra});
const plain=x=>JSON.parse(JSON.stringify(x));
function setup(extra={}){
 class Now extends Date {constructor(...args){super(...(args.length?args:['2026-11-03T17:00:00']));}}
 const dados={obras:[own({id:'w',nome:'Obra',valor:1000})],servicos:[own({id:'os',obraId:'w'})],funcionarios:[own({id:'r',nome:'Responsável',ordenadoBruto:1732,horasSemanais:40}),own({id:'f',nome:'Colega',ordenadoBruto:2078.4,horasSemanais:40})],encarregados:[],administradores:[],folhasObra:[],obraPontoLonga:[],ponto:[],...extra};
 const tables=[],texts=[],screen={innerHTML:''};
 const doc={lastAutoTable:{finalY:20},setFontSize(){},setTextColor(){},text(t){texts.push(t)},addPage(){},autoTable(o){tables.push(o);this.lastAutoTable={finalY:(o.startY||20)+20}}};
 const context={dados,Date:Now,getDataHoje:()=> '2026-11-03',_folhasSuspeitasUltimoCalculo:[],usuarioLogado:{id:'a',role:'admin'},_tenantId:()=> 'a',document:{getElementById:()=>screen},_obraMatRows:()=>[],_finEur:n=>Number(n).toFixed(2)+' €',escapeHtmlSimples:s=>String(s).replace(/</g,'&lt;'),_novoPdf:()=>doc,_pdfArmHeader:()=>20,_hexParaRgb:()=>[0,0,100],_tenantArmazem:()=> 'a',_moradaCompletaObra:()=> 'Morada',obterNomeFuncionario:id=>id,obterNomeCliente:()=> 'Cliente',_estadoBadgeObra:()=>{},_kmPercorridosObra:()=>0,_tgGuardarPdf:()=>{},_hoje10:()=> '2026-11-03'};
 const ctx=vm.createContext(context);
 vm.runInContext(['_colegasEnvolvidosNaFolha','_formatarTempoTrabalhado','_horasContabilizadasOSPorPessoa','_custosPessoasHoras','_resumoTempoFolha','_totalTempoFolhasEquipa','_gerarPDFRelatorioOS','_picagensParaFolha','_vincularPicagensFolha','_horasPicadasPessoa','_horasPicadasOS','_horasPicadasObra','_folhaObrigCalcularHoras','_somarIntervalosPicagem','_horasObraPorFuncionario','_horasContabilizadasObraPorPessoa','_horasObraPorFuncionarioNoPeriodo','totalHorasObra','_custoHoraPessoa','_custosContabilizadosObra','_podeGerirRegisto','gerarReportFinalObra','_renderizarFinanceiroObra'].map(fn).join('\n'),ctx);
 return {ctx,dados,tables,texts,screen};
}
test('kiosk morning and afternoon count for responsible and colleague, without adding the afternoon sheet again',()=>{
 const ponto=['r','f'].flatMap(p=>[clock(p+'am',p,'2026-11-02','08:00','12:00',{servicoId:'os'}),clock(p+'pm',p,'2026-11-02','13:00','17:00',{servicoId:'os'})]);
 const {ctx}=setup({ponto,folhasObra:[sheet('afternoon','r','2026-11-02',4,{servicoId:'os',obraId:null,origem:'quiosque_agenda_responsavel'})]});
 assert.deepEqual(plain(ctx._horasContabilizadasObraPorPessoa('w')),{r:8,f:8});
 const c=ctx._custosContabilizadosObra('w');assert.equal(c.horas,16);assert.equal(c.maoDeObra,176);assert.equal(c.total,176);
});
test('direct work clocks count for colleagues with no sheets and for closed lunch sessions',()=>{
 const {ctx}=setup({obraPontoLonga:[clock('am','f','2026-11-02','08:00','12:00',{obraId:'w',motivoSaida:'almoco'}),clock('pm','f','2026-11-02','13:00','17:00',{obraId:'w'})]});
 assert.equal(ctx.totalHorasObra('w'),8);
});
test('a sheet on one day never hides clocks on another day',()=>{
 const {ctx}=setup({folhasObra:[sheet('old','r','2026-10-30',8)],ponto:[clock('new','r','2026-11-02','08:00','12:00',{servicoId:'os'})]});
 assert.equal(ctx.totalHorasObra('w'),12);
});
test('complete daily clock history overrides erroneous or cumulative sheets, without rewriting them',()=>{
 const {ctx,dados}=setup({folhasObra:[sheet('wrong','r','2026-11-02',12.9),sheet('duplicate','r','2026-11-02',4)],ponto:[clock('am','r','2026-11-02','10:55','12:55',{servicoId:'os'}),clock('pm','r','2026-11-02','14:19','17:12',{servicoId:'os'})]});
 const before=JSON.stringify(dados);assert.equal(ctx.totalHorasObra('w'),293/60);assert.equal(JSON.stringify(dados),before);
});
test('overlapping and duplicate intervals across OS and direct work count only once',()=>{
 const {ctx}=setup({ponto:[clock('1','f','2026-11-02','14:29','17:25',{servicoId:'os'}),clock('2','f','2026-11-02','14:29','17:48',{servicoId:'os'})],obraPontoLonga:[clock('3','f','2026-11-02','16:00','18:00',{obraId:'w'})]});
 assert.equal(ctx.totalHorasObra('w'),3+31/60);
});
test('today open session counts with the morning; stale open sessions never grow using another day clock',()=>{
 const {ctx}=setup({obraPontoLonga:[clock('am','r','2026-11-03','08:00','12:00',{obraId:'w'}),clock('pm','r','2026-11-03','13:00',null,{obraId:'w'}),clock('stale','f','2026-11-02','08:00',null,{obraId:'w'})],folhasObra:[sheet('am','r','2026-11-03',4)]});
 assert.deepEqual(plain(ctx._horasContabilizadasObraPorPessoa('w')),{r:8,f:0});
});
test('period boundaries match the work ledger; historic OS-only sheets remain included',()=>{
 const {ctx}=setup({ponto:[clock('1','r','2026-11-02','08:00','12:00',{servicoId:'os'})],folhasObra:[sheet('old','r','2026-10-30',8,{obraId:null,servicoId:'os'})]});
 assert.equal(ctx.totalHorasObra('w'),12);
 assert.deepEqual(plain(ctx._horasObraPorFuncionarioNoPeriodo('w','2026-10-30','2026-11-02')),{r:4});
 assert.deepEqual(plain(ctx._horasObraPorFuncionarioNoPeriodo('w',null,'2026-10-30')),{r:8});
});
test('general attendance, inverted clocks and another tenant cannot add hours',()=>{
 const {ctx}=setup({ponto:[clock('general','r','2026-11-02','07:00','19:00'),clock('good','r','2026-11-02','08:00','12:00',{servicoId:'os'}),clock('bad','r','2026-11-02','17:00','08:00',{servicoId:'os'}),clock('foreign','r','2026-11-02','00:00','23:00',{servicoId:'os',adminId:'other'})],folhasObra:[sheet('foreign','r','2026-11-01',99,{adminId:'other'})]});
 assert.equal(ctx.totalHorasObra('w'),4);
});
test('Financeiro, PDF summary and both per-person PDF tables consume the same recalculation and costs',()=>{
 const {ctx,tables,screen}=setup({ponto:[clock('1','r','2026-11-02','08:00','12:00',{servicoId:'os'}),clock('2','f','2026-11-02','08:00','12:00',{servicoId:'os'})],folhasObra:[sheet('wrong','r','2026-11-02',15)]});
 ctx._renderizarFinanceiroObra('w');assert.match(screen.innerHTML,/8 h/);assert.match(screen.innerHTML,/88\.00 €/);assert.match(screen.innerHTML,/Responsável/);assert.match(screen.innerHTML,/Colega/);
 ctx.gerarReportFinalObra('w',false);
 assert.equal(tables.find(t=>t.body?.some(r=>r[0]==='Tempo total de mão de obra')).body.find(r=>r[0]==='Tempo total de mão de obra')[1],'8 h');
 const cost=tables.find(t=>t.head?.[0].includes('Horas contabilizadas')).body;assert.equal(cost.at(-1)[1],'8 h');assert.equal(cost.at(-1)[4],'88.00 €');
 assert.equal(tables.at(-1).body.at(-1)[1],'8 h');
});
test('missing salary is explicit, weekly-hours errors cannot silently produce a zero total, and current salary edits recalculate',()=>{
 const {ctx,dados}=setup({ponto:[clock('1','r','2026-11-02','08:00','12:00',{servicoId:'os'})]});
 assert.equal(ctx._custosContabilizadosObra('w').total,40);dados.funcionarios[0].ordenadoBruto=3464;assert.equal(ctx._custosContabilizadosObra('w').total,80);
 dados.funcionarios[0].horasSemanais=null;let c=ctx._custosContabilizadosObra('w');assert.equal(c.total,null);assert.match(c.avisos.join(' '),/Responsável/);
 dados.obras[0].custoHora=15;assert.equal(ctx._custosContabilizadosObra('w').total,60);
});
test('kiosk responsible sheet stores the whole working day after lunch and does not count another person or tenant',async()=>{
 const {ctx,dados}=setup({ponto:[clock('am','r','2026-11-03','08:00','12:00',{servicoId:'os'}),clock('pm','r','2026-11-03','13:00',null,{servicoId:'os'}),clock('other','f','2026-11-03','08:00',null,{servicoId:'os'}),clock('foreign','r','2026-11-03','00:00',null,{servicoId:'os',adminId:'other'})]});
 Object.assign(ctx,{_quiosqueAgendaSessaoAtual:{id:'os',tipo:'servico',responsavelId:'r'},_quiosqueAgendaPessoaSelecionada:{id:'r'},_tenantQuiosque:()=> 'a',_quiosqueAgendaMateriaisTemp:[],_quiosqueAgendaAberto:()=>dados.ponto[1],document:{getElementById:id=>id==='qsa_folha_desc'?({value:'Trabalho concluído'}):null},gerarId:()=> 'new-sheet',guardarDados:()=>{},_quiosqueObterLocalizacaoAgora:async()=>null,_quiosqueAgendaFecharSaida:()=>{dados.ponto[1].saida='17:00'},alert:msg=>assert.fail(msg)});
 vm.runInContext("        function _quiosqueAgendaContextoMateriais() {\n            const s = _quiosqueAgendaSessaoAtual, p = _quiosqueAgendaPessoaSelecionada;\n            const adminId = _tenantQuiosque();\n            if (!s || !p || !adminId || s.responsavelId !== p.id) return null;\n            const item = (s.tipo === 'servico' ? dados.servicos : s.tipo === 'obra' ? dados.obras : [])\n                ?.find(x => x.id === s.id && x.adminId === adminId);\n            if (!item) return null;\n            const obraId = s.tipo === 'obra' ? item.id : item.obraId;\n            const obra = (dados.obras || []).find(x => x.id === obraId && x.adminId === adminId);\n            if (obraId && !obra) return null;\n            const pessoa = [...(dados.funcionarios || []), ...(dados.encarregados || [])].find(x => x.id === p.id && x.adminId === adminId && !x.suspenso);\n            if (!pessoa) return null;\n            return { adminId, item, obraId: obra?.id || null, pessoa,\n                chave: JSON.stringify([adminId, s.tipo, s.id, s.responsavelId, p.id]) };\n        }\n        function _quiosqueAgendaPlanoMateriais(ctx) {\n            if (!ctx?.obraId) return [];\n            return (dados.obraMateriais || []).filter(m => m.adminId === ctx.adminId && m.obraId === ctx.obraId)\n                .map(m => ({ plano: m, artigo: (dados.artigos || []).find(a => a.id === m.artigoId && a.adminId === ctx.adminId) }))\n                .filter(x => x.artigo);\n        }\n        function _quiosqueAgendaValidarMateriais(lista, ctx) {\n            if (!ctx) throw new Error('A sessão da obra mudou. Volta a identificar o responsável.');\n            const plano = _quiosqueAgendaPlanoMateriais(ctx);\n            return lista.map(m => {\n                const quantidade = Number(m.quantidade);\n                if (!Number.isFinite(quantidade) || quantidade <= 0) throw new Error('Indica uma quantidade maior que zero para cada material selecionado.');\n                const artigo = m.artigoId ? (dados.artigos || []).find(a => a.id === m.artigoId && a.adminId === ctx.adminId) : null;\n                if (m.artigoId && !artigo) throw new Error('Um dos artigos já não está disponível nesta empresa.');\n                const nome = String(artigo?.nome || m.nome || '').trim();\n                if (!nome || nome.length > 200) throw new Error('Indica um nome de material até 200 caracteres.');\n                const previsto = artigo && plano.some(x => x.artigo.id === artigo.id && Number(x.plano.qtdPrevista) > 0);\n                return { artigoId: artigo?.id || null, nome, quantidade, unidade: artigo?.unidade || m.unidade || 'un', extra: !previsto };\n            });\n        }"+'\n'+fn('_quiosqueAgendaConfirmarFolha'),ctx);await ctx._quiosqueAgendaConfirmarFolha('terminar_hoje');
 assert.equal(dados.folhasObra[0].horasTrabalhadas,8);assert.equal(ctx.totalHorasObra('w'),17);
});
test('creating a supervisor preserves the entered salary and uses it in the work cost calculation',async()=>{
 const {ctx,dados}=setup();
 const values={f_nome:'Supervisor teste',f_cargo:'Encarregado',f_telefone:'',f_email:'',f_senha:'',f_morada:'Rua',f_cp:'',f_nasc:'',f_horas:'40',f_role_tipo:'encarregado',f_ordenado:'1732'};
 Object.assign(ctx,{entidadeAtual:'funcionario',idEditando:null,document:{getElementById:id=>id in values?{value:values[id]}:null,querySelectorAll:()=>[]},usuarioLogado:{id:'a',role:'admin'},_tenantId:()=> 'a',verificarLimiteFuncionarios:()=>({permitido:true}),gerarId:()=> 'supervisor',guardarDados:()=>{},registarAuditoria:()=>{},fecharModal:()=>{},renderizarTudo:()=>{}});
 vm.runInContext(fn('_salvarFormularioInterno'),ctx);await ctx._salvarFormularioInterno({});
 assert.equal(dados.encarregados[0].ordenadoBruto,'1732');assert.equal(ctx._custoHoraPessoa('supervisor','a'),10);
 dados.obraPontoLonga.push(clock('supervisor','supervisor','2026-11-02','08:00','12:00',{obraId:'w'}));assert.equal(ctx._custosContabilizadosObra('w').total,40);
});
test('anonymized historic bastidor example: overlaps, inflated sheets and missing days yield 22h33 and explicit incomplete costs',()=>{
 const {ctx,dados}=setup({folhasObra:[sheet('r1','r','2026-10-25',0.03),sheet('r2','r','2026-10-25',5),sheet('r3','r','2026-10-25',11),sheet('f1','f','2026-10-21',2.7),sheet('f2','f','2026-10-22',12.9)],ponto:[
  clock('r1','r','2026-10-24','14:00','19:00',{servicoId:'os'}),clock('r2','r','2026-10-25','09:30','11:30',{servicoId:'os'}),
  clock('f1','f','2026-10-21','14:29','17:11',{servicoId:'os'}),clock('f2','f','2026-10-22','10:55','12:55',{servicoId:'os'}),clock('f3','f','2026-10-22','14:19','17:12',{servicoId:'os'}),
  clock('b1','b','2026-10-21','14:29','17:25',{servicoId:'os'}),clock('b2','b','2026-10-21','14:29','17:48',{servicoId:'os'}),clock('b3','b','2026-10-22','10:55','12:55',{servicoId:'os'}),clock('b4','b','2026-10-22','14:19','16:58',{servicoId:'os'})]});
 dados.funcionarios[0].ordenadoBruto=null;dados.funcionarios[1].ordenadoBruto=1100;dados.funcionarios.push(own({id:'b',nome:'Técnico',ordenadoBruto:1000,horasSemanais:40}));
 const before=JSON.stringify(dados),cost=ctx._custosContabilizadosObra('w');assert.equal(cost.horas,22.55);assert.equal(cost.subtotalPessoal,94.16);assert.equal(cost.total,null);assert.equal(cost.semCusto.length,1);
 assert(cost.avisos.some(x=>x.includes('12.90h')));assert(cost.avisos.some(x=>x.includes('Responsável')));assert.equal(JSON.stringify(dados),before);
});
test('real app lunch-exit flags retain the morning in OS and direct work costs',()=>{
 for(const tipo of ['os','obra']){
  const regs=[clock('am','r','2026-11-02','08:00','12:00',{[tipo==='os'?'servicoId':'obraId']:tipo==='os'?'os':'w',pausaAlmoco:true}),clock('pm','r','2026-11-02','13:00','17:00',{[tipo==='os'?'servicoId':'obraId']:tipo==='os'?'os':'w'})];
  const {ctx}=setup(tipo==='os'?{ponto:regs}:{obraPontoLonga:regs});const c=ctx._custosContabilizadosObra('w');assert.equal(c.horas,8);assert.equal(c.total,80);
 }
});
test('normal app sheets calculate only the selected person and date, merging duplicate intervals',()=>{
 const {ctx}=setup({ponto:[clock('am','r','2026-11-02','08:00','12:00',{servicoId:'os',pausaAlmoco:true}),clock('pm','r','2026-11-02','13:00','17:00',{servicoId:'os'}),clock('dup','r','2026-11-02','13:00','17:00',{servicoId:'os'}),clock('other','f','2026-11-02','08:00','17:00',{servicoId:'os'}),clock('yesterday','r','2026-11-01','08:00','12:00',{servicoId:'os'})]});
 assert.equal(ctx._horasPicadasOS('os','r','2026-11-02'),8);assert.equal(ctx._horasPicadasOS('os','r','2026-11-01'),4);assert.equal(ctx._horasPicadasOS('os','f','2026-11-02'),9);
});
test('explicit sheet links survive serialization and do not consume a colleague or a later session',()=>{
 const {ctx,dados}=setup({ponto:['r','f'].flatMap(id=>[clock(id+'am',id,'2026-11-02','08:00','12:00',{servicoId:'os',pausaAlmoco:true}),clock(id+'pm',id,'2026-11-02','13:00','17:00',{servicoId:'os'})])});
 const f=sheet('new','r','2026-11-02',8,{servicoId:'os'});dados.folhasObra.push(f);ctx._vincularPicagensFolha(f,'os','os');assert.equal(f.picagensVinculadas.length,2);assert(dados.ponto.every(p=>!p.usadoEmFolha));
 dados.folhasObra=plain(dados.folhasObra);dados.ponto=plain(dados.ponto);assert.equal(ctx._horasPicadasOS('os','r','2026-11-02'),0);assert.equal(ctx._horasPicadasOS('os','f','2026-11-02'),8);
 dados.ponto.push(clock('later','r','2026-11-02','18:00','19:00',{servicoId:'os'}));assert.equal(ctx._horasPicadasOS('os','r','2026-11-02'),1);assert.equal(ctx.totalHorasObra('w'),17);
 assert.equal(ctx._horasPicadasOS('os','r','2026-11-02','new'),9,'editing excludes the current sheet from used links');
});
test('direct work links survive the real sheet storage mapper after reload',()=>{
 const {ctx,dados}=setup({obraPontoLonga:[clock('am','r','2026-11-02','08:00','12:00',{obraId:'w',pausaAlmoco:true})]});const f=sheet('new','r','2026-11-02',4);dados.folhasObra.push(f);ctx._vincularPicagensFolha(f,'obra','w');
 const start=source.indexOf("            folhasObra: {\n                tabela:");const block=source.slice(start,source.indexOf('            kmViagens:',start));Object.assign(ctx,{nn:x=>x,msToISO:x=>x,isoToMs:x=>x});vm.runInContext('var mapping={'+block+'};',ctx);
 const stored=ctx.mapping.folhasObra.to(f);assert.equal(stored.picagens_vinculadas.length,1);dados.folhasObra=[ctx.mapping.folhasObra.from(stored)];assert.equal(ctx._horasPicadasObra('w','r','2026-11-02'),0);assert.equal(ctx.totalHorasObra('w'),4);
});
test('a newly entered independent manual sheet coexists with another session on the same day',()=>{
 const {ctx}=setup({folhasObra:[sheet('manual','r','2026-11-02',4,{picagensVinculadas:[]})],ponto:[clock('afternoon','r','2026-11-02','14:00','17:00',{servicoId:'os'})]});assert.equal(ctx.totalHorasObra('w'),7);assert.equal(ctx._custosContabilizadosObra('w').total,70);
});
test('an explicit manual correction replaces only its linked session, preserving other sessions',()=>{
 const {ctx,dados}=setup({folhasObra:[sheet('corrected','r','2026-11-02',3,{servicoId:'os',picagensVinculadas:[{tipo:'os',id:'am',manual:true}]})],ponto:[clock('am','r','2026-11-02','08:00','12:00',{servicoId:'os'}),clock('pm','r','2026-11-02','13:00','17:00',{servicoId:'os'})]});const before=JSON.stringify(dados);assert.equal(ctx.totalHorasObra('w'),7);assert.equal(JSON.stringify(dados),before);
});
test('normal mandatory work exit includes the morning instead of a fixed afternoon-only value',()=>{
 const {ctx}=setup({obraPontoLonga:[clock('am','r','2026-11-03','08:00','12:00',{obraId:'w',pausaAlmoco:true}),clock('pm','r','2026-11-03','13:00',null,{obraId:'w'})]});Object.assign(ctx,{usuarioLogado:{id:'r'},_folhaObrigHorasFixas:4});assert.equal(ctx._folhaObrigCalcularHoras('w'),8);
});
test('legacy flags cannot hide a colleagues clocks unless that colleague has a matching sheet',()=>{
 const {ctx}=setup({ponto:[clock('f','f','2026-11-02','08:00','12:00',{servicoId:'os',usadoEmFolha:true})],folhasObra:[sheet('responsible','r','2026-11-02',4,{servicoId:'os'})]});assert.equal(ctx._horasPicadasOS('os','f','2026-11-02'),4);
});
test('individual internal PDF resolves supervisor salary through the same cost function as Financeiro',()=>{
 const {ctx,dados}=setup();dados.encarregados.push(own({id:'supervisor',ordenadoBruto:1732,horasSemanais:40}));const pdf=source.slice(source.indexOf('        async function gerarPDFFolha('));const start=pdf.indexOf('            const custoHora =');const end=pdf.indexOf('            const custoTotal =',start);Object.assign(ctx,{tipo:'empresa',f:{funcionarioId:'supervisor',adminId:'a'}});vm.runInContext(pdf.slice(start,end)+'\nvar taxaPdf=custoHora;',ctx);assert.equal(ctx.taxaPdf,10);
});
function standaloneTeamExample(){
 const t=setup({obras:[],servicos:[own({id:'os',numeroRegisto:'OS-EXEMPLO-2',obraId:null,valor:80,status:'concluído'})],ponto:[clock('ant','f','2026-11-03','08:34:49','09:04:26',{servicoId:'os'}),clock('ped','r','2026-11-03','08:34:58','09:04:00',{servicoId:'os'})],folhasObra:[sheet('signed','r','2026-11-03',0.5,{obraId:null,servicoId:'os',assinatura:'original-signature'})]});
 t.dados.funcionarios[0].nome='Técnico A';t.dados.funcionarios[1].nome='Técnico B';
 Object.assign(t.ctx,{_kmPercorridosOS:()=>0,obterNomeFuncionario:id=>t.dados.funcionarios.find(f=>f.id===id)?.nome,_colegasEnvolvidosNaFolha:()=>['f']});return t;
}
test('standalone OS with two precise clock records and one signed sheet totals 58 min 39 s, never 30 or 88 minutes',()=>{
 const {ctx,dados}=standaloneTeamExample(),before=JSON.stringify(dados);const mapa=ctx._horasContabilizadasOSPorPessoa('os');assert.equal(Math.round(mapa.f*3600),1777);assert.equal(Math.round(mapa.r*3600),1742);
 const resumo=ctx._resumoTempoFolha(dados.folhasObra[0]);assert.equal(ctx._formatarTempoTrabalhado(resumo.horas),'58 min 39 s');assert.equal(resumo.total,10.76);assert.equal(JSON.stringify(dados),before);
});
test('OS PDF shows each technician and totals that match the financial summary',()=>{
 const {ctx,dados,tables}=standaloneTeamExample();
 dados.artigos=[own({id:'material',nome:'Material',precoCompra:2.50})];
 dados.movimentosStock=[own({tipo:'saida',origemTipo:'os',origemId:'os',artigoId:'material',quantidade:2})];
 ctx._unidadeLabel=()=> 'un';
 ctx._gerarPDFRelatorioOS('os',false);
 const summary=tables.find(t=>t.body?.some(r=>r[0]==='Tempo total de mão de obra')).body;assert.equal(summary.find(r=>r[0]==='Tempo total de mão de obra')[1],'58 min 39 s');assert.equal(summary.find(r=>r[0]==='Nº de funcionários envolvidos')[1],'2');
 const sheets=tables.find(t=>t.head?.[0].includes('Tempo da equipa (dia)'));assert.equal(sheets.body[0][3],'58 min 39 s');
 const people=tables.find(t=>t.head?.[0].includes('Custo/hora'));
 assert.ok(tables.indexOf(people)<tables.indexOf(sheets));
 assert.deepEqual(plain(people.body),[
  ['Técnico A','29 min 2 s','10.00 €/h','4.84 €'],
  ['Técnico B','29 min 37 s','12.00 €/h','5.92 €'],
  ['TOTAL CUSTO PESSOAL','58 min 39 s','','10.76 €'],
  ['Materiais consumidos','','','5.00 €'],
  ['CUSTO TOTAL DA OS','','','15.76 €']
 ]);
 const fin=tables.find(t=>t.body?.some(r=>r[0]==='Valor a faturar')).body;
 assert.equal(fin.find(r=>r[0]==='Custo de mão de obra')[1],'10.76 €');
 assert.equal(fin.find(r=>r[0]==='Custo total')[1],'15.76 €');
 assert.equal(fin.find(r=>String(r[0]).startsWith('Margem'))[1],'64.24 €');
});
test('client OS report retains combined exact time but excludes rates, costs, margins and missing-cost messages',()=>{
 const {ctx,tables,texts}=standaloneTeamExample();ctx._gerarPDFRelatorioOS('os',true);const output=JSON.stringify({tables,texts});assert.match(output,/58 min 39 s/);assert(!/Custo\/hora|Margem|10\.76|69\.24|Custo em falta/.test(output));
});
test('several sheets for the same team/day cannot multiply the time displayed in list totals',()=>{
 const {ctx,dados}=standaloneTeamExample();const extra={...dados.folhasObra[0],id:'second',funcionarioId:'f',horasTrabalhadas:0.5};dados.folhasObra.push(extra);
 assert.equal(ctx._formatarTempoTrabalhado(ctx._totalTempoFolhasEquipa(dados.folhasObra)),'58 min 39 s');assert.equal(ctx._formatarTempoTrabalhado(ctx._resumoTempoFolha(extra).horas),'58 min 39 s');
});
test('duration formatter handles exact seconds, hour boundaries, zero and invalid values',()=>{
 const {ctx}=setup();for(const [n,text] of [[0,'0 s'],[1/3600,'1 s'],[3599/3600,'59 min 59 s'],[1,'1 h'],[3661/3600,'1 h 1 min 1 s'],[-1,'0 s'],[NaN,'0 s']])assert.equal(ctx._formatarTempoTrabalhado(n),text);
});
test('only attendees count; early departure, lunch and three different people retain their own durations',()=>{
 const {ctx,dados}=setup({ponto:[clock('r','r','2026-11-03','08:00:01','12:00:01',{servicoId:'os',pausaAlmoco:true}),clock('r2','r','2026-11-03','13:00:01','17:00:01',{servicoId:'os'}),clock('f','f','2026-11-03','08:00:01','12:00:01',{servicoId:'os',pausaAlmoco:true})]});dados.servicos[0].funcionariosIds=['r','f','absent'];assert.equal(ctx._formatarTempoTrabalhado(Object.values(ctx._horasContabilizadasOSPorPessoa('os')).reduce((n,h)=>n+h,0)),'12 h');assert.equal(ctx._horasContabilizadasOSPorPessoa('os').absent,undefined);
});
test('the signed sheet PDF includes the signature and team time while keeping costs internal',async()=>{
 const base='https://projeto.example.invalid';
 const path='empresa/folhasObra/signed/assinatura.png';
 const reference=base+'/storage/v1/object/public/anexos-privados/'+path;
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS1kAAAAASUVORK5CYII=';
 const data=Buffer.from(png,'base64');
 const inline='data:image/png;base64,'+png;
 class FileReader {
  async readAsDataURL(blob){
   try { this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64'); }
   catch(error){ this.onerror(error);return; }
   this.onload();
  }
 }
 for(const assinatura of [inline,reference]) for(const tipo of ['empresa','cliente']){
  const {ctx,dados}=standaloneTeamExample(),output=[],images=[],downloads=[],saved=[];
  dados.folhasObra[0].assinatura=assinatura;
  dados.folhasObra[0].assinaturaNome='Cliente de teste';
  const before=JSON.stringify(dados);
  const target={lastAutoTable:{finalY:30},text:t=>output.push(String(t)),splitTextToSize:t=>[String(t)],getTextWidth:t=>String(t).length*2,autoTable:o=>{output.push(JSON.stringify(o.body));target.lastAutoTable={finalY:30}},addImage:(source,format)=>images.push([source,format])};
  const doc=new Proxy(target,{get:(o,k)=>k in o?o[k]:()=>{}});
  const supa={storage:{from:bucket=>({async download(caminho){
   downloads.push([bucket,caminho]);return {data:new Blob([data],{type:'image/png'})};
  }})}};
  Object.assign(ctx,{window:{jspdf:{jsPDF:class{constructor(){return doc}}}},anexosTG:criarAnexos(supa,base),FileReader,_tgGuardarPdf:(pdf,name)=>saved.push([pdf,name]),obterDescricaoOS:()=> 'OS-EXEMPLO-2',obterLogoEmpresa:()=>({nome:'Empresa exemplo',logo:null}),obterClienteDaFolha:()=>null});
  vm.runInContext(fn('gerarPDFFolha'),ctx);await ctx.gerarPDFFolha('signed',tipo);
  const text=output.join(' ');assert.match(text,/58 min 39 s/);assert.match(text,/29 min 37 s/);assert.match(text,/29 min 2 s/);assert.match(text,/Responsável pela folha/i);
  assert.match(text,/Assinatura do cliente \(Cliente de teste\)/);
  assert.deepEqual(images,[[inline,'PNG']]);
  assert.deepEqual(downloads,assinatura===reference?[['anexos-privados',path]]:[]);
  assert.deepEqual(saved,[[doc,'folha_OS_EXEMPLO_2_'+(tipo==='empresa'?'interno':'cliente')+'.pdf']]);
  if(tipo==='empresa')assert.match(text,/10\.76 €/);else assert.doesNotMatch(text,/10\.76|4\.84|5\.92|USO INTERNO/);
  assert.equal(JSON.stringify(dados),before);
 }
});
test('work and linked OS sheets in the same day cannot duplicate a group total',()=>{
 const {ctx,dados}=setup({ponto:[clock('os','r','2026-11-03','08:00','12:00',{servicoId:'os'})],obraPontoLonga:[clock('direct','r','2026-11-03','13:00','17:00',{obraId:'w'})],folhasObra:[sheet('direct','r','2026-11-03',4),sheet('os','r','2026-11-03',4,{servicoId:'os'})]});assert.equal(ctx._totalTempoFolhasEquipa(dados.folhasObra),8);
});
function workReportExample(estado='ativa'){
 const t=setup({obras:[own({id:'w',nome:'Obra exemplo',estado,valor:350,responsaveisIds:['r','f','absent']})],ponto:[clock('osr','r','2026-11-03','08:34:58','09:04:00',{servicoId:'os'}),clock('osf','f','2026-11-03','08:34:49','09:04:26',{servicoId:'os'})],obraPontoLonga:[clock('duplicate','f','2026-11-03','08:34:49','09:04:26',{obraId:'w'})],folhasObra:[sheet('one-signature','r','2026-11-03',0.5)],relatoriosEspecialidade:[own({id:'done',servicoId:'os',tipo:'RSI',numeroDocumento:'DEMO-RSI-1',data:'2026-11-03'}),own({id:'draft',servicoId:'os',tipo:'RSI',numeroDocumento:'DRAFT-DO-NOT-SHOW',rascunho:true}),{id:'foreign',servicoId:'os',tipo:'RSI',numeroDocumento:'FOREIGN-DO-NOT-SHOW',adminId:'other'}]});
 t.dados.servicos[0].numeroRegisto='OS-EXEMPLO-2';Object.assign(t.ctx,{obterNomeFuncionario:id=>t.dados.funcionarios.find(f=>f.id===id)?.nome||'Pessoa'});return t;
}
test('active and completed works show combined exact time, direct and linked OS clocks, team sheet and completed specialties',()=>{
 for(const estado of ['ativa','concluida']){
  const {ctx,dados,tables,texts}=workReportExample(estado),before=JSON.stringify(dados);ctx.gerarReportFinalObra('w',false);
  const summary=tables.find(t=>t.body?.some(r=>r[0]==='Tempo total de mão de obra')).body;assert.equal(summary.find(r=>r[0]==='Tempo total de mão de obra')[1],'58 min 39 s');assert.equal(summary.find(r=>r[0]==='Nº de funcionários envolvidos')[1],'2');
  const clocks=tables.find(t=>t.head?.[0].includes('Origem'));assert.equal(clocks.body.length,3);assert(clocks.body.some(r=>r[2]==='Obra'));assert(clocks.body.some(r=>r[2]==='OS OS-EXEMPLO-2'));
  const sheetTable=tables.find(t=>t.head?.[0].includes('Tempo da equipa (dia)'));assert.equal(sheetTable.body[0][3],'58 min 39 s');
  const reports=tables.find(t=>t.head?.[0].includes('Nº do documento'));assert.equal(reports.body.length,1);assert.equal(reports.body[0][1],'DEMO-RSI-1');
  const output=JSON.stringify({tables,texts});assert(!output.includes('DO-NOT-SHOW'));assert.equal(JSON.stringify(dados),before);
 }
});
test('work client PDF retains team time, sheets and specialty documents without any internal money or salary rates',()=>{
 const {ctx,tables,texts}=workReportExample();ctx.gerarReportFinalObra('w',true);const output=JSON.stringify({tables,texts});assert.match(output,/58 min 39 s/);assert.match(output,/DEMO-RSI-1/);assert.doesNotMatch(output,/Financeiro|Custo\/hora|Custo de mão|Margem de lucro|10\.00 €/);
});
test('works with no clocks keep valid manual-sheet time without adding assigned absentees',()=>{
 const {ctx,tables}=setup({obras:[own({id:'w',nome:'Manual',responsaveisIds:['r','f']})],folhasObra:[sheet('manual','r','2026-11-03',1.25,{picagensVinculadas:[]})]});ctx.gerarReportFinalObra('w',false);const summary=tables.find(t=>t.body?.some(r=>r[0]==='Tempo total de mão de obra')).body;assert.equal(summary.find(r=>r[0]==='Tempo total de mão de obra')[1],'1 h 15 min');assert.equal(summary.find(r=>r[0]==='Nº de funcionários envolvidos')[1],'1');assert(!tables.some(t=>t.head?.[0].includes('Origem')));
});
