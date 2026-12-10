const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..', 'supabase', 'functions');
const source = file => readFileSync(path.join(root, file), 'utf8');
const profiles = {
    global: { papel: 'superadmin', admin_id: null, registo_id: 'superadmin' },
    admin: { papel: 'admin', admin_id: null, registo_id: 'empresa-a' },
    deputy: { papel: 'subadmin', admin_id: 'empresa-a', registo_id: 'sub-a' },
    worker: { papel: 'funcionario', admin_id: 'empresa-a', registo_id: 'tec-a' },
    workerB: { papel: 'funcionario', admin_id: 'empresa-b', registo_id: 'tec-b' },
    workerWithInvalidEndpoint: { papel: 'funcionario', admin_id: 'empresa-a', registo_id: 'tec-c' },
    portal: { papel: 'cliente', admin_id: 'empresa-a', registo_id: 'cli-a' },
    foreign: { papel: 'admin', admin_id: null, registo_id: 'empresa-b' },
};
const subscriptions = [
    { id: 'a', admin_id: 'empresa-a', utilizador_id: 'tec-a', endpoint: 'https://fcm.googleapis.com/a' },
    { id: 'b', admin_id: 'empresa-b', utilizador_id: 'tec-b', endpoint: 'https://fcm.googleapis.com/b' },
    { id: 'c', admin_id: 'empresa-a', utilizador_id: 'tec-c', endpoint: 'https://example.invalid/c' },
];

function serve(slug) {
    const queries = [];
    const pushes = [];
    const client = {
        auth: { getUser: async token => ({ data: { user: profiles[token] ? { id: token } : null } }) },
        from(table) {
            queries.push(table);
            const filters = new Map();
            return {
                select() { return this; },
                eq(column, value) { filters.set(column, value); return this; },
                neq() { return this; },
                async maybeSingle() {
                    const data = table === 'perfis' ? profiles[filters.get('id')]
                        : { integracao_faturacao: { provider: 'toconline', simulacao: true } };
                    return { data };
                },
                then(resolve) {
                    const rows = table === 'push_subscriptions' ? subscriptions : table === 'perfis' ? Object.values(profiles) : [];
                    const data = rows.filter(row => [...filters].every(([key, value]) => row[key] === value));
                    resolve({ data });
                },
            };
        },
    };
    let handler;
    const context = vm.createContext({
        Request, Response, URL, console,
        createClient: () => client,
        Deno: { env: { get: () => 'chave-interna-ficticia' }, serve: fn => { handler = fn; } },
        webpush: { setVapidDetails() {}, async sendNotification(sub) { pushes.push(sub.endpoint); } },
        fetch: () => assert.fail('O teste não deve contactar sistemas externos.'),
    });
    const helper = source('_shared/acesso-servidor.ts').replace(/^export /gm, '');
    const main = source(slug + '/index.ts').replace(/^import .*;?$/gm, '');
    vm.runInContext(stripTypeScriptTypes(helper + '\n' + main), context);
    return { queries, pushes, async request(token, body) {
        return handler(new Request('https://fixture.example.invalid', {
            method: 'POST',
            headers: token ? { authorization: 'Bearer ' + token } : {},
            body: JSON.stringify(body),
        }));
    } };
}

test('as notificações em massa exigem Super Admin antes de consultar destinatários', async () => {
    const app = serve('notificar-massa');
    const body = { grupos: ['admins'], titulo: 'Ensaio', mensagem: 'Fixture' };
    assert.equal((await app.request(undefined, body)).status, 401);
    assert.equal((await app.request('admin', body)).status, 403);
    assert.equal((await app.request('deputy', body)).status, 403);
    assert.deepEqual(app.queries, ['perfis', 'perfis']);
    assert.equal((await app.request('global', body)).status, 200);
    assert.equal(app.queries.at(-1), 'administradores');
});

