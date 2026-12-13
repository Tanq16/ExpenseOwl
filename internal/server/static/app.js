const CAT_TONES = ['mauve', 'sapphire', 'teal', 'peach', 'pink', 'lavender', 'yellow', 'sky', 'flamingo', 'maroon', 'rosewater'];

const state = {
    me: null,
    spaceId: '',
    config: null,
    currencies: [],
    cycle: null,
    currency: '',
    txView: {
        allDates: false,
        type: 'all',
        category: '',
        tag: '',
        user: '',
        search: '',
        sortBy: 'date',
        sortDir: 'desc',
        selected: new Set(),
        items: [],
    },
    recurringFilter: 'active',
    analysis: {
        period: '6_months',
        category: '',
        tab: 'categories',
    },
    settingsTab: 'ledger',
    charts: [],
};

const currentSpace = () => state.me?.spaces?.find((s) => s.id === state.spaceId) || null;
const isSharedSpace = () => (currentSpace()?.members?.length || 0) > 1;
const memberName = (uid) => currentSpace()?.members?.find((m) => m.id === uid)?.username || '';
const userAvatar = (uid, size = 'size-6 text-[11px]') => {
    if (!isSharedSpace() || !uid) return '';
    const name = memberName(uid);
    return name ? ui.avatar(name, authUI.userTone(name), size, name) : '';
};
const spaceUrl = (path) => `/api/spaces/${encodeURIComponent(state.spaceId)}${path}`;
const noSpaceEmpty = () => `<section class="${ui.cls.panel} p-6">${ui.empty({ icon: 'wallet', title: 'No ledger assigned', hint: 'Ask your admin to add you to a personal or shared account.', fill: false })}</section>`;
const pinnedPage = (head, body) => `<div class="flex h-full min-h-0 flex-col gap-4">${head}${body}</div>`;
const scrollBody = (inner, attrs = '', cls = '') => `<div data-scroll="lane" ${attrs} class="-mr-3.5 min-h-0 flex-1 overflow-y-auto ${cls}">${inner}</div>`;
const titleHead = (title, right = '') => `<div class="flex shrink-0 flex-wrap items-center justify-between gap-3"><h1 class="font-display text-2xl text-text">${title}</h1>${right}</div>`;
const noSpacePage = (title) => pinnedPage(titleHead(title), scrollBody(noSpaceEmpty()));
const statTile = (icon, tone, label, value, valueTone = tone) => `<div class="flex items-center gap-2.5 rounded-3xl bg-mantle p-3 sm:gap-3 sm:p-4">${ui.tile(icon, tone)}<div class="min-w-0"><p class="text-xs text-overlay1">${label}</p><p class="truncate font-display text-lg ${ui.tone.text(valueTone)} tabular-nums sm:text-2xl">${ui.esc(value)}</p></div></div>`;

const api = {
    async req(url, opts = {}) {
        const res = await fetch(url, opts);
        if (res.status === 401 && !url.startsWith('/api/auth/login')) {
            app.signedOut();
            throw Object.assign(new Error('signed out'), { status: 401 });
        }
        if (res.status === 204) return null;
        const ct = res.headers.get('content-type') || '';
        const body = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text();
        if (!res.ok) {
            const msg = (typeof body === 'object' ? body?.error : body) || res.statusText || `HTTP ${res.status}`;
            throw Object.assign(new Error(msg), { status: res.status, data: body });
        }
        return body;
    },
    get: (url) => api.req(url),
    post: (url, data) => api.req(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
    put: (url, data) => api.req(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
    patch: (url, data) => api.req(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
    del: (url) => api.req(url, { method: 'DELETE' }),
};

const todayYMD = () => ui.ymd(new Date());
const tzOffset = () => new Date().getTimezoneOffset();

function fmtMoney(amount, currency) {
    const code = currency || state.config?.defaultCurrency || 'USD';
    try {
        return new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).format(Number(amount) || 0);
    } catch {
        return `${code} ${(Number(amount) || 0).toFixed(2)}`;
    }
}

function fmtLocalDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtLocalDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function isoToLocalYMD(iso) {
    if (!iso) return todayYMD();
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? todayYMD() : ui.ymd(d);
}

function buildTxTimestamp(ymdStr) {
    const t = todayYMD();
    if (!ymdStr || ymdStr === t) return new Date().toISOString();
    const [y, m, d] = ymdStr.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0).toISOString();
}

function parseAmount(raw) {
    const cleaned = String(raw ?? '').trim().replace(/\s+/g, '').replace(/[^0-9.,-]/g, '');
    if (!cleaned) return NaN;
    const commaCount = (cleaned.match(/,/g) || []).length;
    const dotCount = (cleaned.match(/\./g) || []).length;
    let normalized = cleaned;
    if (commaCount > 0 && dotCount > 0) {
        if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
            normalized = cleaned.replace(/\./g, '').replace(',', '.');
        } else {
            normalized = cleaned.replace(/,/g, '');
        }
    } else if (commaCount > 1) {
        normalized = cleaned.replace(/,/g, '');
    } else if (commaCount === 1) {
        normalized = /^-?\d{1,3},\d{3}$/.test(cleaned) ? cleaned.replace(',', '') : cleaned.replace(',', '.');
    } else if (dotCount > 1) {
        normalized = cleaned.replace(/\./g, '');
    }
    const n = Number(normalized);
    return Number.isFinite(n) ? Math.abs(n) : NaN;
}

function ctp(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(`--ctp-${name}`).trim();
}

function ctpChart(name) {
    const hex = ctp(name);
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
    return `${hex}${ui.theme.light() ? 'bf' : 'cc'}`;
}

function catTone(cat) {
    let h = 0;
    for (let i = 0; i < cat.length; i++) h = (h * 31 + cat.charCodeAt(i)) >>> 0;
    return CAT_TONES[h % CAT_TONES.length];
}

const catOption = (c) => ({ value: c, label: c, dot: catTone(c) });
const categoryOptions = (keep = '') => [...new Set([...state.config.categories, ...(keep ? [keep] : [])])].map(catOption);

async function saveConfig(patch) {
    try {
        state.config = await api.patch(spaceUrl('/config'), patch);
        return true;
    } catch (err) {
        ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
        return false;
    }
}

async function createCategory(name) {
    if (!(await saveConfig({ addCategories: [name] }))) return null;
    const saved = state.config.categories.find((c) => c.toLowerCase() === name.toLowerCase()) || name;
    ui.toast(`Added category ${saved}`, { tone: 'green', icon: 'circle-check', timeout: 2000 });
    return catOption(saved);
}

const categorySelect = (name, value, extra = {}) => ui.select({ name, value, searchable: true, create: createCategory, options: categoryOptions(value), ...extra });

async function loadSpaceTags() {
    try {
        return await api.get(spaceUrl('/tags'));
    } catch {
        return [];
    }
}

const tagChip = (t) => ui.chip(t, { mono: true, remove: 'tag-remove' }).replace('bg-surface0', 'bg-surface1');
const tagValues = (host) => [...host.querySelectorAll('[data-action="tag-remove"]')].map((b) => b.dataset.value);

const tagFieldHtml = (name, tags = [], placeholder = 'Add tag and press Enter') => `<div data-tags data-name="${ui.esc(name)}" class="flex flex-wrap items-center gap-1.5 rounded-2xl bg-surface0 p-1.5 focus-within:ring-2 focus-within:ring-mauve/40">${tags.map(tagChip).join('')}<input name="${ui.esc(name)}-input" data-tag-input autocomplete="off" spellcheck="false" placeholder="${ui.esc(placeholder)}" class="min-w-44 flex-1 bg-transparent px-2 py-1 text-sm text-text placeholder:text-overlay0 outline-none pointer-coarse:text-[16px]"></div>`;

ui.on('tag-remove', (b) => {
    const host = b.closest('[data-tags]');
    b.closest('span').remove();
    ui.emit(host, tagValues(host));
});

function tagField(host, source) {
    const input = host.querySelector('[data-tag-input]');
    let known = [];
    let shown = [];
    let active = -1;
    let pop = null;
    Promise.resolve(source).then((t) => { known = [...t]; });

    const has = (t) => tagValues(host).some((v) => v.toLowerCase() === t.toLowerCase());
    const close = () => {
        if (pop && ui.popover.current?.el === pop) ui.popover.close();
        pop = null;
    };
    const add = (raw) => {
        const v = raw.trim();
        input.value = '';
        active = -1;
        close();
        if (!v || has(v)) return;
        input.insertAdjacentHTML('beforebegin', tagChip(known.find((k) => k.toLowerCase() === v.toLowerCase()) || v));
        ui.icons(host);
        ui.emit(host, tagValues(host));
    };
    const suggest = () => {
        const q = input.value.trim();
        shown = q ? known.filter((t) => !has(t)).map((t) => ({ t, s: ui.fuzzy(q, t) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).slice(0, 8).map((x) => x.t) : [];
        active = Math.min(active, shown.length - 1);
        if (!shown.length) return close();
        if (!pop?.isConnected) {
            pop = ui.popover.open(host, '<ul role="listbox" data-scroll="lane" class="-mr-1.5 max-h-72 overflow-y-auto"></ul>', { matchWidth: true, onClose: () => { pop = null; } });
            pop.addEventListener('pointerdown', (e) => e.preventDefault());
            pop.addEventListener('click', (e) => {
                const li = e.target.closest('[data-tag-option]');
                if (li) add(li.dataset.tagOption);
            });
            pop.addEventListener('mousemove', (e) => {
                const li = e.target.closest('[data-index]');
                if (li && Number(li.dataset.index) !== active) {
                    active = Number(li.dataset.index);
                    suggest();
                }
            });
        }
        const list = pop.querySelector('ul');
        list.innerHTML = shown.map((t, i) => `<li role="option" aria-selected="${i === active}" data-index="${i}" data-tag-option="${ui.esc(t)}" class="flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${i === active ? 'bg-surface0 text-text' : 'text-subtext0'}"><i data-lucide="tag" class="size-4 shrink-0 text-overlay1"></i><span class="min-w-0 flex-1 truncate font-mono">${ui.esc(t)}</span></li>`).join('');
        ui.icons(list);
        list.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
    };

    input.addEventListener('input', () => {
        active = -1;
        suggest();
    });
    input.addEventListener('blur', close);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' && shown.length) {
            e.preventDefault();
            active = Math.min(shown.length - 1, active + 1);
            suggest();
        } else if (e.key === 'ArrowUp' && shown.length) {
            e.preventDefault();
            active = Math.max(-1, active - 1);
            suggest();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            add(active >= 0 && pop ? shown[active] : input.value);
        }
    });

    return {
        values: () => tagValues(host),
        learn: (tags) => { known = [...new Set([...known, ...tags])]; },
        clear: () => {
            input.value = '';
            host.querySelectorAll('[data-action="tag-remove"]').forEach((b) => b.closest('span').remove());
        },
    };
}

async function confirmDeleteTransaction(tx) {
    const { ok } = await ui.confirm({ title: `Delete ${tx.name}?`, message: 'This permanently deletes the transaction and its attachments.', confirmLabel: 'Delete', danger: true, icon: 'trash-2' });
    if (!ok) return false;
    try {
        await api.del(spaceUrl(`/transactions/${tx.id}`));
    } catch (err) {
        ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
        return false;
    }
    ui.toast('Transaction deleted', { tone: 'red', icon: 'trash-2' });
    return true;
}

function destroyCharts() {
    for (const c of state.charts) c.destroy();
    state.charts = [];
}

function currencyOptions(codes) {
    const list = codes?.length ? codes : state.currencies.map((c) => c.code);
    const byCode = new Map(state.currencies.map((c) => [c.code, c]));
    return list.map((code) => {
        const c = byCode.get(code);
        return { value: code, label: c ? `${c.code} (${c.symbol})` : code, hint: c ? c.name : '' };
    });
}

function currencyPicker(name, data) {
    const codes = data.availableCurrencies || [];
    if (codes.length === 1 && codes[0] === data.currency) return '';
    return ui.select({ name, value: data.currency, pill: true, icon: 'coins', options: currencyOptions(codes) });
}

function allCurrencyOptions() {
    return state.currencies.map((c) => ({ value: c.code, label: `${c.code} (${c.symbol})`, hint: c.name }));
}

function intervalLabel(r) {
    switch (r.interval) {
        case 'daily': return 'Daily';
        case 'custom_days': return `Every ${r.intervalDays} day${r.intervalDays === 1 ? '' : 's'}`;
        case 'weekly': return 'Weekly';
        case 'monthly': return 'Monthly';
        case 'quarterly': return 'Quarterly';
        case 'yearly': return 'Yearly';
        default: return r.interval;
    }
}

async function compressImageIfNeeded(file) {
    if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.size <= 400 * 1024) {
        return file;
    }
    const bitmap = await createImageBitmap(file);
    let maxEdge = 2048;
    let quality = 0.92;
    const render = async () => {
        const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
        const w = Math.max(1, Math.round(bitmap.width * scale));
        const h = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
        const blob = await new Promise((res) => canvas.toBlob((b) => res(b), 'image/webp', quality))
            || await new Promise((res) => canvas.toBlob((b) => res(b), 'image/jpeg', quality));
        return blob;
    };
    let blob = await render();
    if (blob && blob.size > 400 * 1024) {
        maxEdge = 1600;
        quality = 0.82;
        blob = await render();
    }
    bitmap.close();
    if (!blob || blob.size >= file.size) return file;
    const ext = blob.type === 'image/webp' ? '.webp' : '.jpg';
    const base = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${base}${ext}`, { type: blob.type });
}

const viewerBar = (title, tools = '', close = 'viewer-close') => `<div class="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-2 p-3 *:pointer-events-auto">
    <span class="flex h-10 min-w-0 items-center rounded-full bg-surface0 px-4 max-sm:hidden"><span data-tip="${ui.esc(title)}" data-tip-truncate class="truncate text-sm text-text">${ui.esc(title)}</span></span>
    ${tools ? `<span class="ml-auto flex h-10 shrink-0 items-center gap-0.5 rounded-full bg-surface0 p-1">${tools}</span>` : '<span class="ml-auto"></span>'}
    ${ui.iconButton('x', { tip: 'Close', variant: 'secondary', action: close })}
</div>`;

const divider = '<span class="mx-1 h-5 w-px bg-surface1"></span>';

const imageViewer = (src, title) => `<section class="fixed inset-0 z-50 flex items-center justify-center bg-base">
    <img src="${ui.esc(src)}" alt="${ui.esc(title)}" class="max-h-full max-w-full object-contain">
    ${viewerBar(title)}
