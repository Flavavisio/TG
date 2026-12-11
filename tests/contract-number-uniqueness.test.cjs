const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

const migration = fs.readFileSync('supabase/migrations/20261211104419_contratos_numero_empresa_unico.sql', 'utf8');

test('database rejects duplicate contract numbers per company and preserves historical links when renumbering', async t => {
    const db = new PGlite(); t.after(() => db.close());
    await db.exec(`
        create table contratos (id text primary key, admin_id text not null, numero text);
        create table servicos (id text primary key, contrato_id text references contratos(id));
        insert into contratos values ('ct1','a','AUTO-1'),('ct2','a',null),('ct3','a','');
        insert into servicos values ('os1','ct1');
    `);
    await db.exec(migration);
    await assert.rejects(db.exec("insert into contratos values ('ct4','a',' auto-1 ');"), e => e.code === '23505');
    await db.exec("insert into contratos values ('ct4','b','AUTO-1');");
    await db.exec("update contratos set numero='INTERNO/42' where id='ct1';");
    await assert.rejects(db.exec("update contratos set numero=' interno/42 ' where id='ct2';"), e => e.code === '23505');
    const result = await db.query('select c.numero from servicos s join contratos c on c.id=s.contrato_id where s.id=$1', ['os1']);
    assert.equal(result.rows[0].numero, 'INTERNO/42');
    await db.exec(migration); // reapplying must be safe
});

test('migration refuses to silently renumber existing duplicates', async t => {
    const db = new PGlite(); t.after(() => db.close());
    await db.exec("create table contratos (id text primary key, admin_id text not null, numero text); insert into contratos values ('old1','a','OLD-1'),('old2','a',' old-1 ');");
    await assert.rejects(db.exec(migration), e => e.code === '23505');
    assert.deepEqual((await db.query('select numero from contratos order by id')).rows.map(r => r.numero), ['OLD-1', ' old-1 ']);
});
