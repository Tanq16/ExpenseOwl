function renderNav(activePage) {
    const container = document.getElementById('app-nav');
    if (!container) return;

    const pages = [
        { id: 'dashboard', href: '/', icon: 'fa-chart-pie', tooltipKey: 'nav.dashboard' },
        { id: 'table', href: '/table', icon: 'fa-table', tooltipKey: 'nav.table' },
        { id: 'settings', href: '/settings', icon: 'fa-gear', tooltipKey: 'nav.settings' },
    ];

    container.innerHTML = `
        <header>
            <div class="nav-bar">
                <a href="/">
                    <img src="/pwa/icon-192.png" alt="${t('nav.logoAlt')}" height="85" style="vertical-align: middle; margin-right: 20px;">
                </a>
                ${pages.map((page) => `
                    <a href="${page.href}" class="view-button${page.id === activePage ? ' active' : ''}" data-i18n-tooltip="${page.tooltipKey}" data-tooltip="${t(page.tooltipKey)}">
                        <i class="fa-solid ${page.icon}"></i>
                    </a>
                `).join('')}
            </div>
        </header>
    `;
}
