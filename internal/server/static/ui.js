const TEXT_FIELD = 'input:not([type]), input[type=text], input[type=search], input[type=email], input[type=url], input[type=tel], input[type=password], textarea, [contenteditable="true"], [contenteditable=""]';

const ui = {
    actions: {},
    selectOptions: {},
    loaded: {},
    keyedAt: 0,
    scrollLane: 14,

    esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    icons(root = document) {
        root.querySelectorAll('i[data-icon]').forEach((i) => {
            const svg = ICONS[i.dataset.icon];
            if (!svg) return console.warn(`icon ${i.dataset.icon} is missing from the Makefile's icon lists`);
            const t = document.createElement('template');
            t.innerHTML = svg;
            const el = t.content.firstElementChild;
            for (const { name, value } of i.attributes) if (name !== 'data-icon') el.setAttribute(name, value);
            el.setAttribute('aria-hidden', 'true');
            i.replaceWith(el);
        });
    },

    load(...files) {
        return Promise.all(files.map((src) => (ui.loaded[src] ??= new Promise((resolve, reject) => {
            const tag = src.endsWith('.css')
                ? Object.assign(document.createElement('link'), { rel: 'stylesheet', href: src })
                : Object.assign(document.createElement('script'), { src });
            tag.onload = resolve;
            tag.onerror = () => {
                delete ui.loaded[src];
                tag.remove();
                reject(new Error(`${src} did not load`));
            };
            document.head.append(tag);
        }))));
    },

    on(name, fn) {
        ui.actions[name] = fn;
    },

    cls: {
        input: 'w-full rounded-2xl bg-surface0 px-4 py-2.5 text-sm text-text placeholder:text-overlay0 outline-none transition-shadow focus:ring-2 focus:ring-mauve/40 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red/50 pointer-coarse:text-[16px]',
        label: 'text-xs font-medium uppercase tracking-wide text-overlay1',
        group: 'px-3 pt-4 pb-1 text-[11px] font-medium uppercase tracking-wider text-overlay0',
        panel: 'rounded-3xl bg-mantle',
        well: 'rounded-2xl bg-base',
        tile: 'rounded-2xl bg-surface0/50',
        row: 'rounded-2xl transition-colors hover:bg-surface0/50',
        focus: 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mauve/40',
        count: 'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] tabular-nums',
        rowText: 'truncate pointer-coarse:whitespace-normal pointer-coarse:wrap-break-word',
        reveal: 'opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100 max-md:opacity-100',
    },

    tone: {
        chip: (t) => (t === 'neutral' ? 'bg-surface0 text-subtext0' : `bg-${t}/15 text-${t}`),
        text: (t) => (t === 'neutral' ? 'text-text' : `text-${t}`),
    },

    tracks: {
        panel: { track: 'bg-surface0', on: 'aria-checked:bg-surface1', count: 'bg-surface1' },
        ground: { track: 'bg-mantle', on: 'aria-checked:bg-surface0', count: 'bg-surface0' },
    },

    media: {
        mobile: () => matchMedia('(max-width: 767px)').matches,
    },

    theme: {
        light: () => document.documentElement.classList.contains('light'),

        set(light) {
            document.documentElement.classList.toggle('light', light);
            document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--ctp-crust').trim();
            try { localStorage.setItem('expenseowl.theme', light ? 'light' : 'dark'); } catch {}
            window.dispatchEvent(new CustomEvent('themechange', { detail: { light } }));
        },
    },

    button(label, { icon, iconRight, variant = 'secondary', size = 'md', action, attrs = '', disabled = false, collapse = false, spin = false, type = 'button', tip = '' } = {}) {
        const variants = {
            primary: 'bg-mauve text-crust hover:bg-mauve/85 in-[.light]:bg-mauve/75 in-[.light]:hover:bg-mauve/65',
            secondary: 'bg-surface0 text-text hover:bg-surface1',
            ghost: 'text-subtext0 hover:bg-surface0 hover:text-text',
            danger: 'bg-red/15 text-red hover:bg-red/25',
            success: 'bg-green/15 text-green hover:bg-green/25',
            'danger-solid': 'bg-red text-crust hover:bg-red/85',
        };
        const sizes = { sm: 'h-8 px-3 text-xs gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-6 text-sm gap-2' };
        const iconSize = size === 'sm' ? 'size-3.5' : 'size-4';
        const i = (name, extra = '') => `<i data-icon="${name}" class="${iconSize} shrink-0 ${extra}"></i>`;
        const labelHtml = collapse ? `<span data-label class="folded:hidden">${ui.esc(label)}</span>` : `<span>${ui.esc(label)}</span>`;
        const tipText = tip || (collapse ? label : '');
        const tipAttrs = `data-tip="${ui.esc(tipText)}" ${tip ? '' : 'data-tip-collapse'}`;
        const btn = `<button type="${type}" ${tipText && !disabled ? tipAttrs : ''} class="inline-flex shrink-0 items-center justify-center rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${ui.cls.focus} ${collapse ? `${{ sm: 'folded:w-8', md: 'folded:w-10', lg: 'folded:w-12' }[size]} folded:px-0` : ''} ${variants[variant]} ${sizes[size]}" ${action ? `data-action="${action}"` : ''} ${disabled ? 'disabled' : ''} ${attrs}>${icon ? i(icon, spin ? 'animate-spin' : '') : ''}${labelHtml}${iconRight ? i(iconRight, '-mr-1 opacity-70') : ''}</button>`;
        return disabled && tipText ? `<span ${tipAttrs} class="inline-flex">${btn}</span>` : btn;
    },

    iconButton(icon, { tip = '', action, variant = 'ghost', size = 'md', attrs = '', spin = false, disabled = false, pressed } = {}) {
        const variants = {
            ghost: 'text-overlay1 hover:bg-surface0 hover:text-text aria-pressed:bg-surface0 aria-pressed:text-text',
            inset: 'text-overlay1 hover:bg-surface1 hover:text-text aria-pressed:bg-surface1 aria-pressed:text-text',
            secondary: 'bg-surface0 text-text hover:bg-surface1',
            primary: 'bg-mauve text-crust hover:bg-mauve/85 in-[.light]:bg-mauve/75 in-[.light]:hover:bg-mauve/65',
            danger: 'text-red hover:bg-red/15',
        };
        const sizes = { sm: 'size-8', md: 'size-10' };
        const btn = `<button type="button" aria-label="${ui.esc(tip)}" ${disabled ? '' : `data-tip="${ui.esc(tip)}"`} ${pressed === undefined ? '' : `aria-pressed="${pressed}"`} class="inline-flex shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${ui.cls.focus} ${variants[variant]} ${sizes[size]}" ${action ? `data-action="${action}"` : ''} ${disabled ? 'disabled' : ''} ${attrs}><i data-icon="${icon}" class="size-4 ${spin ? 'animate-spin' : ''}"></i></button>`;
        return disabled ? `<span data-tip="${ui.esc(tip)}" class="inline-flex">${btn}</span>` : btn;
    },

    chip(text, { tone = 'neutral', icon, mono = false, tip = '', remove, action, attrs = '', avatar } = {}) {
        const lead = avatar ? ui.avatar(text, avatar, 'size-6 text-xs') : icon ? `<i data-icon="${icon}" class="size-3 shrink-0"></i>` : '';
        const label = action && remove
            ? `<button type="button" data-action="${action}" data-value="${ui.esc(text)}" ${tip ? `data-tip="${ui.esc(tip)}"` : ''} class="truncate rounded-full transition-opacity hover:opacity-85 ${ui.cls.focus}">${ui.esc(text)}</button>`
            : `<span class="truncate">${ui.esc(text)}</span>`;
        const inner = `${lead}${label}${remove ? `<button type="button" aria-label="Remove ${ui.esc(text)}" data-action="${remove}" data-value="${ui.esc(text)}" class="-my-0.5 grid size-5 place-items-center rounded-full opacity-70 hover:bg-current/15 hover:opacity-100" ${attrs}><i data-icon="x" class="size-3"></i></button>` : ''}`;
        const cls = `inline-flex max-w-full items-center gap-1.5 rounded-full select-none ${remove ? 'pr-1' : 'pr-2.5'} ${avatar ? 'pl-1' : 'pl-2.5'} py-1 text-xs font-medium ${ui.tone.chip(tone)} ${mono ? 'font-mono' : ''}`;
        if (action && remove) return `<span class="${cls}">${inner}</span>`;
        if (action) {
            return `<button type="button" data-action="${action}" ${tip ? `data-tip="${ui.esc(tip)}"` : ''} class="${cls} transition-opacity hover:opacity-85 ${ui.cls.focus}" ${attrs}>${inner}</button>`;
        }
        return `<span ${tip ? `data-tip="${ui.esc(tip)}"` : ''} class="${cls}" ${remove ? '' : attrs}>${inner}</span>`;
    },

    count(n, tone = 'neutral') {
        return `<span class="${ui.cls.count} ${ui.tone.chip(tone)}">${n}</span>`;
    },

    dot(tone = 'overlay0', { pulse = false } = {}) {
        return `<span class="size-2 shrink-0 rounded-full bg-${tone} ${pulse ? 'animate-pulse' : ''}"></span>`;
    },

    status(label, tone = 'neutral', { pulse = false } = {}) {
        return `<span class="inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium ${ui.tone.chip(tone)}">${ui.dot(tone === 'neutral' ? 'overlay0' : tone, { pulse })}${ui.esc(label)}</span>`;
    },

    kbd(keys) {
        return keys.map((k) => `<kbd class="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-surface1 px-1 font-mono text-[11px] text-subtext1">${ui.esc(k)}</kbd>`).join('');
    },

    tile(icon, tone = 'mauve', size = 'md') {
        const s = { sm: 'size-8 rounded-xl [&_svg]:size-4', md: 'size-10 rounded-2xl [&_svg]:size-5', lg: 'size-14 rounded-2xl [&_svg]:size-6' }[size];
        return `<span class="flex ${s} shrink-0 items-center justify-center ${ui.tone.chip(tone)}"><i data-icon="${icon}"></i></span>`;
    },

    avatar(name, tone = 'mauve', size = 'size-8 text-sm', tip = '') {
        return `<span ${tip ? `data-tip="${ui.esc(tip)}"` : ''} class="inline-flex ${size} shrink-0 items-center justify-center rounded-full font-display font-semibold select-none ${ui.tone.chip(tone)}">${ui.esc(String(name).charAt(0).toUpperCase())}</span>`;
    },

    spinner(cls = 'size-4') {
        return `<i data-icon="loader-circle" class="${cls} animate-spin"></i>`;
    },

    field(label, control, { hint = '', group = false } = {}) {
        const tag = group ? 'div' : 'label';
        return `<${tag} ${group ? `role="group" aria-label="${ui.esc(label)}"` : ''} class="flex min-w-0 flex-col gap-1.5"><span class="${ui.cls.label} px-1">${ui.esc(label)}</span>${control}${hint ? `<span class="px-1 text-xs text-overlay1">${hint}</span>` : ''}</${tag}>`;
    },

    input({ name, value = '', placeholder = '', type = 'text', icon, mono = false, autocomplete = 'off', attrs = '' }) {
        const base = `<input type="${type}" name="${ui.esc(name)}" data-name="${ui.esc(name)}" value="${ui.esc(value)}" placeholder="${ui.esc(placeholder)}" spellcheck="${!mono}" autocomplete="${autocomplete}" class="${ui.cls.input} ${icon ? 'pl-10' : ''} ${type === 'password' ? 'pr-12' : ''} ${mono ? 'font-mono' : ''}" ${attrs}>`;
        if (!icon && type !== 'password') return base;
        return `<span class="relative flex">${icon ? `<i data-icon="${icon}" class="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-overlay1"></i>` : ''}${base}${type === 'password' ? `<span class="absolute inset-y-0 right-1 flex items-center">${ui.iconButton('eye', { tip: 'Show', size: 'sm', variant: 'inset', attrs: 'data-ui="reveal"' })}</span>` : ''}</span>`;
    },

    search({ name, placeholder = 'Search', value = '', shortcut, attrs = '' }) {
        return `<span class="relative flex"><i data-icon="search" class="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-overlay1"></i><input type="search" name="${ui.esc(name)}" data-name="${ui.esc(name)}" value="${ui.esc(value)}" placeholder="${ui.esc(placeholder)}" spellcheck="false" autocomplete="off" class="w-full rounded-full bg-surface0 py-2.5 pr-4 pl-10 text-sm text-text placeholder:text-overlay0 outline-none transition-shadow focus:ring-2 focus:ring-mauve/40 pointer-coarse:text-[16px] [&::-webkit-search-cancel-button]:appearance-none" ${attrs}>${shortcut ? `<span class="pointer-events-none absolute top-1/2 right-3 flex -translate-y-1/2 gap-1 max-md:hidden">${ui.kbd(shortcut)}</span>` : ''}</span>`;
    },

    invalid(input, message = '') {
        const field = input.closest('label, [role="group"]');
        if (!field) return;
        field.querySelector('[data-error]')?.remove();
        input.setAttribute('aria-invalid', String(Boolean(message)));
        if (message) field.insertAdjacentHTML('beforeend', `<span data-error class="px-1 text-xs text-red">${ui.esc(message)}</span>`);
    },

    textarea({ name, value = '', placeholder = '', rows = 3, mono = false }) {
        return `<span class="relative flex min-w-0">
            <textarea name="${ui.esc(name)}" data-name="${ui.esc(name)}" data-scroll rows="${rows}" spellcheck="${!mono}" placeholder="${ui.esc(placeholder)}" class="${ui.cls.input} min-h-20 resize-none pr-6 leading-relaxed ${mono ? 'font-mono' : ''}">${ui.esc(value)}</textarea>
            <span data-ui="grip" aria-hidden="true" class="absolute right-0.5 bottom-0.5 flex size-6 cursor-ns-resize touch-none items-center justify-center text-overlay0 transition-colors hover:text-overlay2"><svg viewBox="0 0 12 12" class="size-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M10.5 1.5 1.5 10.5M10.5 6.5l-4 4"/></svg></span>
        </span>`;
    },

    stepper({ name, value = 1, min = 1, max = 31, step = 1 }) {
        const b = (dir, icon) => `<button type="button" data-ui="step" data-step="${dir}" tabindex="-1" aria-label="${dir > 0 ? 'Increase' : 'Decrease'}" class="grid size-8 place-items-center rounded-full text-subtext0 transition-colors hover:bg-surface1 hover:text-text"><i data-icon="${icon}" class="size-3.5"></i></button>`;
        return `<span data-number class="inline-flex h-10 items-center rounded-full bg-surface0 p-1 focus-within:ring-2 focus-within:ring-mauve/40">${b(-1, 'minus')}<input inputmode="decimal" name="${ui.esc(name)}" data-name="${ui.esc(name)}" value="${value}" data-min="${min}" data-max="${max}" data-step="${step}" spellcheck="false" autocomplete="off" class="w-10 bg-transparent text-center font-mono text-sm text-text tabular-nums outline-none pointer-coarse:text-[16px]">${b(1, 'plus')}</span>`;
    },

    number({ name, value = '', min, max, step = 1, unit = '', placeholder = '' }) {
        return `<span data-number class="flex h-10 items-center rounded-2xl bg-surface0 pr-1 focus-within:ring-2 focus-within:ring-mauve/40">
            <input inputmode="decimal" name="${ui.esc(name)}" data-name="${ui.esc(name)}" value="${ui.esc(value)}" placeholder="${ui.esc(placeholder)}" ${min !== undefined ? `data-min="${min}"` : ''} ${max !== undefined ? `data-max="${max}"` : ''} data-step="${step}" spellcheck="false" autocomplete="off" class="w-full min-w-0 bg-transparent pl-4 text-sm text-text placeholder:text-overlay0 tabular-nums outline-none pointer-coarse:text-[16px]">
            ${unit ? `<span class="pr-2 pl-1 text-xs text-overlay1">${ui.esc(unit)}</span>` : ''}
            <span class="flex h-8 flex-col">${[[1, 'chevron-up'], [-1, 'chevron-down']].map(([d, ic]) => `<button type="button" data-ui="step" data-step="${d}" tabindex="-1" aria-label="${d > 0 ? 'Increase' : 'Decrease'}" class="grid w-7 flex-1 place-items-center rounded-lg text-overlay1 hover:bg-surface1 hover:text-text"><i data-icon="${ic}" class="size-3.5"></i></button>`).join('')}</span>
        </span>`;
    },

    stepNumber(input, dir) {
        const { min, max, step } = input.dataset;
        const s = Number(step);
        let v = Math.round(((Number(input.value) || 0) + dir * s) / s) * s;
        if (min !== undefined) v = Math.max(Number(min), v);
        if (max !== undefined) v = Math.min(Number(max), v);
        input.value = v.toFixed((step.split('.')[1] || '').length);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    },

    checkbox({ name, label, hint = '', checked = false, disabled = false }) {
        return `<button type="button" role="checkbox" data-ui="checkbox" data-name="${ui.esc(name)}" aria-checked="${checked}" ${disabled ? 'disabled' : ''} class="group flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-surface0/50 disabled:cursor-not-allowed disabled:opacity-50 ${ui.cls.focus}">
            <span class="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-lg bg-surface1 text-crust transition-colors group-aria-checked:bg-mauve"><i data-icon="check" class="size-3.5 scale-50 opacity-0 transition-all group-aria-checked:scale-100 group-aria-checked:opacity-100" stroke-width="3"></i></span>
            <span class="min-w-0"><span class="block text-sm text-text">${ui.esc(label)}</span>${hint ? `<span class="block text-xs text-overlay1">${ui.esc(hint)}</span>` : ''}</span>
        </button>`;
    },

    switch({ name, label, hint = '', checked = false, disabled = false }) {
        return `<button type="button" role="switch" data-ui="switch" data-name="${ui.esc(name)}" aria-checked="${checked}" ${disabled ? 'disabled' : ''} class="group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-surface0/50 disabled:cursor-not-allowed disabled:opacity-50 ${ui.cls.focus}">
            <span class="min-w-0 flex-1"><span class="block text-sm text-text">${ui.esc(label)}</span>${hint ? `<span class="block text-xs text-overlay1">${ui.esc(hint)}</span>` : ''}</span>
            <span class="flex h-6 w-11 shrink-0 items-center rounded-full bg-surface1 p-0.5 transition-colors group-aria-checked:bg-mauve"><span class="size-5 rounded-full bg-text transition-transform group-aria-checked:translate-x-5 group-aria-checked:bg-crust"></span></span>
        </button>`;
    },

    toggle({ name, checked = false, label }) {
        return `<button type="button" role="switch" data-ui="switch" data-name="${ui.esc(name)}" aria-checked="${checked}" aria-label="${ui.esc(label)}" class="group flex h-6 w-11 shrink-0 items-center rounded-full bg-surface1 p-0.5 transition-colors aria-checked:bg-mauve ${ui.cls.focus}"><span class="size-5 rounded-full bg-text transition-transform group-aria-checked:translate-x-5 group-aria-checked:bg-crust"></span></button>`;
    },

    segmented({ name, value, options, full = false, ground = false, vertical = false, stretch = false }) {
        const fill = ui.tracks[ground ? 'ground' : 'panel'];
        const track = vertical ? 'inline-flex flex-col' : full ? 'flex w-full' : `inline-flex max-w-full overflow-x-auto ${stretch ? 'max-sm:flex max-sm:basis-full' : ''}`;
        return `<span role="radiogroup" data-ui="radiogroup" data-name="${ui.esc(name)}" data-value="${ui.esc(value)}" class="${track} items-center gap-1 rounded-full ${fill.track} p-1">
            ${options.map((o) => {
                const on = o.value === value;
                const named = vertical || o.compact ? `aria-label="${ui.esc(o.label)}" ${o.disabled ? '' : `data-tip="${ui.esc(o.label)}"`} ${o.compact ? 'data-tip-collapse' : ''}` : '';
                const radio = `<button type="button" role="radio" data-ui="radio" data-value="${ui.esc(o.value)}" aria-checked="${on}" tabindex="${on ? 0 : -1}" ${named} ${o.disabled ? 'disabled' : ''} class="group flex ${full ? 'flex-1' : stretch ? 'max-sm:flex-1' : ''} items-center justify-center gap-2 whitespace-nowrap rounded-full ${vertical ? 'size-8' : 'px-3.5 py-1.5'} text-sm font-medium text-overlay1 transition-colors hover:text-text ${fill.on} aria-checked:text-text disabled:cursor-not-allowed disabled:opacity-50 ${ui.cls.focus}">${o.icon ? `<i data-icon="${o.icon}" class="size-4 group-aria-checked:text-mauve"></i>` : ''}${vertical ? '' : `<span ${o.compact ? 'data-label' : ''} class="${o.icon && o.compact ? 'folded:hidden' : ''}">${ui.esc(o.label)}</span>`}${o.count !== undefined ? `<span class="${ui.cls.count} ${fill.count} text-subtext0 group-aria-checked:bg-mauve/15 group-aria-checked:text-mauve">${o.count}</span>` : ''}</button>`;
                return vertical && o.disabled ? `<span data-tip="${ui.esc(o.label)}" class="inline-flex">${radio}</span>` : radio;
            }).join('')}
        </span>`;
    },

    choices({ name, value, options, columns = 1 }) {
        const grid = { 1: 'grid-cols-1', 2: 'grid-cols-1 sm:grid-cols-2', 3: 'grid-cols-1 sm:grid-cols-3' }[columns];
        return `<span role="radiogroup" data-ui="radiogroup" data-name="${ui.esc(name)}" data-value="${ui.esc(value)}" class="grid ${grid} gap-2">
            ${options.map((o) => {
                const on = o.value === value;
                return `<button type="button" role="radio" data-ui="radio" data-value="${ui.esc(o.value)}" aria-checked="${on}" tabindex="${on ? 0 : -1}" ${o.disabled ? 'disabled' : ''} class="group flex items-start gap-3 ${ui.cls.tile} p-3 text-left transition-colors hover:bg-surface0 aria-checked:bg-mauve/10 disabled:cursor-not-allowed disabled:opacity-50 ${ui.cls.focus}">
                    <span class="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface1 transition-colors group-aria-checked:bg-mauve"><span class="size-2 scale-0 rounded-full bg-crust transition-transform group-aria-checked:scale-100"></span></span>
                    <span class="min-w-0"><span class="flex items-center gap-2 text-sm font-medium text-text">${o.icon ? `<i data-icon="${o.icon}" class="size-4 text-overlay1 group-aria-checked:text-mauve"></i>` : ''}${ui.esc(o.label)}</span>${o.hint ? `<span class="mt-0.5 block text-xs text-overlay1">${ui.esc(o.hint)}</span>` : ''}</span>
                </button>`;
            }).join('')}
        </span>`;
    },

    select({ name, value = '', options, placeholder = 'Select', searchable = false, create, icon, pill = false, size = 'md', collapse = false, attrs = '' }) {
        const current = options.find((o) => o.value === value);
        ui.selectOptions[name] = { options, searchable: searchable || Boolean(create), create };
        const lead = current?.dot ? ui.dot(current.dot) : current?.icon ? `<i data-icon="${current.icon}" class="size-4 shrink-0 text-overlay1"></i>` : icon ? `<i data-icon="${icon}" class="size-4 shrink-0 text-overlay1"></i>` : '';
        const label = current ? current.label : placeholder;
        const sm = pill && size === 'sm';
        const shape = !pill ? 'w-full rounded-2xl gap-2.5 px-4 py-2.5 text-sm' : sm ? 'h-8 w-auto rounded-full gap-1.5 px-3 text-xs' : 'h-10 w-auto rounded-full gap-2.5 px-4 py-2.5 text-sm';
        const folded = collapse ? `folded:justify-center folded:px-0 ${sm ? 'folded:w-8' : 'folded:w-10'}` : '';
        const hide = collapse ? 'folded:hidden' : '';
        return `<button type="button" data-ui="select" data-name="${ui.esc(name)}" data-value="${ui.esc(value)}" ${collapse ? `data-tip="${ui.esc(label)}" data-tip-collapse` : ''} aria-haspopup="listbox" aria-expanded="false" class="flex ${shape} ${folded} items-center bg-surface0 text-left transition-colors hover:bg-surface1 aria-expanded:bg-surface1 ${ui.cls.focus} pointer-coarse:text-[16px]" ${attrs}>
            <span data-select-lead class="contents ${sm ? '[&_svg]:size-3.5' : ''}">${lead}</span>
            <span data-select-label ${collapse ? 'data-label' : ''} class="min-w-0 flex-1 truncate ${hide} ${current ? 'text-text' : 'text-overlay0'}">${ui.esc(label)}</span>
            <i data-icon="chevrons-up-down" class="${sm ? 'size-3.5' : 'size-4'} shrink-0 text-overlay1 ${hide}"></i>
        </button>`;
    },

    openSelect(button) {
        const name = button.dataset.name;
        const { options, searchable, create } = ui.selectOptions[name] || { options: [] };
        let query = '';
        let active = Math.max(0, options.findIndex((o) => o.value === button.dataset.value));
        button.setAttribute('aria-expanded', 'true');

        const matched = () => (query ? options.map((o) => ({ o, s: ui.fuzzy(query, `${o.label} ${o.hint || ''} ${o.value}`) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).map((x) => x.o) : options);
        const creatable = () => {
            const q = query.trim();
            return create && q && !options.some((o) => o.label.toLowerCase() === q.toLowerCase()) ? q : '';
        };
        const filtered = () => {
            const q = creatable();
            return q ? [...matched(), { value: q, label: `Add '${q}'`, icon: 'plus', create: true }] : matched();
        };
        const lead = (o) => (o.dot ? ui.dot(o.dot) : o.icon ? `<i data-icon="${o.icon}" class="size-4 shrink-0 text-overlay1"></i>` : '');

        const listHtml = () => {
            const items = filtered();
            if (!items.length) return '<li class="px-3 py-6 text-center text-sm text-overlay1">No matches</li>';
            return items.map((o, i) => {
                const selected = !o.create && o.value === button.dataset.value;
                return `<li role="option" aria-selected="${selected}" data-index="${i}" data-value="${ui.esc(o.value)}" ${o.create ? 'data-create' : ''} class="flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${i === active ? 'bg-surface0 text-text' : 'text-subtext0'}">
                    ${lead(o)}
                    <span class="min-w-0 flex-1"><span class="block truncate">${ui.esc(o.label)}</span>${o.hint ? `<span class="block truncate text-xs text-overlay1">${ui.esc(o.hint)}</span>` : ''}</span>
                    ${selected ? '<i data-icon="check" class="size-4 shrink-0 text-mauve"></i>' : ''}
                </li>`;
            }).join('');
        };

        const pop = ui.popover.open(button, `
            ${searchable ? `<span class="mb-1 block">${ui.search({ name: `${name}-search` })}</span>` : ''}
            <ul role="listbox" data-scroll class="max-h-72 overflow-y-auto">${listHtml()}</ul>`, {
            matchWidth: true,
            onClose: () => button.setAttribute('aria-expanded', 'false'),
        });
        const list = pop.querySelector('ul');
        const search = pop.querySelector('input');
        const redraw = () => {
            list.innerHTML = listHtml();
            ui.icons(list);
            list.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
        };
        const choose = async (value, adding = false) => {
            if (adding) {
                ui.popover.close();
                ui.cursor.busy(true);
                let made;
                try {
                    made = await create(value);
                } finally {
                    ui.cursor.busy(false);
                }
                button.focus();
                if (!made) return;
                if (!options.some((o) => o.value === made.value)) options.push(made);
                value = made.value;
            }
            const opt = options.find((o) => o.value === value);
            if (!opt) return;
            button.dataset.value = value;
            const label = button.querySelector('[data-select-label]');
            label.textContent = opt.label;
            label.classList.replace('text-overlay0', 'text-text');
            if (button.hasAttribute('data-tip-collapse')) button.dataset.tip = opt.label;
            const l = button.querySelector('[data-select-lead]');
            if (opt.dot || opt.icon) { l.innerHTML = lead(opt); ui.icons(l); }
            ui.popover.close();
            button.focus();
            ui.emit(button, value);
        };
        list.addEventListener('mousemove', (e) => {
            const li = e.target.closest('[data-index]');
            if (li && Number(li.dataset.index) !== active) {
                active = Number(li.dataset.index);
                redraw();
            }
        });
        list.addEventListener('click', (e) => {
            const li = e.target.closest('[data-value]');
            if (li) choose(li.dataset.value, li.hasAttribute('data-create'));
        });
        const keys = (e) => {
            const items = filtered();
            if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(items.length - 1, active + 1); redraw(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); redraw(); }
            else if (e.key === 'Enter' && items[active]) { e.preventDefault(); choose(items[active].value, Boolean(items[active].create)); }
        };
        (search || list).addEventListener('keydown', keys);
        if (search) {
            search.addEventListener('input', () => {
                query = search.value;
                active = 0;
                redraw();
            });
            search.focus();
        } else {
            list.tabIndex = -1;
            list.focus({ preventScroll: true });
        }
    },

    datePicker({ name, value = '', placeholder = 'Pick a date', pill = false, attrs = '' }) {
        return `<button type="button" data-ui="date" data-name="${ui.esc(name)}" data-value="${ui.esc(value)}" aria-haspopup="dialog" aria-expanded="false" class="flex ${pill ? 'h-10 w-auto rounded-full' : 'w-full rounded-2xl'} items-center gap-2.5 bg-surface0 px-4 py-2.5 text-left text-sm transition-colors hover:bg-surface1 aria-expanded:bg-surface1 ${ui.cls.focus} pointer-coarse:text-[16px]" ${attrs}>
            <i data-icon="calendar" class="size-4 shrink-0 text-overlay1"></i>
            <span data-date-label data-placeholder="${ui.esc(placeholder)}" class="min-w-0 flex-1 truncate ${value ? 'text-text' : 'text-overlay0'}">${value ? ui.fmtDate(value) : ui.esc(placeholder)}</span>
        </button>`;
    },

    fmtDate(v) {
        return new Date(`${v}T00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    },

    fmtRange(from, to) {
        const span = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        return span.formatRange(new Date(`${from}T00:00`), new Date(`${to}T00:00`));
    },

    ymd(d) {
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    },

    openDate(button) {
        const value = button.dataset.value;
        let month = value ? new Date(`${value}T00:00`) : new Date();
        month = new Date(month.getFullYear(), month.getMonth(), 1);
        let view = 'days';
        button.setAttribute('aria-expanded', 'true');
        const pop = ui.popover.open(button, '', { width: 296, onClose: () => button.setAttribute('aria-expanded', 'false') });

        const draw = () => {
            const now = new Date();
            const today = ui.ymd(now);
            const chosen = button.dataset.value ? new Date(`${button.dataset.value}T00:00`) : null;
            const y = month.getFullYear();
            const first = y - 4;
            const cell = (label, attr, on, current) => `<button type="button" ${attr} class="h-15 rounded-2xl text-sm tabular-nums transition-colors ${on ? 'bg-mauve font-medium text-crust' : current ? 'text-mauve hover:bg-surface0' : 'text-text hover:bg-surface0'}">${label}</button>`;
            let title;
            let body;
            if (view === 'days') {
                const start = new Date(y, month.getMonth(), 1 - month.getDay());
                const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
                const day = (d) => {
                    const v = ui.ymd(d);
                    const tone = v === button.dataset.value ? 'bg-mauve font-medium text-crust'
                        : v === today ? 'text-mauve hover:bg-surface0'
                        : d.getMonth() === month.getMonth() ? 'text-text hover:bg-surface0' : 'text-overlay0 hover:bg-surface0';
                    return `<button type="button" data-set="${v}" class="h-9 rounded-full text-sm tabular-nums transition-colors ${tone}">${d.getDate()}</button>`;
                };
                title = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
                body = `<div class="mb-1 grid grid-cols-7 text-center text-[11px] text-overlay0">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<span class="py-1">${d}</span>`).join('')}</div>
                    <div class="grid grid-cols-7 gap-0.5">${days.map(day).join('')}</div>`;
            } else if (view === 'months') {
                title = String(y);
                body = `<div class="grid grid-cols-3 gap-1">${Array.from({ length: 12 }, (_, m) => cell(new Date(y, m, 1).toLocaleDateString(undefined, { month: 'short' }), `data-month="${m}"`, chosen?.getFullYear() === y && chosen.getMonth() === m, now.getFullYear() === y && now.getMonth() === m)).join('')}</div>`;
            } else {
                title = `${first} to ${first + 11}`;
                body = `<div class="grid grid-cols-3 gap-1">${Array.from({ length: 12 }, (_, i) => cell(first + i, `data-year="${first + i}"`, chosen?.getFullYear() === first + i, now.getFullYear() === first + i)).join('')}</div>`;
            }
            const up = view !== 'years';
            const step = { days: 'month', months: 'year', years: 'decade' }[view];
            pop.innerHTML = `<div class="p-1.5">
                <div class="mb-2 flex items-center gap-1">
                    ${up ? `<button type="button" data-up class="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-full px-2 text-left font-display text-sm font-medium text-text transition-colors hover:bg-surface0 ${ui.cls.focus}"><span class="truncate">${title}</span><i data-icon="chevron-down" class="size-3.5 shrink-0 text-overlay1"></i></button>` : `<span class="flex-1 px-2 font-display text-sm font-medium text-text">${title}</span>`}
                    ${ui.iconButton('chevron-left', { tip: `Previous ${step}`, size: 'sm', attrs: 'data-nav="-1"' })}${ui.iconButton('chevron-right', { tip: `Next ${step}`, size: 'sm', attrs: 'data-nav="1"' })}
                </div>
                ${body}
                <div class="mt-2 flex justify-between">${ui.button('Clear', { variant: 'ghost', size: 'sm', attrs: 'data-set=""' })}${ui.button('Today', { variant: 'ghost', size: 'sm', attrs: `data-set="${today}"` })}</div>
            </div>`;
            ui.icons(pop);
        };
        pop.addEventListener('click', (e) => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.nav) {
                const n = Number(b.dataset.nav);
                const by = { days: [0, n], months: [n, 0], years: [12 * n, 0] }[view];
                month = new Date(month.getFullYear() + by[0], month.getMonth() + by[1], 1);
            } else if (b.hasAttribute('data-up')) view = view === 'days' ? 'months' : 'years';
            else if (b.dataset.month) {
                month = new Date(month.getFullYear(), Number(b.dataset.month), 1);
                view = 'days';
            } else if (b.dataset.year) {
                month = new Date(Number(b.dataset.year), month.getMonth(), 1);
                view = 'months';
            } else if (b.dataset.set !== undefined) {
                const v = b.dataset.set;
                button.dataset.value = v;
                const label = button.querySelector('[data-date-label]');
                label.textContent = v ? ui.fmtDate(v) : label.dataset.placeholder;
                label.classList.toggle('text-overlay0', !v);
                label.classList.toggle('text-text', !!v);
                ui.popover.close();
                button.focus();
                ui.emit(button, v);
                return;
            } else return;
            draw();
        });
        draw();
    },

    menu(anchor, items, { align = 'end' } = {}) {
        anchor.setAttribute('aria-expanded', 'true');
        const el = ui.popover.open(anchor, items.map((item, i) => (item === '-' ? '<span class="my-1 block h-px"></span>' : `
            <button type="button" data-menu-index="${i}" ${item.disabled ? 'disabled' : ''} class="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${item.danger ? 'text-red hover:bg-red/15' : 'text-subtext0 hover:bg-surface0 hover:text-text'}">
                <i data-icon="${item.icon}" class="size-4 shrink-0"></i><span class="min-w-0 flex-1"><span class="block">${ui.esc(item.label)}</span>${item.hint ? `<span class="block text-xs text-overlay1">${ui.esc(item.hint)}</span>` : ''}</span>${item.keys ? `<span class="flex gap-1">${ui.kbd(item.keys)}</span>` : ''}
            </button>`)).join(''), { align, width: 260, onClose: () => anchor.setAttribute('aria-expanded', 'false') });
        el.addEventListener('click', (e) => {
            const b = e.target.closest('[data-menu-index]');
            if (!b) return;
            ui.popover.close();
            items[Number(b.dataset.menuIndex)].onSelect?.();
        });
        return el;
    },

    banner({ tone = 'blue', icon = 'info', title = '', body = '', actions = '' }) {
        return `<div class="flex flex-wrap items-start gap-3 rounded-2xl bg-${tone}/10 p-4 text-sm">
            <i data-icon="${icon}" class="mt-0.5 size-4 shrink-0 text-${tone}"></i>
            <div class="min-w-48 flex-1">${title ? `<p class="font-medium text-${tone}">${ui.esc(title)}</p>` : ''}${body ? `<p class="${title ? 'mt-0.5' : ''} text-subtext0">${body}</p>` : ''}</div>
            ${actions ? `<div class="flex flex-wrap gap-2">${actions}</div>` : ''}
        </div>`;
    },

    meter(pct, tone = 'mauve', h = 'h-2') {
        return `<span class="block ${h} overflow-hidden rounded-full bg-surface0"><span class="block h-full rounded-full bg-${tone} transition-[width] duration-300" style="width:${Math.min(100, Math.max(0, pct))}%"></span></span>`;
    },

    empty({ icon, title, hint = '', action = '', fill = true }) {
        return `<div class="flex ${fill ? 'h-full' : ''} min-h-40 flex-col items-center justify-center gap-3 p-6 text-center">
            <span class="flex size-12 items-center justify-center rounded-full bg-surface0 text-overlay1"><i data-icon="${icon}" class="size-5"></i></span>
            <p class="font-display text-[16px] text-text">${ui.esc(title)}</p>
            ${hint ? `<p class="max-w-sm text-sm text-overlay1">${hint}</p>` : ''}
            ${action}
        </div>`;
    },

    fileButton({ name, label = 'Choose files', accept = '', multiple = false, icon = 'paperclip', variant = 'secondary', size = 'md' }) {
        return `<span class="inline-flex">${ui.button(label, { icon, variant, size, attrs: 'data-ui="file"' })}<input type="file" hidden name="${ui.esc(name)}" data-file="${ui.esc(name)}" ${accept ? `accept="${ui.esc(accept)}"` : ''} ${multiple ? 'multiple' : ''}></span>`;
    },

    dropZone({ name, title = 'Drop files here', hint = '', accept = '', multiple = false }) {
        return `<div data-drop data-name="${ui.esc(name)}" data-accept="${ui.esc(accept)}" ${multiple ? 'data-multiple' : ''} class="flex flex-col items-center justify-center gap-3 rounded-2xl bg-surface0/50 p-6 text-center ring-2 ring-transparent transition-colors ring-inset data-[over=true]:bg-mauve/10 data-[over=true]:ring-mauve/40">
            <span class="pointer-events-none flex size-12 items-center justify-center rounded-full bg-surface0 text-overlay1"><i data-icon="upload" class="size-5"></i></span>
            <span class="pointer-events-none"><span class="block text-sm text-text">${ui.esc(title)}</span>${hint ? `<span class="block text-xs text-overlay1">${ui.esc(hint)}</span>` : ''}</span>
            ${ui.fileButton({ name, label: 'Browse', accept, multiple, icon: 'folder-open', size: 'sm' })}
        </div>`;
    },

    accepts(file, accept) {
        if (!accept) return true;
        return accept.split(',').map((a) => a.trim().toLowerCase()).some((a) => (a.startsWith('.') ? file.name.toLowerCase().endsWith(a) : a.endsWith('/*') ? file.type.startsWith(a.slice(0, -1)) : file.type === a));
    },

    takeFiles(host, list) {
        const files = [...list];
        const ok = files.filter((f) => ui.accepts(f, host.dataset.accept));
        const keep = host.hasAttribute('data-multiple') ? ok : ok.slice(0, 1);
        const rejected = files.filter((f) => !ok.includes(f)).map((f) => f.name);
        const extra = ok.filter((f) => !keep.includes(f)).map((f) => f.name);
        if (rejected.length) ui.toast(`Skipped ${rejected.join(', ')}. Accepts ${host.dataset.accept.split(',').join(', ')}`, { kind: 'warning', icon: 'file-x' });
        if (extra.length) ui.toast(`Skipped ${extra.join(', ')}. One file at a time`, { kind: 'warning', icon: 'file-x' });
        if (keep.length) ui.emit(host, keep);
    },

    initFiles() {
        document.addEventListener('change', (e) => {
            const input = e.target.closest?.('input[type=file][data-file]');
            if (!input) return;
            const zone = input.closest('[data-drop]');
            ui.takeFiles(zone || { dataset: { accept: input.accept, name: input.dataset.file }, hasAttribute: () => input.multiple, dispatchEvent: (ev) => input.dispatchEvent(ev) }, input.files);
            input.value = '';
        });

        const files = (e) => e.dataTransfer?.types.includes('Files');
        document.addEventListener('dragover', (e) => {
            if (!files(e)) return;
            e.preventDefault();
            const zone = e.target.closest?.('[data-drop]');
            e.dataTransfer.dropEffect = zone ? 'copy' : 'none';
            document.querySelectorAll('[data-drop][data-over="true"]').forEach((z) => { if (z !== zone) z.dataset.over = 'false'; });
            if (zone) zone.dataset.over = 'true';
        });
        document.addEventListener('dragleave', (e) => {
            const zone = e.target.closest?.('[data-drop]');
            if (zone && !zone.contains(e.relatedTarget)) zone.dataset.over = 'false';
        });
        document.addEventListener('drop', (e) => {
            if (!files(e)) return;
            e.preventDefault();
            const zone = e.target.closest?.('[data-drop]');
            if (!zone) return;
            zone.dataset.over = 'false';
            ui.takeFiles(zone, e.dataTransfer.files);
        });
    },

    confirm({ title, message, confirmLabel = 'Confirm', danger = false, icon = 'circle-help', extra = '' }) {
        return new Promise((resolve) => {
            let answered = false;
            const m = ui.modal.open({
                title,
                icon,
                tone: danger ? 'red' : 'mauve',
                size: 'sm',
                body: `<p class="text-sm leading-relaxed text-subtext0">${message}</p>${extra}`,
                footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-confirm="no"' })}${ui.button(confirmLabel, { variant: danger ? 'danger' : 'primary', attrs: 'data-confirm="yes"' })}`,
                onClose: () => { if (!answered) resolve({ ok: false, el: m.el }); },
            });
            m.el.addEventListener('click', (e) => {
                const b = e.target.closest('[data-confirm]');
                if (!b) return;
                answered = true;
                const ok = b.dataset.confirm === 'yes';
                const el = m.el;
                m.close();
                resolve({ ok, el });
            });
        });
    },

    initDelegation() {
        // WebKit bug 138816: iOS applies :active on touch only when a touchstart listener exists.
        document.addEventListener('touchstart', () => {}, { passive: true });

        document.addEventListener('click', (e) => {
            const control = e.target.closest('[data-ui]');
            if (control && !control.hasAttribute('disabled')) ui.handleControl(control, e);
            const trigger = e.target.closest('[data-action]');
            if (trigger && !trigger.hasAttribute('disabled')) {
                const fn = ui.actions[trigger.dataset.action];
                if (fn) {
                    e.preventDefault();
                    fn(trigger, e);
                }
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                ui.tooltip.hide();
                if (ui.popover.close()) return;
                if (ui.toasts.open) return ui.toasts.setOpen(false);
                const top = ui.modal.stack.at(-1);
                if (top && top.dismissible) top.close();
                return;
            }
            if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.target.matches?.('[data-number] input')) {
                e.preventDefault();
                ui.stepNumber(e.target, e.key === 'ArrowUp' ? 1 : -1);
                return;
            }
            const control = e.target.closest?.('[data-ui="radio"]');
            if (control && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
                e.preventDefault();
                const radios = [...control.closest('[role="radiogroup"]').querySelectorAll('[role="radio"]:not([disabled])')];
                const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
                const next = radios[(radios.indexOf(control) + step + radios.length) % radios.length];
                next.focus();
                ui.handleControl(next, e);
            }
        });

        document.addEventListener('input', (e) => {
            if (e.target.matches('[data-number] input')) {
                const [whole, ...frac] = e.target.value.replace(/[^\d.]/g, '').split('.');
                const clean = `${/^\s*-/.test(e.target.value) ? '-' : ''}${whole}${frac.length ? `.${frac.join('')}` : ''}`;
                if (clean !== e.target.value) e.target.value = clean;
            }
            if (e.target.matches('input[data-name], textarea[data-name]')) ui.emit(e.target, e.target.value);
        });

        let pasted = '';
        document.addEventListener('paste', (e) => { pasted = e.clipboardData?.getData('text/plain') || ''; }, true);
        document.addEventListener('paste', (e) => {
            if (e.defaultPrevented || !pasted || e.target.readOnly || !e.target.matches?.('textarea, input:not([type]), input[type=text], input[type=search], input[type=url], input[type=email], input[type=tel], input[type=password]')) return;
            e.preventDefault();
            document.execCommand('insertText', false, pasted);
        });

        document.addEventListener('pointerdown', (e) => {
            const grip = e.target.closest('[data-ui="grip"]');
            if (!grip) return;
            const ta = grip.parentElement.querySelector('textarea');
            e.preventDefault();
            grip.setPointerCapture(e.pointerId);
            const y0 = e.clientY;
            const h0 = ta.offsetHeight;
            const move = (ev) => { ta.style.height = `${Math.max(80, h0 + ev.clientY - y0)}px`; };
            const up = () => {
                grip.removeEventListener('pointermove', move);
                grip.removeEventListener('pointerup', up);
                grip.removeEventListener('pointercancel', up);
            };
            grip.addEventListener('pointermove', move);
            grip.addEventListener('pointerup', up);
            grip.addEventListener('pointercancel', up);
        });
    },

    handleControl(control, e) {
        const kind = control.dataset.ui;
        if (kind === 'checkbox' || kind === 'switch') {
            const checked = control.getAttribute('aria-checked') !== 'true';
            control.setAttribute('aria-checked', String(checked));
            ui.emit(control, checked);
        } else if (kind === 'radio') {
            const group = control.closest('[role="radiogroup"]');
            group.querySelectorAll('[role="radio"]').forEach((r) => {
                r.setAttribute('aria-checked', String(r === control));
                r.tabIndex = r === control ? 0 : -1;
            });
            group.dataset.value = control.dataset.value;
            ui.emit(group, control.dataset.value);
        } else if (kind === 'select') {
            e.preventDefault();
            ui.openSelect(control);
        } else if (kind === 'date') {
            e.preventDefault();
            ui.openDate(control);
        } else if (kind === 'file') {
            control.nextElementSibling.click();
        } else if (kind === 'step') {
            ui.stepNumber(control.closest('[data-number]').querySelector('input'), Number(control.dataset.step));
        } else if (kind === 'reveal') {
            const input = control.closest('.relative').querySelector('input');
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            control.innerHTML = `<i data-icon="${show ? 'eye-off' : 'eye'}" class="size-4"></i>`;
            control.dataset.tip = show ? 'Hide' : 'Show';
            ui.icons(control);
        }
    },

    emit(el, value) {
        el.dispatchEvent(new CustomEvent('ui-change', { bubbles: true, detail: { name: el.dataset.name, value } }));
    },

    layer() {
        return document.fullscreenElement || document.getElementById('layer-root');
    },

    scheme(el) {
        const scope = el.closest('.dark, .light');
        return scope && scope !== document.documentElement ? (scope.classList.contains('light') ? 'light' : 'dark') : '';
    },

    popover: {
        current: null,

        open(anchor, html, { matchWidth = false, align = 'start', onClose, width } = {}) {
            ui.popover.close();
            ui.tooltip.hide();
            const el = document.createElement('div');
            el.className = `fixed z-[70] rounded-2xl bg-mantle p-1.5 ring-1 ring-surface0 [animation:pop-in_.12s_ease-out] ${ui.scheme(anchor)}`;
            el.innerHTML = html;
            ui.layer().appendChild(el);
            const r = anchor.getBoundingClientRect();
            const w = width || (matchWidth ? Math.max(r.width, 220) : el.offsetWidth);
            el.style.width = `${Math.min(w, innerWidth - 16)}px`;
            const place = () => {
                const left = align === 'end' ? r.right - el.offsetWidth : r.left;
                el.style.left = `${Math.max(8, Math.min(left, innerWidth - el.offsetWidth - 8))}px`;
                const below = r.bottom + 6;
                el.style.top = below + el.offsetHeight > innerHeight - 8 && r.top - el.offsetHeight - 6 > 8 ? `${r.top - el.offsetHeight - 6}px` : `${below}px`;
            };
            ui.icons(el);
            place();
            new ResizeObserver(place).observe(el);
            const outside = (e) => {
                if (!el.contains(e.target) && !anchor.contains(e.target)) ui.popover.close();
            };
            const listening = new AbortController();
            setTimeout(() => document.addEventListener('pointerdown', outside, { signal: listening.signal }), 0);
            ui.popover.current = { el, close: () => { listening.abort(); el.remove(); onClose?.(); } };
            return el;
        },

        close() {
            if (!ui.popover.current) return false;
            const c = ui.popover.current;
            ui.popover.current = null;
            c.close();
            return true;
        },
    },

    tooltip: {
        el: null,
        timer: null,
        warmUntil: 0,
        target: null,
        watch: null,
        pointer: { x: 0, y: 0 },

        init() {
            document.addEventListener('pointermove', (e) => {
                ui.tooltip.pointer = { x: e.clientX, y: e.clientY };
            }, { passive: true });
            document.addEventListener('pointerover', (e) => {
                if (e.pointerType !== 'mouse') return;
                const t = e.target.closest('[data-tip]');
                if (t === ui.tooltip.target) return;
                if (!t) { ui.tooltip.hide(); return; }
                ui.tooltip.schedule(t);
            });
            document.addEventListener('pointerout', (e) => {
                const t = ui.tooltip.target;
                if (t && !t.contains(e.relatedTarget)) ui.tooltip.hide();
            });
            document.addEventListener('focusin', (e) => {
                const t = e.target.closest?.('[data-tip]');
                if (t && e.target.matches(':focus-visible')) ui.tooltip.show(t, false);
            });
            document.addEventListener('focusout', () => ui.tooltip.hide());
            document.addEventListener('pointerdown', () => ui.tooltip.hide(), true);
            document.addEventListener('scroll', (e) => {
                const t = ui.tooltip.target;
                if (t && (e.target === document || e.target.contains(t))) ui.tooltip.hide();
            }, { capture: true, passive: true });
        },

        schedule(t) {
            clearTimeout(ui.tooltip.timer);
            ui.tooltip.target = t;
            const delay = Date.now() < ui.tooltip.warmUntil ? 0 : 450;
            ui.tooltip.timer = setTimeout(() => ui.tooltip.show(t, true), delay);
        },

        show(t, atPointer) {
            clearTimeout(ui.tooltip.timer);
            ui.tooltip.watch?.disconnect();
            if (ui.tooltip.el) ui.tooltip.el.remove();
            if (ui.popover.current || !t.dataset.tip) return;
            if (t.hasAttribute('data-tip-collapse') && t.querySelector('[data-label]')?.checkVisibility()) return;
            if (t.hasAttribute('data-tip-truncate') && t.scrollWidth <= t.clientWidth && t.scrollHeight <= t.clientHeight) return;
            ui.tooltip.target = t;
            const el = document.createElement('div');
            el.setAttribute('role', 'tooltip');
            el.className = `pointer-events-none fixed z-[90] max-w-[min(32rem,calc(100vw-16px))] ${t.hasAttribute('data-tip-truncate') ? 'wrap-anywhere rounded-xl' : 'truncate rounded-full'} bg-crust px-2.5 py-1 text-xs text-text ring-1 ring-surface1 [animation:fade-in_.1s_ease-out] ${ui.scheme(t)}`;
            el.textContent = t.dataset.tip;
            ui.layer().appendChild(el);
            ui.tooltip.el = el;
            const r = t.getBoundingClientRect();
            const p = { ...ui.tooltip.pointer };
            const place = () => {
                if (atPointer) {
                    const w = el.offsetWidth;
                    const h = el.offsetHeight;
                    const left = p.x + 14 + w > innerWidth - 8 ? p.x - 14 - w : p.x + 14;
                    const top = p.y + 18 + h > innerHeight - 8 ? p.y - 12 - h : p.y + 18;
                    el.style.left = `${Math.max(8, left)}px`;
                    el.style.top = `${Math.max(8, top)}px`;
                    return;
                }
                const side = t.dataset.tipSide || 'top';
                const gap = 8;
                let top;
                let left;
                if (side === 'right' || side === 'left') {
                    top = r.top + r.height / 2 - el.offsetHeight / 2;
                    left = side === 'right' ? r.right + gap : r.left - el.offsetWidth - gap;
                } else {
                    left = r.left + r.width / 2 - el.offsetWidth / 2;
                    top = side === 'bottom' || r.top - el.offsetHeight - gap < 8 ? r.bottom + gap : r.top - el.offsetHeight - gap;
                }
                el.style.left = `${Math.max(8, Math.min(left, innerWidth - el.offsetWidth - 8))}px`;
                el.style.top = `${Math.max(8, top)}px`;
            };
            requestAnimationFrame(place);
            ui.tooltip.watch = new MutationObserver(() => {
                if (!t.dataset.tip) return ui.tooltip.hide();
                el.textContent = t.dataset.tip;
                place();
            });
            ui.tooltip.watch.observe(t, { attributes: true, attributeFilter: ['data-tip'] });
        },

        hide() {
            clearTimeout(ui.tooltip.timer);
            ui.tooltip.watch?.disconnect();
            if (ui.tooltip.el) {
                ui.tooltip.el.remove();
                ui.tooltip.el = null;
                ui.tooltip.warmUntil = Date.now() + 400;
            }
            ui.tooltip.target = null;
        },
    },

    modal: {
        stack: [],
        shut: [],

        push(entry) {
            entry.opener = document.activeElement;
            ui.modal.stack.push(entry);
            ui.modal.shield();
        },

        drop(entry, onClose) {
            ui.modal.stack.splice(ui.modal.stack.indexOf(entry), 1);
            ui.modal.shield();
            onClose?.();
            entry.opener?.focus?.({ preventScroll: true });
            document.dispatchEvent(new Event('ui-overlay-close'));
        },

        shield() {
            ui.modal.shut.forEach((s) => { s.inert = false; });
            ui.modal.shut = [];
            for (let n = ui.modal.stack.at(-1)?.el; n && n !== document.body; n = n.parentElement) {
                for (const s of n.parentElement.children) if (s !== n && s.id !== 'toasts' && !s.inert) ui.modal.shut.push(Object.assign(s, { inert: true }));
            }
        },

        open({ title, icon, tone = 'mauve', subtitle = '', body = '', footer = '', size = 'md', dismissible = true, onClose }) {
            ui.tooltip.hide();
            const sizes = { sm: 'md:max-w-md', md: 'md:max-w-2xl', lg: 'md:max-w-4xl', xl: 'md:max-w-6xl 3xl:max-w-[100rem]' };
            const root = document.createElement('div');
            root.className = 'fixed inset-0 z-50 flex items-end justify-center bg-crust/70 backdrop-blur-sm md:items-center md:p-6 [animation:fade-in_.15s_ease-out]';
            root.innerHTML = `
                <section role="dialog" aria-modal="true" class="flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-mantle md:max-h-[86dvh] md:rounded-3xl ${sizes[size]} max-md:[animation:sheet-in_.2s_ease-out] md:[animation:pop-in_.15s_ease-out]">
                    <header class="flex shrink-0 items-center gap-3 px-5 pt-5 pb-3 md:px-6 md:pt-6">
                        ${icon ? `<span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-${tone}/15 text-${tone}"><i data-icon="${icon}" class="size-5"></i></span>` : ''}
                        <div class="min-w-0 flex-1"><h2 class="truncate font-display text-lg font-medium text-text">${ui.esc(title)}</h2>${subtitle ? `<p class="truncate text-sm text-overlay1">${subtitle}</p>` : ''}</div>
                        ${dismissible ? ui.iconButton('x', { tip: 'Close', attrs: 'data-modal-close' }) : ''}
                    </header>
                    <div data-modal-body data-scroll class="min-h-0 flex-1 overflow-y-auto px-5 pb-4 md:px-6">${body}</div>
                    ${footer ? `<footer class="flex shrink-0 flex-wrap items-center justify-end gap-2 px-5 py-4 md:px-6">${footer}</footer>` : ''}
                </section>`;
            ui.layer().appendChild(root);
            const entry = {
                el: root.firstElementChild,
                dismissible,
                close() {
                    if (!root.isConnected) return;
                    ui.popover.close();
                    root.remove();
                    ui.modal.drop(entry, onClose);
                },
            };
            ui.modal.push(entry);
            root.addEventListener('pointerdown', (e) => {
                if (e.target === root && dismissible) entry.close();
            });
            root.querySelector('[data-modal-close]')?.addEventListener('click', () => entry.close());
            ui.icons(root);
            root.querySelector('[autofocus]')?.focus();
            return entry;
        },
    },

    toasts: {
        host: null,
        list: null,
        items: [],
        open: false,
        held: new Set(),
        kinds: {
            info: { tile: 'bg-surface1 text-text', ring: 'ring-1 ring-surface1', icon: 'info', timeout: 3500 },
            success: { tile: 'bg-green/15 text-green', ring: 'ring-1 ring-green/50', icon: 'circle-check', timeout: 3500 },
            warning: { tile: 'bg-peach/15 text-peach', ring: 'ring-1 ring-peach/50', icon: 'triangle-alert', timeout: 5000 },
            error: { tile: 'bg-red/15 text-red', ring: 'ring-1 ring-red/50', icon: 'circle-alert', timeout: 6000 },
            fatal: { tile: 'bg-red/15 text-red', ring: 'ring-2 ring-red', icon: 'octagon-alert', timeout: 0 },
            action: { tile: 'bg-yellow/15 text-yellow', ring: 'ring-1 ring-yellow/50', icon: 'bell-ring', timeout: 0 },
        },

        init() {
            const T = ui.toasts;
            const host = document.createElement('section');
            host.id = 'toasts';
            host.hidden = true;
            host.setAttribute('aria-label', 'Notifications');
            host.className = 'group/toasts pointer-events-none fixed inset-x-3 bottom-3 z-[80] flex flex-col md:inset-x-auto md:right-5 md:bottom-5 md:w-[28rem] data-[open]:pointer-events-auto';
            host.innerHTML = `
                <header class="mb-2 hidden items-center gap-2 group-data-[many]/toasts:group-data-[open]/toasts:flex"><span data-toast-count class="rounded-full bg-surface0 px-3 py-1.5 text-xs font-medium text-subtext0 ring-1 ring-surface1"></span><span class="ml-auto">${ui.button('Clear all', { size: 'sm', attrs: 'data-toast-clear' })}</span></header>
                <div class="relative">
                    <button type="button" data-toast-more class="pointer-events-auto absolute -top-2 -left-2 z-[100] hidden h-5 min-w-5 items-center justify-center rounded-full bg-surface1 px-1.5 font-mono text-[11px] text-text tabular-nums ring-2 ring-crust group-data-[many]/toasts:flex group-data-[open]/toasts:hidden! ${ui.cls.focus}"></button>
                    <ol data-toast-list data-scroll class="relative transition-[height] duration-200 group-data-[open]/toasts:pointer-events-auto group-data-[open]/toasts:-m-0.5 group-data-[open]/toasts:flex group-data-[open]/toasts:max-h-[min(70dvh,40rem)] group-data-[open]/toasts:flex-col group-data-[open]/toasts:gap-2 group-data-[open]/toasts:overflow-y-auto group-data-[open]/toasts:p-0.5"></ol>
                </div>`;
            ui.layer().appendChild(host);
            T.host = host;
            T.list = host.querySelector('[data-toast-list]');
            host.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { T.held.add('hover'); T.setOpen(true); } });
            host.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { T.held.delete('hover'); T.setOpen(false); } });
            host.addEventListener('focusin', () => { T.held.add('focus'); T.setOpen(true); });
            host.addEventListener('focusout', (e) => {
                if (host.contains(e.relatedTarget)) return;
                T.held.delete('focus');
                T.setOpen(false);
            });
            host.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse' && !e.target.closest('button')) T.setOpen(!T.open); });
            host.addEventListener('click', (e) => {
                if (e.target.closest('[data-toast-clear]')) T.clear();
                else if (e.target.closest('[data-toast-more]')) T.setOpen(true);
            });
            document.addEventListener('pointerdown', (e) => { if (T.open && !host.contains(e.target)) T.setOpen(false); }, true);
            document.addEventListener('visibilitychange', () => T.resume());
        },

        paused: () => ui.toasts.held.size > 0 || ui.toasts.open || document.hidden,

        resume() {
            ui.toasts.items.forEach((t) => t.wait());
        },

        setOpen(on) {
            const T = ui.toasts;
            on = on && T.items.length > 1;
            if (T.open === on) return;
            T.open = on;
            T.host.toggleAttribute('data-open', on);
            T.layout();
            T.resume();
            if (on) T.list.scrollTop = T.list.scrollHeight;
            if (on && document.activeElement === T.host.querySelector('[data-toast-more]')) T.items[0].li.querySelector('button').focus();
        },

        clear() {
            ui.toasts.dismiss(ui.toasts.items);
        },

        dismiss(entries) {
            const T = ui.toasts;
            const leaving = entries.filter((t) => T.items.includes(t));
            if (!leaving.length) return;
            const heights = T.open ? leaving.map((t) => t.li.offsetHeight) : [];
            const focused = leaving.some((t) => t.li.contains(document.activeElement));
            T.items = T.items.filter((t) => !leaving.includes(t));
            if (focused) T.items[0]?.li.querySelector('button').focus();
            leaving.forEach((t, i) => {
                clearTimeout(t.timer);
                t.li.style.pointerEvents = 'none';
                if (T.open) Object.assign(t.li.style, { height: `${heights[i]}px`, overflow: 'hidden' });
            });
            if (T.open) T.list.getBoundingClientRect();
            leaving.forEach((t) => {
                Object.assign(t.li.style, T.open
                    ? { height: '0px', opacity: '0', [t.li.nextElementSibling ? 'marginBottom' : 'marginTop']: '-8px' }
                    : { opacity: '0', transform: 'translateY(12px)' });
            });
            setTimeout(() => {
                leaving.forEach((t) => t.li.remove());
                if (!T.items.length) T.host.hidden = true;
            }, 200);
            if (!T.items.length) T.setOpen(false);
            T.layout();
        },

        layout() {
            const T = ui.toasts;
            const n = T.items.length;
            T.host.toggleAttribute('data-many', n > 1);
            T.host.querySelector('[data-toast-count]').textContent = `${n} notifications`;
            const more = T.host.querySelector('[data-toast-more]');
            more.textContent = `+${n - 1}`;
            more.setAttribute('aria-label', `Show ${n - 1} more`);
            const h = T.items[0]?.li.firstElementChild.offsetHeight || 0;
            T.items.forEach((t, i) => {
                const d = Math.min(i, 2);
                t.li.toggleAttribute('data-behind', !T.open && i > 0);
                Object.assign(t.li.style, T.open ? { position: '', inset: '', transform: '', opacity: '', height: '', zIndex: '' } : {
                    position: 'absolute',
                    inset: 'auto 0 0 0',
                    transform: d ? `translateY(${-10 * d}px) scale(${1 - 0.05 * d})` : '',
                    opacity: i > 2 ? '0' : '1',
                    height: i ? `${h}px` : '',
                    zIndex: String(n - i),
                });
            });
            T.list.style.height = T.open ? '' : `${h}px`;
        },
    },

    toast(message, { kind = 'info', icon, action, timeout } = {}) {
        const T = ui.toasts;
        if (!T.host) T.init();
        const same = T.items.find((t) => t.kind === kind && t.message === message);
        if (same) {
            same.bump();
            return same;
        }
        const k = T.kinds[kind];
        const wait = timeout ?? k.timeout;
        const closable = !wait || kind === 'error';
        const li = document.createElement('li');
        li.className = 'group/t pointer-events-auto origin-top transition-[transform,opacity,height,margin] duration-200 ease-out';
        li.innerHTML = `<div class="flex min-h-12 items-center gap-3 overflow-hidden rounded-2xl bg-surface0 p-2 text-sm text-text ${k.ring} [animation:toast-in_.18s_ease-out]">
            <span class="grid size-8 shrink-0 place-items-center rounded-xl transition-opacity group-data-[behind]/t:opacity-0 ${k.tile}"><i data-icon="${icon || k.icon}" class="size-4"></i></span>
            <span data-tip="${ui.esc(message)}" data-tip-truncate class="line-clamp-2 min-w-0 flex-1 transition-opacity group-data-[behind]/t:opacity-0">${ui.esc(message)}</span>
            <span data-toast-times hidden class="shrink-0 font-mono text-xs text-overlay1 tabular-nums"></span>
            <span class="flex shrink-0 items-center gap-1 transition-opacity group-data-[behind]/t:opacity-0">
                ${action ? `<button type="button" data-toast-action class="h-8 rounded-full px-3 text-xs font-medium text-mauve transition-colors hover:bg-surface1 ${ui.cls.focus}">${ui.esc(action.label)}</button>` : ''}
                <span class="${closable ? '' : 'hidden group-data-[open]/toasts:inline-flex'}">${ui.iconButton('x', { tip: 'Dismiss', size: 'sm', variant: 'inset', attrs: 'data-toast-close' })}</span>
            </span>
        </div>`;
        const entry = {
            kind,
            message,
            li,
            count: 1,
            timer: 0,
            wait() {
                clearTimeout(entry.timer);
                if (wait && !T.paused()) entry.timer = setTimeout(entry.close, wait);
            },
            bump() {
                entry.count += 1;
                const times = li.querySelector('[data-toast-times]');
                times.textContent = `\u00d7${entry.count}`;
                times.hidden = false;
                T.items.splice(T.items.indexOf(entry), 1);
                T.items.unshift(entry);
                T.list.append(li);
                T.layout();
                entry.wait();
            },
            close() {
                T.dismiss([entry]);
            },
        };
        li.querySelector('[data-toast-action]')?.addEventListener('click', () => {
            entry.close();
            action.onClick?.();
        });
        li.querySelector('[data-toast-close]').addEventListener('click', () => entry.close());
        T.host.hidden = false;
        T.items.unshift(entry);
        T.list.append(li);
        ui.icons(li);
        T.layout();
        entry.wait();
        return entry;
    },

    async copy(text, button) {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            const ta = Object.assign(document.createElement('textarea'), { value: text });
            ta.style.cssText = 'position:fixed;opacity:0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
        }
        if (!button) return;
        button.dataset.tipIdle ??= button.dataset.tip;
        button.innerHTML = '<i data-icon="check" class="size-4 text-green"></i>';
        button.dataset.tip = 'Copied';
        ui.icons(button);
        clearTimeout(button._copied);
        button._copied = setTimeout(() => {
            button.innerHTML = '<i data-icon="copy" class="size-4"></i>';
            button.dataset.tip = button.dataset.tipIdle;
            ui.icons(button);
        }, 1500);
    },

    qr: {
        encode(text) {
            const bytes = [...new TextEncoder().encode(text)];
            const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
            const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
            const raw = (v) => {
                let n = (16 * v + 128) * v + 64;
                if (v >= 2) {
                    const a = Math.floor(v / 7) + 2;
                    n -= (25 * a - 10) * a - 55;
                    if (v >= 7) n -= 36;
                }
                return n;
            };
            const capacity = (v) => Math.floor(raw(v) / 8) - ECC[v - 1] * BLOCKS[v - 1];
            const ver = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((v) => 4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= capacity(v) * 8);
            if (!ver) throw new Error('qr: text too long');
            const size = ver * 4 + 17;
            const ecc = ECC[ver - 1];
            const nb = BLOCKS[ver - 1];
            const total = Math.floor(raw(ver) / 8);
            const cap = capacity(ver);
            const bits = [];
            const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
            put(4, 4);
            put(bytes.length, ver < 10 ? 8 : 16);
            bytes.forEach((b) => put(b, 8));
            put(0, Math.min(4, cap * 8 - bits.length));
            put(0, (8 - (bits.length % 8)) % 8);
            const data = [];
            for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
            for (let pad = 0xec; data.length < cap; pad ^= 0xec ^ 0x11) data.push(pad);

            const mul = (x, y) => {
                let z = 0;
                for (let i = 7; i >= 0; i--) {
                    z = (z << 1) ^ ((z >>> 7) * 0x11d);
                    z ^= ((y >>> i) & 1) * x;
                }
                return z;
            };
            const div = Array(ecc).fill(0);
            div[ecc - 1] = 1;
            for (let i = 0, root = 1; i < ecc; i++, root = mul(root, 2)) {
                for (let j = 0; j < ecc; j++) {
                    div[j] = mul(div[j], root);
                    if (j + 1 < ecc) div[j] ^= div[j + 1];
                }
            }
            const rem = (d) => {
                const r = Array(ecc).fill(0);
                for (const b of d) {
                    const f = b ^ r.shift();
                    r.push(0);
                    div.forEach((c, i) => { r[i] ^= mul(c, f); });
                }
                return r;
            };
            const short = nb - (total % nb);
            const shortLen = Math.floor(total / nb);
            const blocks = [];
            for (let i = 0, k = 0; i < nb; i++) {
                const len = shortLen - ecc + (i < short ? 0 : 1);
                const d = data.slice(k, k + len);
                k += len;
                const e = rem(d);
                if (i < short) d.push(0);
                blocks.push(d.concat(e));
            }
            const words = [];
            for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ecc || j >= short) words.push(b[i]); });

            const m = Array.from({ length: size }, () => Array(size).fill(false));
            const fixed = Array.from({ length: size }, () => Array(size).fill(false));
            const set = (x, y, dark) => {
                m[y][x] = dark;
                fixed[y][x] = true;
            };
            const bit = (v, i) => ((v >>> i) & 1) === 1;
            for (let i = 0; i < size; i++) {
                set(6, i, i % 2 === 0);
                set(i, 6, i % 2 === 0);
            }
            for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
                for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
                    const x = cx + dx;
                    const y = cy + dy;
                    const d = Math.max(Math.abs(dx), Math.abs(dy));
                    if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
                }
            }
            if (ver > 1) {
                const n = Math.floor(ver / 7) + 2;
                const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
                const pos = [6];
                for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
                pos.forEach((x, i) => pos.forEach((y, j) => {
                    if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return;
                    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
                }));
            }
            const fmt = 0x5412;
            for (let i = 0; i <= 5; i++) set(8, i, bit(fmt, i));
            set(8, 7, bit(fmt, 6));
            set(8, 8, bit(fmt, 7));
            set(7, 8, bit(fmt, 8));
            for (let i = 9; i < 15; i++) set(14 - i, 8, bit(fmt, i));
            for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(fmt, i));
            for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(fmt, i));
            set(8, size - 8, true);
            if (ver >= 7) {
                let r = ver;
                for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
                const v = (ver << 12) | r;
                for (let i = 0; i < 18; i++) {
                    const a = size - 11 + (i % 3);
                    const b = Math.floor(i / 3);
                    set(a, b, bit(v, i));
                    set(b, a, bit(v, i));
                }
            }
            let i = 0;
            for (let right = size - 1; right >= 1; right -= 2) {
                if (right === 6) right = 5;
                for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
                    const x = right - j;
                    const y = ((right + 1) & 2) === 0 ? size - 1 - v : v;
                    if (fixed[y][x]) continue;
                    const dark = i < words.length * 8 && bit(words[i >>> 3], 7 - (i & 7));
                    i++;
                    m[y][x] = dark !== ((x + y) % 2 === 0);
                }
            }
            return m;
        },

        render(host, text) {
            const m = ui.qr.encode(text);
            const n = m.length;
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            const node = (tag, attrs) => {
                const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
                for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
                svg.appendChild(el);
                return el;
            };
            svg.setAttribute('viewBox', `-4 -4 ${n + 8} ${n + 8}`);
            svg.setAttribute('role', 'img');
            svg.setAttribute('aria-label', 'QR code');
            svg.setAttribute('fill', 'currentColor');
            svg.style.display = 'block';
            svg.style.width = '100%';
            svg.style.height = '100%';
            const eyes = [[0, 0], [n - 7, 0], [0, n - 7]];
            const inEye = (x, y) => eyes.some(([ex, ey]) => x >= ex && x < ex + 7 && y >= ey && y < ey + 7);
            let d = '';
            for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x] && !inEye(x, y)) d += `M${x + 0.36} ${y + 0.06}h.28a.3.3 0 0 1 .3.3v.28a.3.3 0 0 1-.3.3h-.28a.3.3 0 0 1-.3-.3v-.28a.3.3 0 0 1 .3-.3z`;
            node('path', { d });
            for (const [x, y] of eyes) {
                node('rect', { x: x + 0.5, y: y + 0.5, width: 6, height: 6, rx: 1.6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1 });
                node('rect', { x: x + 2, y: y + 2, width: 3, height: 3, rx: 0.9 }).style.fill = 'var(--ctp-mauve)';
            }
            host.replaceChildren(svg);
        },
    },

    fuzzy(query, text) {
        const q = query.toLowerCase().replace(/\s+/g, '');
        const t = text.toLowerCase();
        if (!q) return 0;
        const direct = t.indexOf(q);
        if (direct >= 0) return 1000 - direct;
        let score = 0;
        let ti = 0;
        let streak = 0;
        for (const c of q) {
            const found = t.indexOf(c, ti);
            if (found < 0) return -1;
            streak = found === ti ? streak + 1 : 0;
            score += 1 + streak * 2;
            ti = found + 1;
        }
        return score;
    },

    initScrollObserver() {
        document.addEventListener('keydown', (e) => {
            if (e.target === document.body) ui.keyedAt = performance.now();
        }, true);
        const each = (el) => (el.dataset.scroll === 'lane' ? ui.scrollbar(el) : el._scrollbar || ui.scrollSeen.observe(el));
        const attach = (root) => [['[data-scroll]', each], ['[data-bar]', ui.fitBar]].forEach(([sel, fn]) => {
            if (root.matches?.(sel)) fn(root);
            root.querySelectorAll?.(sel).forEach(fn);
        });
        const release = (el) => (typeof el._scrollbar === 'function' ? el._scrollbar() : ui.scrollSeen.unobserve(el));
        const detach = (root) => [root, ...root.querySelectorAll('[data-scroll]')].forEach((n) => n.matches('[data-scroll]') && release(n));
        attach(document.body);
        new MutationObserver((records) => {
            for (const r of records) {
                r.addedNodes.forEach((n) => n.nodeType === 1 && n.isConnected && attach(n));
                r.removedNodes.forEach((n) => n.nodeType === 1 && !n.isConnected && detach(n));
            }
        }).observe(document.body, { childList: true, subtree: true });
    },

    fitBar(bar) {
        if (bar._fit) return;
        const fit = () => {
            delete bar.dataset.tight;
            const shown = [...bar.children].filter((c) => c.checkVisibility());
            const [a, z] = [shown[0], shown.at(-1)];
            if (shown.length > 1 && z.offsetTop >= a.offsetTop + a.offsetHeight) bar.dataset.tight = '';
        };
        bar._fit = fit;
        new ResizeObserver(fit).observe(bar.parentElement);
        bar.addEventListener('ui-change', fit);
        document.fonts.ready.then(fit);
    },

    scrollSeen: new IntersectionObserver((entries) => entries.forEach((e) => {
        if (!e.isIntersecting) return;
        ui.scrollSeen.unobserve(e.target);
        ui.scrollbar(e.target);
    })),

    anchor(el) {
        if (!/(^|\s)(relative|absolute|fixed|sticky)(\s|$)/.test(el.className)) el.classList.add('relative');
    },

    scrollbar(el) {
        if (el._scrollbar) return;
        el._scrollbar = true;
        const host = el.parentElement;
        if (!host) return;
        ui.anchor(el);
        ui.anchor(host);
        const thumb = (cls) => {
            const t = document.createElement('span');
            t.setAttribute('aria-hidden', 'true');
            t.dataset.thumb = '';
            t.className = `absolute z-20 rounded-full bg-overlay0/60 opacity-0 transition-[opacity,width,height,background-color] duration-300 hover:bg-overlay1 cursor-default ${cls}`;
            t.style.pointerEvents = 'none';
            host.appendChild(t);
            return t;
        };
        const ty = thumb('top-0 w-1.5 hover:w-2');
        const tx = thumb('left-0 h-1.5 hover:h-2');
        const grip = el.tagName === 'TEXTAREA' ? host.querySelector('[data-ui="grip"]') : null;
        const cue = el.hasAttribute('data-scroll-cue');
        let hideTimer;
        let dragging = null;
        let lane = -1;
        let tall = false;
        let wide = false;
        let track = [6, 6];
        let trackX = [6, 6];

        const fit = () => {
            const px = (node, prop) => parseFloat(getComputedStyle(node)[prop]) || 0;
            const want = el.dataset.scroll === 'lane' ? Math.max(0, ui.scrollLane - px(el, 'paddingRight')) : 0;
            if (want !== lane) {
                lane = want;
                el.style.borderRight = lane ? `${lane}px solid transparent` : '';
            }
            wide = ['auto', 'scroll'].includes(getComputedStyle(el).overflowX) && el.scrollWidth - el.clientWidth > 1;
            tall = el.scrollHeight - el.clientHeight > 1;
            for (const [prop, scrolls] of [['overscrollBehaviorX', wide], ['overscrollBehaviorY', tall]]) {
                const v = scrolls ? '' : 'auto';
                if (el.style[prop] !== v) el.style[prop] = v;
            }
            const above = el.offsetTop;
            const below = host.clientHeight - el.offsetTop - el.offsetHeight;
            const corner = Math.max(px(el, 'borderBottomRightRadius') / 2, px(host, 'borderBottomRightRadius') / 2 - below);
            track = [
                Math.max(6, px(el, 'borderTopRightRadius') / 2, px(host, 'borderTopRightRadius') / 2 - above),
                Math.max(6, corner, wide ? ui.scrollLane : 0, grip ? el.offsetTop + el.offsetHeight - grip.offsetTop + 4 : 0),
            ];
            trackX = [
                Math.max(6, px(el, 'borderBottomLeftRadius') / 2, px(host, 'borderBottomLeftRadius') / 2 - below),
                Math.max(6, corner, tall ? ui.scrollLane - lane : 0),
            ];
        };

        const place = () => {
            fit();
            ty.style.display = tall ? '' : 'none';
            tx.style.display = wide ? '' : 'none';
            if (tall) {
                const { scrollTop, scrollHeight, clientHeight } = el;
                const room = clientHeight - track[0] - track[1];
                const h = Math.max(28, (clientHeight / scrollHeight) * room);
                ty.style.right = `${host.clientWidth - el.offsetLeft - el.offsetWidth + 4}px`;
                ty.style.height = `${h}px`;
                ty.style.transform = `translateY(${el.offsetTop + track[0] + (scrollTop / (scrollHeight - clientHeight)) * (room - h)}px)`;
            }
            if (wide) {
                const { scrollLeft, scrollWidth, clientWidth } = el;
                const room = clientWidth - trackX[0] - trackX[1];
                const w = Math.max(28, (clientWidth / scrollWidth) * room);
                tx.style.bottom = `${host.clientHeight - el.offsetTop - el.offsetHeight + 4}px`;
                tx.style.width = `${w}px`;
                tx.style.transform = `translateX(${el.offsetLeft + trackX[0] + (scrollLeft / (scrollWidth - clientWidth)) * (room - w)}px)`;
                if (cue) {
                    tx.style.opacity = '1';
                    tx.style.pointerEvents = '';
                }
            }
            return tall || wide;
        };
        const hide = () => {
            if (dragging || ty.matches(':hover') || tx.matches(':hover')) return;
            for (const t of cue && wide ? [ty] : [ty, tx]) {
                t.style.opacity = '0';
                t.style.pointerEvents = 'none';
            }
        };
        const show = () => {
            if (!place()) return;
            for (const t of [ty, tx]) {
                t.style.opacity = '1';
                t.style.pointerEvents = '';
            }
            clearTimeout(hideTimer);
            hideTimer = setTimeout(hide, 900);
        };
        let queued = 0;
        const queue = () => {
            queued ||= requestAnimationFrame(() => {
                queued = 0;
                place();
            });
        };
        let touched = 0;
        const touch = () => { touched = performance.now(); };
        const off = new AbortController();
        const quiet = { passive: true, signal: off.signal };
        el.addEventListener('wheel', touch, quiet);
        el.addEventListener('touchmove', touch, quiet);
        el.addEventListener('touchend', touch, quiet);
        el.addEventListener('keydown', touch, quiet);
        el.addEventListener('scroll', () => (dragging || performance.now() - Math.max(touched, ui.keyedAt) < 1000 ? show() : queue()), quiet);
        el.addEventListener('pointerenter', show, quiet);
        el.addEventListener('pointermove', (e) => {
            const r = el.getBoundingClientRect();
            if (r.right - e.clientX < 16 || r.bottom - e.clientY < 16) show();
        }, quiet);
        const resized = new ResizeObserver(() => place());
        resized.observe(el);
        if (cue) resized.observe(host);
        const mutated = new MutationObserver(queue);
        mutated.observe(el, { childList: true, subtree: true });
        el._scrollbar = () => {
            off.abort();
            resized.disconnect();
            mutated.disconnect();
            cancelAnimationFrame(queued);
            clearTimeout(hideTimer);
            ty.remove();
            tx.remove();
            delete el._scrollbar;
        };

        const drag = (t, vertical) => {
            t.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                t.setPointerCapture(e.pointerId);
                dragging = vertical ? { at: e.clientY, from: el.scrollTop } : { at: e.clientX, from: el.scrollLeft };
            });
            t.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                if (vertical) el.scrollTop = dragging.from + ((e.clientY - dragging.at) * (el.scrollHeight - el.clientHeight)) / (el.clientHeight - t.offsetHeight - track[0] - track[1]);
                else el.scrollLeft = dragging.from + ((e.clientX - dragging.at) * (el.scrollWidth - el.clientWidth)) / (el.clientWidth - t.offsetWidth - trackX[0] - trackX[1]);
            });
            t.addEventListener('pointerup', () => {
                dragging = null;
                show();
            });
            t.addEventListener('pointerleave', () => {
                clearTimeout(hideTimer);
                hideTimer = setTimeout(hide, 900);
            });
        };
        drag(ty, true);
        drag(tx, false);
        place();
    },

    csv: {
        parse(text, sep = ',') {
            const rows = [];
            let row = [];
            let field = '';
            let quoted = false;
            for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
                const c = text[i];
                if (quoted) {
                    if (c !== '"') field += c;
                    else if (text[i + 1] === '"') { field += '"'; i++; }
                    else quoted = false;
                } else if (c === '"' && field === '') quoted = true;
                else if (c === sep) { row.push(field); field = ''; }
                else if (c === '\n' || c === '\r') {
                    if (c === '\r' && text[i + 1] === '\n') i++;
                    row.push(field);
                    rows.push(row);
                    row = [];
                    field = '';
                } else field += c;
            }
            if (field || row.length) { row.push(field); rows.push(row); }
            return rows.filter((r) => r.length > 1 || r[0] !== '');
        },
    },
};

Object.assign(ui, {
    cursor: {
        el: null,
        shape: null,
        on: false,
        x: 0,
        y: 0,
        cur: { x: 0, y: 0, w: 10, h: 10, r: 5 },
        goal: { x: 0, y: 0, w: 10, h: 10, r: 5 },
        state: 'dot',
        target: null,
        radius: 0,
        busyCount: 0,
        progressCount: 0,
        held: null,
        selecting: false,
        prose: null,
        hit: { x: NaN, y: NaN },
        lineHeight: 20,
        pressed: false,
        glideUntil: 0,
        glideFor: 180,
        scrolling: 0,
        settleFor: 120,
        movedAt: 0,
        rect: null,
        fontSize: 14,
        last: 0,
        frame: 0,
        masked: false,
        drawn: (() => { try { return localStorage.getItem('expenseowl.pointer') !== 'native'; } catch { return true; } })(),
        fine: matchMedia('(pointer: fine) and (hover: hover)'),
        calm: matchMedia('(prefers-reduced-motion: reduce)'),
        hiddenCls: ['cursor-none!', '[&_*]:cursor-none!'],
        targets: `[data-cursor], ${TEXT_FIELD}, button, a[href], [data-action], summary, [role="button"], [role="radio"], [role="checkbox"], [role="switch"], [role="option"], [role="menuitem"], [role="tab"], [data-tip]:has(> :disabled), [data-thumb], [data-ui="grip"], [role="separator"]`,

        init() {
            const el = document.createElement('div');
            el.setAttribute('aria-hidden', 'true');
            el.dataset.state = 'dot';
            el.className = 'group pointer-events-none fixed top-0 left-0 z-[100] opacity-0 will-change-transform transition-opacity duration-150 data-[on=true]:opacity-100';
            el.innerHTML = `
                <span data-cross class="absolute top-0 left-0 scale-50 opacity-0 transition duration-200 group-data-[state=crosshair]:scale-100 group-data-[state=crosshair]:opacity-100">
                    <span class="absolute -top-[0.75px] -left-[11px] h-[1.5px] w-[22px] rounded-full bg-text ring-1 ring-crust"></span>
                    <span class="absolute -top-[11px] -left-[0.75px] h-[22px] w-[1.5px] rounded-full bg-text ring-1 ring-crust"></span>
                </span>
                <svg viewBox="-12 -12 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" class="absolute top-0 left-0 size-6 -translate-x-1/2 -translate-y-1/2 scale-50 opacity-0 transition duration-200 group-data-[state=resize-x]:rotate-90 group-data-[state=resize-x]:scale-100 group-data-[state=resize-x]:opacity-100 group-data-[state=resize-y]:scale-100 group-data-[state=resize-y]:opacity-100"><path d="M0 -8.5v17M-4 -4.5l4-4 4 4M-4 4.5l4 4 4-4" class="stroke-crust" stroke-width="4.5"/><path d="M0 -8.5v17M-4 -4.5l4-4 4 4M-4 4.5l4 4 4-4" class="stroke-text" stroke-width="2"/></svg>
                <span data-shape class="absolute top-0 left-0 block -translate-x-1/2 -translate-y-1/2 bg-text ring-[1.5px] ring-crust transition-[background-color,border-color,border-width,box-shadow] duration-200 group-data-[state=point]:border-2 group-data-[state=point]:border-text group-data-[state=point]:bg-text/10 group-data-[state=snap]:bg-text/15 group-data-[state=snap]:ring-text/40 group-data-[state=grab]:bg-text/25 group-data-[state=grab]:group-data-[pressed=true]:bg-text/45 group-data-[state=text]:ring-1 group-data-[state=disabled]:border-2 group-data-[state=disabled]:border-overlay1 group-data-[state=disabled]:bg-crust/60 group-data-[state=busy]:border-2 group-data-[state=busy]:border-text/25 group-data-[state=busy]:bg-crust/60"></span>
                <span data-pin class="absolute top-0 left-0 size-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-text ring-1 ring-crust opacity-0 transition-opacity duration-200 group-data-[state=snap]:opacity-100 group-data-[state=grab]:opacity-100"></span>
                <span class="absolute top-0 left-0 h-[2px] w-[14px] -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded-full bg-overlay1 opacity-0 transition-opacity duration-200 group-data-[state=disabled]:opacity-100"></span>
                <span class="absolute top-0 left-0 size-6 -translate-x-1/2 -translate-y-1/2 opacity-0 transition-opacity duration-200 group-data-[state=busy]:opacity-100"><span class="block size-full group-data-[on=true]:group-data-[state=busy]:animate-spin rounded-full border-2 border-transparent border-t-mauve"></span></span>
                <span data-badge class="absolute top-0 left-0"><span class="absolute top-2 left-2 grid size-4 scale-50 place-items-center rounded-full bg-crust opacity-0 ring-1 ring-surface1 transition duration-200 group-data-[badge=progress]:scale-100 group-data-[badge=progress]:opacity-100 group-data-[badge=external]:scale-100 group-data-[badge=external]:opacity-100 group-data-[state=busy]:opacity-0!"><span class="absolute size-2.5 group-data-[on=true]:group-data-[badge=progress]:animate-spin rounded-full border-[1.5px] border-mauve/25 border-t-mauve opacity-0 group-data-[badge=progress]:opacity-100"></span><svg viewBox="0 0 16 16" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="absolute size-2.5 stroke-text opacity-0 group-data-[badge=external]:opacity-100"><path d="M5 11 11 5M6 5h5v5"/></svg></span></span>`;
            ui.layer().appendChild(el);
            ui.cursor.el = el;
            ui.cursor.shape = el.querySelector('[data-shape]');
            ui.cursor.pin = el.querySelector('[data-pin]');
            ui.cursor.badgeEl = el.querySelector('[data-badge]');

            document.addEventListener('pointermove', (e) => {
                const c = ui.cursor;
                if (e.pointerType !== 'mouse' || !c.drawn || !document.hasFocus()) return c.show(false);
                c.mask(true);
                const moved = e.clientX !== c.x || e.clientY !== c.y;
                c.x = e.clientX;
                c.y = e.clientY;
                if (moved) {
                    c.movedAt = performance.now();
                    c.settle(e.target);
                }
                if (!c.on) {
                    c.resolve(e.target);
                    c.aim();
                    Object.assign(c.cur, c.goal);
                    c.paint();
                }
                c.show(true);
                c.request();
            }, { passive: true });
            document.addEventListener('pointerover', (e) => {
                if (e.pointerType === 'mouse' && ui.cursor.drawn) ui.cursor.resolve(e.target);
            });
            document.addEventListener('pointerout', (e) => {
                if (!e.relatedTarget) ui.cursor.leave();
            });
            document.addEventListener('pointerdown', (e) => {
                if (e.pointerType !== 'mouse' || !ui.cursor.drawn) return;
                ui.cursor.settle(e.target);
                ui.cursor.pressed = true;
                ui.cursor.el.dataset.pressed = 'true';
                if (ui.cursor.state === 'grab') ui.cursor.held = ui.cursor.target;
                ui.cursor.selecting = ui.cursor.state === 'text';
                ui.cursor.request();
            }, true);
            const release = () => {
                ui.cursor.pressed = false;
                ui.cursor.el.dataset.pressed = 'false';
                ui.cursor.held = null;
                ui.cursor.selecting = false;
                requestAnimationFrame(() => ui.cursor.resolveAt());
            };
            document.addEventListener('pointerup', release, true);
            document.addEventListener('pointercancel', release, true);
            document.addEventListener('scroll', (e) => ui.cursor.scrolled(e.target), { capture: true, passive: true });
            document.addEventListener('keydown', (e) => {
                if (!ui.cursor.on) return;
                const typing = e.target.matches?.(TEXT_FIELD);
                if (typing && !e.metaKey && !e.ctrlKey && e.key.length === 1) ui.cursor.show(false);
                else if (e.key === 'Tab' || (!typing && ui.caret.moves.has(e.key))) ui.cursor.show(false);
            }, true);
            document.addEventListener('fullscreenchange', () => ui.layer().appendChild(el));
            window.addEventListener('blur', () => ui.cursor.leave());
            window.addEventListener('resize', () => ui.cursor.resolveAt());
            ui.cursor.fine.addEventListener('change', () => {
                if (!ui.cursor.fine.matches) ui.cursor.leave();
            });
        },

        show(on) {
            const c = ui.cursor;
            on = on && c.fine.matches;
            if (on === c.on) return;
            c.on = on;
            c.el.dataset.on = String(on);
        },

        mask(on) {
            const c = ui.cursor;
            on = on && c.fine.matches;
            if (on === c.masked) return;
            c.masked = on;
            c.hiddenCls.forEach((k) => document.body.classList.toggle(k, on));
        },

        leave() {
            ui.cursor.show(false);
            ui.cursor.mask(false);
        },

        set(drawn) {
            const c = ui.cursor;
            c.drawn = drawn;
            try { localStorage.setItem('expenseowl.pointer', drawn ? 'drawn' : 'native'); } catch {}
            if (!drawn) c.leave();
            ui.caret.attach(document.activeElement);
        },

        busy(on) {
            const c = ui.cursor;
            c.busyCount = Math.max(0, c.busyCount + (on ? 1 : -1));
            document.documentElement.toggleAttribute('data-busy', c.busyCount > 0);
            c.resolveAt();
        },

        progress(on) {
            const c = ui.cursor;
            c.progressCount = Math.max(0, c.progressCount + (on ? 1 : -1));
            c.badge();
        },

        badge() {
            const c = ui.cursor;
            c.el.dataset.badge = c.external ? 'external' : c.progressCount ? 'progress' : '';
        },

        hold(el) {
            const c = ui.cursor;
            c.held = el;
            c.resolve(el);
            c.request();
        },

        resolveAt() {
            const c = ui.cursor;
            if (!c.on) return;
            c.resolve(document.elementFromPoint(c.x, c.y));
            if (c.state === 'snap') c.rect = c.target.getBoundingClientRect();
            c.request();
        },

        scrolled(box) {
            const c = ui.cursor;
            if (!c.on) return;
            if (c.pressed || performance.now() - c.movedAt < c.settleFor) return c.resolveAt();
            if (box !== document) {
                const r = box.getBoundingClientRect();
                if (c.x < r.left || c.x > r.right || c.y < r.top || c.y > r.bottom) return;
            }
            if (!c.scrolling && (c.state === 'snap' || c.state === 'grab')) c.enter('dot', null);
            clearTimeout(c.scrolling);
            c.scrolling = setTimeout(() => {
                c.scrolling = 0;
                c.resolveAt();
            }, c.settleFor);
        },

        settle(node) {
            const c = ui.cursor;
            if (!c.scrolling) return;
            clearTimeout(c.scrolling);
            c.scrolling = 0;
            c.resolve(node);
        },

        resolve(node) {
            const c = ui.cursor;
            if (c.selecting || c.scrolling) return;
            let state = 'dot';
            let target = null;
            c.prose = null;
            const el = node?.closest?.(c.targets);
            if (c.busyCount) state = 'busy';
            else if (c.held?.isConnected) {
                state = 'grab';
                target = c.held;
            } else if (el?.matches(':disabled, [aria-disabled="true"], :has(> :disabled)')) state = 'disabled';
            else if (el?.matches('[data-thumb]')) {
                state = 'grab';
                target = el;
            } else if (el?.matches('[data-ui="grip"]')) state = 'resize-y';
            else if (el?.matches('[role="separator"]')) state = el.getAttribute('aria-orientation') === 'horizontal' ? 'resize-y' : 'resize-x';
            else if (el?.dataset.cursor) {
                state = el.dataset.cursor;
                target = el;
            } else if (el?.matches(TEXT_FIELD)) {
                state = el.readOnly ? 'dot' : 'text';
                target = el;
            } else if (el) {
                const r = el.getBoundingClientRect();
                state = r.width <= 240 && r.height <= 64 ? 'snap' : 'point';
                target = el;
            } else if (node?.nodeType === Node.ELEMENT_NODE && c.selectable(node)) {
                const cs = getComputedStyle(node);
                c.prose = node;
                c.lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
                target = c.textAt();
                if (target) state = 'text';
            }
            const external = Boolean(el?.matches('a[href]') && (el.target === '_blank' || el.origin !== location.origin));
            if (external !== c.external) {
                c.external = external;
                c.badge();
            }
            c.enter(state, target);
        },

        selectable(node) {
            for (let n = node; n && n !== document.documentElement; n = n.parentElement) {
                const cs = getComputedStyle(n);
                const v = cs.userSelect || cs.webkitUserSelect;
                if (v === 'none') return false;
                if (v === 'text' || v === 'all') return true;
            }
            return true;
        },

        textAt() {
            const c = ui.cursor;
            c.hit = { x: c.x, y: c.y };
            const p = document.caretPositionFromPoint?.(c.x, c.y);
            const r = p ? null : document.caretRangeFromPoint?.(c.x, c.y);
            const node = p ? p.offsetNode : r?.startContainer;
            const at = p ? p.offset : r?.startOffset;
            if (node?.nodeType !== Node.TEXT_NODE || !c.prose.contains(node)) return null;
            const range = document.createRange();
            for (const i of [at - 1, at]) {
                if (i < 0 || i >= node.length) continue;
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                const b = range.getBoundingClientRect();
                if (b.width && c.x >= b.left && c.x <= b.right && Math.abs(c.y - (b.top + b.bottom) / 2) <= c.lineHeight - b.height / 2) return node.parentElement;
            }
            return null;
        },

        enter(state, target) {
            const c = ui.cursor;
            if (state === c.state && target === c.target) return;
            const hug = (s) => s === 'snap' || s === 'grab';
            if (hug(state)) c.radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 8;
            if (state === 'snap') c.rect = target.getBoundingClientRect();
            if (state === 'text') c.fontSize = parseFloat(getComputedStyle(target.dataset.cursor === 'text' ? target.querySelector(ui.caret.drawable) ?? target : target).fontSize) || 14;
            if (hug(c.state) && !hug(state)) c.glideUntil = performance.now() + c.glideFor;
            c.state = state;
            c.target = target;
            c.el.dataset.state = state;
            c.request();
        },

        aim() {
            const c = ui.cursor;
            const g = c.goal;
            const k = c.pressed ? 0.8 : 1;
            g.x = c.x;
            g.y = c.y;
            if (c.held && c.target === c.held) {
                const r = c.held.getBoundingClientRect();
                g.x = r.left + r.width / 2;
                g.y = r.top + r.height / 2;
                g.w = r.width + 6;
                g.h = r.height + 6;
                g.r = Math.min(g.h / 2, c.radius + 3);
            } else if ((c.state === 'snap' || c.state === 'grab') && c.target?.isConnected) {
                const snap = c.state === 'snap';
                const r = snap ? c.rect : c.target.getBoundingClientRect();
                const pad = snap ? 4 : 3;
                const press = c.pressed && snap ? 0.96 : 1;
                const pull = snap ? 0.12 : 0;
                const cx = r.left + r.width / 2;
                const cy = r.top + r.height / 2;
                g.x = cx + (c.x - cx) * pull;
                g.y = cy + (c.y - cy) * pull;
                g.w = (r.width + pad * 2) * press;
                g.h = (r.height + pad * 2) * press;
                g.r = Math.min(g.h / 2, c.radius + pad);
            } else if (c.state === 'text') {
                g.w = 3;
                g.h = Math.round(c.fontSize * 1.4) * (c.pressed ? 0.9 : 1);
                g.r = 1.5;
            } else {
                const d = { point: 20, crosshair: 3, disabled: 22, busy: 24, 'resize-x': 0, 'resize-y': 0 }[c.state] ?? 10;
                g.w = g.h = d * (c.state === 'point' || c.state === 'dot' ? k : 1);
                g.r = g.w / 2;
            }
        },

        request() {
            const c = ui.cursor;
            if (!c.frame) c.frame = requestAnimationFrame((t) => c.tick(t));
        },

        tick(now) {
            const c = ui.cursor;
            c.frame = 0;
            const dt = c.last ? Math.min(64, now - c.last) : 16;
            c.last = now;
            if (c.prose && !c.selecting && !c.scrolling && (c.x !== c.hit.x || c.y !== c.hit.y)) {
                const t = c.textAt();
                c.enter(t ? 'text' : 'dot', t);
            }
            c.aim();
            const ease = (tau) => (tau <= 0 || c.calm.matches ? 1 : 1 - Math.exp(-dt / tau));
            const left = c.glideUntil - now;
            const kp = c.held ? 1 : c.state === 'snap' || c.state === 'grab' ? ease(45) : left > 0 ? ease((45 * left) / c.glideFor) : 1;
            const ks = ease(40);
            const a = c.cur;
            const g = c.goal;
            a.x += (g.x - a.x) * kp;
            a.y += (g.y - a.y) * kp;
            a.w += (g.w - a.w) * ks;
            a.h += (g.h - a.h) * ks;
            a.r += (g.r - a.r) * ks;
            c.paint();
            const rest = Math.abs(g.x - a.x) + Math.abs(g.y - a.y) + Math.abs(g.w - a.w) + Math.abs(g.h - a.h) + Math.abs(g.r - a.r);
            if (rest > 0.2 || now < c.glideUntil) c.request();
            else c.last = 0;
        },

        paint() {
            const c = ui.cursor;
            const a = c.cur;
            c.el.style.transform = `translate3d(${a.x}px, ${a.y}px, 0)`;
            c.shape.style.width = `${a.w}px`;
            c.shape.style.height = `${a.h}px`;
            c.shape.style.borderRadius = `${a.r}px`;
            c.pin.style.transform = `translate(${c.x - a.x}px, ${c.y - a.y}px)`;
            c.badgeEl.style.transform = `translate(${c.x - a.x}px, ${c.y - a.y}px)`;
        },
    },

    caret: {
        el: null,
        mirror: null,
        before: null,
        mark: null,
        after: null,
        field: null,
        jump: false,
        follow: false,
        animating: false,
        frame: 0,
        at: { x: 0, y: 0 },
        watch: null,
        drawable: 'input:not([type]), input[type=text], input[type=password], input[type=search], input[type=email], input[type=url], input[type=tel], textarea:not(.xterm-helper-textarea)',
        moves: new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']),
        modifiers: new Set(['Shift', 'Meta', 'Control', 'Alt', 'AltGraph', 'CapsLock', 'Fn']),
        copied: ['boxSizing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontVariantNumeric', 'fontFeatureSettings', 'fontKerning', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textTransform', 'textIndent', 'textAlign', 'tabSize'],

        init() {
            const k = ui.caret;
            k.el = document.createElement('div');
            k.el.setAttribute('aria-hidden', 'true');
            k.el.className = 'pointer-events-none fixed top-0 left-0 z-[95] w-[2.5px] rounded-full bg-mauve opacity-0';
            k.mirror = document.createElement('div');
            k.mirror.setAttribute('aria-hidden', 'true');
            k.mirror.className = 'pointer-events-none invisible fixed top-0 -left-[9999px] overflow-hidden';
            k.before = document.createTextNode('');
            k.mark = document.createElement('span');
            k.mark.textContent = '\u200b';
            k.after = document.createTextNode('');
            k.mirror.append(k.before, k.mark, k.after);
            ui.layer().append(k.el, k.mirror);

            document.addEventListener('focusin', (e) => k.attach(e.target));
            document.addEventListener('focusout', () => k.attach(null));
            document.addEventListener('fullscreenchange', () => ui.layer().append(k.el, k.mirror));
            const q = () => k.request();
            k.watch = new ResizeObserver(q);
            document.addEventListener('selectionchange', q);
            document.addEventListener('input', (e) => {
                if (e.target === k.field) k.follow = true;
                k.request();
            }, true);
            document.addEventListener('keydown', (e) => {
                if (k.modifiers.has(e.key)) return;
                if (e.target === k.field && k.moves.has(e.key)) k.follow = true;
                k.request();
            }, true);
            document.addEventListener('pointerup', q, true);
            document.addEventListener('scroll', (e) => {
                if (e.target === document || e.target.contains(k.field)) k.request();
            }, { capture: true, passive: true });
            const moving = (e) => {
                if (!e.target.contains(k.field)) return;
                k.animating = true;
                k.request();
            };
            document.addEventListener('animationstart', moving, true);
            document.addEventListener('transitionrun', moving, true);
            window.addEventListener('resize', q);
            k.attach(document.activeElement);
        },

        attach(f) {
            const k = ui.caret;
            if (k.field) k.field.style.caretColor = '';
            k.watch.disconnect();
            k.field = ui.cursor.drawn && f?.matches?.(k.drawable) && !f.readOnly && !f.disabled ? f : null;
            if (k.field) {
                k.field.style.caretColor = 'transparent';
                k.jump = true;
                k.animating = true;
                for (let n = k.field.parentElement; n && n !== document.body; n = n.parentElement) k.watch.observe(n);
            }
            k.request();
        },

        request() {
            const k = ui.caret;
            if (!k.field && k.el.style.opacity !== '1') return;
            if (!k.frame) k.frame = requestAnimationFrame(() => {
                k.frame = 0;
                k.place();
            });
        },

        measure(f) {
            const k = ui.caret;
            const cs = getComputedStyle(f);
            const m = k.mirror;
            for (const p of k.copied) m.style[p] = cs[p];
            const area = f.tagName === 'TEXTAREA';
            m.style.width = `${f.offsetWidth}px`;
            m.style.whiteSpace = area ? 'pre-wrap' : 'pre';
            m.style.overflowWrap = area ? 'break-word' : 'normal';
            const text = f.type === 'password' ? '\u2022'.repeat(f.value.length) : f.value;
            const at = f.selectionEnd;
            const next = at < text.length && text[at] !== '\n' ? String.fromCodePoint(text.codePointAt(at)) : '';
            k.before.nodeValue = text.slice(0, at);
            k.mark.textContent = next || '\u200b';
            k.after.nodeValue = text.slice(at + next.length);
            const mr = m.getBoundingClientRect();
            const kr = k.mark.getBoundingClientRect();
            return {
                x: kr.left - mr.left - f.scrollLeft,
                y: area ? kr.top - mr.top - f.scrollTop : (f.offsetHeight - kr.height) / 2,
                h: kr.height,
            };
        },

        reveal(f, p) {
            const cs = getComputedStyle(f);
            const line = parseFloat(cs.lineHeight) || p.h;
            const y = p.y - f.clientTop;
            const top = y - (line - p.h) / 2 - parseFloat(cs.paddingTop);
            const bottom = y + (line + p.h) / 2 + parseFloat(cs.paddingBottom) - f.clientHeight;
            const from = f.scrollTop;
            if (bottom > 0) f.scrollTop += Math.ceil(bottom);
            else if (top < 0) f.scrollTop += Math.floor(top);
            return { ...p, y: p.y - (f.scrollTop - from) };
        },

        place() {
            const k = ui.caret;
            const f = k.field;
            const follow = k.follow;
            k.follow = false;
            if (!f || !f.isConnected || f.selectionStart !== f.selectionEnd) {
                k.el.style.opacity = '0';
                return;
            }
            const r = f.getBoundingClientRect();
            const moved = r.left !== k.at.x || r.top !== k.at.y;
            k.at = { x: r.left, y: r.top };
            const p = follow && f.tagName === 'TEXTAREA' ? k.reveal(f, k.measure(f)) : k.measure(f);
            const dpr = devicePixelRatio || 1;
            const x = Math.round((r.left + p.x - 1.25) * dpr) / dpr;
            const y = Math.round((r.top + p.y) * dpr) / dpr;
            const hit = document.elementFromPoint(x + 1.25, y + p.h / 2);
            const seen = x >= r.left && x <= r.right - 2 && y >= r.top && y + p.h <= r.bottom + 1 && (hit === f || f.contains(hit));
            const calm = ui.cursor.calm.matches;
            k.el.style.transition = k.jump || moved || calm ? 'none' : 'transform 120ms cubic-bezier(0.25, 1, 0.4, 1), height 120ms cubic-bezier(0.25, 1, 0.4, 1)';
            k.el.style.height = `${p.h}px`;
            k.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
            k.el.style.opacity = seen ? '1' : '0';
            k.jump = false;
            k.animating &&= document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.contains(f) && a.effect.getComputedTiming().endTime !== Infinity);
            if (k.animating) k.request();
        },
    },
});
