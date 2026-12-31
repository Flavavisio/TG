const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {JSDOM}=require('jsdom');
test('FixTrack reconhece só respostas negativas explícitas nos modelos suportados',t=>{
 const w=new JSDOM('',{runScripts:'outside-only'}).window;
 t.after(()=>w.close());
 w.eval(fs.readFileSync('tg-fixtrack.js','utf8'));
 const {extract}=w.TGFixTrack;
 const html='<table><tr><td class="desc">Baterias<input class="obs-input" value="DEMO DOT"></td><td><input type="radio" value="NOK" checked></td><td><input type="radio" value="NOK"></td></tr></table>';
 assert.equal(extract('RDI',html),undefined);
 assert.equal(extract('RSI',html).length,1);
 assert.match(extract('RSI',html)[0].descricao,/Baterias · DEMO DOT/);
 const grid='<table><tr><td>Pressão</td><td><select><option selected>X</option></select></td><td><select><option>X</option><option selected>V</option></select></td></tr></table>';
 assert.equal(extract('REX',grid).length,1);
 assert.equal(extract('RIN',grid).length,0);
});
test('FixTrack impede acesso entre empresas, relatórios em rascunho e fecho sem nota',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec(`
 create role authenticated;create role anon;
 create table administradores(id text primary key, ativo boolean, eh_distribuidor boolean, pack_atual text);
 create table licencas(admin_id text,ativa boolean,plano text,data_expiracao timestamptz);
 create function tg_papel() returns text language sql as $$select current_setting('app.papel')$$;
 create function empresa_do_utilizador_atual() returns text language sql as $$select current_setting('app.empresa')$$;
 grant select on administradores,licencas to authenticated;
 insert into administradores values('a',true,false,'pro'),('b',true,false,'expert');
 insert into licencas select id,true,'30_10',now()+interval '1 month' from administradores;`);
 await db.exec(`create table relatorios_especialidade(id text primary key, admin_id text, rascunho boolean);
 grant select on relatorios_especialidade to authenticated;
 insert into relatorios_especialidade values ('1','a',false),('2','b',false),('3','a',true);`);
 for(const file of ['20261231120000_fixtrack_extra','20261231120100_fixtrack_items'])
  await db.exec(fs.readFileSync('supabase/migrations/'+file+'.sql','utf8'));
 await db.exec("insert into tg_fixtrack(admin_id) values ('a');set role authenticated;set app.empresa='a';set app.papel='encarregado'");
 const insert=id=>db.query("insert into tg_fixtrack_items(admin_id,report_id,item,descricao) values ('a',$1,'1','DEMO DOT')",[id]);
 const count=async()=> (await db.query('select * from tg_fixtrack_items')).rows.length;
 await insert('1');
 for(const id of ['2','3'])await assert.rejects(insert(id),e=>e.code==='42501');
 await assert.rejects(db.exec("update tg_fixtrack_items set estado='resolvida'"),e=>e.code==='23514');
 await db.exec("update tg_fixtrack_items set estado='resolvida',nota='Verificado'");
 assert.equal(await count(),1);
 await db.exec("set app.empresa='b'");assert.equal(await count(),0);
 await db.exec("set app.empresa='a';set app.papel='funcionario'");assert.equal(await count(),0);
 await db.exec("reset role;delete from tg_fixtrack;set role authenticated;set app.papel='admin'");assert.equal(await count(),0);
});
