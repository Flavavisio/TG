const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('app-principal.js','utf8');
const fn=name=>source.match(new RegExp('        function '+name+'\\([^]*?\\n        \\}'))[0];
function setup(){
 const own=x=>({adminId:'admin',...x}),sheet=(id,f,h,other={})=>own({id,funcionarioId:f,horasTrabalhadas:h,descricao:'Trabalho antigo',data:'2026-10-21',...other});
 const data={obras:[own({id:'w',nome:'Instalação de bastidor',estado:'ativa',valor:1450})],servicos:[own({id:'os',obraId:'w'})],
 folhasObra:[sheet('1','m',9,{servicoId:'os'}),sheet('2','m',7,{obraId:'w',servicoId:'os'}),sheet('3','l',8,{obraId:'w'}),sheet('4','l',7.6,{obraId:'w'}),sheet('5','b',5,{obraId:'w'}),sheet('6','b',5.9,{obraId:'w'})],
 funcionarios:[own({id:'b',nome:'Bruno',ordenadoBruto:1000,horasSemanais:40})],encarregados:[own({id:'l',nome:'Luís'})],administradores:[{id:'admin',nome:'Admin'},{id:'m',adminId:'admin',nome:'Mario'}],
 ponto:[own({id:'pm',funcionarioId:'m',servicoId:'os',entrada:'08:00',saida:'15:00'}),own({id:'pl',funcionarioId:'l',servicoId:'os',entrada:'08:00',saida:'15:36'}),own({id:'pb',funcionarioId:'b',servicoId:'os',entrada:'08:00',saida:'18:54'})],
 obraPontoLonga:[own({id:'long',obraId:'w',funcionarioId:'m',entrada:'08:00',saida:'17:00'})]};
 const tables=[],texts=[],screen={innerHTML:''};let materials=[{artigo:'Material A',cons:1,prev:1,precoUnit:277.96,valorConsumido:277.96},{artigo:'Espelho',cons:1,prev:0,precoUnit:null,valorConsumido:null}];
 const doc={lastAutoTable:{finalY:20},setFontSize(){},setTextColor(){},text(t){texts.push(t)},addPage(){},autoTable(o){tables.push(o);this.lastAutoTable={finalY:(o.startY||20)+20}}};
 const ctx=vm.createContext({dados:data,usuarioLogado:{id:'admin',role:'admin'},_tenantId:()=> 'admin',document:{getElementById:()=>screen},calcularHoras:(a,b)=>{const h=s=>Number(s.slice(0,2))+Number(s.slice(3))/60;return h(b)-h(a)},_obraMatRows:()=>materials,_finEur:n=>Number(n).toFixed(2)+' €',escapeHtmlSimples:s=>String(s).replace(/</g,'&lt;'),_novoPdf:()=>doc,_pdfArmHeader:()=>20,_hexParaRgb:()=>[0,0,100],_tenantArmazem:()=> 'admin',_moradaCompletaObra:()=> 'Morada',obterNomeFuncionario:id=>id,obterNomeCliente:()=> 'Cliente',_estadoBadgeObra:()=>{},getDataHoje:()=> '2026-10-28',_kmPercorridosObra:()=>0,_tgGuardarPdf:()=>{},_hoje10:()=> '2026-10-28'});
 vm.runInContext(['_dataOrigemObra','_obrasLongaDataCriacao','_horasContabilizadasOSPorPessoa','_custosPessoasHoras','_resumoTempoFolha','_colegasEnvolvidosNaFolha','_formatarTempoTrabalhado','_somarIntervalosPicagem','_horasObraPorFuncionario','_horasContabilizadasObraPorPessoa','totalHorasObra','_custoHoraPessoa','_custosContabilizadosObra','_podeGerirRegisto','gerarReportFinalObra','_renderizarFinanceiroObra'].map(fn).join('\n'),ctx);
 return {ctx,data,tables,screen,texts,setMaterials:x=>materials=x};
}
test('historic OS-only and direct sheets yield 42 h 30 min in total, costs and final PDF table, without duplicate clock time',()=>{
 const {ctx,data,tables}=setup();const before=JSON.stringify(data);assert.equal(ctx.totalHorasObra('w'),42.5);
 const result=ctx._custosContabilizadosObra('w');assert.deepEqual(JSON.parse(JSON.stringify(result.linhas.map(x=>x.horas))),[16,15.6,10.9]);
 ctx.gerarReportFinalObra('w',false);
 const costs=tables.find(t=>t.head?.[0].includes('Horas contabilizadas'));assert.deepEqual(JSON.parse(JSON.stringify(costs.body.map(r=>r[1]))),['16 h','15 h 36 min','10 h 54 min','42 h 30 min']);
 const last=tables.at(-1);assert.deepEqual(JSON.parse(JSON.stringify(last.body.map(r=>r[1]))),['16 h','15 h 36 min','10 h 54 min','42 h 30 min']);assert.equal(JSON.stringify(data),before,'Recalculation must not rewrite historic records');
});
test('missing individual and material costs remain explicit subtotals with no invented margin',()=>{
 const {ctx,tables,screen}=setup(),r=ctx._custosContabilizadosObra('w');assert.equal(r.maoDeObra,null);assert.equal(r.total,null);assert.equal(r.semCusto.length,2);assert.equal(r.semPreco.length,1);assert(r.subtotalPessoal>62&&r.subtotalPessoal<64);
 ctx.gerarReportFinalObra('w',false);const fin=tables.find(t=>t.body?.some(r=>r[0]==='Valor faturado')).body;
 assert(fin.some(r=>r.includes('Total incompleto — faltam custos')));assert(!fin.some(r=>String(r[0]).startsWith('Margem')));assert(fin.some(r=>String(r[1]).includes('Mario, Luís')));
 const costs=tables.find(t=>t.head?.[0].includes('Horas contabilizadas'));assert.equal(costs.body.at(-1)[0],'SUBTOTAL — INCOMPLETO');
 ctx._renderizarFinanceiroObra('w');assert.match(screen.innerHTML,/Total incompleto/);assert.match(screen.innerHTML,/Subtotal mão de obra/);assert.match(screen.innerHTML,/Espelho/);
});
test('admin and supervisor rates are resolved within the tenant; configured work rate fills missing individual rates',()=>{
 const {ctx,data,setMaterials,screen}=setup();data.administradores.find(x=>x.id==='m').ordenadoBruto=2000;data.administradores.find(x=>x.id==='m').horasSemanais=40;data.encarregados[0].ordenadoBruto=1500;data.encarregados[0].horasSemanais=40;
 setMaterials([{artigo:'Material',cons:1,precoUnit:277.96,valorConsumido:277.96}]);let r=ctx._custosContabilizadosObra('w');assert.equal(r.completo,true);assert.equal(r.total,Math.round((r.subtotalPessoal+277.96)*100)/100);assert(r.linhas.every(x=>x.origem==='Ficha da pessoa'));
 ctx._renderizarFinanceiroObra('w');assert(!screen.innerHTML.includes('Total incompleto'));assert(screen.innerHTML.includes(ctx._finEur(r.total)));
 delete data.encarregados[0].ordenadoBruto;data.obras[0].custoHora=12;r=ctx._custosContabilizadosObra('w');const l=r.linhas.find(x=>x.id==='l');assert.equal(l.taxa,12);assert.equal(l.origem,'Custo/hora da obra');assert.equal(l.custo,187.2);assert.equal(r.completo,true);
 data.encarregados[0].adminId='foreign';assert.equal(ctx._custoHoraPessoa('l','admin'),null);
});
test('foreign tenant time, invalid salaries and unused unpriced materials cannot corrupt costs',()=>{
 const {ctx,data,setMaterials}=setup();data.folhasObra.push({id:'bad',adminId:'foreign',obraId:'w',funcionarioId:'b',descricao:'Other',horasTrabalhadas:999});data.ponto.push({adminId:'foreign',servicoId:'os',funcionarioId:'outsider',entrada:'00:00',saida:'23:00'});assert.equal(ctx.totalHorasObra('w'),42.5);
 for(const invalid of [-1000,'NaN',Infinity]){data.funcionarios[0].ordenadoBruto=invalid;assert.equal(ctx._custoHoraPessoa('b','admin'),null)}
 data.obras[0].custoHora=0;setMaterials([{artigo:'Planeado',prev:5,cons:0,precoUnit:null}]);const r=ctx._custosContabilizadosObra('w');assert.equal(r.semPreco.length,0);assert.equal(r.total,0);
});
test('client PDFs keep the same hours and never expose salaries, rates, costs or missing-cost warnings',()=>{
 const {ctx,tables,texts}=setup();ctx.gerarReportFinalObra('w',true);const output=JSON.stringify({tables,texts});assert(!/Custo\/hora|Subtotal|Custo em falta|Custo de mão|Ficha da pessoa|62\.93/.test(output));assert.equal(tables.at(-1).body.at(-1)[1],'42 h 30 min');
});

