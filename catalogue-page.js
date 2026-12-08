(() => {
    'use strict';

    const grid = document.querySelector('#catalogue-products');
    const drawer = document.querySelector('#catalogue-filter');
    const overlay = document.querySelector('.background-blur');
    if (!grid || !drawer) return;

    const params = new URLSearchParams(location.search);
    const initialCategories = (params.get('categories') || params.get('category') || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
    const initialBrands = (params.get('brands') || params.get('brand') || '').split(',').map(value => value.trim()).filter(Boolean);
    const industry = (params.get('industry') || '').trim().toLowerCase();
    const BATCH = 6;
    const state = {
        products: [], categories: new Set(initialCategories), brands: new Set(initialBrands),
        prices: new Set((params.get('price') || '').split(',').filter(Boolean)), visible: BATCH, loading: true, failed: false
    };

    const words = {
        en: {
            home: 'Home', all: 'All Equipment', categories: 'Categories', brands: 'Brands', industries: 'Industries',
            category: 'Category', brand: 'Brand', price: 'Price', availability: 'Availability', sale: 'On Sale', bestseller: 'Best Seller',
            low: 'Under €25,000', mid: '€25,000–€75,000', high: 'Over €75,000', loading: 'Loading equipment…',
            empty: 'No equipment matches these filters.', error: 'Unable to load equipment.', count: n => `${n} Equipment`,
            loaded: (n, total) => `Loaded ${n} of ${total} equipment`, learn: 'Learn More', enquire: 'Enquire', request: 'Price on request'
        },
        et: {
            home: 'Avaleht', all: 'Kogu tehnika', categories: 'Kategooriad', brands: 'Kaubamärgid', industries: 'Valdkonnad',
            category: 'Kategooria', brand: 'Kaubamärk', price: 'Hind', availability: 'Saadavus', sale: 'Soodushinnaga', bestseller: 'Populaarne',
            low: 'Alla 25 000 €', mid: '25 000–75 000 €', high: 'Üle 75 000 €', loading: 'Laadin tehnikat…',
            empty: 'Ükski masin ei vasta valitud filtritele.', error: 'Tehnika laadimine ebaõnnestus.', count: n => `${n} masinat`,
            loaded: (n, total) => `Laaditud ${n}/${total}`, learn: 'Vaata lähemalt', enquire: 'Küsi pakkumist', request: 'Hind päringul'
        },
        ru: {
            home: 'Главная', all: 'Вся техника', categories: 'Категории', brands: 'Бренды', industries: 'Отрасли',
            category: 'Категория', brand: 'Бренд', price: 'Цена', availability: 'Наличие', sale: 'Акция', bestseller: 'Хит продаж',
            low: 'До 25 000 €', mid: '25 000–75 000 €', high: 'Более 75 000 €', loading: 'Загрузка техники…',
            empty: 'Нет техники, соответствующей выбранным фильтрам.', error: 'Не удалось загрузить технику.', count: n => `${n} ед. техники`,
            loaded: (n, total) => `Показано ${n} из ${total}`, learn: 'Подробнее', enquire: 'Запросить предложение', request: 'Цена по запросу'
        }
    };
    const categoryMap = {
        excavators: ['Excavators', 'Ekskavaatorid', 'Экскаваторы'],
        loaders: ['Loaders', 'Laadurid', 'Погрузчики'],
        compressors: ['Compressors', 'Kompressorid', 'Компрессоры'],
        generators: ['Generators', 'Generaatorid', 'Генераторы'],
        woodworking: ['Woodworking', 'Puidutöö', 'Деревообработка'],
        utvs: ['UTVs', 'UTV-d', 'UTV'],
        atvs: ['ATVs', 'ATV-d', 'ATV'],
        'access-ramps': ['Access Ramps', 'Pealesõidurambid', 'Погрузочные рампы'],
        'protection-mats': ['Protection Mats', 'Kaitsematid', 'Защитные маты'],
        'ground-reinforcement': ['Ground Reinforcement', 'Pinnasetugevdus', 'Укрепление грунта']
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
    const localized = (value, lang = language()) => typeof value === 'string' ? value : Array.isArray(value)
        ? value.find(item => item.language === lang)?.value || value.find(item => item.language === 'en')?.value || value.find(item => item.language === 'et')?.value || value.find(item => item.language === 'ru')?.value || '' : '';
    const categoryIds = {excavators:'cat-ekskavaatorid',loaders:'cat-laadurid',compressors:'cat-kompressorid',generators:'cat-generaatorid',woodworking:'cat-puidutoo',utvs:'cat-utv',atvs:'cat-atv','access-ramps':'cat-pealesoiduteed','protection-mats':'cat-pinnasekaitsematid','ground-reinforcement':'cat-murukarjed','wood-chippers':'cat-wood-chippers'};
    const categoryId = key => categoryIds[key] || key;
    const categoryMatches = (product, key) => ['mini-excavators','compact-loaders'].includes(key) ? product.productSubtype === key : [product.category?._id, product.category?.parent?._id].includes(categoryId(key));
    const categoryName = (key, lang = language()) => {
        const subtypeNames = {'mini-excavators': {en:'Mini excavators',et:'Miniekskavaatorid',ru:'\u041c\u0438\u043d\u0438-\u044d\u043a\u0441\u043a\u0430\u0432\u0430\u0442\u043e\u0440\u044b'}, 'compact-loaders': {en:'Compact loaders',et:'Kompaktlaadurid',ru:'\u041a\u043e\u043c\u043f\u0430\u043a\u0442\u043d\u044b\u0435 \u043f\u043e\u0433\u0440\u0443\u0437\u0447\u0438\u043a\u0438'}};
        if (subtypeNames[key]) return subtypeNames[key][lang];
        const id = categoryId(key);
        const category = state.products.flatMap(p => [p.category, p.category?.parent]).find(c => c?._id === id);
        return localized(category?.name, lang) || categoryMap[key]?.[lang === 'et' ? 1 : lang === 'ru' ? 2 : 0] || key.replace(/^cat-/, '').replaceAll('-', ' ');
    };
    const brandId = value => {
        const brand = state.products.map(p => p.brand).find(b => b?._id === value || normalize(localized(b?.name)) === normalize(value));
        return brand?._id || value;
    };
    const brandName = (value, lang = language()) => localized(state.products.find(p => p.brand?._id === brandId(value))?.brand?.name, lang) || value;
    const productPrice = product => product.isOnSale && typeof product.salePrice === 'number' ? product.salePrice : product.price;
    const priceMatches = (product, band) => {
        const price = productPrice(product);
        return typeof price === 'number' && (band === 'low' ? price < 25000 : band === 'mid' ? price >= 25000 && price <= 75000 : band === 'high' && price > 75000);
    };

    const filtered = () => state.products.filter(product => {
        const categories = !state.categories.size || [...state.categories].some(key => categoryMatches(product, key));
        const brands = !state.brands.size || [...state.brands].some(value => brandId(value) === product.brand?._id);
        const prices = !state.prices.size || [...state.prices].some(value => priceMatches(product, value));
        return categories && brands && prices;
    });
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
        const price = productPrice(product), priceText = typeof price === 'number' ? new Intl.NumberFormat(lang === 'et' ? 'et-EE' : lang === 'ru' ? 'ru-RU' : 'en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).formatToParts(price).map(part => part.type === 'decimal' ? '.' : part.value).join('') : text.request;
        const specHTML = specs(product, lang).map(([label, value]) => `<div class="stat"><p class="sta" title="${escape(label)}">${escape(label)}:</p><p class="ans">${escape(value)}</p></div>`).join('');
        const link = `/pages/product-page.html?slug=${encodeURIComponent(product.slug)}`;
        return `<a href="${link}" class="product${product.isOnSale ? ' sale' : ''} card"><div class="image-wrap fc"><img src="${escape(product.image || '/assets/placeholder-1.png')}" alt="${escape(product.name)}" loading="lazy" decoding="async"></div><div class="content fc"><div class="tagss fr"><span>${escape(brand)}</span><span>/</span><span>${escape(category)}</span></div><div class="product-heading fr jsb"><h3>${escape(product.name)}</h3><p class="price">${escape(priceText)}</p></div>${specHTML ? `<div class="fr stats-wrap">${specHTML}</div>` : ''}<div class="card-actions fr g16"><span>${text.learn}</span><div class="sep"></div><span role="link" tabindex="0" data-enquire-url="${link}&amp;enquire=1">${text.enquire}</span></div></div></a>`;
    };

    const option = (type, value, label, active) => `<button type="button" class="fr fil g10${active ? ' active' : ''}" data-filter="${type}" data-value="${escape(value)}" aria-pressed="${active}"><span class="fr checkbox"><svg viewBox="0 0 7 6" fill="currentColor"><use href="#check"></use></svg></span><span>${escape(label)}</span></button>`;
    const group = (label, type, content, open) => `<div class="filters-wrap fc${open ? '' : ' close'}"><button type="button" class="asd fr jsb" aria-expanded="${open}"><span class="filt-cat">${escape(label)}</span><svg viewBox="0 0 9 9" class="svg" fill="currentColor"><use href="#plus"></use></svg></button><div class="wrap fc as g12"><div class="spacer"></div>${content}</div></div>`;
    const renderFilters = () => {
        const lang = language(), text = words[lang];
        const focused = drawer.contains(document.activeElement) && document.activeElement.matches('[data-filter]') ? [document.activeElement.dataset.filter, document.activeElement.dataset.value] : null;
        const source = state.products;
        const categories = new Map();
        source.forEach(p => [p.category?.parent, p.category].forEach(c => { if (c?._id) categories.set(c._id, c); }));
        const categoryOptions = [...categories.values()].sort((a,b) => (a.order ?? Infinity) - (b.order ?? Infinity) || localized(a.name,lang).localeCompare(localized(b.name,lang))).map(c => option('categories', c._id, localized(c.name,lang), [...state.categories].some(key => categoryId(key) === c._id))).join('') + ['mini-excavators','compact-loaders'].filter(key => source.some(p => p.productSubtype === key)).map(key => option('categories', key, categoryName(key, lang), state.categories.has(key))).join('');
        const brandOptions = new Map(source.filter(p => p.brand?._id).map(p => [p.brand._id, localized(p.brand.name,lang)]));
        const brands = [...brandOptions].sort((a,b) => a[1].localeCompare(b[1])).map(([id,name]) => option('brands', id, name, [...state.brands].some(value => brandId(value) === id))).join('');
        const priceOptions = ['low', 'mid', 'high'].filter(band => source.some(product => priceMatches(product, band))).map(band => option('prices', band, text[band], state.prices.has(band))).join('');
        const expanded = [...drawer.querySelectorAll('.filters-wrap')].map(el => !el.classList.contains('close'));
        drawer.querySelector('.main-wrap').innerHTML = group(text.category, 'categories', categoryOptions, expanded[0] ?? true) + group(text.brand, 'brands', brands, expanded[1] ?? true) + group(text.price, 'prices', priceOptions, expanded[2] ?? false);
        drawer.querySelectorAll('.filters-wrap:not(.close) .wrap').forEach(wrap => wrap.style.maxHeight = `${wrap.scrollHeight}px`);
        if (focused) [...drawer.querySelectorAll('[data-filter]')].find(el => el.dataset.filter === focused[0] && el.dataset.value === focused[1])?.focus({preventScroll: true});
    };
    const selectedSet = type => state[type];
    const activeLabel = (type, value, lang) => type === 'categories' ? categoryName(value, lang) : type === 'prices' ? words[lang][value] : type === 'availability' ? words[lang][value] : brandName(value, lang);
    const render = () => {
        const lang = language(), text = words[lang], results = filtered(), shown = results.slice(0, state.visible);
        grid.innerHTML = state.loading ? `<p class="catalogue-empty">${text.loading}</p>` : state.failed ? `<p class="catalogue-empty">${text.error}</p>` : shown.length ? shown.map(product => card(product, lang)).join('') : `<p class="catalogue-empty">${text.empty}</p>`;
        document.querySelector('.ammount').textContent = text.count(results.length);
        document.querySelector('.load-ammount').textContent = state.loading ? text.loading : text.loaded(Math.min(state.visible, results.length), results.length);
        const loadMore = document.querySelector('#catalogue-load-more'), hasMore = !state.loading && !state.failed && state.visible < results.length;
        loadMore.hidden = !hasMore; loadMore.style.display = hasMore ? '' : 'none';
        const chips = [['categories', state.categories], ['brands', state.brands], ['prices', state.prices]].flatMap(([type, set]) => [...set].map(value => [type, value]));
        document.querySelector('.act-filter-wrap').innerHTML = chips.map(([type, value]) => `<button type="button" class="filter-display fr g10" data-remove="${type}" data-value="${escape(value)}"><svg viewBox="0 0 9 9" fill="currentColor"><use href="#plus"></use></svg>${escape(activeLabel(type, value, lang))}</button>`).join('');
    };
    const industryPresets = {construction:['excavators','loaders','compressors','generators'],agriculture:['loaders','atvs','utvs','access-ramps'],forestry:['wood-chippers','loaders','utvs','generators'],infrastructure:['excavators','compressors','generators','protection-mats'],landscaping:['mini-excavators','compact-loaders','atvs','ground-reinforcement'],transport:['loaders','utvs','access-ramps','protection-mats']};
    const presetActive = () => { const preset = industryPresets[industry]; return preset && preset.every(key => [...state.categories].some(value => categoryId(value) === categoryId(key))); };
    const context = lang => presetActive() && industryNames[lang]?.[industry] ? [words[lang].industries, '/pages/all-industries.html', industryNames[lang][industry]] : state.brands.size === 1 && !state.categories.size && !state.prices.size ? [words[lang].brands, '/pages/all-brands.html', brandName([...state.brands][0], lang)] : state.categories.size === 1 && !state.brands.size && !state.prices.size ? [words[lang].categories, '/pages/categories.html', categoryName([...state.categories][0], lang)] : [null, null, words[lang].all];
    const renderContext = () => {
        const lang = language(), [parent, href, label] = context(lang), target = document.querySelector('.breadcrumbs .content');
        const selected = state.categories.size === 1 ? [...state.categories][0] : '';
        const selectedCategory = state.products.find(product => product.category?._id === categoryId(selected))?.category;
        const categoryParent = parent === words[lang].categories ? selectedCategory?.parent : null;
        const parentCrumb = categoryParent ? `<a href="/pages/all-products.html?category=${encodeURIComponent(categoryParent._id)}">${escape(localized(categoryParent.name, lang))}</a><svg viewBox="0 0 5 8" fill="currentColor"><use href="#chevron-right"></use></svg>` : '';
        target.innerHTML = `<a href="/">${words[lang].home}</a><svg viewBox="0 0 5 8" fill="currentColor"><use href="#chevron-right"></use></svg>${parent ? `<a href="${href}">${parent}</a><svg viewBox="0 0 5 8" fill="currentColor"><use href="#chevron-right"></use></svg>` : ''}${parentCrumb}<a class="active">${escape(label)}</a>`;
        const heading = document.querySelector('.section-heading h1'); delete heading.dataset.i18n; heading.textContent = label; document.title = `${label} | ETR Tehnika`;
    };
    const syncURL = () => {
        const url = new URL(window.location.href);
        ['category', 'categories', 'brand', 'brands', 'price', 'availability'].forEach(key => url.searchParams.delete(key));
        if (presetActive()) url.searchParams.set('industry', industry); else url.searchParams.delete('industry');
        const categories = [...state.categories];
        const brands = [...state.brands];
        if (categories.length === 1) url.searchParams.set('category', categories[0]);
        if (categories.length > 1) url.searchParams.set('categories', categories.join(','));
        if (brands.length === 1) url.searchParams.set('brand', brands[0]);
        if (brands.length > 1) url.searchParams.set('brands', brands.join(','));
        if (state.prices.size) url.searchParams.set('price', [...state.prices].join(','));
        window.history.replaceState({}, '', url);
    };
    const update = () => { state.visible = BATCH; renderContext(); renderFilters(); render(); };
    const toggle = (type, value) => {
        const set = selectedSet(type), found = [...set].find(item => type === 'categories' ? categoryId(item) === categoryId(value) : type === 'brands' ? brandId(item) === brandId(value) : item === value);
        found !== undefined ? set.delete(found) : set.add(value);
        syncURL();
        update();
    };
    const setDrawer = open => { drawer.classList.toggle('active', open); drawer.setAttribute('aria-hidden', String(!open)); overlay?.classList.toggle('active', open); overlay?.classList.toggle('zindex', open); document.body.classList.toggle('filters-open', open); };

    drawer.addEventListener('click', event => {
        const heading = event.target.closest('.asd');
        if (heading) { const section = heading.closest('.filters-wrap'), wrap = section.querySelector('.wrap'), close = !section.classList.contains('close'); if (close) wrap.style.maxHeight = `${wrap.scrollHeight}px`; requestAnimationFrame(() => { section.classList.toggle('close', close); heading.setAttribute('aria-expanded', String(!close)); wrap.style.maxHeight = close ? '0px' : `${wrap.scrollHeight}px`; }); return; }
        const control = event.target.closest('[data-filter]'); if (control) toggle(control.dataset.filter, control.dataset.value);
    });
    document.querySelector('.act-filter-wrap').addEventListener('click', event => { const chip = event.target.closest('[data-remove]'); if (chip) toggle(chip.dataset.remove, chip.dataset.value); });
    document.querySelector('#show-filters').addEventListener('click', () => setDrawer(true));
    drawer.querySelector('.close-bt').addEventListener('click', () => setDrawer(false)); drawer.querySelector('.button').addEventListener('click', () => setDrawer(false)); overlay?.addEventListener('click', () => setDrawer(false));
    document.addEventListener('keydown', event => { if (event.key === 'Escape') setDrawer(false); });
    document.querySelector('#catalogue-load-more').addEventListener('click', () => { state.visible += BATCH; render(); });
    document.addEventListener('etr:languagechange', () => { renderContext(); renderFilters(); render(); });

    renderContext(); renderFilters(); render();
    const fields = `{_id,name,price,salePrice,isOnSale,isBestseller,"slug":slug.current,"image":images[0].asset->url,productSubtype,"brand":brand->{_id,name},"category":category->{_id,name,title,order,"parent":parent->{_id,name,order}},mainFeature,technicalInfo[]{table[]{language,value{rows[]{cells}}}}}`;
    const query = `*[_type=="product"&&!(_id in path("drafts.**"))&&defined(slug.current)]|order(category->order asc,name asc)${fields}`;
    fetch(`https://jqlee81t.api.sanity.io/v2026-10-21/data/query/staging?query=${encodeURIComponent(query)}`)
        .then(response => { if (!response.ok) throw new Error(`Sanity HTTP ${response.status}`); return response.json(); })
        .then(data => { if (!Array.isArray(data.result)) throw new Error('Invalid Sanity response'); state.products = data.result.filter(product => product.slug && product.name); })
        .catch(error => { state.failed = true; console.error('ETR catalogue failed:', error); })
        .finally(() => { state.loading = false; renderContext(); renderFilters(); render(); });
})();
