const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { PGlite } = require('@electric-sql/pglite');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const actor = '00000000-0000-4000-8000-000000000001';
const target = '00000000-0000-4000-8000-000000000002';
const other = '00000000-0000-4000-8000-000000000003';
const orphan = '00000000-0000-4000-8000-000000000004';

test('a gestão de acessos é restrita à empresa e remove conta e dados individuais em conjunto', async t => {
    const db = new PGlite();
    t.after(() => db.close());
    await db.exec(`
        create role authenticated;
        create role anon;
        create schema auth;
        create function auth.uid() returns uuid language sql stable as
            $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
        create table auth.users (id uuid primary key, email text unique not null);
        create table auth.sessions (id text primary key, user_id uuid references auth.users on delete cascade);
        create table public.administradores (id text primary key, ativo boolean);
        create table public.perfis (
            id uuid primary key references auth.users on delete cascade, registo_id text, admin_id text, papel text, email text
        );
        create table public.funcionarios (id text primary key, admin_id text, role text not null,
            email text, nome text, conta_confirmada boolean, suspenso boolean,
            token_confirmacao_conta text, conta_criada_em timestamptz);
        create table public.encarregados (like public.funcionarios including all);
        create table public.servicos (admin_id text, funcionario_id text, funcionarios_ids jsonb, relatorio_responsavel_id text);
        create table public.obras (admin_id text, responsavel_id text, relatorio_responsavel_id text);
        create table public.auditoria (admin_id text, utilizador_id text, utilizador_nome text);
        create table public.posicoes_historico (admin_id text, pessoa_id text, pessoa_tipo text);
        create table public.lembretes_ponto_enviados (utilizador_id text);
        create table public.tenant_versao (admin_id text primary key, atualizado_em timestamptz);
        create function public._bump_tenant_versao() returns trigger language plpgsql as $$
        begin
            insert into tenant_versao (admin_id, atualizado_em) values (coalesce(new.admin_id,old.admin_id), now())
            on conflict (admin_id) do update set atualizado_em = excluded.atualizado_em;
            return null;
        end $$;
        create trigger trg_bump_versao after update or delete on public.funcionarios
            for each row execute function public._bump_tenant_versao();
        create trigger trg_bump_versao after update or delete on public.encarregados
            for each row execute function public._bump_tenant_versao();
        insert into public.administradores values ('empresa-a',true),('empresa-b',true);
        insert into auth.users values ('${actor}','admin@empresa-a.test'), ('${target}','utilizador@example.test'),
            ('${other}','externo@example.test'), ('${orphan}','orfao@example.test');
        insert into public.perfis values
            ('${actor}','empresa-a',null,'admin','admin@empresa-a.test'),
            ('${target}','alvo','empresa-a','encarregado','utilizador@example.test'),
            ('${other}','fora','empresa-b','funcionario','externo@example.test');
        insert into public.funcionarios (id,admin_id,role,email,nome,conta_confirmada,suspenso)
        values ('alvo','empresa-a','encarregado','utilizador@example.test','Maria',false,false),
               ('fora','empresa-b','funcionario','externo@example.test','Externo',true,false),
               ('orfao','empresa-a','funcionario','orfao@example.test','Órfão',false,false);
        insert into public.encarregados select * from public.funcionarios where id='alvo';
        update public.encarregados set token_confirmacao_conta='expirado', conta_criada_em=now()-interval '3 days';
        insert into auth.sessions values ('sessao','${target}');
        insert into public.servicos values ('empresa-a','alvo','["alvo","colega"]','alvo');
        insert into public.auditoria values ('empresa-a','alvo','Maria');
    `);
    for (const [table, column] of Object.entries({
        ponto: 'funcionario_id', pedidos: 'funcionario_id', obra_ponto_longa: 'funcionario_id', km_viagens: 'funcionario_id',
        notificacoes: 'destinatario_id', heartbeat: 'user_id', push_subscriptions: 'utilizador_id',
        rondas_localizacao_atual: 'vigilante_id', rondas_escalas: 'vigilante_id', rondas_execucoes: 'vigilante_id',
        folhas_obra: 'funcionario_id', contratos: 'tecnico_id', relatorios_especialidade: 'tecnico_id',
        registos_manutencao: 'tecnico_id', requisicoes: 'funcionario_id', movimentos_stock: 'funcionario_id',
        devolucoes_obra: 'funcionario_id',
    })) await db.exec(`create table public.${table} (admin_id text, ${column} text)`);
    await db.exec("insert into public.ponto values ('empresa-a','alvo'), ('empresa-b','alvo')");
    await db.exec(read('supabase/migrations/20261210015757_gestao_utilizadores_equipa.sql'));
    await db.exec(read('supabase/migrations/20261210015844_corrigir_caminho_gestao_utilizadores_equipa.sql'));

    const call = (uid, action, email = 'utilizador@example.test', id = null, confirm = null, role = 'authenticated') =>
        db.transaction(async tx => {
            await tx.exec('set local role ' + role);
            await tx.query("select set_config('request.jwt.claim.sub', $1,true)", [uid]);
            const { rows } = await tx.query('select public.tg_gerir_utilizador_equipa($1,$2,$3,$4) as result', [action,email,id,confirm]);
            return rows[0].result;
        });

    await assert.rejects(call(actor, 'procurar', undefined, null, null, 'anon'), { code: '42501' });
    await assert.rejects(call(other, 'procurar'), { code: '42501' });
    assert.deepEqual(await call(actor, 'procurar', 'externo@example.test'), { encontrado: false });
    assert.equal((await call(actor, 'procurar', 'orfao@example.test')).eliminavel, false);
    await assert.rejects(call(actor, 'eliminar', 'orfao@example.test', 'orfao', 'orfao@example.test'), { code: '42501' });
    const details = await call(actor, 'procurar', '  Utilizador@Example.TEST  ');
    assert.equal(details.id, 'alvo');
    assert.equal(details.reenviavel, true);
    assert.equal(details.token, undefined);
    const invite = await call(actor, 'reenviar', undefined, 'alvo');
    assert.match(invite.token, /^[a-f0-9]{64}$/);
    assert.equal((await call(actor, 'reenviar', undefined, 'alvo')).token, invite.token);

    await assert.rejects(call(actor, 'eliminar', undefined, 'alvo', 'outro@example.test'), { code: '22023' });
    assert.equal((await call(actor, 'eliminar', undefined, 'alvo', invite.email)).ok, true);
    assert.deepEqual(await call(actor, 'procurar'), { encontrado: false });
    const { rows } = await db.query(`select
        (select count(*)::int from auth.users where id='${target}') as login,
        (select count(*)::int from auth.sessions) as sessoes,
        (select count(*)::int from public.perfis where registo_id='alvo') as perfis,
        (select count(*)::int from public.funcionarios where id='alvo') as fichas,
        (select count(*)::int from public.encarregados) as espelhos,
        (select array_agg(admin_id) from public.ponto) as ponto,
        (select funcionarios_ids from public.servicos) as servico,
        (select utilizador_nome from public.auditoria) as auditoria`);
    assert.deepEqual(rows[0], { login: 0, sessoes: 0, perfis: 0, fichas: 0, espelhos: 0, ponto: ['empresa-b'], servico: ['colega'], auditoria: null });
});