test('o push preserva envios internos e limita os destinatários ao âmbito da empresa', async () => {
    const app = serve('enviar-push');
    const body = { titulo: 'Ensaio', utilizador_id: 'tec-a' };
    assert.equal((await app.request(undefined, body)).status, 401);
    assert.equal((await app.request('portal', body)).status, 403);
    assert.equal((await app.request('worker', body)).status, 200);
    assert.equal((await app.request('foreign', body)).status, 200);
    assert.equal((await app.request('admin', { ...body, utilizador_id: 'tec-c' })).status, 200);
    assert.equal((await app.request('chave-interna-ficticia', { ...body, utilizador_id: 'tec-b' })).status, 200);
    assert.deepEqual(app.pushes, ['https://fcm.googleapis.com/a', 'https://fcm.googleapis.com/b']);
});

test('a TOConline valida empresa e papel antes de consultar as credenciais', async () => {
    const app = serve('faturar-toconline');
    const body = { admin_id: 'empresa-a', acao: 'emitir_fatura', cliente: { nome: 'Exemplo' }, valor: 1 };
    assert.equal((await app.request(undefined, body)).status, 401);
    assert.equal((await app.request('foreign', body)).status, 403);
    assert.equal((await app.request('worker', body)).status, 403);
    assert.deepEqual(app.queries, ['perfis', 'perfis']);
    for (const token of ['admin', 'deputy']) {
        const response = await app.request(token, body);
        assert.equal(response.status, 200);
        assert.equal((await response.json()).ok, true);
    }
});

test('concluir login de administrador exige Super Admin e preserva a senha de uma conta existente', async () => {
    const accounts = new Map();
    const accountProfiles = new Map(Object.entries(profiles));
    let created = 0;
    const client = {
        auth: {
            admin: {
                async createUser({ email }) {
                    if (accounts.has(email)) return { error: { message: 'User already registered' } };
                    const user = { id: 'auth-empresa-a', email };
                    accounts.set(email, user);
                    created++;
                    return { data: { user } };
                },
                async listUsers() { return { data: { users: [...accounts.values()] } }; },
                async updateUserById() { assert.fail('Uma tentativa repetida não altera a senha'); },
            }
        },
        from(table) {
            let id;
            return {
                select() { return this; },
                eq(_, value) { id = value; return this; },
                async single() { return { data: accountProfiles.get(id) }; },
                async maybeSingle() {
                    return { data: table === 'perfis' ? accountProfiles.get(id) :
                        id === 'empresa-a' ? { email: 'registado@example.invalid' } : null };
                },
                async upsert(profile) {
                    assert.equal(table, 'perfis');
                    accountProfiles.set(profile.id, { ...profile });
                    return {};
                }
            };
        }
    };
    let handler;
    const context = vm.createContext({
        Request, Response, console, crypto,
        createClient: (_, __, options) => options ? {
            auth: { getUser: async () => ({ data: { user: { id: options.global.headers.Authorization.slice(7) } } }) },
        } : client,
        Deno: { env: { get: () => 'ficticio' }, serve: fn => { handler = fn; } },
    });
    const main = source('quick-service/quick-service.ts').replace(/^import .*;?$/gm, '');
    vm.runInContext(stripTypeScriptTypes(main), context);
    const request = (actor, registoId) => handler(new Request('https://fixture.example.invalid', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + actor },
        body: JSON.stringify({ acao: 'criar-login-admin', registoId, email: 'ignorado@example.invalid' }),
    }));

    assert.equal((await request('admin', 'empresa-a')).status, 403);
    assert.equal((await request('global', 'superadmin')).status, 400);
    assert.equal((await request('global', 'por-gravar')).status, 404);
    assert.equal((await request('global', 'empresa-a')).status, 200);
    assert.equal((await request('global', 'empresa-a')).status, 200);
    assert.equal(created, 1);
    assert.deepEqual(accountProfiles.get('auth-empresa-a'), {
        id: 'auth-empresa-a', email: 'registado@example.invalid', papel: 'admin',
        admin_id: 'empresa-a', registo_id: 'empresa-a'
    });
});
