// Regression tests for catalogue filtering. Run: node tools/catalogue-filters.test.cjs
// Uses a snapshot of live Sanity data (tools/fixtures/catalogue-snapshot.json)
// and checks every filter link found in the site's HTML/JS.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const F = require('../catalogue-filters.js');

const root = path.join(__dirname, '..');
const snap = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/catalogue-snapshot.json'), 'utf8'));
const catalog = { categories: snap.categories, brands: snap.brands };
const P = snap.products;
const run = search => F.filterProducts(P, F.parseState(search, catalog));
const count = search => run(search).length;
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

test('every product has a category and brand that exist', () => {
    const cats = new Set(catalog.categories.map(c => c._id)), brands = new Set(catalog.brands.map(b => b._id));
    P.forEach(p => { assert.ok(cats.has(p.category._id), p.slug); assert.ok(brands.has(p.brand._id), p.slug); });
});

test('each category key returns exactly the products in that category', () => {
    const expected = { excavators: 12, loaders: 17, woodworking: 28, 'access-ramps': 1, 'protection-mats': 6, generators: 9, 'ground-reinforcement': 6, atvs: 11, utvs: 1, compressors: 7, bulldozers: 2, forklifts: 1, compactors: 5, 'motor-graders': 1 };
    Object.entries(expected).forEach(([key, n]) => assert.equal(count(`?category=${key}`), n, key));
    assert.equal(Object.values(expected).reduce((a, b) => a + b), P.length, 'categories cover every product');
});

test('results do not depend on language', () => {
    ['en', 'et', 'ru'].forEach(lang => {
        const facets = F.facetOptions(P, catalog, F.parseState('', catalog), lang);
        assert.equal(facets.categories.reduce((a, c) => a + c.count, 0), P.length, lang);
    });
});

test('brands resolve by name, case-insensitively, and by old aliases', () => {
    assert.equal(count('?brand=Shantui'), 21);
    assert.equal(count('?brand=shantui'), 21);
    assert.equal(count('?brand=Bert%C5%BE'), 1);
    assert.equal(count('?brand=Danrec'), 6);
    assert.equal(count('?brand=Geoworks'), 6, 'legacy Geoworks links show the Terra-Grid range');
});

test('unknown values are ignored instead of emptying the catalogue', () => {
    const state = F.parseState('?category=mini-excavators&brand=Nope', catalog);
    assert.equal(state.categories.size, 0);
    assert.equal(state.brands.size, 0);
    assert.equal(state.unknown.length, 2);
    assert.equal(F.filterProducts(P, state).length, P.length);
});

test('multi-select is OR within a group and AND across groups', () => {
    assert.equal(count('?categories=excavators,loaders'), 29);
    assert.equal(count('?categories=excavators,loaders&brand=Shantui'), 12);
    assert.equal(count('?category=loaders&brands=Heracles,Castloaders'), 16);
    assert.equal(count('?category=excavators&price=high'), 4);
});

test('sale price is used only when the product is on sale', () => {
    const loncin = P.find(p => p.slug === 'loncin-xwolf-550l-eps');
    assert.equal(F.effectivePrice(loncin), 5490);
    assert.equal(F.effectivePrice({ ...loncin, isOnSale: true }), 5000);
});

test('URL round-trips and keeps unrelated params', () => {
    const search = '?industry=construction&categories=excavators,loaders&brand=Shantui&price=mid,low';
    const state = F.parseState(search, catalog);
    const out = F.toSearch(state, catalog, search);
    assert.equal(out, '?industry=construction&categories=excavators%2Cloaders&brand=Shantui&price=low%2Cmid');
    const again = F.parseState(out, catalog);
    assert.deepEqual([...again.categories], [...state.categories]);
    assert.deepEqual([...again.brands], [...state.brands]);
    assert.equal(F.toSearch({ categories: new Set(), brands: new Set(), prices: new Set() }, catalog, '?category=loaders'), '');
});

test('facets never offer an option that leads to zero results', () => {
    const state = F.parseState('?brand=Shantui', catalog);
    const facets = F.facetOptions(P, catalog, state, 'en');
    assert.deepEqual(facets.categories.map(c => c.id), ['cat-ekskavaatorid', 'cat-laadurid', 'cat-buldooserid', 'cat-kahveltostukid', 'cat-tihendajad', 'cat-teehoovlid']);
    assert.ok(facets.brands.length > 1, 'other brands stay selectable');
    facets.categories.forEach(c => assert.ok(c.count > 0));
    assert.ok(!F.facetOptions(P, catalog, F.parseState('', catalog), 'en').brands.some(b => b.label === 'test'), 'empty brands hidden');
});

test('every filter link on the site resolves and returns products', () => {
    const files = [];
    const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(e => {
        if (['old', 'node_modules', '.git', 'tools', 'reports'].includes(e.name)) return;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full); else if (/\.(html|js)$/.test(e.name)) files.push(full);
    });
    walk(root);
    const links = new Set();
    files.forEach(file => (fs.readFileSync(file, 'utf8').match(/all-products\.html\?[^"'`\s>]+/g) || [])
        .filter(link => !link.includes('${')).forEach(link => links.add(link.replace(/&amp;/g, '&'))));
    assert.ok(links.size > 10, 'found links');
    links.forEach(link => {
        const search = link.slice(link.indexOf('?'));
        const state = F.parseState(search, catalog);
        assert.deepEqual(state.unknown, [], `${link} has unknown values`);
        assert.ok(F.filterProducts(P, state).length > 0, `${link} returns nothing`);
    });
});

test('product page category links use the same keys', () => {
    const src = fs.readFileSync(path.join(root, 'product-page-cms.js'), 'utf8');
    const block = src.match(/CATEGORY_FILTERS = Object\.freeze\(\{([\s\S]*?)\}\)/)[1];
    [...block.matchAll(/'([^']+)':\s*'([^']+)'/g)].forEach(([, id, key]) => assert.equal(F.categoryKey(id), key, id));
});

console.log(`\n${passed} passed`);
