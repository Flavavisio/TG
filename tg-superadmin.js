(() => {
    'use strict';

    const section = document.getElementById('secao-superadmin');
    const selector = document.getElementById('tg-superadmin-layout');
    const antigo = document.getElementById('tg-superadmin-antigo');
    const novo = document.getElementById('tg-superadmin-novo');
    if (!section || !selector || !antigo || !novo) return;

    const day = 86400000;
    const pageSize = 15;
    const dateFormat = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short' });
    const moneyFormat = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
    const esc = escapeHtmlSimples;
    let layout, companyId, detailTab;
    let filter = '', term = '', limit = pageSize;
    let access = null, checkedIds = new Set(), loading = false, accessError = false, sequence = 0, busy = false;

    const button = (label, action, value = '', className = '') =>
        `<button type="button" class="${className}" data-action="${action}" data-value="${esc(value)}">${esc(label)}</button>`;
    const pill = (label, color = 'neutral') => `<span class="tg-sa-pill tg-sa-${color}">${esc(label)}</span>`;
    const byId = id => (dados.administradores || []).find(admin => admin.id === id);
    const isSaved = admin => !!_snap.administradores?.has(admin.id);
    const company = admin => admin.empresa || admin.nome || 'Empresa sem nome';
    const normalizedEmail = email => (email || '').trim().toLowerCase();
    const searchText = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    const formatDate = ms => ms ? dateFormat.format(ms) : '—';

    const header = document.querySelector('header.header');
    const navigation = document.createElement('aside');
    navigation.id = 'tg-sa-navigation';
    navigation.hidden = true;
    navigation.innerHTML = `
        <strong>Total Gest · Super Admin</strong>
        <nav class="tg-sa-nav" aria-label="Gestão da plataforma">
            ${button('Visão geral', 'overview')}
            ${button('Empresas', 'companies')}
            ${button('Licenças', 'section', 'licencas')}
            ${button('Distribuidores', 'section', 'licencas-distribuidor')}
            ${button('Auditoria', 'section', 'auditoria')}
        </nav>
        <div class="tg-sa-actions">
            ${button('Trocar layout', 'choose')}
            ${button('Sair', 'logout')}
        </div>`;
    const menuToggle = document.createElement('button');
    menuToggle.type = 'button';
    menuToggle.id = 'tg-sa-menu-toggle';
    menuToggle.hidden = true;
    menuToggle.setAttribute('aria-controls', navigation.id);

    function setMenuOpen(open) {
        navigation.classList.toggle('tg-sa-menu-open', open);
        menuToggle.setAttribute('aria-expanded', String(open));
        menuToggle.textContent = open ? 'Fechar menu' : 'Menu do Super Admin';
    }

    setMenuOpen(false);
    (header || section).before(selector, menuToggle, navigation);
    menuToggle.addEventListener('click', () => {
        if (usuarioLogado?.role !== 'superadmin' || layout !== 'novo') return;
        const open = !navigation.classList.contains('tg-sa-menu-open');
        setMenuOpen(open);
        if (open) navigation.querySelector('nav button').focus();
    });
    navigation.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !navigation.classList.contains('tg-sa-menu-open')) return;
        event.stopPropagation();
        setMenuOpen(false);
        menuToggle.focus();
    });

    const legacySwitch = document.createElement('button');
    legacySwitch.type = 'button';
    legacySwitch.id = 'tg-sa-legacy-switch';
    legacySwitch.className = 'btn-login';
    legacySwitch.textContent = 'Trocar layout';
    legacySwitch.hidden = true;
    document.getElementById('btnLogout')?.after(legacySwitch);

    function refresh() {
        const allowed = usuarioLogado?.role === 'superadmin';
        const mode = allowed ? layout || 'escolher' : '';
        const previous = document.body.getAttribute('data-tg-sa-layout');
        if (mode) document.body.setAttribute('data-tg-sa-layout', mode);
        else document.body.removeAttribute('data-tg-sa-layout');
        selector.hidden = mode !== 'escolher';
        navigation.hidden = menuToggle.hidden = mode !== 'novo';
        if (mode !== 'novo' && previous === 'novo') setMenuOpen(false);
        legacySwitch.hidden = mode !== 'antigo';
        if (mode === 'escolher' && previous !== mode) selector.querySelector('button').focus();
        antigo.hidden = allowed && layout !== 'antigo';
        novo.hidden = !allowed || layout !== 'novo';
        if (!allowed) {
            if (layout) {
                layout = companyId = detailTab = undefined;
                filter = term = '';
                limit = pageSize;
                sequence++;
                access = null;
                checkedIds.clear();
                loading = accessError = busy = false;
                novo.replaceChildren();
            }
            return;
        }
        if (layout === 'novo' && section.classList.contains('active')) render();
    }

    function buildPanel() {
        novo.innerHTML = `
            <div class="tg-sa-main">
                <div class="tg-sa-heading">
                    <h3>Visão geral</h3>
                    <div class="tg-sa-actions">
                        ${button('Criar conta demo', 'demo')}
                        ${button('+ Criar administrador', 'create', '', 'tg-sa-primary')}
                    </div>
                </div>
                <div class="tg-sa-metrics"></div>
                <div class="tg-sa-columns">
                    <div class="tg-sa-lists">
                        <section class="tg-sa-card" aria-label="Por tratar">
                            <div class="tg-sa-card-title"><h4>Por tratar</h4>${button('Atualizar acessos', 'reload', '', 'tg-sa-link')}</div>
                            <div class="tg-sa-alerts"></div>
                        </section>
                        <section class="tg-sa-card" aria-label="Empresas">
                            <div class="tg-sa-card-title"><h4>Empresas</h4></div>
                            <input type="search" class="tg-sa-search" placeholder="Pesquisar empresa, NIF ou e-mail" aria-label="Pesquisar empresa, NIF ou e-mail">
                            <div class="tg-sa-results"></div>
                        </section>
                    </div>
                    <section class="tg-sa-card tg-sa-detail" aria-label="Ficha da empresa"></section>
                </div>
            </div>`;
    }

    async function refreshAccess() {
        if (loading || usuarioLogado?.role !== 'superadmin') return;
        const request = ++sequence;
        const savedIds = new Set((dados.administradores || []).filter(isSaved).map(admin => admin.id));
        loading = true;
        accessError = false;
        refresh();
        try {
            const found = new Map();
            const size = 500;
            for (let offset = 0; ; offset += size) {
                const { data, error } = await supa.from('perfis').select('registo_id,email')
                    .eq('papel', 'admin').order('id').range(offset, offset + size - 1);
                if (request !== sequence || usuarioLogado?.role !== 'superadmin') return;
                if (error || !data) throw error || new Error('Perfis indisponíveis');
                for (const profile of data) {
                    const emails = found.get(profile.registo_id) || new Set();
                    emails.add(normalizedEmail(profile.email));
                    found.set(profile.registo_id, emails);
                }
                if (data.length < size) break;
            }
            access = found;
            checkedIds = savedIds;
        } catch {
            if (request === sequence) accessError = true;
        } finally {
            if (request === sequence) {
                loading = false;
                refresh();
            }
        }
    }

    function accessStatus(admin) {
        if (!access || accessError || !checkedIds.has(admin.id)) return 'unknown';
        const emails = access.get(admin.id);
        if (!emails) return 'missing';
        return emails.has(normalizedEmail(admin.email)) ? 'ready' : 'mismatch';
    }

    function render() {
        const now = Date.now();
        const admins = (dados.administradores || []).filter(admin => admin.id !== 'superadmin')
            .sort((a, b) => company(a).localeCompare(company(b), 'pt-PT'));
        const active = admins.filter(admin => admin.ativo && admin.licenca?.ativa !== false && admin.licenca?.dataExpiracao > now);
        const expiring = active.filter(admin => !admin.ehDistribuidor && admin.licenca.dataExpiracao <= now + 7 * day)
            .sort((a, b) => a.licenca.dataExpiracao - b.licenca.dataExpiracao);
        const payments = admins.filter(admin => admin.ativo && admin.licenca &&
            (admin.licenca.ativa === false || admin.licenca.aguardaPagamento));
        const loginIssues = admins.filter(admin => admin.ativo && admin.email && isSaved(admin) &&
            ['missing', 'mismatch'].includes(accessStatus(admin)));

        const metrics = [
            ['ativas', 'Empresas ativas', active.length],
            ['vencer', 'A vencer em 7 dias', expiring.length],
            ['pagamentos', 'Pagamentos pendentes', payments.length],
            ['acessos', 'Acessos por tratar', access && !accessError ? loginIssues.length : '—']
        ];
        novo.querySelector('.tg-sa-metrics').innerHTML = metrics.map(([key, label, count]) =>
            `<button type="button" data-action="filter" data-value="${key}" aria-pressed="${filter === key}"><span>${label}</span><strong>${count}</strong></button>`
        ).join('');
        const alerts = [
            ...loginIssues.map(admin => [admin, 'acessos', accessStatus(admin) === 'missing' ? 'Login por criar' : 'E-mail divergente', 'warning']),
            ...expiring.map(admin => {
                const days = Math.ceil((admin.licenca.dataExpiracao - now) / day);
                return [admin, 'vencer', days === 1 ? 'Licença vence em 1 dia' : `Licença vence em ${days} dias`, 'warning'];
            }),
            ...payments.map(admin => [admin, 'pagamentos', 'Pagamento pendente', 'danger'])
        ].filter(([, type]) => !filter || filter === type);
        novo.querySelector('.tg-sa-alerts').innerHTML = (accessError ? '<p role="status">Não foi possível verificar os acessos. Podes atualizar e tentar de novo.</p>' : '') +
            (loading ? '<p role="status">A verificar acessos…</p>' : '') +
            (alerts.length ? alerts.slice(0, limit).map(([admin, type, label, color]) =>
                `<div class="tg-sa-alert ${companyId === admin.id ? 'tg-sa-selected' : ''}"><strong>${esc(company(admin))}</strong>${pill(label, color)}
                ${button('Abrir', type === 'acessos' ? 'open-access' : 'open', admin.id, 'tg-sa-link')}</div>`
            ).join('') + (alerts.length > limit ? button('Mostrar mais pendências', 'more', '', 'tg-sa-link') : '') :
                '<p>Sem pendências nesta vista.</p>');

        const scoped = { ativas: active, vencer: expiring, pagamentos: payments, acessos: loginIssues }[filter] || admins;
        const query = searchText(term.trim());
        const results = query ? scoped.filter(admin =>
            [admin.empresa, admin.nomeFiscal, admin.nome, admin.nif, admin.email].some(value => searchText(value).includes(query))) : scoped;
        novo.querySelector('.tg-sa-results').innerHTML = results.length ? `
            <table><thead><tr><th>Empresa</th><th>Plano</th><th>Estado</th><th><span class="tg-sa-sr">Ações</span></th></tr></thead>
            <tbody>${results.slice(0, limit).map(admin => `
                <tr class="${companyId === admin.id ? 'tg-sa-selected' : ''}"><td><strong>${esc(company(admin))}</strong></td>
                <td>${esc(packDescricao(admin))}</td><td>${licenseStatus(admin, now)}</td>
                <td>${button('Abrir', 'open', admin.id, 'tg-sa-link')}</td></tr>`).join('')}</tbody></table>
            ${results.length > limit ? button('Mostrar mais empresas', 'more', '', 'tg-sa-link') : ''}`
            : '<p>Nenhuma empresa encontrada.</p>';

        const admin = admins.find(item => item.id === companyId);
        novo.querySelector('.tg-sa-detail').innerHTML = admin ? renderDetail(admin) : '<p>Seleciona uma empresa para abrir a ficha.</p>';
    }

    function licenseStatus(admin, now) {
        if (!admin.ativo) return pill('Suspensa', 'danger');
        if (!admin.licenca) return pill('Sem licença');
        if (admin.licenca.ativa === false) return pill('Pagamento pendente', 'danger');
        if (admin.licenca.dataExpiracao <= now) return pill('Expirada', 'danger');
        if (admin.licenca.aguardaPagamento) return pill('Ativa · pagamento pendente', 'warning');
        if (admin.licenca.dataExpiracao <= now + 7 * day) return pill('A vencer', 'warning');
        return pill('Ativa', 'success');
    }

    function renderDetail(admin) {
        const tabs = [['summary', 'Resumo'], ['access', 'Acessos'], ['history', 'Histórico']];
        const header = `<div class="tg-sa-card-title"><h4>${esc(company(admin))}</h4>${button('Fechar ficha', 'close', '', 'tg-sa-link')}</div>
            <div class="tg-sa-tabs" role="group" aria-label="Ficha da empresa">${tabs.map(([key, label]) =>
                `<button type="button" data-action="tab" data-value="${key}" aria-pressed="${detailTab === key}">${label}</button>`
            ).join('')}</div>`;
        if (detailTab === 'access') {
            const saved = isSaved(admin);
            const status = accessStatus(admin);
            const labels = { ready: 'Login registado', missing: 'Login por criar', mismatch: 'O e-mail da ficha difere do login', unknown: 'Login por verificar' };
            return header + `<p>${esc(admin.email || 'E-mail por indicar')}</p>
                <ul class="tg-sa-steps">
                    <li>${saved ? pill('Administrador gravado', 'success') : pill('Gravação por confirmar', 'warning')}</li>
                    <li>${pill(labels[status], status === 'ready' ? 'success' : 'warning')}</li>
                </ul>
                <div class="tg-sa-actions">
                    ${saved && admin.email && status === 'missing' && !busy ?
                        button('Concluir criação do login', 'create-login', admin.id, 'tg-sa-primary') : ''}
                    ${admin.email && status === 'ready' && !busy ?
                        button('Enviar link para definir palavra-passe', 'send-access', admin.id, 'tg-sa-primary') : ''}
                    ${busy ? '<span role="status">A processar…</span>' : ''}
                </div>`;
        }
        if (detailTab === 'history') {
            const history = (dados.historicoLicencas || []).filter(item => item.adminId === admin.id)
                .sort((a, b) => b.dataCriacao - a.dataCriacao).slice(0, 15);
            return header + (history.length ? `<ul class="tg-sa-history">${history.map(item =>
                `<li><strong>${esc(item.descricao || item.tipo || 'Licença')}</strong>
                <span>${formatDate(item.dataCriacao)}${item.valor != null ? ' · ' + moneyFormat.format(item.valor) : ''}</span></li>`
            ).join('')}</ul>` : '<p>Sem movimentos de licença registados.</p>');
        }
        const modules = [['FireTrack','SCIE',window.TGFireAccess],['SecureTrack','Segurança eletrónica',window.TGSecureAccess],['RenewTrack','Renovações',window.TGRenewAccess],['FixTrack','Não conformidades',window.TGFixAccess],['PlanTrack','Plantas',window.TGPlanAccess],['CRM 360','Comercial',window.TGCRM360Access]];
        const addons = _addonsAtivosDe(admin).map(addon => addon.label)
            .concat(modules.filter(([, ,api])=>api?.enabled(admin.id)&&api.eligible(admin)).map(([name])=>name)).join(', ');
        const extras = modules.map(([name,area,api])=>{
            if(!api||admin.ehDistribuidor)return '';
            const slug=name.toLowerCase().replace(' ',''), eligible=api.eligible(admin);
            const control=api.state==='error'?button('Recarregar '+name,slug+'-reload'):
                api.state!=='ready'?'A verificar…':
                api.enabled(admin.id)?button('Desativar '+name,slug+'-off',admin.id)+(eligible?'':' Suspenso pela licença'):
                eligible?button('Ativar '+name,slug+'-on',admin.id):'Requer licença ativa Pro, Pro+ ou Supreme'+(slug==='crm360'?' e CRM Comercial ativo':'');
            return '<dt>'+name+' · '+area+'</dt><dd class="tg-sa-actions">'+control+'</dd>';
        }).join('');
        const pending = admin.licenca && (admin.licenca.ativa === false || admin.licenca.aguardaPagamento);
        return header + `<dl>
            <dt>Administrador</dt><dd>${esc(admin.nome)}<br>${esc(admin.email)}</dd>
            <dt>Licença</dt><dd>${esc(packDescricao(admin))}<br>${licenseStatus(admin, Date.now())}</dd>
            <dt>Início da licença</dt><dd>${formatDate(admin.licenca?.dataInicio)}</dd>
            <dt>Fim da licença</dt><dd>${formatDate(admin.licenca?.dataExpiracao)}</dd>
            <dt>Extras ativos</dt><dd>${esc(addons || '—')}</dd>
            ${extras}
            ${admin.licenca ? `<dt>Valor da licença</dt><dd>${moneyFormat.format(_valorTotalLicenca(admin))}</dd>
                <dt>Referência</dt><dd>${esc(refPagamento(admin.id))}</dd>` : ''}
            </dl>
            <div class="tg-sa-actions">
                ${button('Editar administrador', 'edit', admin.id)}
                ${admin.licenca ? button('Editar validade', 'license-date', admin.id) : ''}
                ${admin.ehDistribuidor ? '' : button('Alterar pack', 'license-pack', admin.id)}
                ${admin.licenca && admin.email ? button('Enviar e-mail de pagamento', 'license-email', admin.id) : ''}
                ${admin.licenca ? button(admin.ativo ? 'Suspender licença' : 'Reativar licença', 'license-access', admin.id, 'tg-sa-license-access') : ''}
                ${pending ? button('Confirmar pagamento', 'pay', admin.id, 'tg-sa-primary') : ''}
                ${admin.licenca && !pending ? button('Renovar licença', 'renew', admin.id) : ''}
            </div>`;
    }

    let licenseActionPending = false;

    async function sendLicensePayment(admin) {
        const recipient = admin.email;
        const initial = _valorTotalLicenca(admin).toFixed(2).replace('.', ',');
        const entered = await tgPrompt('Valor a indicar no e-mail de pagamento da licença (€)', {
            titulo: 'Enviar e-mail de pagamento', valorInicial: initial
        });
        if (entered == null) return;
        const amount = Number(entered.trim().replace(',', '.'));
        if (!/^\d+(?:[,.]\d{1,2})?$/.test(entered.trim()) || !Number.isSafeInteger(Math.round(amount * 100)) || amount <= 0) {
            alert('Indica um valor positivo, com até duas casas decimais. Exemplo: 102,49.');
            return;
        }
        const reference = refPagamento(admin.id);
        const confirmed = await tgConfirm(
            `Enviar o pedido de pagamento de ${moneyFormat.format(amount)} para ${recipient}?\nReferência: ${reference}`,
            { titulo: 'Confirmar envio', textoOk: 'Enviar e-mail' }
        );
        if (!confirmed || usuarioLogado?.role !== 'superadmin') return;
        const current = byId(admin.id);
        if (!current?.licenca || current.email !== recipient) throw new Error('A ficha mudou. Confirma o destinatário antes de enviar.');
        const sent = await enviarEmailPagamento(current, packDescricao(current), amount, reference, 'pedido_pagamento_licenca');
        if (!sent?.ok) throw new Error(sent?.erro || 'O serviço de e-mail não confirmou o envio.');
        mostrarToast(`Pedido de pagamento de ${moneyFormat.format(amount)} enviado para ${recipient}.`);
    }

    async function changeLicenseAccess(admin) {
        const previous = admin.ativo;
        const active = !previous;
        const title = active ? 'Reativar licença' : 'Suspender licença';
        const confirmed = await tgConfirm(
            active ? `Reativar o acesso de ${company(admin)}? O acesso à empresa depende da validade da licença.`
                : `Suspender a licença de ${company(admin)}? O administrador e a equipa ficam sem acesso às funções que exigem uma licença ativa.`,
            { titulo: title, textoOk: title }
        );
        if (!confirmed || usuarioLogado?.role !== 'superadmin') return;
        await guardarDados(dados, { exigirServidor: true });
        if (usuarioLogado?.role !== 'superadmin' || byId(admin.id)?.ativo !== previous) return;
        const change = supa.from('administradores').update({ ativo: active }).eq('id', admin.id);
        const { data, error } = await (previous == null ? change.is('ativo', null) : change.eq('ativo', previous))
            .select('id,ativo').maybeSingle();
        if (error) throw error;
        if (!data || data.ativo !== active) throw new Error('A alteração não foi confirmada. Atualiza a ficha e tenta novamente.');
        if (usuarioLogado?.role !== 'superadmin') return;
        const current = byId(admin.id);
        if (current) current.ativo = data.ativo;
        const snapshot = _snap.administradores?.get(admin.id);
        if (snapshot) _snap.administradores.set(admin.id, JSON.stringify({ ...JSON.parse(snapshot), ativo: data.ativo }));
        void _guardarCacheLocal();
        renderizarTudo();
        refresh();
        mostrarToast(active ? 'Acesso reativado.' : 'Licença suspensa.');
    }

    async function manageLicense(action, admin) {
        if (!admin?.licenca || licenseActionPending || usuarioLogado?.role !== 'superadmin') return;
        licenseActionPending = true;
        try {
            if (action === 'license-email' && admin.email) await sendLicensePayment(admin);
            if (action === 'license-access') await changeLicenseAccess(admin);
        } catch (error) {
            alert('Não foi possível concluir a ação. ' + (error?.message || 'Tenta novamente.'));
        } finally {
            licenseActionPending = false;
        }
    }

    async function manageAccess(action, admin) {
        if (!admin?.email || !isSaved(admin) || busy) return;
        const creating = action === 'create-login';
        if (accessStatus(admin) !== (creating ? 'missing' : 'ready')) return;
        busy = true;
        refresh();
        try {
            if (!creating && !(await tgConfirm(`Enviar um link para definir a palavra-passe a ${admin.email}?`, {
                titulo: 'Enviar link de acesso', textoOk: 'Enviar link'
            }))) return;
            if (usuarioLogado?.role !== 'superadmin' || byId(admin.id)?.email !== admin.email) return;
            const result = creating
                ? await supa.functions.invoke('quick-service', { body: { acao: 'criar-login-admin', registoId: admin.id } })
                : await supa.functions.invoke('recuperar-password', { body: { email: normalizedEmail(admin.email) } });
            if (result.error) throw new Error(await _extrairErroEdgeFunction(result.error));
            if (result.data?.erro || (creating && !result.data?.ok)) {
                throw new Error(result.data?.erro || 'O servidor não confirmou a criação.');
            }
            if (creating) {
                await refreshAccess();
                mostrarToast('Login criado. Já podes pedir o envio do link de acesso.');
            } else {
                mostrarToast('Pedido de envio do link registado.');
            }
        } catch (error) {
            alert('Não foi possível concluir a ação. ' + (error?.message || 'Tenta novamente.'));
        } finally {
            busy = false;
            refresh();
        }
    }

    function chooseLayout() {
        if (usuarioLogado?.role !== 'superadmin') return;
        layout = undefined;
        refresh();
    }
    legacySwitch.addEventListener('click', chooseLayout);

    selector.addEventListener('click', event => {
        const selection = event.target.closest('[data-layout]')?.dataset.layout;
        if (usuarioLogado?.role !== 'superadmin' || !selection) return;
        layout = selection;
        if (layout === 'antigo') {
            refresh();
            renderizarTudo();
            irParaInicio();
            return;
        }
        if (!novo.firstElementChild) buildPanel();
        refresh();
        abrirSecao('superadmin');
        void refreshAccess();
        const firstControl = matchMedia('(max-width: 760px)').matches
            ? menuToggle : navigation.querySelector('[data-action="overview"]');
        firstControl.focus();
    });

    navigation.addEventListener('click', event => {
        const item = event.target.closest('[data-action]');
        if (!item || usuarioLogado?.role !== 'superadmin' || layout !== 'novo') return;
        const { action, value } = item.dataset;
        if (matchMedia('(max-width: 760px)').matches) {
            setMenuOpen(false);
            menuToggle.focus();
        }
        if (action === 'choose') { chooseLayout(); return; }
        if (action === 'logout') { void logout(); return; }
        if (action === 'section') { abrirSecao(value); return; }
        if (!section.classList.contains('active')) abrirSecao('superadmin');
        filter = '';
        limit = pageSize;
        const search = novo.querySelector('.tg-sa-search');
        if (action === 'companies') search.focus();
        else search.value = term = '';
        refresh();
    });

    novo.addEventListener('input', event => {
        if (!event.target.matches('.tg-sa-search')) return;
        term = event.target.value;
        limit = pageSize;
        refresh();
    });

    novo.addEventListener('click', event => {
        const item = event.target.closest('[data-action]');
        if (!item || usuarioLogado?.role !== 'superadmin') return;
        const { action, value } = item.dataset;
        switch (action) {
            case 'filter':
                filter = filter === value ? '' : value;
                limit = pageSize;
                break;
            case 'more': limit += pageSize; break;
            case 'open':
            case 'open-access':
                companyId = value;
                detailTab = action === 'open-access' ? 'access' : 'summary';
                refresh();
                if (matchMedia('(max-width: 860px)').matches) {
                    novo.querySelector('.tg-sa-detail').scrollIntoView({ block: 'nearest' });
                }
                return;
            case 'close': companyId = undefined; break;
            case 'tab': detailTab = value; break;
            case 'create':
                if (window.TGAdminCreate) window.TGAdminCreate.open();
                else abrirModalCriarAdmin();
                return;
            case 'demo': criarContaDemo(); return;
            case 'edit': abrirModalEditarAdmin(value); return;
            case 'license-date': {
                _editarDataVencimentoAddon(value, 'licenca');
                const form = document.getElementById('modalGenericoForm');
                const saveDate = form?.onsubmit;
                if (saveDate) form.onsubmit = async function (event) {
                    await saveDate.call(this, event);
                    refresh();
                };
                return;
            }
            case 'firetrack-reload': void window.TGFireAccess?.refresh(true); return;
            case 'firetrack-on':
            case 'firetrack-off':
                if (layout === 'novo' && value === companyId) void window.TGFireAccess?.toggle(byId(value), action === 'firetrack-on');
                return;
            case 'securetrack-reload': void window.TGSecureAccess?.refresh(true); return;
            case 'securetrack-on':
            case 'securetrack-off':
                if (layout === 'novo' && value === companyId) void window.TGSecureAccess?.toggle(byId(value), action === 'securetrack-on');
                return;
            case 'renewtrack-reload': void window.TGRenewAccess?.refresh(true); return;
            case 'renewtrack-on':
            case 'renewtrack-off':
                if (layout === 'novo' && value === companyId) void window.TGRenewAccess?.toggle(byId(value), action === 'renewtrack-on');
                return;
            case 'fixtrack-reload': void window.TGFixAccess?.refresh(true); return;
            case 'crm360-reload': void window.TGCRM360Access?.refresh(true); return;
            case 'fixtrack-on':
            case 'fixtrack-off':
                if (layout === 'novo' && value === companyId) void window.TGFixAccess?.toggle(byId(value), action === 'fixtrack-on');
                return;
            case 'crm360-on':
            case 'crm360-off':
                if (layout === 'novo' && value === companyId) void window.TGCRM360Access?.toggle(byId(value), action === 'crm360-on');
                return;

            case 'plantrack-reload': void window.TGPlanAccess?.refresh(true); return;
            case 'plantrack-on':
            case 'plantrack-off':
                if (layout === 'novo' && value === companyId) void window.TGPlanAccess?.toggle(byId(value), action === 'plantrack-on');
                return;
            case 'license-pack': abrirAlterarPackSuper(value); return;
            case 'license-email':
            case 'license-access': void manageLicense(action, byId(value)); return;
            case 'renew': renovarLicenca(value); return;
            case 'pay': void ativarLicenca(value); return;
            case 'reload': void refreshAccess(); return;
            case 'create-login':
            case 'send-access': void manageAccess(action, byId(value)); return;
        }
        refresh();
    });

    document.addEventListener('tg:firetrack-access', () => { if (layout === 'novo') refresh(); });
    document.addEventListener('tg:securetrack-access', () => { if (layout === 'novo') refresh(); });
    document.addEventListener('tg:renewtrack-access', () => { if (layout === 'novo') refresh(); });
    document.addEventListener('tg:fixtrack-access', () => { if (layout === 'novo') refresh(); });
    document.addEventListener('tg:crm360-access', () => { if (layout === 'novo') refresh(); });
    document.addEventListener('tg:plantrack-access', () => { if (layout === 'novo') refresh(); });
    document.addEventListener('tg:interface-updated', refresh);
    let wasOpen = section.classList.contains('active');
    new MutationObserver(() => {
        const isOpen = section.classList.contains('active');
        if (isOpen && !wasOpen && layout === 'novo') void refreshAccess();
        wasOpen = isOpen;
        refresh();
    }).observe(section, { attributes: true, attributeFilter: ['class'] });
    refresh();
})();
