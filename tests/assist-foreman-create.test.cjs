const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=name=>fs.readFileSync(name,'utf8');
const fn=(source,name)=>source.match(new RegExp('        (?:async )?function '+name+'\\([^]*?\\n        \\}'))[0];
function element(value=''){
 const classes=new Set();
 return {value,innerHTML:'',textContent:'',hidden:false,dataset:{},style:{},classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)},setAttribute(){},addEventListener(){},querySelector(){return null},querySelectorAll(){return []},replaceChildren(){},add(){},remove(){},appendChild(){}};
}
function fixture(){
 const fields={};const field=(id,value='')=>fields[id]=element(value);
 const card=element(), overlay=field('modalGenericoOverlay');overlay.querySelector=()=>element();
 for(const id of ['modalGenericoTitulo','modalGenericoForm','modalGenericoCampos','modalGenericoAcoes','assist_estado','assist_cliente','assist_local','assist_assunto','assist_descricao','assist_prioridade','tgAssistStatus','assistFiltroEstado','assistFiltroPrioridade','tgAssistSearch','assistFiltroLocalidade','tgAssistCount','tgAssistMetrics','tgAssistResults','tgAssistListPane','tgAssistDashboardPane','assistOsCliente','assistOsLocal','assistOsData','assistOsHora','assistOsDuracao','assistOsDescricao'])field(id);
 const alerts=[],writes=[],notifications=[];let assigned=[];
 const context=vm.createContext({console,Date,JSON,Map,Set,Promise,document:{
   body:{appendChild(el){fields[el.id]=el;}},querySelector:()=>card,querySelectorAll:selector=>selector==='.assist-os-func-chk:checked'?assigned.map(value=>({value})):[],getElementById:id=>fields[id]||null,createElement:()=>element(),addEventListener(){}
 },Option:function(text,value){this.text=text;this.value=value;},location:{origin:'https://test.invalid'},MutationObserver:class{observe(){}},setInterval(){},setTimeout(){},alert:m=>alerts.push(m),
 usuarioLogado:{id:'enc',adminId:'tenant',role:'encarregado'},dados:{
  administradores:[{id:'tenant',empresa:'TG'}],
  clientes:[{id:'c',adminId:'tenant',nome:'Cliente'},{id:'foreign',adminId:'other',nome:'Foreign'}],
  locais:[{id:'l',adminId:'tenant',clienteId:'c',nome:'Loja'}],contratos:[{id:'ct',adminId:'tenant',clienteId:'c',localId:'l'}],
  funcionarios:[{id:'team',adminId:'tenant',nome:'Técnico equipa'},{id:'other-team',adminId:'tenant',nome:'Outra equipa'},{id:'foreign-tech',adminId:'other',nome:'Outra empresa'}],encarregados:[{id:'enc',adminId:'tenant',nome:'Encarregado',funcionariosIds:['team']}],servicos:[],
  assistencias:[{id:'old',adminId:'tenant',clienteId:'c',localId:'l',estado:'aberta',assunto:'Original',notas:[]},{id:'resolved',adminId:'tenant',clienteId:'c',estado:'resolvida',assunto:'Resolvida',notas:[]},{id:'foreign-assist',adminId:'other',assunto:'SEGREDO EXTERNO',notas:[]}]},
 _tenantId:()=>context.usuarioLogado.adminId, _licencaValidaTenant:()=>context.licensed, licensed:true, adminDoUtilizador:()=>({}),moduloAssistAtivo:()=>context.assist,assist:true,
 moduloCrmAtivo:()=>true,escapeHtmlSimples:s=>String(s??''),_empresaIniciais:()=> 'TG',gerarId:()=> 'new-id',
 gerarNumeroRegistoServidor:async()=> 'OS-001',gerarNumeroRegisto:()=> 'OS-local',_bloquearSeAusenteEmOS:()=>false,_notificarFuncionario:(...args)=>notifications.push(args),getDataHoje:()=> '2026-12-17',guardarDados:async(...a)=>writes.push(a),renderizarTudo(){},
 });
 context.window=context;context.addEventListener=()=>{};
 for(const file of ['tg-integrated-modules.js','tg-assist-contracts.js','tg-assist-native.js'])vm.runInContext(source(file),context);
 context.TGAssistContracts.form=()=>{};
 return {context,fields,alerts,writes,card,notifications,setAssigned:ids=>assigned=ids};
}
test('encarregado sees all tenant assistance statuses with search and counters, respecting license',()=>{
 const {context:c,fields,card}=fixture();
 assert.equal(c.TGModules.allowed('assistencias'),true);
 assert.equal(c.TGAssistNative.prepare('old'),true);
 assert.match(fields['secao-assistencias'].innerHTML,/Nova assistência/);
 assert.match(fields.tgAssistResults.innerHTML,/Original|Resolvida/);assert.match(fields.tgAssistResults.innerHTML,/Criar OS/);assert.doesNotMatch(fields.tgAssistResults.innerHTML,/SEGREDO EXTERNO|Eliminar assistência|Ver \/ editar/);assert.match(fields.tgAssistCount.textContent,/2 de 2/);assert.doesNotMatch(fields.tgAssistMetrics.innerHTML,/Potencial para contrato/);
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
 await c.TGAssistNative.abrirModalAssistencia('old');assert.match(fields.modalGenericoCampos.innerHTML,/Original/);assert.doesNotMatch(fields.modalGenericoCampos.innerHTML,/id="assist_assunto"/);await c.TGAssistNative.guardarAssistencia('old');
 c.TGAssistNative.excluirAssistencia('old');c.TGAssistNative.mudarTabCRM('potential');
 assert.equal(writes.length,1);assert.equal(c.dados.assistencias[0].assunto,'Original');assert.match(alerts.at(-1),/reservada à administração/);
});
test('card uses tenant license for the supervisor; CRM and client-workspace permissions are not expanded',()=>{
 const main=source('app-principal.js');
 assert.match(fn(main,'ajustarVisibilidadeCards'),/isAdmin \|\| isEncarregado\) && moduloAssistAtivo\(adminDoUtilizador\(\)\)/);
 assert.match(fn(main,'_wsAssistAcesso'),/\['admin','subadmin'\]/);
 const {context:c}=fixture();assert.equal(c.TGModules.allowed('crm'),false);
});