test('administrative expenses reduce the margin and appear itemised in the internal PDF only', () => {
 const {ctx, data, setMaterials, tables, screen} = setup();
 data.obras[0].custoHora = 0;
 data.funcionarios[0].ordenadoBruto = null;
 setMaterials([]);
 const gastos = [{descricao:'Hotel', valor_centimos:12345}, {descricao:'Alimentação', valor_centimos:2055}];
 const custos = ctx._custosContabilizadosObra('w', [], gastos);
 assert.equal(custos.totalOutrosGastos, 144);
 assert.equal(custos.total, 144);

 ctx._renderizarFinanceiroObra('w', gastos);
 assert.match(screen.innerHTML, /1306.00 €/);
 ctx.gerarReportFinalObra('w', false, gastos);
 const linhas = tables.find(t => t.body.some(r => r[0] === 'Valor faturado')).body;
 assert(linhas.some(([desc, total]) => desc === 'Outros gastos — Hotel' && total === '123.45 €'));
 assert(linhas.some(([desc, total]) => desc.startsWith('Margem') && total.startsWith('1306.00 €')));

 for (const role of ['funcionario', 'encarregado', 'cliente', 'superadmin']) {
     ctx.usuarioLogado = {role, adminId:'admin'};
     tables.length = 0;
     ctx.gerarReportFinalObra('w', false, gastos);
     assert.doesNotMatch(JSON.stringify(tables), /Hotel|Alimentação|Outros gastos|Margem/);
 }
 ctx.usuarioLogado = {role:'subadmin', id:'sub', adminId:'admin'};
 tables.length = 0;
 ctx.gerarReportFinalObra('w', true, gastos);
 assert.doesNotMatch(JSON.stringify(tables), /Hotel|Alimentação|Outros gastos|Margem/);
});


