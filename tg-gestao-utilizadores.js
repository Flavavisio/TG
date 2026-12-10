(() => {
    'use strict';

    const nav = document.getElementById('tgSidebarNav');
    if (!nav) return;

    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = 'tg-nav-item tg-gu-entry';
    entry.innerHTML = '<i class="fas fa-user-lock" aria-hidden="true"></i><span>Gerir utilizadores</span>';

    const overlay = document.createElement('div');
    overlay.id = 'tg-gestao-utilizadores';
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
        <div class="modal tg-gu-modal" role="dialog" aria-modal="true" aria-labelledby="tg-gu-title">
            <div class="tg-gu-heading">
                <h3 id="tg-gu-title">Gerir utilizadores</h3>
                <button type="button" class="close-modal" aria-label="Fechar">×</button>
            </div>
            <form class="tg-gu-search">
                <div class="form-group">
                    <label for="tg-gu-email">E-mail do utilizador da equipa</label>
                    <input id="tg-gu-email" type="email" autocomplete="off" maxlength="254" required>
                </div>
                <button class="btn btn-primary" type="submit">Procurar</button>
            </form>
            <p class="tg-gu-status" role="status"></p>
            <div class="tg-gu-result" hidden>
                <p><strong class="tg-gu-name"></strong><br><span class="tg-gu-account"></span></p>
                <div class="tg-gu-actions">
                    <button class="btn btn-outline tg-gu-resend" type="button">Reenviar ativação</button>
                    <button class="btn btn-danger tg-gu-delete" type="button">Eliminar utilizador</button>
                </div>
                <form class="tg-gu-confirm" hidden>
                    <p>Esta ação é definitiva. Apaga o login, a ficha e os registos individuais, incluindo picagens e pedidos. Os documentos partilhados da empresa são conservados.</p>
                    <div class="form-group">
                        <label for="tg-gu-confirm-email">Escreve o e-mail exato para confirmar</label>
                        <input id="tg-gu-confirm-email" type="email" autocomplete="off" required maxlength="254">
                    </div>
                    <div class="tg-gu-actions">
                        <button class="btn btn-outline tg-gu-cancel" type="button">Cancelar eliminação</button>
                        <button class="btn btn-danger" type="submit">Eliminar definitivamente</button>
                    </div>
                </form>
            </div>
        </div>`;
    document.body.appendChild(overlay);

    const email = overlay.querySelector('#tg-gu-email');
    const confirmationEmail = overlay.querySelector('#tg-gu-confirm-email');
    const search = overlay.querySelector('.tg-gu-search');
    const confirmation = overlay.querySelector('.tg-gu-confirm');
    const status = overlay.querySelector('.tg-gu-status');
    const result = overlay.querySelector('.tg-gu-result');
    const resend = overlay.querySelector('.tg-gu-resend');
    const remove = overlay.querySelector('.tg-gu-delete');
    const normalize = value => value.trim().toLowerCase();
    let account = null;
    let busy = false;
    let request = 0;

    function clearAccount() {
        account = null;
        result.hidden = true;
        confirmation.hidden = true;
        confirmationEmail.value = '';
        overlay.querySelector('.tg-gu-name').textContent = '';
        overlay.querySelector('.tg-gu-account').textContent = '';
    }

    function close() {
        request++;
        overlay.classList.remove('open');
        email.value = status.textContent = '';
        clearAccount();
    }

    function refreshMenu() {
        if (usuarioLogado?.role === 'admin') {
            if (!nav.contains(entry)) nav.appendChild(entry);
        } else {
            entry.remove();
            if (overlay.classList.contains('open')) close();
        }
    }

    async function run(pending, action) {
        if (busy || usuarioLogado?.role !== 'admin') return;
        const current = ++request;
        const adminId = usuarioLogado.id;
        const stillOpen = () => current === request && usuarioLogado?.role === 'admin' && usuarioLogado.id === adminId;
        busy = true;
        overlay.setAttribute('aria-busy', 'true');
        status.textContent = pending;
        for (const control of overlay.querySelectorAll('form button, .tg-gu-actions button, input')) control.disabled = true;
        try {
            await action(stillOpen, adminId);
        } catch (error) {
            if (stillOpen()) status.textContent = error?.message || 'Não foi possível concluir a operação.';
        } finally {
            busy = false;
            overlay.removeAttribute('aria-busy');
            for (const control of overlay.querySelectorAll('form button, .tg-gu-actions button, input')) control.disabled = false;
            resend.disabled = !account?.reenviavel;
            remove.disabled = !account?.eliminavel;
        }
    }

    async function invoke(acao, value, id = null, confirm = null) {
        const { data, error } = await supa.rpc('tg_gerir_utilizador_equipa', {
            p_acao: acao, p_email: value, p_registo_id: id, p_confirmacao: confirm
        });
        if (error) throw error;
        return data;
    }

    entry.addEventListener('click', () => {
        if (usuarioLogado?.role !== 'admin') return;
        close();
        _fecharSidebarMobile();
        overlay.classList.add('open');
        email.focus();
    });
    overlay.querySelector('.close-modal').addEventListener('click', close);
    email.addEventListener('input', () => {
        clearAccount();
        status.textContent = '';
    });

    search.addEventListener('submit', event => {
        event.preventDefault();
        clearAccount();
        void run('A procurar…', async stillOpen => {
            const found = await invoke('procurar', normalize(email.value));
            if (!stillOpen()) return;
            if (!found?.encontrado) {
                status.textContent = 'Nenhum utilizador da equipa encontrado com este e-mail.';
                return;
            }
            account = found;
            overlay.querySelector('.tg-gu-name').textContent = found.nome;
            overlay.querySelector('.tg-gu-account').textContent = found.email;
            result.hidden = false;
            status.textContent = !found.eliminavel ? 'A ligação entre o login e a empresa precisa de ser verificada pelo suporte.'
                : found.reenviavel ? 'Ativação pendente.' : found.login ? 'Login registado.' : 'Ficha sem login associado.';
        });
    });

    resend.addEventListener('click', () => {
        if (!account?.reenviavel) return;
        const target = account;
        void run('A enviar o e-mail de ativação…', async (stillOpen, adminId) => {
            // Evita que uma gravação pendente repita o token anterior.
            await guardarDados(dados, { exigirServidor: true });
            if (!stillOpen()) return;
            const invite = await invoke('reenviar', target.email, target.id);
            if (!invite?.token) throw new Error('A conta já não está disponível. Pesquisa novamente.');
            try {
                const link = new URL('https://totalgest.pt/confirmar-conta.html');
                link.searchParams.set('token', invite.token);
                const sent = await _enviarEmailServidor('boas_vindas_equipa', {
                    to_email: invite.email, to_name: invite.nome, link_confirmacao: link.href
                });
                if (!sent?.ok) throw new Error('Não foi possível reenviar o e-mail.');
                if (stillOpen()) status.textContent = 'E-mail de ativação reenviado.';
            } finally {
                if (usuarioLogado?.id === adminId) {
                    try {
                        await carregarDados(adminId, false);
                        renderizarTudo();
                    } catch (error) {
                        console.warn('Atualizar a lista de utilizadores:', error);
                    }
                }
            }
        });
    });

    remove.addEventListener('click', () => {
        if (!account?.eliminavel) return;
        confirmation.hidden = false;
        confirmationEmail.focus();
    });
    overlay.querySelector('.tg-gu-cancel').addEventListener('click', () => {
        confirmation.hidden = true;
        confirmationEmail.value = '';
        remove.focus();
    });
    confirmation.addEventListener('submit', event => {
        event.preventDefault();
        if (!account?.eliminavel) return;
        const target = account;
        const typed = normalize(confirmationEmail.value);
        if (typed !== target.email) {
            status.textContent = 'O e-mail de confirmação não coincide.';
            confirmationEmail.focus();
            return;
        }
        void run('A eliminar o utilizador…', async (stillOpen, adminId) => {
            await guardarDados(dados, { exigirServidor: true });
            if (!stillOpen()) return;
            const deleted = await invoke('eliminar', target.email, target.id, typed);
            if (!deleted?.ok) throw new Error('A conta já não está disponível. Pesquisa novamente.');
            if (stillOpen()) {
                clearAccount();
                status.textContent = 'Utilizador eliminado. Já podes voltar a usar este e-mail.';
            }
            if (usuarioLogado?.id === adminId) {
                try {
                    await carregarDados(adminId, false);
                    renderizarTudo();
                } catch {
                    if (stillOpen()) status.textContent = 'Utilizador eliminado. Atualiza a página para recarregar a lista.';
                }
            }
        });
    });

    document.addEventListener('tg:interface-updated', refreshMenu);
    refreshMenu();
})();
