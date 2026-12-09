'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {socialMetadata, injectMetadata, createServer} = require('./og-preview.cjs');
const thumbnail = 'https://cdn.sanity.io/images/jqlee81t/production/thumb-1200x630.png';
const firstImage = 'https://cdn.sanity.io/images/jqlee81t/production/first-1200x800.webp';
test('prefer custom thumbnail', () => {
    const {tags} = socialMetadata({name:'Test', thumbnail, firstImage}, 'test');
    assert.match(tags, /og:image" content="[^"]*thumb-/);
    assert.doesNotMatch(tags, /first-1200/);
});
test('fallback to first image when thumbnail absent or invalid', () => {
    for (const value of [null, '', 'not-a-url']) {
        const {tags} = socialMetadata({name:'Test', thumbnail:value, firstImage}, 'test');
        assert.match(tags, /og:image" content="[^"]*first-/);
        assert.match(tags, /fm=jpg/);
    }
});
test('omit image metadata if neither image exists', () => {
    assert.doesNotMatch(socialMetadata({name:'Test'}, 'test').tags, /og:image/);
});
test('escape untrusted CMS strings and preserve HTML body', () => {
    const result = injectMetadata('<head><title>Old</title></head><body>original</body>', {name:'A & "<B>', firstImage}, 'test');
    assert.match(result, /A &amp; &quot;&lt;B&gt;/);
    assert.match(result, /<body>original<\/body>/);
});
test('HTTP response includes crawler-readable OG tags for existing product URL', async () => {
    const server = createServer(async url => {
        assert.equal(url.searchParams.get('$slug'), '"sample"');
        assert.match(url.searchParams.get('query'), /thumbnails\.asset->url/);
        return {ok:true, json:async () => ({result:{name:'Sample', thumbnail, firstImage}})};
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/pages/product-page.html?slug=sample');
        assert.equal(response.status, 200);
        const html = await response.text();
        assert.match(html.split('</head>')[0], /og:image" content="[^"]*thumb-/);
    } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
