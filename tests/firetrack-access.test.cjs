const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const vm=require('node:vm');
for(const [name,api,table,stamp] of [['FireTrack','TGFireAccess','tg_firetrack','20261230132000'],['SecureTrack','TGSecureAccess','tg_securetrack','20261231090000'],['RenewTrack','TGRenewAccess','tg_renewtrack','20261231110000'],['FixTrack','TGFixAccess','tg_fixtrack','20261231120000'],['PlanTrack','TGPlanAccess','tg_plantrack','20261231140000'],['CRM 360','TGCRM360Access','tg_crm360','20270101230000']]){
test(name+' só mostra o menu a utilizadores da empresa com extra e licença ativa',async()=>{
 const a={id:'a',ativo:true,crmPlano:'pro',crmExpiracao:Date.now()+86400000,licenca:{ativa:true,plano:'30_10',dataExpiracao:Date.now()+86400000}};
 let grants=[];
 const ctx=vm.createContext({window:{},setInterval(){},Event,document:{addEventListener(){},dispatchEvent(){}},
  adminDoUtilizador:()=>a,ehPlanoDemo:p=>p.startsWith('demo'),
  supa:{from:()=>({select:()=>({eq:async()=>({data:grants})})})}});
 vm.runInContext(fs.readFileSync('tg-firetrack-access.js','utf8'),ctx);
 const ft=ctx.window[api];
 for(const role of ['admin','subadmin','encarregado','funcionario','vendedor','cliente','superadmin']){
  ctx.usuarioLogado={role,id:role==='admin'?'a':role,adminId:'a'};
  for(const pack of ['express','expert',null,'pro','pro_plus','supreme']){
   a.packAtual=pack;
   for(const id of ['b','a']){
    grants=[{admin_id:id}];await ft.refresh(true);
    assert.equal(ft.allowed(),id==='a'&&['pro','pro_plus','supreme'].includes(pack)&&['admin','subadmin',table==='tg_crm360'?'vendedor':'encarregado'].includes(role))
   }
  }
 }
 ctx.usuarioLogado={role:'admin',id:'a'};await ft.refresh(true);assert(ft.allowed());
 a.licenca.ativa=false;assert(!ft.allowed());a.licenca.ativa=true;
 a.licenca.plano='demo_10';assert(!ft.allowed());a.licenca.plano='30_10';
 a.licenca.dataExpiracao=1;assert(!ft.allowed());
});
test('RLS do '+name+' isola empresas e reserva ativação e desativação ao Super Admin',async t=>{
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
 if(table==='tg_crm360')await db.exec(`
  alter table administradores add column crm_plano text default 'pro',add column crm_expiracao timestamptz default now()+interval '1 month';
  create schema auth;
  create function auth.uid() returns text language sql as $$select 'u'::text$$;
  grant usage on schema auth to authenticated;
  create table perfis(id text,registo_id text);
  insert into perfis values('u','v');
  grant select on perfis to authenticated;`);
 await db.exec(fs.readFileSync('supabase/migrations/'+stamp+'_'+table.slice(3)+'_extra.sql','utf8'));
 const count=async()=> (await db.query('select * from '+table+'')).rows.length;
 const insert=id=>db.query('insert into '+table+'(admin_id) values ($1) returning admin_id',[id]);
 await db.exec("set role authenticated;set app.empresa='a';set app.papel='admin'");
 assert.equal(await count(),0);await assert.rejects(insert('a'),e=>e.code==='42501');
 await db.exec("set app.papel='superadmin'");await assert.rejects(insert('b'),e=>e.code==='42501');await insert('a');
 for(const role of ['admin','subadmin','encarregado','vendedor','funcionario','cliente']){
  await db.exec("set app.papel='"+role+"'");
  assert.equal(await count(),['admin','subadmin',table==='tg_crm360'?'vendedor':'encarregado'].includes(role)?1:0);
  assert.equal((await db.query("delete from "+table+" where admin_id='a' returning admin_id")).rows.length,0)
 }
 if(table==='tg_crm360'){
  await db.exec("set app.papel='admin';insert into tg_crm360_metas values ('a','2027-01-01','',75000),('a','2027-01-01','v',5000)");
  await db.exec("set app.papel='vendedor'");
  assert.deepEqual((await db.query('select comercial from tg_crm360_metas')).rows,[{comercial:'v'}]);
  assert.equal((await db.query('update tg_crm360_metas set valor=0 returning valor')).rows.length,0);
  await db.exec("reset role;update administradores set crm_expiracao=now()-interval '1 month';set role authenticated");
  assert.equal(await count(),0);
  assert.equal((await db.query('select * from tg_crm360_metas')).rows.length,0);
 }
 await db.exec("set app.papel='admin';set app.empresa='b'");assert.equal(await count(),0);
 await db.exec("reset role;update administradores set pack_atual='expert';set role authenticated;set app.empresa='a'");assert.equal(await count(),0);
 await db.exec("set app.papel='superadmin'");assert.equal(await count(),1);
 await db.exec("delete from "+table);assert.equal(await count(),0)
});
}
test('Ativações independentes e falha de consulta negam acesso ao extra afetado',async()=>{
 const a={id:'a',ativo:true,packAtual:'pro',licenca:{ativa:true,plano:'30_10',dataExpiracao:Date.now()+86400000}};
 let grants=new Set(['tg_securetrack']);
 const ctx=vm.createContext({window:{},setInterval(){},Event,document:{addEventListener(){},dispatchEvent(){}},
  usuarioLogado:{role:'admin',id:'a'},adminDoUtilizador:()=>a,ehPlanoDemo:()=>false,
  supa:{from:table=>({select:()=>({eq:async()=>grants===null?{error:true}:{data:grants.has(table)?[{admin_id:'a'}]:[]}})})}});
 vm.runInContext(fs.readFileSync('tg-firetrack-access.js','utf8'),ctx);
 const {TGFireAccess:fire,TGSecureAccess:secure}=ctx.window;
 for(const [active,expected] of [[grants,[false,true]],[new Set(['tg_firetrack','tg_securetrack']),[true,true]],[new Set(['tg_firetrack']),[true,false]],[null,[false,false]]]){
  grants=active;
  await Promise.all([fire.refresh(true),secure.refresh(true)]);
  assert.deepEqual([fire.allowed(),secure.allowed()],expected)
 }
});
