const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { PGlite } = require('@electric-sql/pglite');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const migrations = [
    '20261127051855_security_customer_portal_scope.sql',
    '20261127051950_security_portal_company_summary.sql',
    '20261127052145_security_portal_restrict_company_details.sql',
    '20261127054831_security_private_attachment_storage.sql',
    '20261127055022_security_attachment_record_scope.sql',
    '20261127055723_security_attachment_compatibility_rls_helpers.sql',
    '20261129231000_security_remove_anonymous_account_table_grants.sql',
];

test('perfis fictícios veem apenas as OS, folhas, relatórios e anexos esperados', async t => {
    const db = new PGlite();
    t.after(() => db.close());
    await db.exec(read('tests/fixtures/tenant-access.sql'));
    for (const migration of migrations) await db.exec(read('supabase/migrations/' + migration));

    // The reference is stored as text like in production. PGlite never fetches it.
    const bucket = 'anexos-privados';
    const reference = 'https://rfniufasivfnrqfntzog.supabase.co/storage/v1/object/public/' + bucket + '/';
    const records = [
        ['a', 'empresa-a', 'cliente-a', 'tecnico-a'],
        ['colega', 'empresa-a', 'cliente-inativo', 'outro-tecnico'],
        ['b', 'empresa-b', 'cliente-b', 'tecnico-b'],
    ];
    for (const [id, empresa, cliente, tecnico] of records) {
        const file = empresa + '/folhasObra/' + id + '/assinatura.png';
        await db.query('insert into public.servicos (id, admin_id, cliente_id, tecnico_id) values ($1,$2,$3,$4)', [id, empresa, cliente, tecnico]);
        // Use the role of the local database owner to prepare records, before simulating a session.
        await db.query('insert into public.folhas_obra (id, admin_id, cliente_id, tecnico_id, assinatura) values ($1,$2,$3,$4,$5)', [id, empresa, cliente, tecnico, reference + file]);
        await db.query('insert into public.relatorios_especialidade (id, admin_id, cliente_id, tecnico_id, rascunho) values ($1,$2,$3,$4,false)', [id, empresa, cliente, tecnico]);
        await db.query('insert into storage.objects (bucket_id, name, owner_id) values ($1,$2,$3)', [bucket, file, tecnico]);
    }
    await db.exec("insert into public.relatorios_especialidade (id, admin_id, cliente_id, tecnico_id, rascunho) values ('rascunho','empresa-a','cliente-a','tecnico-a',true)");

    const cases = [
        ['gestor-a', ['a','colega'], ['a','colega','rascunho'], []],
        ['sub-a', ['a','colega'], ['a','colega','rascunho'], []],
        ['tecnico-a', ['a'], ['a','rascunho'], []],
        ['portal-a', ['a'], ['a'], ['empresa-a']],
        ['inativo-a', [], [], []],
        ['gestor-b', ['b'], ['b'], []],
        ['portal-b', ['b'], ['b'], ['empresa-b']],
    ];
    for (const [actor, ids, reports, summary] of cases) await t.test(actor, async () => {
        await db.transaction(async tx => {
            await tx.exec('set local role authenticated');
            await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [actor]);
            const list = async sql => (await tx.query(sql)).rows.map(row => row.id);
            assert.deepEqual(await list('select id from public.servicos order by id'), ids);
            assert.deepEqual(await list('select id from public.folhas_obra order by id'), ids);
            assert.deepEqual(await list('select id from public.relatorios_especialidade order by id'), reports);
            assert.deepEqual(await list("select split_part(name,'/',3) as id from storage.objects order by id"), ids);
            assert.deepEqual(await list('select id from public.tg_portal_empresa()'), summary);
            if (actor.startsWith('portal-')) {
                assert.deepEqual(await list('select id from public.administradores'), []);
            }
        });
    });

    const { rows } = await db.query(`select count(*)::int as revogadas from pg_class c
      join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname in ('administradores','clientes','config_superadmin','encarregados','funcionarios','licencas','perfis')
      and c.relrowsecurity and not has_any_column_privilege('anon',c.oid,'select')`);
    assert.equal(rows[0].revogadas, 7);
});

test('a criação de administradores respeita a RLS sem recursão no upsert', async t => {
    const db = new PGlite();
    t.after(() => db.close());
    await db.exec(read('tests/fixtures/tenant-access.sql'));
    await db.exec(`
        alter table public.administradores
            add column distribuidor_id text,
            add column eh_distribuidor boolean default false;
        update public.administradores set eh_distribuidor = true where id = 'empresa-a';
        insert into public.perfis values ('gestor-global', 'superadmin', null, null);
        grant insert, update on public.administradores to authenticated;
        create policy administradores_sel on public.administradores for select
            using (public.tg_superadmin() or distribuidor_id = public.tg_admin_id());
        create policy administradores_ins on public.administradores for insert
            with check (public.tg_superadmin() or id = public.tg_admin_id());
        create policy administradores_upd on public.administradores for update
            using (public.tg_superadmin() or id = public.tg_admin_id() or distribuidor_id = public.tg_admin_id());
        create policy administradores_ins_distribuidor on public.administradores for insert
            with check (distribuidor_id = public.tg_admin_id() and exists (
                select 1 from public.administradores d where d.id = public.tg_admin_id() and d.eh_distribuidor
            ));
    `);
    await db.exec(read('supabase/migrations/' + migrations[0]));

    function criarAdmin(actor, id, distribuidor = null) {
        return db.transaction(async tx => {
            await tx.exec('set local role authenticated');
            await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [actor]);
            const { rows } = await tx.query(`
                insert into public.administradores (id, distribuidor_id) values ($1, $2)
                on conflict (id) do update set distribuidor_id = excluded.distribuidor_id
                returning id`, [id, distribuidor]);
            return rows.map(row => row.id);
        });
    }

    await assert.rejects(criarAdmin('gestor-global', 'nova-empresa'), { code: '42P17' });
    await db.exec(read('supabase/migrations/20261209233300_corrigir_rls_criacao_administrador.sql'));
    assert.deepEqual(await criarAdmin('gestor-global', 'nova-empresa'), ['nova-empresa']);
    assert.deepEqual(await criarAdmin('gestor-global', 'nova-empresa'), ['nova-empresa']);
    assert.deepEqual(await criarAdmin('gestor-a', 'novo-cliente', 'empresa-a'), ['novo-cliente']);
    await assert.rejects(criarAdmin('gestor-a', 'outra-empresa', 'empresa-b'), { code: '42501' });
    await assert.rejects(criarAdmin('gestor-b', 'outra-empresa', 'empresa-b'), { code: '42501' });
    await assert.rejects(criarAdmin('portal-a', 'outra-empresa', 'empresa-a'), { code: '42501' });
});