</section>`;

const openViewer = (html, onClose) => {
    ui.layer().insertAdjacentHTML('beforeend', html);
    const el = ui.layer().lastElementChild;
    const entry = {
        el,
        dismissible: true,
        close() {
            if (!el.isConnected) return;
            el.remove();
            ui.modal.stack.splice(ui.modal.stack.indexOf(entry), 1);
            onClose?.();
        },
    };
    ui.modal.stack.push(entry);
    ui.icons(el);
    return entry;
};

ui.on('viewer-close', () => ui.modal.stack.at(-1)?.close());

const PDFJS = '/static/js/pdfjs';

const readerTools = () => {
    const tool = (icon, tip, action) => ui.iconButton(icon, { tip, size: 'sm', variant: 'inset', action });
    return `<input name="reader-page" data-reader-page inputmode="numeric" autocomplete="off" aria-label="Page number" class="h-8 w-12 rounded-full bg-surface1 text-center text-sm text-text tabular-nums outline-none transition-shadow focus:ring-2 focus:ring-mauve/40 pointer-coarse:text-[16px]">
        <span data-reader-count class="px-1.5 text-xs whitespace-nowrap tabular-nums text-overlay1">/ 0</span>${divider}
        <span class="flex items-center gap-0.5">${tool('zoom-out', 'Zoom out', 'reader-zoom-out')}${tool('move-horizontal', 'Fit to width', 'reader-fit')}${tool('zoom-in', 'Zoom in', 'reader-zoom-in')}</span>${divider}
        ${tool('external-link', "Open in the browser's viewer", 'reader-open')}`;
};

const readerFull = (title) => `<section class="fixed inset-0 z-50 bg-base">
    <div data-reader-container data-scroll tabindex="-1" class="absolute inset-0 overflow-auto overscroll-contain outline-none"><div class="pdfViewer pt-16 pb-3"></div></div>
    <div data-reader-loading class="pointer-events-none absolute inset-0 grid place-items-center text-overlay1">${ui.spinner('size-6')}</div>
    ${viewerBar(title, readerTools(), 'reader-close')}
</section>`;

const reader = {
    modules: null,
    view: null,
    task: null,
    seq: 0,
    pinch: 1,
    abort: null,
    observer: null,
    src: '',

    load() {
        reader.modules ||= (async () => {
            const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${PDFJS}/web/pdf_viewer.css` });
            document.head.append(link);
            const lib = await import(`${PDFJS}/build/pdf.min.mjs`);
            lib.GlobalWorkerOptions.workerSrc = `${PDFJS}/build/pdf.worker.min.mjs`;
            const viewer = await import(`${PDFJS}/web/pdf_viewer.mjs`);
            return { lib, viewer };
        })().catch((err) => {
            reader.modules = null;
            throw err;
        });
        return reader.modules;
    },

    async open(root, src, title) {
        reader.close();
        const seq = reader.seq;
        reader.src = src;
        const container = root.querySelector('[data-reader-container]');
        const loading = root.querySelector('[data-reader-loading]');
        const page = root.querySelector('[data-reader-page]');
        reader.abort = new AbortController();
        const { signal } = reader.abort;
        loading.hidden = false;
        try {
            const { lib, viewer } = await reader.load();
            if (seq !== reader.seq) return;
            const eventBus = new viewer.EventBus();
            const linkService = new viewer.PDFLinkService({ eventBus, externalLinkTarget: viewer.LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer' });
            const pdfViewer = new viewer.PDFViewer({ container, viewer: container.firstElementChild, eventBus, linkService, removePageBorders: true, annotationEditorMode: lib.AnnotationEditorType.DISABLE });
            linkService.setViewer(pdfViewer);
            eventBus.on('pagesinit', () => {
                pdfViewer.currentScaleValue = ui.media.mobile() ? 'page-width' : 'auto';
                container.scrollTop = 0;
                loading.hidden = true;
            });
            eventBus.on('pagechanging', ({ pageNumber }) => { if (document.activeElement !== page) page.value = String(pageNumber); });
            eventBus.on('scalechanging', ({ presetValue }) => reader.renderFit(root, presetValue));
            new lib.TouchManager({
                container,
                isPinchingDisabled: () => !pdfViewer.pdfDocument,
                onPinching: (origin, prev, dist) => {
                    reader.pinch *= dist / prev;
                    const scale = pdfViewer.currentScale;
                    if (Math.round(scale * reader.pinch * 100) === Math.round(scale * 100)) return;
                    pdfViewer.updateScale({ scaleFactor: reader.pinch, origin, drawingDelay: 400 });
                    reader.pinch = 1;
                },
                onPinchEnd: () => { reader.pinch = 1; },
                signal,
            });
            reader.observer = new ResizeObserver(() => {
                const v = reader.view;
                if (v === pdfViewer && v.pdfDocument && ['auto', 'page-width', 'page-fit'].includes(v.currentScaleValue)) {
                    // PDF.js does not refit on resize; assigning the same preset recomputes it for the new width.
                    v.currentScaleValue = v.currentScaleValue;
                }
            });
            reader.observer.observe(container);
            reader.view = pdfViewer;
            reader.task = lib.getDocument({ url: src, wasmUrl: `${PDFJS}/wasm/` });
            const doc = await reader.task.promise;
            if (seq !== reader.seq) return;
            pdfViewer.setDocument(doc);
            linkService.setDocument(doc);
            root.querySelector('[data-reader-count]').textContent = `/ ${doc.numPages}`;
            page.value = '1';
        } catch (err) {
            if (seq !== reader.seq) return;
            loading.hidden = true;
            ui.toast(`Failed to open "${title}": ${err.message}`, { tone: 'red', icon: 'circle-alert' });
        }

        page.addEventListener('focus', () => page.select(), { signal });
        page.addEventListener('keydown', (e) => { if (e.key === 'Enter') page.blur(); }, { signal });
        page.addEventListener('change', () => {
            const v = reader.view;
            if (!v?.pdfDocument) return;
            const n = Math.round(Number(page.value));
            if (n >= 1 && n <= v.pagesCount) v.currentPageNumber = n;
            page.value = String(v.currentPageNumber);
        }, { signal });
    },

    renderFit(root, preset) {
        const b = root.querySelector('[data-action="reader-fit"]');
        const width = preset === 'page-width';
        b.innerHTML = `<i data-lucide="${width ? 'move-vertical' : 'move-horizontal'}" class="size-4"></i>`;
        b.dataset.tip = width ? 'Fit page' : 'Fit to width';
        b.setAttribute('aria-label', b.dataset.tip);
        ui.icons(b);
    },

    close() {
        reader.seq++;
        reader.abort?.abort();
        reader.abort = null;
        reader.observer?.disconnect();
        reader.observer = null;
        reader.view?.setDocument(null);
        reader.view = null;
        reader.task?.destroy();
        reader.task = null;
    },
};

ui.on('reader-zoom-in', () => reader.view?.increaseScale());
ui.on('reader-zoom-out', () => reader.view?.decreaseScale());
ui.on('reader-fit', () => {
    if (reader.view) reader.view.currentScaleValue = reader.view.currentScaleValue === 'page-width' ? 'page-fit' : 'page-width';
});
ui.on('reader-open', () => window.open(reader.src, '_blank', 'noopener'));
ui.on('reader-close', () => ui.modal.stack.at(-1)?.close());

function openAttachment(id, mime, name) {
    const src = spaceUrl(`/attachments/${id}`);
    if (mime === 'application/pdf') {
        const entry = openViewer(readerFull(name), () => reader.close());
        reader.open(entry.el, src, name);
    } else {
        openViewer(imageViewer(src, name));
    }
}

function rowCheck(checked, label, attrs) {
    return `<button type="button" role="checkbox" aria-checked="${checked}" aria-label="${ui.esc(label)}" ${attrs} class="group/check -m-1.5 grid size-8 shrink-0 place-items-center rounded-full ${ui.cls.focus}"><span class="grid size-5 place-items-center rounded-lg ${checked ? 'bg-mauve text-crust' : 'bg-surface1 group-hover/check:bg-surface2'}">${checked ? '<i data-lucide="check" class="size-3.5" stroke-width="3"></i>' : ''}</span></button>`;
}

function cycleBar(cycle) {
    if (!cycle) return '';
    return `<div class="inline-flex items-center justify-between gap-1 rounded-full bg-mantle p-1 max-sm:flex max-sm:w-full">
        ${ui.iconButton('chevron-left', { tip: 'Previous cycle', size: 'sm', action: 'cycle-prev' })}
        <span class="px-2 text-sm font-medium text-text whitespace-nowrap">${ui.esc(cycle.label)}<span class="ml-2 text-xs font-normal text-overlay1 max-md:hidden">${ui.fmtDate(cycle.startDate)} - ${ui.fmtDate(cycle.endDate)}</span></span>
        <span class="flex items-center gap-0.5">${ui.iconButton('chevron-right', { tip: 'Next cycle', size: 'sm', action: 'cycle-next' })}${ui.button('Today', { variant: 'ghost', size: 'sm', action: 'cycle-today' })}</span>
    </div>`;
}

async function loadCycle(year, month) {
    if (!state.spaceId) {
        state.cycle = null;
        return;
    }
    const params = new URLSearchParams({ today: todayYMD() });
    if (year && month) {
        params.set('year', String(year));
        params.set('month', String(month));
    }
    state.cycle = await api.get(spaceUrl(`/cycle?${params}`));
}

async function shiftCycle(delta) {
    if (!state.cycle) await loadCycle();
    const d = new Date(state.cycle.year, state.cycle.month - 1 + delta, 1);
    await loadCycle(d.getFullYear(), d.getMonth() + 1);
    app.refresh();
}

function renderAmount(tx) {
    const color = tx.type === 'income' ? 'text-green' : 'text-red';
    const badge = tx.currency !== state.config.defaultCurrency ? ` ${ui.chip(tx.currency, { mono: true })}` : '';
    return `<span class="font-mono text-sm font-medium tabular-nums ${color}">${ui.esc(fmtMoney(tx.amount, tx.currency))}</span>${badge}`;
}

function openTransactionModal({ tx = null, onSaved = null } = {}) {
    let savedTx = tx;
    let isEdit = Boolean(savedTx);
    let dirtyOnClose = false;
    let currentType = savedTx ? savedTx.type : 'expense';
    let currentCurrency = savedTx ? savedTx.currency : (state.currency || state.config.defaultCurrency);
    let currentDate = savedTx ? isoToLocalYMD(savedTx.date) : todayYMD();
    let existingAttachments = savedTx ? [...(savedTx.attachments || [])] : [];
    let pendingFiles = [];
    let editScope = 'single';
    let addMore = false;

    let currentCategory = savedTx ? savedTx.category : 'Uncategorized';

    const renderAttachmentsList = () => {
        const items = [
            ...existingAttachments.map((a) => `
                <li class="flex items-center gap-2 rounded-xl bg-surface0/50 px-3 py-2 text-xs">
                    <i data-lucide="${a.mimeType === 'application/pdf' ? 'file-text' : 'image'}" class="size-4 shrink-0 text-mauve"></i>
                    <button type="button" data-att-open="${ui.esc(a.id)}" data-att-mime="${ui.esc(a.mimeType)}" data-att-name="${ui.esc(a.filename)}" class="min-w-0 flex-1 ${ui.cls.rowText} rounded-lg text-left text-text hover:text-blue ${ui.cls.focus}">${ui.esc(a.filename)}</button>
                    <span class="font-mono text-overlay1">${Math.max(1, Math.round(a.size / 1024))} KB</span>
                    ${ui.iconButton('x', { tip: 'Remove', size: 'sm', variant: 'danger', attrs: `data-att-del="${ui.esc(a.id)}"` })}
                </li>`),
            ...pendingFiles.map((f, idx) => `
                <li class="flex items-center gap-2 rounded-xl bg-surface0/50 px-3 py-2 text-xs">
                    <i data-lucide="${f.type === 'application/pdf' ? 'file-text' : 'image'}" class="size-4 shrink-0 text-blue"></i>
                    <span class="min-w-0 flex-1 ${ui.cls.rowText} text-text">${ui.esc(f.name)}</span>
                    <span class="font-mono text-overlay1">${Math.max(1, Math.round(f.size / 1024))} KB</span>
                    ${ui.iconButton('x', { tip: 'Remove', size: 'sm', variant: 'danger', attrs: `data-pending-del="${idx}"` })}
                </li>`),
        ];
        return items.join('');
    };

    const m = ui.modal.open({
        title: isEdit ? 'Edit transaction' : 'Add transaction',
        icon: isEdit ? 'pencil' : 'plus',
        size: 'md',
        onClose: () => {
            if (dirtyOnClose) onSaved ? onSaved() : app.refresh();
        },
        body: `<form id="tx-form" novalidate class="grid gap-4 pt-1 sm:grid-cols-2">
            <div class="sm:col-span-2">${ui.segmented({ name: 'tx-type', value: currentType, full: true, options: [{ value: 'expense', label: 'Expense', icon: 'arrow-up-right' }, { value: 'income', label: 'Income', icon: 'arrow-down-left' }] })}</div>
            <div class="sm:col-span-2">${ui.field('Name', ui.input({ name: 'tx-name', value: savedTx?.name || '', placeholder: 'Coffee, Rent, Salary...', attrs: 'autofocus' }))}</div>
            ${ui.field('Amount', ui.input({ name: 'tx-amount', value: savedTx ? String(savedTx.amount) : '', placeholder: '0.00', attrs: 'inputmode="decimal"' }))}
            ${ui.field('Currency', ui.select({ name: 'tx-currency', value: currentCurrency, searchable: true, options: allCurrencyOptions() }))}
            ${ui.field('Category', categorySelect('tx-category', currentCategory))}
            ${ui.field('Date', ui.datePicker({ name: 'tx-date', value: currentDate }))}
            <div class="sm:col-span-2">${ui.field('Tags', tagFieldHtml('tx-tags', savedTx?.tags || []), { group: true })}</div>
            <div class="sm:col-span-2">${ui.field('Notes', ui.textarea({ name: 'tx-notes', value: savedTx?.notes || '', placeholder: 'Optional notes or receipt details', rows: 3 }))}</div>
            <div class="sm:col-span-2 flex flex-col gap-2">
                <span class="${ui.cls.label} px-1">Attachments</span>
                ${ui.dropZone({ name: 'tx-files', title: 'Drop receipts or PDFs', hint: 'Images compressed automatically, files up to 10 MB', accept: 'image/*,.pdf', multiple: true })}
                <ul data-att-list class="flex flex-col gap-1.5 empty:hidden">${renderAttachmentsList()}</ul>
            </div>
            ${isEdit && savedTx.recurringId ? `<div class="sm:col-span-2">${ui.field('Apply changes to', ui.choices({ name: 'tx-scope', value: 'single', options: [
                { value: 'single', label: 'Only this transaction', hint: 'Leaves other occurrences and the recurring rule unchanged' },
                { value: 'future', label: 'This and all future transactions', hint: 'Updates this entry, newer occurrences, and the recurring rule' },
                { value: 'all', label: 'All transactions', hint: 'Updates every linked occurrence and the recurring rule' },
            ] }), { group: true })}</div>` : ''}
        </form>`,
        footer: `<div class="flex w-full flex-wrap items-center gap-2">
            ${!isEdit ? `<div data-tx-add-more-wrap class="mr-auto">${ui.checkbox({ name: 'tx-add-more', label: 'Add more', checked: false })}</div>` : ''}
            ${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}
            ${ui.button(isEdit ? 'Save' : 'Add', { icon: isEdit ? 'check' : 'plus', variant: 'primary', type: 'submit', attrs: 'form="tx-form" data-tx-submit' })}
        </div>`,
    });

    const form = m.el.querySelector('#tx-form');
    const attHost = m.el.querySelector('[data-att-list]');
    const refreshAtts = () => {
        attHost.innerHTML = renderAttachmentsList();
        ui.icons(attHost);
    };

    const tags = tagField(m.el.querySelector('[data-tags]'), loadSpaceTags());

    m.el.addEventListener('ui-change', async (e) => {
        const { name, value } = e.detail;
        if (name === 'tx-type') {
            currentType = value;
        } else if (name === 'tx-currency') {
            currentCurrency = value;
        } else if (name === 'tx-category') {
            currentCategory = value;
        } else if (name === 'tx-date') {
            currentDate = value || todayYMD();
        } else if (name === 'tx-scope') {
            editScope = value;
        } else if (name === 'tx-add-more') {
            addMore = value;
        } else if (name === 'tx-files') {
            ui.cursor.progress(true);
            try {
                for (const rawFile of value) {
                    const file = await compressImageIfNeeded(rawFile);
                    if (file.size > 10 * 1024 * 1024) {
                        ui.toast(`${file.name} exceeds 10 MB limit`, { tone: 'red', icon: 'alert-circle' });
                        continue;
                    }
                    if (isEdit && savedTx) {
                        const fd = new FormData();
                        fd.append('file', file);
                        const att = await api.req(spaceUrl(`/transactions/${savedTx.id}/attachments`), { method: 'POST', body: fd });
                        existingAttachments.push(att);
                        dirtyOnClose = true;
                    } else {
                        pendingFiles.push(file);
                    }
                }
                refreshAtts();
            } catch (err) {
                ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
            } finally {
                ui.cursor.progress(false);
            }
        }
    });

    m.el.addEventListener('click', async (e) => {
        if (e.target.closest('[data-close]')) {
            m.close();
            return;
        }
        const openBtn = e.target.closest('[data-att-open]');
        if (openBtn) {
            openAttachment(openBtn.dataset.attOpen, openBtn.dataset.attMime, openBtn.dataset.attName);
            return;
        }
        const delBtn = e.target.closest('[data-att-del]');
        if (delBtn && isEdit && savedTx) {
            const attId = delBtn.dataset.attDel;
            try {
                await api.del(spaceUrl(`/transactions/${savedTx.id}/attachments/${attId}`));
                existingAttachments = existingAttachments.filter((a) => a.id !== attId);
                dirtyOnClose = true;
                refreshAtts();
                ui.toast('Attachment removed', { tone: 'neutral', icon: 'trash-2' });
            } catch (err) {
                ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
            }
            return;
        }
        const pendDel = e.target.closest('[data-pending-del]');
        if (pendDel) {
            pendingFiles.splice(Number(pendDel.dataset.pendingDel), 1);
            refreshAtts();
        }
    });

    m.el.addEventListener('input', (e) => {
        if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target);
    });

    const uploadPending = async (txID) => {
        while (pendingFiles.length) {
            const file = pendingFiles[0];
            const fd = new FormData();
            fd.append('file', file);
            const att = await api.req(spaceUrl(`/transactions/${txID}/attachments`), { method: 'POST', body: fd });
            pendingFiles.shift();
            existingAttachments.push(att);
            refreshAtts();
        }
    };

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nameEl = form.querySelector('[data-name="tx-name"]');
        const amtEl = form.querySelector('[data-name="tx-amount"]');
        const notesEl = form.querySelector('[data-name="tx-notes"]');
        const nameVal = nameEl.value.trim();
        const amtVal = parseAmount(amtEl.value);
        if (!nameVal) return ui.invalid(nameEl, 'Name is required');
        if (!Number.isFinite(amtVal) || amtVal <= 0) return ui.invalid(amtEl, 'Enter a positive amount');

        const payload = {
            type: currentType,
            name: nameVal,
            amount: amtVal,
            currency: currentCurrency,
            category: currentCategory,
            tags: tags.values(),
            notes: notesEl.value.trim(),
            date: buildTxTimestamp(currentDate),
        };

        try {
            if (isEdit && savedTx) {
                await api.put(spaceUrl(`/transactions/${savedTx.id}?scope=${encodeURIComponent(editScope)}`), payload);
                dirtyOnClose = true;
                await uploadPending(savedTx.id);
                dirtyOnClose = false;
                ui.toast('Transaction updated', { tone: 'green', icon: 'circle-check' });
                m.close();
            } else {
                const created = await api.post(spaceUrl('/transactions'), payload);
                tags.learn(created.tags || []);
                savedTx = created;
                isEdit = true;
                dirtyOnClose = true;
                const titleEl = m.el.querySelector('h2');
                if (titleEl) titleEl.textContent = 'Edit transaction';
                const submitBtn = m.el.querySelector('[data-tx-submit]');
                if (submitBtn) submitBtn.lastElementChild.textContent = 'Save';
                await uploadPending(created.id);
                dirtyOnClose = false;
                ui.toast('Transaction added', { tone: 'green', icon: 'circle-check' });
                if (addMore) {
                    savedTx = null;
                    isEdit = false;
                    if (titleEl) titleEl.textContent = 'Add transaction';
                    if (submitBtn) submitBtn.lastElementChild.textContent = 'Add';
                    nameEl.value = '';
                    amtEl.value = '';
                    notesEl.value = '';
                    tags.clear();
                    existingAttachments = [];
                    pendingFiles = [];
                    refreshAtts();
                    nameEl.focus();
                } else {
                    m.close();
                }
            }
            onSaved ? onSaved() : app.refresh();
        } catch (err) {
            ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
        }
    });
}

