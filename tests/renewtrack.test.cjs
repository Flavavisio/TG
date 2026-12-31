const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
function setup(t){
 const dom=new JSDOM('<button data-renewtrack></button>',{runScripts:'outside-only'});
 const w=dom.window;t.after(()=>w.close());
 w.HTMLDialogElement.prototype.show=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 const base={adminId:'a',clienteId:'c',valor:120,gestaoManutencao:{comercial:{faturacao:'anual'}}};
 Object.assign(w,{TGRenewAccess:{allowed:()=>true,refresh:async()=>true},usuarioLogado:{role:'admin',id:'a'},
  getDataHoje:()=> '2026-12-31',adminAtual:()=>({}),moduloContratosAtivo:()=>true,
  dados:{clientes:[{id:'c',adminId:'a',nome:'DEMO DOT'}],contratos:[
   ...[-1,0,30,31,60,61,90,91,null].map((n,i)=>({...base,id:String(i),numero:'N'+i,validadeContrato:n===null?null:new Date(Date.UTC(2026,11,31+n)).toISOString().slice(0,10)})),
   {...base,adminId:'b',id:'foreign'}, {...base,apagadoSuperAdmin:true}
  ]}});
 w.eval(fs.readFileSync('tg-renewtrack.js','utf8'));return w
}
test('Prazos, mudança de ano, filtros e receita mensal sem duplicar contratos',async t=>{
 const w=setup(t),d=w.document;
 w.dados.contratos[2].gestaoManutencao={comercial:{faturacao:'pontual'}};
 d.querySelector('[data-renewtrack]').click();await new Promise(r=>setImmediate(r));
 assert.deepEqual([...d.querySelectorAll('nav strong')].map(e=>+e.textContent),[9,1,2,2,2,1]);
 d.querySelector('[data-group="30"]').click();
 assert.equal(d.querySelectorAll('article').length,2);
 assert.match(d.querySelector('.rt-money strong').textContent,/^10,00/);
 d.querySelector('[data-action-rt=next]').click();
 assert.equal(d.querySelectorAll('article').length,2);
 d.querySelector('[data-day="2027-01-30"]').click();
 assert.equal(d.querySelectorAll('article').length,1);
 w.TGRenewAccess.allowed=()=>false;
 d.dispatchEvent(new w.Event('tg:renewtrack-access'));
 assert(!d.querySelector('dialog').open);assert.equal(d.querySelectorAll('article').length,0)
});
test('Revisões de valor e validade só são propostas para o gestor da empresa',t=>{
 const w=setup(t),c=w.dados.contratos[1],save=w.TGRenewTrack.revision;
 assert.equal(save(c,120,c.validadeContrato,'anual'),undefined);
 const history=save(c,130,'2027-12-31','anual');
 assert.equal(history[0].prev,120);assert.equal(history[0].amount,130);assert.equal(c.valor,120);
 assert.equal(save({...c,adminId:'b'},125,'','mensal'),undefined);
 w.usuarioLogado={role:'encarregado',adminId:'a',id:'e'};
 assert.equal(save(c,130,'','mensal'),undefined)
});
