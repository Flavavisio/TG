const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const src=fs.readFileSync('tg-cra-contracts.js','utf8');
for(const role of ['admin','subadmin'])test(role+' CRA refresh and list resilience',async()=>{
 const nodes=new Map();
 function node(){return {textContent:'',innerHTML:'',value:'',classList:{contains:()=>false,remove(){}},isConnected:true,replaceChildren(){this.innerHTML=''},querySelector(k){if(!nodes.has(k))nodes.set(k,node());return nodes.get(k)}}}
 let hidden=true,root;
 const card={classList:{contains:()=>hidden,toggle(k,force){hidden=force}}};
 const config={ativo:true,frequencia:'sem'};let fail=true;
 const rows=[{id:'one',admin_id:'a',cliente_id:'c',local_id:null,numero:'1',nome:'Contrato',checklists:[],respostas:{},documento:null,estado:'vigente'},{id:'two',admin_id:'a',cliente_id:'c',local_id:null,numero:'2',nome:'Completo',checklists:[],respostas:{},documento:'p',estado:'vigente'}];
 const context={window:{addEventListener(){}},document:{querySelectorAll:()=>[],querySelector:s=>s.includes('cardsGrid')?card:null,getElementById:()=>root,createElement:()=>node(),body:{append(el){root=el}},addEventListener(){},visibilityState:'visible'},usuarioLogado:role==='admin'?{id:'a',role}:{id:'sub',adminId:'a',role},adminDoUtilizador:()=>({areasNegocio:['seguranca']}),dados:{clientes:[],locais:[]},setInterval(){},renderizarAlertas(){},console:{warn(){}},supa:{from(table){const q={select(){return q},eq(){return q},order(){return q},maybeSingle:async()=>({data:{...config}}),range:async()=>table==='cra_pendencias'?(fail?{error:{code:'42P01',message:'relation perfis does not exist'}}:{data:[{id:'one',itens:['Documento do contrato']}]}):{data:rows}};return q}}};
 vm.runInNewContext(src,context);const api=context.window.TGCraContracts;
 await api.refresh();assert.equal(api.canOpenList(),true);assert.equal(hidden,false);assert.equal(api.prepareList(),true);
 await new Promise(setImmediate);assert.match(nodes.get('[data-cps-status]').textContent,/Não foi possível verificar/);assert.match(nodes.get('[data-cps-results]').innerHTML,/Documentação por verificar/);assert.match(nodes.get('[data-cps-results]').innerHTML,/Contrato/);
 fail=false;await api.refresh();root.onclick({target:{closest:()=>({hasAttribute:k=>k==='data-cps-refresh'})}});await new Promise(setImmediate);
 assert.equal(nodes.get('[data-cps-status]').textContent,'');assert.match(nodes.get('[data-cps-results]').innerHTML,/Documentação e informação completas/);
 config.ativo=false;fail=true;await api.refresh();assert.equal(api.canOpenList(),false);assert.equal(hidden,true);
});