function openTransactionDetail(tx) {
    const atts = (tx.attachments || []).map((a) => `
        <li class="flex items-center gap-3 rounded-2xl bg-surface0/50 px-3 py-2.5 text-sm">
            <i data-lucide="${a.mimeType === 'application/pdf' ? 'file-text' : 'image'}" class="size-4 shrink-0 text-mauve"></i>
            <span class="min-w-0 flex-1 ${ui.cls.rowText} text-text">${ui.esc(a.filename)}</span>
            <span class="font-mono text-xs text-overlay1">${Math.max(1, Math.round(a.size / 1024))} KB</span>
            ${ui.button('Open', { size: 'sm', variant: 'secondary', attrs: `data-det-open="${ui.esc(a.id)}" data-det-mime="${ui.esc(a.mimeType)}" data-det-name="${ui.esc(a.filename)}"` })}
        </li>`).join('');

    const authorName = isSharedSpace() ? memberName(tx.userId) : '';
    const m = ui.modal.open({
        title: tx.name,
        icon: tx.type === 'income' ? 'arrow-down-left' : 'arrow-up-right',
        tone: tx.type === 'income' ? 'green' : 'red',
        subtitle: authorName ? `${ui.esc(fmtLocalDateTime(tx.date))} · ${ui.esc(authorName)}` : ui.esc(fmtLocalDateTime(tx.date)),
        size: 'md',
        body: `<div class="flex flex-col gap-5 pt-1">
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface0/50 p-4">
                <div class="min-w-0"><p class="text-xs text-overlay1">Amount</p><p class="mt-0.5 font-display text-2xl tabular-nums ${tx.type === 'income' ? 'text-green' : 'text-red'}">${ui.esc(fmtMoney(tx.amount, tx.currency))}</p></div>
                <div class="flex flex-wrap items-center gap-2">${authorName ? `<span class="inline-flex items-center gap-1.5 rounded-full bg-surface0 py-1 pr-2.5 pl-1 text-xs font-medium text-text">${ui.avatar(authorName, authUI.userTone(authorName), 'size-6 text-xs')}${ui.esc(authorName)}</span>` : ''}${ui.chip(tx.category, { tone: catTone(tx.category) })}${tx.recurringId ? ui.chip('Recurring', { tone: 'mauve', icon: 'repeat' }) : ''}</div>
            </div>
            ${tx.tags?.length ? `<section class="flex flex-col gap-2"><p class="${ui.cls.label} px-1">Tags</p><div class="flex flex-wrap gap-1.5">${tx.tags.map((t) => ui.chip(t, { mono: true })).join('')}</div></section>` : ''}
            ${tx.notes ? `<section class="flex flex-col gap-2"><p class="${ui.cls.label} px-1">Notes</p><div class="${ui.cls.well} whitespace-pre-wrap p-4 text-sm leading-relaxed text-subtext1">${ui.esc(tx.notes)}</div></section>` : ''}
            ${atts ? `<section class="flex flex-col gap-2"><p class="${ui.cls.label} px-1">Attachments</p><ul class="flex flex-col gap-2">${atts}</ul></section>` : ''}
        </div>`,
        footer: `${ui.button('Delete', { variant: 'danger', icon: 'trash-2', attrs: 'data-det-delete' })}${ui.button('Edit', { variant: 'primary', icon: 'pencil', attrs: 'data-det-edit' })}`,
    });

    m.el.addEventListener('click', async (e) => {
        const openBtn = e.target.closest('[data-det-open]');
        if (openBtn) {
            openAttachment(openBtn.dataset.detOpen, openBtn.dataset.detMime, openBtn.dataset.detName);
            return;
        }
        if (e.target.closest('[data-det-edit]')) {
            m.close();
            openTransactionModal({ tx });
            return;
        }
        if (e.target.closest('[data-det-delete]')) {
            m.close();
            if (await confirmDeleteTransaction(tx)) app.refresh();
        }
    });
}