test('Obras: criação automática, edição sem alterar a data e leitura de IDs históricos',()=>{
 const {ctx,data}=setup();
 Object.assign(ctx,{gerarId:()=> 'new',guardarDados(){},fecharModal(){},renderizarTudo(){},renderizarArmazemTudo(){}});
 vm.runInContext(fn('_guardarArmazem'),ctx);
 const inicio=Date.now();
 ctx._guardarArmazem('obras',{nome:'Teste'},false);
 const dataCriacao=data.obras.at(-1).dataCriacao;
 assert(dataCriacao>=inicio && dataCriacao<=Date.now());
 ctx.idEditando='new';
 ctx._guardarArmazem('obras',{nome:'Atualizada'},true);
 assert.equal(data.obras.at(-1).dataCriacao,dataCriacao);
 const hora=Date.UTC(2025,9,10,12);
 assert.equal(ctx._dataOrigemObra({id:hora.toString(36)+'abcd'}),hora);
 assert.equal(ctx._obrasLongaDataCriacao({id:'sem-data'}),'—');
});

test('Obras → Interno: recupera saídas de OS e folhas sem repetir consumos ou misturar empresas',()=>{
 const {ctx,data,tables}=setup();
 vm.runInContext([fn('_recebidoObraArtigo'),fn('_obraMatRows')].join('\n'),ctx);
 const own={adminId:'admin'};
 data.obras[0].custoHora=10;
 data.artigos=[{...own,id:'a',nome:'Cabo',referencia:'CAB',unidade:'m',precoCompra:3},{...own,id:'b',nome:'Ficha',precoCompra:2}];
 data.obraMateriais=[{...own,obraId:'w',artigoId:'a',qtdConsumida:4,qtdPrevista:5}];
 const mov={...own,tipo:'saida',origemTipo:'os',origemId:'os',artigoId:'b',quantidade:2};
 data.movimentosStock=[{...mov,id:'1',artigoId:'a',quantidade:4,obraId:'w'},{...mov,id:'2'},{...mov,id:'2'},
  {...mov,id:'3',origemTipo:'folha',origemId:'1'},{...mov,id:'4',adminId:'outro'},{...mov,id:'5',obraId:'outra'},{...mov,id:'6',tipo:'entrada'}];
 assert.equal(ctx._custosContabilizadosObra('w').subtotalMateriais,20);
 ctx.gerarReportFinalObra('w',false);
 assert(tables[1].body.some(r=>r[0]==='Custo de materiais consumidos' && r[1]==='20.00 €'));
 assert(tables.some(t=>t.body.some(r=>r[0]==='CAB · Cabo' && r[2]==='4 m' && r[3]==='12.00 €')));
 assert(tables.some(t=>t.body.some(r=>r[0]==='Ficha' && r[3]==='8.00 €')));
 assert(tables.some(t=>t.body.some(r=>r[0]==='Luís' && r[4]==='156.00 €')));
});

