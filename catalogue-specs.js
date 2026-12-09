// Category-specific specification filters derived from Sanity product data
// (mainFeature + English technicalInfo rows). Read-only: nothing is written back.
//
// Normalisation rules (never fabricate):
//   - labels are matched case-insensitively, ignoring parenthetical notes;
//   - values must contain exactly one quantity of the expected unit family
//     (unit conversions such as cm → mm or hp → kW are allowed);
//   - ranges ("1000–4000 kg"), double values ("137 kN / 148 kN") and
//     unconvertible units (kVA vs kW, t/m²) are skipped;
//   - if two sources disagree for the same product, the value is skipped.
// A filter is only shown when at least 2 products have a value and the data
// yields at least 2 options.
(root => {
    'use strict';

    const LANGS = ['en', 'et', 'ru'];

    // ---------- units ----------
    // family → unit token → factor to canonical unit (first entry)
    const UNITS = {
        mass: [['kg', 1], ['t', 1000], ['tons', 1000], ['ton', 1000], ['tonnes', 1000]],
        tonnes: [['t', 1], ['tons', 1], ['ton', 1], ['tonnes', 1]],
        force: [['kN', 1]],
        power: [['kW', 1], ['hp', 0.7457], ['HP', 0.7457]],
        length: [['mm', 1], ['cm', 10], ['m', 1000]],
        displacement: [['cm³', 1], ['cm3', 1], ['cc', 1], ['ml', 1]],
        volume: [['l', 1], ['L', 1], ['liters', 1], ['litres', 1], ['liter', 1]],
        flow: [['l/min', 1], ['L/min', 1]],
        pressure: [['bar', 1]]
    };
    // Display unit per family, localised.
    const UNIT_LABEL = {
        t: { en: 't', et: 't', ru: 'т' }, kg: { en: 'kg', et: 'kg', ru: 'кг' }, kN: { en: 'kN', et: 'kN', ru: 'кН' },
        kW: { en: 'kW', et: 'kW', ru: 'кВт' }, mm: { en: 'mm', et: 'mm', ru: 'мм' }, 'cm³': { en: 'cm³', et: 'cm³', ru: 'см³' },
        l: { en: 'l', et: 'l', ru: 'л' }, 'l/min': { en: 'l/min', et: 'l/min', ru: 'л/мин' }, bar: { en: 'bar', et: 'bar', ru: 'бар' }
    };

    const escapeRe = text => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const NUMBER = '(\\d{1,3}(?:[ ,]\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?)';
    const toNumber = text => {
        if (/^\d{1,3}(?:[ ,]\d{3})+(?:\.\d+)?$/.test(text)) return Number(text.replace(/[ ,]/g, ''));
        return Number(text.replace(',', '.'));
    };

    // Exactly one quantity of the family, or null.
    const parseQuantity = (raw, family) => {
        const text = String(raw || '').replace(/ /g, ' ').trim();
        if (!text) return null;
        if (new RegExp(`\\d\\s*[–—-]\\s*\\d`).test(text.replace(/\d-(stroke|cylinder|phase)/gi, ''))) return null; // ranges
        const units = UNITS[family];
        const found = [];
        units.forEach(([unit, factor]) => {
            // unit must not continue into another unit (e.g. "t/m²", "l/min" when looking for "l")
            const re = new RegExp(`${NUMBER}\\s*${escapeRe(unit)}(?![\\p{L}\\d/²³])`, 'gu');
            for (const match of text.matchAll(re)) found.push({ value: toNumber(match[1]) * factor, primary: factor === 1 && unit === units[0][0], index: match.index });
        });
        if (!found.length) return null;
        // Prefer the family's canonical unit when both appear ("14.6 kW (16 hp)").
        const primary = found.filter(item => item.primary);
        const pool = primary.length ? primary : found;
        const distinct = [...new Set(pool.map(item => Math.round(item.value * 1000) / 1000))];
        return distinct.length === 1 && Number.isFinite(distinct[0]) && distinct[0] > 0 ? distinct[0] : null;
    };

    // "1280 x 906 x 35 mm" → "1280 × 906 × 35 mm"
    const parseDimensions = raw => {
        const match = String(raw || '').match(/^\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*mm\s*$/i);
        return match ? `${match[1]} × ${match[2]} × ${match[3]} mm` : null;
    };

    // ---------- spec definitions ----------
    // labels: matched against normalised English labels. sources: 'table', 'feature' or both.
    // display: unit to show (canonical value is divided by `scale`).
    const SPECS = {
        operatingWeight: { family: 'mass', display: 't', scale: 1000, labels: ['operating weight'], name: { en: 'Operating weight', et: 'Töökaal', ru: 'Рабочий вес' } },
        diggingForce: { family: 'force', display: 'kN', labels: ['bucket digging force'], name: { en: 'Digging force', et: 'Kaevejõud', ru: 'Усилие копания' } },
        enginePower: { family: 'power', display: 'kW', labels: ['engine power', 'power', 'maximum power', 'rated power'], name: { en: 'Engine power', et: 'Mootori võimsus', ru: 'Мощность двигателя' } },
        liftingCapacity: { family: 'mass', display: 'kg', labels: ['lifting capacity'], name: { en: 'Lifting capacity', et: 'Tõstevõime', ru: 'Грузоподъёмность' } },
        liftingHeight: { family: 'length', display: 'mm', labels: ['lifting height'], name: { en: 'Lifting height', et: 'Tõstekõrgus', ru: 'Высота подъёма' } },
        splittingForce: { family: 'tonnes', display: 't', labels: ['splitting force'], name: { en: 'Splitting force', et: 'Lõhkumisjõud', ru: 'Усилие раскола' } },
        logDiameter: { family: 'length', display: 'mm', labels: ['log diameter', 'max. log diameter', 'max log diameter', 'maximum log diameter'], name: { en: 'Log diameter', et: 'Palgi läbimõõt', ru: 'Диаметр бревна' } },
        displacement: { family: 'displacement', display: 'cm³', labels: ['displacement', 'engine displacement'], featureLabels: ['engine'], name: { en: 'Engine displacement', et: 'Mootori töömaht', ru: 'Объём двигателя' } },
        powerOutput: { family: 'power', display: 'kW', labels: [], featureLabels: ['power output'], name: { en: 'Power output', et: 'Väljundvõimsus', ru: 'Выходная мощность' } },
        voltage: { type: 'text', labels: ['ac output voltage', 'voltage'], parse: raw => { const dual = /^\s*(\d{3})\s*V?\s*\/\s*(\d{3})\s*V\b/i.exec(raw), single = /^\s*(\d{3})\s*V\b/i.exec(raw); return dual ? `${dual[1]}/${dual[2]} V` : single ? `${single[1]} V` : null; }, name: { en: 'Voltage', et: 'Pinge', ru: 'Напряжение' } },
        fuelType: { type: 'text', labels: ['fuel', 'fuel type'], parse: raw => (/^\s*diesel\b/i.test(raw) ? 'diesel' : /^\s*(petrol|gasoline)\b/i.test(raw) ? 'petrol' : null), values: { diesel: { en: 'Diesel', et: 'Diisel', ru: 'Дизель' }, petrol: { en: 'Petrol', et: 'Bensiin', ru: 'Бензин' } }, name: { en: 'Fuel type', et: 'Kütuse tüüp', ru: 'Тип топлива' } },
        maxPressure: { family: 'pressure', display: 'bar', labels: ['maximum pressure', 'maximum working pressure', 'maximum operating pressure', 'air pressure'], name: { en: 'Maximum pressure', et: 'Maksimaalne rõhk', ru: 'Максимальное давление' } },
        airDelivery: { family: 'flow', display: 'l/min', labels: ['air delivery', 'air supply', 'airflow'], featureLabels: ['air output'], name: { en: 'Air delivery', et: 'Õhu tootlikkus', ru: 'Производительность' } },
        tankCapacity: { family: 'volume', display: 'l', labels: ['tank capacity', 'air tank capacity', 'receiver volume', 'receiver capacity'], name: { en: 'Tank capacity', et: 'Paagi maht', ru: 'Объём ресивера' } },
        dimensions: { type: 'text', labels: ['size', 'dimensions'], parse: parseDimensions, name: { en: 'Dimensions', et: 'Mõõtmed', ru: 'Размеры' } },
        loadCapacity: { family: 'mass', display: 't', scale: 1000, labels: ['load capacity'], name: { en: 'Load capacity', et: 'Kandevõime', ru: 'Грузоподъёмность' } },
        length: { family: 'length', display: 'mm', labels: ['length'], name: { en: 'Length', et: 'Pikkus', ru: 'Длина' } }
    };
    // featureLabels defaults to labels (mainFeature uses the same wording).
    Object.values(SPECS).forEach(spec => { spec.featureLabels = [...new Set([...(spec.featureLabels || []), ...spec.labels])]; });

    // Category _id → spec keys (order = display order). Wood "machine type" and mat
    // dimensions have no structured source data, so they are not defined.
    const CATEGORY_SPECS = {
        'cat-ekskavaatorid': ['operatingWeight', 'diggingForce', 'enginePower'],
        'cat-laadurid': ['liftingCapacity', 'liftingHeight', 'enginePower'],
        'cat-puidutoo': ['splittingForce', 'logDiameter'],
        'cat-atv': ['displacement', 'enginePower'],
        'cat-utv': ['displacement', 'enginePower'],
        'cat-generaatorid': ['powerOutput', 'voltage', 'fuelType'],
        'cat-kompressorid': ['maxPressure', 'airDelivery', 'tankCapacity'],
        'cat-murukarjed': ['dimensions', 'loadCapacity'],
        'cat-pinnasekaitsematid': ['dimensions', 'loadCapacity'],
        'cat-pealesoiduteed': ['loadCapacity', 'length']
    };

    // ---------- extraction ----------
    const normLabel = label => String(label || '').replace(/\([^)]*\)/g, '').replace(/[:–]+\s*$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
    const english = list => (list || []).find(item => item.language === 'en')?.value;
    const rowsOf = product => (product.technicalInfo || []).flatMap(group => (group.table || []).find(table => table.language === 'en')?.value?.rows || []);

    const parseValue = (spec, raw, label) => {
        if (spec.type === 'text') return spec.parse(String(raw || ''));
        let text = String(raw || '');
        // bare number with the unit in the label, e.g. "Displacement (cm³)": "1267"
        const unitInLabel = /\(([^)]+)\)/.exec(label || '')?.[1];
        if (/^\s*[\d\s.,]+\s*$/.test(text) && unitInLabel) text = `${text.trim()} ${unitInLabel}`;
        return parseQuantity(text, spec.family);
    };

    const cache = new WeakMap();
    // { specKey: value } for a product; values are canonical numbers or text ids.
    const extract = product => {
        if (cache.has(product)) return cache.get(product);
        const keys = CATEGORY_SPECS[product.category?._id] || [];
        const result = {};
        keys.forEach(key => {
            const spec = SPECS[key], values = [];
            const featureLabel = normLabel(english(product.mainFeature?.label));
            if (featureLabel && spec.featureLabels.includes(featureLabel)) values.push(parseValue(spec, product.mainFeature.value, english(product.mainFeature.label)));
            rowsOf(product).forEach(row => { if (spec.labels.includes(normLabel(row.cells?.[0]))) values.push(parseValue(spec, row.cells?.[1], row.cells?.[0])); });
            const valid = values.filter(value => value !== null && value !== undefined);
            if (!valid.length) return;
            // all sources must agree (numbers within 1.5%), otherwise skip as conflicting
            const first = valid[0];
            const agree = valid.every(value => (typeof first === 'number' ? Math.abs(value - first) <= Math.abs(first) * 0.015 : value === first));
            if (agree) result[key] = first;
        });
        cache.set(product, result);
        return result;
    };

    // ---------- options ----------
    const roundNice = value => {
        if (value <= 0) return value;
        const power = 10 ** Math.floor(Math.log10(value));
        const candidates = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].map(step => step * power);
        return candidates.reduce((best, step) => (Math.abs(step - value) < Math.abs(best - value) ? step : best));
    };

    const format = (spec, value, lang) => {
        const shown = value / (spec.scale || 1);
        const number = new Intl.NumberFormat(lang === 'et' ? 'et-EE' : lang === 'ru' ? 'ru-RU' : 'en-IE', { maximumFractionDigits: 1 }).format(shown);
        return `${number} ${UNIT_LABEL[spec.display]?.[lang] || spec.display}`;
    };
    const BAND_WORDS = { under: { en: 'Under', et: 'Alla', ru: 'До' }, over: { en: 'Over', et: 'Üle', ru: 'Более' } };

    // Options for one spec across a product set: distinct values when few, otherwise bands.
    const buildOptions = (key, products) => {
        const spec = SPECS[key];
        const values = products.map(product => extract(product)[key]).filter(value => value !== undefined);
        if (values.length < 2) return [];
        const distinct = [...new Set(values)].sort((a, b) => (typeof a === 'number' ? a - b : String(a).localeCompare(String(b))));
        if (distinct.length < 2) return [];
        if (spec.type === 'text' || distinct.length <= 6) return distinct.map(value => ({ id: `v${value}`, test: item => item === value, value }));
        // up to 3 bands split at "nice" boundaries near the terciles
        const sorted = [...values].sort((a, b) => a - b);
        const cuts = [...new Set([sorted[Math.floor(sorted.length / 3)], sorted[Math.floor(sorted.length * 2 / 3)]].map(roundNice))]
            .filter(cut => cut > sorted[0] && cut <= sorted[sorted.length - 1]);
        if (!cuts.length) return distinct.slice(0, 6).map(value => ({ id: `v${value}`, test: item => item === value, value }));
        const bounds = [-Infinity, ...cuts, Infinity];
        return bounds.slice(0, -1).map((low, index) => {
            const high = bounds[index + 1];
            return { id: `${Number.isFinite(low) ? low : ''}-${Number.isFinite(high) ? high : ''}`, test: item => item >= low && item < high, low, high };
        }).filter(option => values.some(option.test));
    };

    const optionLabel = (key, option, lang) => {
        const spec = SPECS[key];
        if (option.value !== undefined) return spec.type === 'text' ? (spec.values?.[option.value]?.[lang] || String(option.value)) : format(spec, option.value, lang);
        if (!Number.isFinite(option.low)) return `${BAND_WORDS.under[lang]} ${format(spec, option.high, lang)}`;
        if (!Number.isFinite(option.high)) return `${BAND_WORDS.over[lang]} ${format(spec, option.low, lang)}`;
        return `${format(spec, option.low, lang).replace(/\s\S+$/, '')}–${format(spec, option.high, lang)}`;
    };

    // Options are derived once per category from all its products, so they stay stable while filtering.
    const optionCache = new Map();
    const categoryOptions = (categoryId, allProducts) => {
        const cacheKey = `${categoryId}:${allProducts.length}`;
        if (optionCache.has(cacheKey)) return optionCache.get(cacheKey);
        const inCategory = allProducts.filter(product => product.category?._id === categoryId);
        const result = (CATEGORY_SPECS[categoryId] || []).map(key => ({ key, options: buildOptions(key, inCategory) })).filter(group => group.options.length >= 2);
        optionCache.set(cacheKey, result);
        return result;
    };

    // ---------- public API ----------
    const api = {
        SPECS, CATEGORY_SPECS, parseQuantity, parseDimensions, extract,
        name: (key, lang) => SPECS[key]?.name[lang] || SPECS[key]?.name.en || key,
        // [{ key, options: [{ id, label, count }] }] for the single selected category.
        facets(products, categoryId, selected, lang, baseMatch) {
            return categoryOptions(categoryId, products).map(({ key, options }) => {
                const pool = products.filter(product => baseMatch(product, `spec:${key}`));
                return {
                    key,
                    options: options.map(option => ({ id: option.id, label: optionLabel(key, option, lang), count: pool.filter(product => { const value = extract(product)[key]; return value !== undefined && option.test(value); }).length }))
                        .filter(option => option.count || selected.get(key)?.has(option.id))
                };
            }).filter(group => group.options.length);
        },
        // Selected spec options (Map key → Set ids) match when each spec has at least one matching option.
        matches(product, categoryId, selected, allProducts, skip) {
            if (!selected.size) return true;
            const groups = categoryOptions(categoryId, allProducts);
            return [...selected].every(([key, ids]) => {
                if (skip === `spec:${key}` || !ids.size) return true;
                const value = extract(product)[key], options = groups.find(group => group.key === key)?.options || [];
                return value !== undefined && options.some(option => ids.has(option.id) && option.test(value));
            });
        },
        optionLabel(key, id, categoryId, allProducts, lang) {
            const option = categoryOptions(categoryId, allProducts).find(group => group.key === key)?.options.find(item => item.id === id);
            return option ? optionLabel(key, option, lang) : id;
        },
        isValid(key, id, categoryId, allProducts) {
            return !!categoryOptions(categoryId, allProducts).find(group => group.key === key)?.options.some(option => option.id === id);
        },
        LANGS
    };

    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.ETRCatalogueSpecs = api;
})(typeof self !== 'undefined' ? self : this);
