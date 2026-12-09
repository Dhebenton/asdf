(() => {
    'use strict';

    const container = document.querySelector('#promotions-slider #product-cards');
    if (!container) return;

    const PROJECT_ID = 'jqlee81t';
    const DATASET = 'production';
    const API_VERSION = '2026-10-21';

    const fields = `{
        _id, name, price, salePrice, isBestseller, isOnSale,
        "slug": slug.current,
        "image": coalesce(thumbnails.asset->url, images[0].asset->url),
        "brand": brand->{name},
        "category": category->{_id, name, title, "slug": slug.current},
        cardDescription,
        mainFeature,
        technicalInfo[]{table[]{language, value{rows[]{cells}}}}
    }`;

    const query = `*[
        _type == "product" &&
        !(_id in path("drafts.**")) &&
        defined(slug.current) &&
        (isBestseller == true || isOnSale == true)
    ] | order(isOnSale desc, isBestseller desc, name asc) ${fields}`;

    const endpoint = `https://${PROJECT_ID}.api.sanity.io/v${API_VERSION}/data/query/${DATASET}?query=${encodeURIComponent(query)}`;

    const copy = {
        en: {
            promotion: 'Promotion',
            bestseller: 'Best Seller',
            priceOnRequest: 'Price on request',
            learnMore: 'Learn More',
            enquire: 'Enquire',
            empty: 'No promotional equipment is available right now.',
            error: 'Promotional equipment could not be loaded.',
            shopEmpty: 'No equipment is available in this category.',
            shopError: 'Equipment could not be loaded.'
        },
        et: {
            promotion: 'Pakkumine',
            bestseller: 'Populaarne',
            priceOnRequest: 'Hind päringul',
            learnMore: 'Vaata lähemalt',
            enquire: 'Küsi pakkumist',
            empty: 'Hetkel ei ole kampaaniatooteid saadaval.',
            error: 'Kampaaniatooteid ei õnnestunud laadida.',
            shopEmpty: 'Selles kategoorias pole tehnikat saadaval.',
            shopError: 'Tehnika laadimine ebaõnnestus.'
        },
        ru: {
            promotion: 'Акция',
            bestseller: 'Хит продаж',
            priceOnRequest: 'Цена по запросу',
            learnMore: 'Подробнее',
            enquire: 'Запросить предложение',
            empty: 'Сейчас акционная техника недоступна.',
            error: 'Не удалось загрузить акционную технику.',
            shopEmpty: 'В этой категории нет доступной техники.',
            shopError: 'Не удалось загрузить технику.'
        }
    };

    // Match authored EN/ET labels to compact card-safe names.
    const labelAliases = [
        { terms: ['operating weight', 'operating mass', 'machine weight', 'töökaal', 'mass'], en: 'Weight', et: 'Kaal' },
        { terms: ['rated power', 'engine power', 'motor power', 'nimivõimsus', 'mootori võimsus'], en: 'Power', et: 'Võimsus' },
        { terms: ['maximum digging depth', 'max digging depth', 'digging depth', 'maksimaalne kaevesügavus', 'kaevesügavus'], en: 'Max Dig Depth', et: 'Kaevesügavus' },
        { terms: ['maximum digging height', 'max digging height', 'digging height', 'maksimaalne kaeve kõrgus'], en: 'Max Dig Height', et: 'Kaevekõrgus' },
        { terms: ['maximum digging reach', 'max digging reach', 'digging reach', 'maximum digging radius', 'digging radius', 'kaeveulatus'], en: 'Dig Reach', et: 'Kaeveulatus' },
        { terms: ['bucket capacity', 'bucket volume', 'kopa maht'], en: 'Bucket', et: 'Kopp' },
        { terms: ['rated load', 'lifting capacity', 'payload capacity', 'load capacity', 'tõstevõime', 'nimikoormus'], en: 'Load', et: 'Tõstejõud' },
        { terms: ['maximum lifting height', 'max lifting height', 'lifting height', 'maksimaalne tõstekõrgus', 'tõstekõrgus'], en: 'Lift height', et: 'Tõstekõrgus' },
        { terms: ['engine displacement', 'displacement', 'engine capacity', 'töömaht'], en: 'Engine', et: 'Mootor' },
        { terms: ['processing capacity', 'production capacity', 'capacity', 'jõudlus', 'tootlikkus'], en: 'Capacity', et: 'Jõudlus' },
        { terms: ['working pressure', 'operating pressure', 'maximum pressure', 'pressure', 'töörõhk', 'rõhk'], en: 'Pressure', et: 'Rõhk' },
        { terms: ['free air delivery', 'air delivery', 'air flow', 'airflow', 'õhuvool'], en: 'Airflow', et: 'Õhuvool' },
        { terms: ['overall dimensions', 'dimensions', 'mõõtmed'], en: 'Size', et: 'Mõõtmed' },
        { terms: ['overall length', 'total length', 'length', 'pikkus'], en: 'Length', et: 'Pikkus' },
        { terms: ['overall width', 'total width', 'width', 'laius'], en: 'Width', et: 'Laius' },
        { terms: ['travel speed', 'maximum speed', 'max speed', 'speed', 'sõidukiirus', 'kiirus'], en: 'Speed', et: 'Kiirus' },
        { terms: ['fuel capacity', 'fuel tank capacity', 'fuel tank', 'kütusepaak'], en: 'Fuel', et: 'Kütus' },
        { terms: ['rated voltage', 'output voltage', 'voltage', 'nimipinge', 'pinge'], en: 'Voltage', et: 'Pinge' },
        { terms: ['ground clearance', 'kliirens'], en: 'Clearance', et: 'Kliirens' },
        { terms: ['towing capacity', 'haakevõime'], en: 'Towing', et: 'Haakevõime' },
        { terms: ['maximum log diameter', 'max diameter', 'cutting diameter', 'läbimõõt'], en: 'Diameter', et: 'Läbimõõt' },
        { terms: ['frequency', 'sagedus'], en: 'Frequency', et: 'Sagedus' },
        { terms: ['overall height', 'total height', 'height', 'kõrgus'], en: 'Height', et: 'Kõrgus' },
        { terms: ['thickness', 'paksus'], en: 'Thickness', et: 'Paksus' },
        { terms: ['material', 'materjal'], en: 'Material', et: 'Materjal' }
    ];

    const russianAliasDetails = {
        Weight: ['Вес', ['вес', 'рабочая масса']], Power: ['Мощность', ['мощность двигателя', 'номинальная мощность']],
        'Max Dig Depth': ['Глубина копания', ['максимальная глубина копания', 'глубина копания']],
        'Max Dig Height': ['Высота копания', ['максимальная высота копания', 'высота копания']],
        'Dig Reach': ['Радиус копания', ['максимальный радиус копания', 'радиус копания']],
        Bucket: ['Ковш', ['объём ковша']], Load: ['Грузоподъёмность', ['грузоподъёмность', 'номинальная нагрузка']],
        'Lift height': ['Высота подъёма', ['максимальная высота подъёма', 'высота подъёма']],
        Engine: ['Двигатель', ['объём двигателя', 'рабочий объём']], Capacity: ['Производительность', ['производительность']],
        Pressure: ['Давление', ['рабочее давление', 'давление']], Airflow: ['Расход воздуха', ['расход воздуха', 'подача воздуха']],
        Size: ['Размеры', ['габаритные размеры', 'размеры']], Length: ['Длина', ['общая длина', 'длина']],
        Width: ['Ширина', ['общая ширина', 'ширина']], Speed: ['Скорость', ['максимальная скорость', 'скорость']],
        Fuel: ['Топливо', ['объём топливного бака', 'топливный бак']], Voltage: ['Напряжение', ['номинальное напряжение', 'напряжение']],
        Clearance: ['Клиренс', ['дорожный просвет', 'клиренс']], Towing: ['Буксировка', ['буксировочная способность']],
        Diameter: ['Диаметр', ['максимальный диаметр', 'диаметр резки']], Frequency: ['Частота', ['частота']],
        Height: ['Высота', ['общая высота', 'высота']], Thickness: ['Толщина', ['толщина']], Material: ['Материал', ['материал']]
    };

    labelAliases.forEach(alias => {
        const [label, terms] = russianAliasDetails[alias.en] || [alias.en, []];
        alias.ru = label;
        alias.terms.push(...terms);
    });

    const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);

    const normalize = value => String(value || '')
        .toLocaleLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();

    const currentLanguage = () => ['en', 'et', 'ru'].includes(document.documentElement.lang)
        ? document.documentElement.lang
        : 'et';

    const localized = (value, selected = currentLanguage()) => {
        if (typeof value === 'string') return value;
        if (!Array.isArray(value)) return '';

        return value.find(item => item.language === selected)?.value
            || value.find(item => item.language === 'en')?.value
            || value.find(item => item.language === 'et')?.value
            || value.find(item => item.language === 'ru')?.value
            || '';
    };

    const shortLabel = (label, selected) => {
        const normalized = normalize(label);
        const alias = labelAliases.find(item => item.terms.some(term => normalized === normalize(term)));
        if (alias) return alias[selected];

        return String(label)
            .replace(/\bmaximum\b/gi, 'Max')
            .replace(/\bdigging\b/gi, 'Dig')
            .replace(/\boperating\b/gi, '')
            .replace(/\boverall\b/gi, '')
            .replace(/\brated\b/gi, '')
            .replace(/\bat ground level\b/gi, '')
            .replace(/\s{2,}/g, ' ')
            .trim();
    };

    const technicalSpecs = (product, selected) => (product.technicalInfo || [])
        .flatMap(group => {
            const table = group.table?.find(item => item.language === selected)
                || group.table?.find(item => item.language === 'en')
                || group.table?.find(item => item.language === 'et')
                || group.table?.find(item => item.language === 'ru');

            return table?.value?.rows || [];
        })
        .map(row => ({ label: row.cells?.[0], value: row.cells?.[1] }))
        .filter(spec => spec.label && spec.value && !['-', 'n a', 'none'].includes(normalize(spec.value)));

    const selectSpecs = (product, selected) => {
        const selectedSpecs = [];
        const usedLabels = new Set();

        const add = (label, value) => {
            if (!label || !value || selectedSpecs.length >= 3) return;

            const compactLabel = shortLabel(label, selected);
            const key = normalize(compactLabel);
            const cleanValue = String(value).trim().replace(/\s*@\s*/g, ' / ');

            if (usedLabels.has(key) || cleanValue.length > 22) return;

            usedLabels.add(key);
            selectedSpecs.push({ label: compactLabel, value: cleanValue });
        };

        // Sanity's curated main feature always gets first priority.
        add(localized(product.mainFeature?.label, selected), product.mainFeature?.value);

        const specs = technicalSpecs(product, selected);

        // Prefer meaningful card specs before falling back to short table rows.
        labelAliases.forEach(alias => {
            const match = specs.find(spec => alias.terms.some(term => normalize(spec.label) === normalize(term)));
            if (match) add(match.label, match.value);
        });

        specs.forEach(spec => add(spec.label, spec.value));
        return selectedSpecs;
    };

    const formatPrice = (value, selected) => typeof value === 'number'
        ? new Intl.NumberFormat(selected === 'et' ? 'et-EE' : selected === 'ru' ? 'ru-RU' : 'en-IE', {
            style: 'currency', currency: 'EUR', maximumFractionDigits: 0
        }).format(value)
        : copy[selected].priceOnRequest;

    const createCard = (product, selected) => {
        const text = copy[selected];
        const category = localized(product.category?.name, selected)
            || localized(product.category?.title, selected)
            || (selected === 'et' ? 'Tehnika' : selected === 'ru' ? 'Техника' : 'Equipment');
        const brand = localized(product.brand?.name, selected) || product.brand?.name || '';
        const specs = selectSpecs(product, selected);
        const onSale = product.isOnSale === true;
        const tag = onSale ? text.promotion : product.isBestseller ? text.bestseller : '';
        const shownPrice = onSale && typeof product.salePrice === 'number' ? product.salePrice : product.price;
        const link = `/pages/product-page.html?slug=${encodeURIComponent(product.slug)}`;

        const specsHTML = specs.map(spec => `
            <div class="stat">
                <p class="sta" title="${escapeHTML(spec.label)}">${escapeHTML(spec.label)}:</p>
                <p class="ans" title="${escapeHTML(spec.value)}">${escapeHTML(spec.value)}</p>
            </div>
        `).join('');

        return `
            <a href="${escapeHTML(link)}" class="product${onSale ? ' sale' : ''} card">
                <div class="image-wrap fc">
                    ${tag ? `<span class="sale-tag">${escapeHTML(tag)}</span>` : ''}
                    <img src="${escapeHTML(product.image || '/assets/placeholder-1.png')}" alt="${escapeHTML(product.name)}" loading="lazy" decoding="async">
                </div>
                <div class="content fc">
                    <div class="tagss fr"><span>${escapeHTML(brand)}</span><span>/</span><span>${escapeHTML(category)}</span></div>
                    <div class="product-heading fr jsb">
                        <h3>${escapeHTML(product.name)}</h3>
                        <p class="price${typeof shownPrice === 'number' ? '' : ' on-request'}">${escapeHTML(formatPrice(shownPrice, selected))}</p>
                    </div>
                    ${specsHTML ? `<div class="fr stats-wrap">${specsHTML}</div>` : ''}
                    <div class="card-actions fr g16">
                        <span>${escapeHTML(text.learnMore)}</span>
                        <div class="sep"></div>
                        <span role="link" tabindex="0" data-enquire-url="${escapeHTML(link)}&amp;enquire=1">${escapeHTML(text.enquire)}</span>
                    </div>
                </div>
            </a>
        `;
    };

    // Loading skeleton with the product card's structure (same as the catalogue).
    const skeletonLine = '<span class="sk-line"></span>';
    const skeletonCard = `<div class="product card skeleton" aria-hidden="true"><div class="image-wrap"><span class="sk-image"></span></div><div class="content fc"><span class="sk-line sk-tag"></span><div class="product-heading fr jsb"><span class="sk-line sk-title"></span><span class="sk-line sk-price"></span></div><div class="fr stats-wrap">${`<div class="stat">${skeletonLine}${skeletonLine}</div>`.repeat(3)}</div><div class="card-actions fr g16">${skeletonLine}${skeletonLine}</div></div></div>`;
    const skeletons = count => skeletonCard.repeat(Math.max(1, count));

    let products = [];
    let loadFailed = false;
    let loading = true;

    const render = (reveal = false) => {
        const selected = currentLanguage();
        container.setAttribute('aria-busy', String(loading));
        container.classList.toggle('is-revealing', reveal && !loading);

        if (loading) {
            container.innerHTML = skeletons(4);
        } else if (loadFailed) {
            container.innerHTML = `<p class="products-message">${escapeHTML(copy[selected].error)}</p>`;
        } else if (!products.length) {
            container.innerHTML = `<p class="products-message">${escapeHTML(copy[selected].empty)}</p>`;
        } else {
            container.innerHTML = products.map(product => createCard(product, selected)).join('');
        }

        document.dispatchEvent(new CustomEvent('productsLoaded', { detail: { container } }));
    };

    const load = async () => {
        render();

        try {
            const response = await fetch(endpoint);
            if (!response.ok) throw new Error(`Sanity HTTP ${response.status}`);

            const data = await response.json();
            if (!Array.isArray(data.result)) throw new Error('Invalid Sanity response');

            products = data.result.filter(product => product.slug && product.name);
        } catch (error) {
            loadFailed = true;
            console.error('ETR promotions failed to load:', error);
        }

        loading = false;
        render(true);
    };

    const initializeShop = () => {
        const section = document.querySelector('#shop-all');
        const grid = section?.querySelector('#shop-by');
        if (!section || !grid) return;

        const tabs = [...section.querySelectorAll('.tab[data-category]')];
        const pagination = section.querySelector('#shop-pagination');
        const slider = grid.closest('[data-slider]');
        const filters = window.ETRCatalogueFilters;
        const PAGE_SIZE = 6;
        // Same breakpoint as .no-tablet / .yes-tablet: the slider replaces pagination
        // there and shows the first page only.
        const sliderMedia = window.matchMedia('(max-width: 1080px)');
        let shopProducts = [];
        let activeCategory = tabs.find(tab => tab.classList.contains('active'))?.dataset.category || 'excavators';
        let page = 1;
        let failed = false;
        let shopLoading = true;
        let revealTimer;

        // Tabs use the catalogue's category keys, matched against the Sanity category _id.
        const filteredProducts = () => shopProducts.filter(product => filters.categoryKey(product.category?._id) === activeCategory);

        // reveal: brief skeleton, then fade the cards in (initial load, tab and page changes).
        const renderShop = (resetSlider = false, reveal = false) => {
            const selected = currentLanguage();
            const filtered = filteredProducts();
            const sliding = sliderMedia.matches;
            const totalPages = sliding ? 1 : Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
            page = Math.min(page, totalPages);
            const shown = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
            const html = failed ? `<p class="shop-empty">${escapeHTML(copy[selected].shopError)}</p>`
                : !shown.length ? `<p class="shop-empty">${escapeHTML(copy[selected].shopEmpty)}</p>`
                : shown.map(product => createCard(product, selected)).join('');
            const paint = () => {
                grid.innerHTML = html;
                grid.classList.toggle('is-revealing', reveal);
                grid.removeAttribute('aria-busy');
                if (resetSlider && slider) document.dispatchEvent(new CustomEvent('sliderReset', { detail: { container: slider } }));
                document.dispatchEvent(new CustomEvent('productsLoaded', { detail: { container: grid } }));
            };

            clearTimeout(revealTimer);
            if (shopLoading) {
                grid.innerHTML = skeletons(3);
                grid.setAttribute('aria-busy', 'true');
            } else if (reveal && !grid.querySelector('.skeleton')) {
                grid.innerHTML = skeletons(shown.length);
                grid.setAttribute('aria-busy', 'true');
                revealTimer = setTimeout(paint, 150);
            } else {
                paint();
            }

            window.ETRPagination?.render(pagination, page, shopLoading || failed ? 0 : totalPages, window.ETRPagination.LABELS[selected]);
        };

        tabs.forEach(tab => {
            tab.setAttribute('aria-pressed', String(tab.dataset.category === activeCategory));
            tab.addEventListener('click', () => {
                activeCategory = tab.dataset.category;
                page = 1;
                tabs.forEach(button => {
                    const active = button === tab;
                    button.classList.toggle('active', active);
                    button.setAttribute('aria-pressed', String(active));
                });
                renderShop(true, true);
            });
        });

        pagination?.addEventListener('click', event => {
            const button = event.target.closest('[data-page]');
            if (!button || button.disabled) return;
            const next = Number(button.dataset.page);
            if (!next || next === page) return;
            page = next;
            renderShop(true, true);
            // Bring the top of the grid back into view if it has scrolled out.
            const top = grid.getBoundingClientRect().top;
            if (top < 0) window.scrollTo({ top: top + window.scrollY - 24, behavior: 'smooth' });
        });
        window.ETRPagination?.mobile.addEventListener('change', () => renderShop());
        sliderMedia.addEventListener('change', () => { page = 1; renderShop(true); });
        document.addEventListener('etr:languagechange', () => renderShop(true));

        const allProductsQuery = `*[
            _type == "product" &&
            !(_id in path("drafts.**")) &&
            defined(slug.current)
        ] | order(name asc) ${fields}`;
        const allProductsEndpoint = `https://${PROJECT_ID}.api.sanity.io/v${API_VERSION}/data/query/${DATASET}?query=${encodeURIComponent(allProductsQuery)}`;

        renderShop();
        fetch(allProductsEndpoint)
            .then(response => {
                if (!response.ok) throw new Error(`Sanity HTTP ${response.status}`);
                return response.json();
            })
            .then(data => {
                if (!Array.isArray(data.result)) throw new Error('Invalid Sanity response');
                shopProducts = data.result.filter(product => product.slug && product.name);
            })
            .catch(error => {
                failed = true;
                console.error('ETR shop by category failed to load:', error);
            })
            .finally(() => {
                shopLoading = false;
                renderShop(true, true);
            });
    };

    document.addEventListener('etr:languagechange', () => render());
    initializeShop();
    load();
})();
