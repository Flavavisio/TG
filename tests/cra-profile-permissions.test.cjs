const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const { JSDOM } = require('jsdom');
const original = fs.readFileSync('supabase/migrations/20261127072256_contratos_prestacao_servicos_cra.sql', 'utf8');
const migration = fs.readFileSync('supabase/migrations/20261211113124_corrigir_configuracao_cra_admin_subadmin.sql', 'utf8');

test('CRA tenant check reproduces the admin failure, then permits own admin/subadmin and denies other tenants and roles', async t => {
    const db = new PGlite(); t.after(() => db.close());
    await db.exec(`
        create role authenticated; create role anon;
        create schema auth; create schema tg_private;
        create function auth.uid() returns uuid language sql stable as
            $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
        create table administradores (id text primary key, empresa text, areas_negocio jsonb);
        create table perfis (id uuid primary key, papel text, registo_id text, admin_id text);
        create function public.tg_papel() returns text language sql stable security definer set search_path='' as
            $$ select papel from public.perfis where id=auth.uid() $$;
        create function public.tg_admin_id() returns text language sql stable security definer set search_path='' as
            $$ select case when papel='admin' then registo_id else admin_id end from public.perfis where id=auth.uid() $$;
        insert into administradores values ('a','Empresa A','["seguranca"]'),('b','Empresa B','["seguranca"]'),('c','Empresa C','["avac"]');
        insert into perfis values
            ('00000000-0000-4000-8000-000000000001','admin','a','a'),
            ('00000000-0000-4000-8000-000000000002','subadmin','sub','a'),
            ('00000000-0000-4000-8000-000000000003','funcionario','f','a'),
            ('00000000-0000-4000-8000-000000000004','encarregado','e','a'),
            ('00000000-0000-4000-8000-000000000005','cliente','client','a'),
            ('00000000-0000-4000-8000-000000000006','admin','b','b'),
            ('00000000-0000-4000-8000-000000000007','admin','c','c');
    `);
    await db.exec(original.slice(0, original.indexOf('create function tg_private.cra_ativo')));
    await db.exec(`
        alter table cra_configuracoes enable row level security;
        grant usage on schema tg_private to authenticated;
        grant select, insert on cra_configuracoes to authenticated;
        grant update (ativo,frequencia,hora,dia_semana) on cra_configuracoes to authenticated;
    `);
    await db.exec(original.slice(original.indexOf('create policy cra_config_ler'), original.indexOf('create policy cra_modelos_ler')));
    const actor = async n => db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-${String(n).padStart(12, '0')}',false);`);
    await actor(1);
    assert.equal((await db.query("select tg_private.cra_area_elegivel('a') as allowed")).rows[0].allowed, false);
    await assert.rejects(db.exec("insert into cra_configuracoes (admin_id,ativo) values ('a',true)"), e => e.code === '42501');
    await db.exec('reset role'); await db.exec(migration);
    await actor(1);
    assert.equal((await db.query("select tg_private.cra_area_elegivel('a') as allowed")).rows[0].allowed, true);
    await db.exec("insert into cra_configuracoes (admin_id,ativo) values ('a',true)");
    await db.exec("update cra_configuracoes set frequencia='semanal',hora='09:00',dia_semana=1 where admin_id='a'");
    await actor(2);
    assert.equal((await db.query("select ativo from cra_configuracoes where admin_id='a'")).rows[0].ativo, true);
    await db.exec("update cra_configuracoes set hora='10:00' where admin_id='a'");
    assert.equal((await db.query("select hora from cra_configuracoes where admin_id='a'")).rows[0].hora, '10:00:00');
    await assert.rejects(db.exec("insert into cra_configuracoes (admin_id,ativo) values ('b',true)"), e => e.code === '42501');
    await assert.rejects(db.exec("update cra_configuracoes set admin_id='b' where admin_id='a'"), e => e.code === '42501');
    await db.exec("reset role; delete from cra_configuracoes where admin_id='a'");
    await actor(2); await db.exec("insert into cra_configuracoes (admin_id,ativo) values ('a',true)");
    for (const n of [3,4,5,6,7]) {
        await actor(n);
        assert.equal((await db.query("select * from cra_configuracoes where admin_id='a'")).rows.length, 0);
        await assert.rejects(db.exec("insert into cra_configuracoes (admin_id,ativo) values ('a',true)"), e => e.code === '42501');
    }
    await actor(7);
    await assert.rejects(db.exec("insert into cra_configuracoes (admin_id,ativo) values ('c',true)"), e => e.code === '42501');
    await db.exec('reset role; set role anon');
    await assert.rejects(db.query('select * from cra_configuracoes'), e => e.code === '42501');
});

