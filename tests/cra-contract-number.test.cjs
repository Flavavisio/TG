const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const migration=fs.readFileSync('supabase/migrations/20261211115914_contratos_prestacao_numeracao_menu.sql','utf8');
test('service contracts get editable unique numbers, preserve existing records and identify every missing document or answer',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec(`
 create role authenticated;create role anon;create schema auth;create schema tg_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table perfis(id uuid primary key,papel text,registo_id text,admin_id text);
 create function public.tg_papel() returns text language sql stable security definer set search_path='' as $$select papel from public.perfis where id=auth.uid()$$;
 create function public.tg_admin_id() returns text language sql stable security definer set search_path='' as $$select case when papel='admin' then registo_id else admin_id end from public.perfis where id=auth.uid()$$;
 create table cra_configuracoes(admin_id text primary key,ativo boolean);
 create function tg_private.cra_ativo(empresa text) returns boolean language sql stable security definer set search_path='' as $$select $1=public.tg_admin_id() and exists(select 1 from public.cra_configuracoes c where c.admin_id=$1 and c.ativo)$$;
 create function tg_private.cra_ficheiro_valido(caminho text,empresa text,contrato uuid) returns boolean language sql stable as $$select caminho='ok'$$;
 create table contadores(admin_id text,chave text,valor bigint,primary key(admin_id,chave));
 create table cra_contratos(id uuid primary key default gen_random_uuid(),admin_id text not null,cliente_id text,local_id text,nome text,modelo_nome text,estado text default 'preparacao',documento text,checklists jsonb default '[]',respostas jsonb default '{}');
 create view cra_pendencias with(security_invoker=true) as select id,admin_id,cliente_id,local_id,nome,modelo_nome,array[]::text[] itens from cra_contratos where false;
 grant select on cra_pendencias to authenticated;
 alter table cra_contratos enable row level security;
 create policy scoped on cra_contratos to authenticated using (admin_id=public.tg_admin_id() and tg_private.cra_ativo(admin_id) and public.tg_papel() in ('admin','subadmin')) with check (admin_id=public.tg_admin_id() and tg_private.cra_ativo(admin_id) and public.tg_papel() in ('admin','subadmin'));
 grant usage on schema tg_private to authenticated;
 grant select on cra_contratos to authenticated;
 grant insert(id,admin_id,cliente_id,local_id,nome,modelo_nome,estado,documento,checklists,respostas),update(nome,documento,respostas) on cra_contratos to authenticated;
 insert into perfis values
 ('00000000-0000-4000-8000-000000000001','admin','a','a'),
 ('00000000-0000-4000-8000-000000000002','subadmin','sub','a'),
 ('00000000-0000-4000-8000-000000000003','funcionario','f','a'),
 ('00000000-0000-4000-8000-000000000004','admin','b','b'),
 ('00000000-0000-4000-8000-000000000005','admin','inactive','inactive');
 insert into cra_configuracoes values ('a',true),('b',true),('inactive',false);
 insert into cra_contratos(id,admin_id,cliente_id,local_id,nome,documento,respostas) values ('10000000-0000-4000-8000-000000000001','a','c','l','Histórico','ok','{"keep":"value"}');
 `);
 await db.exec(migration);
 const historic=(await db.query('select * from cra_contratos')).rows[0];
 assert.match(historic.numero,/^CPS-\d{4}-0001$/);assert.equal(historic.local_id,'l');assert.equal(historic.documento,'ok');assert.equal(historic.respostas.keep,'value');
 // Reproduce the production synchronization trigger: it resolves this table
 // using its caller's path, including calls inside the private number generator.
 await db.exec(`create table tenant_versao(admin_id text primary key,atualizado_em timestamptz);
 create function public._bump_tenant_versao() returns trigger language plpgsql security definer as $$
 begin insert into tenant_versao(admin_id,atualizado_em) values(new.admin_id,now())
 on conflict(admin_id) do update set atualizado_em=now();return null;end $$;
 create trigger contador_sync after insert or update on contadores for each row execute function public._bump_tenant_versao();`);
 const actor=async n=>db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-${String(n).padStart(12,'0')}',false)`);
 await actor(1);
 await assert.rejects(db.query('select tg_cra_proximo_numero()'),e=>e.code==='42P01');
 await db.exec('reset role');
 await db.exec(fs.readFileSync('supabase/migrations/20261211121758_compatibilizar_contador_cra_sincronizacao.sql','utf8'));
 await actor(1);
 const first=(await db.query('select tg_cra_proximo_numero() as numero')).rows[0].numero;
 const next=(await db.query('select tg_cra_proximo_numero() as numero')).rows[0].numero;
 assert.notEqual(first,next);assert.notEqual(first,historic.numero);
 await assert.rejects(db.query("select tg_private.cra_reservar_numero('b')"),e=>e.code==='42501');
 await db.query('update cra_contratos set numero=$1 where id=$2',['INTERNO/42',historic.id]);
 assert.equal((await db.query('select id,numero from cra_contratos')).rows[0].id,historic.id);
 await assert.rejects(db.exec("insert into cra_contratos(admin_id,numero,nome) values ('a',' interno/42 ','Duplicado')"),e=>e.code==='23505');
 await actor(2);
 await db.exec("insert into cra_contratos(admin_id,numero,nome) values ('a','SUB-1','Subadmin')");
 assert.match((await db.query('select tg_cra_proximo_numero() as numero')).rows[0].numero,/^CPS-/);
 await db.exec("insert into cra_contratos(admin_id,nome) values ('a','Cliente antigo sem campo numero')");
 assert((await db.query("select numero from cra_contratos where nome='Cliente antigo sem campo numero'")).rows[0].numero);
 await assert.rejects(db.exec("update cra_contratos set admin_id='b' where numero='SUB-1'"),e=>e.code==='42501');
 await actor(3);await assert.rejects(db.query('select tg_cra_proximo_numero()'),e=>e.code==='42501');
 assert.equal((await db.query('select * from cra_contratos')).rows.length,0);
 await actor(4);await db.exec("insert into cra_contratos(admin_id,numero,nome) values ('b','INTERNO/42','Outra empresa')");
 assert.equal((await db.query('select * from cra_contratos')).rows.length,1);
 await actor(5);await assert.rejects(db.query('select tg_cra_proximo_numero()'),e=>e.code==='42501');
 await db.exec('reset role');
 await db.query(`update cra_contratos set estado='vigente',documento=null,checklists=$1,respostas='{}' where id=$2`,[JSON.stringify([{nome:'Documentação',itens:[{id:'doc',nome:'Termo assinado',tipo:'documento',obrigatorio:true},{id:'contact',nome:'Contacto',tipo:'texto',obrigatorio:true},{id:'test',nome:'Teste confirmado',tipo:'confirmacao',obrigatorio:true}]}]),historic.id]);
 await actor(1);
 const pending=(await db.query('select numero,itens from cra_pendencias')).rows;
 assert.equal(pending.length,1);assert.equal(pending[0].numero,'INTERNO/42');
 for(const item of ['Documento do contrato','Documentação · Termo assinado','Documentação · Contacto','Documentação · Teste confirmado'])assert(pending[0].itens.includes(item),item);
 await db.query('update cra_contratos set documento=$1,respostas=$2 where id=$3',['ok',JSON.stringify({doc:'ok',contact:'210000000',test:true}),historic.id]);
 assert.equal((await db.query('select * from cra_pendencias')).rows.length,0);
 await db.exec('reset role;set role anon');await assert.rejects(db.query('select tg_cra_proximo_numero()'),e=>e.code==='42501');
});
