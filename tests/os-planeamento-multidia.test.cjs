const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync('app-principal.js','utf8');
const fn=name=>{const m=src.match(new RegExp('        function '+name+'\\([^]*?\\n        \\}'));assert(m,name);return m[0]};
const {end,on}=new Function('getDataHoje',fn('_osFimPlaneado')+'\n'+fn('_osDiaPlaneado')+'\nreturn {end:_osFimPlaneado,on:_osDiaPlaneado};')(()=> '2026-12-17');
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

test('agenda displays the scoped installation of the OS or linked work',()=>{
 const dados={obras:[{id:'w',adminId:'a',clienteId:'c',localId:'l'}],locais:[{id:'l',adminId:'a',clienteId:'c',nome:'Loja 30'},{id:'other',adminId:'b',clienteId:'c',nome:'Private'}]};
 const name=new Function('dados',fn('_agendaNomeInstalacao')+';return _agendaNomeInstalacao;')(dados);
 const os={adminId:'a',clienteId:'c'};
 assert.equal(name({...os,localId:'l'}),'Loja 30');
 assert.equal(name({...os,obraId:'w'}),'Loja 30');
 assert.equal(name(os),'Sede');
 assert.equal(name({...os,localId:'other'}),'Instalação indisponível');
 const card=fn('_cardOSAgenda');assert.equal(card.split('Local da instalação:').length-1,2);
});
