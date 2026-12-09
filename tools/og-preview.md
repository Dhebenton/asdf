# Product social previews

Sanity's published product `thumbnails` image takes priority. If empty or unusable, the server uses `images[0]`. If neither is available, no image is advertised. Images are delivered through Sanity's CDN as JPEG for social sharing. Existing product URLs and gallery images remain unchanged.

## Local verification (Node.js 18.2+)

From the repository root:

```powershell
node --test tools/og-preview.test.cjs
node tools/og-preview.cjs
```

Open http://localhost:3021/pages/product-page.html?slug=loncin-xwolf-700l-eps-t3b-talvepakett or inspect its raw response:

```powershell
(Invoke-WebRequest -UseBasicParsing 'http://localhost:3021/pages/product-page.html?slug=loncin-xwolf-700l-eps-t3b-talvepakett').Content | Select-String 'og:image'
```

The previous BrowserSync static server does not run this server-side logic. To retain reload-on-pull, stop the old BrowserSync instance, keep the Node server running, then start:

```powershell
npx --yes browser-sync start --proxy http://127.0.0.1:3021 --files "**/*" --no-notify --port 3020
```

## Future production integration (not applied)

The existing static Nginx site needs an explicitly reviewed server-side routing change before this feature affects public share previews. Run the Node process as a supervised service bound to loopback, and proxy only the existing product HTML endpoint. Confirm the actual production hostname and route configuration first. Example Nginx location:

```nginx
location = /pages/product-page.html {
    proxy_pass http://127.0.0.1:3021;
    proxy_set_header Host $host;
}
```

Keep other static routes on the existing Nginx server. The Node preview is not a replacement for the production web server. Validate real shared URLs and crawler caches before release. No production service, Nginx configuration or Sanity documents have been changed.