function openRecurringModal({ rule = null, mode = 'create', onSaved = null } = {}) {
    const isResume = mode === 'resume';
    const isEdit = mode === 'edit';
    let currentType = rule ? rule.type : 'expense';
    let currentCurrency = rule ? rule.currency : (state.currency || state.config.defaultCurrency);
    let currentInterval = rule ? rule.interval : 'monthly';
    let currentStart = isResume ? todayYMD() : (rule ? rule.startDate : todayYMD());
    let currentEnd = rule?.endDate || '';
    let editScope = 'future';
    let currentCategory = rule ? rule.category : 'Uncategorized';

    const m = ui.modal.open({
        title: isResume ? 'Resume recurring rule' : isEdit ? 'Edit recurring rule' : 'New recurring rule',
        icon: isResume ? 'play' : 'repeat',
        size: 'md',
        body: `<form id="rec-form" novalidate class="grid gap-4 pt-1 sm:grid-cols-2">
            <div class="sm:col-span-2">${ui.segmented({ name: 'rec-type', value: currentType, full: true, options: [{ value: 'expense', label: 'Expense', icon: 'arrow-up-right' }, { value: 'income', label: 'Income', icon: 'arrow-down-left' }] })}</div>
            <div class="sm:col-span-2">${ui.field('Name', ui.input({ name: 'rec-name', value: rule?.name || '', placeholder: 'Rent, Netflix, Paycheck...', attrs: 'autofocus' }))}</div>
            ${ui.field('Amount', ui.input({ name: 'rec-amount', value: rule ? String(rule.amount) : '', placeholder: '0.00', attrs: 'inputmode="decimal"' }))}
            ${ui.field('Currency', ui.select({ name: 'rec-currency', value: currentCurrency, searchable: true, options: allCurrencyOptions() }))}
            ${ui.field('Category', categorySelect('rec-category', currentCategory))}
            ${ui.field('Interval', ui.select({ name: 'rec-interval', value: currentInterval, options: [
                { value: 'daily', label: 'Daily' },
                { value: 'custom_days', label: 'Every N days' },
                { value: 'weekly', label: 'Weekly' },
                { value: 'monthly', label: 'Monthly' },
                { value: 'quarterly', label: 'Quarterly' },
                { value: 'yearly', label: 'Yearly' },
            ] }))}
            <div data-rec-days class="${currentInterval === 'custom_days' ? '' : 'hidden'} sm:col-span-2">${ui.field('Repeat every (days)', ui.number({ name: 'rec-days', value: rule?.intervalDays || 14, min: 1, max: 365, unit: 'days' }))}</div>
            ${ui.field(isResume ? 'New start date' : 'Start date', ui.datePicker({ name: 'rec-start', value: currentStart }))}
            ${ui.field('End date (optional)', ui.datePicker({ name: 'rec-end', value: currentEnd, placeholder: 'Indefinite' }))}
            <div class="sm:col-span-2">${ui.field('Tags', tagFieldHtml('rec-tags', rule?.tags || []), { group: true })}</div>
            <div class="sm:col-span-2">${ui.field('Notes', ui.textarea({ name: 'rec-notes', value: rule?.notes || '', placeholder: 'Optional notes', rows: 2 }))}</div>
            ${isEdit ? `<div class="sm:col-span-2">${ui.field('Apply changes to', ui.choices({ name: 'rec-scope', value: editScope, options: [
                { value: 'future', label: 'Future transactions only', hint: 'Past transactions keep their values and dates' },
                { value: 'all', label: 'All transactions', hint: 'Updates every past transaction too. A new schedule moves them onto its dates in order and removes any it no longer reaches' },
            ] }), { group: true })}</div>` : ''}
        </form>`,
        footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button(isResume ? 'Resume' : isEdit ? 'Save' : 'Create', { icon: isResume ? 'play' : 'check', variant: 'primary', type: 'submit', attrs: 'form="rec-form"' })}`,
    });

    const form = m.el.querySelector('#rec-form');
    const tags = tagField(m.el.querySelector('[data-tags]'), loadSpaceTags());

    m.el.addEventListener('ui-change', (e) => {
        const { name, value } = e.detail;
        if (name === 'rec-type') currentType = value;
        else if (name === 'rec-currency') currentCurrency = value;
        else if (name === 'rec-category') currentCategory = value;
        else if (name === 'rec-interval') {
            currentInterval = value;
            m.el.querySelector('[data-rec-days]').classList.toggle('hidden', value !== 'custom_days');
        } else if (name === 'rec-start') currentStart = value || todayYMD();
        else if (name === 'rec-end') currentEnd = value;
        else if (name === 'rec-scope') editScope = value;
    });
    m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) m.close(); });
    m.el.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') ui.invalid(e.target); });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nameEl = form.querySelector('[data-name="rec-name"]');
        const amtEl = form.querySelector('[data-name="rec-amount"]');
        const daysEl = form.querySelector('[data-name="rec-days"]');
        const notesEl = form.querySelector('[data-name="rec-notes"]');
        const nameVal = nameEl.value.trim();
        const amtVal = parseAmount(amtEl.value);
        if (!nameVal) return ui.invalid(nameEl, 'Name is required');
        if (!Number.isFinite(amtVal) || amtVal <= 0) return ui.invalid(amtEl, 'Enter a positive amount');

        const payload = {
            name: nameVal,
            type: currentType,
            amount: amtVal,
            currency: currentCurrency,
            category: currentCategory,
            tags: tags.values(),
            notes: notesEl.value.trim(),
            startDate: currentStart,
            endDate: currentEnd,
            interval: currentInterval,
            intervalDays: currentInterval === 'custom_days' ? Math.max(1, Number(daysEl.value) || 1) : 0,
            active: isEdit ? rule.active : true,
            timezoneOffsetMin: tzOffset(),
        };
        const q = `?today=${encodeURIComponent(todayYMD())}`;
        try {
            if (isResume) {
                await api.post(spaceUrl(`/recurring/${rule.id}/resume${q}`), payload);
                ui.toast('Recurring rule resumed', { tone: 'green', icon: 'play' });
            } else if (isEdit) {
                await api.put(spaceUrl(`/recurring/${rule.id}${q}&scope=${editScope}`), payload);
                ui.toast('Recurring rule saved', { tone: 'green', icon: 'circle-check' });
            } else {
                await api.post(spaceUrl(`/recurring${q}`), payload);
                ui.toast('Recurring rule created', { tone: 'green', icon: 'circle-check' });
            }
            m.close();
            onSaved ? onSaved() : app.refresh();
        } catch (err) {
            ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
        }
    });
}

function openImportModal() {
    let parsedHeaders = [];
    let parsedRows = [];
    let preset = 'v4';
    let skipDuplicates = true;
    let replaceCategories = false;
    let mapping = { date: '', name: '', amount: '', type: '', category: '', currency: '', tags: '', notes: '' };

    const PRESETS = {
        v4: { label: 'ExpenseOwl v4', signed: true, map: { date: 'Date', name: 'Name', amount: 'Amount', type: '', category: 'Category', currency: 'Currency', tags: 'Tags', notes: '' } },
        actual: { label: 'Actual Budget', signed: true, map: { date: 'Date', name: 'Payee', amount: 'Amount', type: '', category: 'Category', currency: '', tags: '', notes: 'Notes' } },
        firefly: { label: 'Firefly III', map: { date: 'date', name: 'description', amount: 'amount', type: 'type', category: 'category_name', currency: 'currency_code', tags: 'tags', notes: 'notes' } },
        ynab: { label: 'YNAB', map: { date: 'Date', name: 'Payee', amount: 'Outflow', type: '', category: 'Category', currency: '', tags: '', notes: 'Memo' } },
        mint: { label: 'Mint', map: { date: 'Date', name: 'Description', amount: 'Amount', type: 'Transaction Type', category: 'Category', currency: '', tags: 'Labels', notes: 'Notes' } },
        custom: { label: 'Custom CSV', map: {} },
    };

    const autoMap = (presetKey) => {
        const p = PRESETS[presetKey]?.map || {};
        const lower = new Map(parsedHeaders.map((h) => [h.toLowerCase().trim(), h]));
        for (const field of Object.keys(mapping)) {
            const target = (p[field] || '').toLowerCase();
            mapping[field] = (target && lower.get(target)) || lower.get(field) || '';
        }
    };

    const parseFlexDate = (raw) => {
        const s = String(raw || '').trim();
        if (!s) return null;
        const dmy = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
        if (dmy) return buildTxTimestamp(`${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`);
        const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (ymd) return buildTxTimestamp(s);
        const parsed = new Date(s);
        return Number.isNaN(parsed.getTime()) ? null : buildTxTimestamp(ui.ymd(parsed));
    };

    const buildMappedTransactions = () => {
        const idx = (col) => (col ? parsedHeaders.indexOf(col) : -1);
        const iDate = idx(mapping.date);
        const iName = idx(mapping.name);
        const iAmt = idx(mapping.amount);
        const iType = idx(mapping.type);
        const iCat = idx(mapping.category);
        const iCur = idx(mapping.currency);
        const iTags = idx(mapping.tags);
        const iNotes = idx(mapping.notes);
        const iInflow = preset === 'ynab' ? parsedHeaders.findIndex((h) => h.toLowerCase() === 'inflow') : -1;

        return parsedRows.map((row) => {
            let rawAmt = iAmt >= 0 ? String(row[iAmt] || '').trim() : '';
            let rawType = iType >= 0 ? String(row[iType] || '').trim().toLowerCase() : '';
            let isIncome = rawType.includes('income') || rawType.includes('credit') || rawType.includes('deposit');
            if (preset === 'ynab' && iInflow >= 0) {
                const inf = parseAmount(row[iInflow]);
                if (Number.isFinite(inf) && inf > 0) {
                    rawAmt = row[iInflow];
                    isIncome = true;
                }
            }
            if (!rawType && rawAmt.startsWith('+')) isIncome = true;
            if (PRESETS[preset].signed && !rawAmt.startsWith('-') && parseAmount(rawAmt) > 0) isIncome = true;
            const amount = parseAmount(rawAmt);
            const tagsRaw = iTags >= 0 ? String(row[iTags] || '') : '';
            return {
                date: iDate >= 0 ? parseFlexDate(row[iDate]) : new Date().toISOString(),
                name: (iName >= 0 ? String(row[iName] || '').trim() : '') || 'Imported',
                amount,
                type: isIncome ? 'income' : 'expense',
                category: iCat >= 0 ? String(row[iCat] || '').trim() : '',
                currency: iCur >= 0 ? String(row[iCur] || '').trim().toUpperCase() : state.config.defaultCurrency,
                tags: tagsRaw ? tagsRaw.split(/[;,]/).map((t) => t.trim()).filter(Boolean) : [],
                notes: iNotes >= 0 ? String(row[iNotes] || '').trim() : '',
            };
        });
    };

    const validRows = () => buildMappedTransactions().filter((t) => t.date && Number.isFinite(t.amount) && t.amount > 0);

    const m = ui.modal.open({
        title: 'Guided import',
        icon: 'file-up',
        size: 'lg',
        body: `<div class="flex flex-col gap-4 pt-1">
            ${ui.dropZone({ name: 'imp-file', title: 'Drop a CSV export', hint: 'Supports ExpenseOwl v4, Actual Budget, Firefly III, YNAB, Mint, or custom CSV', accept: '.csv' })}
            <div data-imp-config class="hidden flex-col gap-4"></div>
        </div>`,
        footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button('Import', { icon: 'check', variant: 'primary', disabled: true, attrs: 'data-imp-go' })}`,
    });

    const cfgHost = m.el.querySelector('[data-imp-config]');
    const goBtn = m.el.querySelector('[data-imp-go]');

    const renderConfig = () => {
        cfgHost.classList.remove('hidden');
        cfgHost.classList.add('flex');
        const colOpts = [{ value: '', label: 'None' }, ...parsedHeaders.map((h) => ({ value: h, label: h }))];
        const valid = validRows();
        const badDates = buildMappedTransactions().filter((t) => !t.date).length;
        const preview = valid.slice(0, 8);
        goBtn.disabled = preview.length === 0;
        const known = new Set(state.config.categories.map((c) => c.toLowerCase()));
        const fileCats = [...new Map(valid.map((t) => t.category || 'Uncategorized').map((c) => [c.toLowerCase(), c])).values()];
        const newCats = fileCats.filter((c) => !known.has(c.toLowerCase()));
        const fields = [
            ['date', 'Date'],
            ['name', 'Name / Payee'],
            ['amount', 'Amount'],
            ['type', 'Type'],
            ['category', 'Category'],
            ['currency', 'Currency'],
            ['tags', 'Tags'],
            ['notes', 'Notes'],
        ];
        cfgHost.innerHTML = `
            <div class="grid gap-3 sm:grid-cols-2">
                <div class="sm:col-span-2">${ui.field('Preset', ui.select({ name: 'imp-preset', value: preset, options: Object.entries(PRESETS).map(([k, v]) => ({ value: k, label: v.label })) }))}</div>
                ${ui.switch({ name: 'imp-skip', label: 'Skip duplicates', checked: skipDuplicates })}
                ${ui.switch({ name: 'imp-replace-cats', label: 'Replace existing categories', hint: 'Keep only Uncategorized and the categories in this file', checked: replaceCategories })}
            </div>
            <div class="grid gap-3 sm:grid-cols-4">
                ${fields.map(([k, label]) => ui.field(label, ui.select({ name: `imp-map-${k}`, value: mapping[k], options: colOpts }))).join('')}
            </div>
            ${fileCats.length ? `<section class="flex flex-col gap-2">
                <p class="${ui.cls.label} px-1">Categories in file (${newCats.length} new)</p>
                <div class="flex flex-wrap gap-1.5">${fileCats.map((c) => ui.chip(c, { tone: catTone(c), icon: known.has(c.toLowerCase()) ? '' : 'plus' })).join('')}</div>
            </section>` : ''}
            <section class="flex flex-col gap-2">
                <p class="${ui.cls.label} px-1">Preview (${valid.length} valid rows)</p>
                ${badDates ? ui.banner({ tone: 'peach', icon: 'calendar-x', title: `${badDates} row${badDates === 1 ? '' : 's'} skipped for an unreadable date`, body: 'Dates are read as YYYY-MM-DD, DD.MM.YYYY, or a format the browser parses, such as MM/DD/YYYY.' }) : ''}
                <div class="max-h-56 overflow-auto rounded-2xl bg-base p-2" data-scroll="lane">
                    <table class="w-full border-separate border-spacing-0 text-xs">
                        <thead class="sticky top-0 bg-base text-left text-overlay1"><tr><th class="px-2 pb-2">Date</th><th class="px-2 pb-2">Name</th><th class="px-2 pb-2">Category</th><th class="px-2 pb-2 text-right">Amount</th></tr></thead>
                        <tbody>${preview.map((t) => `<tr class="hover:bg-surface0/50"><td class="px-2 py-1.5 font-mono text-overlay1">${fmtLocalDate(t.date)}</td><td class="px-2 py-1.5 text-text">${ui.esc(t.name)}</td><td class="px-2 py-1.5">${ui.esc(t.category || 'Uncategorized')}</td><td class="px-2 py-1.5 text-right font-mono tabular-nums ${t.type === 'income' ? 'text-green' : 'text-red'}">${ui.esc(fmtMoney(t.amount, t.currency))}</td></tr>`).join('')}</tbody>
                    </table>
                </div>
            </section>`;
        ui.icons(cfgHost);
    };

    m.el.addEventListener('ui-change', async (e) => {
        const { name, value } = e.detail;
        if (name === 'imp-file') {
            const file = value[0];
            if (!file) return;
            const rows = ui.csv.parse(await file.text());
            if (rows.length < 2) {
                ui.toast('CSV needs a header row and at least one data row', { tone: 'peach', icon: 'alert-circle' });
                return;
            }
            parsedHeaders = rows[0].map((h) => h.trim());
            parsedRows = rows.slice(1);
            autoMap(preset);
            renderConfig();
        } else if (name === 'imp-preset') {
            preset = value;
            autoMap(preset);
            renderConfig();
        } else if (name === 'imp-skip') {
            skipDuplicates = value;
        } else if (name === 'imp-replace-cats') {
            replaceCategories = value;
        } else if (name.startsWith('imp-map-')) {
            mapping[name.slice(8)] = value;
            renderConfig();
        }
    });

    m.el.addEventListener('click', async (e) => {
        if (e.target.closest('[data-close]')) return m.close();
        if (e.target.closest('[data-imp-go]') && !goBtn.disabled) {
            const transactions = validRows();
            if (!transactions.length) return;
            goBtn.disabled = true;
            try {
                const res = await api.post(spaceUrl('/import/transactions'), { transactions, skipDuplicates, replaceCategories });
                state.config = await api.get(spaceUrl('/config'));
                m.close();
                ui.toast(`Imported ${res.imported} transaction${res.imported === 1 ? '' : 's'}${res.skipped ? `, skipped ${res.skipped} duplicate${res.skipped === 1 ? '' : 's'}` : ''}`, { tone: 'green', icon: 'circle-check', timeout: 5000 });
                app.refresh();
            } catch (err) {
                goBtn.disabled = false;
                ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
            }
        }
    });
}

