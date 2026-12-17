const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=name=>fs.readFileSync(name,'utf8');
const fn=(source,name)=>source.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'))[0];
function element(value=''){
 const classes=new Set();
 return {value,innerHTML:'',textContent:'',hidden:false,dataset:{},style:{},classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)},setAttribute(){},addEventListener(){},querySelector(){return null},querySelectorAll(){return []},remove(){},appendChild(){}};
}
function fixture(){
 const fields={};const field=(id,value='')=>fields[id]=element(value);
 const card=element(), overlay=field('modalGenericoOverlay');overlay.querySelector=()=>element();
 for(const id of ['modalGenericoTitulo','modalGenericoForm','modalGenericoCampos','modalGenericoAcoes','assist_estado','assist_cliente','assist_local','assist_assunto','assist_descricao','assist_prioridade','tgAssistStatus'])field(id);
 const alerts=[],writes=[];
 const context=vm.createContext({console,Date,JSON,Map,Set,Promise,document:{
   body:{appendChild(el){fields[el.id]=el;}},querySelector:()=>card,getElementById:id=>fields[id]||null,createElement:()=>element(),addEventListener(){}
 },location:{origin:'https://test.invalid'},MutationObserver:class{observe(){}},setInterval(){},setTimeout(){},alert:m=>alerts.push(m),
 usuarioLogado:{id:'enc',adminId:'tenant',role:'encarregado'},dados:{
  administradores:[{id:'tenant',empresa:'TG'}],
  clientes:[{id:'c',adminId:'tenant',nome:'Cliente'},{id:'foreign',adminId:'other',nome:'Foreign'}],
  locais:[{id:'l',adminId:'tenant',clienteId:'c',nome:'Loja'}],contratos:[{id:'ct',adminId:'tenant',clienteId:'c',localId:'l'}],
  assistencias:[{id:'old',adminId:'tenant',estado:'aberta',assunto:'Original'}]},
 _tenantId:()=>context.usuarioLogado.adminId, _licencaValidaTenant:()=>context.licensed, licensed:true, adminDoUtilizador:()=>({}),moduloAssistAtivo:()=>context.assist,assist:true,
 moduloCrmAtivo:()=>true,escapeHtmlSimples:s=>String(s??''),_empresaIniciais:()=> 'TG',gerarId:()=> 'new-id',
 getDataHoje:()=> '2026-12-17',guardarDados:async(...a)=>writes.push(a),renderizarTudo(){},
 });
 context.window=context;context.addEventListener=()=>{};
 for(const file of ['tg-integrated-modules.js','tg-assist-contracts.js','tg-assist-native.js'])vm.runInContext(source(file),context);
 context.TGAssistContracts.form=()=>{};
 return {context,fields,alerts,writes,card};
}
test('encarregado can open only the creation screen if the module and license are active',()=>{
 const {context:c,fields,card}=fixture();
 assert.equal(c.TGModules.allowed('assistencias'),true);
 assert.equal(c.TGAssistNative.prepare('old'),true);
 assert.match(fields['secao-assistencias'].innerHTML,/Nova assistência/);
 assert.doesNotMatch(fields['secao-assistencias'].innerHTML,/Indicadores|Eliminar|Criar OS/);
 c.assist=false;assert.equal(c.TGModules.allowed('assistencias'),false);
 c.assist=true;c.licensed=false;assert.equal(c.TGModules.allowed('assistencias'),false);
 c.licensed=true;card.classList.add('hidden-card');assert.equal(c.TGModules.allowed('assistencias'),false);
 card.classList.remove('hidden-card');c.usuarioLogado.role='funcionario';assert.equal(c.TGModules.allowed('assistencias'),false);
});
test('encarregado creates open unassigned request for own tenant, without reserving contract or editing records',async()=>{
 const {context:c,fields,alerts,writes}=fixture();c.TGAssistNative.prepare();
 await c.TGAssistNative.abrirModalAssistencia(null);
 assert.match(fields.modalGenericoCampos.innerHTML,/type="hidden" id="assist_estado" value="aberta"/);
 fields.assist_cliente.value='foreign';fields.assist_local.value='l';fields.assist_assunto.value='Avaria';fields.assist_prioridade.value='urgente';
 await c.TGAssistNative.guardarAssistencia(null);assert.equal(writes.length,0);
 fields.assist_cliente.value='c';fields.assist_local.value='wrong';await c.TGAssistNative.guardarAssistencia(null);assert.equal(writes.length,0);
 fields.assist_local.value='l';fields.assist_estado.value='resolvida';
 await c.TGAssistNative.guardarAssistencia(null);
 assert.equal(writes.length,1);assert.equal(writes[0][1].exigirServidor,true);
 const a=c.dados.assistencias.find(a=>a.id==='new-id');
 assert.equal(a.adminId,'tenant');assert.equal(a.clienteId,'c');assert.equal(a.localId,'l');assert.equal(a.criadoPor,'enc');assert.equal(a.estado,'aberta');assert.equal(a.atribuidoId,null);assert.equal(a.testeContratoId,undefined);
 await c.TGAssistNative.abrirModalAssistencia('old');await c.TGAssistNative.guardarAssistencia('old');
 c.TGAssistNative.criarOSDeAssistencia('old');c.TGAssistNative.excluirAssistencia('old');c.TGAssistNative.mudarTabCRM('dashboard');
 assert.equal(writes.length,1);assert.equal(c.dados.assistencias[0].assunto,'Original');assert.match(alerts.at(-1),/só pode criar/);
});
test('card uses tenant license for the supervisor; CRM and client-workspace permissions are not expanded',()=>{
 const main=source('app-principal.js');
 assert.match(fn(main,'ajustarVisibilidadeCards'),/isAdmin \|\| isEncarregado\) && moduloAssistAtivo\(adminDoUtilizador\(\)\)/);
 assert.match(fn(main,'_wsAssistAcesso'),/\['admin','subadmin'\]/);
 const {context:c}=fixture();assert.equal(c.TGModules.allowed('crm'),false);
});
