const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync('app-principal.js','utf8');
const fn=name=>{const m=src.match(new RegExp('        function '+name+'\\([^]*?\\n        \\}'));assert(m,name);return m[0]};
let hoje='2026-12-17';
const dados={ponto:[]};
const {end,on,estado,marcar}=new Function('getDataHoje','dados', ['_osFimPlaneado','_agendaDataConclusao','_agendaMarcarConclusao','_osDiaPlaneado','_agendaEstadoDia'].map(fn).join('\n')+'\nreturn {end:_osFimPlaneado,on:_osDiaPlaneado,estado:_agendaEstadoDia,marcar:_agendaMarcarConclusao};')(()=>hoje,dados);
test('one linked OS covers each inclusive date and extends without changing its id',()=>{
 const os={id:'os1',obraId:'w1',data:'2026-12-16',duracaoDias:3,status:'pendente'};
 const days=['2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-19'];
 assert.deepEqual(days.filter(d=>on(os,d)),days.slice(1,4));
 os.duracaoDias=4;
 assert.deepEqual(days.filter(d=>on(os,d)),days.slice(1));
 assert.equal(os.id,'os1');
 os.duracaoDias=1;assert.deepEqual(days.filter(d=>on(os,d)),[days[1]]);
});
test('date arithmetic is inclusive across month, year and DST boundaries',()=>{
 assert.equal(end('2026-12-30',4),'2027-01-02');
 assert.equal(end('2026-10-24',3),'2026-10-26');
 assert.equal(end('2026-03-28',3),'2026-03-30');
 assert.equal(end('2026-12-16',1),'2026-12-16');
 assert.equal(end('',3),'');
});
test('legacy independent orders retain single date and completed work is not shown on future continuation days',()=>{
 assert.equal(on({data:'2026-12-16',duracaoDias:3},'2026-12-17'),false);
 assert.equal(on({data:'2026-12-16',obraId:'w',duracaoDias:3,status:'concluído'},'2026-12-18'),false);
 assert.equal(on({data:'2026-12-16',obraId:'w',duracaoDias:3,status:'stand by'},'2026-12-18'),true);
});

test('early completion permanently releases remaining days and preserves planned duration',()=>{
 const os={id:'os1',adminId:'a',obraId:'w',data:'2026-12-16',duracaoDias:5,status:'stand by',checklist:{item:true}};
 dados.ponto=[{id:'p',adminId:'a',servicoId:'os1',funcionarioId:'t',data:'2026-12-16',entrada:'08:00',saida:'17:00'}];
 assert.equal(on(os,'2026-12-19'),true);
 assert.equal(estado(os,'2026-12-16'),'terminado por hoje');
 assert.equal(estado(os,'2026-12-19'),'planeada');
 os.status='concluído'; marcar(os);
 assert.equal(os.duracaoDias,5); assert.equal(os.checklist.item,true);
 assert.equal(estado(os,'2026-12-17'),'concluído');
 assert.equal(on(os,'2026-12-18'),false);
 hoje='2026-12-21';
 assert.equal(on(os,'2026-12-18'),false);
 assert.equal(on(os,'2026-12-16'),true);
 assert.equal(estado(os,'2026-12-17'),'concluído');
 hoje='2026-12-17'; dados.ponto=[];
});