const pages = {
    ...authUI.pages,
    overview: {
        nav: ['Overview', 'layout-dashboard'],
        render() {
            if (!state.spaceId) return noSpacePage('Overview');
            return pinnedPage(`<div class="flex shrink-0 flex-wrap items-center gap-3">
                    <h1 class="font-display text-2xl text-text max-lg:mr-auto">Overview</h1>
                    <span data-cycle-host class="max-lg:order-last max-lg:w-full"></span>
                    <div class="flex items-center gap-2 lg:ml-auto">
                        <span data-cur-host class="empty:hidden"></span>
                        ${ui.button('Add', { icon: 'plus', variant: 'primary', action: 'tx-add', collapse: true })}
                    </div>
                </div>`, scrollBody('', 'data-overview-body', 'flex flex-col gap-4'));
        },
        async mount(el) {
            if (!state.spaceId) return;
            if (!state.cycle) await loadCycle();
            el.querySelector('[data-cycle-host]').innerHTML = cycleBar(state.cycle);
            ui.icons(el);

            const params = new URLSearchParams({
                start: state.cycle.startDate,
                end: state.cycle.endDate,
                currency: state.currency || state.config.defaultCurrency,
                tzOffset: String(tzOffset()),
            });
            const data = await api.get(spaceUrl(`/transactions?${params}`));
            state.currency = data.currency;

            const curHost = el.querySelector('[data-cur-host]');
            curHost.innerHTML = currencyPicker('ov-currency', data);
            ui.icons(curHost);

            el.addEventListener('ui-change', (e) => {
                if (e.detail.name === 'ov-currency') {
                    state.currency = e.detail.value;
                    app.refresh();
                }
            });

            const body = el.querySelector('[data-overview-body]');
            const netTone = data.netBalance >= 0 ? 'green' : 'red';
            const statsHtml = `<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
                ${statTile('arrow-down-left', 'green', 'Income', fmtMoney(data.totalIncome, data.currency))}
                ${statTile('arrow-up-right', 'red', 'Expenses', fmtMoney(data.totalExpense, data.currency))}
                ${statTile('wallet', netTone, 'Net Balance', fmtMoney(Math.abs(data.netBalance), data.currency))}
                ${statTile('receipt-text', 'mauve', 'Transactions', data.transactions.length, 'neutral')}
            </div>`;

            const expByCat = new Map();
            for (const tx of data.transactions) {
                if (tx.type !== 'expense') continue;
                expByCat.set(tx.category, (expByCat.get(tx.category) || 0) + tx.amount);
            }
            const catEntries = [...expByCat.entries()].sort((a, b) => b[1] - a[1]);

            const recent = data.transactions.slice(0, 10);
            const recentHtml = recent.length
                ? `<ul data-scroll="lane" class="-mr-3.5 flex flex-col gap-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">${recent.map((tx) => `<li><button type="button" data-ov-tx="${ui.esc(tx.id)}" class="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-surface0/50 ${ui.cls.focus}">
                    ${ui.tile(tx.type === 'income' ? 'arrow-down-left' : 'arrow-up-right', tx.type === 'income' ? 'green' : 'red', 'sm')}
                    <span class="min-w-0 flex-1">
                        <span class="flex items-center gap-1.5">
                            ${userAvatar(tx.userId, 'size-6 text-xs')}
                            <span class="${ui.cls.rowText} text-sm font-medium text-text">${ui.esc(tx.name)}</span>
                            ${tx.recurringId ? '<i data-lucide="repeat" class="size-3.5 shrink-0 text-mauve"></i>' : ''}
                            ${tx.attachments?.length ? '<i data-lucide="paperclip" class="size-3.5 shrink-0 text-overlay1"></i>' : ''}
                            ${tx.notes ? '<i data-lucide="sticky-note" class="size-3.5 shrink-0 text-overlay1"></i>' : ''}
                        </span>
                        <span class="mt-0.5 block truncate text-xs text-overlay1">${ui.esc(tx.category)} · ${fmtLocalDate(tx.date)}</span>
                    </span>
                    <span class="shrink-0 text-right">${renderAmount(tx)}</span>
                </button></li>`).join('')}</ul>`
                : ui.empty({ icon: 'receipt-text', title: 'No transactions in this cycle', hint: 'Add an expense or income to start tracking.', action: ui.button('Add transaction', { icon: 'plus', variant: 'primary', size: 'sm', action: 'tx-add' }), fill: false });

            const breakdownHtml = catEntries.length
                ? `<div class="grid items-center gap-6 md:grid-cols-[220px_1fr] lg:min-h-0 lg:flex-1 lg:grid-cols-2 lg:grid-rows-1 lg:items-stretch">
                    <div class="relative mx-auto size-52 lg:size-full lg:min-h-0"><canvas data-ov-chart data-cursor="crosshair"></canvas></div>
                    <ul data-scroll="lane" class="-mr-3.5 flex flex-col gap-1 lg:min-h-0 lg:overflow-y-auto">${catEntries.map(([cat, total]) => {
                        const pct = data.totalExpense > 0 ? (total / data.totalExpense) * 100 : 0;
                        const tone = catTone(cat);
                        return `<li><button type="button" data-ov-cat="${ui.esc(cat)}" class="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-surface0/50 ${ui.cls.focus}">
                            ${ui.dot(tone)}
                            <span class="min-w-0 flex-1 ${ui.cls.rowText} text-sm text-text">${ui.esc(cat)}</span>
                            <span class="font-mono text-xs text-overlay1 tabular-nums">${pct.toFixed(1)}%</span>
                            <span class="font-mono text-sm font-medium text-text tabular-nums">${ui.esc(fmtMoney(total, data.currency))}</span>
                        </button></li>`;
                    }).join('')}</ul>
                </div>`
                : ui.empty({ icon: 'pie-chart', title: 'No expenses to chart', hint: 'Expense categories will appear here once recorded.', fill: false });

            body.innerHTML = `${statsHtml}
                <div class="grid items-start gap-4 lg:min-h-80 lg:flex-1 lg:grid-cols-12 lg:grid-rows-1 lg:items-stretch">
                    <section class="${ui.cls.panel} flex min-w-0 flex-col gap-4 p-5 lg:col-span-7 lg:min-h-0">
                        <header class="flex items-center justify-between gap-2"><h2 class="font-display text-[16px] font-medium text-text">Expense Breakdown</h2><span class="text-xs text-overlay1">${ui.esc(data.currency)}</span></header>
                        ${breakdownHtml}
                    </section>
                    <section class="${ui.cls.panel} flex min-w-0 flex-col gap-4 p-5 lg:col-span-5 lg:min-h-0">
                        <header class="flex items-center justify-between gap-2"><h2 class="font-display text-[16px] font-medium text-text">Recent Activity</h2><a href="#/transactions" class="text-xs font-medium text-blue hover:underline">View all</a></header>
                        ${recentHtml}
                    </section>
                </div>`;
            ui.icons(body);

            if (catEntries.length) {
                const canvas = body.querySelector('[data-ov-chart]');
                destroyCharts();
                state.charts.push(new Chart(canvas, {
                    type: 'doughnut',
                    data: {
                        labels: catEntries.map(([c]) => c),
                        datasets: [{
                            data: catEntries.map(([, v]) => v),
                            backgroundColor: catEntries.map(([c]) => ctpChart(catTone(c))),
                            borderColor: ctp('mantle'),
                            borderWidth: 3,
                            hoverOffset: 4,
                        }],
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        cutout: '66%',
                        plugins: {
                            legend: { display: false },
                            tooltip: {
                                backgroundColor: ctp('crust'),
                                titleColor: ctp('text'),
                                bodyColor: ctp('subtext1'),
                                borderColor: ctp('surface1'),
                                borderWidth: 1,
                                callbacks: { label: (ctx) => ` ${fmtMoney(ctx.raw, data.currency)}` },
                            },
                        },
                    },
                }));
            }

            body.addEventListener('click', (e) => {
                const txBtn = e.target.closest('[data-ov-tx]');
                if (txBtn) {
                    const tx = data.transactions.find((t) => t.id === txBtn.dataset.ovTx);
                    if (tx) openTransactionDetail(tx);
                    return;
                }
                const catBtn = e.target.closest('[data-ov-cat]');
                if (catBtn) {
                    state.txView.category = catBtn.dataset.ovCat;
                    state.txView.allDates = false;
                    location.hash = '#/transactions';
                }
            });
        },
        leave() { destroyCharts(); },
        theme() { app.refresh(); },
    },

    transactions: {
        nav: ['Transactions', 'receipt-text'],
        away: null,
        render() {
            if (!state.spaceId) return noSpacePage('Transactions');
            return pinnedPage(`<div class="flex shrink-0 flex-wrap items-center gap-3">
                    <h1 class="font-display text-2xl text-text max-lg:mr-auto">Transactions</h1>
                    <span data-tx-cycle class="max-lg:order-last max-lg:w-full"></span>
                    <div class="flex items-center gap-2 lg:ml-auto">
                        <span data-tx-cur class="empty:hidden"></span>
                        ${ui.button('Add', { icon: 'plus', variant: 'primary', action: 'tx-add', collapse: true })}
                    </div>
                </div>`, `<section class="${ui.cls.panel} flex min-h-0 flex-1 flex-col">
                    <div data-tx-toolbar class="flex shrink-0 items-center gap-2 px-4 pt-4 pb-3 sm:flex-wrap"></div>
                    <div data-tx-bulk class="hidden shrink-0 items-center gap-2 px-4 pb-3"></div>
                    <div data-tx-table-host class="relative flex min-h-0 flex-1 flex-col px-2 pb-2"></div>
                </section>`);
        },
        async mount(el) {
            if (!state.spaceId) return;
            this.away = new AbortController();
            if (!state.cycle) await loadCycle();
            const tv = state.txView;

            const renderHeader = () => {
                const cycleHost = el.querySelector('[data-tx-cycle]');
                cycleHost.innerHTML = `<div class="flex flex-wrap items-center gap-2">
                    ${tv.allDates ? '' : cycleBar(state.cycle)}
                    ${ui.segmented({ name: 'tx-range', value: tv.allDates ? 'all' : 'cycle', ground: true, options: [{ value: 'cycle', label: 'Cycle' }, { value: 'all', label: 'All Dates' }] })}
                </div>`;
                ui.icons(cycleHost);
            };

            let lastData = null;
            let searchTimer;
            this.away.signal.addEventListener('abort', () => clearTimeout(searchTimer));
            let filterUI = null;
            const tb = el.querySelector('[data-tx-toolbar]');
            const badge = (scope) => `<span data-filter-count="${scope}" hidden class="pointer-events-none absolute -top-1.5 -right-1.5 ${ui.cls.count} bg-mauve text-crust ${scope === 'phone' ? 'sm:hidden' : 'max-sm:hidden'}"></span>`;
            tb.innerHTML = `<div class="min-w-0 flex-1 sm:min-w-56">${ui.search({ name: 'tx-search', value: tv.search, placeholder: 'Search name, category, tags, notes...' })}</div>
                <span data-tx-inline class="contents"></span>
                <span class="relative inline-flex">${ui.button('Filter', { icon: 'list-filter', size: 'sm', collapse: true, action: 'tx-filter-open', attrs: 'aria-haspopup="dialog" aria-expanded="false"' })}${badge('phone')}${badge('desk')}</span>
                ${ui.select({ name: 'tx-sort', value: `${tv.sortBy}:${tv.sortDir}`, pill: true, size: 'sm', collapse: true, icon: 'arrow-down-up', options: [
                    { value: 'date:desc', label: 'Newest first' },
                    { value: 'date:asc', label: 'Oldest first' },
                    { value: 'amount:desc', label: 'Highest amount' },
                    { value: 'amount:asc', label: 'Lowest amount' },
                ] })}
                <span data-tx-clear class="contents"></span>`;
            ui.icons(tb);

            const shared = isSharedSpace();
            const typeTrack = () => ui.segmented({ name: 'txf-type', value: tv.type, full: true, options: [{ value: 'all', label: 'All' }, { value: 'expense', label: 'Expenses' }, { value: 'income', label: 'Income' }] });
            const catSelect = (name, extra = {}) => ui.select({ name, value: tv.category, searchable: true, icon: 'folder', placeholder: 'Category', options: [{ value: '', label: 'All categories' }, ...categoryOptions(tv.category)], ...extra });
            const userSelect = (name, extra = {}) => ui.select({ name, value: tv.user, icon: 'users', placeholder: 'User', options: [{ value: '', label: 'All users' }, ...currentSpace().members.map((m) => ({ value: m.id, label: m.username, dot: authUI.userTone(m.username) }))], ...extra });
            const tagList = () => [{ value: '', label: 'All tags' }, ...(lastData?.availableTags || []).map((t) => ({ value: t, label: t }))];
            const filterKeys = { 'tx-cat-filter': 'category', 'tx-user-filter': 'user', 'txf-type': 'type', 'txf-cat': 'category', 'txf-tag': 'tag', 'txf-user': 'user' };
            const applyFilter = (name, value) => {
                const key = filterKeys[name];
                if (!key) return false;
                tv[key] = value;
                fetchAndDraw();
                return true;
            };
            const resetFilters = () => {
                tv.type = 'all';
                tv.category = '';
                tv.tag = '';
                tv.user = '';
            };

            const sheetBody = () => `<div class="grid gap-4 pt-1">
                ${ui.field('Type', typeTrack(), { group: true })}
                ${ui.field('Category', catSelect('txf-cat', { placeholder: 'All categories' }))}
                ${lastData?.availableTags.length ? ui.field('Tags', ui.select({ name: 'txf-tag', value: tv.tag, searchable: true, icon: 'tag', placeholder: 'All tags', options: tagList() })) : ''}
                ${shared ? ui.field('Users', userSelect('txf-user', { placeholder: 'All users' })) : ''}
            </div>`;
            const openFilterSheet = () => {
                const m = ui.modal.open({
                    title: 'Filters',
                    icon: 'list-filter',
                    size: 'sm',
                    body: sheetBody(),
                    footer: `${ui.button('Clear', { variant: 'ghost', icon: 'x', attrs: 'data-txf-clear' })}${ui.button('Done', { variant: 'primary', attrs: 'data-close' })}`,
                });
                m.el.addEventListener('ui-change', (e) => applyFilter(e.detail.name, e.detail.value));
                m.el.addEventListener('click', (e) => {
                    if (e.target.closest('[data-close]')) return m.close();
                    if (!e.target.closest('[data-txf-clear]')) return;
                    resetFilters();
                    const body = m.el.querySelector('[data-modal-body]');
                    body.innerHTML = sheetBody();
                    ui.icons(body);
                    fetchAndDraw();
                });
            };

            const tagRows = () => {
                const tags = tagList();
                if (tags.length === 1) return '<li class="px-3 py-4 text-center text-sm text-overlay1">No tags yet</li>';
                return tags.map((t) => {
                    const on = t.value === tv.tag;
                    return `<li role="option" aria-selected="${on}" data-txf-tag="${ui.esc(t.value)}" class="flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors hover:bg-surface0 ${on ? 'text-text' : 'text-subtext0'}"><i data-lucide="tag" class="size-4 shrink-0 text-overlay1"></i><span class="min-w-0 flex-1 truncate ${t.value ? 'font-mono' : ''}">${ui.esc(t.label)}</span>${on ? '<i data-lucide="check" class="size-4 shrink-0 text-mauve"></i>' : ''}</li>`;
                }).join('');
            };
            const openFilterPop = (anchor) => {
                anchor.setAttribute('aria-expanded', 'true');
                const pop = ui.popover.open(anchor, `<div class="flex flex-col gap-3 p-1.5">
                    ${ui.field('Type', typeTrack(), { group: true })}
                    <div class="flex flex-col gap-1.5"><span class="${ui.cls.label} px-1">Tags</span><ul role="listbox" data-scroll="lane" class="-mr-1.5 max-h-64 overflow-y-auto">${tagRows()}</ul></div>
                </div>`, { align: 'end', width: 300, onClose: () => { anchor.setAttribute('aria-expanded', 'false'); filterUI = null; } });
                filterUI = pop;
                pop.addEventListener('ui-change', (e) => applyFilter(e.detail.name, e.detail.value));
                pop.addEventListener('click', (e) => {
                    const li = e.target.closest('[data-txf-tag]');
                    if (!li) return;
                    tv.tag = li.dataset.txfTag;
                    const list = pop.querySelector('ul');
                    list.innerHTML = tagRows();
                    ui.icons(list);
                    fetchAndDraw();
                });
            };
            ui.on('tx-filter-open', (b) => {
                if (filterUI?.isConnected) return ui.popover.close();
                if (matchMedia('(min-width: 40rem)').matches) openFilterPop(b);
                else openFilterSheet();
            });

            const fetchAndDraw = async () => {
                renderHeader();
                const params = new URLSearchParams({
                    currency: state.currency || state.config.defaultCurrency,
                    type: tv.type,
                    category: tv.category,
                    tag: tv.tag,
                    user: tv.user,
                    q: tv.search,
                    sortBy: tv.sortBy,
                    sortDir: tv.sortDir,
                    tzOffset: String(tzOffset()),
                });
                if (!tv.allDates && state.cycle) {
                    params.set('start', state.cycle.startDate);
                    params.set('end', state.cycle.endDate);
                }
                const data = await api.get(spaceUrl(`/transactions?${params}`));
                lastData = data;
                state.currency = data.currency;
                tv.items = data.transactions;

                const curHost = el.querySelector('[data-tx-cur]');
                curHost.innerHTML = currencyPicker('tx-currency-filter', data);
                ui.icons(curHost);

                drawToolbar();
                drawTable(data);
                drawBulk();
            };

            const drawToolbar = () => {
                const inline = el.querySelector('[data-tx-inline]');
                inline.innerHTML = `<span class="max-sm:hidden">${catSelect('tx-cat-filter', { pill: true, size: 'sm' })}</span>
                    ${shared ? `<span class="max-sm:hidden">${userSelect('tx-user-filter', { pill: true, size: 'sm' })}</span>` : ''}`;
                ui.icons(inline);
                const typeOn = Number(tv.type !== 'all');
                const counts = { desk: typeOn + Number(Boolean(tv.tag)), phone: typeOn + Number(Boolean(tv.tag)) + Number(Boolean(tv.category)) + Number(Boolean(tv.user)) };
                for (const [scope, n] of Object.entries(counts)) {
                    const b = el.querySelector(`[data-filter-count="${scope}"]`);
                    b.textContent = String(n);
                    b.hidden = !n;
                }
                const clear = el.querySelector('[data-tx-clear]');
                clear.innerHTML = counts.phone || tv.search ? `<span class="max-sm:hidden">${ui.button('Clear', { variant: 'ghost', size: 'sm', icon: 'x', action: 'tx-clear-filters' })}</span>` : '';
                ui.icons(clear);
            };

            const drawBulk = () => {
                const host = el.querySelector('[data-tx-bulk]');
                const count = tv.selected.size;
                if (!count) {
                    host.classList.add('hidden');
                    host.classList.remove('flex');
                    host.innerHTML = '';
                    return;
                }
                host.classList.remove('hidden');
                host.classList.add('flex');
                host.innerHTML = `<div class="flex w-full flex-wrap items-center gap-2 rounded-2xl bg-surface0/50 px-3 py-2">
                    ${ui.chip(`${count} selected`, { tone: 'mauve' })}
                    ${ui.button('Edit selected', { size: 'sm', icon: 'pencil', action: 'tx-bulk-edit' })}
                    ${ui.button('Delete selected', { variant: 'danger', size: 'sm', icon: 'trash-2', action: 'tx-bulk-delete' })}
                    <span class="ml-auto">${ui.button('Cancel', { variant: 'ghost', size: 'sm', action: 'tx-bulk-clear' })}</span>
                </div>`;
                ui.icons(host);
            };

            const drawTable = (data) => {
                const host = el.querySelector('[data-tx-table-host]');
                if (!data.transactions.length) {
                    host.innerHTML = ui.empty({ icon: 'receipt-text', title: 'No transactions found', hint: 'Try adjusting your filters or add a new transaction.', action: ui.button('Add transaction', { icon: 'plus', variant: 'primary', size: 'sm', action: 'tx-add' }) });
                    ui.icons(host);
                    return;
                }
                const th = 'px-3 pb-2 text-left text-[11px] font-medium uppercase tracking-wider whitespace-nowrap text-overlay1';
                const allChecked = data.transactions.every((t) => tv.selected.has(t.id));
                host.innerHTML = `<div data-scroll="lane" class="min-h-0 flex-1 overflow-auto"><table class="w-full border-separate border-spacing-0 text-sm">
                    <thead class="sticky top-0 z-10 bg-mantle"><tr>
                        <th class="${th} w-10">${rowCheck(allChecked, 'Select all', 'data-tx-check-all')}</th>
                        <th class="${th} w-full">Transaction</th>
                        <th class="${th} max-sm:hidden">Category</th>
                        <th class="${th} max-md:hidden">Date</th>
                        <th class="${th} text-right">Amount</th>
                        <th class="${th}"></th>
                    </tr></thead>
                    <tbody>${data.transactions.map((tx) => {
                        const checked = tv.selected.has(tx.id);
                        return `<tr data-tx-row="${ui.esc(tx.id)}" class="transition-colors hover:bg-surface0/50 [&>td:first-child]:rounded-l-2xl [&>td:last-child]:rounded-r-2xl ${checked ? 'bg-surface0' : ''}">
                            <td class="px-3 py-2.5">${rowCheck(checked, `Select ${tx.name}`, `data-tx-check="${ui.esc(tx.id)}"`)}</td>
                            <td class="px-3 py-2.5">
                                <button type="button" data-tx-open="${ui.esc(tx.id)}" class="block w-full min-w-0 rounded-lg text-left ${ui.cls.focus}">
                                    <span class="flex items-center gap-1.5">
                                        ${userAvatar(tx.userId, 'size-6 text-xs')}
                                        <span class="min-w-0 font-medium text-text wrap-anywhere">${ui.esc(tx.name)}</span>
                                        ${tx.recurringId ? '<i data-lucide="repeat" class="size-3.5 shrink-0 text-mauve" data-tip="Recurring"></i>' : ''}
                                        ${tx.attachments?.length ? `<span class="inline-flex items-center gap-0.5 text-xs text-overlay1" data-tip="${tx.attachments.length} attachment(s)"><i data-lucide="paperclip" class="size-3"></i>${tx.attachments.length}</span>` : ''}
                                    </span>
                                    ${tx.notes ? `<span class="mt-0.5 block max-w-md truncate text-xs text-overlay1">${ui.esc(tx.notes)}</span>` : ''}
                                    ${tx.tags?.length ? `<span class="mt-1 flex flex-wrap gap-1">${tx.tags.map((t) => ui.chip(t, { mono: true })).join('')}</span>` : ''}
                                </button>
                            </td>
                            <td class="px-3 py-2.5 whitespace-nowrap max-sm:hidden">${ui.chip(tx.category, { tone: catTone(tx.category), action: 'tx-filter-cat', attrs: `data-cat="${ui.esc(tx.category)}"` })}</td>
                            <td class="px-3 py-2.5 whitespace-nowrap font-mono text-xs text-overlay1 tabular-nums max-md:hidden">${fmtLocalDate(tx.date)}</td>
                            <td class="px-3 py-2.5 text-right whitespace-nowrap">${renderAmount(tx)}</td>
                            <td class="px-1 py-1 text-right whitespace-nowrap">${ui.iconButton('pencil', { tip: 'Edit', size: 'sm', attrs: `data-tx-edit="${ui.esc(tx.id)}"` })}${ui.iconButton('trash-2', { tip: 'Delete', size: 'sm', variant: 'danger', attrs: `data-tx-delete="${ui.esc(tx.id)}"` })}</td>
                        </tr>`;
                    }).join('')}</tbody>
                </table></div>
                <footer class="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 pt-2 text-xs text-overlay1">
                    <span>${data.transactions.length} transaction${data.transactions.length === 1 ? '' : 's'}</span>
                    <span class="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                        <span class="text-green">In ${ui.esc(fmtMoney(data.totalIncome, data.currency))}</span>
                        <span class="text-red">Out ${ui.esc(fmtMoney(data.totalExpense, data.currency))}</span>
                        <span class="${data.netBalance >= 0 ? 'text-green' : 'text-red'}">Net ${ui.esc(fmtMoney(Math.abs(data.netBalance), data.currency))}</span>
                    </span>
                </footer>`;
                ui.icons(host);
            };

            const openBulkEdit = () => {
                const ids = [...tv.selected];
                const selectedTags = [...new Set(tv.items.filter((t) => tv.selected.has(t.id)).flatMap((t) => t.tags || []))];
                const patch = { type: '', category: '', addTags: [], removeTags: [] };
                const m = ui.modal.open({
                    title: `Edit ${ids.length} transaction${ids.length === 1 ? '' : 's'}`,
                    icon: 'pencil',
                    body: `<form id="bulk-form" novalidate class="grid gap-4 pt-1 sm:grid-cols-2">
                        <div class="sm:col-span-2">${ui.field('Type', ui.segmented({ name: 'bulk-type', value: '', full: true, options: [{ value: '', label: 'Unchanged' }, { value: 'expense', label: 'Expense', icon: 'arrow-up-right' }, { value: 'income', label: 'Income', icon: 'arrow-down-left' }] }), { group: true })}</div>
                        <div class="sm:col-span-2">${ui.field('Category', categorySelect('bulk-category', '', { placeholder: 'Unchanged', options: [{ value: '', label: 'Unchanged' }, ...categoryOptions()] }))}</div>
                        <div class="sm:col-span-2">${ui.field('Add tags', tagFieldHtml('bulk-add-tags'), { group: true })}</div>
                        <div class="sm:col-span-2">${ui.field('Remove tags', tagFieldHtml('bulk-remove-tags', [], 'Tag to remove'), { group: true })}</div>
                    </form>`,
                    footer: `${ui.button('Cancel', { variant: 'ghost', attrs: 'data-close' })}${ui.button('Apply', { icon: 'check', variant: 'primary', type: 'submit', disabled: true, attrs: 'form="bulk-form" data-bulk-apply' })}`,
                });
                const [addHost, removeHost] = m.el.querySelectorAll('[data-tags]');
                tagField(addHost, loadSpaceTags());
                tagField(removeHost, selectedTags);
                const apply = m.el.querySelector('[data-bulk-apply]');
                m.el.addEventListener('ui-change', (e) => {
                    const { name, value } = e.detail;
                    if (name === 'bulk-type') patch.type = value;
                    else if (name === 'bulk-category') patch.category = value;
                    else if (name === 'bulk-add-tags') patch.addTags = value;
                    else if (name === 'bulk-remove-tags') patch.removeTags = value;
                    apply.disabled = !Object.values(patch).some((v) => v.length);
                });
                m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) m.close(); });
                m.el.querySelector('form').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v.length));
                    if (!Object.keys(set).length) return;
                    apply.disabled = true;
                    try {
                        const res = await api.post(spaceUrl('/transactions/bulk/update'), { ids, patch: set });
                        m.close();
                        tv.selected.clear();
                        ui.toast(`Updated ${res.updated} transaction${res.updated === 1 ? '' : 's'}`, { tone: 'green', icon: 'circle-check' });
                        fetchAndDraw();
                    } catch (err) {
                        apply.disabled = false;
                        ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
                    }
                });
            };

            el.addEventListener('ui-change', (e) => {
                const { name, value } = e.detail;
                if (applyFilter(name, value)) return;
                if (name === 'tx-range') { tv.allDates = value === 'all'; fetchAndDraw(); }
                else if (name === 'tx-currency-filter') { state.currency = value; fetchAndDraw(); }
                else if (name === 'tx-sort') { const [by, dir] = value.split(':'); tv.sortBy = by; tv.sortDir = dir; fetchAndDraw(); }
                else if (name === 'tx-search') {
                    tv.search = value;
                    clearTimeout(searchTimer);
                    searchTimer = setTimeout(() => fetchAndDraw(), 180);
                }
            });

            el.addEventListener('click', async (e) => {
                const editBtn = e.target.closest('[data-tx-edit]');
                if (editBtn) {
                    const tx = tv.items.find((t) => t.id === editBtn.dataset.txEdit);
                    if (tx) openTransactionModal({ tx });
                    return;
                }
                const delBtn = e.target.closest('[data-tx-delete]');
                if (delBtn) {
                    const tx = tv.items.find((t) => t.id === delBtn.dataset.txDelete);
                    if (tx && await confirmDeleteTransaction(tx)) {
                        tv.selected.delete(tx.id);
                        fetchAndDraw();
                    }
                    return;
                }
                const openBtn = e.target.closest('[data-tx-open]');
                if (openBtn) {
                    const tx = tv.items.find((t) => t.id === openBtn.dataset.txOpen);
                    if (tx) openTransactionDetail(tx);
                    return;
                }
                const chk = e.target.closest('[data-tx-check]');
                if (chk) {
                    const id = chk.dataset.txCheck;
                    if (tv.selected.has(id)) tv.selected.delete(id);
                    else tv.selected.add(id);
                    if (lastData) drawTable(lastData);
                    drawBulk();
                    return;
                }
                if (e.target.closest('[data-tx-check-all]') && lastData) {
                    const allChecked = lastData.transactions.every((t) => tv.selected.has(t.id));
                    if (allChecked) lastData.transactions.forEach((t) => tv.selected.delete(t.id));
                    else lastData.transactions.forEach((t) => tv.selected.add(t.id));
                    drawTable(lastData);
                    drawBulk();
                }
            });

            ui.on('tx-filter-cat', (b) => { tv.category = b.dataset.cat; fetchAndDraw(); });
            ui.on('tx-clear-filters', () => {
                resetFilters();
                tv.search = '';
                const sInput = el.querySelector('[data-name="tx-search"]');
                if (sInput) sInput.value = '';
                fetchAndDraw();
            });
            ui.on('tx-bulk-edit', openBulkEdit);
            ui.on('tx-bulk-clear', () => { tv.selected.clear(); if (lastData) drawTable(lastData); drawBulk(); });
            ui.on('tx-bulk-delete', async () => {
                const ids = [...tv.selected];
                const { ok } = await ui.confirm({ title: `Delete ${ids.length} transactions?`, message: 'All selected transactions and their attachments will be deleted.', confirmLabel: 'Delete', danger: true, icon: 'trash-2' });
                if (ok) {
                    await api.post(spaceUrl('/transactions/bulk/delete'), { ids });
                    tv.selected.clear();
                    ui.toast(`Deleted ${ids.length} transactions`, { tone: 'red', icon: 'trash-2' });
                    fetchAndDraw();
                }
            });

            await fetchAndDraw();
        },
        leave() { this.away?.abort(); },
    },

    recurring: {
        nav: ['Recurring', 'repeat'],
        render() {
            if (!state.spaceId) return noSpacePage('Recurring');
            return pinnedPage(titleHead('Recurring', `<div class="flex flex-wrap items-center gap-2">
                        ${ui.segmented({ name: 'rec-filter', value: state.recurringFilter, ground: true, options: [{ value: 'active', label: 'Active' }, { value: 'paused', label: 'Paused' }, { value: 'all', label: 'All' }] })}
                        ${ui.button('New Rule', { icon: 'plus', variant: 'primary', action: 'rec-add', collapse: true })}
                    </div>`), scrollBody('<ul data-rec-list class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"></ul>'));
        },
        async mount(el) {
            if (!state.spaceId) return;
            const draw = async () => {
                const rules = await api.get(spaceUrl('/recurring'));
                const filtered = rules.filter((r) => state.recurringFilter === 'all' || (state.recurringFilter === 'active' ? r.active : !r.active));
                const host = el.querySelector('[data-rec-list]');
                if (!filtered.length) {
                    host.innerHTML = `<li class="${ui.cls.panel} p-6 sm:col-span-2 xl:col-span-3">${ui.empty({ icon: 'repeat', title: 'No recurring rules', hint: 'Recurring rules automatically create transactions up to today.', action: ui.button('New Rule', { icon: 'plus', variant: 'primary', size: 'sm', action: 'rec-add' }), fill: false })}</li>`;
                    ui.icons(host);
                    return;
                }
                host.innerHTML = `${filtered.map((r) => `<li><article class="flex h-full flex-col gap-4 rounded-3xl bg-mantle p-5">
                    <header class="flex items-start gap-3">
                        ${ui.tile(r.type === 'income' ? 'arrow-down-left' : 'arrow-up-right', r.type === 'income' ? 'green' : 'red')}
                        <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5">${userAvatar(r.userId, 'size-6 text-xs')}<h3 data-tip="${ui.esc(r.name)}" data-tip-truncate class="truncate font-display text-[16px] font-medium text-text">${ui.esc(r.name)}</h3></div>
                            <div class="mt-1 flex flex-wrap items-center gap-1.5">${ui.chip(r.category, { tone: catTone(r.category) })}${ui.status(r.active ? 'Active' : 'Paused', r.active ? 'green' : 'neutral')}</div>
                        </div>
                        <span class="shrink-0 font-mono text-[16px] font-medium tabular-nums ${r.type === 'income' ? 'text-green' : 'text-red'}">${ui.esc(fmtMoney(r.amount, r.currency))}</span>
                    </header>
                    <dl class="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                        <div class="min-w-0"><dt class="text-overlay1">Interval</dt><dd class="mt-0.5 text-sm text-subtext1">${ui.esc(intervalLabel(r))}</dd></div>
                        <div class="min-w-0"><dt class="text-overlay1">Start Date</dt><dd class="mt-0.5 font-mono text-sm text-subtext1">${ui.fmtDate(r.startDate)}</dd></div>
                        <div class="min-w-0"><dt class="text-overlay1">End Date</dt><dd class="mt-0.5 font-mono text-sm text-subtext1">${r.endDate ? ui.fmtDate(r.endDate) : 'Indefinite'}</dd></div>
                        <div class="min-w-0"><dt class="text-overlay1">Last Generated</dt><dd class="mt-0.5 font-mono text-sm text-subtext1">${r.lastGeneratedDate ? ui.fmtDate(r.lastGeneratedDate) : 'Pending'}</dd></div>
                    </dl>
                    ${r.notes ? `<p class="line-clamp-2 text-xs text-overlay1">${ui.esc(r.notes)}</p>` : ''}
                    <footer class="mt-auto flex flex-wrap items-center gap-2 pt-1">
                        ${r.active
                            ? ui.button('Pause', { icon: 'pause', size: 'sm', attrs: `data-rec-pause="${ui.esc(r.id)}"` })
                            : ui.button('Resume', { icon: 'play', variant: 'success', size: 'sm', attrs: `data-rec-resume="${ui.esc(r.id)}"` })}
                        ${ui.button('Edit', { icon: 'pencil', size: 'sm', variant: 'ghost', attrs: `data-rec-edit="${ui.esc(r.id)}"` })}
                        <span class="ml-auto">${ui.iconButton('trash-2', { tip: 'Delete', size: 'sm', variant: 'danger', attrs: `data-rec-del="${ui.esc(r.id)}"` })}</span>
                    </footer>
                </article></li>`).join('')}`;
                ui.icons(host);

                host.onclick = async (e) => {
                    const pauseBtn = e.target.closest('[data-rec-pause]');
                    if (pauseBtn) {
                        await api.post(spaceUrl(`/recurring/${pauseBtn.dataset.recPause}/pause`), {});
                        ui.toast('Rule paused; past transactions preserved', { tone: 'neutral', icon: 'pause' });
                        draw();
                        return;
                    }
                    const resumeBtn = e.target.closest('[data-rec-resume]');
                    if (resumeBtn) {
                        const r = rules.find((x) => x.id === resumeBtn.dataset.recResume);
                        if (r) openRecurringModal({ rule: r, mode: 'resume', onSaved: draw });
                        return;
                    }
                    const editBtn = e.target.closest('[data-rec-edit]');
                    if (editBtn) {
                        const r = rules.find((x) => x.id === editBtn.dataset.recEdit);
                        if (r) openRecurringModal({ rule: r, mode: 'edit', onSaved: draw });
                        return;
                    }
                    const delBtn = e.target.closest('[data-rec-del]');
                    if (delBtn) {
                        const r = rules.find((x) => x.id === delBtn.dataset.recDel);
                        if (!r) return;
                        const { ok, el: modalEl } = await ui.confirm({
                            title: `Delete ${r.name}?`,
                            message: 'Past transactions remain unless you choose to delete linked history.',
                            confirmLabel: 'Delete',
                            danger: true,
                            icon: 'trash-2',
                            extra: `<div class="mt-3">${ui.checkbox({ name: 'del-history', label: 'Also delete all linked past transactions' })}</div>`,
                        });
                        if (ok) {
                            const delHist = modalEl.querySelector('[data-name="del-history"]')?.getAttribute('aria-checked') === 'true';
                            await api.del(spaceUrl(`/recurring/${r.id}?deleteHistory=${delHist}`));
                            ui.toast('Recurring rule deleted', { tone: 'red', icon: 'trash-2' });
                            draw();
                        }
                    }
                };
            };

            el.addEventListener('ui-change', (e) => {
                if (e.detail.name === 'rec-filter') {
                    state.recurringFilter = e.detail.value;
                    draw();
                }
            });
            ui.on('rec-add', () => openRecurringModal({ mode: 'create', onSaved: draw }));
            await draw();
        },
    },

    analysis: {
        nav: ['Analysis', 'chart-line'],
        render() {
            if (!state.spaceId) return noSpacePage('Analysis');
            return pinnedPage(`<div class="flex shrink-0 flex-wrap items-center justify-between gap-3">
                    <div class="flex flex-wrap items-center gap-3">
                        <h1 class="font-display text-2xl text-text">Analysis</h1>
                        ${ui.segmented({ name: 'an-period', value: state.analysis.period, ground: true, options: [
                            { value: 'last_month', label: '1M' },
                            { value: '6_months', label: '6M' },
                            { value: 'ytd', label: 'YTD' },
                            { value: '1_year', label: '1Y' },
                            { value: 'all_time', label: 'All' },
                        ] })}
                    </div>
                    <div data-an-filters class="flex flex-wrap items-center gap-2"></div>
                </div>`, scrollBody('', 'data-an-body', 'flex flex-col gap-4'));
        },
        async mount(el) {
            if (!state.spaceId) return;
            const draw = async () => {
                const params = new URLSearchParams({
                    period: state.analysis.period,
                    currency: state.currency || state.config.defaultCurrency,
                    category: state.analysis.category,
                    today: todayYMD(),
                    tzOffset: String(tzOffset()),
                });
                const data = await api.get(spaceUrl(`/analysis?${params}`));
                state.currency = data.currency;

                const fHost = el.querySelector('[data-an-filters]');
                fHost.innerHTML = `
                    ${ui.select({ name: 'an-cat', value: state.analysis.category, pill: true, searchable: true, icon: 'folder', placeholder: 'All categories', options: [{ value: '', label: 'All categories' }, ...categoryOptions(state.analysis.category)] })}
                    ${currencyPicker('an-cur', data)}`;
                ui.icons(fHost);

                const body = el.querySelector('[data-an-body]');
                const s = data.summary;
                const netTone = s.netCashflow >= 0 ? 'green' : 'red';
                const expCats = data.categories.filter((c) => c.type === 'expense');
                const tab = state.analysis.tab;

                const categoriesHtml = expCats.length ? `<ul class="flex flex-col gap-3">${expCats.map((c) => {
                    const tone = catTone(c.category);
                    return `<li class="flex flex-col gap-1.5">
                        <div class="flex items-center justify-between gap-2 text-sm">
                            <span class="flex min-w-0 items-center gap-2 text-text">${ui.dot(tone)}<span class="${ui.cls.rowText}">${ui.esc(c.category)}</span><span class="text-xs text-overlay1">(${c.count})</span></span>
                            <span class="shrink-0 font-mono text-xs tabular-nums text-subtext1">${ui.esc(fmtMoney(c.total, data.currency))} · ${c.percent.toFixed(1)}%</span>
                        </div>
                        ${ui.meter(c.percent, tone)}
                    </li>`;
                }).join('')}</ul>` : ui.empty({ icon: 'folder', title: 'No expense categories yet', fill: false });

                const insightsHtml = `<div class="flex flex-col gap-5">
                    <section class="flex flex-col gap-2">
                        <p class="${ui.cls.label} px-1">Largest Expenses</p>
                        ${data.insights.largestExpenses?.length ? `<ul class="flex flex-col gap-1">${data.insights.largestExpenses.map((tx) => `<li class="flex items-center justify-between gap-3 rounded-2xl px-3 py-2 hover:bg-surface0/50">
                            <div class="min-w-0"><p class="${ui.cls.rowText} text-sm font-medium text-text">${ui.esc(tx.name)}</p><p class="text-xs text-overlay1">${ui.esc(tx.category)} · ${fmtLocalDate(tx.date)}</p></div>
                            <span class="shrink-0 font-mono text-sm font-medium text-red tabular-nums">${ui.esc(fmtMoney(tx.amount, tx.currency))}</span>
                        </li>`).join('')}</ul>` : '<p class="px-1 text-sm text-overlay1">No expenses recorded in this period.</p>'}
                    </section>
                    <section class="flex flex-col gap-2">
                        <p class="${ui.cls.label} px-1">Consistent & Recurring Spend</p>
                        ${data.insights.consistentItems?.length ? `<ul class="flex flex-col gap-1">${data.insights.consistentItems.map((it) => `<li class="flex items-center justify-between gap-3 rounded-2xl px-3 py-2 hover:bg-surface0/50">
                            <div class="min-w-0">
                                <p class="flex items-center gap-1.5 text-sm font-medium text-text"><span class="${ui.cls.rowText}">${ui.esc(it.name)}</span>${it.recurring ? '<i data-lucide="repeat" class="size-3.5 shrink-0 text-mauve"></i>' : ''}</p>
                                <p class="text-xs text-overlay1">${ui.esc(it.category)} · ${it.months} month${it.months === 1 ? '' : 's'} · avg ${ui.esc(fmtMoney(it.avgMonthly, data.currency))}/mo</p>
                            </div>
                            <span class="shrink-0 font-mono text-sm font-medium text-subtext1 tabular-nums">${ui.esc(fmtMoney(it.total, data.currency))}</span>
                        </li>`).join('')}</ul>` : '<p class="px-1 text-sm text-overlay1">Items appearing across multiple months will surface here.</p>'}
                    </section>
                </div>`;

                body.innerHTML = `
                    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        ${statTile('arrow-down-left', 'green', 'Total Income', fmtMoney(s.totalIncome, data.currency))}
                        ${statTile('arrow-up-right', 'red', 'Total Expenses', fmtMoney(s.totalExpense, data.currency))}
                        ${statTile('scale', netTone, 'Net Cashflow', fmtMoney(Math.abs(s.netCashflow), data.currency))}
                        ${statTile('piggy-bank', 'mauve', 'Avg Monthly Spend', fmtMoney(s.avgMonthlySpend, data.currency), 'neutral')}
                    </div>
                    <div class="grid gap-4 lg:min-h-80 lg:flex-1 lg:grid-cols-5 lg:grid-rows-1">
                        <section class="${ui.cls.panel} flex min-w-0 flex-col gap-4 p-5 lg:col-span-3 lg:min-h-0">
                            <header class="flex items-center justify-between gap-2">
                                <h2 class="font-display text-[16px] font-medium text-text">Income vs. Expense</h2>
                                <span class="text-xs text-overlay1">${data.startDate ? `${ui.fmtDate(data.startDate)} - ${ui.fmtDate(data.endDate)}` : 'No data'}</span>
                            </header>
                            ${data.series.length ? '<div class="relative h-72 w-full lg:h-auto lg:min-h-0 lg:flex-1"><canvas data-an-chart data-cursor="crosshair"></canvas></div>' : ui.empty({ icon: 'chart-line', title: 'No data for this period', fill: false })}
                        </section>
                        <section class="${ui.cls.panel} flex min-w-0 flex-col gap-4 p-5 lg:col-span-2 lg:min-h-0">
                            <header class="flex flex-wrap items-center justify-between gap-2">
                                ${ui.segmented({ name: 'an-tab', value: tab, options: [{ value: 'categories', label: 'Categories', icon: 'folder' }, { value: 'insights', label: 'Insights', icon: 'lightbulb' }] })}
                                <span data-an-tab-hint class="text-xs text-overlay1 ${tab === 'categories' ? '' : 'hidden'}">${expCats.length} expense categor${expCats.length === 1 ? 'y' : 'ies'}</span>
                            </header>
                            <div data-an-tab-body data-scroll="lane" class="-mr-3.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                                <div data-an-tab="categories" class="${tab === 'categories' ? '' : 'hidden'}">${categoriesHtml}</div>
                                <div data-an-tab="insights" class="${tab === 'insights' ? '' : 'hidden'}">${insightsHtml}</div>
                            </div>
                        </section>
                    </div>`;
                ui.icons(body);

                if (data.series.length) {
                    destroyCharts();
                    const canvas = body.querySelector('[data-an-chart]');
                    state.charts.push(new Chart(canvas, {
                        type: 'bar',
                        data: {
                            labels: data.series.map((p) => p.label),
                            datasets: [
                                { label: 'Income', data: data.series.map((p) => p.income), backgroundColor: ctpChart('green'), borderRadius: 8, maxBarThickness: 28, order: 1 },
                                { label: 'Expenses', data: data.series.map((p) => p.expense), backgroundColor: ctpChart('red'), borderRadius: 8, maxBarThickness: 28, order: 1 },
                                { label: 'Net', type: 'line', data: data.series.map((p) => p.net), borderColor: ctp('mauve'), backgroundColor: ctp('mauve'), borderWidth: 2.5, tension: 0.3, pointRadius: 3.5, order: 0 },
                            ],
                        },
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            interaction: { mode: 'index', intersect: false },
                            scales: {
                                x: { grid: { display: false }, ticks: { color: ctp('overlay1') } },
                                y: { grid: { color: ctp('surface0') }, ticks: { color: ctp('overlay1') } },
                            },
                            plugins: {
                                legend: { labels: { color: ctp('subtext1'), usePointStyle: true, boxWidth: 8 } },
                                tooltip: {
                                    backgroundColor: ctp('crust'),
                                    titleColor: ctp('text'),
                                    bodyColor: ctp('subtext1'),
                                    borderColor: ctp('surface1'),
                                    borderWidth: 1,
                                    callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${fmtMoney(ctx.raw, data.currency)}` },
                                },
                            },
                        },
                    }));
                }
            };

            el.addEventListener('ui-change', (e) => {
                const { name, value } = e.detail;
                if (name === 'an-period') { state.analysis.period = value; draw(); }
                else if (name === 'an-cat') { state.analysis.category = value; draw(); }
                else if (name === 'an-cur') { state.currency = value; draw(); }
                else if (name === 'an-tab') {
                    state.analysis.tab = value;
                    el.querySelectorAll('[data-an-tab]').forEach((t) => t.classList.toggle('hidden', t.dataset.anTab !== value));
                    el.querySelector('[data-an-tab-hint]').classList.toggle('hidden', value !== 'categories');
                    el.querySelector('[data-an-tab-body]').scrollTop = 0;
                }
            });

            await draw();
        },
        leave() { destroyCharts(); },
        theme() { app.refresh(); },
    },

    settings: {
        nav: ['Settings', 'settings'],
        render() {
            const cfg = state.config;
            const hasSpace = Boolean(state.spaceId && cfg);
            const settingRow = (label, hint, control) => `<div class="flex items-center justify-between gap-6 rounded-2xl px-3 py-2.5"><div class="min-w-0"><p class="text-sm text-text">${label}</p><p class="text-xs text-overlay1">${hint}</p></div><div class="shrink-0">${control}</div></div>`;

            const tab = hasSpace ? state.settingsTab : 'account';
            const panel = (title, body) => `<section class="${ui.cls.panel} flex flex-col gap-4 p-5"><h2 class="font-display text-[16px] font-medium text-text">${title}</h2>${body}</section>`;
            const group = (key, panels) => `<div data-set-tab="${key}" class="grid items-start gap-4 lg:grid-cols-2 ${tab === key ? '' : 'hidden'}">${panels}</div>`;

            const ledger = hasSpace ? group('ledger', `
                ${panel('General & Billing Cycle', `
                    ${ui.field('Default Currency', ui.select({ name: 'set-currency', value: cfg.defaultCurrency, searchable: true, options: allCurrencyOptions() }))}
                    ${settingRow('Cycle Start Day', 'Day of the month each billing cycle begins (1-31)', ui.stepper({ name: 'set-cycle-day', value: cfg.cycleStartDay, min: 1, max: 31 }))}
                    ${settingRow('Cycle Label', 'Name a cycle after its start or end month', ui.segmented({ name: 'set-cycle-label', value: cfg.cycleLabel, options: [{ value: 'start_month', label: 'Start Month' }, { value: 'end_month', label: 'End Month' }] }))}`)}
                ${panel('Categories', `
                    <div class="flex flex-wrap gap-1.5">${cfg.categories.map((c) => ui.chip(c, { tone: catTone(c), remove: c === 'Uncategorized' ? '' : 'cat-del' })).join('')}</div>
                    <form data-add-cat class="flex gap-2">
                        <div class="flex-1">${ui.input({ name: 'new-cat', placeholder: 'Add category' })}</div>
                        ${ui.button('Add', { icon: 'plus', type: 'submit' })}
                    </form>`)}
                ${panel('Import & Export', `<div class="flex flex-wrap gap-2">
                    ${ui.button('Guided Import', { icon: 'file-up', action: 'open-import' })}
                    ${ui.button('Export CSV', { icon: 'file-spreadsheet', action: 'exp-csv' })}
                    ${ui.button('Full ZIP Backup', { icon: 'archive', action: 'exp-zip' })}
                    ${ui.fileButton({ name: 'restore-zip', label: 'Restore ZIP', icon: 'upload', accept: '.zip', variant: 'secondary' })}
                </div>`)}`) : '';

            const account = group('account', `
                ${authUI.renderPasswordPanel()}
                ${authUI.renderMFAPanel(state.me)}
                ${authUI.renderTokensPanel()}
                ${panel('Appearance', settingRow('Light Mode', 'Switch between Catppuccin Mocha and Light', ui.toggle({ name: 'set-light', label: 'Light Mode', checked: ui.theme.light() })))}`);

            return pinnedPage(`<div class="flex shrink-0 flex-wrap items-center justify-between gap-3">
                    <div class="flex items-center gap-3">
                        <h1 class="font-display text-2xl text-text">Settings</h1>
                        ${state.me ? ui.chip(state.me.username, { icon: 'user-round' }) : ''}
                    </div>
                    <div class="flex items-center gap-2">
                        ${hasSpace ? ui.segmented({ name: 'set-tab', value: tab, ground: true, options: [{ value: 'ledger', label: 'Ledger', icon: 'wallet' }, { value: 'account', label: 'Account', icon: 'user-round' }] }) : ''}
                        ${ui.button('Sign out', { icon: 'log-out', variant: 'ghost', action: 'sign-out', collapse: true })}
                    </div>
                </div>`, scrollBody(`${ledger}${account}`, 'data-set-body'));
        },
        async mount(el) {
            const saveSettings = async (patch) => {
                if (!(await saveConfig(patch))) return;
                state.currency = state.config.defaultCurrency;
                await loadCycle();
                ui.toast('Settings saved', { tone: 'green', icon: 'circle-check', timeout: 2000 });
            };

            el.addEventListener('ui-change', async (e) => {
                const { name, value } = e.detail;
                if (name === 'set-currency') saveSettings({ defaultCurrency: value });
                else if (name === 'set-cycle-day') {
                    const d = Number(value);
                    if (d >= 1 && d <= 31) saveSettings({ cycleStartDay: d });
                } else if (name === 'set-cycle-label') saveSettings({ cycleLabel: value });
                else if (name === 'set-light') ui.theme.set(value);
                else if (name === 'set-tab') {
                    state.settingsTab = value;
                    el.querySelectorAll('[data-set-tab]').forEach((g) => g.classList.toggle('hidden', g.dataset.setTab !== value));
                    el.querySelector('[data-set-body]').scrollTop = 0;
                }
                else if (name === 'restore-zip') {
                    const file = value[0];
                    if (!file) return;
                    const { ok } = await ui.confirm({ title: 'Restore from backup?', message: 'This replaces your current config and transaction shards with the archive contents.', confirmLabel: 'Restore', danger: true, icon: 'archive-restore' });
                    if (!ok) return;
                    const fd = new FormData();
                    fd.append('file', file);
                    try {
                        const res = await api.req(spaceUrl('/import/backup'), { method: 'POST', body: fd });
                        state.config = await api.get(spaceUrl('/config'));
                        state.currency = state.config.defaultCurrency;
                        await loadCycle();
                        ui.toast(`Restored ${res.imported} transactions from backup`, { tone: 'green', icon: 'circle-check' });
                        app.refresh();
                    } catch (err) {
                        ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
                    }
                }
            });

            el.querySelector('[data-add-cat]')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const val = e.target.querySelector('input').value.trim();
                if (!val) return;
                await saveSettings({ addCategories: [val] });
                app.refresh();
            });

            ui.on('cat-del', async (b) => {
                await saveSettings({ removeCategories: [b.dataset.value] });
                app.refresh();
            });
            ui.on('open-import', () => openImportModal());
            ui.on('exp-csv', () => { location.href = spaceUrl(`/export/csv?tzOffset=${tzOffset()}`); });
            ui.on('exp-zip', async (b) => {
                b.disabled = true;
                ui.cursor.progress(true);
                try {
                    const res = await fetch(spaceUrl('/export/backup'));
                    if (res.status === 401) return app.signedOut();
                    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || res.statusText);
                    const url = URL.createObjectURL(await res.blob());
                    Object.assign(document.createElement('a'), { href: url, download: 'expenseowl-backup.zip' }).click();
                    URL.revokeObjectURL(url);
                } catch (err) {
                    ui.toast(err.message, { tone: 'red', icon: 'alert-circle' });
                } finally {
                    b.disabled = false;
                    ui.cursor.progress(false);
                }
            });

            authUI.mountPasswordPanel(el);
            authUI.mountMFAPanel(el, () => app.refresh());
            await authUI.mountTokensPanel(el);
        },
    },
};

const app = {
    current: null,
    signingOut: false,

    async boot() {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('/sw.js');
        }
        ui.initDelegation();
        ui.tooltip.init();
        ui.initScrollObserver();
        ui.initFiles();
        ui.cursor.init();
        ui.caret.init();

        ui.on('tx-add', () => { if (state.spaceId) openTransactionModal(); });
        ui.on('cycle-prev', () => shiftCycle(-1));
        ui.on('cycle-next', () => shiftCycle(1));
        ui.on('cycle-today', async () => { await loadCycle(); app.refresh(); });
        ui.on('sign-out', async () => {
            try { await api.post('/api/auth/logout', {}); } catch {}
            state.me = null;
            state.spaceId = '';
            state.config = null;
            state.cycle = null;
            location.hash = '#/login';
        });

        document.getElementById('space-switcher').addEventListener('ui-change', async (e) => {
            if (e.detail.name === 'active-space' && e.detail.value !== state.spaceId) {
                await app.selectSpace(e.detail.value);
                app.refresh();
            }
        });

        window.addEventListener('hashchange', () => app.route());
        window.addEventListener('themechange', () => pages[app.current]?.theme?.(document.getElementById('view')));

        await app.afterAuth({ preserveHash: true });
    },

    async signedOut() {
        if (app.signingOut) return;
        app.signingOut = true;
        state.me = null;
        state.spaceId = '';
        state.config = null;
        state.cycle = null;
        try {
            const res = await fetch('/api/auth/setup');
            const { pending } = await res.json();
            const target = pending ? '#/setup' : '#/login';
            if (location.hash === target) app.route();
            else location.hash = target;
        } catch {
            location.hash = '#/login';
        } finally {
            app.signingOut = false;
        }
    },

    async selectSpace(id) {
        state.spaceId = id || '';
        state.txView.user = '';
        state.txView.selected.clear();
        try { if (state.spaceId) localStorage.setItem('expenseowl.space', state.spaceId); } catch {}
        if (!state.spaceId) {
            state.config = null;
            state.cycle = null;
            return;
        }
        state.config = await api.get(spaceUrl('/config'));
        state.currency = state.config.defaultCurrency;
        await api.post(spaceUrl(`/recurring/materialize?today=${encodeURIComponent(todayYMD())}`), {}).catch(() => {});
        await loadCycle();
    },

    async afterAuth({ preserveHash = false } = {}) {
        let me;
        try {
            me = await api.get('/api/auth/me');
        } catch {
            return;
        }
        state.me = me;
        if (me.admin) {
            state.spaceId = '';
            state.config = null;
            state.cycle = null;
            const cur = location.hash.replace(/^#\/?/, '').split('/')[0];
            if (!preserveHash || !pages[cur]?.admin) {
                const target = '#/admin-users';
                if (location.hash === target) app.route();
                else location.hash = target;
            } else {
                app.route();
            }
            return;
        }

        state.currencies = await api.get('/api/currencies');
        let saved = '';
        try { saved = localStorage.getItem('expenseowl.space') || ''; } catch {}
        const match = me.spaces.find((s) => s.id === saved) || me.spaces[0];
        await app.selectSpace(match?.id || '');

        const cur = location.hash.replace(/^#\/?/, '').split('/')[0];
        if (!preserveHash || !pages[cur] || pages[cur].bare || pages[cur].admin) {
            const target = '#/overview';
            if (location.hash === target) app.route();
            else location.hash = target;
        } else {
            app.route();
        }
    },

    route() {
        const [rawName] = location.hash.replace(/^#\/?/, '').split('/');
        if (app.current) pages[app.current]?.leave?.();

        let name = rawName;
        if (!state.me) {
            if (!pages[name]?.bare) name = 'login';
        } else if (state.me.admin) {
            if (!pages[name]?.admin) name = 'admin-users';
        } else {
            if (!pages[name] || pages[name].bare || pages[name].admin) name = 'overview';
        }

        app.current = name;
        const page = pages[app.current];
        const header = document.querySelector('body > header');
        header.classList.toggle('hidden', Boolean(page.bare));

        const old = document.getElementById('view');
        const el = old.cloneNode(false);
        old.replaceWith(el);
        ui.popover.close();
        ui.tooltip.hide();
        el.innerHTML = page.render();
        page.mount?.(el);
        app.renderNav();
        ui.icons(el);
    },

    refresh() {
        app.route();
    },

    renderNav() {
        const page = pages[app.current];
        if (page?.bare || !state.me) return;

        const brand = document.getElementById('brand-link');
        brand.href = state.me.admin ? '#/admin-users' : '#/overview';

        const switcher = document.getElementById('space-switcher');
        if (!state.me.admin && state.me.spaces.length > 1) {
            switcher.classList.remove('hidden');
            switcher.innerHTML = ui.select({
                name: 'active-space',
                value: state.spaceId,
                pill: true,
                size: 'sm',
                collapse: true,
                icon: currentSpace()?.kind === 'shared' ? 'users' : 'user-round',
                options: state.me.spaces.map((s) => ({
                    value: s.id,
                    label: s.name,
                    icon: s.kind === 'shared' ? 'users' : 'user-round',
                    hint: s.kind === 'shared' ? `${s.members.length} members` : 'Personal ledger',
                })),
            });
            ui.icons(switcher);
        } else {
            switcher.classList.add('hidden');
            switcher.innerHTML = '';
        }

        const nav = document.getElementById('nav');
        const isAdmin = Boolean(state.me.admin);
        nav.innerHTML = Object.entries(pages).filter(([, p]) => p.nav && Boolean(p.admin) === isAdmin).map(([key, p]) => {
            const on = app.current === key;
            const [label, icon] = p.nav;
            return `<a href="#/${key}" draggable="false" class="flex h-9 items-center gap-2 rounded-full px-2.5 text-sm whitespace-nowrap transition-colors sm:px-4 ${on ? 'bg-surface0 text-text' : 'text-overlay1 hover:text-text'}" ${on ? 'aria-current="page"' : `data-tip="${ui.esc(label)}" data-tip-collapse data-tip-side="bottom"`}><i data-lucide="${icon}" class="size-4 ${on ? 'text-mauve' : ''}"></i><span data-label class="${on ? 'max-sm:hidden' : 'max-xl:hidden'}">${ui.esc(label)}</span></a>`;
        }).join('');
        ui.icons(nav);
    },
};

app.boot();
