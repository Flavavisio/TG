const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

test('database rejects non-Admin holiday approvals on insert, update and upsert', async () => {
    const db = new PGlite();
    try {
        await db.exec(fs.readFileSync('tests/fixtures/tenant-access.sql','utf8'));
        await db.exec(fs.readFileSync('supabase/migrations/20261215201714_corrigir_cra_search_path_perfis.sql','utf8'));
        // Deliberately broad write policy: this isolates the new trigger from existing RLS.
        await db.exec(`
          alter table public.pedidos add column funcionario_id text, add column tipo text,
            add column status text, add column data_inicio date, add column data_fim date;
          grant insert, update, delete on public.pedidos to authenticated;
          create policy teste_escrita on public.pedidos for all to authenticated
            using (admin_id = public.tg_admin_id()) with check (admin_id = public.tg_admin_id());
          insert into public.perfis values ('enc-a','encarregado','empresa-a','enc-a'),
            ('super-a','superadmin','empresa-a','super-a');
        `);
        await db.exec(fs.readFileSync('supabase/migrations/20261222210000_ferias_aprovacao_exclusiva_admin.sql','utf8'));
        await db.exec('set role authenticated');
        const as = async id => { await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]); };
        const insert = (id, person, type, status) => db.query(
          'insert into public.pedidos(id,admin_id,funcionario_id,tipo,status,data_inicio,data_fim) values($1,\'empresa-a\',$2,$3,$4,\'2027-01-04\',\'2027-01-05\')',
          [id,person,type,status]);
        const forbidden = async action => assert.rejects(action, e => e.code === '42501');
        await as('sub-a');
        await insert('p','sub-a','ferias','pendente_aprov');
        await forbidden(() => insert('x','sub-a','ferias','aprovado'));
        await forbidden(() => insert('x','tecnico-a','ferias','aprovado_ped'));
        await forbidden(() => db.exec("update public.pedidos set status='aprovado_ped' where id='p'"));
        await forbidden(() => db.exec("update public.pedidos set status='rejeitado' where id='p'"));
        await forbidden(() => db.exec("insert into public.pedidos(id,admin_id,funcionario_id,tipo,status,data_inicio,data_fim) values ('p','empresa-a','sub-a','ferias','aprovado','2027-01-04','2027-01-05') on conflict(id) do update set status=excluded.status"));
        await forbidden(() => db.exec("update public.pedidos set tipo='falta', status='aprovado' where id='p'"));
        for (const actor of ['tecnico-a','enc-a','super-a']) {
          await as(actor);
          await forbidden(() => insert('x',actor,'ferias','aprovado'));
          await forbidden(() => db.exec("update public.pedidos set status='aprovado' where id='p'"));
        }
        await as('gestor-b');
        await forbidden(() => insert('x','sub-a','ferias','aprovado'));
        await as('gestor-a');
        await db.exec("update public.pedidos set status='aprovado_ped' where id='p'");
        await insert('direct','tecnico-a','ferias','aprovado');
        await as('sub-a');
        // A no-op on an already approved row can be synced; changing authorised dates cannot.
        await db.exec("update public.pedidos set status=status where id='p'");
        await forbidden(() => db.exec("update public.pedidos set data_fim='2027-01-08' where id='p'"));
        await forbidden(() => db.exec("delete from public.pedidos where id='p'"));
        await db.exec("update public.pedidos set data_fim='2027-01-08', status='pendente_aprov' where id='p'");
        await forbidden(() => db.exec("update public.pedidos set status='aprovado_ped' where id='p'"));
        await insert('absence','sub-a','falta','aprovado');
        await as('gestor-a');
        await db.exec("update public.pedidos set status='aprovado_ped' where id='p'");
        const result = await db.query("select status,data_fim::text as fim from public.pedidos where id='p'");
        assert.deepEqual(result.rows,[{status:'aprovado_ped',fim:'2027-01-08'}]);
    } finally { await db.close(); }
});
