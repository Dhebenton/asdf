const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pages = ['index.html', ...fs.readdirSync(path.join(root, 'pages'))
    .filter(name => name.endsWith('.html')).map(name => `pages/${name}`)];
const fragments = ['logo', 'globe', 'arrow-right', 'play-button', 'chevron-right'];
const check = process.argv.includes('--check');
let stale = false;

for (const page of pages) {
    const file = path.join(root, page);
    const original = fs.readFileSync(file, 'utf8');
    const newline = original.includes('\r\n') ? '\r\n' : '\n';
    let updated = original.replace(/\r\n/g, '\n');
    const navigation = page === 'pages/about.html' ? 'navigation-about' : 'navigation';
    for (const name of [...fragments, navigation, 'footer']) {
        const start = `<!-- shared:${name} -->`;
        const end = `<!-- /shared:${name} -->`;
        const first = updated.indexOf(start);
        const last = updated.indexOf(end, first + start.length);
        if (first < 0 || last < 0 || updated.indexOf(start, first + start.length) >= 0) {
            throw new Error(`${page}: invalid ${name} markers`);
        }
        const directory = fragments.includes(name) ? 'fragments/svg' : 'fragments';
        const fragment = fs.readFileSync(path.join(root, directory, `${name}.html`), 'utf8').replace(/\r\n/g, '\n').trimEnd();
        updated = updated.slice(0, first + start.length) + '\n' + fragment + '\n' + updated.slice(last);
    }
    updated = updated.replace(/\n/g, newline);
    if (updated !== original) {
        stale = true;
        if (check) console.error(`Stale fragments: ${page}`);
        else fs.writeFileSync(file, updated);
    }
}
if (check && stale) process.exitCode = 1;
