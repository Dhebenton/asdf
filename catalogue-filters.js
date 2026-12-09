/*
 * ETR catalogue filtering core.
 *
 * Filters by stable Sanity document IDs (category._id, brand._id), never by
 * translated names or keywords, so results are identical in every language.
 * Pure functions only: no DOM, no fetch. Used by catalogue-page.js in the
 * browser and by tools/catalogue-filters.test.cjs in Node.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.ETRCatalogueFilters = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Public URL key for each Sanity category. Keep these stable: they are used in
    // links across the site and in shared URLs. A category not listed here gets
    // its _id without the "cat-" prefix as its key, so new Sanity categories work
    // without a code change.
    const CATEGORY_KEYS = Object.freeze({
        'cat-ekskavaatorid': 'excavators',
        'cat-laadurid': 'loaders',
        'cat-puidutoo': 'woodworking',
        'cat-pealesoiduteed': 'access-ramps',
        'cat-pinnasekaitsematid': 'protection-mats',
        'cat-generaatorid': 'generators',
        'cat-murukarjed': 'ground-reinforcement',
        'cat-atv': 'atvs',
        'cat-utv': 'utvs',
        'cat-kompressorid': 'compressors',
        'cat-buldooserid': 'bulldozers',
        'cat-kahveltostukid': 'forklifts',
        'cat-tihendajad': 'compactors',
        'cat-teehoovlid': 'motor-graders'
    });

    // Old URL values that should still resolve.
    const CATEGORY_ALIASES = Object.freeze({
        'wood-chippers': 'cat-puidutoo',
        'wood-processing': 'cat-puidutoo',
        'grass-pavers': 'cat-murukarjed',
        'loading-ramps': 'cat-pealesoiduteed'
    });

    // Old brand names in links → Sanity brand _id.
    const BRAND_ALIASES = Object.freeze({
        geoworks: 'brand-terra-grid',
        'terra-grid': 'brand-terra-grid'
    });

    const PRICE_BANDS = Object.freeze(['low', 'mid', 'high']);

    const normalize = value => String(value ?? '')
        .normalize('NFKD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');

    const localized = (value, lang) => {
        if (typeof value === 'string') return value;
        if (!Array.isArray(value)) return '';
        for (const code of [lang, 'en', 'et', 'ru']) {
            const hit = value.find(item => item?.language === code && item.value);
            if (hit) return hit.value;
        }
        return '';
    };

    const categoryKey = id => CATEGORY_KEYS[id] || String(id || '').replace(/^cat-/, '');

    const resolveCategory = (value, categories) => {
        const wanted = normalize(value);
        if (!wanted) return null;
        if (CATEGORY_ALIASES[wanted]) return CATEGORY_ALIASES[wanted];
        const hit = categories.find(category =>
            normalize(categoryKey(category._id)) === wanted ||
            normalize(category._id) === wanted ||
            (category.slug && normalize(category.slug) === wanted));
        return hit ? hit._id : null;
    };

    const resolveBrand = (value, brands) => {
        const wanted = normalize(value);
        if (!wanted) return null;
        if (BRAND_ALIASES[wanted]) return BRAND_ALIASES[wanted];
        const hit = brands.find(brand => normalize(brand.name) === wanted || normalize(brand._id) === wanted);
        return hit ? hit._id : null;
    };

    const list = value => String(value || '').split(',').map(item => item.trim()).filter(Boolean);

    // URL search string → filter state. Unknown values are reported, not kept,
    // so a bad link shows the unfiltered catalogue instead of zero results.
    const parseState = (search, catalog) => {
        const params = new URLSearchParams(search);
        const state = { categories: new Set(), brands: new Set(), prices: new Set(), unknown: [] };
        [...list(params.get('categories')), ...list(params.get('category'))].forEach(value => {
            const id = resolveCategory(value, catalog.categories);
            id ? state.categories.add(id) : state.unknown.push(['category', value]);
        });
        [...list(params.get('brands')), ...list(params.get('brand'))].forEach(value => {
            const id = resolveBrand(value, catalog.brands);
            id ? state.brands.add(id) : state.unknown.push(['brand', value]);
        });
        list(params.get('price')).forEach(value => {
            PRICE_BANDS.includes(value) ? state.prices.add(value) : state.unknown.push(['price', value]);
        });
        return state;
    };

    // Filter state → URL search string. Other parameters (e.g. industry) are kept.
    const toSearch = (state, catalog, search = '') => {
        const params = new URLSearchParams(search);
        ['category', 'categories', 'brand', 'brands', 'price'].forEach(key => params.delete(key));
        const categories = [...state.categories].map(categoryKey);
        const brands = [...state.brands].map(id => catalog.brands.find(brand => brand._id === id)?.name || id);
        if (categories.length) params.set(categories.length === 1 ? 'category' : 'categories', categories.join(','));
        if (brands.length) params.set(brands.length === 1 ? 'brand' : 'brands', brands.join(','));
        if (state.prices.size) params.set('price', PRICE_BANDS.filter(band => state.prices.has(band)).join(','));
        const text = params.toString();
        return text ? `?${text}` : '';
    };

    const effectivePrice = product =>
        product.isOnSale && typeof product.salePrice === 'number' ? product.salePrice : product.price;

    const priceBand = product => {
        const price = effectivePrice(product);
        if (typeof price !== 'number') return null;
        return price < 25000 ? 'low' : price <= 75000 ? 'mid' : 'high';
    };

    // state.specMatch (optional) adds category-specific spec filters; see catalogue-specs.js.
    const matches = (product, state, skip) =>
        (skip === 'categories' || !state.categories.size || state.categories.has(product.category?._id)) &&
        (skip === 'brands' || !state.brands.size || state.brands.has(product.brand?._id)) &&
        (skip === 'prices' || !state.prices.size || state.prices.has(priceBand(product))) &&
        (!state.specMatch || state.specMatch(product, skip));

    const filterProducts = (products, state) => products.filter(product => matches(product, state));

    // Options for each filter group, with counts. Each group is counted against
    // the other active groups only, so an option never leads to zero results.
    // Selected options always stay visible so they can be unticked.
    const facetOptions = (products, catalog, state, lang) => {
        const count = (skip, keyOf) => {
            const counts = new Map();
            products.filter(product => matches(product, state, skip)).forEach(product => {
                const key = keyOf(product);
                if (key) counts.set(key, (counts.get(key) || 0) + 1);
            });
            return counts;
        };
        const categoryCounts = count('categories', product => product.category?._id);
        const brandCounts = count('brands', product => product.brand?._id);
        const priceCounts = count('prices', priceBand);
        return {
            categories: catalog.categories
                .filter(category => categoryCounts.has(category._id) || state.categories.has(category._id))
                .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
                .map(category => ({ id: category._id, label: localized(category.name, lang) || localized(category.title, lang) || categoryKey(category._id), count: categoryCounts.get(category._id) || 0 })),
            brands: catalog.brands
                .filter(brand => brandCounts.has(brand._id) || state.brands.has(brand._id))
                .sort((a, b) => String(a.name).localeCompare(String(b.name)))
                .map(brand => ({ id: brand._id, label: brand.name, count: brandCounts.get(brand._id) || 0 })),
            prices: PRICE_BANDS
                .filter(band => priceCounts.has(band) || state.prices.has(band))
                .map(band => ({ id: band, count: priceCounts.get(band) || 0 }))
        };
    };

    return { CATEGORY_KEYS, CATEGORY_ALIASES, BRAND_ALIASES, PRICE_BANDS, normalize, localized, categoryKey, resolveCategory, resolveBrand, parseState, toSearch, effectivePrice, priceBand, matches, filterProducts, facetOptions };
});
