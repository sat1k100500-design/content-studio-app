// Builds one self-contained HTML (demo mode) for quick visual checks: node tools/bundle-preview.mjs [config.json] > out.html
import { readFileSync } from 'node:fs';
const strip = (s) => s.replace(/^import .*$/gm, '').replace(/^export (class|function|const|async function)/gm, '$1');
const css = readFileSync('style.css', 'utf8');
const tg = `const { drawChat } = (() => {\n${strip(readFileSync('tg.js', 'utf8'))}\nreturn { drawChat };\n})();`; // its short names stay inside
const js = [strip(readFileSync('i18n.js', 'utf8')), tg, strip(readFileSync('github.js', 'utf8')), strip(readFileSync('demo.js', 'utf8')), strip(readFileSync('app.js', 'utf8'))].join('\n;\n');
const cfg = process.argv[2] ? readFileSync(process.argv[2], 'utf8') : 'null';
const hash = process.argv[3] || '';
process.stdout.write(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Студия контента</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"><style>${css}</style></head>
<body><main id="app" class="app"></main><script>window.FORCE_DEMO=true;window.DEMO_CONFIG=${cfg};${hash ? `location.hash=${JSON.stringify(hash)};` : ''}</script><script type="module">${js}</script></body></html>`);
