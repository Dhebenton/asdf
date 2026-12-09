'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const PRODUCT_PAGE = '/pages/product-page.html';
const SANITY_API = 'https://jqlee81t.api.sanity.io/v2026-10-21/data/query/production';
const SITE_ORIGIN = 'https://etrtehnika.ee';
const QUERY = '*[_type == "product" && slug.current == $slug && !(_id in path("drafts.**"))][0]{name,shortDescription,"thumbnail":thumbnails.asset->url,"firstImage":images[0].asset->url}';

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

function imageURL(value) {
    try {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.hostname !== 'cdn.sanity.io') return '';
        url.searchParams.set('w', '1200');
        url.searchParams.set('fit', 'max');
        url.searchParams.set('fm', 'jpg');
        return url.href;
    } catch { return ''; }
}

function socialMetadata(product, slug) {
    const title = product.name + ' | ETR Tehnika';
    const descriptions = product.shortDescription;
    const description = (typeof descriptions === 'string' ? descriptions :
        descriptions?.find?.(item => item.language === 'et' && item.value)?.value ||
        descriptions?.find?.(item => item.language === 'en' && item.value)?.value ||
        descriptions?.find?.(item => item.value)?.value) || 'ETR Tehnika';
    const image = imageURL(product.thumbnail) || imageURL(product.firstImage);
    const canonical = new URL(PRODUCT_PAGE, SITE_ORIGIN);
    canonical.searchParams.set('slug', slug);
    const properties = {
        'og:type': 'website', 'og:site_name': 'ETR Tehnika',
        'og:title': title, 'og:description': description, 'og:url': canonical.href,
        ...(image ? {'og:image': image, 'og:image:alt': product.name} : {})
    };
    const twitter = {
        'twitter:card': image ? 'summary_large_image' : 'summary',
        'twitter:title': title, 'twitter:description': description,
        ...(image ? {'twitter:image': image} : {})
    };
    const tags = [
        ...Object.entries(properties).map(([key,value]) => '<meta property="' + key + '" content="' + escapeHTML(value) + '">'),
        ...Object.entries(twitter).map(([key,value]) => '<meta name="' + key + '" content="' + escapeHTML(value) + '">'),
        '<link rel="canonical" href="' + escapeHTML(canonical.href) + '">'
    ];
    return {title, description, tags: tags.join('\n          ')};
}

function injectMetadata(html, product, slug) {
    if (!product?.name || !slug) return html;
    const {title, description, tags} = socialMetadata(product, slug);
    return html.replace(/<title>[\s\S]*?<\/title>/i, () => '<title>' + escapeHTML(title) + '</title>')
        .replace(/<meta name="description" content="[^"]*">/i, () => '<meta name="description" content="' + escapeHTML(description) + '">')
        .replace(/<\/head>/i, () => '     ' + tags + '\n     </head>');
}

async function getProduct(slug, fetcher = fetch) {
    const url = new URL(SANITY_API);
    url.searchParams.set('query', QUERY);
    url.searchParams.set('$slug', JSON.stringify(slug));
    url.searchParams.set('perspective', 'published');
    const response = await fetcher(url, {signal: AbortSignal.timeout(5000)});
    if (!response.ok) throw new Error('Sanity HTTP ' + response.status);
    const body = await response.json();
    if (body.error) throw new Error('Sanity query failed');
    return body.result;
}

const MIME = {
    '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
    '.js':'text/javascript; charset=utf-8', '.json':'application/json',
    '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg',
    '.jpeg':'image/jpeg', '.webp':'image/webp', '.avif':'image/avif',
    '.gif':'image/gif', '.ico':'image/x-icon', '.woff':'font/woff',
    '.woff2':'font/woff2', '.pdf':'application/pdf', '.mp4':'video/mp4'
};

function createServer(fetcher = fetch) {
    return http.createServer(async (req, res) => {
        if (!['GET','HEAD'].includes(req.method)) {
            res.writeHead(405, {Allow:'GET, HEAD'}); return res.end();
        }
        try {
            const url = new URL(req.url, 'http://localhost');
            const pathname = decodeURIComponent(url.pathname);
            const equipment = /^\/equipment\/([^/]+)\/?$/.exec(pathname);
            const isProduct = pathname === PRODUCT_PAGE || Boolean(equipment);
            const filePath = isProduct ? PRODUCT_PAGE : pathname === '/' ? '/index.html' : pathname;
            const relative = filePath.replace(/^\/+/, '');
            const parts = relative.split('/');
            const file = path.resolve(ROOT, relative);
            const ext = path.extname(file).toLowerCase();
            if (!file.startsWith(ROOT + path.sep) || parts.some(p => p.startsWith('.')) ||
                ['tools','reports','old'].includes(parts[0]) || !MIME[ext]) {
                res.writeHead(404); return res.end();
            }
            let body = await fs.readFile(file);
            if (isProduct) {
                const slug = (url.searchParams.get('slug') || url.searchParams.get('product') || equipment?.[1] || '').trim();
                if (slug && slug.length <= 250) {
                    try {
                        body = Buffer.from(injectMetadata(body.toString('utf8'), await getProduct(slug, fetcher), slug));
                    } catch (error) {
                        console.warn('Product metadata unavailable:', error.message);
                        // Preserve the existing client-rendered product page on upstream failure.
                    }
                }
            }
            res.writeHead(200, {'Content-Type': MIME[ext], 'Cache-Control':'no-store', 'Content-Length':body.length});
            res.end(req.method === 'HEAD' ? undefined : body);
        } catch (error) {
            res.writeHead(error.code === 'ENOENT' ? 404 : 400);
            res.end();
        }
    });
}

if (require.main === module) {
    const port = Number(process.env.PORT || 3021);
    createServer().listen(port, '127.0.0.1', () => console.log('ETR OG preview: http://localhost:' + port));
}
module.exports = {createServer, getProduct, socialMetadata, injectMetadata};