test('Obras: data de criação sobrevive ao formato da base de dados',()=>{
 const {ctx}=setup();
 const conversions=source.match(/const msToISO = .*\n\s*const isoToMs = .*/)[0];
 const mapping=source.match(/obras: \{\s*tabela: 'obras',([\s\S]*?)\n            \}/)[1];
 const codec=vm.runInContext(conversions+'\nconst nn=v=>v||null; ({'+mapping+'})',ctx);
 const dataCriacao=Date.UTC(2026,6,10,23,30);
 const row=codec.to({id:'1',dataCriacao});
 assert.equal(row.data_criacao,new Date(dataCriacao).toISOString());
 assert.equal(codec.from(row).dataCriacao,dataCriacao);
});

test('Obras: relatório interno com subadministrador e sem divulgação de custos a técnicos', async()=>{
 const {ctx,tables}=setup();
 const download=source.match(/        async function _descarregarRelatorioObra\([^]*?\n        \}/)[0];
 ctx._buscarOutrosGastosObra=async()=>[{descricao:'Gasóleo',valor_centimos:2000}];
 vm.runInContext(download,ctx);
 ctx.usuarioLogado={role:'subadmin',adminId:'admin'};
 await ctx._descarregarRelatorioObra('w',false);
 assert.match(JSON.stringify(tables),/Gasóleo/);
 tables.length=0;
 ctx.usuarioLogado={role:'funcionario',adminId:'admin'};
 await ctx._descarregarRelatorioObra('w',false);
 assert.doesNotMatch(JSON.stringify(tables),/Gasóleo|Custo de materiais|Valor faturado|Custo por pessoa/);
});

test('Interno detalhado: picagens, subtotal diário e individual, produtos e despesas separados',()=>{
 const {ctx,data,tables,setMaterials}=setup();
 data.obras[0].custoHora=12;
 data.folhasObra=[];
 const p={adminId:'admin',funcionarioId:'l',data:'2026-12-10',obraId:'w'};
 data.obraPontoLonga=[{...p,entrada:'08:00',saida:'12:00',motivoSaida:'almoco'},
  {...p,entrada:'13:00',saida:'17:00'},{...p,data:'2026-12-11',entrada:'08:30',saida:'10:00'}];
 data.ponto=[{...p,servicoId:'os',entrada:'09:00',saida:'10:00'},
  {...p,funcionarioId:'m',servicoId:'os',entrada:'10:00',saida:'12:30'}];
 setMaterials([{artigo:'Sensor',referencia:'S1',un:'un',cons:3,prev:4,precoUnit:12,valorConsumido:36,precoVenda:20},
  {artigo:'Planeado',cons:0,prev:2,precoUnit:9,valorConsumido:0}]);
 const gastos=[{descricao:'Portagens',valor_centimos:570}];
 ctx.gerarReportFinalObra('w',false,gastos);
 const find=key=>tables.find(t=>t.head?.[0].includes(key)).body;
 const clocks=find('Entrada');
 assert.equal(clocks.length,5);
 assert.equal(clocks[0][6],'Saída para almoço');
 assert(clocks.some(r=>r[2].startsWith('OS ')&&r[3]==='09:00'));
 const days=find('Custo do dia');
 assert(days.some(r=>r[0]==='Luís'&&r[1]==='10/12/2026'&&r[3]==='8 h'&&r[5]==='96.00 €'));
 assert(days.some(r=>r[0]==='Luís'&&r[1]==='Subtotal'&&r[5]==='114.00 €'));
 assert(days.some(r=>r[0]==='Mario'&&r[1]==='Subtotal'&&r[5]==='30.00 €'));
 assert.equal(find('Horas contabilizadas').at(-1)[4],'144.00 €');
 const products=find('Venda total');
 assert.equal(products.length,2);
 assert.deepEqual([...products[0]],['S1 · Sensor','12.00 €','3 un','36.00 €','20.00 €','60.00 €']);
 assert.equal(find('Descrição da despesa')[0][1],'5.70 €');
 assert(tables[1].body.some(r=>r[0]==='Custo total da obra'&&r[1]==='185.70 €'));
 tables.length=0;
 ctx.gerarReportFinalObra('w',true,gastos);
 assert.doesNotMatch(JSON.stringify(tables),/Custo do dia|Venda total|Portagens|185.70 €/);
});
