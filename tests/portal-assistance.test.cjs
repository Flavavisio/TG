const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require(process.env.JSDOM_PATH||'jsdom');
const src=fs.readFileSync(require('node:path').join(__dirname,'../app-principal.js'),'utf8');
function setup(n){const dom=new JSDOM('<body></body>',{runScripts:'outside-only'}),w=dom.window;w.eval(`var usuarioLogado={role:'cliente',clienteId:'c1',adminId:'a1'};var dados={clientes:[{id:'c1',adminId:'a1',morada:'Rua da sede'}],locais:[],servicos:[],assistencias:[],administradores:[{id:'a1',active:true}]};var _snap={};var M={assistencias:{from:r=>({...r,localId:r.local_id,prioridade:r.prioridade,descricao:r.descricao}),to:r=>r}};var supa={rpc:async(name,p)=>({data:{id:p.p_id,numero:'AST-TS1026-1',estado:'aberta',local_id:p.p_local_id,prioridade:p.p_prioridade,descricao:p.p_problema}})};function moduloAssistAtivo(a){return a?.active}function escapeHtmlSimples(s){return String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')}function gerarId(){return 'p'+Math.random()}function getDataHoje(){return '2026-10-02'}function guardarDados(){return Promise.resolve()}function _notificarAdminESubadmin(){}function _clienteLabel(){return 'Cliente'}function renderizarPortalCliente(){}function alert(){}`);w.dados.locais=Array.from({length:n},(_,i)=>({id:'l'+i,clienteId:'c1',adminId:'a1',nome:'Loja '+i,morada:'Rua '+i}));w.dados.locais.push({id:'foreign',clienteId:'other',adminId:'a1',nome:'Outro cliente'});w.eval(src.slice(src.indexOf('        function _portalAssistCliente()'),src.indexOf('        function renderizarAuditoria()')));return w;}
test('single location selected; multiple require choice; foreign locations excluded',()=>{for(const n of [0,1,2]){const w=setup(n);w.portalPedirAssistencia();const s=w.document.getElementById('portalAjudaLocal');assert.equal(s.value,n===0?'__sede_cliente__':'');assert.equal(s.disabled,n===0);assert.ok(!s.textContent.includes('Outro cliente'));assert.equal(w.document.getElementById('portalAjudaEnviar').disabled,false);w.close();}});
test('required urgency/problem, persistence and no double submission',async()=>{const w=setup(2);w.portalPedirAssistencia();const d=w.document;d.getElementById('portalAjudaLocal').value='l1';d.getElementById('portalAjudaDesc').value='Sensor avariado';await w.portalEnviarAssistencia();assert.equal(w.dados.servicos.length,0);d.getElementById('portalAjudaUrgencia').value='alta';await Promise.all([w.portalEnviarAssistencia(),w.portalEnviarAssistencia()]);assert.equal(w.dados.servicos.length,0);assert.equal(w.dados.assistencias.length,1);const p=w.dados.assistencias[0];assert.equal(p.localId,'l1');assert.equal(p.prioridade,'alta');assert.match(p.descricao,/Sensor avariado/);assert.equal(p.estado,'aberta');w.close();});
test('changed session cannot submit old form',async()=>{const w=setup(1);w.portalPedirAssistencia();w.usuarioLogado.clienteId='other';await w.portalEnviarAssistencia();assert.equal(w.dados.servicos.length,0);w.close();});

test('headquarters is selectable with installations and saves client address without a fake location FK',async()=>{const w=setup(1);w.portalPedirAssistencia();const d=w.document;assert.equal(d.getElementById('portalAjudaLocal').options.length,3);d.getElementById('portalAjudaLocal').value='__sede_cliente__';d.getElementById('portalAjudaUrgencia').value='normal';d.getElementById('portalAjudaDesc').value='Avaria na sede';await w.portalEnviarAssistencia();assert.equal(w.dados.assistencias[0].localId,null);assert.match(w.dados.assistencias[0].descricao,/Avaria na sede/);w.close();});
test('installation cards include headquarters address and all published reports with worksheets',()=>{const w=setup(1);w.eval(`const TIPOS_ESPECIALIDADE=[];function _dataCorteMeses(){return '2025-10-02'}function _portalFolhaVisivel(){return true}`);w.dados.servicos=[{id:'s1',adminId:'a1',clienteId:'c1',localId:null,descricao:'Trabalho sede',status:'concluído',data:'2026-09-01'},{id:'s2',adminId:'a1',clienteId:'c1',localId:'l0',descricao:'Trabalho loja',data:'2026-09-01'}];w.dados.folhasObra=[{id:'f1',servicoId:'s1',descricao:'Folha'}];w.dados.relatoriosEspecialidade=[{id:'r1',servicoId:'s1',tipo:'Personalizado',adminId:'a1',clienteId:'c1'},{id:'r2',servicoId:'s1',tipo:'Rascunho',rascunho:true},{id:'r3',servicoId:'s1',tipo:'Outro tenant',adminId:'a2'}];w.eval(src.slice(src.indexOf('        function _gerarHTMLIntervencoesPorLocal('),src.indexOf('        async function _historicoCarregarMaisAntigo')));const html=w._gerarHTMLIntervencoesPorLocal('c1',true,'2025-10-02','portal-acc-locais');w.document.body.innerHTML=html;const cards=w.document.querySelectorAll('details');assert.equal(cards.length,2);assert.match(cards[0].textContent,/Rua da sede/);assert.match(cards[0].textContent,/Personalizado/);assert.match(cards[0].textContent,/Folha de obra/);assert.ok(!html.includes('Rascunho'));assert.ok(!html.includes('Outro tenant'));assert.match(cards[1].textContent,/Trabalho loja/);assert.ok(!cards[0].textContent.includes('Trabalho loja'));w.close();});

