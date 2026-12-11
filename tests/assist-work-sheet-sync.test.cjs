const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { PGlite } = require('@electric-sql/pglite');

const app = fs.readFileSync('app-principal.js', 'utf8');
const readFunction = name => app.match(new RegExp('        (?:async )?function ' + name + '\\([^]*?\\n        \\}'))[0];

test('encarregado can sync assistance resolution after concluding an OS with a linked contract', async t => {
    const db = new PGlite();
    t.after(() => db.close());
    await db.exec(`
        create role anon;
        create role authenticated;
        create schema auth;
        create function auth.uid() returns text language sql as
          $$ select nullif(current_setting('request.jwt.claim.sub', true), '') $$;
        create table perfis (id text, papel text, registo_id text, admin_id text);
        create table contratos (id text, admin_id text, cliente_id text, local_id text,
          locais_ids text[], data_inicio date, validade_contrato date);
        create table locais (id text, admin_id text, cliente_id text);
        create table servicos (id text, admin_id text, cliente_id text, local_id text, contrato_id text, status text);
        create table assistencias (id text primary key, admin_id text, cliente_id text, local_id text,
          os_gerada_id text, estado text, data_modificacao bigint, assunto text);
        insert into perfis values ('admin-user', 'admin', 'empresa', null),
          ('encarregado-user', 'encarregado', 'encarregado', 'empresa');
        insert into contratos (id, admin_id, cliente_id) values ('contrato', 'empresa', 'cliente');
        insert into servicos values ('os', 'empresa', 'cliente', null, 'contrato', 'pendente');
    `);
    for (const file of [
        '20261028150004_teste_tg_assistencias_reserva_visita',
        '20261028150800_teste_tg_assistencias_preservar_reserva',
        '20261028152927_teste_tg_assist_visita_so_apos_conclusao',
    ]) {
        await db.exec(fs.readFileSync('supabase/migrations/' + file + '.sql', 'utf8'));
    }

    await db.exec(`
        select set_config('request.jwt.claim.sub', 'admin-user', false);
        insert into assistencias (id, admin_id, cliente_id, os_gerada_id, estado, assunto,
          teste_tg_contrato_id, teste_tg_visita_ano)
        values ('assistencia', 'empresa', 'cliente', 'os', 'aberta', 'Assunto inicial',
          'contrato', extract(year from now() at time zone 'Europe/Lisbon'));
        update assistencias set assunto = 'Assunto atualizado por outro utilizador';
        select set_config('request.jwt.claim.sub', 'encarregado-user', false);
        update servicos set status = 'concluído' where id = 'os';
    `);
    const { rows: [before] } = await db.query('select * from assistencias');
    const cached = { ...before, assunto: 'Assunto inicial', teste_tg_visita_concluida_em: null };
    const pending = { ...cached, estado: 'resolvida', data_modificacao: 1000, teste_tg_visita_concluida_em: '2000-01-01T00:00:00Z' };

    const write = async (sql, params) => {
        try { return { data: (await db.query(sql, params)).rows, error: null }; }
        catch (error) { return { data: null, error }; }
    };
    const requests = [];
    const supa = {
        from(table) {
            assert.equal(table, 'assistencias');
            return {
                upsert([row]) {
                    const keys = Object.keys(row);
                    return { select: () => write(
                        `insert into assistencias (${keys.join(',')}) values (${keys.map((_, i) => '$' + (i + 1)).join(',')})
                         on conflict (id) do update set estado = excluded.estado returning id`,
                        Object.values(row),
                    ) };
                },
                update(patch) {
                    requests.push(patch);
                    const setters = Object.keys(patch).map((column, i) => column + ' = $' + (i + 1));
                    return { eq: (column, id) => ({ select: () => {
                        assert.equal(column, 'id');
                        return write(`update assistencias set ${setters.join(',')} where id = $${setters.length + 1} returning id`, [...Object.values(patch), id]);
                    } }) };
                },
            };
        },
    };
    const snapshot = new Map([[cached.id, JSON.stringify(cached)]]);
    const context = vm.createContext({
        supa, navigator: { onLine: true }, usuarioLogado: { role: 'encarregado' },
        ORDEM: ['assistencias'], M: { assistencias: { tabela: 'assistencias', to: row => row } },
        _snap: { assistencias: snapshot }, dados: { assistencias: [pending] },
        _tabelasGravacaoMateriais: new Set(),
        console: { error() {} }, migrarFicheirosPendentes() {}, mostrarStatusSync() {},
        _guardarCacheLocal() {}, mostrarStatusOffline() {},
    });
    for (const name of ['_colunaEmFalta', '_tabelaInexistente', '_guardarLinhasAlteradas', '_sincronizar']) {
        vm.runInContext(readFunction(name), context);
    }

    const original = await supa.from('assistencias').upsert([pending]).select('id');
    assert.equal(original.error.code, '42501');

    await context._sincronizar(true);
    assert.deepEqual(Object.keys(requests[0]), ['estado', 'data_modificacao', 'teste_tg_visita_concluida_em']);
    assert.equal(snapshot.get(cached.id), JSON.stringify(pending));
    await context._sincronizar(true);
    assert.equal(requests.length, 1);

    const { rows: [after] } = await db.query('select * from assistencias');
    assert.equal(after.estado, 'resolvida');
    assert.equal(after.assunto, 'Assunto atualizado por outro utilizador');
    assert.equal(after.teste_tg_contrato_id, before.teste_tg_contrato_id);
    assert.equal(after.teste_tg_visita_ano, before.teste_tg_visita_ano);
    assert.ok(before.teste_tg_visita_concluida_em);
    assert.deepEqual(after.teste_tg_visita_concluida_em, before.teste_tg_visita_concluida_em);

    await db.exec('delete from assistencias');
    context.dados.assistencias = [{ ...pending, data_modificacao: 2000 }];
    await assert.rejects(context._sincronizar(true), /alteração da assistência não foi confirmada/);
    assert.equal(snapshot.get(cached.id), JSON.stringify(pending));
});
