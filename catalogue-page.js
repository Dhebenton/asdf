(() => {
    'use strict';

    const F = window.ETRCatalogueFilters;
    const S = window.ETRCatalogueSpecs; // optional: category-specific spec filters
    const grid = document.querySelector('#catalogue-products');
    const drawer = document.querySelector('#catalogue-filter');
    const overlay = document.querySelector('.background-blur');
    if (!grid || !drawer || !F) return;

    const PAGE_SIZE = 9;
    const initialPage = Math.max(1, parseInt(new URLSearchParams(location.search).get('page'), 10) || 1);
    // Sort keys map to fields already in the Sanity query; "recommended" keeps the query's own order.
    const SORTS = ['recommended', 'price-asc', 'price-desc', 'name-asc'];
    const initialSort = new URLSearchParams(location.search).get('sort');
    const state = {
        products: [], catalog: { categories: [], brands: [] },
        categories: new Set(), brands: new Set(), prices: new Set(),
        industry: (new URLSearchParams(location.search).get('industry') || '').trim().toLowerCase(),
        page: initialPage, loading: true, failed: false,
        sort: SORTS.includes(initialSort) ? initialSort : 'recommended',
        specs: new Map() // spec key → Set of option ids; only while exactly one category is selected
    };
    const specCategory = () => (S && state.categories.size === 1 ? [...state.categories][0] : null);
    // Specs belong to one category, so they don't narrow the category list itself.
    state.specMatch = (product, skip) => { const category = specCategory(); return !category || skip === 'categories' || S.matches(product, category, state.specs, state.products, skip); };
    // Drop spec selections that no longer apply (category changed or option gone).
    const pruneSpecs = () => {
        const category = specCategory();
        if (!category) return state.specs.clear();
        state.specs.forEach((ids, key) => { ids.forEach(id => { if (!S.isValid(key, id, category, state.products)) ids.delete(id); }); if (!ids.size) state.specs.delete(key); });
    };

    const words = {
        en: {
            home: 'Home', all: 'All Equipment', categories: 'Categories', brands: 'Brands', industries: 'Industries',
            category: 'Category', brand: 'Brand', price: 'Price', availability: 'Availability', sale: 'On Sale', bestseller: 'Best Seller',
            low: 'Under €25,000', mid: '€25,000–€75,000', high: 'Over €75,000', loading: 'Loading equipment…',
            empty: 'No equipment matches these filters.', error: 'Unable to load equipment.', count: n => `${n} Equipment`,
            prevPage: 'Previous page', nextPage: 'Next page', page: n => `Page ${n}`, pagination: 'Pagination', learn: 'Learn More', enquire: 'Enquire', request: 'Price on request', clear: 'Clear all', more: n => `Show more (${n})`, less: 'Show less',
            sortBy: 'Sort by:', recommended: 'Recommended', priceAsc: 'Price: low to high', priceDesc: 'Price: high to low', nameAsc: 'Name: A–Z'
        },
        et: {
            home: 'Avaleht', all: 'Kogu tehnika', categories: 'Kategooriad', brands: 'Kaubamärgid', industries: 'Valdkonnad',
            category: 'Kategooria', brand: 'Kaubamärk', price: 'Hind', availability: 'Saadavus', sale: 'Soodushinnaga', bestseller: 'Populaarne',
            low: 'Alla 25 000 €', mid: '25 000–75 000 €', high: 'Üle 75 000 €', loading: 'Laadin tehnikat…',
            empty: 'Ükski masin ei vasta valitud filtritele.', error: 'Tehnika laadimine ebaõnnestus.', count: n => `${n} masinat`,
            prevPage: 'Eelmine leht', nextPage: 'Järgmine leht', page: n => `Leht ${n}`, pagination: 'Lehekülgede valik', learn: 'Vaata lähemalt', enquire: 'Küsi pakkumist', request: 'Hind päringul', clear: 'Tühjenda kõik', more: n => `Näita rohkem (${n})`, less: 'Näita vähem',
            sortBy: 'Sorteeri:', recommended: 'Soovitatud', priceAsc: 'Hind: odavamad enne', priceDesc: 'Hind: kallimad enne', nameAsc: 'Nimi: A–Z'
        },
        ru: {
            home: 'Главная', all: 'Вся техника', categories: 'Категории', brands: 'Бренды', industries: 'Отрасли',
            category: 'Категория', brand: 'Бренд', price: 'Цена', availability: 'Наличие', sale: 'Акция', bestseller: 'Хит продаж',
            low: 'До 25 000 €', mid: '25 000–75 000 €', high: 'Более 75 000 €', loading: 'Загрузка техники…',
            empty: 'Нет техники, соответствующей выбранным фильтрам.', error: 'Не удалось загрузить технику.', count: n => `${n} ед. техники`,
            prevPage: 'Предыдущая страница', nextPage: 'Следующая страница', page: n => `Страница ${n}`, pagination: 'Постраничная навигация', learn: 'Подробнее', enquire: 'Запросить предложение', request: 'Цена по запросу', clear: 'Сбросить все', more: n => `Показать ещё (${n})`, less: 'Свернуть',
            sortBy: 'Сортировка:', recommended: 'Рекомендуемые', priceAsc: 'Цена: по возрастанию', priceDesc: 'Цена: по убыванию', nameAsc: 'Название: А–Я'
        }
    };
    const industryNames = {
        en: { construction: 'Construction & Earthworks', agriculture: 'Agriculture & Farming', forestry: 'Forestry & Timber', infrastructure: 'Infrastructure & Utilities', landscaping: 'Landscaping & Groundskeeping', transport: 'Transport & Material Handling' },
        et: { construction: 'Ehitus ja pinnasetööd', agriculture: 'Põllumajandus', forestry: 'Metsandus ja puit', infrastructure: 'Taristu ja kommunaalteenused', landscaping: 'Haljastus ja heakord', transport: 'Transport ja materjalikäitlus' },
        ru: { construction: 'Строительство и земляные работы', agriculture: 'Сельское хозяйство', forestry: 'Лесное хозяйство и древесина', infrastructure: 'Инфраструктура и коммунальные работы', landscaping: 'Благоустройство территорий', transport: 'Транспорт и перемещение материалов' }
    };
    const specMap = [
        ['Weight', 'Kaal', 'Вес', ['operating weight', 'operating mass', 'machine weight', 'töökaal', 'вес', 'рабочая масса']],
        ['Max Dig Depth', 'Kaevesügavus', 'Глубина копания', ['maximum digging depth', 'max digging depth', 'digging depth', 'каевесюгавус', 'максимальная глубина копания', 'глубина копания']],
        ['Max Dig Height', 'Kaevekõrgus', 'Высота копания', ['maximum digging height', 'max digging height', 'digging height', 'максимальная высота копания', 'высота копания']],
        ['Dig Reach', 'Kaeveulatus', 'Радиус копания', ['maximum digging reach', 'digging reach', 'maximum digging radius', 'максимальный радиус копания', 'радиус копания']],
        ['Power', 'Võimsus', 'Мощность', ['rated power', 'engine power', 'motor power', 'nimivõimsus', 'мощность', 'мощность двигателя']],
        ['Bucket', 'Kopp', 'Ковш', ['bucket capacity', 'bucket volume', 'kopa maht', 'объём ковша']],
        ['Load', 'Tõstejõud', 'Грузоподъёмность', ['rated load', 'lifting capacity', 'payload capacity', 'load capacity', 'грузоподъёмность']],
        ['Lift Height', 'Tõstekõrgus', 'Высота подъёма', ['maximum lifting height', 'lifting height', 'максимальная высота подъёма']],
        ['Speed', 'Kiirus', 'Скорость', ['travel speed', 'maximum speed', 'скорость', 'максимальная скорость']],
        ['Engine', 'Mootor', 'Двигатель', ['engine displacement', 'engine capacity', 'displacement', 'двигатель', 'объём двигателя']],
        ['Clearance', 'Kliirens', 'Клиренс', ['ground clearance', 'клиренс', 'дорожный просвет']],
        ['Fuel', 'Kütus', 'Топливо', ['fuel capacity', 'fuel tank capacity', 'топливный бак']],
        ['Capacity', 'Jõudlus', 'Производительность', ['processing capacity', 'production capacity', 'capacity', 'производительность']],
        ['Pressure', 'Rõhk', 'Давление', ['working pressure', 'operating pressure', 'maximum pressure', 'давление']],
        ['Airflow', 'Õhuvool', 'Расход воздуха', ['free air delivery', 'air delivery', 'air flow', 'расход воздуха']],
        ['Size', 'Mõõtmed', 'Размеры', ['overall dimensions', 'dimensions', 'размеры']],
        ['Length', 'Pikkus', 'Длина', ['overall length', 'length', 'длина']],
        ['Width', 'Laius', 'Ширина', ['overall width', 'width', 'ширина']],
        ['Height', 'Kõrgus', 'Высота', ['overall height', 'height', 'высота']]
    ];

    const language = () => ['en', 'et', 'ru'].includes(document.documentElement.lang) ? document.documentElement.lang : 'et';
    const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
    const normalize = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const localized = (value, lang = language()) => F.localized(value, lang);
    const productPrice = F.effectivePrice;
    const categoryLabel = (id, lang) => {
        const category = state.catalog.categories.find(item => item._id === id);
        return localized(category?.name, lang) || localized(category?.title, lang) || F.categoryKey(id);
    };
    const brandLabel = id => state.catalog.brands.find(item => item._id === id)?.name || id;

    const shortSpec = (label, lang) => {
        const found = specMap.find(item => item[3].some(value => normalize(value) === normalize(label)));
        return found ? found[lang === 'et' ? 1 : lang === 'ru' ? 2 : 0] : String(label).replace(/\bmaximum\b/gi, 'Max').replace(/\bdigging\b/gi, 'Dig').replace(/\boperating\b|\boverall\b|\brated\b/gi, '').replace(/\s{2,}/g, ' ').trim();
    };
    const specs = (product, lang) => {
        const output = [], used = new Set();
        const add = (label, value) => {
            if (!label || !value || output.length >= 3) return;
            const compact = shortSpec(label, lang);
            if (used.has(normalize(compact))) return;
            used.add(normalize(compact));
            output.push([compact, String(value).replace(/\s*@\s*/g, ' / ')]);
        };
        add(localized(product.mainFeature?.label, lang), product.mainFeature?.value);
        (product.technicalInfo || []).flatMap(group => (group.table?.find(item => item.language === lang) || group.table?.find(item => item.language === 'en') || group.table?.[0])?.value?.rows || []).forEach(row => add(row.cells?.[0], row.cells?.[1]));
        return output;
    };
    const card = (product, lang) => {
        const text = words[lang], brand = localized(product.brand?.name, lang), category = localized(product.category?.name, lang) || localized(product.category?.title, lang) || text.all;
        const price = productPrice(product), priceText = typeof price === 'number' ? new Intl.NumberFormat(lang === 'et' ? 'et-EE' : lang === 'ru' ? 'ru-RU' : 'en-IE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(price) : text.request;
        const specHTML = specs(product, lang).map(([label, value]) => `<div class="stat"><p class="sta" title="${escape(label)}">${escape(label)}:</p><p class="ans">${escape(value)}</p></div>`).join('');
        const link = `/pages/product-page.html?slug=${encodeURIComponent(product.slug)}`;
        return `<a href="${link}" class="product${product.isOnSale ? ' sale' : ''} card"><div class="image-wrap fc"><img src="${escape(product.image || '/assets/placeholder-1.png')}" alt="${escape(product.name)}" loading="lazy" decoding="async"></div><div class="content fc"><div class="tagss fr"><span>${escape(brand)}</span><span>/</span><span>${escape(category)}</span></div><div class="product-heading fr jsb"><h3>${escape(product.name)}</h3><p class="price${typeof price === 'number' ? '' : ' on-request'}">${escape(priceText)}</p></div>${specHTML ? `<div class="fr stats-wrap">${specHTML}</div>` : ''}<div class="card-actions fr g16"><span>${text.learn}</span><div class="sep"></div><span role="link" tabindex="0" data-enquire-url="${link}&amp;enquire=1">${text.enquire}</span></div></div></a>`;
    };

    const option = (type, value, label, active, hidden = false) => `<button type="button" class="fr fil g10${active ? ' active' : ''}"${hidden ? ' hidden' : ''} data-filter="${type}" data-value="${escape(value)}" aria-pressed="${active}"><span class="fr checkbox"><svg viewBox="0 0 7 6" fill="currentColor"><use href="#check"></use></svg></span><span>${escape(label)}</span></button>`;
    const group = (key, label, content, open) => `<div class="filters-wrap fc${open ? '' : ' close'}" data-group="${key}"><button type="button" class="asd fr jsb" aria-expanded="${open}"><span class="filt-cat">${escape(label)}</span><svg viewBox="0 0 5 8" class="svg" fill="currentColor" aria-hidden="true"><use href="#chevron-right"></use></svg></button><div class="wrap fc as g14"><div class="spacer"></div>${content}</div></div>`;
    const LIST_LIMIT = 6, expandedLists = new Set();
    const renderFilters = () => {
        const lang = language(), text = words[lang];
        const openState = new Map([...drawer.querySelectorAll('.main-wrap .filters-wrap[data-group]')].map(section => [section.dataset.group, !section.classList.contains('close')]));
        const facets = F.facetOptions(state.products, state.catalog, state, lang);
        // Long lists show six options; selected options always stay visible.
        const list = (type, items) => {
            const expanded = expandedLists.has(type), extra = items.slice(LIST_LIMIT).filter(item => !state[type].has(item.id)).length;
            const html = items.map((item, index) => option(type, item.id, item.label, state[type].has(item.id), !expanded && index >= LIST_LIMIT && !state[type].has(item.id))).join('');
            return extra ? html + `<button type="button" class="filter-more" data-more="${type}" aria-expanded="${expanded}">${expanded ? text.less : text.more(extra)}</button>` : html;
        };
        const categoryOptions = list('categories', facets.categories);
        const brandOptions = list('brands', facets.brands);
        const priceOptions = facets.prices.map(item => option('prices', item.id, text[item.id], state.prices.has(item.id))).join('');
        // Category, brand and spec groups start open; price starts closed.
        const open = key => (state.loading ? key !== 'prices' : openState.get(key) ?? key !== 'prices');
        const category = specCategory();
        const specGroups = category ? S.facets(state.products, category, state.specs, lang, (product, skip) => F.matches(product, state, skip)) : [];
        const specHTML = specGroups.map(({ key, options }) => group(`spec:${key}`, S.name(key, lang), options.map(item => option(`spec:${key}`, item.id, item.label, !!state.specs.get(key)?.has(item.id))).join(''), open(`spec:${key}`))).join('');
        const mainWrap = drawer.querySelector('.main-wrap'), scrollTop = mainWrap.scrollTop;
        const oldHeights = new Map([...mainWrap.querySelectorAll('.filters-wrap[data-group]')].map(section => [section.dataset.group, section.querySelector('.wrap').offsetHeight]));
        mainWrap.innerHTML = group('categories', text.category, categoryOptions, open('categories')) + group('brands', text.brand, brandOptions, open('brands')) + specHTML + group('prices', text.price, priceOptions, open('prices'));
        // Animate each open section from its previous height so the drawer doesn't jump.
        mainWrap.querySelectorAll('.filters-wrap:not(.close) .wrap').forEach(wrap => {
            const from = oldHeights.get(wrap.closest('.filters-wrap').dataset.group), to = wrap.scrollHeight;
            wrap.style.maxHeight = `${to}px`;
            if (from !== undefined && from !== to) wrap.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 200, easing: 'ease' });
        });
        mainWrap.scrollTop = scrollTop;
        // Quick-access dropdowns share the drawer's facet options and selections.
        quickFilters.forEach(({ type, dropdown }) => dropdown.update({ label: type === 'categories' ? text.category : text.brands, options: facets[type].map(item => ({ value: item.id, label: item.label })), values: [...state[type]] }));
    };
    const chipLabel = (type, value, lang) => {
        if (type.startsWith('spec:')) { const key = type.slice(5); return `${S.name(key, lang)}: ${S.optionLabel(key, value, specCategory(), state.products, lang)}`; }
        return type === 'categories' ? categoryLabel(value, lang) : type === 'brands' ? brandLabel(value) : words[lang][value];
    };
    // Placeholder card mirroring the real card layout, shown briefly while results change.
    const skeletonLine = '<span class="sk-line"></span>';
    const skeletonCard = `<div class="product card skeleton" aria-hidden="true"><div class="image-wrap"><span class="sk-image"></span></div><div class="content fc"><span class="sk-line sk-tag"></span><div class="product-heading fr jsb"><span class="sk-line sk-title"></span><span class="sk-line sk-price"></span></div><div class="fr stats-wrap">${`<div class="stat">${skeletonLine}${skeletonLine}</div>`.repeat(3)}</div><div class="card-actions fr g16">${skeletonLine}${skeletonLine}</div></div></div>`;
    const skeletons = count => skeletonCard.repeat(Math.max(1, Math.min(count, PAGE_SIZE)));
    const renderPagination = (total, text) => window.ETRPagination.render(document.querySelector('#catalogue-pagination'), state.page, total, text);
    let revealTimer;
    const render = (reveal = false) => {
        const lang = language(), text = words[lang], results = sortProducts(F.filterProducts(state.products, state), lang);
        const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
        if (!state.loading && !state.failed && state.page > totalPages) { state.page = totalPages; syncURL(); }
        const shown = results.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
        const html = state.failed ? `<p class="catalogue-empty">${text.error}</p>` : shown.length ? shown.map(product => card(product, lang)).join('') : `<p class="catalogue-empty">${text.empty}</p>`;
        const paint = () => { grid.innerHTML = html; grid.classList.toggle('is-revealing', reveal); grid.removeAttribute('aria-busy'); };
        clearTimeout(revealTimer);
        if (state.loading) { grid.innerHTML = skeletons(PAGE_SIZE); grid.setAttribute('aria-busy', 'true'); }
        else if (reveal && !grid.querySelector('.skeleton')) { grid.innerHTML = skeletons(shown.length); grid.setAttribute('aria-busy', 'true'); revealTimer = setTimeout(paint, 150); }
        else paint();
        renderPagination(state.loading || state.failed ? 0 : totalPages, text);
        const chips = state.loading ? [] : [['categories', state.categories], ['brands', state.brands], ...[...state.specs].map(([key, ids]) => [`spec:${key}`, ids]), ['prices', state.prices]].flatMap(([type, set]) => [...set].map(value => [type, value]));
        // Chip row expands only while filters are active; old chips stay in place while it collapses.
        if (chips.length) document.querySelector('.act-filter-wrap').innerHTML = `<button type="button" class="filter-display fr g10" data-clear-all>${escape(text.clear)}</button>`
            + chips.map(([type, value]) => `<button type="button" class="filter-display fr g10" data-remove="${type}" data-value="${escape(value)}">${escape(chipLabel(type, value, lang))}<svg viewBox="0 0 9 9" fill="currentColor"><use href="#plus"></use></svg></button>`).join('');
        const chipRow = document.querySelector('#active-filters');
        chipRow.classList.toggle('show', chips.length > 0); chipRow.inert = !chips.length; chipRow.setAttribute('aria-hidden', String(!chips.length));
    };
    // Heading and breadcrumb follow the current filters, not the landing URL.
    const context = lang => {
        const text = words[lang];
        if (state.industry && industryNames[lang]?.[state.industry]) return [text.industries, '/pages/all-industries.html', industryNames[lang][state.industry]];
        if (state.brands.size === 1 && !state.categories.size) return [text.brands, '/pages/all-brands.html', brandLabel([...state.brands][0])];
        if (state.categories.size === 1 && !state.brands.size) return [text.categories, '/pages/categories.html', categoryLabel([...state.categories][0], lang)];
        return [null, null, text.all];
    };
    const renderContext = () => {
        const lang = language(), [parent, href, label] = context(lang), target = document.querySelector('.breadcrumbs .content');
        target.innerHTML = `<a href="/">${words[lang].home}</a><svg viewBox="0 0 5 8" fill="currentColor"><use href="#chevron-right"></use></svg>${parent ? `<a href="${href}">${parent}</a><svg viewBox="0 0 5 8" fill="currentColor"><use href="#chevron-right"></use></svg>` : ''}<a class="active">${escape(label)}</a>`;
        const heading = document.querySelector('.section-heading h1'); delete heading.dataset.i18n; heading.textContent = label; document.title = `${label} | ETR Tehnika`;
    };
    const syncURL = () => {
        const params = new URLSearchParams(location.search);
        if (!state.industry) params.delete('industry');
        state.sort === 'recommended' ? params.delete('sort') : params.set('sort', state.sort);
        state.page > 1 ? params.set('page', state.page) : params.delete('page');
        // specs=key:id|id;key:id
        state.specs.size ? params.set('specs', [...state.specs].map(([key, ids]) => `${key}:${[...ids].join('|')}`).join(';')) : params.delete('specs');
        window.history.replaceState({}, '', location.pathname + F.toSearch(state, state.catalog, params.toString()) + location.hash);
    };
    // Stable sort; products priced on request stay last in both price directions.
    const sortProducts = (products, lang) => {
        if (state.sort === 'recommended') return products;
        if (state.sort === 'name-asc') return [...products].sort((a, b) => a.name.localeCompare(b.name, lang));
        const direction = state.sort === 'price-desc' ? -1 : 1;
        return [...products].sort((a, b) => {
            const pa = productPrice(a), pb = productPrice(b), ha = typeof pa === 'number', hb = typeof pb === 'number';
            return ha && hb ? (pa - pb) * direction : ha ? -1 : hb ? 1 : 0;
        });
    };
    const sortOptions = lang => [['recommended', 'recommended'], ['price-asc', 'priceAsc'], ['price-desc', 'priceDesc'], ['name-asc', 'nameAsc']].map(([value, key]) => ({ value, label: words[lang][key] }));
    const sortRoot = document.querySelector('#catalogue-sort');
    const sortDropdown = sortRoot && window.ETRDropdown?.create(sortRoot, {
        prefix: words[language()].sortBy, options: sortOptions(language()), value: state.sort,
        onChange: value => { state.sort = value; state.page = 1; syncURL(); render(true); }
    });
    const quickFilters = window.ETRDropdown ? [['categories', '#quick-category'], ['brands', '#quick-brands']]
        .map(([type, selector]) => [type, document.querySelector(selector)]).filter(([, root]) => root)
        .map(([type, root]) => ({ type, dropdown: ETRDropdown.create(root, { multiple: true, align: 'start', label: '', options: [], onChange: value => toggle(type, value) }) })) : [];
    const update = () => { state.page = 1; syncURL(); renderContext(); renderFilters(); render(true); };
    // Any manual change turns an industry preset into a custom filter.
    const toggle = (type, value) => {
        let set = state[type];
        if (type.startsWith('spec:')) { const key = type.slice(5); if (!state.specs.has(key)) state.specs.set(key, new Set()); set = state.specs.get(key); }
        if (!set) return;
        set.has(value) ? set.delete(value) : set.add(value);
        state.industry = '';
        pruneSpecs();
        update();
    };
    const clearAll = () => { state.categories.clear(); state.brands.clear(); state.prices.clear(); state.specs.clear(); state.industry = ''; update(); };
    const setDrawer = open => { drawer.classList.toggle('active', open); drawer.setAttribute('aria-hidden', String(!open)); overlay?.classList.toggle('active', open); overlay?.classList.toggle('zindex', open); document.body.classList.toggle('filters-open', open); };

    drawer.addEventListener('click', event => {
        const heading = event.target.closest('.asd');
        if (heading) { const section = heading.closest('.filters-wrap'), wrap = section.querySelector('.wrap'), close = !section.classList.contains('close'); if (close) wrap.style.maxHeight = `${wrap.scrollHeight}px`; requestAnimationFrame(() => { section.classList.toggle('close', close); heading.setAttribute('aria-expanded', String(!close)); wrap.style.maxHeight = close ? '0px' : `${wrap.scrollHeight}px`; }); return; }
        const more = event.target.closest('[data-more]'); if (more) { const type = more.dataset.more; expandedLists.has(type) ? expandedLists.delete(type) : expandedLists.add(type); return renderFilters(); }
        const control = event.target.closest('[data-filter]'); if (control) toggle(control.dataset.filter, control.dataset.value);
    });
    document.querySelector('.act-filter-wrap').addEventListener('click', event => {
        if (event.target.closest('[data-clear-all]')) return clearAll();
        const chip = event.target.closest('[data-remove]'); if (chip) toggle(chip.dataset.remove, chip.dataset.value);
    });
    document.querySelector('#show-filters').addEventListener('click', () => setDrawer(true));
    drawer.querySelector('.close-bt').addEventListener('click', () => setDrawer(false)); drawer.querySelector('.button').addEventListener('click', () => setDrawer(false)); overlay?.addEventListener('click', () => setDrawer(false));
    document.addEventListener('keydown', event => { if (event.key === 'Escape') setDrawer(false); });
    window.ETRPagination.mobile.addEventListener('change', () => render());
    document.querySelector('#catalogue-pagination')?.addEventListener('click', event => {
        const button = event.target.closest('[data-page]'); if (!button || button.disabled) return;
        const page = Number(button.dataset.page); if (!page || page === state.page) return;
        state.page = page; syncURL(); render(true);
        const bar = document.querySelector('.sticky-wrap'), offset = bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0;
        window.scrollTo({ top: grid.getBoundingClientRect().top + window.scrollY - offset - 24, behavior: 'smooth' });
    });
    document.addEventListener('etr:languagechange', () => { const lang = language(); sortDropdown?.update({ prefix: words[lang].sortBy, options: sortOptions(lang) }); renderContext(); renderFilters(); render(); });

    renderContext(); renderFilters(); render();
    const productFields = `{_id,name,price,salePrice,isOnSale,isBestseller,"slug":slug.current,"image": coalesce(thumbnails.asset->url, images[0].asset->url),"brand":brand->{_id,name},"category":category->{_id,name,title,"slug":slug.current},mainFeature,technicalInfo[]{table[]{language,value{rows[]{cells}}}}}`;
    const query = `{
        "products": *[_type=="product"&&!(_id in path("drafts.**"))&&defined(slug.current)]|order(category->order asc,name asc)${productFields},
        "categories": *[_type=="category"&&!(_id in path("drafts.**"))]{_id,name,title,order,"slug":slug.current},
        "brands": *[_type=="brand"&&!(_id in path("drafts.**"))]{_id,name}
    }`;
    fetch(`https://jqlee81t.api.sanity.io/v2026-10-21/data/query/production?query=${encodeURIComponent(query)}`)
        .then(response => { if (!response.ok) throw new Error(`Sanity HTTP ${response.status}`); return response.json(); })
        .then(data => {
            const result = data.result || {};
            if (!Array.isArray(result.products)) throw new Error('Invalid Sanity response');
            state.products = result.products.filter(product => product.slug && product.name);
            state.catalog = { categories: result.categories || [], brands: result.brands || [] };
            const parsed = F.parseState(location.search, state.catalog);
            state.categories = parsed.categories; state.brands = parsed.brands; state.prices = parsed.prices;
            (new URLSearchParams(location.search).get('specs') || '').split(';').forEach(part => {
                const [key, ids = ''] = part.split(':'); if (!key) return;
                state.specs.set(key, new Set(ids.split('|').filter(Boolean)));
            });
            pruneSpecs();
            if (parsed.unknown.length) console.warn('ETR catalogue: ignored unknown filter values', parsed.unknown);
        })
        .catch(error => { state.failed = true; console.error('ETR catalogue failed:', error); })
        .finally(() => { state.loading = false; if (!state.failed) syncURL(); renderContext(); renderFilters(); render(true); });
})();
