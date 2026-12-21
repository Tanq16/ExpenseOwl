const authUI = {
    loginNotice: '',
    access: [{ value: 'write', label: 'Can edit', icon: 'pencil' }, { value: 'read', label: 'View only', icon: 'eye' }],

    settingRow(label, hint, control) {
        return `<div class="flex items-center justify-between gap-6 rounded-2xl px-3 py-2.5"><div class="min-w-0"><p class="text-sm text-text">${label}</p><p class="text-xs text-overlay1">${hint}</p></div><div class="shrink-0">${control}</div></div>`;
    },

    appearanceRows() {
        return `${authUI.settingRow('Light Mode', 'Switch between Catppuccin Mocha and Light', ui.toggle({ name: 'light-mode', label: 'Light Mode', checked: ui.theme.light() }))}
            ${authUI.settingRow('Custom cursor and caret', 'Turn off to use the system cursor and caret', ui.toggle({ name: 'drawn-pointer', label: 'Custom cursor and caret', checked: ui.cursor.drawn }))}`;
    },

    applyAppearance(name, value) {
        if (name === 'light-mode') ui.theme.set(value);
        else if (name === 'drawn-pointer') ui.cursor.set(value);
    },

    userTone(name) {
        const tones = ['mauve', 'sapphire', 'teal', 'peach', 'pink', 'lavender', 'sky', 'flamingo', 'green', 'yellow'];
        let h = 0;
        const s = String(name || '');
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return tones[h % tones.length];
    },

    card(title, body) {
        return `<div data-scroll="lane" class="-mr-3.5 grid h-full overflow-y-auto">
            <section class="${ui.cls.panel} m-auto flex w-full max-w-sm flex-col gap-5 p-6 sm:p-8">
                <div class="flex items-center gap-3"><img src="/static/icons/logo.svg" alt="" draggable="false" class="size-11"><span class="font-display text-xl font-medium text-text">ExpenseOwl</span></div>
                ${title ? `<h1 class="font-display text-2xl text-text">${ui.esc(title)}</h1>` : ''}
                ${body}
            </section>
        </div>`;
    },

    secretWell(rawValue, displayValue = rawValue) {
        return `<div class="${ui.cls.well} flex items-center gap-2 p-1 pl-4">
            <code class="min-w-0 flex-1 font-mono text-sm break-all text-text select-all">${ui.esc(displayValue)}</code>
            ${ui.iconButton('copy', { tip: 'Copy', size: 'sm', attrs: `data-copy-secret="${ui.esc(rawValue)}"` })}
        </div>`;
    },

    openSecretModal({ title, icon = 'key-round', subtitle = '', value, bannerBody = 'Copy it now. It won\'t be shown again.' }) {
        const m = ui.modal.open({
            title,
            icon,
            subtitle: ui.esc(subtitle),
            size: 'sm',
            dismissible: false,
            body: `<div class="flex flex-col gap-4 pt-1">
                ${ui.banner({ tone: 'peach', icon: 'triangle-alert', body: ui.esc(bannerBody) })}
                ${authUI.secretWell(value)}
            </div>`,
            footer: ui.button('Done', { variant: 'primary', attrs: 'data-close' }),
        });
        m.el.addEventListener('click', (e) => {
            const copyBtn = e.target.closest('[data-copy-secret]');
            if (copyBtn) {
                ui.copy(copyBtn.dataset.copySecret, copyBtn);
                return;
            }
            if (e.target.closest('[data-close]')) m.close();
        });
    },

    setSubmitBusy(btn, busy, idleLabel, busyLabel) {
        if (!btn) return;
        btn.disabled = busy;
        btn.innerHTML = busy
            ? `${ui.spinner('size-4')}<span>${ui.esc(busyLabel)}</span>`
            : `<span>${ui.esc(idleLabel)}</span>`;
        ui.icons(btn);
        ui.cursor.busy(busy);
    },

    eventTone(name) {
        if (name.includes('failure') || name.includes('locked') || name.includes('deleted') || name.includes('revoked')) return 'red';
        if (name.includes('success') || name.includes('completed') || name.includes('enrolled') || name.includes('created')) return 'green';
        return 'blue';
    },

    fmtExpiry(expires) {
        if (!expires) return { text: 'Never expires', tone: 'neutral' };
        const d = new Date(expires);
        if (d.getTime() <= Date.now()) return { text: 'Expired', tone: 'red' };
        return { text: `Expires ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`, tone: 'blue' };
    },

    tokenChips(t) {
        const exp = authUI.fmtExpiry(t.expires);
        return `${ui.chip(t.prefix, { mono: true })}${ui.chip(exp.text, { tone: exp.tone })}${t.scope === 'read' ? ui.chip('Read only', { icon: 'eye' }) : ''}`;
    },

    renderPasswordPanel() {
        return `<section class="${ui.cls.panel} flex flex-col gap-4 p-5">
            <h2 class="font-display text-[16px] font-medium text-text">Password</h2>
            <form data-pw-form novalidate class="flex flex-col gap-3">
                ${ui.field('Current password', ui.input({ name: 'pw-current', type: 'password', autocomplete: 'current-password' }))}
                ${ui.field('New password', ui.input({ name: 'pw-new', type: 'password', autocomplete: 'new-password' }), { hint: 'At least 12 characters. Changing it signs out your other devices.' })}
                ${ui.field('Confirm new password', ui.input({ name: 'pw-confirm', type: 'password', autocomplete: 'new-password' }))}
                <div class="pt-1">${ui.button('Update password', { variant: 'primary', type: 'submit', attrs: 'data-pw-submit' })}</div>
            </form>
        </section>`;
    },

    mountPasswordPanel(root) {
        const form = root.querySelector('[data-pw-form]');
        if (!form) return;
        form.addEventListener('input', (e) => {
            if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target);
        });
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const curEl = form.querySelector('[data-name="pw-current"]');
            const newEl = form.querySelector('[data-name="pw-new"]');
            const confEl = form.querySelector('[data-name="pw-confirm"]');
            const btn = form.querySelector('[data-pw-submit]');
            ui.invalid(curEl);
            ui.invalid(newEl);
            ui.invalid(confEl);
            if (!curEl.value) return ui.invalid(curEl, 'Enter your current password');
            if ([...newEl.value].length < 12) return ui.invalid(newEl, 'Password must be at least 12 characters');
            if (newEl.value !== confEl.value) return ui.invalid(confEl, 'Passwords do not match');

            authUI.setSubmitBusy(btn, true, 'Update password', 'Updating');
            try {
                await api.post('/api/auth/password', { current: curEl.value, password: newEl.value });
                curEl.value = '';
                newEl.value = '';
                confEl.value = '';
                ui.toast('Password updated; other sessions signed out', { kind: 'success' });
            } catch (err) {
                if (err.status === 403) ui.invalid(curEl, err.message);
                else ui.invalid(newEl, err.message);
            } finally {
                authUI.setSubmitBusy(btn, false, 'Update password', 'Updating');
            }
        });
    },

    renderMFAPanel(me) {
        const on = Boolean(me?.mfaEnabled);
        return `<section class="${ui.cls.panel} flex flex-col gap-4 p-5">
            <header class="flex items-center justify-between gap-2">
                <h2 class="font-display text-[16px] font-medium text-text">Two-factor authentication</h2>
                ${ui.status(on ? 'On' : 'Off', on ? 'green' : 'neutral')}
            </header>
            <footer class="flex">
                ${on
                    ? ui.button('Remove two-factor', { icon: 'shield-off', variant: 'danger', attrs: 'data-mfa-remove' })
                    : ui.button('Set up two-factor', { icon: 'shield-check', variant: 'primary', attrs: 'data-mfa-setup' })}
            </footer>
        </section>`;
    },

    mountMFAPanel(root, onChanged) {
        const setupBtn = root.querySelector('[data-mfa-setup]');
        if (setupBtn) {
            setupBtn.addEventListener('click', async () => {
                ui.cursor.busy(true);
                let data;
                try {
                    data = await api.post('/api/auth/mfa', {});
                } catch (err) {
                    ui.toast(err.message, { kind: 'error' });
                    return;
                } finally {
                    ui.cursor.busy(false);
                }
                const grouped = data.secret.match(/.{1,4}/g).join(' ');
                const m = ui.modal.open({
                    title: 'Set up two-factor',
                    icon: 'shield-check',
                    size: 'sm',
                    body: `<form id="mfa-enroll-form" novalidate class="flex flex-col items-center gap-4 pt-1">
                        <p class="w-full text-sm text-subtext0">Scan the QR code with your authenticator app, or copy the setup key below.</p>
                        <div data-qr class="light size-52 shrink-0 rounded-3xl bg-crust p-1 text-text"></div>
                        <div class="w-full">${authUI.secretWell(data.secret, grouped)}</div>
                        <div class="w-full">${ui.field('Verification code', ui.input({ name: 'mfa-code', mono: true, autocomplete: 'one-time-code', placeholder: '000000', attrs: 'inputmode="numeric" maxlength="6" autofocus' }))}</div>
                    </form>`,
                    footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button('Enable', { variant: 'primary', type: 'submit', attrs: 'form="mfa-enroll-form" data-mfa-confirm' })}`,
                });
                ui.qr.render(m.el.querySelector('[data-qr]'), data.uri);
                m.el.addEventListener('click', (e) => {
                    const copyBtn = e.target.closest('[data-copy-secret]');
                    if (copyBtn) { ui.copy(copyBtn.dataset.copySecret, copyBtn); return; }
                    if (e.target.closest('[data-close]')) m.close();
                });
                m.el.addEventListener('input', (e) => {
                    if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target);
                });
                m.el.querySelector('#mfa-enroll-form').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const codeEl = e.target.querySelector('[data-name="mfa-code"]');
                    const btn = m.el.querySelector('[data-mfa-confirm]');
                    const code = codeEl.value.trim();
                    if (!/^\d{6}$/.test(code)) return ui.invalid(codeEl, 'Enter the 6-digit code');
                    authUI.setSubmitBusy(btn, true, 'Enable', 'Verifying');
                    try {
                        await api.put('/api/auth/mfa', { secret: data.secret, code });
                        state.me.mfaEnabled = true;
                        m.close();
                        ui.toast('Two-factor authentication enabled', { kind: 'success', icon: 'shield-check' });
                        onChanged();
                    } catch (err) {
                        ui.invalid(codeEl, err.message);
                    } finally {
                        authUI.setSubmitBusy(btn, false, 'Enable', 'Verifying');
                    }
                });
            });
        }

        const removeBtn = root.querySelector('[data-mfa-remove]');
        if (removeBtn) {
            removeBtn.addEventListener('click', () => {
                const m = ui.modal.open({
                    title: 'Remove two-factor',
                    icon: 'shield-off',
                    tone: 'red',
                    size: 'sm',
                    body: `<form id="mfa-remove-form" novalidate class="flex flex-col gap-3 pt-1">
                        <p class="text-sm text-subtext0">Enter your current password to turn off two-factor authentication.</p>
                        ${ui.field('Current password', ui.input({ name: 'mfa-pw', type: 'password', autocomplete: 'current-password', attrs: 'autofocus' }))}
                    </form>`,
                    footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button('Remove', { variant: 'danger', type: 'submit', attrs: 'form="mfa-remove-form" data-mfa-del-btn' })}`,
                });
                m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) m.close(); });
                m.el.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target); });
                m.el.querySelector('#mfa-remove-form').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const pwEl = e.target.querySelector('[data-name="mfa-pw"]');
                    const btn = m.el.querySelector('[data-mfa-del-btn]');
                    if (!pwEl.value) return ui.invalid(pwEl, 'Enter your password');
                    authUI.setSubmitBusy(btn, true, 'Remove', 'Removing');
                    try {
                        await api.req('/api/auth/mfa', {
                            method: 'DELETE',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ password: pwEl.value }),
                        });
                        state.me.mfaEnabled = false;
                        m.close();
                        ui.toast('Two-factor authentication removed', { icon: 'shield-off' });
                        onChanged();
                    } catch (err) {
                        ui.invalid(pwEl, err.message);
                    } finally {
                        authUI.setSubmitBusy(btn, false, 'Remove', 'Removing');
                    }
                });
            });
        }
    },

    renderTokensPanel() {
        return `<section class="${ui.cls.panel} flex flex-col gap-4 p-5">
            <header class="flex items-center justify-between gap-2">
                <h2 class="font-display text-[16px] font-medium text-text">Agent tokens</h2>
                ${ui.button('New token', { icon: 'plus', size: 'sm', variant: 'primary', attrs: 'data-tok-new' })}
            </header>
            <ul data-tok-list class="flex flex-col gap-1"></ul>
        </section>`;
    },

    async mountTokensPanel(root) {
        const listHost = root.querySelector('[data-tok-list]');
        if (!listHost) return;
        const draw = async () => {
            const tokens = await api.get('/api/auth/tokens');
            if (!tokens.length) {
                listHost.innerHTML = `<li>${ui.empty({ icon: 'key-round', title: 'No agent tokens', hint: 'Create a bearer token for scripts or agents acting on your ledgers.', fill: false })}</li>`;
                ui.icons(listHost);
                return;
            }
            listHost.innerHTML = tokens.map((t) => {
                return `<li class="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-surface0/50">
                    <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="${ui.cls.rowText} text-sm font-medium text-text">${ui.esc(t.name)}</span>
                            ${authUI.tokenChips(t)}
                        </div>
                        <p class="mt-0.5 text-xs text-overlay1">Created ${fmtLocalDate(t.created)}</p>
                    </div>
                    ${ui.iconButton('trash-2', { tip: 'Revoke', size: 'sm', variant: 'danger', attrs: `data-tok-del="${ui.esc(t.id)}" data-tok-name="${ui.esc(t.name)}"` })}
                </li>`;
            }).join('');
            ui.icons(listHost);
        };

        root.querySelector('[data-tok-new]')?.addEventListener('click', () => {
            let days = '0';
            let scope = 'all';
            const m = ui.modal.open({
                title: 'New agent token',
                icon: 'key-round',
                size: 'sm',
                body: `<form id="tok-form" novalidate class="flex flex-col gap-4 pt-1">
                    ${ui.field('Name', ui.input({ name: 'tok-name', placeholder: 'Receipt importer, Monthly script...', attrs: 'autofocus' }))}
                    ${ui.field('Expiry', ui.segmented({ name: 'tok-days', value: '0', full: true, options: [
                        { value: '0', label: 'Never' },
                        { value: '30', label: '30 days' },
                        { value: '90', label: '90 days' },
                    ] }), { group: true })}
                    ${ui.field('Access', ui.segmented({ name: 'tok-scope', value: 'all', full: true, options: [
                        { value: 'all', label: 'Read and write', icon: 'pencil' },
                        { value: 'read', label: 'Read only', icon: 'eye' },
                    ] }), { group: true })}
                </form>`,
                footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button('Create', { variant: 'primary', type: 'submit', attrs: 'form="tok-form" data-tok-submit' })}`,
            });
            m.el.addEventListener('ui-change', (e) => {
                if (e.detail.name === 'tok-days') days = e.detail.value;
                else if (e.detail.name === 'tok-scope') scope = e.detail.value;
            });
            m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) m.close(); });
            m.el.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target); });
            m.el.querySelector('#tok-form').addEventListener('submit', async (e) => {
                e.preventDefault();
                const nameEl = e.target.querySelector('[data-name="tok-name"]');
                const btn = m.el.querySelector('[data-tok-submit]');
                const name = nameEl.value.trim();
                if (!name) return ui.invalid(nameEl, 'Name the token');
                authUI.setSubmitBusy(btn, true, 'Create', 'Creating');
                try {
                    const created = await api.post('/api/auth/tokens', { name, days: Number(days), scope });
                    m.close();
                    await draw();
                    authUI.openSecretModal({
                        title: 'Agent token created',
                        subtitle: created.name,
                        value: created.token,
                    });
                } catch (err) {
                    ui.invalid(nameEl, err.message);
                } finally {
                    authUI.setSubmitBusy(btn, false, 'Create', 'Creating');
                }
            });
        });

        listHost.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-tok-del]');
            if (!btn) return;
            const { ok } = await ui.confirm({
                title: `Revoke ${btn.dataset.tokName}?`,
                message: 'Any script or agent using this token will lose access immediately.',
                confirmLabel: 'Revoke',
                danger: true,
                icon: 'trash-2',
            });
            if (!ok) return;
            await api.del(`/api/auth/tokens/${btn.dataset.tokDel}`);
            ui.toast('Token revoked', { icon: 'trash-2' });
            draw();
        });

        await draw();
    },

    pages: {
        setup: {
            bare: true,
            render() {
                return authUI.card('Create the admin account', `
                    <form id="setup-form" novalidate class="flex flex-col gap-4">
                        ${ui.field('Setup token', ui.input({ name: 'setup-token', mono: true, placeholder: 'From the server log', attrs: 'autofocus' }))}
                        ${ui.field('Username', ui.input({ name: 'setup-user', mono: true, autocomplete: 'username', placeholder: 'owner' }), { hint: 'The admin manages users and settings and has no data of its own.' })}
                        ${ui.field('Password', ui.input({ name: 'setup-pw', type: 'password', autocomplete: 'new-password' }), { hint: 'At least 12 characters' })}
                        ${ui.field('Confirm password', ui.input({ name: 'setup-pw2', type: 'password', autocomplete: 'new-password' }))}
                        <div class="pt-1">${ui.button('Create admin', { variant: 'primary', type: 'submit', attrs: 'data-setup-submit' }).replace('class="inline-flex', 'class="w-full inline-flex')}</div>
                    </form>`);
            },
            mount(el) {
                const form = el.querySelector('#setup-form');
                form.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target); });
                form.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const tokEl = form.querySelector('[data-name="setup-token"]');
                    const userEl = form.querySelector('[data-name="setup-user"]');
                    const pwEl = form.querySelector('[data-name="setup-pw"]');
                    const pw2El = form.querySelector('[data-name="setup-pw2"]');
                    const btn = form.querySelector('[data-setup-submit]');
                    [tokEl, userEl, pwEl, pw2El].forEach((i) => ui.invalid(i));
                    if (!tokEl.value.trim()) return ui.invalid(tokEl, 'Enter the setup token from the server log');
                    if (!userEl.value.trim()) return ui.invalid(userEl, 'Choose a username');
                    if ([...pwEl.value].length < 12) return ui.invalid(pwEl, 'Password must be at least 12 characters');
                    if (pwEl.value !== pw2El.value) return ui.invalid(pw2El, 'Passwords do not match');

                    authUI.setSubmitBusy(btn, true, 'Create admin', 'Creating');
                    try {
                        await api.post('/api/auth/setup', { token: tokEl.value.trim(), username: userEl.value.trim(), password: pwEl.value });
                        await app.afterAuth();
                    } catch (err) {
                        if (err.message.toLowerCase().includes('token') || err.status === 403) ui.invalid(tokEl, err.message);
                        else if (err.message.toLowerCase().includes('user')) ui.invalid(userEl, err.message);
                        else ui.invalid(pwEl, err.message);
                    } finally {
                        authUI.setSubmitBusy(btn, false, 'Create admin', 'Creating');
                    }
                });
            },
        },

        login: {
            bare: true,
            render() {
                return authUI.card('', `
                    <div data-locked-banner class="hidden"></div>
                    <form id="login-form" novalidate class="flex flex-col gap-4">
                        ${ui.field('Username', ui.input({ name: 'login-user', mono: true, autocomplete: 'username', attrs: 'autofocus' }))}
                        ${ui.field('Password', ui.input({ name: 'login-pw', type: 'password', autocomplete: 'current-password' }))}
                        <div class="pt-1">${ui.button('Sign in', { variant: 'primary', type: 'submit', attrs: 'data-login-submit' }).replace('class="inline-flex', 'class="w-full inline-flex')}</div>
                    </form>`);
            },
            mount(el) {
                const form = el.querySelector('#login-form');
                const userEl = form.querySelector('[data-name="login-user"]');
                const pwEl = form.querySelector('[data-name="login-pw"]');
                const btn = form.querySelector('[data-login-submit]');
                const lockedHost = el.querySelector('[data-locked-banner]');
                if (authUI.loginNotice) {
                    ui.invalid(pwEl, authUI.loginNotice);
                    authUI.loginNotice = '';
                }
                form.addEventListener('input', (e) => {
                    if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target);
                    if (!lockedHost.classList.contains('hidden')) {
                        lockedHost.classList.add('hidden');
                        lockedHost.innerHTML = '';
                        btn.disabled = false;
                    }
                });
                form.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    ui.invalid(userEl);
                    ui.invalid(pwEl);
                    if (!userEl.value.trim()) return ui.invalid(userEl, 'Enter your username');
                    if (!pwEl.value) return ui.invalid(pwEl, 'Enter your password');

                    authUI.setSubmitBusy(btn, true, 'Sign in', 'Signing in');
                    try {
                        const res = await api.post('/api/auth/login', { username: userEl.value.trim(), password: pwEl.value });
                        if (res.next === 'code') location.hash = '#/login-code';
                        else if (res.next === 'password') location.hash = '#/login-password';
                        else await app.afterAuth();
                    } catch (err) {
                        if (err.status === 403) {
                            lockedHost.classList.remove('hidden');
                            lockedHost.innerHTML = ui.banner({ tone: 'red', icon: 'lock', title: 'Account locked', body: ui.esc(err.message) });
                            ui.icons(lockedHost);
                            btn.disabled = true;
                            ui.caret.request();
                        } else {
                            ui.invalid(pwEl, err.message);
                        }
                    } finally {
                        if (lockedHost.classList.contains('hidden')) {
                            authUI.setSubmitBusy(btn, false, 'Sign in', 'Signing in');
                        } else {
                            btn.innerHTML = '<span>Sign in</span>';
                            btn.disabled = true;
                            ui.cursor.busy(false);
                        }
                    }
                });
            },
        },

        'login-code': {
            bare: true,
            render() {
                return authUI.card('Enter your code', `
                    <form id="code-form" novalidate class="flex flex-col gap-4">
                        ${ui.field('Authenticator code', ui.input({ name: 'login-code', mono: true, autocomplete: 'one-time-code', placeholder: '000000', attrs: 'inputmode="numeric" maxlength="6" autofocus' }))}
                        <div class="pt-1">${ui.button('Verify', { variant: 'primary', type: 'submit', attrs: 'data-code-submit' }).replace('class="inline-flex', 'class="w-full inline-flex')}</div>
                        <a href="#/login" class="text-center text-xs text-overlay1 transition-colors hover:text-text">Use a different account</a>
                    </form>`);
            },
            mount(el) {
                const form = el.querySelector('#code-form');
                const codeEl = form.querySelector('[data-name="login-code"]');
                const btn = form.querySelector('[data-code-submit]');
                form.addEventListener('input', () => { if (codeEl.getAttribute('aria-invalid') === 'true') ui.invalid(codeEl); });
                form.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    ui.invalid(codeEl);
                    const code = codeEl.value.trim();
                    if (!/^\d{6}$/.test(code)) return ui.invalid(codeEl, 'Enter the 6-digit code');
                    authUI.setSubmitBusy(btn, true, 'Verify', 'Verifying');
                    try {
                        const res = await api.post('/api/auth/login/code', { code });
                        if (res.next === 'password') location.hash = '#/login-password';
                        else await app.afterAuth();
                    } catch (err) {
                        if (err.data?.restart || err.message === 'Sign in again') {
                            authUI.loginNotice = err.message;
                            location.hash = '#/login';
                        } else {
                            ui.invalid(codeEl, err.message);
                            codeEl.select();
                        }
                    } finally {
                        authUI.setSubmitBusy(btn, false, 'Verify', 'Verifying');
                    }
                });
            },
        },

        'login-password': {
            bare: true,
            render() {
                return authUI.card('Choose a new password', `
                    ${ui.banner({ tone: 'blue', icon: 'info', body: 'You signed in with a temporary password.' })}
                    <form id="newpw-form" novalidate class="flex flex-col gap-4">
                        ${ui.field('New password', ui.input({ name: 'newpw-1', type: 'password', autocomplete: 'new-password', attrs: 'autofocus' }), { hint: 'At least 12 characters' })}
                        ${ui.field('Confirm password', ui.input({ name: 'newpw-2', type: 'password', autocomplete: 'new-password' }))}
                        <div class="pt-1">${ui.button('Save password', { variant: 'primary', type: 'submit', attrs: 'data-newpw-submit' }).replace('class="inline-flex', 'class="w-full inline-flex')}</div>
                    </form>`);
            },
            mount(el) {
                const form = el.querySelector('#newpw-form');
                const pw1 = form.querySelector('[data-name="newpw-1"]');
                const pw2 = form.querySelector('[data-name="newpw-2"]');
                const btn = form.querySelector('[data-newpw-submit]');
                form.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target); });
                form.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    ui.invalid(pw1);
                    ui.invalid(pw2);
                    if ([...pw1.value].length < 12) return ui.invalid(pw1, 'Password must be at least 12 characters');
                    if (pw1.value !== pw2.value) return ui.invalid(pw2, 'Passwords do not match');
                    authUI.setSubmitBusy(btn, true, 'Save password', 'Saving');
                    try {
                        await api.post('/api/auth/login/password', { password: pw1.value });
                        await app.afterAuth();
                    } catch (err) {
                        if (err.status === 401) {
                            authUI.loginNotice = err.message;
                            location.hash = '#/login';
                        } else {
                            ui.invalid(pw1, err.message);
                        }
                    } finally {
                        authUI.setSubmitBusy(btn, false, 'Save password', 'Saving');
                    }
                });
            },
        },

        'admin-users': {
            admin: true,
            nav: ['Users', 'users'],
            render() {
                return `<div data-scroll="lane" class="-mr-3.5 h-full overflow-y-auto">
                    ${pageHead('Users', `<span class="ml-auto">${ui.button('Sign out', { icon: 'log-out', variant: 'ghost', action: 'sign-out', collapse: true })}</span>
                        ${ui.button('New User', { icon: 'user-plus', variant: 'primary', action: 'adm-user-add', collapse: true })}`)}
                    <section class="${ui.cls.panel} p-4" data-adm-users></section>
                </div>`;
            },
            async mount(el) {
                const host = el.querySelector('[data-adm-users]');
                let users = [];
                let spaces = [];

                const draw = async () => {
                    [users, spaces] = await Promise.all([api.get('/api/admin/users'), api.get('/api/admin/spaces')]);
                    if (!users.length) {
                        host.innerHTML = ui.empty({ icon: 'users', title: 'No users yet', hint: 'Create a user to give someone access to a personal or shared ledger.', action: ui.button('New User', { icon: 'user-plus', variant: 'primary', size: 'sm', action: 'adm-user-add' }), fill: false });
                        ui.icons(host);
                        return;
                    }
                    host.innerHTML = `<ul class="flex flex-col gap-1">${users.map((u) => `
                        <li class="group flex flex-wrap items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-surface0/50">
                            ${ui.avatar(u.username, authUI.userTone(u.username), 'size-9 text-sm')}
                            <div class="min-w-0 flex-1">
                                <div class="flex flex-wrap items-center gap-2">
                                    <span class="${ui.cls.rowText} min-w-0 font-medium text-text">${ui.esc(u.username)}</span>
                                    ${u.locked ? ui.chip('Locked', { tone: 'red', icon: 'lock' }) : ''}
                                    ${u.mfaEnabled ? ui.chip('2FA', { tone: 'green', icon: 'shield-check' }) : ''}
                                    ${u.mustChangePassword ? ui.chip('Temp password', { tone: 'yellow', icon: 'key-round' }) : ''}
                                </div>
                                <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-overlay1">
                                    ${u.spaces.length ? u.spaces.map((sp) => ui.chip(sp.name, { tone: sp.kind === 'shared' ? 'mauve' : 'neutral', icon: sp.perm === 'read' ? 'eye' : sp.kind === 'shared' ? 'users' : 'user-round', tip: sp.perm === 'read' ? 'View only' : '' })).join('') : '<span class="text-peach">No ledger assigned</span>'}
                                    <span class="ml-1 font-mono">${u.sessionCount} session${u.sessionCount === 1 ? '' : 's'} · ${u.tokenCount} token${u.tokenCount === 1 ? '' : 's'}</span>
                                </div>
                            </div>
                            ${ui.iconButton('ellipsis', { tip: 'Actions', size: 'sm', attrs: `data-adm-user-menu="${ui.esc(u.id)}"` })}
                        </li>`).join('')}</ul>`;
                    ui.icons(host);
                };

                const openCreateUser = () => {
                    const sharedSpaces = spaces.filter((s) => s.kind === 'shared');
                    let mode = 'personal';
                    let chosenSpace = sharedSpaces[0]?.id || '';
                    let joinPerm = 'write';
                    const m = ui.modal.open({
                        title: 'New user',
                        icon: 'user-plus',
                        size: 'sm',
                        body: `<form id="adm-new-user" novalidate class="flex flex-col gap-4 pt-1">
                            ${ui.field('Username', ui.input({ name: 'nu-name', mono: true, placeholder: 'alex', attrs: 'autofocus' }), { hint: 'Lowercase letters, numbers, ., _, or -' })}
                            ${ui.field('Account', ui.choices({ name: 'nu-mode', value: 'personal', options: [
                                { value: 'personal', label: 'Personal account', icon: 'user-round', hint: 'Only a private ledger for this user' },
                                { value: 'existing', label: 'Join shared account', icon: 'users', hint: sharedSpaces.length ? 'A private ledger, plus an existing household ledger' : 'No shared accounts exist yet', disabled: !sharedSpaces.length },
                                { value: 'new_shared', label: 'New shared account', icon: 'layers', hint: 'A private ledger, plus a new shared ledger' },
                            ] }), { group: true })}
                            <div data-nu-existing class="hidden flex-col gap-4">${sharedSpaces.length ? `${ui.field('Shared account', ui.select({ name: 'nu-space', value: chosenSpace, options: sharedSpaces.map((s) => ({ value: s.id, label: s.name })) }))}${ui.field('Access', ui.segmented({ name: 'nu-perm', value: joinPerm, full: true, options: authUI.access }), { group: true })}` : ''}</div>
                            <div data-nu-shared-name class="hidden">${ui.field('Shared account name', ui.input({ name: 'nu-space-name', placeholder: 'Household, Family...' }))}</div>
                        </form>`,
                        footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button('Create', { variant: 'primary', type: 'submit', attrs: 'form="adm-new-user" data-nu-submit' })}`,
                    });
                    m.el.addEventListener('ui-change', (e) => {
                        if (e.detail.name === 'nu-mode') {
                            mode = e.detail.value;
                            const existing = m.el.querySelector('[data-nu-existing]');
                            existing.classList.toggle('hidden', mode !== 'existing');
                            existing.classList.toggle('flex', mode === 'existing');
                            m.el.querySelector('[data-nu-shared-name]').classList.toggle('hidden', mode !== 'new_shared');
                        } else if (e.detail.name === 'nu-space') {
                            chosenSpace = e.detail.value;
                        } else if (e.detail.name === 'nu-perm') {
                            joinPerm = e.detail.value;
                        }
                    });
                    m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) m.close(); });
                    m.el.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target); });
                    m.el.querySelector('#adm-new-user').addEventListener('submit', async (e) => {
                        e.preventDefault();
                        const nameEl = e.target.querySelector('[data-name="nu-name"]');
                        const spNameEl = e.target.querySelector('[data-name="nu-space-name"]');
                        const btn = m.el.querySelector('[data-nu-submit]');
                        ui.invalid(nameEl);
                        if (spNameEl) ui.invalid(spNameEl);
                        const username = nameEl.value.trim();
                        if (!username) return ui.invalid(nameEl, 'Enter a username');
                        if (mode === 'new_shared' && !spNameEl.value.trim()) return ui.invalid(spNameEl, 'Name the shared account');
                        authUI.setSubmitBusy(btn, true, 'Create', 'Creating');
                        try {
                            const res = await api.post('/api/admin/users', {
                                username,
                                spaceMode: mode,
                                spaceId: mode === 'existing' ? chosenSpace : '',
                                spaceName: mode === 'new_shared' ? spNameEl.value.trim() : '',
                                spacePerm: mode === 'existing' ? joinPerm : '',
                            });
                            m.close();
                            await draw();
                            authUI.openSecretModal({
                                title: 'User created',
                                icon: 'user-check',
                                subtitle: res.user.username,
                                value: res.temporaryPassword,
                                bannerBody: 'Share this temporary password with the user. It won\'t be shown again.',
                            });
                        } catch (err) {
                            ui.invalid(nameEl, err.message);
                        } finally {
                            authUI.setSubmitBusy(btn, false, 'Create', 'Creating');
                        }
                    });
                };

                ui.on('adm-user-add', openCreateUser);
                host.addEventListener('click', (e) => {
                    const btn = e.target.closest('[data-adm-user-menu]');
                    if (!btn) return;
                    const u = users.find((x) => x.id === btn.dataset.admUserMenu);
                    if (!u) return;
                    ui.menu(btn, [
                        { icon: 'key-round', label: 'Reset password', hint: u.locked ? 'Unlocks account & signs out' : 'Generates a temporary password', onSelect: async () => {
                            const { ok } = await ui.confirm({ title: `Reset password for ${u.username}?`, message: 'All active sessions will be signed out and a temporary password will be generated.', confirmLabel: 'Reset', icon: 'key-round' });
                            if (!ok) return;
                            const res = await api.post(`/api/admin/users/${u.id}/password`, {});
                            await draw();
                            authUI.openSecretModal({ title: 'Password reset', subtitle: u.username, value: res.temporaryPassword, bannerBody: 'Share this temporary password with the user. It won\'t be shown again.' });
                        } },
                        { icon: 'shield-off', label: 'Reset MFA', disabled: !u.mfaEnabled, onSelect: async () => {
                            const { ok } = await ui.confirm({ title: `Reset MFA for ${u.username}?`, message: 'The user will be able to sign in with password only and re-enroll later.', confirmLabel: 'Reset MFA', danger: true, icon: 'shield-off' });
                            if (!ok) return;
                            await api.del(`/api/admin/users/${u.id}/mfa`);
                            ui.toast(`MFA reset for ${u.username}`, { kind: 'success' });
                            draw();
                        } },
                        { icon: 'log-out', label: 'Revoke sessions', disabled: u.sessionCount === 0, onSelect: async () => {
                            await api.del(`/api/admin/users/${u.id}/sessions`);
                            ui.toast(`Revoked sessions for ${u.username}`, { kind: 'success' });
                            draw();
                        } },
                        '-',
                        { icon: 'trash-2', label: 'Delete user', danger: true, onSelect: async () => {
                            const { ok } = await ui.confirm({ title: `Delete ${u.username}?`, message: 'Deletes the user, their sessions, tokens, personal ledger, and any shared ledger left with no members.', confirmLabel: 'Delete', danger: true, icon: 'trash-2' });
                            if (!ok) return;
                            await api.del(`/api/admin/users/${u.id}`);
                            ui.toast(`Deleted ${u.username}`, { icon: 'trash-2' });
                            draw();
                        } },
                    ]);
                });

                await draw();
            },
        },

        'admin-accounts': {
            admin: true,
            nav: ['Accounts', 'layers'],
            render() {
                return `<div data-scroll="lane" class="-mr-3.5 h-full overflow-y-auto">
                    ${pageHead('Accounts', `<span class="ml-auto">${ui.button('Sign out', { icon: 'log-out', variant: 'ghost', action: 'sign-out', collapse: true })}</span>
                        ${ui.button('New Shared Account', { icon: 'plus', variant: 'primary', action: 'adm-space-add', collapse: true })}`)}
                    <section data-adm-spaces></section>
                </div>`;
            },
            async mount(el) {
                const host = el.querySelector('[data-adm-spaces]');
                let spaces = [];
                let users = [];

                const draw = async () => {
                    [spaces, users] = await Promise.all([api.get('/api/admin/spaces'), api.get('/api/admin/users')]);
                    if (!spaces.length) {
                        host.innerHTML = `<section class="${ui.cls.panel} p-6">${ui.empty({ icon: 'layers', title: 'No accounts yet', hint: 'Create a user or a shared household account to get started.', fill: false })}</section>`;
                        ui.icons(host);
                        return;
                    }
                    host.innerHTML = `<ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">${spaces.map((sp) => {
                        const shared = sp.kind === 'shared';
                        const memberIds = new Set(sp.members.map((m) => m.id));
                        const canAdd = shared && users.some((u) => !memberIds.has(u.id));
                        return `<li><article class="flex h-full flex-col gap-4 rounded-3xl bg-mantle p-5">
                            <header class="flex items-start gap-3">
                                ${ui.tile(shared ? 'users' : 'user-round', shared ? 'mauve' : 'sapphire')}
                                <div class="min-w-0 flex-1">
                                    <h3 data-tip="${ui.esc(sp.name)}" data-tip-truncate class="truncate font-display text-[16px] font-medium text-text">${ui.esc(sp.name)}</h3>
                                    <div class="mt-1 flex items-center gap-1.5">
                                        ${ui.chip(shared ? 'Shared' : 'Personal', { tone: shared ? 'mauve' : 'neutral' })}
                                        <span class="font-mono text-[11px] text-overlay1">${ui.esc(sp.id.slice(0, 8))}</span>
                                    </div>
                                </div>
                                ${ui.iconButton('pencil', { tip: 'Rename', size: 'sm', attrs: `data-sp-rename="${ui.esc(sp.id)}"` })}
                            </header>
                            <section class="flex flex-col gap-2">
                                <p class="${ui.cls.label}">Members</p>
                                ${shared ? `<ul class="flex flex-col gap-1">${sp.members.map((m) => `<li class="flex items-center gap-2">
                                    ${ui.avatar(m.username, authUI.userTone(m.username), 'size-6 text-xs')}
                                    <span data-tip="${ui.esc(m.username)}" data-tip-truncate class="min-w-0 flex-1 ${ui.cls.rowText} text-sm text-text">${ui.esc(m.username)}</span>
                                    ${ui.select({ name: `sp-perm:${sp.id}:${m.id}`, value: m.perm, pill: true, size: 'sm', options: authUI.access })}
                                    ${ui.iconButton('user-minus', { tip: `Remove ${m.username}`, size: 'sm', variant: 'danger', action: 'sp-rm-mem', attrs: `data-sp="${ui.esc(sp.id)}" data-uid="${ui.esc(m.id)}" data-value="${ui.esc(m.username)}"` })}
                                </li>`).join('')}</ul>` : `<div class="flex flex-wrap gap-1.5">${sp.members.map((m) => ui.chip(m.username, { avatar: authUI.userTone(m.username) })).join('')}</div>`}
                            </section>
                            ${shared ? `<footer class="mt-auto flex items-center gap-2 pt-1">
                                ${canAdd ? ui.button('Add member', { icon: 'user-plus', size: 'sm', attrs: `data-sp-add-mem="${ui.esc(sp.id)}"` }) : ''}
                                <span class="ml-auto">${ui.iconButton('trash-2', { tip: 'Delete account', size: 'sm', variant: 'danger', attrs: `data-sp-del="${ui.esc(sp.id)}"` })}</span>
                            </footer>` : ''}
                        </article></li>`;
                    }).join('')}</ul>`;
                    ui.icons(host);
                };

                ui.on('adm-space-add', () => {
                    if (!users.length) {
                        ui.toast('Create at least one user first', { kind: 'warning' });
                        return;
                    }
                    const selected = new Set();
                    const m = ui.modal.open({
                        title: 'New shared account',
                        icon: 'layers',
                        size: 'sm',
                        body: `<form id="adm-new-space" novalidate class="flex flex-col gap-4 pt-1">
                            ${ui.field('Account name', ui.input({ name: 'sp-name', placeholder: 'Household, Family...', attrs: 'autofocus' }))}
                            <section class="flex flex-col gap-1.5">
                                <p class="${ui.cls.label} px-1">Members</p>
                                <div class="flex flex-col gap-0.5">${users.map((u) => ui.checkbox({ name: `sp-u-${u.id}`, label: u.username })).join('')}</div>
                            </section>
                        </form>`,
                        footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button('Create', { variant: 'primary', type: 'submit', attrs: 'form="adm-new-space" data-sp-submit' })}`,
                    });
                    m.el.addEventListener('ui-change', (e) => {
                        if (e.detail.name.startsWith('sp-u-')) {
                            const uid = e.detail.name.slice(5);
                            if (e.detail.value) selected.add(uid);
                            else selected.delete(uid);
                        }
                    });
                    m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) m.close(); });
                    m.el.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target); });
                    m.el.querySelector('#adm-new-space').addEventListener('submit', async (e) => {
                        e.preventDefault();
                        const nameEl = e.target.querySelector('[data-name="sp-name"]');
                        if (!nameEl.value.trim()) return ui.invalid(nameEl, 'Name the account');
                        if (!selected.size) {
                            ui.toast('Select at least one member', { kind: 'warning' });
                            return;
                        }
                        try {
                            await api.post('/api/admin/spaces', { name: nameEl.value.trim(), memberIds: [...selected] });
                            m.close();
                            ui.toast('Shared account created', { kind: 'success' });
                            draw();
                        } catch (err) {
                            ui.invalid(nameEl, err.message);
                        }
                    });
                });

                host.addEventListener('ui-change', async (e) => {
                    const [kind, spaceId, userId] = e.detail.name.split(':');
                    if (kind !== 'sp-perm') return;
                    const member = spaces.find((s) => s.id === spaceId)?.members.find((x) => x.id === userId);
                    if (!member || member.perm === e.detail.value) return;
                    try {
                        await api.post(`/api/admin/spaces/${spaceId}/members`, { userId, perm: e.detail.value });
                        ui.toast('Access updated', { kind: 'success' });
                    } catch (err) {
                        ui.toast(err.message, { kind: 'error' });
                    }
                    draw();
                });

                ui.on('sp-rm-mem', async (b) => {
                    const sp = spaces.find((s) => s.id === b.dataset.sp);
                    if (!sp) return;
                    const name = b.dataset.value;
                    const last = sp.members.length <= 1;
                    const { ok } = await ui.confirm({
                        title: `Remove ${name}?`,
                        message: last ? 'This is the last member. Removing them will delete this shared account and its ledger data.' : `${ui.esc(name)} will lose access to ${ui.esc(sp.name)}.`,
                        confirmLabel: 'Remove',
                        danger: true,
                        icon: 'user-minus',
                    });
                    if (!ok) return;
                    await api.del(`/api/admin/spaces/${sp.id}/members/${b.dataset.uid}`);
                    ui.toast(last ? 'Shared account deleted' : 'Member removed', { icon: 'user-minus' });
                    draw();
                });

                host.addEventListener('click', async (e) => {
                    const ren = e.target.closest('[data-sp-rename]');
                    if (ren) {
                        const sp = spaces.find((s) => s.id === ren.dataset.spRename);
                        if (!sp) return;
                        const m = ui.modal.open({
                            title: 'Rename account',
                            icon: 'pencil',
                            size: 'sm',
                            body: `<form id="sp-ren-form" novalidate class="pt-1">${ui.field('Name', ui.input({ name: 'sp-ren', value: sp.name, attrs: 'autofocus' }))}</form>`,
                            footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button('Save', { variant: 'primary', type: 'submit', attrs: 'form="sp-ren-form"' })}`,
                        });
                        m.el.addEventListener('click', (ev) => { if (ev.target.closest('[data-close]')) m.close(); });
                        m.el.querySelector('#sp-ren-form').addEventListener('submit', async (ev) => {
                            ev.preventDefault();
                            const input = ev.target.querySelector('[data-name="sp-ren"]');
                            if (!input.value.trim()) return ui.invalid(input, 'Enter a name');
                            await api.put(`/api/admin/spaces/${sp.id}`, { name: input.value.trim() });
                            m.close();
                            ui.toast('Account renamed', { kind: 'success' });
                            draw();
                        });
                        return;
                    }
                    const addMem = e.target.closest('[data-sp-add-mem]');
                    if (addMem) {
                        const sp = spaces.find((s) => s.id === addMem.dataset.spAddMem);
                        if (!sp) return;
                        const existing = new Set(sp.members.map((m) => m.id));
                        const available = users.filter((u) => !existing.has(u.id));
                        if (!available.length) return;
                        let chosen = available[0].id;
                        let perm = 'write';
                        const m = ui.modal.open({
                            title: `Add member to ${sp.name}`,
                            icon: 'user-plus',
                            size: 'sm',
                            body: `<form id="sp-mem-form" novalidate class="flex flex-col gap-4 pt-1">${ui.field('User', ui.select({ name: 'sp-mem-user', value: chosen, options: available.map((u) => ({ value: u.id, label: u.username })) }))}${ui.field('Access', ui.segmented({ name: 'sp-mem-perm', value: perm, full: true, options: authUI.access }), { group: true })}</form>`,
                            footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button('Add', { variant: 'primary', type: 'submit', attrs: 'form="sp-mem-form"' })}`,
                        });
                        m.el.addEventListener('ui-change', (ev) => {
                            if (ev.detail.name === 'sp-mem-user') chosen = ev.detail.value;
                            else if (ev.detail.name === 'sp-mem-perm') perm = ev.detail.value;
                        });
                        m.el.addEventListener('click', (ev) => { if (ev.target.closest('[data-close]')) m.close(); });
                        m.el.querySelector('#sp-mem-form').addEventListener('submit', async (ev) => {
                            ev.preventDefault();
                            await submitModal(m, {}, async () => {
                                await api.post(`/api/admin/spaces/${sp.id}/members`, { userId: chosen, perm });
                                m.close();
                                ui.toast('Member added', { kind: 'success' });
                                draw();
                            });
                        });
                        return;
                    }
                    const delSp = e.target.closest('[data-sp-del]');
                    if (delSp) {
                        const sp = spaces.find((s) => s.id === delSp.dataset.spDel);
                        if (!sp) return;
                        const { ok } = await ui.confirm({
                            title: `Delete ${sp.name}?`,
                            message: 'Permanently deletes this shared ledger, all transactions, and all attachments.',
                            confirmLabel: 'Delete',
                            danger: true,
                            icon: 'trash-2',
                        });
                        if (!ok) return;
                        await api.del(`/api/admin/spaces/${sp.id}`);
                        ui.toast(`Deleted ${sp.name}`, { icon: 'trash-2' });
                        draw();
                    }
                });

                await draw();
            },
        },

        'admin-tokens': {
            admin: true,
            nav: ['Tokens', 'key-round'],
            render() {
                return `<div data-scroll="lane" class="-mr-3.5 h-full overflow-y-auto">
                    ${pageHead('Agent Tokens', `<span class="ml-auto">${ui.button('Sign out', { icon: 'log-out', variant: 'ghost', action: 'sign-out', collapse: true })}</span>`)}
                    <section class="${ui.cls.panel} p-4" data-adm-tokens></section>
                </div>`;
            },
            async mount(el) {
                const host = el.querySelector('[data-adm-tokens]');
                const draw = async () => {
                    const tokens = await api.get('/api/admin/tokens');
                    if (!tokens.length) {
                        host.innerHTML = ui.empty({ icon: 'key-round', title: 'No agent tokens', hint: 'Tokens created by users in Settings appear here.', fill: false });
                        ui.icons(host);
                        return;
                    }
                    host.innerHTML = `<ul class="flex flex-col gap-1">${tokens.map((t) => {
                        return `<li class="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-surface0/50">
                            ${ui.avatar(t.ownerUsername || '?', authUI.userTone(t.ownerUsername), 'size-8 text-xs')}
                            <div class="min-w-0 flex-1">
                                <div class="flex flex-wrap items-center gap-2">
                                    <span class="${ui.cls.rowText} text-sm font-medium text-text">${ui.esc(t.name)}</span>
                                    ${authUI.tokenChips(t)}
                                </div>
                                <p class="mt-0.5 text-xs text-overlay1">${ui.esc(t.ownerUsername)} · Created ${fmtLocalDate(t.created)}</p>
                            </div>
                            ${ui.iconButton('trash-2', { tip: 'Revoke', size: 'sm', variant: 'danger', attrs: `data-adm-tok-del="${ui.esc(t.id)}" data-adm-tok-name="${ui.esc(t.name)}"` })}
                        </li>`;
                    }).join('')}</ul>`;
                    ui.icons(host);
                };
                host.addEventListener('click', async (e) => {
                    const btn = e.target.closest('[data-adm-tok-del]');
                    if (!btn) return;
                    const { ok } = await ui.confirm({ title: `Revoke ${btn.dataset.admTokName}?`, message: 'Revokes this token immediately.', confirmLabel: 'Revoke', danger: true, icon: 'trash-2' });
                    if (!ok) return;
                    await api.del(`/api/admin/tokens/${btn.dataset.admTokDel}`);
                    ui.toast('Token revoked', { icon: 'trash-2' });
                    draw();
                });
                await draw();
            },
        },

        'admin-log': {
            admin: true,
            nav: ['Activity', 'scroll-text'],
            render() {
                return `<div class="flex h-full min-h-0 flex-col">
                    ${pageHead('Activity', `<span class="ml-auto">${ui.iconButton('refresh-cw', { tip: 'Refresh', variant: 'secondary', action: 'adm-log-refresh' })}</span>
                        ${ui.button('Sign out', { icon: 'log-out', variant: 'ghost', action: 'sign-out', collapse: true })}`)}
                    <section class="${ui.cls.panel} flex min-h-0 flex-1 flex-col p-4" data-adm-log></section>
                </div>`;
            },
            async mount(el) {
                const host = el.querySelector('[data-adm-log]');
                const draw = async () => {
                    const events = await api.get('/api/admin/log');
                    if (!events.length) {
                        host.innerHTML = ui.empty({ icon: 'scroll-text', title: 'No auth events yet' });
                        ui.icons(host);
                        return;
                    }
                    const th = 'px-3 pb-2 text-left text-[11px] font-medium uppercase tracking-wider whitespace-nowrap text-overlay1';
                    host.innerHTML = `<div data-scroll="lane" class="min-h-0 flex-1 overflow-auto"><table class="w-full border-separate border-spacing-0 text-sm">
                        <thead class="sticky top-0 z-10 bg-mantle"><tr>
                            <th class="${th}">Event</th>
                            <th class="${th}">User</th>
                            <th class="${th} max-sm:hidden">Client IP</th>
                            <th class="${th} w-full max-md:hidden">Detail</th>
                            <th class="${th} text-right">Time</th>
                        </tr></thead>
                        <tbody>${events.map((ev) => `<tr class="transition-colors hover:bg-surface0/50 [&>td:first-child]:rounded-l-2xl [&>td:last-child]:rounded-r-2xl">
                            <td class="px-3 py-2.5 whitespace-nowrap">${ui.chip(ev.event, { tone: authUI.eventTone(ev.event), mono: true })}</td>
                            <td class="px-3 py-2.5 whitespace-nowrap text-text">${ui.esc(ev.user || '-')}</td>
                            <td class="px-3 py-2.5 whitespace-nowrap font-mono text-xs text-subtext0 max-sm:hidden">${ui.esc(ev.clientIp || '-')}</td>
                            <td class="px-3 py-2.5 text-xs text-overlay1 max-md:hidden">${ui.esc(ev.detail || '-')}</td>
                            <td class="px-3 py-2.5 text-right whitespace-nowrap font-mono text-xs text-overlay1 tabular-nums">${fmtLocalDateTime(ev.time)}</td>
                        </tr>`).join('')}</tbody>
                    </table></div>`;
                    ui.icons(host);
                };
                ui.on('adm-log-refresh', draw);
                await draw();
            },
        },

        'admin-security': {
            admin: true,
            nav: ['Security', 'shield'],
            render() {
                return `<div data-scroll="lane" class="-mr-3.5 h-full overflow-y-auto">
                    ${pageHead('Security', `<span class="ml-auto">${ui.button('Sign out', { icon: 'log-out', variant: 'ghost', action: 'sign-out', collapse: true })}</span>`)}
                    <div class="grid items-start gap-4 lg:grid-cols-2">
                        ${authUI.renderPasswordPanel()}
                        <div class="flex flex-col gap-4">
                            ${authUI.renderMFAPanel(state.me)}
                            <section class="${ui.cls.panel} flex flex-col gap-4 p-5">
                                <h2 class="font-display text-[16px] font-medium text-text">Appearance</h2>
                                ${authUI.appearanceRows()}
                            </section>
                        </div>
                    </div>
                </div>`;
            },
            mount(el) {
                authUI.mountPasswordPanel(el);
                authUI.mountMFAPanel(el, () => app.refresh());
                el.addEventListener('ui-change', (e) => authUI.applyAppearance(e.detail.name, e.detail.value));
            },
        },
    },
};
