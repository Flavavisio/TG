const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
test('O editor e o PDF ficam fora do arranque e da pré-cache da Total Gest',()=>{
 for(const file of ['index.html','login.html','sw.js'])
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/tg-plantrack\.(js|css)|TOTALGEST_PLANTRACK\.html|pdfjs-5/);
});
test('PlanTrack limita plantas à empresa e marcadores à instalação ativa',async t=>{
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
 await db.exec(`create table locais(id text primary key,admin_id text,cliente_id text);
 create table equipamentos(id text primary key,admin_id text,local_id text,cliente_id text);
 grant select on locais,equipamentos to authenticated;
 insert into locais values ('l1','a','c'),('l2','a','c'),('l3','b','d');
 insert into equipamentos values ('e','a','l1','c'),('f','a','l2','c'),('g','b','l3','d');`);
 for(const file of ['20261231140000_plantrack_extra','20261231140100_plantrack_plantas'])
  await db.exec(fs.readFileSync('supabase/migrations/'+file+'.sql','utf8'));
 await db.exec("insert into tg_plantrack(admin_id) values ('a');set role authenticated;set app.empresa='a';set app.papel='encarregado'");
 const add=site=>db.query("insert into tg_plantrack_plantas(admin_id,local_id,piso,imagem) values ('a',$1,'DEMO DOT','data:image/jpeg;base64,QQ==') returning id",[site]);
 await assert.rejects(add('l3'),e=>e.code==='42501');
 const id=(await add('l1')).rows[0].id;
 const pin=eq=>db.query("insert into tg_plantrack_pontos(planta_id,equipamento_id,x,y) values ($1,$2,.5,.5) returning *",[id,eq]);
 await pin('e');
 for(const eq of ['f','g'])await assert.rejects(pin(eq),e=>e.code==='42501');
 await db.exec("update tg_plantrack_pontos set x=0.2");
 const count=async()=> (await db.query('select * from tg_plantrack_pontos')).rows.length;
 assert.equal(await count(),1);
 await db.exec("set app.empresa='b'");assert.equal(await count(),0);
 await db.exec("set app.empresa='a';set app.papel='funcionario'");assert.equal(await count(),0);
 await db.exec("reset role;delete from tg_plantrack;set role authenticated;set app.papel='admin'");assert.equal(await count(),0);
 assert.equal((await db.query('select * from tg_plantrack_plantas')).rows.length,0);
});