test('inactive module blocks opening and submitting requests',async()=>{const w=setup(1);w.dados.administradores[0].active=false;w.portalPedirAssistencia();assert.equal(w.document.getElementById('portalAjudaOverlay'),null);w.dados.administradores[0].active=true;w.portalPedirAssistencia();w.dados.administradores[0].active=false;await w.portalEnviarAssistencia();assert.equal(w.dados.assistencias.length,0);w.close();});

test('historic services and worksheets loaded from the server are already synchronized', async () => {
    const w = setup(0);
    w.dados.folhasObra = [];
    w.eval(`
        const ORDEM = ['servicos', 'folhasObra'];
        var _servicosCarregadoDesde = '2026-09-01', _folhasCarregadoDesde = '2026-09-01';
        M.servicos = M.folhasObra = { from: row => row, to: row => row };
        _snap = { servicos: new Map(), folhasObra: new Map() };
        supa.from = tabela => ({
            select() { return this }, not() { return this }, eq() { return this }, gte() { return this },
            async lt() { return { data: [{ id: tabela }] } }
        });
    `);
    w.eval(src.slice(src.indexOf('        async function garantirFolhasCarregadas('), src.indexOf('        async function _obterTenantDoUser(')));
    assert.equal(await w.garantirServicosCarregados('2026-01-01'), 1);
    assert.equal(await w.garantirFolhasCarregadas('2026-01-01'), 1);
    assert.equal(w._snap.servicos.get('servicos'), JSON.stringify(w.dados.servicos[0]));
    assert.equal(w._snap.folhasObra.get('folhas_obra'), JSON.stringify(w.dados.folhasObra[0]));
    w.close();
});

test('portal ignores legacy service writes and retries only the worksheet signature until confirmed', async () => {
    const w = setup(0);
    w.eval(`
        var chamadas = [], confirmar = false;
        dados.servicos = [{ id: 'pedido-antigo', adminId: 'a1', clienteId: 'c1' }];
        dados.folhasObra = [{ id: 'f1', servicoId: 'pedido-antigo', adminId: 'a1', descricao: 'Descrição' }];
        const folhaToRow = f => ({
            id: f.id, descricao: f.descricao, assinatura: f.assinatura || null,
            assinatura_path: f.assinaturaPath || null, assinatura_nome: f.assinaturaNome || null,
            data_atualizacao: f.dataAtualizacao || null
        });
        M.folhasObra = { to: folhaToRow };
        _snap.folhasObra = new Map([['f1', JSON.stringify(folhaToRow(dados.folhasObra[0]))]]);
        function mostrarStatusSync() {}
        function mostrarStatusOffline() {}
        function _guardarCacheLocal() {}
        supa.from = tabela => ({
            update(campos) { chamadas.push({ tabela, campos, filtros: {} }); return this },
            eq(campo, valor) { chamadas.at(-1).filtros[campo] = valor; return this },
            select() { return this },
            async maybeSingle() { return { data: confirmar ? { id: 'f1' } : null } }
        });
    `);
    w.eval(src.slice(src.indexOf('        function _portalFolhaVisivel('), src.indexOf('        function _portalUrlDocumento(')));
    w.eval(src.slice(src.indexOf('        function _contarAlteracoesPendentes('), src.indexOf('        function mostrarStatusOffline(')));
    w.eval(src.slice(src.indexOf('        function _assinaturasPortalPendentes('), src.indexOf('        // -------- bootstrap --------')));
    await w._sincronizar();
    assert.equal(w.chamadas.length, 0);
    assert.equal(w._contarAlteracoesPendentes(), 0);

    Object.assign(w.dados.folhasObra[0], { assinaturaPath: 'a1/folhas/f1.png', assinaturaNome: 'Cliente', dataAtualizacao: 1, descricao: 'Alteração local' });
    await assert.rejects(w._sincronizar(), /não confirmou a assinatura/);
    assert.equal(w._contarAlteracoesPendentes(), 1);
    w.confirmar = true;
    await w._sincronizar();
    assert.equal(w._contarAlteracoesPendentes(), 0);
    assert.equal(w.chamadas.length, 2);
    for (const chamada of w.chamadas) {
        assert.equal(chamada.tabela, 'folhas_obra');
        assert.equal(chamada.filtros.id, 'f1');
        assert.equal(chamada.filtros.admin_id, 'a1');
        assert.deepEqual(Object.keys(chamada.campos), ['assinatura', 'assinatura_path', 'assinatura_nome', 'data_atualizacao']);
    }
    w.close();
});