test('menu do Admin pesquisa, reenvia a ativação e confirma a eliminação pelo e-mail', async t => {
    const dom = new JSDOM('<nav id="tgSidebarNav"></nav>', { runScripts: 'outside-only' });
    t.after(() => dom.window.close());
    const win = dom.window;
    const calls = [];
    const email = 'maria@example.test';
    const el = selector => win.document.querySelector(selector);
    const tick = () => new Promise(resolve => setImmediate(resolve));
    const submit = selector => el(selector).dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
    Object.assign(win, {
        usuarioLogado: { id: 'empresa-a', role: 'subadmin' }, dados: {},
        _fecharSidebarMobile() {}, async guardarDados() {}, async carregarDados() {}, renderizarTudo() {},
        _enviarEmailServidor: async (type, options) => { calls.push([type, options.to_email, options.link_confirmacao]); return { ok: true }; },
        supa: { async rpc(name, payload) {
            assert.equal(name, 'tg_gerir_utilizador_equipa');
            calls.push([payload.p_acao, payload.p_email, payload.p_registo_id, payload.p_confirmacao]);
            if (payload.p_acao === 'procurar') return { data: { encontrado: true, id: 'u', email, nome: 'Maria', reenviavel: true, eliminavel: true } };
            if (payload.p_acao === 'reenviar') return { data: { ok: true, token: 'teste', email, nome: 'Maria' } };
            return { data: { ok: true } };
        } }
    });
    win.eval(read('tg-gestao-utilizadores.js'));
    assert.equal(el('.tg-gu-entry'), null);
    win.usuarioLogado.role = 'admin';
    win.document.dispatchEvent(new win.Event('tg:interface-updated'));
    el('.tg-gu-entry').click();
    el('#tg-gu-email').value = email;
    submit('.tg-gu-search');
    await tick();
    el('.tg-gu-resend').click();
    await tick();
    assert.deepEqual(calls[2], ['boas_vindas_equipa',email,'https://totalgest.pt/confirmar-conta.html?token=teste']);
    el('.tg-gu-delete').click();
    el('#tg-gu-confirm-email').value = 'outro@example.test';
    submit('.tg-gu-confirm');
    assert.equal(calls.length, 3);
    el('#tg-gu-confirm-email').value = email;
    submit('.tg-gu-confirm');
    await tick();
    assert.deepEqual(calls[3], ['eliminar',email,'u',email]);
    assert.match(el('.tg-gu-status').textContent, /Utilizador eliminado/);
});
