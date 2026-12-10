(() => {
    'use strict';

    const form = document.getElementById('formCriarAdmin');
    const fields = document.getElementById('criarAdminCampos');
    if (!form || !fields) return;

    const field = id => fields.querySelector('#' + id);
    const retainedFields = {
        contratosPlano: 'admin_contratos', frotaPlano: 'admin_frota', armazemPlano: 'admin_armazem',
        crmPlano: 'admin_crm', assistPlano: 'admin_assist', erpPlano: 'admin_erp', rondasPlano: 'admin_rondas'
    };
    const numberFormat = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
    let wizard;

    function attachLabel(input) {
        const label = input.closest('.form-group')?.querySelector('label');
        if (label && !label.contains(input)) label.htmlFor = input.id;
        return input.closest('.form-group');
    }

    function buildWizard() {
        const nome = field('admin_nome');
        const email = field('admin_email');
        const senha = field('admin_senha');
        const empresa = field('admin_empresa');
        const pack = field('admin_pack');
        const scale = field('admin_pack_escalao');
        const plan = field('admin_plano');
        const distributor = field('admin_eh_distribuidor');
        const founder = field('admin_preco_fundador');
        const referral = field('admin_codigo_referencia');
        const discount = field('admin_distribuidor_desconto');

        senha.autocomplete = 'new-password';
        nome.autocomplete = 'name';
        email.autocomplete = 'email';
        empresa.autocomplete = 'organization';
        pack.removeAttribute('onchange');
        distributor.removeAttribute('onchange');
        plan.required = false;
        plan.hidden = pack.hidden = true;
        const included = Object.entries(retainedFields).map(([key, id]) => {
            const input = field(id);
            return { key, input, group: attachLabel(input) };
        });
        const accountFields = [nome, empresa, email, senha, distributor].map(attachLabel);
        const founderGroup = attachLabel(founder);
        const referralGroup = attachLabel(referral);
        const discountGroup = field('admin_desconto_bloco');
        discountGroup.querySelector('label').htmlFor = discount.id;
        discountGroup.style.removeProperty('display');
        scale.removeAttribute('style');

        fields.innerHTML = `
            <ol class="tg-ac-progress" aria-label="Etapas">
                <li>Dados da conta</li><li>Pack e opções</li><li>Rever</li>
            </ol>
            <section data-step="0" aria-label="Dados da conta"><div class="tg-ac-grid"></div></section>
            <section data-step="1" aria-label="Pack e opções" hidden>
                <div class="tg-ac-pack">
                    <div class="tg-ac-packs" role="group" aria-label="Escolher pack">
                        ${Object.entries(PACKS).map(([key, value]) => `<button type="button" data-pack="${key}" aria-pressed="false">${escapeHtmlSimples(value.nome)}</button>`).join('')}
                    </div>
                    <p class="tg-ac-error" role="status" hidden>Escolhe um pack para continuar.</p>
                    <div class="tg-ac-grid tg-ac-capacity">
                        <div class="form-group">
                            <label for="tg-ac-period">Período do pack</label>
                            <select id="tg-ac-period">
                                <option value="mensal">Mensal</option>
                                <option value="anual">Anual</option>
                                <option value="demo">Teste de 1 dia</option>
                                <option value="demo_10">Teste de 10 dias</option>
                                <option value="demo_30">Teste de 14 dias</option>
                            </select>
                        </div>
                        <div class="form-group tg-ac-scale"><label for="admin_pack_escalao">Capacidade da equipa</label></div>
                    </div>
                    <div class="tg-ac-pack-details" aria-live="polite"></div>
                    <details class="tg-ac-extras">
                        <summary>Módulos adicionais</summary>
                        <p class="help-text tg-ac-demo-note" hidden>Durante o teste, os módulos adicionais sem seleção acompanham a validade da conta.</p>
                        <div class="tg-ac-grid"></div>
                    </details>
                </div>
                <div class="tg-ac-commercial"></div>
            </section>
            <section data-step="2" aria-label="Rever administrador" hidden>
                <dl class="tg-ac-review">
                    <dt>Administrador</dt><dd data-review="name"></dd>
                    <dt>E-mail</dt><dd data-review="email"></dd>
                    <dt>Empresa</dt><dd data-review="company"></dd>
                    <dt>Configuração</dt><dd data-review="configuration"></dd>
                    <dt>Módulos adicionais</dt><dd data-review="extras"></dd>
                </dl>
            </section>`;
        fields.append(plan, pack);
        fields.querySelector('[data-step="0"] .tg-ac-grid').append(...accountFields);
        fields.querySelector('.tg-ac-scale').append(scale);
        fields.querySelector('.tg-ac-extras .tg-ac-grid').append(...included.map(item => item.group));
        fields.querySelector('.tg-ac-commercial').append(founderGroup, referralGroup, discountGroup);

        const actions = form.querySelector('.modal-actions');
        const confirm = actions.querySelector('[type="submit"]');
        let back = actions.querySelector('.tg-ac-back');
        let next = actions.querySelector('.tg-ac-next');
        if (!back || !next) {
            back = document.createElement('button');
            back.type = 'button';
            back.className = 'btn btn-outline tg-ac-back';
            back.textContent = 'Voltar';
            back.addEventListener('click', () => wizard?.goBack());
            next = document.createElement('button');
            next.type = 'button';
            next.className = 'btn btn-super tg-ac-next';
            next.textContent = 'Continuar';
            next.addEventListener('click', () => wizard?.advance());
            confirm.before(back, next);
        }
        let step = 0;
        let saving = false;
        const period = field('tg-ac-period');
        const picker = fields.querySelector('.tg-ac-pack');
        const error = fields.querySelector('.tg-ac-error');
        const packDetails = fields.querySelector('.tg-ac-pack-details');
        const panes = [...fields.querySelectorAll('[data-step]')];
        const steps = [...fields.querySelectorAll('.tg-ac-progress li')];

        function currentPlan() {
            if (distributor.checked) return 'distribuidor';
            if (ehPlanoDemo(period.value)) return period.value;
            return (period.value === 'anual' ? '365_' : '30_') + (scale.value === '50+' ? '100' : scale.value);
        }

        function refreshPack() {
            const definition = PACKS[pack.value];
            const planKey = currentPlan();
            const demo = ehPlanoDemo(planKey);
            const base = PLANOS[planKey];
            plan.value = distributor.checked || !definition ? '' : planKey;
            picker.hidden = distributor.checked;
            founderGroup.hidden = distributor.checked;
            discountGroup.hidden = !distributor.checked;
            scale.disabled = demo;
            fields.querySelector('.tg-ac-scale').hidden = demo;
            fields.querySelector('.tg-ac-demo-note').hidden = !demo;

            for (const item of included) {
                item.group.hidden = definition?.planos.includes(item.key) || false;
            }
            const extras = fields.querySelector('.tg-ac-extras');
            extras.hidden = included.every(item => item.group.hidden);
            for (const button of picker.querySelectorAll('[data-pack]')) {
                button.setAttribute('aria-pressed', String(button.dataset.pack === pack.value));
            }
            if (definition) error.hidden = true;
            if (!definition || !base) {
                packDetails.textContent = '';
                return;
            }
            const estimated = { packAtual: pack.value, packEscalao: scale.value, precoFundador: founder.checked,
                licenca: { plano: planKey, dias: base.dias, maxFuncionarios: base.funcionarios } };
            const price = demo ? 'Grátis' : numberFormat.format(valorBaseCobradoDe(estimated));
            const modules = definition.planos.map(key => PACK_MODULO_NOME[key]).filter(Boolean);
            const duration = base.dias === 1 ? '1 dia' : base.dias + ' dias';
            packDetails.textContent = `${definition.nome} · ${duration} · até ${base.funcionarios} funcionários · ${price}${demo ? '' : ' de base'}.` +
                (modules.length ? ' Inclui ' + modules.join(', ') + '.' : '');
        }

        function showStep(value, focus = true) {
            step = value;
            panes.forEach((pane, index) => { pane.hidden = index !== step; });
            steps.forEach((item, index) => {
                if (index === step) item.setAttribute('aria-current', 'step');
                else item.removeAttribute('aria-current');
            });
            back.hidden = step === 0;
            next.hidden = step === 2;
            confirm.hidden = step !== 2;
            if (step === 2) {
                const values = {
                    name: nome.value.trim(), email: email.value.trim(), company: empresa.value.trim() || '—',
                    configuration: distributor.checked
                        ? 'Distribuidor · desconto de ' + (discount.value || '0') + '%'
                        : packDetails.textContent,
                    extras: distributor.checked ? '—' :
                        included.filter(item => !item.group.hidden && item.input.value)
                            .map(item => item.input.selectedOptions[0].textContent).join('; ') || '—'
                };
                for (const [key, value] of Object.entries(values)) {
                    fields.querySelector('[data-review="' + key + '"]').textContent = value;
                }
            }
            if (focus) {
                const first = [...panes[step].querySelectorAll('input, [data-pack]')]
                    .find(item => !item.closest('[hidden]'));
                (step === 2 ? confirm : first)?.focus();
            }
        }

        function validateStep(index) {
            for (const input of panes[index].querySelectorAll('input, select')) {
                if (input.closest('[hidden]') && input.closest('[hidden]') !== panes[index]) continue;
                if (!input.checkValidity() || (input.required && !input.value.trim())) {
                    showStep(index, false);
                    if (input.validity.valid) input.setCustomValidity('Preenche este campo.');
                    input.reportValidity();
                    return false;
                }
            }
            if (index === 1 && !distributor.checked && (!PACKS[pack.value] || !plan.value)) {
                showStep(1);
                error.hidden = false;
                return false;
            }
            return true;
        }

        picker.addEventListener('click', event => {
            const selected = event.target.closest('[data-pack]');
            if (!selected) return;
            pack.value = selected.dataset.pack;
            refreshPack();
        });
        fields.onchange = refreshPack;
        fields.oninput = event => {
            if (typeof event.target.setCustomValidity === 'function') event.target.setCustomValidity('');
        };
        form.noValidate = true;
        form.classList.add('tg-ac-form');
        refreshPack();
        showStep(0);

        return {
            get busy() { return saving; },
            goBack() { if (!saving && step > 0) showStep(step - 1); },
            advance() {
                if (step < 2 && validateStep(step)) showStep(step + 1);
            },
            async submit(event) {
                if (saving) return;
                if (step < 2) { this.advance(); return; }
                refreshPack();
                if (!validateStep(0) || !validateStep(1)) return;
                const savedPack = pack.value;
                const savedScale = scale.value;
                const savedFounder = founder.checked;
                const changed = included.filter(item => distributor.checked || item.group.hidden)
                    .map(item => [item.input, item.input.value]);
                for (const [input] of changed) input.value = '';
                if (distributor.checked) {
                    pack.value = '';
                    founder.checked = false;
                } else if (ehPlanoDemo(plan.value)) {
                    scale.value = '5';
                }
                saving = true;
                confirm.disabled = back.disabled = true;
                try {
                    await salvarAdmin(event);
                } catch (error) {
                    console.error('Criação de administrador:', error);
                    alert('Não foi possível concluir a criação. Verifica a ficha antes de tentar novamente.');
                } finally {
                    saving = false;
                    confirm.disabled = back.disabled = false;
                    pack.value = savedPack;
                    scale.value = savedScale;
                    founder.checked = savedFounder;
                    for (const [input, value] of changed) input.value = value;
                }
            }
        };
    }

    form.addEventListener('submit', event => {
        if (!wizard) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        void wizard.submit(event);
    }, true);

    window.TGAdminCreate = {
        open() {
            if (usuarioLogado?.role !== 'superadmin' || wizard?.busy) return;
            abrirModalCriarAdmin();
            wizard = buildWizard();
        }
    };
})();