test('encarregado creates linked OS with own team, not other teams, without changing contracts or duplicating OS',async()=>{
 const {context:c,fields,writes,notifications,setAssigned}=fixture();c.TGAssistNative.prepare();
 c.TGAssistNative.criarOSDeAssistencia('foreign-assist');assert.equal(writes.length,0);
 c.TGAssistNative.criarOSDeAssistencia('old');
 assert.match(fields.modalGenericoCampos.innerHTML,/Técnico equipa|Encarregado/);
 assert.doesNotMatch(fields.modalGenericoCampos.innerHTML,/Outra equipa|Outra empresa|assistOsContrato/);
 fields.assistOsCliente.value='c';fields.assistOsLocal.value='l';fields.assistOsData.value='2026-12-17';fields.assistOsHora.value='10:00';fields.assistOsDuracao.value='60';fields.assistOsDescricao.value='Avaria';
 setAssigned(['other-team']);await c.TGAssistNative._confirmarCriarOSDeAssistencia('old');assert.equal(writes.length,0);
 setAssigned(['enc','team']);await c.TGAssistNative._confirmarCriarOSDeAssistencia('old');
 assert.equal(writes.length,1);assert.equal(writes[0][1].exigirServidor,true);assert.equal(c.dados.servicos.length,1);
 const os=c.dados.servicos[0],a=c.dados.assistencias[0];assert.equal(os.adminId,'tenant');assert.equal(os.clienteId,'c');assert.equal(os.localId,'l');assert.equal(os.assistenciaId,'old');assert.equal(a.osGeradaId,os.id);assert.equal(a.atribuidoId,'enc');assert.equal(a.testeContratoId,undefined);assert.equal(notifications.length,2);
 await c.TGAssistNative._confirmarCriarOSDeAssistencia('old');assert.equal(c.dados.servicos.length,1);
 c.TGAssistNative.criarOSDeAssistencia('resolved');await c.TGAssistNative._confirmarCriarOSDeAssistencia('resolved');assert.equal(c.dados.servicos.length,1);
});

test('reverse-linked OS and resolved requests cannot generate another order; other company records never appear',()=>{
 const {context:c,fields}=fixture();c.dados.servicos.push({id:'reverse',adminId:'tenant',clienteId:'c',assistenciaId:'old',funcionarioId:'other-team'});
 c.TGAssistNative.prepare();assert.match(fields.tgAssistResults.innerHTML,/OS associada/);assert.doesNotMatch(fields.tgAssistResults.innerHTML,/data-assist-action="os"/);
 c.TGAssistNative.criarOSDeAssistencia('old');assert.equal(c.dados.servicos.length,1);
});
