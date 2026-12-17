const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('app-principal.js','utf8');
const fn=name=>{const m=src.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'));assert(m,name);return m[0]};
function setup(role='admin'){
 const calls=[],els={};for(const id of ['tg-search-funcionarios','tgfPerfil','tgfEstado','tabelaFuncionarios','emptyFunc','tgfContadores','tgfCount','tgfNovo','tgfExportar'])els[id]={value:'',style:{},dataset:{},replaceChildren(){}};
 const f1={id:'f1',adminId:'a',nome:'André',cargo:'Técnico',role:'funcionario',contaConfirmada:false,apoliceNumero:'x',apoliceSeguradora:'A',apoliceValidade:'2026-12-19',foto:'javascript:alert(1)'};
 const f2={id:'f2',adminId:'a',nome:'Vanda',role:'subadmin',suspenso:true};
 const f3={id:'f3',adminId:'a',nome:'<script>bad</script>',role:'vendedor'};
 const c=vm.createContext({usuarioLogado:{role,id:role==='encarregado'?'e':'a'},dados:{funcionarios:[f1,f2,f3,{id:'x',adminId:'b',nome:'Other tenant'}],encarregados:[{id:'e',nome:'Gomes',adminId:'a',funcionariosIds:['f1']}]},document:{getElementById:id=>els[id]},window:{},Option:function(){},_tenantId:()=> 'a',getFuncionariosByAdmin:id=>c.dados.funcionarios.filter(f=>f.adminId===id),_getTableState:()=>({}),_atualizarSetaOrdenacao:()=>{},getDataHoje:()=> '2026-12-17',_fmtDataAg:d=>d.toISOString().slice(0,10),adminAtual:()=>({segurosAtivo:true}),moduloMateriaisEntregaAtivo:()=>true,feriasDisponiveis:id=>id==='f1'?8:22,feriasTotaisPessoa:()=>22,definirPin:(...x)=>calls.push(x),abrirModalPermissoes:(...x)=>calls.push(['permission',...x]),excluirEntidade:(...x)=>calls.push(['delete',...x]),XLSX:{utils:{book_new:()=>({}),aoa_to_sheet:rows=>(c.exported=rows,{}),book_append_sheet:()=>{}},writeFile:()=>{}},console});
 const helpers=['_tgfPodeGerir','_tgfPessoas','_tgfPerfil','_tgfPerfilNome','_tgfEstado','_tgfEstadoNome','_tgfAlertas','_tgfFiltrados','_tgfAcoes','_tgfPessoa','_tgfFechar','_tgfExecutar','tgfExportar','renderizarFuncionarios','_aplicarFiltroOrdenacao'];
 vm.runInContext(helpers.map(fn).join('\n'),c);
 c.escapeHtmlSimples=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);c.escapeArgumentoEvento=s=>c.escapeHtmlSimples(JSON.stringify(String(s)));
 return {c,els,calls,f1,f2};
}
test('list controls and export use the same tenant-scoped filters; text escaped',()=>{
 const {c,els}=setup();c.renderizarFuncionarios();assert.match(els.tabelaFuncionarios.innerHTML,/André/);assert.match(els.tabelaFuncionarios.innerHTML,/Gomes/);assert.doesNotMatch(els.tabelaFuncionarios.innerHTML,/Other tenant|<script>|src="javascript:/);assert.match(els.tabelaFuncionarios.innerHTML,/A aguardar ativação/);assert.match(els.tabelaFuncionarios.innerHTML,/Suspenso/);assert.match(els.tabelaFuncionarios.innerHTML,/width:36.36/);
 els['tg-search-funcionarios'].value='andre';c.renderizarFuncionarios();assert.match(els.tabelaFuncionarios.innerHTML,/André/);assert.doesNotMatch(els.tabelaFuncionarios.innerHTML,/Vanda/);c.tgfExportar();assert.equal(c.exported.length,2);assert.equal(c.exported[1][0],'André');
 els['tg-search-funcionarios'].value='';els.tgfEstado.value='suspenso';c.renderizarFuncionarios();assert.match(els.tabelaFuncionarios.innerHTML,/Vanda/);assert.doesNotMatch(els.tabelaFuncionarios.innerHTML,/André/);
});
test('existing action dispatch respects tenant, admin-only permissions, and supervisor visibility',()=>{
 const {c,calls,f2}=setup();c._tgfExecutar('f1','funcionario','pin');assert.deepEqual(calls,[['funcionario','f1']]);c._tgfExecutar('x','funcionario','eliminar');assert.equal(calls.length,1);c._tgfExecutar('f2','funcionario','permissoes');assert.equal(calls.length,2);c.usuarioLogado={role:'subadmin',id:'f2'};assert(!c._tgfAcoes(f2).some(a=>a[0]==='permissoes'));c._tgfExecutar('f2','funcionario','permissoes');assert.equal(calls.length,2);
 const {c:s,els}=setup('encarregado');s.renderizarFuncionarios();assert.match(els.tabelaFuncionarios.innerHTML,/André/);assert.doesNotMatch(els.tabelaFuncionarios.innerHTML,/Vanda|Mais ações/);assert.equal(els.tgfExportar.hidden,true);s.tgfExportar();assert.equal(s.exported,undefined);
});
test('documentation warnings depend on enabled modules and real expiry data',()=>{
 const {c,f1}=setup();assert.equal(c._tgfAlertas(f1,{}).length,0);assert.match(c._tgfAlertas(f1,{segurosAtivo:true})[0],/a vencer/);assert.match(c._tgfAlertas({...f1,apoliceValidade:'2026-12-01'},{segurosAtivo:true})[0],/vencido/);assert.match(c._tgfAlertas({...f1,apoliceNumero:''},{segurosAtivo:true})[0],/em falta/);assert.match(c._tgfAlertas(f1,{shstAtivo:true})[0],/SHST/);
});
test('both application entries have matching controls and cache version',()=>{
 for(const path of ['index.html','login.html']){const html=fs.readFileSync(path,'utf8');for(const id of ['tgfContadores','tg-search-funcionarios','tgfPerfil','tgfEstado','tgfExportar','tabelaFuncionarios'])assert(html.includes('id="'+id+'"'),path+' '+id);}
 const versions=['index.html','login.html','sw.js'].map(path=>{const match=fs.readFileSync(path,'utf8').match(/app-principal\.js\?v=([\w.-]+)/);assert(match,path+' app-principal version');return match[1];});
 assert.equal(new Set(versions).size,1,'both entries and service worker must reference the same application version');
});
