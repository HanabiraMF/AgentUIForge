import { readFile, writeFile } from 'node:fs/promises';

const root = process.cwd();
const template = await readFile(`${root}/src/index.template.html`, 'utf8');
const css = await readFile(`${root}/styles.css`, 'utf8');
const favicon = await readFile(`${root}/favicon.svg`, 'utf8');
const scripts = [];
for (const file of ['js/catalog.js', 'js/prompt.js', 'js/app.js']) {
  const code = await readFile(`${root}/${file}`, 'utf8');
  scripts.push(`<script>\n${code}\n</script>`);
}

let html = template;
html = html.replace('<!-- INLINE_FAVICON -->', () => `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(favicon)}" type="image/svg+xml">`);
html = html.replace('<!-- INLINE_CSS -->', () => `<style>\n${css}\n</style>`);
html = html.replace('<!-- INLINE_JS -->', () => scripts.join('\n'));
await writeFile(`${root}/index.html`, html);
console.log(`Built self-contained index.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
