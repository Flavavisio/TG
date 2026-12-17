const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const src=fs.readFileSync('app-principal.js','utf8'), css=fs.readFileSync('styles.css','utf8');
const fn=name=>{const m=src.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'));assert(m,name);return m[0];};
const names=['_tgfPodeGerir','_tgfPessoas','_tgfPerfil','_tgfPerfilNome','_tgfEstado','_tgfEstadoNome','_tgfAlertas','_tgfFiltrados','_tgfAcoes','_tgfPessoa','_tgfFechar','_tgfExecutar','_tgfDialog','tgfAbrirAcoes','tgfAbrirFicha','tgfExportar','tgfVista','renderizarFuncionarios','_aplicarFiltroOrdenacao'];
const fixture=names.map(fn).join('\n')+String.raw`
let usuarioLogado={role:'admin',id:'a',adminId:'a'};
const dados={funcionarios:[
{id:'f1',adminId:'a',nome:'André Simões',cargo:'Técnico',role:'funcionario',contaConfirmada:false,email:'andre@example.invalid',telefone:'123',horasSemanais:40,apoliceNumero:'1',apoliceSeguradora:'A',apoliceValidade:'2026-12-19'},
{id:'f2',adminId:'a',nome:'Vanda',cargo:'Administrativa',role:'subadmin',suspenso:true,horasSemanais:35},
{id:'f3',adminId:'a',nome:'Rui <script>alert(1)</script>',cargo:'Vendas',role:'vendedor',horasSemanais:40, foto:'javascript:alert(1)'},
{id:'x',adminId:'b',nome:'Outra empresa',role:'funcionario'}],
encarregados:[{id:'e1',adminId:'a',nome:'Gomes',role:'encarregado',funcionariosIds:['f1']}]};
const _tenantId=()=>usuarioLogado.adminId, getFuncionariosByAdmin=id=>dados.funcionarios.filter(f=>f.adminId===id);
const escapeHtmlSimples=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]),escapeArgumentoEvento=v=>escapeHtmlSimples(JSON.stringify(String(v)));
const _getTableState=()=>({}),_atualizarSetaOrdenacao=()=>{};
const getDataHoje=()=> '2026-12-17',_fmtDataAg=d=>d.toISOString().slice(0,10);
const adminAtual=()=>({segurosAtivo:true,shstAtivo:true}),moduloMateriaisEntregaAtivo=()=>true;
const feriasDisponiveis=id=>id==='f1'?8:22,feriasTotaisPessoa=()=>22,feriasDetalheDisponiveis=()=>({quotaAno:22,transitados:0});
const pontoAssiduidadeAtivo=()=>true,computarAssiduidade=()=>({dias:[{}],total:7.5});
let calls=[],exported;
const abrirModal=(...x)=>calls.push(['edit',...x]),abrirModalEditarEncarregado=(...x)=>calls.push(['enc-edit',...x]),abrirModalPermissoes=(...x)=>calls.push(['permissions',...x]),definirPin=(...x)=>calls.push(['pin',...x]),repararContaAcesso=(...x)=>calls.push(['repair',...x]),abrirMateriaisEntrega=(...x)=>calls.push(['materials',...x]),toggleSuspensaoPessoa=(...x)=>calls.push(['suspension',...x]),excluirEncarregado=(...x)=>calls.push(['delete-enc',...x]),excluirEntidade=(...x)=>calls.push(['delete',...x]),abrirSecao=(...x)=>calls.push(['section',...x]);
const XLSX={utils:{book_new:()=>({}),aoa_to_sheet:rows=>(exported=rows,{}),book_append_sheet:()=>{}},writeFile:()=>{}};
`;
(async()=>{
 const options={headless:true};if(process.env.TG_CHROMIUM)options.executablePath=process.env.TG_CHROMIUM;
 const browser=await chromium.launch(options);
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const template=fs.readFileSync('index.html','utf8');const start=template.indexOf('    <div id="secao-funcionarios"'),end=template.indexOf('    <div id="secao-encarregados"',start);
 await page.setContent('<style>'+css+'</style>'+template.slice(start,end));
 await page.addScriptTag({content:fixture});await page.evaluate(()=>{document.querySelector('#secao-funcionarios').classList.add('active');document.querySelector('#secao-funcionarios').style.display='block';renderizarFuncionarios()});
 const rows=page.locator('#tabelaFuncionarios tr'); assert.equal(await rows.count(),4);assert(!await page.getByText('Outra empresa').count());
 assert.equal(await page.locator('.tgf-status-pendente').count(),1);assert.equal(await page.locator('.tgf-status-suspenso').count(),1);
 assert.equal(await page.locator('img[src^="javascript:"]').count(),0);
 await page.locator('#tg-search-funcionarios').fill('andre');assert.equal(await rows.count(),1);
 await page.locator('#tgfExportar').click();assert.equal(await page.evaluate(()=>exported.length),2);assert.equal(await page.evaluate(()=>exported[1][0]),'André Simões');
 await page.getByRole('button',{name:'Mais ações de André Simões'}).click();await page.getByText('Definir PIN do modo quiosque',{exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>calls.at(-1)),['pin','funcionario','f1']);
 await page.getByRole('button',{name:'André Simões',exact:true}).click();await page.getByRole('button',{name:'Documentação',exact:true}).click();assert(await page.getByText('Seguro de acidentes de trabalho — a vencer',{exact:false}).count());
 await page.getByRole('button',{name:'Assiduidade',exact:true}).click();assert(await page.getByText('7.5 h',{exact:true}).count());await page.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.locator('#tg-search-funcionarios').fill('');await page.locator('#tgfPerfil').selectOption('subadmin');assert.equal(await rows.count(),1);
 await page.getByRole('button',{name:'Mais ações de Vanda'}).click();assert(await page.getByText('Gerir permissões',{exact:true}).count());await page.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.locator('#tgfPerfil').selectOption('');await page.locator('#tgfEstado').selectOption('suspenso');assert.equal(await rows.count(),1);
 await page.locator('#tgfEstado').selectOption('');await page.getByRole('button',{name:'Cartões',exact:true}).click();assert(await page.locator('#secao-funcionarios.tgf-cards').count());
 if(process.env.TG_SCREENSHOTS){await page.getByRole('button',{name:'Lista',exact:true}).click();await page.screenshot({path:process.env.TG_SCREENSHOTS+'/directory.png'});}
 await page.evaluate(()=>{usuarioLogado={role:'subadmin',id:'f2',adminId:'a'};renderizarFuncionarios()});await page.getByRole('button',{name:'Mais ações de Vanda'}).click();assert.equal(await page.getByText('Gerir permissões',{exact:true}).count(),0);await page.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.evaluate(()=>{usuarioLogado={role:'encarregado',id:'e1',adminId:'a'};renderizarFuncionarios()});assert.equal(await rows.count(),1);assert.equal(await page.locator('#tgfExportar').isVisible(),false);assert.equal(await page.locator('.tgf-actions').count(),0);
 await page.evaluate(()=>_tgfExecutar('f1','funcionario','eliminar'));assert.equal(await page.evaluate(()=>calls.some(c=>c[0]==='delete')),false);
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{usuarioLogado={role:'admin',id:'a',adminId:'a'};renderizarFuncionarios()});assert(await page.locator('#secao-funcionarios.tgf-cards').count());
 if(process.env.TG_SCREENSHOTS)await page.screenshot({path:process.env.TG_SCREENSHOTS+'/mobile.png'});
 console.log('Funcionários: filtros, pesquisa, cartões, ficha, exportação, ações e permissões OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