function setup(role) {
    const w = new JSDOM('<div id="profile"></div>', { runScripts: 'outside-only' }).window;
    w.usuarioLogado = role === 'admin' ? {id:'a',role} : {id:'sub',adminId:'a',role};
    w.adminDoUtilizador = () => ({areasNegocio:['seguranca']});
    w.setInterval = () => 0; w.renderizarAlertas = () => {};
    w.writes = []; w.stored = {ativo:false,frequencia:'sem',hora:null,dia_semana:null};
    w.supa = {from(table) {
        let payload, mode, tenant;
        const q = {
            select(){return q}, eq(key,value){if(key==='admin_id')tenant=value;return q}, order(){return q},
            range:async()=>({data:[],error:null}),
            maybeSingle:async()=>({data:table==='cra_configuracoes'?{...w.stored}:null,error:null}),
            update(values){payload=values;mode='update';return q}, insert(values){payload=values;mode='insert';return q},
            async single(){
                w.writes.push({table,mode,tenant:tenant||payload.admin_id,payload});
                if(w.failWrite)return {error:{code:'42501',message:'Denied'}};
                w.stored={...w.stored,...payload};return {data:{...w.stored},error:null};
            }
        }; return q;
    }};
    w.eval(fs.readFileSync('tg-cra-contracts.js','utf8'));
    return w;
}
const flush = () => new Promise(resolve => setImmediate(resolve));

for (const role of ['admin','subadmin']) test(role+' can configure and save CRA alerts for their own company', async () => {
    const w=setup(role);try {
        const host=w.document.getElementById('profile');w.TGCraContracts.configureProfile(host);await flush();
        host.querySelector('[data-cra-enabled]').checked=true;
        host.querySelector('[data-cra-frequency]').value='semanal';
        host.querySelector('[data-cra-time]').value='09:00';
        host.dispatchEvent(new w.Event('change',{bubbles:true}));
        assert.equal(await w.TGCraContracts.saveProfile(host),true);
        assert.equal(w.writes[0].tenant,'a');assert.equal(w.stored.ativo,true);assert.equal(w.stored.dia_semana,1);
        if(role==='subadmin'){assert(host.querySelector('[data-cra-models]').hidden);assert.equal(w.TGCraContracts.canConfigureModels(),false);}
        await w.TGCraContracts.refresh();
    } finally {w.close();}
});

test('a stale profile cannot write to a new session and failed saves retain fields for retry', async () => {
    const w=setup('subadmin');try {
        const host=w.document.getElementById('profile');w.TGCraContracts.configureProfile(host);await flush();
        host.querySelector('[data-cra-enabled]').checked=true;host.dispatchEvent(new w.Event('change'));
        const user=w.usuarioLogado;w.usuarioLogado={id:'different',adminId:'b',role:'subadmin'};
        assert.equal(await w.TGCraContracts.saveProfile(host),false);assert.equal(w.writes.length,0);
        w.usuarioLogado=user;w.failWrite=true;
        assert.equal(await w.TGCraContracts.saveProfile(host),false);
        assert.equal(host.querySelector('[data-cra-enabled]').checked,true);assert.equal(host.querySelector('[data-cra-enabled]').disabled,false);
        w.failWrite=false;assert.equal(await w.TGCraContracts.saveProfile(host),true);await w.TGCraContracts.refresh();
    }finally{w.close();}
});
