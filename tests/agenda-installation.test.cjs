const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync('app-principal.js','utf8');
const pick=name=>{const m=src.match(new RegExp('        function '+name+'\\([^]*?\\n        \\}'));assert(m,name);return m[0]};
const dados={clientes:[{id:'c',adminId:'a'},{id:'other',adminId:'a'}],obras:[{id:'w',adminId:'a',clienteId:'c',localId:'l'},{id:'foreign',adminId:'b',clienteId:'c',localId:'l'}],locais:[{id:'l',adminId:'a',clienteId:'c',nome:'Loja <Centro>'},{id:'b',adminId:'b',clienteId:'c',nome:'Confidencial'},{id:'x',adminId:'a',clienteId:'other',nome:'Outro cliente'},{id:'deleted',adminId:'a',clienteId:'c',nome:'Apagada',apagadoSuperAdmin:true}]};
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const {name,html}=new Function('dados','escapeHtmlSimples',pick('_agendaInstalacaoOS')+'\n'+pick('_agendaInstalacaoHTML')+'\nreturn {name:_agendaInstalacaoOS,html:_agendaInstalacaoHTML}')(dados,esc);
const os={adminId:'a',clienteId:'c',obraId:'w'};
test('agenda shows assigned site, legacy worksite fallback and explicit headquarters',()=>{
 assert.equal(name({...os,localId:'l'}),'Loja <Centro>');
 assert.equal(name(os),'Loja <Centro>');
 assert.equal(name({...os,localId:null}),'Sede');
 assert.equal(name({...os,obraId:null}),'Sede');
});
test('agenda never exposes other tenant, other customer, deleted or missing sites',()=>{
 for(const localId of ['b','x','deleted','missing'])assert.equal(name({...os,localId}),'Instalação indisponível');
 assert.equal(name({...os,obraId:'foreign'}),'Sede');
});
test('site label is escaped and included in full, read-only and compact agenda cards',()=>{
 assert.match(html({...os,localId:'l'}),/Instalação — Loja &lt;Centro&gt;/);
 const full=pick('_cardOSAgenda'),mini=pick('_cardOSAgendaMini');
 assert.equal(full.split('_agendaInstalacaoHTML(s)').length-1,2);
 assert.match(mini,/_agendaInstalacaoHTML\(s\)/);
 for(const file of ['index.html','login.html','sw.js'])assert(fs.readFileSync(file,'utf8').includes('app-principal.js?v=20261215-agenda-instalacao'),file);
});
