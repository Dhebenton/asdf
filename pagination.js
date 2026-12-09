// Shared numbered pagination (catalogue + homepage product tabs).
//
//   ETRPagination.render(container, page, totalPages, labels)
//   labels: { prevPage, nextPage, page: n => '', pagination }  (ETRPagination.LABELS[lang] for defaults)
//   Buttons carry data-page; the caller handles clicks and re-renders on ETRPagination.mobile changes.
(() => {
    'use strict';

    const LABELS = {
        en: { prevPage: 'Previous page', nextPage: 'Next page', page: n => `Page ${n}`, pagination: 'Pagination' },
        et: { prevPage: 'Eelmine leht', nextPage: 'Järgmine leht', page: n => `Leht ${n}`, pagination: 'Lehekülgede valik' },
        ru: { prevPage: 'Предыдущая страница', nextPage: 'Следующая страница', page: n => `Страница ${n}`, pagination: 'Постраничная навигация' }
    };

    const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

    // At most 5 page numbers on laptops, 4 on mobile (first and last included), with ellipses:
    // 1 2 3 4 … 12 · 1 … 5 6 7 … 12 · 1 … 9 10 11 12 (mobile: 1 … 6 7 … 12).
    const mobile = window.matchMedia('(max-width: 770px)');
    const pages = (page, total) => {
        const limit = mobile.matches ? 4 : 5;
        if (total <= limit) return Array.from({ length: total }, (_, index) => index + 1);
        const slots = limit - 2;
        const start = Math.min(Math.max(2, page - Math.floor((slots - 1) / 2)), total - slots), end = start + slots - 1;
        return [1, ...(start > 2 ? ['…'] : []), ...Array.from({ length: slots }, (_, index) => start + index), ...(end < total - 1 ? ['…'] : []), total];
    };

    const arrow = '<svg viewBox="0 0 11 8" fill="currentColor" aria-hidden="true"><use href="#arrow-right"></use></svg>';
    const render = (container, page, total, labels) => {
        if (!container) return;
        container.hidden = total <= 1;
        container.setAttribute('aria-label', labels.pagination);
        if (total <= 1) { container.innerHTML = ''; return; }
        container.innerHTML = `<button type="button" class="page-btn prev" data-page="${page - 1}" aria-label="${escape(labels.prevPage)}"${page === 1 ? ' disabled' : ''}>${arrow}</button>`
            + pages(page, total).map(item => item === '…' ? '<span class="page-gap" aria-hidden="true">…</span>'
                : `<button type="button" class="page-btn" data-page="${item}" aria-label="${escape(labels.page(item))}"${item === page ? ' aria-current="page"' : ''}>${item}</button>`).join('')
            + `<button type="button" class="page-btn next" data-page="${page + 1}" aria-label="${escape(labels.nextPage)}"${page === total ? ' disabled' : ''}>${arrow}</button>`;
    };

    window.ETRPagination = { LABELS, mobile, pages, render };
})();
