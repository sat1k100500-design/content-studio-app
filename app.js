// Content Studio app: pick a section, drop the text, follow the agent, approve or send edits.
// Everything private (sections, rules, tasks) lives in the private repo; this app only talks to the GitHub API.
import { GitHub, repoFileRef } from './github.js?v=18'; // app.js needs exactly this version, not a cached older one
import { DemoGitHub } from './demo.js?v=18';
import { tr, cfgText, lang, locale, LANGS, setLang } from './i18n.js?v=18';
import { drawChat } from './tg.js';

const LS = { token: 'cs.token', repo: 'cs.repo', theme: 'cs.theme', avatar: 'cs.avatar', avatarSrc: 'cs.avatarSrc', avatarCrop: 'cs.avatarCrop', bg: 'cs.bg', bgPhoto: 'cs.bgPhoto', pushKey: 'cs.pushKey', pushSubId: 'cs.pushSubId' };
const BOT = '<!-- content-studio:bot -->';
const STEPS = ['scout', 'plan', 'build', 'review', 'deliver'];
const STEP_RU = { scout: tr('ищет референсы в Canva'), plan: tr('раскладывает текст по слайдам'), photos_gen: tr('генерирует фото через Gemini'), build: tr('собирает дизайн в Canva'), review: tr('проверяет дизайн'), fix: tr('исправляет замечания ревьюера'), revise: tr('вносит твои правки'), deliver: tr('готовит превью'), ideas: tr('смотрит топ-посты и пишет'), threads: tr('смотрит топ-посты и пишет') };
const SOLO = ['ideas', 'threads']; // sections of a single stage: no progress dots, a request instead of a text
const isSolo = (t) => SOLO.includes(t?.key);
const ATTN = ['photos', 'question', 'review', 'error'];
const S = { gh: null, cfg: null, issues: [], comments: new Map(), demo: false, timer: null, drafts: {}, analytics: null, analyticsAt: 0, analyticsState: 'loading' };

// ---------- tiny DOM helpers (no innerHTML with data) ----------
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v; // only for static SVG icons below
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const $app = () => document.getElementById('app');
const ICON = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
  sun: '<svg class="sun" viewBox="0 0 100 100"><polygon points="46.1,0.7 53.8,40.6 75.9,24.5 61.8,45.9 85.5,49.2 61.0,55.2 80.7,83.3 53.9,58.4 53.5,97.0 45.0,60.9 17.0,82.7 38.8,53.8 13.6,47.9 39.8,44.9 17.9,17.9 46.1,40.4" fill="currentColor"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  up: '<svg viewBox="0 0 22 14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l7-7 7 7"/></svg>',
  down: '<svg viewBox="0 0 22 14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3l7 7 7-7"/></svg>',
  img: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2.5 4a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM19 16.5l-4.4-5.2-3.6 4.3-2.3-2.6L5 17.6V19h14z"/></svg>',
  gearSm: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm9 4.7v-2.4l-2.5-.6-.6-1.4 1.3-2.2-1.7-1.7-2.2 1.3-1.4-.6L13.2 3h-2.4l-.6 2.5-1.4.6-2.2-1.3-1.7 1.7 1.3 2.2-.6 1.4-2.6.6v2.4l2.5.6.6 1.4-1.3 2.2 1.7 1.7 2.2-1.3 1.4.6.6 2.6h2.4l.6-2.5 1.4-.6 2.2 1.3 1.7-1.7-1.3-2.2.6-1.4z"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 5C6.5 5 2.7 9.3 1.5 12c1.2 2.7 5 7 10.5 7s9.3-4.3 10.5-7C21.3 9.3 17.5 5 12 5zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.500 10.800L12 15.300l4.500-4.500M4.500 19.500h15"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4l17.5-7.5a1 1 0 0 0 0-1.8L3.4 3.6a1 1 0 0 0-1.4 1.1l1.9 6.3 9.1 1-9.1 1-1.9 6.3a1 1 0 0 0 1.4 1.1z"/></svg>',
};
const icon = (name, cls = '') => h('span', { class: `ic ${cls}`, html: ICON[name], 'aria-hidden': 'true', style: 'display:inline-grid;place-items:center' });
const sun = () => h('span', { html: ICON.sun, 'aria-hidden': 'true', style: 'display:inline-grid' });
function avatarEl(cls = '') {
  const src = localStorage.getItem(LS.avatar);
  return h('div', { class: `avatar ${cls}` }, src ? h('img', { src, alt: '' }) : icon('user'));
}

function rich(text) {
  // **bold** only; everything else is plain text
  const out = [];
  String(text || '').split(/(\*\*[^*]+\*\*)/).forEach((part) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) out.push(h('b', null, part.slice(2, -2)));
    else if (part) out.push(part);
  });
  return out;
}
function toast(msg, ms = 2600) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
const ago = (iso) => {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return tr('только что');
  const m = Math.round(s / 60); if (m < 60) return tr('{n} мин назад', { n: m });
  const hh = Math.round(m / 60); if (hh < 24) return tr('{n} ч назад', { n: hh });
  return new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
};
const arr = (x) => (Array.isArray(x) ? x : []);
const plural = (k, a, b, c) => { const m10 = k % 10, m100 = k % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };

// ---------- data helpers ----------
const FOLDERS = 6; // leather folder textures .t1–.t6 in style.css
const folderClass = (t) => `t${(Math.max(0, S.cfg.types.indexOf(t)) % FOLDERS) + 1}`;
const typeOf = (issue) => S.cfg.types.find((t) => issue.labels.some((l) => (l.name || l) === t.label));
const statusOf = (issue) => {
  if (issue.state === 'closed') {
    const done = issue.labels.some((l) => (l.name || l) === S.cfg.statuses.done.label);
    return done || issue.state_reason === 'completed' ? 'done' : 'stopped';
  }
  // open and still labelled «готово»: accepted, then sent back with edits, and the agent has not come yet
  for (const [k, s] of Object.entries(S.cfg.statuses)) if (issue.labels.some((l) => (l.name || l) === s.label)) return k === 'done' ? 'queued' : k;
  return 'queued';
};
const STATUS_RU = { queued: tr('в очереди'), working: tr('в работе'), photos: tr('жду фото'), question: tr('вопрос'), review: tr('на проверке'), done: tr('готово'), error: tr('ошибка'), stopped: tr('остановлено') };
const chip = (st) => h('span', { class: `chip s-${st}` },
  st === 'done'
    ? h('span', { class: 'chip-ic', html: ICON.check, 'aria-hidden': 'true' })
    : h('span', { class: 'chip-dot', 'aria-hidden': 'true' }),
  STATUS_RU[st] || st);
const studioIssues = () => S.issues.filter((i) => !i.pull_request && typeOf(i));

function botData(body) {
  const m = String(body || '').match(/<!-- content-studio:data:([A-Za-z0-9+/=]+) -->/);
  if (!m) return null;
  try {
    const bin = atob(m[1]);
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch { return null; }
}
const isBot = (body) => String(body || '').includes(BOT);
const stripMd = (s) => String(s || '').replace(/<!--[\s\S]*?-->/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim();
const imageUrls = (s) => [...String(s || '').matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1]);

function parseBody(body) {
  const src = String(body || '').replace(/\r\n/g, '\n');
  const labels = S.cfg.fieldLabels;
  const heads = [];
  for (const [key, label] of Object.entries(labels)) {
    const re = new RegExp(`(^|\\n)### ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t]*\\n`);
    const m = re.exec(src);
    if (m) heads.push({ key, start: m.index + m[1].length, cs: m.index + m[0].length });
  }
  heads.sort((a, b) => a.start - b.start);
  const out = {};
  heads.forEach((hd, i) => {
    let v = src.slice(hd.cs, i + 1 < heads.length ? heads[i + 1].start : src.length).trim();
    if (v === '_No response_') v = '';
    out[hd.key] = v;
  });
  return out;
}

const ANSWERS = ['delivery', 'ideas', 'copy', 'threads']; // what the agent hands over
const RUN_ENDS = [...ANSWERS, 'question', 'error', 'done', 'stopped'];
/** The progress comment of the current run; one left from before the last answer says nothing about it. */
function progressOf(n) {
  const cs = S.comments.get(n) || [];
  for (let i = cs.length - 1; i >= 0; i--) {
    const d = botData(cs[i].body);
    if (d && d.kind === 'progress') return d;
    if (d && RUN_ENDS.includes(d.kind)) return null;
  }
  return null;
}

// ---------- loading ----------
async function boot() {
  applyTheme();
  const params = new URLSearchParams(location.search);
  if (params.has('repo')) localStorage.setItem(LS.repo, params.get('repo'));
  S.demo = params.has('demo') || !!window.FORCE_DEMO;
  if (S.demo) S.gh = new DemoGitHub();
  else {
    const token = localStorage.getItem(LS.token);
    const repo = localStorage.getItem(LS.repo);
    if (!token || !repo) return renderLogin();
    S.gh = new GitHub(token, repo);
  }
  try {
    S.cfg = await S.gh.config();
    const extra = loadAnalytics();
    await refresh();
    // a slow answer must not hold the whole app: it is shown when it comes
    const late = await Promise.race([extra.then(() => false), new Promise((r) => setTimeout(r, 2500, true))]);
    if (late) extra.then(showAnalytics);
  } catch (e) {
    if (!S.demo && (e.status === 401 || e.status === 404 || e.status === 403)) return renderLogin(tr('Не получилось подключиться: {e}', { e: e.message }));
    return renderFatal(e);
  }
  clearBadge();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'cs:nav' && typeof e.data.hash === 'string') {
        if (location.hash !== e.data.hash) location.hash = e.data.hash;
        else tickNow();
      }
    });
  }
  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { clearBadge(); tickNow(); } });
  route();
  schedule();
  initPush();
}

async function refresh() {
  S.issues = await S.gh.issues();
  // fetch comments of open issues that are working (live card) — cheap, few at a time
  const working = studioIssues().filter((i) => statusOf(i) === 'working').slice(0, 3);
  await Promise.all(working.map(async (i) => S.comments.set(i.number, await S.gh.comments(i.number))));
}

function schedule() {
  clearInterval(S.timer);
  S.timer = setInterval(tickNow, S.demo ? 4000 : 15000);
}
let ticking = false;
async function tickNow() {
  if (document.hidden || ticking) return;
  ticking = true;
  try {
    const r = currentRoute();
    if (r.name === 'task') {
      const [issue, cs] = await Promise.all([S.gh.issue(r.n), S.gh.comments(r.n)]);
      const idx = S.issues.findIndex((i) => i.number === r.n);
      if (idx >= 0) S.issues[idx] = issue; else S.issues.unshift(issue);
      const before = JSON.stringify((S.comments.get(r.n) || []).map((c) => [c.id, c.updated_at])) + issue.updated_at;
      S.comments.set(r.n, cs);
      const after = JSON.stringify(cs.map((c) => [c.id, c.updated_at])) + issue.updated_at;
      if (before !== after && !composerBusy()) route();
    } else if (r.name === 'analytics') {
      if (Date.now() - S.analyticsAt > 60000) showAnalytics(await loadAnalytics());
    } else if (r.name === 'home' || r.name === 'section') {
      if (r.name === 'home' && Date.now() - S.analyticsAt > 600000) showAnalytics(await loadAnalytics());
      const sig = JSON.stringify(S.issues.map((i) => [i.number, i.updated_at]));
      await refresh();
      if (sig !== JSON.stringify(S.issues.map((i) => [i.number, i.updated_at]))) route();
    }
  } catch { /* offline — try later */ } finally { ticking = false; }
}
const composerBusy = () => !!document.querySelector('.dock textarea');

// ---------- routing ----------
function currentRoute() {
  const p = location.hash.replace(/^#\/?/, '').split('/');
  if (p[0] === 't' && p[1]) return { name: 'task', n: Number(p[1]) };
  if (p[0] === 's' && p[1]) return { name: 'section', type: p[1] };
  if (p[0] === 'new') return { name: 'new', type: p[1] || null };
  if (p[0] === 'rules' && p[1]) return { name: 'rule', file: decodeURIComponent(p.slice(1).join('/')) };
  if (p[0] === 'rules') return { name: 'rules' };
  if (p[0] === 'settings') return { name: 'settings' };
  if (p[0] === 'analytics') return { name: 'analytics' };
  return { name: 'home' };
}
function route() {
  const r = currentRoute();
  const y = window.scrollY;
  const keep = $app().dataset.route === location.hash;
  $app().dataset.route = location.hash;
  if (r.name === 'task') renderTask(r.n);
  else if (r.name === 'section') renderSection(r.type);
  else if (r.name === 'new') renderNew(r.type);
  else if (r.name === 'rules') renderRules();
  else if (r.name === 'rule') renderRuleFile(r.file);
  else if (r.name === 'settings') renderSettings();
  else if (r.name === 'analytics') renderAnalytics();
  else renderHome();
  if (keep) window.scrollTo(0, y); else window.scrollTo(0, 0);
}
const go = (hash) => { location.hash = hash; };

function topbar(title, { back, right } = {}) {
  return h('div', { class: 'topbar' },
    back ? h('button', { class: 'icon-btn', 'aria-label': tr('Назад'), onclick: () => (history.length > 1 ? history.back() : go(back)) }, icon('back')) : null,
    h('h1', null, title),
    right || null);
}
function mount(...nodes) { const a = $app(); a.replaceChildren(...nodes); }

// ---------- home ----------
function greeting() {
  const hr = new Date().getHours();
  return hr < 5 ? tr('ДОБРОЙ НОЧИ') : hr < 12 ? tr('ДОБРОЕ УТРО') : hr < 18 ? tr('ДОБРЫЙ ДЕНЬ') : tr('ДОБРЫЙ ВЕЧЕР');
}

function renderHome() {
  const all = studioIssues();
  const open = all.filter((i) => i.state === 'open');
  const working = open.filter((i) => ['working', 'queued'].includes(statusOf(i)));
  const attention = open.filter((i) => ATTN.includes(statusOf(i)));

  const head = h('div', { class: 'card head-card span-2 span-3-lg tap center-v', onclick: () => go('#/new') },
    h('div', { class: 'row', style: 'gap:12px' },
      h('div', { class: 'grow', style: 'min-width:0' },
        h('div', { class: 'stepper' }, h('span', { class: 'num' }, String(open.length)), h('span', { class: 'unit' }, plural(open.length, tr('задача'), tr('задачи'), tr('задач'))))),
      h('button', { class: 'btn grad head-btn', onclick: (e) => { e.stopPropagation(); go('#/new'); } }, tr('Кинуть текст'))));
  const me = h('div', { class: 'card square me-tile tap desk-only', onclick: () => go('#/settings'), 'aria-label': tr('Настройки') }, avatarEl());

  const live = liveCard(working[0], working.length);

  const sections = S.cfg.types.map((t, idx) => {
    const its = all.filter((x) => typeOf(x) === t);
    const c = (k) => its.filter((x) => statusOf(x) === k).length;
    const fresh = its.some((x) => x.state === 'open' && ATTN.includes(statusOf(x)));
    return h('div', { class: `card pad-lg tap section-tile${fresh ? ' has-attn' : ''}`, onclick: () => go(`#/s/${t.key}`) },
      h('div', { class: 'section-top' },
        h('div', { class: `folder ${folderClass(t)}` }),
        h('span', { class: 'index-num tile-idx', 'aria-hidden': 'true' }, `[${String(idx + 1).padStart(2, '0')}]`)),
      h('div', { class: 'eyebrow' }, fresh ? tr('ЖДЁТ ТЕБЯ') : tr('РАЗДЕЛ')),
      h('div', { class: 'big' }, cfgText(t.shortName || t.label)),
      h('div', { class: 'counts' },
        h('span', { title: tr('в работе') }, icon('gearSm'), String(c('working') + c('queued'))),
        h('span', { title: tr('на проверке') }, icon('eye'), String(c('review') + c('photos') + c('question'))),
        h('span', { title: tr('готово') }, icon('check'), String(c('done')))));
  });
  // the plus tile only fills the hole an odd number of sections leaves in the grid
  if (S.analytics) sections.push(analyticsTile(sections.length + 1));
  const plusTile = sections.length % 2 ? h('div', { class: 'card square plus-tile tap', onclick: () => go('#/new'), 'aria-label': tr('Новая задача') }, h('div', { class: 'plus' })) : null;

  const attn = attention.slice(0, 4).map((i) => {
    const st = statusOf(i);
    const verb = { photos: tr('нужны фото — промпты уже готовы'), question: tr('у агента вопрос'), review: tr('готово, **посмотри и ответь**'), error: tr('что-то сломалось, **нужен повтор**') }[st];
    return h('div', { class: 'card attn-card span-2 span-2-lg pad-lg tap center-v', onclick: () => go(`#/t/${i.number}`) },
      h('div', { class: 'eyebrow' }, sun(), `${STATUS_RU[st]} · ${cfgText(typeOf(i).shortName || typeOf(i).label).replace(/\n/g, ' ')}`),
      h('p', { class: 'lead' }, h('b', null, i.title), ' — ', rich(verb)));
  });
  if (!attention.length && !working.length) {
    attn.push(h('div', { class: 'card span-2 span-2-lg pad-lg center-v' },
      h('div', { class: 'eyebrow' }, sun(), greeting()),
      h('p', { class: 'lead' }, tr('Агент свободен. '), h('b', null, tr('Выбери раздел и кинь текст')), tr(' — референсы, план, сборку и проверку он сделает сам.'))));
  }

  const recent = all.slice(0, 6);
  const recentCard = recent.length ? h('div', { class: 'card span-all pad-lg' },
    h('div', { class: 'eyebrow' }, sun(), tr('ПОСЛЕДНИЕ ЗАДАЧИ')),
    h('div', { class: 'list mt' }, recent.map(taskRow))) : null;

  mount(
    topbar(h('span', null, tr('Студия'), h('span', { class: 'soft' }, tr(' контента'))), { right: h('button', { class: 'icon-btn phone-only', style: 'padding:0;overflow:hidden', 'aria-label': tr('Настройки'), onclick: () => go('#/settings') }, avatarEl('sm')) }),
    h('div', { class: 'grid' }, head, me, live, ...sections, plusTile, ...attn, recentCard),
  );
}

function liveCard(issue, count) {
  const now = new Date();
  const hh = now.getHours(); const mm = String(now.getMinutes()).padStart(2, '0');
  const clock = h('div', { class: 'clock' }, `${hh}:${mm}`, h('small', null, now.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }).replace('.', '')));
  let sheet;
  if (issue) {
    const p = progressOf(issue.number);
    const stage = p ? p.stage : (statusOf(issue) === 'queued' ? null : isSolo(typeOf(issue)) ? typeOf(issue).key : 'scout');
    const idx = stage ? Math.max(0, STEPS.indexOf(['fix', 'revise'].includes(stage) ? 'build' : stage === 'photos_gen' ? 'plan' : stage)) : -1;
    sheet = h('div', { class: 'sheet' },
      h('div', { class: 'eyebrow' }, sun(), stage ? tr('АГЕНТ СЕЙЧАС') : tr('В ОЧЕРЕДИ')),
      h('p', { class: 'lead' }, stage ? STEP_RU[stage] : tr('скоро начнёт'), ': ', h('b', null, issue.title)),
      isSolo(typeOf(issue)) ? null : h('div', { class: 'steps' }, STEPS.map((s, i) => h('i', { class: i < idx ? 'on' : i === idx ? 'now' : '' }))),
      count > 1 ? h('div', { class: 'small muted mt-s' }, tr('и ещё {n} в очереди', { n: count - 1 })) : null);
  } else {
    sheet = h('div', { class: 'sheet' },
      h('div', { class: 'eyebrow' }, sun(), greeting()),
      h('p', { class: 'lead' }, tr('Сейчас '), h('b', null, tr('никто не работает')), tr(' — можно кидать новый текст :)')));
  }
  return h('div', { class: `card live span-2 tap${issue ? '' : ' is-idle'}`, onclick: () => (issue ? go(`#/t/${issue.number}`) : go('#/new')) }, h('div', { class: 'wash' }), clock, sheet);
}

function taskRow(i) {
  const t = typeOf(i);
  return h('div', { class: 'card tap', onclick: () => go(`#/t/${i.number}`) },
    h('div', { class: 'row' },
      h('div', { class: `folder small ${folderClass(t)}` }),
      h('div', { class: 'grow' },
        h('div', { class: 'task-title' }, i.title),
        h('div', { class: 'row task-meta' }, chip(statusOf(i)), h('span', { class: 'small muted' }, `#${i.number} · ${ago(i.updated_at)}`)))));
}

// ---------- section ----------
function renderSection(key) {
  const t = S.cfg.types.find((x) => x.key === key);
  if (!t) return go('#/');
  const its = studioIssues().filter((i) => typeOf(i) === t);
  mount(
    topbar(cfgText(t.label), { back: '#/' }),
    h('div', { class: 'stack' },
      h('div', { class: 'card pad-lg section-hero' },
        h('div', { class: 'row', style: 'align-items:center;gap:18px;flex-wrap:wrap' },
          h('div', { class: `folder ${folderClass(t)}` }),
          h('div', { class: 'grow', style: 'min-width:170px' },
            h('div', { class: 'eyebrow' }, sun(), tr('РАЗДЕЛ')),
            h('div', { class: 'big' }, cfgText(t.label)))),
        h('p', { class: 'lead' }, cfgText(t.formDescription)),
        h('button', { class: 'btn grad block mt', onclick: () => go(`#/new/${t.key}`) }, icon('plus'), tr('Новая задача'))),
      its.length ? h('div', { class: 'list' }, its.map(taskRow)) : h('div', { class: 'card empty' }, tr('Здесь пока пусто.'))));
}

// ---------- analytics: monthly numbers and reports from the `analytics` branch of the private repo ----------
const ANALYTICS = 'analytics'; // the branch; without it there is no tile
/** Reads the numbers; true when they are new. A repo without the branch simply has no such section. */
async function loadAnalytics() {
  try {
    const { text } = await S.gh.readFile('analytics.json', ANALYTICS);
    S.analyticsAt = Date.now();
    if (text === S.analyticsText) return false;
    const d = JSON.parse(text);
    if (!arr(d.months).length) { S.analyticsState = 'none'; return false; }
    S.analyticsText = text;
    S.analytics = d;
    return true;
  } catch (e) {
    S.analyticsState = e.status === 404 ? 'none' : 'error';
    if (e.status === 404) S.analyticsAt = Date.now(); // nothing to show here; anything else is tried again on the next tick
    return false;
  }
}
/** Draws the open screen again when the numbers came, or when the analytics screen still has none and must say why. */
function showAnalytics(isNew) {
  const { name } = currentRoute();
  if ((isNew && name === 'home') || (name === 'analytics' && (isNew || !S.analytics))) route();
}
const loc = (x) => (x && typeof x === 'object' ? x[lang] ?? x.ru ?? '' : x ?? ''); // { ru, uk } or a plain string
const whole = (s) => String(s).replace(/(\d) (?=\d{3}(?!\d))/g, '$1\u00a0').replace(/≈ /g, '≈\u00a0'); // «≈ 1 234» stays on one line
const monthDate = (id) => { const [y, m] = String(id).split('-').map(Number); return new Date(y, m - 1, 1); };
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const monthName = (id, month = 'long') => capital(monthDate(id).toLocaleDateString(locale(), { month }).replace('.', ''));
const numText = (v, row, i) => {
  if (v == null) return '—';
  const s = Math.abs(v).toLocaleString('ru-RU').replace(/\s/g, '\u00a0');
  return `${arr(row.approx)[i] ? '≈\u00a0' : ''}${v < 0 ? '−' : row.kind === 'delta' && v > 0 ? '+' : ''}${s}`;
};

function analyticsTile(num) {
  const { months } = S.analytics;
  return h('div', { class: 'card pad-lg tap section-tile analytics-tile', onclick: () => go('#/analytics') },
    h('div', { class: 'section-top' },
      h('div', { class: 'folder ta' }),
      h('span', { class: 'index-num tile-idx', 'aria-hidden': 'true' }, `[${String(num).padStart(2, '0')}]`)),
    h('div', { class: 'eyebrow' }, tr('РАЗДЕЛ')),
    h('div', { class: 'big' }, tr('Аналитика')),
    h('div', { class: 'counts' }, h('span', { title: tr('последний отчёт') }, icon('doc'), monthName(months.at(-1).id))));
}

function analyticsTable({ months, groups }) {
  const last = months.length - 1;
  const table = h('table', { class: 'an-table' },
      h('thead', null, h('tr', null, h('td', null), months.map((m, i) => h('th', { scope: 'col', class: i === last ? 'now' : '' }, monthName(m.id, 'short'))))),
      arr(groups).map((g) => h('tbody', null,
        h('tr', { class: 'an-group' }, h('th', { scope: 'rowgroup', colspan: months.length + 1 }, h('span', null, loc(g.name)))),
        arr(g.rows).map((row) => h('tr', null,
          h('th', { scope: 'row' }, loc(row.label)),
          months.map((m, i) => h('td', { class: i === last ? 'now' : '' }, numText(arr(row.values)[i], row, i))))))));
  const box = h('div', { class: 'an-scroll', tabindex: '0', role: 'region', 'aria-label': tr('Цифры по месяцам') }, table);
  const hint = h('p', { class: 'small muted an-note hidden' }, tr('Прошлые месяцы: листай таблицу вбок.'));
  // When the months do not fit, only whole columns are shown: a number half hidden under the labels reads as another number.
  const cells = [...table.tHead.rows[0].cells];
  let width = 0;
  const fit = () => {
    if (!box.clientWidth || box.clientWidth === width) return;
    width = box.clientWidth;
    cells.forEach((c) => { c.style.width = ''; });
    table.style.cssText = 'width:1px'; // the narrowest it can be
    const [label, ...cols] = cells.map((c) => Math.ceil(c.getBoundingClientRect().width));
    const col = Math.max(...cols);
    const n = Math.min(cols.length, Math.max(1, Math.floor((width - label) / col)));
    const more = n < cols.length;
    table.style.cssText = '';
    if (more) {
      const w = Math.floor((width - Math.max(label, Math.min(width - n * col, 150))) / n);
      const first = width - n * w;
      cells.forEach((c, i) => { c.style.width = `${i ? w : first}px`; });
      table.style.cssText = `table-layout:fixed;width:${first + cols.length * w}px`;
      box.style.scrollPaddingLeft = `${first}px`;
    }
    box.classList.toggle('more', more);
    hint.classList.toggle('hidden', !more);
    box.scrollLeft = box.scrollWidth; // the newest month is on the right
  };
  new ResizeObserver(fit).observe(box);
  document.fonts?.ready.then(() => { width = 0; fit(); });
  return [box, hint];
}

function analyticsMonth(m) {
  const list = (title, items, cls) => (arr(items).length ? h('div', { class: `an-part ${cls}` },
    h('div', { class: 'eyebrow' }, title),
    h('ul', { class: 'an-list' }, items.map((x) => h('li', null, rich(whole(loc(x))))))) : null);
  const rep = m.report;
  const pages = arr(rep?.pages).map((p, i) => ({ label: tr('Стр. {n}', { n: i + 1 }), load: () => S.gh.fileUrl(p, ANALYTICS) }));
  return h('div', { class: 'card pad-lg an-month' },
    h('div', { class: 'row', style: 'align-items:baseline;justify-content:space-between;gap:12px' },
      h('div', { class: 'big', style: 'margin-top:0' }, monthName(m.id)),
      h('span', { class: 'index-num' }, String(monthDate(m.id).getFullYear()))),
    m.period ? h('div', { class: 'small muted mt-s' }, loc(m.period)) : null,
    list(tr('ЧТО ВЫРОСЛО'), m.up, 'up'),
    list(tr('ЧТО СЛАБЕЕ'), m.down, 'down'),
    rep ? h('div', { class: 'an-report' },
      rep.note ? h('p', { class: 'small muted' }, loc(rep.note)) : null,
      pages.length ? h('button', { class: 'btn grad block', onclick: () => openLightbox(pages) }, icon('doc'), tr('Открыть отчёт')) : null,
      rep.path ? pdfButton(rep) : null) : null);
}

const PDFS = new Map(); // already loaded reports, so that a second tap shares at once
function pdfButton(rep) {
  const btn = h('button', { class: 'btn soft block mt-s', onclick: async () => {
    if (btn.disabled) return;
    let file = PDFS.get(rep.path);
    if (!file) {
      btn.disabled = true;
      btn.replaceChildren(h('span', { class: 'spinner dark' }), tr('Загружаю…'));
      try {
        file = new File([await S.gh.file(rep.path, ANALYTICS)], rep.name || rep.path.split('/').pop(), { type: 'application/pdf' });
        PDFS.set(rep.path, file);
      } catch (e) {
        toast(tr('Не удалось загрузить: {e}', { e: e.message }), 5000);
      } finally { btn.disabled = false; label(); }
      if (!file || !btn.isConnected) return; // the person has already left this screen
    }
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); label(); return; } catch (e) {
        if (['AbortError', 'InvalidStateError'].includes(e.name)) return; // closed, or the sheet is already opening
        // the phone lets a page share only right after a tap, and the loading took too long
        if (e.name === 'NotAllowedError') { btn.replaceChildren(icon('check'), tr('Готово, нажми ещё раз')); return; }
      }
    }
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 20000);
    toast(tr('PDF сохранён'));
  } });
  const label = () => btn.replaceChildren(icon('save'), tr('Сохранить или отправить PDF'));
  label();
  return btn;
}

function renderAnalytics() {
  const d = S.analytics;
  if (!d) { // opened by a link before the numbers came, or there are none
    const again = h('button', { class: 'btn soft', onclick: async () => { again.disabled = true; showAnalytics(await loadAnalytics()); } }, tr('Не загрузилось. Нажми, чтобы повторить'));
    mount(topbar(tr('Аналитика'), { back: '#/' }), h('div', { class: 'card empty' },
      S.analyticsState === 'none' ? tr('Здесь пока пусто.') : S.analyticsState === 'error' ? again : h('div', { class: 'spinner dark', style: 'margin:0 auto' })));
    return;
  }
  const upd = d.updated ? new Date(`${d.updated}T12:00:00`).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' }) : null;
  mount(
    topbar(tr('Аналитика'), { back: '#/' }),
    h('div', { class: 'stack' },
      h('div', { class: 'card pad-lg' },
        h('div', { class: 'row', style: 'align-items:center;gap:18px' },
          h('div', { class: 'folder ta' }),
          h('div', { class: 'grow', style: 'min-width:0' },
            h('div', { class: 'eyebrow' }, sun(), tr('ПО МЕСЯЦАМ')),
            h('div', { class: 'lead', style: 'margin-top:6px' }, d.account ? h('b', null, d.account) : null),
            upd ? h('div', { class: 'small muted' }, tr('обновлено {d}', { d: upd })) : null)),
        analyticsTable(d),
        arr(d.notes).map((x) => h('p', { class: 'small muted an-note' }, loc(x)))),
      [...d.months].reverse().map(analyticsMonth)));
}

// ---------- new task ----------
const eyeNote = (text) => h('span', { class: 'eye-note' }, text);
/** Big either/or buttons; they switch in place, so the rest of the form stays as it is. */
function pickSeg(options, value, onPick, label) {
  const btns = options.map((o) => h('button', { class: `opt ${o === value ? 'on' : ''}`, 'aria-pressed': String(o === value), onclick: () => {
    onPick(o);
    btns.forEach((b, i) => { b.classList.toggle('on', options[i] === o); b.setAttribute('aria-pressed', String(options[i] === o)); });
  } }, cfgText(o)));
  return h('div', { class: `seg ${options.length === 2 ? 'two' : ''}`, role: 'group', 'aria-label': label }, btns);
}
function renderNew(typeKey) {
  const t = S.cfg.types.find((x) => x.key === typeKey) || null;
  const d = S.drafts[typeKey || '_'] || (S.drafts[typeKey || '_'] = { date: defaultDate(), topic: '', text: '', notes: '', format: null, spanish: null, photosMode: null, photos: [], refs: [], refsText: '' });

  const typeSeg = !t
    ? h('div', { class: 'seg seg-picker' }, S.cfg.types.map((x, idx) => h('button', {
      class: 'opt opt-section',
      onclick: () => { S.drafts[x.key] = { ...d, format: null, spanish: null, photosMode: d.photosPicked ? d.photosMode : null }; history.replaceState(null, '', `#/new/${x.key}`); renderNew(x.key); },
    }, h('span', { class: `folder small ${folderClass(x)}`, 'aria-hidden': 'true' }), h('span', { class: 'opt-lbl' }, cfgText(x.label)), h('span', { class: 'index-num', 'aria-hidden': 'true' }, `[${String(idx + 1).padStart(2, '0')}]`))))
    : h('div', { class: 'seg seg-pills' }, S.cfg.types.map((x) => h('button', {
      class: `opt ${t === x ? 'on' : ''}`,
      onclick: () => { S.drafts[x.key] = { ...d, format: null, spanish: null, photosMode: d.photosPicked ? d.photosMode : null }; history.replaceState(null, '', `#/new/${x.key}`); renderNew(x.key); },
    }, cfgText(x.label))));

  if (!t) {
    mount(topbar(tr('Новая задача'), { back: '#/' }),
      h('div', { class: 'stack' },
        h('div', { class: 'card pad-lg' }, h('div', { class: 'eyebrow' }, sun(), tr('ВЫБЕРИ РАЗДЕЛ')), h('div', { class: 'mt' }, typeSeg))));
    return;
  }
  if (isSolo(t)) return renderNewWriting(t, d, typeSeg);
  const field = (id) => t.fields.find((f) => f.id === id);
  const dropdown = (id, key) => {
    const f = field(id); if (!f) return null;
    if (!d[key]) d[key] = f.options[f.default || 0];
    return h('div', { class: 'field' }, h('label', null, cfgText(f.label)),
      h('div', { class: `seg ${f.options.length === 2 ? 'two' : ''}` }, f.options.map((o) => h('button', { class: `opt ${d[key] === o ? 'on' : ''}`, onclick: () => { d[key] = o; renderNew(typeKey); } }, cfgText(o)))));
  };

  // date stepper
  const dateNum = h('span', { class: 'num' }, d.date);
  const shift = (k) => { d.date = shiftDate(d.date, k); dateNum.textContent = d.date; };
  const dateCard = h('div', { class: 'card' },
    h('div', { class: 'eyebrow' }, tr('ДАТА ПУБЛИКАЦИИ')),
    h('div', { class: 'stepper mt-s' }, dateNum, h('span', { class: 'unit' }, weekday(d.date)),
      h('div', { class: 'arrows' }, h('button', { 'aria-label': tr('Позже'), onclick: () => { shift(1); renderNew(typeKey); } }, icon('up')), h('button', { 'aria-label': tr('Раньше'), onclick: () => { shift(-1); renderNew(typeKey); } }, icon('down')))));

  const topic = h('input', { class: 'input', placeholder: cfgText(field('topic')?.placeholder) || tr('тема'), value: d.topic, oninput: (e) => { d.topic = e.target.value; } });
  const text = h('textarea', { class: 'textarea', placeholder: tr('Вставь текст как есть…'), oninput: (e) => { d.text = e.target.value; } });
  text.value = d.text;
  const notes = h('textarea', { class: 'textarea sm', placeholder: cfgText(field('notes')?.placeholder) || '', oninput: (e) => { d.notes = e.target.value; } });
  notes.value = d.notes;

  const modes = S.cfg.photoModes;
  const photosField = field('photos_mode');
  if (!d.photosMode || (photosField?.options && !photosField.options.includes(d.photosMode))) d.photosMode = photosField?.options?.[photosField.default || 0] || modes.prompts;
  const modeHint = { prompts: tr('пришлю из Nano Banana'), attached: tr('добавлю ниже'), generate: tr('через Gemini'), none: tr('возьми из старых макетов') };
  const modeSeg = h('div', { class: 'seg two' }, Object.entries(modes).filter(([, label]) => !photosField?.options || photosField.options.includes(label)).map(([k, label]) => h('button', {
    class: `opt ${d.photosMode === label ? 'on' : ''}`, onclick: () => { d.photosMode = label; d.photosPicked = true; renderNew(typeKey); },
  }, cfgText(label).split(' — ')[0].replace(/\s*\(.*\)/, ''), h('small', null, modeHint[k]))));

  const photosBox = photoPicker(d.photos, () => renderNew(typeKey));
  const refsField = field('refs');
  const refsText = h('textarea', { class: 'textarea sm', placeholder: refsField?.placeholder ? tr('Ссылка Canva или что нравится: {x}', { x: cfgText(refsField.placeholder) }) : '', oninput: (e) => { d.refsText = e.target.value; } });
  refsText.value = d.refsText;
  const refsCard = refsField ? h('div', { class: 'card pad-lg' },
    h('div', { class: 'eyebrow' }, sun(), tr('РЕФЕРЕНСЫ'), eyeNote(tr(' — если есть'))),
    h('p', { class: 'lead', style: 'margin:6px 0 14px' }, tr('Скинь дизайны, '), h('b', null, tr('в стиле которых')), tr(' хочешь оформление.')),
    photoPicker(d.refs, () => renderNew(typeKey)),
    h('div', { class: 'mt' }, refsText)) : null;

  const submit = h('button', { class: 'btn grad block', onclick: () => submitNew(t, d, submit) }, icon('send'), tr('Отправить агенту'));
  mount(
    topbar(tr('Новая задача'), { back: '#/' }),
    h('div', { class: 'stack' },
      typeSeg,
      h('div', { class: 'grid' },
        h('div', { class: 'span-2 span-2-lg' }, dateCard),
        h('div', { class: 'card span-2 span-2-lg' }, h('div', { class: 'field' }, h('label', null, tr('Тема (коротко)')), topic))),
      dropdown('format', 'format'),
      h('div', { class: 'card pad-lg' },
        h('div', { class: 'eyebrow' }, sun(), tr('ТЕКСТ')),
        h('p', { class: 'lead', style: 'margin:6px 0 14px' }, tr('Вставь как есть — агент '), h('b', null, tr('ничего не сокращает')), tr(' и не переписывает.')),
        text),
      dropdown('spanish', 'spanish'),
      refsCard,
      h('div', { class: 'field' }, h('label', null, tr('Фото')), modeSeg, photosField?.description ? h('p', { class: 'small muted', style: 'margin:4px 4px 0' }, cfgText(photosField.description)) : null),
      h('div', { class: 'card' }, h('div', { class: 'eyebrow mb' }, tr('ФАЙЛЫ ФОТО'), eyeNote(tr(' — можно позже'))), photosBox),
      h('div', { class: 'card' }, h('div', { class: 'field' }, h('label', null, tr('Пожелания')), notes))),
    h('div', { class: 'dock' }, submit));
}

// ---------- the writing sections: ideas and texts, threads ----------
function renderNewWriting(t, d, typeSeg) {
  const field = (key) => t.fields.find((f) => f.key === key);
  const threads = t.key === 'threads';
  const people = field('who').options;
  if (!people.includes(d.who)) {
    const last = studioIssues().filter((i) => isSolo(typeOf(i))).sort((a, b) => b.number - a.number).map((i) => parseBody(i.body).who).find((w) => people.includes(w));
    d.who = last || people[field('who').default || 0];
  }
  const counts = field('count')?.options;
  if (counts && !counts.includes(d.count)) d.count = counts[field('count').default || 0];
  const again = () => renderNewWriting(t, d, typeSeg);
  const area = (key, label, attrs) => {
    const el = h('textarea', { class: 'textarea sm', 'aria-label': label, oninput: (e) => { d[key] = e.target.value; }, ...attrs });
    el.value = d[key] || '';
    return el;
  };
  const submit = h('button', { class: 'btn grad block', onclick: () => submitNew(t, d, submit) }, icon('send'), tr('Отправить агенту'));
  mount(
    topbar(tr('Новая задача'), { back: '#/' }),
    h('div', { class: 'stack' },
      typeSeg,
      h('div', { class: 'card pad-lg' },
        h('div', { class: 'eyebrow' }, sun(), tr('ДЛЯ КОГО')),
        h('div', { class: 'mt-s' }, pickSeg(people, d.who, (o) => { d.who = o; }, tr('ДЛЯ КОГО')))),
      h('div', { class: 'card pad-lg' },
        h('div', { class: 'eyebrow' }, tr('О ЧЁМ'), eyeNote(tr(' — если есть'))),
        h('div', { class: 'mt-s' }, area('ask', tr('О ЧЁМ'), { placeholder: threads ? tr('Тема, что случилось или ссылка на тред, который понравился') : tr('Тема, что случилось или что хочешь продать'), style: 'min-height:92px' })),
        field('search') ? [h('div', { class: 'eyebrow mt' }, tr('ЧТО ИСКАТЬ'), eyeNote(tr(' — если есть'))),
          h('div', { class: 'mt-s' }, area('search', tr('ЧТО ИСКАТЬ'), { placeholder: cfgText(field('search').placeholder) || '', rows: 1, style: 'min-height:58px', 'aria-describedby': 'search-hint' })),
          h('p', { class: 'small muted', id: 'search-hint', style: 'margin:8px 4px 0' }, tr('Слова, темы или хештеги через запятую. Если оставить пустым, агент возьмёт слова из её темы.'))] : null),
      counts ? h('div', { class: 'field' }, h('label', null, tr('СКОЛЬКО')), pickSeg(counts, d.count, (o) => { d.count = o; }, tr('СКОЛЬКО'))) : null,
      h('div', { class: 'card pad-lg' },
        h('div', { class: 'eyebrow' }, tr('СКРИНЫ'), eyeNote(tr(' — если есть'))),
        h('p', { class: 'small muted', style: 'margin:6px 0 12px' }, threads ? tr('Треды, которые зашли. Агент разберёт, за счёт чего.') : tr('Посты, которые зашли. Агент разберёт, за счёт чего.')),
        photoPicker(d.photos, again))),
    h('div', { class: 'dock' }, submit));
}

const canAsk = (issue) => { // finished tasks too: a word under them puts them back to work
  const cs = S.comments.get(issue.number) || [];
  return ['review', 'done', 'stopped'].includes(statusOf(issue)) && cs.length > 0 && isBot(cs[cs.length - 1].body);
};
const copyBtn = (text, label = tr('Скопировать'), { cls = 'soft', aria, onCopy } = {}) => h('button', { class: `btn ${cls} block mt-s`, style: 'min-height:48px;font-size:16px', 'aria-label': aria, onclick: async () => { if (await copy(text) && onCopy) onCopy(); } }, icon('copy'), label);

const quoted = (x) => (/^[«"“]/.test(x) ? x : `«${x}»`);
function ideasCard(d, issue, when) {
  const active = canAsk(issue);
  const idxOf = (n) => `[${String(n).padStart(2, '0')}]`;
  const pick = (x) => async (e) => {
    const btn = e.currentTarget;
    document.querySelectorAll('.pick-idea').forEach((b) => { b.disabled = true; });
    btn.replaceChildren(h('span', { class: 'spinner dark' }), tr('Отправляю…'));
    try { await send(issue.number, `Идея ${x.n}. ${x.title}`); } catch { route(); }
  };
  return h('div', { class: 'stack' },
    trendsCard(d),
    h('div', { class: 'card pad-lg' },
      h('div', { class: 'eyebrow' }, sun(), [tr('ИДЕИ'), d.name].filter(Boolean).join(' · ')),
      d.comment ? h('p', { class: 'lead pre' }, rich(d.comment)) : null,
      arr(d.ideas).length ? null : h('p', { class: 'muted', style: 'margin:8px 0 0' }, tr('Здесь пока пусто.')),
      h('div', { class: 'stack mt' }, arr(d.ideas).map((x, i) => h('div', { class: 'idea idea-card' },
        h('div', { class: 'thread-top' },
          h('span', { class: 'name' }, h('span', { class: 'idx' }, idxOf(x.n ?? i + 1)), h('span', null, x.title || '')),
          x.goal ? h('span', { class: 'chip' }, cfgText(x.goal)) : null),
        x.hook ? h('div', { class: 'idea-hook pre' }, quoted(x.hook)) : null,
        x.about ? h('p', { class: 'idea-about' }, x.about) : null,
        x.why ? h('div', { class: 'thread-meta' }, h('div', null, h('b', null, tr('Почему зайдёт: ')), x.why)) : null,
        originalBlock(x.source),
        active ? h('button', { class: 'btn soft block pick-idea', style: 'min-height:48px;font-size:16px', 'aria-label': `${tr('Написать текст')}: ${x.title}`, onclick: pick(x) }, tr('Написать текст')) : null))),
      when));
}

function textCard(d, issue, when) {
  const format = String(d.format || '');
  const list = arr(d.slides);
  const single = list.length === 1;
  const spoken = /рилс/i.test(format);
  const unit = /сторис/i.test(format) ? 'Сторіс' : 'Слайд'; // the label the design form expects
  const slides = single ? list[0] : list.map((s, i) => (spoken ? s : `${unit} ${i + 1}\n${s}`)).join('\n\n');
  const label = (i) => `${spoken ? tr('Фраза') : unit === 'Сторіс' ? tr('Сторис') : tr('Слайд')} ${i + 1}`;
  const choice = h('div', { class: 'hidden mt' }, h('div', { class: 'label' }, tr('Для кого дизайн?')),
    h('div', { class: 'seg two mt-s' }, S.cfg.types.filter((x) => x.fields.some((f) => f.key === 'text')).map((x) => h('button', { class: 'opt', onclick: () => {
      const old = S.drafts[x.key];
      if (old && old.text && old.text !== slides && !confirm(tr('В этом разделе уже есть черновик. Заменить его?'))) return;
      S.drafts[x.key] = { date: defaultDate(), topic: d.topic || '', text: slides, notes: '', format: null, spanish: null, photosMode: null, photos: [], refs: [], refsText: '' };
      go(`#/new/${x.key}`);
      toast(tr('Текст перенесён. Проверь и отправь'));
    } }, cfgText(x.label)))));
  return h('div', { class: 'card pad-lg' },
    h('div', { class: 'thread-top' },
      h('div', { class: 'eyebrow name' }, sun(), h('span', null, [tr('ТЕКСТ'), d.name, d.idea_n ? `${tr('идея')} ${d.idea_n}` : ''].filter(Boolean).join(' · '))),
      format ? h('span', { class: 'chip' }, cfgText(format)) : null),
    d.comment ? h('div', { class: 'notice' }, h('b', null, tr('Сверь перед публикацией: ')), rich(d.comment)) : null,
    h('div', { class: 'stack mt' }, list.map((s, i) => h('div', { class: 'script-card' },
      single ? null : h('div', { class: 'script-head' }, h('span', { class: 'index-num' }, `[${String(i + 1).padStart(2, '0')}]`), h('span', { class: 'label', style: 'padding-left:0' }, label(i))),
      h('div', { class: 'pre' }, withFills(s))))),
    list.length ? copyBtn(slides, single || spoken || unit === 'Сторіс' ? tr('Скопировать текст') : tr('Скопировать слайды')) : h('p', { class: 'muted', style: 'margin:8px 0 0' }, tr('Здесь пока пусто.')),
    d.caption ? h('div', { class: 'script-card mt' },
      h('div', { class: 'script-head' }, h('span', { class: 'label', style: 'padding-left:0' }, tr('Подпись к посту'))),
      h('div', { class: 'pre' }, withFills(d.caption)),
      copyBtn(d.caption)) : null,
    !list.length || spoken || /телеграм/i.test(format) ? null : h('button', { class: 'btn grad block mt', onclick: () => { choice.classList.toggle('hidden'); if (!choice.classList.contains('hidden')) choice.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, tr('Сделать дизайн')),
    choice,
    when);
}

// ---------- threads ----------
/** The official link that opens the Threads composer with the text; the person publishes it. */
function threadsIntent(text, topic) {
  const whole = (s) => String(s || '').replace(/\p{Surrogate}/gu, ''); // half an emoji would break encodeURIComponent
  const tag = [...whole(topic).replace(/[\s.&#]+/g, ' ').trim()].slice(0, 50).join('').trim();
  return `https://www.threads.com/intent/post?text=${encodeURIComponent(whole(text))}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`;
}

const safeUrl = (u) => (/^https:\/\//i.test(u || '') ? u : null);
function sourceLink(s) {
  if (!s) return null;
  const heartSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.4 4.6a5.4 5.4 0 0 0-7.7 0L12 5.3l-.7-.7a5.4 5.4 0 1 0-7.7 7.7l.7.7L12 20.6l7.7-7.6.7-.7a5.4 5.4 0 0 0 0-7.7z"/></svg>';
  const replySvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7A8.4 8.4 0 0 1 4 11.5a8.5 8.5 0 1 1 17 0z"/></svg>';
  const num = (sign, x) => (Number.isFinite(x) ? `${sign} ${x.toLocaleString(locale())}` : null);
  const nick = s.nick ? `@${String(s.nick).replace(/^@/, '')}` : '';
  const text = [num('♥', s.likes), num('💬', s.replies)].filter(Boolean).join(' · ') || nick || tr('пример');
  const stats = [];
  if (Number.isFinite(s.likes)) stats.push(h('span', { class: 'source-stat' }, h('span', { html: heartSvg, 'aria-hidden': 'true', style: 'display:inline-grid' }), s.likes.toLocaleString(locale())));
  if (Number.isFinite(s.replies)) {
    if (stats.length) stats.push(h('span', { class: 'source-sep', 'aria-hidden': 'true' }, '·'));
    stats.push(h('span', { class: 'source-stat' }, h('span', { html: replySvg, 'aria-hidden': 'true', style: 'display:inline-grid' }), s.replies.toLocaleString(locale())));
  }
  const inner = stats.length ? stats : [nick || tr('пример')];
  if (!/^https:\/\/(www\.)?(threads\.(com|net)|example\.com)\//i.test(s.url || '')) return h('span', { class: 'chip source' }, ...inner);
  return h('a', { class: 'chip source', href: s.url, target: '_blank', rel: 'noopener', 'aria-label': `${tr('Открыть пример')}${nick && nick !== text ? ` ${nick}` : ''}: ${text}` }, ...inner, icon('ext'));
}

const FILL = /(\[[^[\]\n]+\])/; // [a place for your own word]
const withFills = (text) => text.split(FILL).map((x) => (FILL.test(x) ? h('mark', { class: 'fill' }, x) : x));
const partsOf = (p) => [].concat(p.parts ?? []).filter((x) => typeof x === 'string' && x.trim());

// ---------- a staged chat, drawn like Telegram ----------
const reactions = new Map(); // the picture picked for a scene, until the app is closed
const tgDark = () => { try { return localStorage.getItem('cs.tgLight') !== '1'; } catch { return true; } };
/** A scene for the screenshot under a one-line joke: a ready picture, only the reaction comes from the person's own gallery. */
function chatScene(chat, key) {
  const items = arr(chat).filter((m) => m && (m.unread || m.text || m.image));
  if (items.filter((m) => !m.unread).length < 2) return null;
  const wanted = items.find((m) => m.image && !m.text);
  let file = null;
  const img = h('img', { class: 'tg-shot', alt: `${tr('Скрин переписки')}: ${items.map((m) => m.text).filter(Boolean).join(' — ')}` });
  const save = h('button', { class: 'btn soft block', style: 'min-height:48px;font-size:16px', disabled: true, onclick: () => savePicture(file) }, icon('save'), tr('Сохранить скрин'));
  const theme = h('button', { class: 'btn ghost', onclick: () => {
    try { localStorage.setItem('cs.tgLight', tgDark() ? '1' : '0'); } catch { /* stays dark */ }
    document.querySelectorAll('.scene').forEach((x) => x.redraw?.());
  } });
  const pickLabel = h('span');
  const input = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: async () => {
    try { reactions.set(key, await createImageBitmap(input.files[0])); await box.redraw(); } catch { toast(tr('Не получилось открыть картинку')); }
    input.value = '';
  } });
  const box = h('div', { class: 'scene' },
    h('div', { class: 'label' }, tr('Скрин переписки')),
    img,
    wanted ? h('p', { class: 'small muted', style: 'margin:2px 2px 0' }, h('b', null, tr('Картинка в конце: ')), wanted.image) : null,
    save,
    h('div', { class: 'thread-btns', style: 'margin-top:0' }, theme, wanted ? h('label', { class: 'btn ghost', style: 'cursor:pointer' }, pickLabel, input) : null));
  box.redraw = async () => {
    try {
      const canvas = await drawChat(items, { dark: tgDark(), picture: reactions.get(key) });
      const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
      file = new File([blob], `telegram-${key.replace(/\W+/g, '-')}.png`, { type: 'image/png' });
      const old = img.src;
      img.src = URL.createObjectURL(blob);
      if (old) URL.revokeObjectURL(old);
      save.disabled = false;
    } catch { box.classList.add('hidden'); }
    theme.textContent = tgDark() ? tr('Светлая тема') : tr('Тёмная тема');
    pickLabel.textContent = reactions.has(key) ? tr('Другая картинка') : tr('Добавить картинку');
  };
  box.redraw();
  return box;
}
/** On a phone the share sheet can put a picture into Photos or straight into another app; on a computer it is a download. */
async function savePicture(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
  toast(tr('Скрин сохранён'));
}

/** The real post our text grew from: its words, its numbers, and a link to check. */
function originalBlock(s) {
  if (!s) return null;
  if (!s.text) return h('div', { class: 'original-only' }, sourceLink(s));
  return h('div', { class: 'original' },
    h('div', { class: 'label' }, tr('Оригинал, который залетел')),
    h('div', { class: 'pre' }, s.text),
    h('div', { class: 'mt-s' }, sourceLink(s)));
}

function threadCard(p, i, issue, active, commentId) {
  const n = p.n ?? i + 1;
  const parts = partsOf(p);
  const chain = parts.length > 1;
  const key = `cs.taken:${S.gh.repo || 'demo'}:${issue.number}:${commentId}:${n}`; // which threads are already used, on this device
  const taken = (on) => {
    card.classList.toggle('taken', on);
    try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* stays until the page is reloaded */ }
  };
  const body = (text) => h('div', { class: 'thread-text pre' }, withFills(text));
  const copyPart = (text, k) => copyBtn(text, undefined, { cls: 'grad', onCopy: () => taken(true), aria: chain ? tr('Скопировать тред {n}, часть {k}', { n, k: k + 1 }) : tr('Скопировать тред {n}', { n }) });
  const facts = [p.when && [tr('Когда: '), p.when], p.topic && [tr('Тема: '), p.topic]].filter(Boolean);
  const hints = [parts.some((x) => FILL.test(x)) && tr('Замени слова в [скобках] своими.'), chain && tr('Первую часть опубликуй, остальные добавь ответами по порядку.')].filter(Boolean);
  const hasMeta = facts.length || p.why || p.source;
  const card = h('article', { class: 'card pad-lg thread', 'aria-label': `${tr('Тред')} ${n}` },
    h('div', { class: 'thread-top' },
      h('span', { class: 'name' }, h('span', { class: 'idx' }, `[${String(n).padStart(2, '0')}]`), p.title ? h('span', null, p.title) : null),
      p.kind ? h('span', { class: 'chip' }, cfgText(p.kind)) : null,
      p.lang === 'en' ? h('span', { class: 'chip', title: tr('на английском') }, 'EN') : null,
      h('button', { class: 'chip s-done taken-mark', 'aria-label': tr('Взято. Снять отметку'), onclick: () => taken(false) }, icon('check'), tr('взято'), h('span', { 'aria-hidden': 'true' }, '×'))),
    chain ? parts.map((x, k) => h('div', { class: 'thread-part' }, h('div', { class: 'label' }, `${String(k + 1).padStart(2, '0')} / ${String(parts.length).padStart(2, '0')}`), body(x), copyPart(x, k))) : parts.map(body),
    chatScene(p.chat, `${commentId}-${n}`),
    p.visual ? h('div', { class: 'photo-note' }, h('b', null, tr('Фото или видео: ')), p.visual) : null,
    hasMeta ? h('div', { class: 'thread-foot' },
      facts.length || p.why ? h('div', { class: 'thread-meta' },
        facts.length ? h('div', null, facts.map(([k, v], j) => [j ? ' · ' : '', h('b', null, k), v])) : null,
        p.why ? h('div', null, h('b', null, tr('Почему зайдёт: ')), p.why) : null) : null,
      originalBlock(p.source)) : null,
    p.check ? h('div', { class: 'notice' }, h('b', null, tr('Сверь перед публикацией: ')), p.check) : null,
    hints.map((x) => h('div', { class: 'small muted mt-s' }, x)),
    h('div', { class: 'thread-actions' },
      parts.length === 1 ? copyPart(parts[0], 0) : null,
      h('div', { class: 'thread-btns' },
        parts.length ? h('a', { class: 'btn soft', href: threadsIntent(parts[0], p.topic), target: '_blank', rel: 'noopener', onclick: () => { taken(true); if (FILL.test(parts[0])) toast(tr('Не забудь заменить слова в [скобках]'), 5000); } }, tr('Открыть в Threads'), icon('ext')) : null,
        active ? h('button', { class: 'btn ghost', 'aria-label': tr('Поправить тред {n}', { n }), onclick: () => openComposer(issue, 'threads', `Тред ${n}: `) }, tr('Поправить')) : null)));
  try { card.classList.toggle('taken', !!localStorage.getItem(key)); } catch { /* storage is blocked */ }
  return card;
}

/** What the agent saw before writing: numbers and the openings people answer now, with links to examples. */
function trendsCard(d) {
  const seen = d.seen || {};
  const trends = arr(d.trends).filter((x) => x && (x.title || x.what));
  const count = [
    Number.isFinite(seen.posts) && `${tr('просмотрено')} ${seen.posts} ${plural(seen.posts, tr('пост'), tr('поста'), tr('постов'))}`,
    Number.isFinite(seen.fresh) && `${tr('свежих')} ${seen.fresh}${Number.isFinite(seen.days) ? ` ${tr('за')} ${seen.days} ${plural(seen.days, tr('день'), tr('дня'), tr('дней'))}` : ''}`,
  ].filter(Boolean).join(', ');
  if (!count && !seen.note && !trends.length) return null;
  return h('div', { class: 'card pad-lg' },
    h('div', { class: 'eyebrow' }, sun(), tr('ЧТО СЕЙЧАС ЗАХОДИТ')),
    count ? h('p', { class: 'small muted', style: 'margin:8px 0 0' }, count) : null,
    seen.note ? h('p', { class: 'small muted', style: 'margin:4px 0 0' }, seen.note) : null,
    trends.length ? h('div', { class: 'trends' }, trends.map((x) => h('details', null,
      h('summary', null, h('span', null, x.title || x.what), icon('down')),
      x.title && x.what ? h('p', { class: 'muted' }, x.what) : null,
      arr(x.sources).length ? h('div', { class: 'sources' }, arr(x.sources).map(sourceLink)) : null))) : null);
}

function threadsCard(d, issue, when, commentId) {
  const posts = arr(d.posts).filter(Boolean);
  const active = canAsk(issue);
  const texts = posts.flatMap(partsOf);
  return h('div', { class: 'stack' },
    trendsCard(d),
    d.comment ? h('div', { class: 'card pad-lg' }, h('div', { class: 'eyebrow' }, sun(), [tr('ТРЕДЫ'), d.name].filter(Boolean).join(' · ')), h('p', { class: 'lead pre' }, rich(d.comment))) : null,
    posts.map((p, i) => threadCard(p, i, issue, active, commentId)),
    h('div', { class: 'card' },
      texts.length > 1 ? copyBtn(texts.join('\n\n'), tr('Скопировать все')) : posts.length ? null : h('p', { class: 'muted', style: 'margin:0' }, tr('Здесь пока пусто.')),
      when));
}

function photoPicker(list, onChange) {
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'hidden', onchange: (e) => { list.push(...[...e.target.files]); onChange(); } });
  return h('div', { class: 'photos' },
    list.map((f, i) => {
      const url = URL.createObjectURL(f);
      return h('div', { class: 'photo' }, h('img', { src: url, alt: '' }), h('span', { class: 'n' }, String(i + 1)),
        h('button', { class: 'x', 'aria-label': tr('Убрать'), onclick: () => { list.splice(i, 1); onChange(); } }, '×'));
    }),
    h('label', { class: 'photo addphoto', 'aria-label': tr('Добавить фото') }, input, h('div', { class: 'plus sm' })));
}

async function submitNew(t, d, btn) {
  const solo = isSolo(t);
  if (!solo && !d.text.trim()) return toast(tr('Вставь текст'));
  if (!solo && !/^\d{1,2}\.\d{1,2}$/.test(d.date.trim())) return toast(tr('Дата в виде ДД.ММ, например 24.12'));
  btn.disabled = true;
  btn.replaceChildren(h('span', { class: 'spinner' }), d.photos.length || d.refs.length ? tr('Загружаю картинки…') : tr('Отправляю…'));
  try {
    const links = await uploadPhotos(d.photos);
    const refLinks = t.fields.some((f) => f.key === 'refs') ? await uploadPhotos(d.refs, 'ref-') : [];
    const L = S.cfg.fieldLabels;
    const val = { date: d.date.trim(), topic: d.topic.trim(), format: d.format, text: d.text.replace(/\s+$/, ''), spanish: d.spanish, refs: [d.refsText.trim(), refLinks.map((u, i) => `![Референс ${i + 1}](${u})`).join('\n')].filter(Boolean).join('\n\n'), photosMode: d.photosMode, photos: links.map((u, i) => `![Фото ${i + 1}](${u})`).join('\n'), notes: d.notes.trim(), ask: (d.ask || '').trim(), who: d.who, search: (d.search || '').trim(), count: d.count };
    const order = t.fields.filter((f) => f.type !== 'markdown').map((f) => f.key);
    // the runner answers in the language of the app (runner/lib/i18n.mjs reads this marker)
    const body = `<!-- content-studio:lang:${lang} -->\n\n` + order.map((k) => `### ${L[k]}\n\n${val[k] || '_No response_'}`).join('\n\n');
    const [name, about] = solo ? [val.who, shortTopic(val.ask)] : [val.date, val.topic];
    const title = `${t.titlePrefix}${name}${about ? ' · ' + about : ''}`;
    const issue = await S.gh.createIssue(title, body, [t.label]);
    delete S.drafts[t.key];
    S.issues.unshift(issue);
    toast(tr('Отправлено агенту ✨'));
    go(`#/t/${issue.number}`);
  } catch (e) {
    btn.disabled = false;
    btn.replaceChildren(icon('send'), tr('Отправить агенту'));
    toast(tr('Не вышло: {e}', { e: e.message }), 5000);
  }
}

/** The beginning of a request for the task name: one line, no links, 40 characters at most. */
function shortTopic(text) {
  const s = text.replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();
  const chars = [...s];
  if (chars.length <= 40) return s;
  const cut = chars.slice(0, 39).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > 20 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}

async function uploadPhotos(files, prefix = '') {
  if (!files.length) return [];
  const branch = S.cfg.uploadsBranch || 'uploads';
  await S.gh.ensureBranch(branch);
  const day = new Date().toISOString().slice(0, 10);
  const out = [];
  for (const [i, f] of files.entries()) {
    const ext = (f.name.match(/\.[a-z0-9]{2,5}$/i) || ['.jpg'])[0].toLowerCase();
    const name = `${prefix}${Date.now().toString(36)}-${i + 1}${ext}`;
    out.push(await S.gh.upload(f, branch, `uploads/${day}/${name}`));
  }
  return out;
}

// ---------- task ----------
function renderTask(n) {
  const issue = S.issues.find((i) => i.number === n);
  if (!issue) {
    mount(topbar(tr('Задача'), { back: '#/' }), h('div', { class: 'card empty' }, h('div', { class: 'spinner dark', style: 'margin:0 auto' })));
    S.gh.issue(n).then((i) => { S.issues.unshift(i); return S.gh.comments(n); }).then((cs) => { S.comments.set(n, cs); route(); }).catch((e) => toast(e.message));
    return;
  }
  const t = typeOf(issue);
  const st = statusOf(issue);
  const cs = S.comments.get(n);
  if (!cs) S.gh.comments(n).then((c) => { S.comments.set(n, c); if (currentRoute().n === n) route(); });
  const form = parseBody(issue.body);
  const datas = (cs || []).filter((c) => isBot(c.body)).map((c) => botData(c.body)).filter(Boolean);
  const delivery = [...datas].reverse().find((x) => x.kind === 'delivery');
  const progress = progressOf(n);
  const chevSvg = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5L10.5 8 6 12.5"/></svg>';

  const header = h('div', { class: 'card pad-lg task-head' },
    h('div', { class: 'task-head-top' },
      h('div', { class: `folder small ${folderClass(t)}` }),
      h('div', { class: 'grow' },
        h('div', { class: 'task-head-meta' }, h('div', { class: 'eyebrow' }, cfgText(t.label)), chip(st)),
        h('div', { class: 'task-head-title' }, issue.title))),
    st === 'working' || st === 'queued'
      ? h('div', { class: 'task-progress' },
        h('p', { class: 'lead' }, tr('Агент '), h('b', null, progress ? STEP_RU[progress.stage] || progress.stage : tr('скоро начнёт')), progress && progress.since ? ` · ${ago(progress.since)}` : ''),
        isSolo(t) ? h('p', { class: 'small muted', style: 'margin:8px 0 0' }, tr('Новая пачка занимает 4–6 минут, правка меньше минуты.')) : h('div', { class: 'steps' }, STEPS.map((s, i) => { const idx = progress ? STEPS.indexOf(['fix', 'revise'].includes(progress.stage) ? 'build' : progress.stage === 'photos_gen' ? 'plan' : progress.stage) : -1; return h('i', { class: i < idx ? 'on' : i === idx ? 'now' : '' }); })))
      : null,
    delivery && safeUrl(delivery.design?.edit_url || delivery.design?.view_url) ? h('a', { class: 'btn grad block mt', href: delivery.design.edit_url || delivery.design.view_url, target: '_blank', rel: 'noopener' }, tr('Открыть в Canva'), icon('ext')) : null);

  const hasExtraMeta = form.search || form.notes || form.refs;
  const yourText = h('div', { class: 'card folded-note' },
    h('details', { class: 'more' },
      h('summary', null,
        h('span', { class: 'fold-chev', html: chevSvg, 'aria-hidden': 'true' }),
        h('span', null, isSolo(t) ? [tr('Твой запрос'), form.who].filter(Boolean).join(' · ') : `${tr('Твой текст')} · ${form.date || ''}${form.photosMode ? ' · ' + cfgText(form.photosMode).split(' — ')[0] : ''}`)),
      h('div', { class: 'folded-body' },
        h('div', { class: 'pre' }, form.text || form.ask || (isSolo(t) ? tr('Без темы: агент выбирает сам.') : '')),
        hasExtraMeta ? h('div', { class: 'folded-meta' },
          form.search ? h('p', { class: 'pre' }, h('b', null, tr('Искать: ')), form.search) : null,
          form.notes ? h('p', null, h('b', null, tr('Пожелания: ')), form.notes) : null,
          form.refs ? h('div', null, h('p', null, h('b', null, tr('Референсы: ')), form.refs.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim()), photosOf(form.refs, tr('Референс'))) : null) : null,
        photosOf(form.photos || ''))));

  const items = (cs || []).map((c) => (isBot(c.body) ? botCard(c, issue) : userBubble(c))).filter(Boolean);
  mount(
    topbar('', { back: t ? `#/s/${t.key}` : '#/' }),
    h('div', { class: 'stack' }, header, yourText,
      cs ? h('div', { class: 'timeline' }, items) : h('div', { class: 'card empty' }, h('div', { class: 'spinner dark', style: 'margin:0 auto' }))),
    dockFor(issue, st));
}

function photosOf(md, name = tr('Фото')) {
  const urls = imageUrls(md);
  if (!urls.length) return null;
  const gallery = urls.map((u, i) => ({
    label: `${name} ${i + 1}`,
    load: () => resolveUrl(u),
  }));
  return h('div', { class: 'photos mt' }, urls.map((u, i) => remoteImg(u, i + 1, gallery, i)));
}
function resolveUrl(u) {
  const ref = S.gh.repo ? repoFileRef(u, S.gh.repo) : null;
  if (ref) return S.gh.fileUrl(ref.path, ref.branch);
  if (S.demo) return Promise.resolve(u);
  return Promise.reject(new Error(tr('нет доступа')));
}
function resolveFile(f) {
  return S.demo ? Promise.resolve(f.path) : S.gh.fileUrl(f.path, f.branch);
}
function remoteImg(u, num, gallery, idx) {
  const box = h('div', { class: 'photo' }, num ? h('span', { class: 'n' }, String(num)) : null);
  const ref = S.gh.repo ? repoFileRef(u, S.gh.repo) : null;
  const put = (src) => {
    box.classList.add('zoomable');
    box.prepend(h('img', { src, alt: '', loading: 'lazy' }));
    if (gallery) box.addEventListener('click', () => openLightbox(gallery, idx));
  };
  if (ref) {
    const load = () => S.gh.fileUrl(ref.path, ref.branch).then(put).catch(() => {
      const again = h('button', { class: 'btn ghost', style: 'font-size:14px;padding:8px', onclick: () => { again.remove(); load(); } }, tr('Не загрузилось. Нажми, чтобы повторить'));
      box.append(again);
    });
    load();
  }
  else if (S.demo) put(u);
  else if (safeUrl(u)) box.append(h('a', { href: u, target: '_blank', rel: 'noopener', class: 'small', style: 'padding:10px;display:block' }, tr('фото в GitHub')));
  return box;
}

function userBubble(c) {
  const text = stripMd(c.body);
  return h('div', { class: 'user-slip-wrap' },
    h('div', { class: 'bubble' }, text || null, photosOf(c.body)),
    h('div', { class: 'when' }, ago(c.created_at)));
}

function botCard(c, issue) {
  const d = botData(c.body);
  const when = h('div', { class: 'card-when' }, ago(c.updated_at || c.created_at));
  const plain = (s) => String(s || '').replace(/^[\p{Extended_Pictographic}\u23F9\u26A0\u2705\uFE0F\u200D]+\s*/gu, '');
  const chevSvg = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5L10.5 8 6 12.5"/></svg>';
  const zoomSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg>';
  if (!d) return h('div', { class: 'card' }, h('div', { class: 'pre' }, stripMd(c.body)), when);
  switch (d.kind) {
    case 'progress': {
      if (statusOf(issue) !== 'working' || progressOf(issue.number)?.since !== d.since) return null; // a finished step says nothing
      const step = (String(d.text || '').match(/^Сейчас: \*\*(.+?)(…?)\*\*\.?$/) || []).slice(1); // the runner writes it in Russian
      return h('div', { class: 'card' }, h('div', { class: 'eyebrow' }, sun(), tr('АГЕНТ')), h('p', { class: 'lead' }, step.length ? [tr('Сейчас: '), h('b', null, tr(step[0]) + step[1])] : rich(d.text || tr('Взял в работу.'))), when);
    }
    case 'plan':
      return h('div', { class: 'card pad-lg' },
        h('div', { class: 'eyebrow' }, sun(), d.edits ? tr('ФОТО ДЛЯ ПРАВОК') : tr('ПЛАН')),
        d.edits ? null : h('div', { class: 'big' }, `${d.slides} ${plural(d.slides, tr('слайд'), tr('слайда'), tr('слайдов'))}`),
        d.comment ? h('p', { class: 'lead pre' }, rich(d.comment)) : null,
        d.references && d.references.length ? h('div', { class: 'refs-block' }, h('div', { class: 'label' }, tr('Референсы из Canva')),
          h('ul', { class: 'refs' }, d.references.map((r) => h('li', null,
            h('span', { class: 'ref-idx' }, r.slide ? `[${String(r.slide).padStart(2, '0')}]` : '•'),
            h('span', { class: 'ref-body' }, `«${r.title || r.design_id}»${r.page ? tr(', стр. {n}', { n: r.page }) : ''}`, r.why ? h('span', { class: 'muted' }, ` — ${r.why}`) : null))))) : null,
        d.photo_prompts && d.photo_prompts.length ? h('div', { class: 'prompts-block' },
          h('div', { class: 'label' }, tr('Промпты для фото ({n})', { n: d.photo_prompts.length })),
          d.photo_prompts.map((p, i) => h('div', { class: 'prompt-card' },
            h('div', { class: 'prompt-tab-row' },
              h('div', { class: 'folder-tab prompt-tab' }, `${tr('Фото')} ${p.n || i + 1}${p.slide ? ` · ${tr('слайд')} ${p.slide}` : ''}`),
              h('span', { class: 'aspect' }, p.aspect || '?')),
            h('div', { class: 'prompt-body' },
              p.what ? h('p', { class: 'prompt-what' }, p.what) : null,
              h('div', { class: 'prompt' }, p.prompt),
              h('button', { class: 'btn soft block mt-s', style: 'min-height:48px;font-size:15.5px', onclick: () => copy(p.prompt) }, icon('copy'), tr('Скопировать')))))) : null,
        when);
    case 'ideas':
      return ideasCard(d, issue, when);
    case 'copy':
      return textCard(d, issue, when);
    case 'threads':
      return threadsCard(d, issue, when, c.id);
    case 'question':
      return h('div', { class: 'card pad-lg card-question' },
        h('div', { class: 'eyebrow' }, sun(), tr('ВОПРОС')),
        h('p', { class: 'question-text pre' }, d.question),
        d.comment ? h('p', { class: 'lead small pre' }, rich(d.comment)) : null,
        when);
    case 'delivery': {
      const gallery = [];
      if (d.grid) gallery.push({ label: tr('Все'), load: () => resolveFile(d.grid) });
      const slideOffset = gallery.length;
      if (d.slides && d.slides.length) {
        d.slides.forEach((s, i) => gallery.push({ label: `${tr('Слайд')} ${i + 1}`, load: () => resolveFile(s) }));
      }
      const grid = d.grid ? h('div', { class: 'preview mt', onclick: () => openLightbox(gallery, 0) }) : null;
      if (grid) {
        const mountGrid = (src) => {
          grid.append(
            h('img', { src, alt: tr('превью слайдов') }),
            h('span', { class: 'preview-zoom-hint' }, h('span', { html: zoomSvg, 'aria-hidden': 'true', style: 'display:inline-grid' }), plain(tr('🔍 Увеличить'))));
        };
        if (S.demo) mountGrid(d.grid.path);
        else S.gh.fileUrl(d.grid.path, d.grid.branch).then(mountGrid).catch(() => grid.append(h('div', { class: 'empty' }, tr('Превью не загрузилось'))));
      }
      return h('div', { class: 'card pad-lg' },
        h('div', { class: 'eyebrow' }, sun(), tr('ВЕРСИЯ {n}', { n: d.round || 1 })),
        h('div', { class: 'big' }, tr('Готово, проверь')),
        d.design && d.design.title ? h('p', { class: 'delivery-sub' }, '«', h('b', null, d.design.title), '»') : null,
        grid,
        d.slides && d.slides.length ? h('div', { class: 'slide-pills' }, d.slides.map((s, i) => h('button', { class: 'slide-pill', onclick: () => openLightbox(gallery, slideOffset + i) }, `${tr('слайд')} ${i + 1}`))) : null,
        d.comment ? h('p', { class: 'lead pre' }, rich(d.comment)) : null,
        d.blockers && d.blockers.length ? h('div', { class: 'blockers-box' }, h('div', { class: 'eyebrow' }, h('span', { class: 'eyebrow-dot', 'aria-hidden': 'true' }), plain(tr('⚠️ Ревьюер ещё видит'))), h('ul', { class: 'issue-list' }, d.blockers.map((x) => h('li', null, x)))) : null,
        d.minor && d.minor.length ? h('details', { class: 'minor-details' }, h('summary', null, h('span', { class: 'fold-chev', html: chevSvg, 'aria-hidden': 'true' }), h('span', null, tr('Мелкие замечания ({n})', { n: d.minor.length }))), h('ul', { class: 'issue-list' }, d.minor.map((x) => h('li', null, x)))) : null,
        d.rule_suggestions ? h('div', { class: 'rule-suggest' }, h('div', { class: 'eyebrow' }, sun(), plain(tr('📌 Новое правило?'))), h('div', { class: 'pre small mt-s' }, d.rule_suggestions)) : null,
        safeUrl(d.design?.edit_url || d.design?.view_url) ? h('a', { class: 'btn soft block mt', href: d.design.edit_url || d.design.view_url, target: '_blank', rel: 'noopener' }, tr('Открыть в Canva'), icon('ext')) : null,
        when);
    }
    case 'error':
      return h('div', { class: 'card pad-lg callout-wine card-error' },
        h('div', { class: 'eyebrow' }, h('span', { class: 'eyebrow-dot', 'aria-hidden': 'true' }), plain(tr('⚠️ ОШИБКА')), d.stage ? ` · ${d.stage}` : ''),
        h('p', { class: 'lead pre' }, d.message || ''),
        when);
    case 'done': {
      const now = issue.state === 'closed' && (S.comments.get(issue.number) || []).at(-1)?.id === c.id; // not an earlier acceptance
      return h('div', { class: 'card card-done' },
        h('div', { class: 'eyebrow' }, h('span', { class: 'eyebrow-ic', html: ICON.check, 'aria-hidden': 'true' }), plain(tr('✅ ПРИНЯТО'))),
        now ? h('p', { class: 'lead' }, isSolo(typeOf(issue)) ? tr('Задача закрыта. Тексты можно править и дальше.') : tr('Задача закрыта. Нужны правки? Жми «Правки» внизу: поменяю в этом же дизайне.')) : null,
        when);
    }
    case 'stopped':
      return h('div', { class: 'card card-stopped' },
        h('div', { class: 'eyebrow' }, h('span', { class: 'eyebrow-dot sq', 'aria-hidden': 'true' }), plain(tr('⏹ ОСТАНОВЛЕНО'))),
        when);
    default:
      return h('div', { class: 'card' }, h('div', { class: 'pre' }, stripMd(c.body)), when);
  }
}

// ---------- fullscreen zoomable lightbox ----------
function openLightbox(items, startIdx = 0) {
  if (!items || !items.length) return;
  document.querySelectorAll('.lb').forEach((el) => el.remove());

  let idx = Math.max(0, Math.min(items.length - 1, startIdx));
  let scale = 1, tx = 0, ty = 0;
  let loadSeq = 0;
  const MIN_S = 1, MAX_S = 5;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const titleEl = h('div', { class: 'lb-title' });
  const pctBtn = h('button', { class: 'lb-btn', 'aria-label': tr('Сбросить масштаб'), onclick: () => setZoom(1, true) }, '100%');
  const zoomOutBtn = h('button', { class: 'lb-btn', 'aria-label': tr('Уменьшить'), onclick: () => setZoom(scale / 1.5, true) }, '−');
  const zoomInBtn = h('button', { class: 'lb-btn', 'aria-label': tr('Увеличить'), onclick: () => setZoom(scale * 1.5, true) }, '+');
  const closeBtn = h('button', { class: 'lb-btn close', 'aria-label': tr('Закрыть'), onclick: close }, '×');

  const img = h('img', { class: 'lb-img', alt: '' });
  const spin = h('div', { class: 'spinner', style: 'position:absolute' });
  const prevBtn = items.length > 1 ? h('button', { class: 'lb-nav prev', 'aria-label': tr('Назад'), onclick: () => show(idx - 1) }, '‹') : null;
  const nextBtn = items.length > 1 ? h('button', { class: 'lb-nav next', 'aria-label': tr('Вперёд'), onclick: () => show(idx + 1) }, '›') : null;
  const stage = h('div', { class: 'lb-stage' }, spin, img, prevBtn, nextBtn);

  const pills = items.length > 1
    ? items.map((it, i) => h('button', { class: 'lb-pill', onclick: () => show(i) }, it.label))
    : [];
  const hint = h('div', { class: 'lb-hint' }, tr('Щипок или двойной тап — зум'));
  const bot = h('div', { class: 'lb-bot' }, pills.length ? h('div', { class: 'lb-pills' }, pills) : null, hint);

  const overlay = h('div', { class: 'lb', role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'lb-top' }, titleEl, h('div', { class: 'lb-controls' }, zoomOutBtn, pctBtn, zoomInBtn, closeBtn)),
    stage,
    bot);

  function clampPan(s, x, y) {
    if (s <= 1.001) return [0, 0];
    const sr = stage.getBoundingClientRect();
    const bw = img.offsetWidth || sr.width;
    const bh = img.offsetHeight || sr.height;
    const maxX = Math.max(0, (bw * s - sr.width) / 2);
    const maxY = Math.max(0, (bh * s - sr.height) / 2);
    return [clamp(x, -maxX, maxX), clamp(y, -maxY, maxY)];
  }

  function apply(animate = false) {
    img.classList.toggle('anim', animate);
    img.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    pctBtn.textContent = `${Math.round(scale * 100)}%`;
    stage.style.cursor = scale > 1.01 ? 'grab' : 'zoom-in';
  }

  function setZoom(nextScale, animate = false, anchorX = null, anchorY = null) {
    const prev = scale;
    const ns = clamp(nextScale, MIN_S, MAX_S);
    let nx = tx, ny = ty;
    if (ns <= 1.01) {
      nx = 0; ny = 0;
    } else if (anchorX != null && anchorY != null) {
      const sr = stage.getBoundingClientRect();
      const cx = sr.left + sr.width / 2;
      const cy = sr.top + sr.height / 2;
      const ix = (anchorX - cx - tx) / prev;
      const iy = (anchorY - cy - ty) / prev;
      nx = (anchorX - cx) - ix * ns;
      ny = (anchorY - cy) - iy * ns;
    } else {
      nx = tx * (ns / prev);
      ny = ty * (ns / prev);
    }
    scale = ns <= 1.01 ? 1 : ns;
    [tx, ty] = clampPan(scale, nx, ny);
    apply(animate);
  }

  function show(nextIdx) {
    if (nextIdx < 0 || nextIdx >= items.length) return;
    idx = nextIdx;
    scale = 1; tx = 0; ty = 0;
    apply(false);
    const it = items[idx];
    titleEl.textContent = items.length > 1 ? `${it.label} · ${idx + 1}/${items.length}` : it.label;
    pills.forEach((p, i) => p.classList.toggle('on', i === idx));
    if (pills[idx]) pills[idx].scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    if (prevBtn) prevBtn.disabled = idx === 0;
    if (nextBtn) nextBtn.disabled = idx === items.length - 1;

    const seq = ++loadSeq;
    spin.classList.remove('hidden');
    img.style.opacity = '0.25';
    Promise.resolve(it.load()).then((src) => {
      if (seq !== loadSeq) return;
      img.onload = () => {
        if (seq !== loadSeq) return;
        spin.classList.add('hidden');
        img.style.opacity = '1';
        [tx, ty] = clampPan(scale, tx, ty);
        apply(false);
      };
      img.src = src;
      if (img.complete && img.naturalWidth) img.onload();
    }).catch((e) => {
      if (seq !== loadSeq) return;
      spin.classList.add('hidden');
      toast(e.message || tr('Не удалось загрузить изображение'));
    });
  }

  // ---- touch: pinch-to-zoom, pan, double-tap, swipe ----
  let mode = null; // 'pinch' | 'pan' | 'swipe'
  let p0 = null;
  let lastTap = { t: 0, x: 0, y: 0 };
  let moved = false;

  const touchDist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const touchMid = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });

  stage.addEventListener('touchstart', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    img.classList.remove('anim');
    moved = false;
    if (e.touches.length === 2) {
      mode = 'pinch';
      const [a, b] = e.touches;
      const m = touchMid(a, b);
      p0 = { dist: Math.max(1, touchDist(a, b)), mx: m.x, my: m.y, s: scale, tx, ty };
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      mode = scale > 1.01 ? 'pan' : 'swipe';
      p0 = { x: t.clientX, y: t.clientY, tx, ty };
    }
  }, { passive: false });

  stage.addEventListener('touchmove', (e) => {
    if (!mode || !p0) return;
    e.preventDefault();
    if (mode === 'pinch' && e.touches.length === 2) {
      moved = true;
      const [a, b] = e.touches;
      const d = touchDist(a, b);
      const m = touchMid(a, b);
      const ns = clamp(p0.s * (d / p0.dist), MIN_S, MAX_S);
      const sr = stage.getBoundingClientRect();
      const cx = sr.left + sr.width / 2;
      const cy = sr.top + sr.height / 2;
      const ix = (p0.mx - cx - p0.tx) / p0.s;
      const iy = (p0.my - cy - p0.ty) / p0.s;
      scale = ns;
      [tx, ty] = clampPan(scale, (m.x - cx) - ix * ns, (m.y - cy) - iy * ns);
      apply(false);
    } else if (mode === 'pan' && e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - p0.x, dy = t.clientY - p0.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      [tx, ty] = clampPan(scale, p0.tx + dx, p0.ty + dy);
      apply(false);
    } else if (mode === 'swipe' && e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - p0.x, dy = t.clientY - p0.y;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
      if (Math.abs(dx) > Math.abs(dy)) {
        tx = dx * 0.65; ty = 0;
      } else {
        tx = 0; ty = Math.max(0, dy * 0.7);
      }
      apply(false);
    }
  }, { passive: false });

  stage.addEventListener('touchend', (e) => {
    if (e.touches.length === 1 && mode === 'pinch') {
      const t = e.touches[0];
      mode = scale > 1.01 ? 'pan' : null;
      p0 = { x: t.clientX, y: t.clientY, tx, ty };
      return;
    }
    if (e.touches.length > 0) return;
    if (mode === 'pinch') {
      if (scale < 1.05) setZoom(1, true);
      else { [tx, ty] = clampPan(scale, tx, ty); apply(true); }
    } else if (mode === 'swipe' && p0) {
      const ch = e.changedTouches[0];
      const dx = ch.clientX - p0.x, dy = ch.clientY - p0.y;
      if (!moved) {
        const now = Date.now();
        if (now - lastTap.t < 300 && Math.hypot(ch.clientX - lastTap.x, ch.clientY - lastTap.y) < 32) {
          lastTap = { t: 0, x: 0, y: 0 };
          setZoom(scale > 1.05 ? 1 : 2.5, true, ch.clientX, ch.clientY);
        } else {
          lastTap = { t: now, x: ch.clientX, y: ch.clientY };
        }
      } else if (dy > 95 && dy > Math.abs(dx) * 1.4) {
        close();
        return;
      } else if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0 && idx < items.length - 1) show(idx + 1);
        else if (dx > 0 && idx > 0) show(idx - 1);
        else { tx = 0; ty = 0; apply(true); }
      } else {
        tx = 0; ty = 0; apply(true);
      }
    } else if (mode === 'pan' && !moved && e.changedTouches[0]) {
      const ch = e.changedTouches[0];
      const now = Date.now();
      if (now - lastTap.t < 300 && Math.hypot(ch.clientX - lastTap.x, ch.clientY - lastTap.y) < 32) {
        lastTap = { t: 0, x: 0, y: 0 };
        setZoom(1, true);
      } else {
        lastTap = { t: now, x: ch.clientX, y: ch.clientY };
      }
    }
    mode = null; p0 = null;
  }, { passive: false });

  stage.addEventListener('touchcancel', () => {
    mode = null; p0 = null;
    if (scale < 1.05) setZoom(1, true);
    else { [tx, ty] = clampPan(scale, tx, ty); apply(true); }
  });

  // ---- desktop: wheel zoom, drag pan, double click, keyboard ----
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setZoom(scale * factor, false, e.clientX, e.clientY);
  }, { passive: false });

  stage.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return;
    setZoom(scale > 1.05 ? 1 : 2.5, true, e.clientX, e.clientY);
  });

  let drag = null;
  stage.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('button') || scale <= 1.01) return;
    e.preventDefault();
    img.classList.remove('anim');
    drag = { x: e.clientX, y: e.clientY, tx, ty };
    stage.style.cursor = 'grabbing';
  });
  const onMove = (e) => {
    if (!drag) return;
    [tx, ty] = clampPan(scale, drag.tx + (e.clientX - drag.x), drag.ty + (e.clientY - drag.y));
    apply(false);
  };
  const onUp = () => {
    if (!drag) return;
    drag = null;
    stage.style.cursor = scale > 1.01 ? 'grab' : 'zoom-in';
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') show(idx - 1);
    else if (e.key === 'ArrowRight') show(idx + 1);
    else if (e.key === '+' || e.key === '=') setZoom(scale * 1.4, true);
    else if (e.key === '-') setZoom(scale / 1.4, true);
    else if (e.key === '0') setZoom(1, true);
  };
  const onResize = () => { [tx, ty] = clampPan(scale, tx, ty); apply(false); };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);

  function close() {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    document.documentElement.classList.remove('lb-open');
    overlay.remove();
  }

  document.documentElement.classList.add('lb-open');
  document.body.append(overlay);
  show(idx);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast(tr('Скопировано')); return true; } catch { toast(tr('Не удалось скопировать')); return false; }
}

function dockFor(issue, st) {
  const n = issue.number;
  const section = typeOf(issue)?.key;
  const finished = st === 'done' || st === 'stopped';
  if (st === 'working' || st === 'queued') {
    return h('div', { class: 'dock' },
      h('button', { class: 'btn soft', disabled: true }, h('span', { class: 'spinner dark' }), tr('Агент работает')),
      h('button', { class: 'btn ghost', style: 'flex:none', onclick: () => confirmSend(n, 'стоп', tr('Остановить задачу?')) }, tr('Стоп')));
  }
  const open = (mode) => openComposer(issue, mode);
  const cs = S.comments.get(n) || [];
  const last = cs.length ? cs[cs.length - 1] : null;
  const isOk = !!last && !isBot(last.body) && /^(ок|ok|окей|готово|принято|прийнято|супер|усе ок|все ок)[!.\s]*$/i.test(stripMd(last.body));
  if (last && !isBot(last.body) && !(finished && isOk)) {
    const closing = st === 'review' && isOk;
    return h('div', { class: 'dock' },
      h('button', { class: 'btn soft', disabled: true }, h('span', { class: 'spinner dark' }), closing ? tr('Принято · закрываю…') : tr('Отправлено · жду агента…')),
      closing ? null : h('button', { class: 'btn ghost', style: 'flex:none', onclick: () => open(st === 'photos' ? 'photos' : st === 'question' ? 'answer' : section === 'threads' ? 'threads' : 'edits') }, tr('Дополнить')));
  }
  if (finished) {
    const answer = cs.map((c) => botData(c.body)).filter((d) => d && ANSWERS.includes(d.kind)).pop();
    const mode = section === 'threads' ? 'threads' : section === 'ideas' && answer?.kind !== 'copy' ? 'ideas' : 'edits';
    return h('div', { class: 'dock' },
      st === 'done' || answer ? h('button', { class: 'btn soft', onclick: () => open(mode) }, { threads: tr('Поправить'), ideas: tr('Другие идеи'), edits: tr('Правки') }[mode]) : null, // stopped before there was anything to edit
      h('button', { class: 'btn grad', onclick: () => go(`#/new/${section}`) }, tr('Новая задача')));
  }
  const sendOnce = (text, busy = tr('Отправляю…')) => async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.replaceChildren(h('span', { class: 'spinner' }), busy);
    try { await send(n, text); } catch { btn.disabled = false; route(); }
  };
  if (st === 'review' && section === 'threads') {
    return h('div', { class: 'dock three' },
      h('button', { class: 'btn grad', onclick: sendOnce('Дай ещё', '') }, tr('Ещё')),
      h('button', { class: 'btn soft', onclick: () => open('threads') }, tr('Поправить')),
      h('button', { class: 'btn ghost', onclick: () => confirmSend(n, 'ок', tr('Закрыть задачу? Треды останутся здесь.')) }, tr('Закрыть')));
  }
  if (st === 'review' && section === 'ideas') {
    const isText = (botData(last?.body) || {}).kind === 'copy';
    return h('div', { class: 'dock' },
      h('button', { class: 'btn soft', onclick: () => open(isText ? 'edits' : 'ideas') }, isText ? tr('Правки') : tr('Другие идеи')),
      h('button', { class: 'btn ghost', style: 'flex:none', onclick: () => confirmSend(n, 'ок', tr('Закрыть задачу? Идеи и тексты останутся здесь.')) }, tr('Закрыть')));
  }
  if (st === 'review') return h('div', { class: 'dock' }, h('button', { class: 'btn soft', onclick: () => open('edits') }, tr('Правки')), h('button', { class: 'btn grad', onclick: sendOnce('ок') }, icon('check'), tr('Всё ок')));
  if (st === 'photos') return h('div', { class: 'dock' }, h('button', { class: 'btn grad', onclick: () => open('photos') }, tr('Прислать фото')));
  if (st === 'question') return h('div', { class: 'dock' }, h('button', { class: 'btn grad', onclick: () => open('answer') }, tr('Ответить')));
  if (st === 'error') return h('div', { class: 'dock' }, h('button', { class: 'btn soft', onclick: () => confirmSend(n, 'заново', tr('Начать с нуля?')) }, tr('Заново')), h('button', { class: 'btn grad', onclick: sendOnce(tr('повтори этап')) }, tr('Повторить')));
  return null;
}

function openComposer(issue, mode, text = '') {
  const n = issue.number;
  const opened = document.querySelector('.dock textarea');
  if (text && opened) { // the sheet is already open with something typed: add the next thread below
    const old = opened.value.trimEnd();
    opened.value = !old || /^Тред \d+:$/.test(old) ? text : `${old}\n${text}`;
    opened.focus();
    return opened.setSelectionRange(opened.value.length, opened.value.length);
  }
  const photos = [];
  const title = { edits: tr('Что поправить?'), photos: tr('Фото по порядку'), answer: tr('Твой ответ'), ideas: tr('Что придумать?'), threads: tr('Что поправить?') }[mode];
  const ta = h('textarea', { class: 'textarea sm', 'aria-label': title, placeholder: mode === 'ideas' ? tr('Попроси другие идеи, напиши свою тему или добавь скрины') : mode === 'threads' ? tr('Напиши, что изменить, дай свою тему или добавь скрины') : mode === 'photos' ? (typeOf(issue)?.fields.find((f) => f.id === 'photos_mode')?.options?.includes(S.cfg.photoModes.generate) ? tr('Можно без текста. Или: «без фото на 3», «сгенерируй сам»') : tr('Можно частями. Или напиши: «другой промпт на 3»')) : tr('Пиши обычным текстом…') });
  ta.value = text;
  const box = h('div');
  const redraw = () => box.replaceChildren(photoPicker(photos, redraw));
  redraw();
  const btn = h('button', { class: 'btn grad block mt', onclick: async () => {
    if ((!ta.value.trim() || /^Тред \d+:$/.test(ta.value.trim())) && !photos.length) return toast(tr('Напиши текст или добавь фото'));
    btn.disabled = true; btn.replaceChildren(h('span', { class: 'spinner' }), photos.length ? tr('Загружаю фото…') : tr('Отправляю…'));
    try {
      const links = await uploadPhotos(photos);
      const body = [ta.value.trim(), ...links.map((u, i) => `![Фото ${i + 1}](${u})`)].filter(Boolean).join('\n\n');
      await send(n, body, true);
      sheet.remove();
    } catch (e) { btn.disabled = false; btn.replaceChildren(icon('send'), tr('Отправить')); toast(e.message, 5000); }
  } }, icon('send'), tr('Отправить'));
  const sheet = h('div', { class: 'dock composer-sheet' },
    h('div', { class: 'composer-head' }, h('div', { class: 'composer-title' }, title), h('button', { class: 'btn ghost', onclick: () => { sheet.remove(); route(); } }, tr('Отмена'))),
    ta, box, btn);
  document.querySelectorAll('.dock').forEach((d) => d.remove());
  $app().append(sheet);
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
}

async function confirmSend(n, text, q) { if (confirm(q)) await send(n, text); }
/** Edits under a finished task put it back in the queue. The runner reads such comments anyway, so a failure here is not an error. */
async function reopen(n) {
  if (S.issues.find((i) => i.number === n)?.state !== 'closed') return;
  try {
    const opened = await S.gh.reopen(n);
    S.issues = S.issues.map((i) => (i.number === n ? opened : i));
  } catch { /* it opens by itself when the agent comes */ }
}
async function send(n, body, quiet) {
  try {
    const c = await S.gh.comment(n, body);
    S.comments.set(n, [...(S.comments.get(n) || []), c]);
    await reopen(n);
    if (!quiet) toast(tr('Отправлено'));
    else toast(tr('Отправлено агенту ✨'));
    route();
  } catch (e) { toast(tr('Не вышло: {e}', { e: e.message }), 5000); throw e; }
}

// ---------- settings / login ----------
// GitHub fills in the name, the term and the two permissions from this link; the person only picks the repository.
const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?name=Content+Studio&description=Content+Studio+app&expires_in=366&issues=write&contents=write';
function renderLogin(err) {
  const noAuto = { autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' };
  const repo = h('input', { class: 'input', placeholder: tr('владелец/репозиторий'), value: localStorage.getItem(LS.repo) || '', ...noAuto });
  const token = h('input', { class: 'input', type: 'password', placeholder: 'github_pat_…', ...noAuto });
  const show = h('button', { class: 'btn ghost', style: 'flex:none;padding:6px 10px;min-height:44px;font-size:15px', onclick: () => { token.type = token.type === 'password' ? 'text' : 'password'; show.textContent = token.type === 'password' ? tr('показать') : tr('скрыть'); } }, tr('показать'));
  const hint = h('p', { class: 'small', style: 'margin:0;color:var(--err)' });
  const btn = h('button', { class: 'btn grad block mt', onclick: async () => {
    const tok = cleanToken(token.value);
    const rep = repo.value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '').replace(/\.git$/, '');
    hint.textContent = '';
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(tok)) {
      hint.textContent = tok
        ? tr('Это не похоже на токен: он начинается с github_pat_ и длиной около 90 символов (сейчас {n}). Скопируй его целиком кнопкой копирования на странице GitHub сразу после создания.', { n: tok.length })
        : tr('Вставь токен.');
      return;
    }
    if (!/^[^/\s]+\/[^/\s]+$/.test(rep)) { hint.textContent = tr('Репозиторий пишется как владелец/название, например anna-design/my-content-studio.'); return; }
    btn.disabled = true; btn.replaceChildren(h('span', { class: 'spinner' }), tr('Проверяю…'));
    try {
      const gh = new GitHub(tok, rep);
      await gh.repoInfo();
      await gh.config();
      localStorage.setItem(LS.token, tok);
      localStorage.setItem(LS.repo, rep);
      location.hash = '#/';
      location.reload();
    } catch (e) {
      btn.disabled = false; btn.replaceChildren(tr('Подключить'));
      hint.textContent = e.status === 401
        ? tr('GitHub не узнал токен (401): он скопирован не целиком, с лишними символами или уже удалён. Создай новый и скопируй его кнопкой копирования сразу после создания — GitHub показывает токен только один раз.')
        : e.status === 404 || e.status === 403
          ? tr('Токен работает, но не видит репозиторий {rep} ({code}). Проверь в настройках токена: Repository access → Only select repositories → {rep}; Permissions → Issues и Contents: Read and write.', { rep, code: e.status })
          : tr('Не подключилось: {e}', { e: e.message });
    }
  } }, tr('Подключить'));
  mount(
    h('div', { style: 'max-width:560px;margin:0 auto' },
      topbar(h('span', null, tr('Студия'), h('span', { class: 'soft' }, tr(' контента')))),
      h('div', { class: 'stack' },
        h('div', { class: 'card live is-login' }, h('div', { class: 'wash' }), h('div', { class: 'clock' }, tr('Привет')),
          h('div', { class: 'sheet' }, h('div', { class: 'eyebrow' }, sun(), tr('ОДИН РАЗ НА УСТРОЙСТВЕ')), h('p', { class: 'lead' }, tr('Подключи '), h('b', null, tr('GitHub-токен')), tr(' — он хранится только в этом браузере.')))),
        err ? h('div', { class: 'card' }, h('p', { class: 'lead', style: 'margin:0;color:var(--err)' }, err)) : null,
        h('div', { class: 'card pad-lg stack' },
          h('div', { class: 'field' }, h('label', null, tr('Репозиторий')), repo),
          h('div', { class: 'field' }, h('div', { class: 'row' }, h('label', { class: 'grow label' }, tr('Токен')), show), token, hint),
          h('details', { class: 'more' }, h('summary', null, tr('Как сделать токен')),
            h('ol', { class: 'lead small', style: 'padding-left:20px' },
              h('li', null, tr('Открой '), h('a', { href: TOKEN_URL, target: '_blank', rel: 'noopener' }, 'github.com → Fine-grained token'), '.'),
              h('li', null, 'Repository access → ', h('b', null, 'Only select repositories'), tr(' → выбери репозиторий студии.')),
              h('li', null, 'Permissions → Repository: ', h('b', null, 'Issues — Read and write'), ', ', h('b', null, 'Contents — Read and write'), '.'),
              h('li', null, tr('Generate token → скопируй и вставь сюда.')))),
          btn),
        langSeg(),
        h('a', { class: 'btn ghost block', href: '?demo' }, tr('Посмотреть демо без входа')))));
}

/** Tokens pasted on phones often carry spaces, line breaks, zero-width characters or a "Bearer " prefix. */
function cleanToken(value) {
  return String(value || '')
    .replace(/[\s​-‍⁠﻿]/g, '')
    .replace(/^bearer/i, '')
    .replace(/^["'«“]+|["'»”]+$/g, '');
}

const BG_PRESETS = [
  { id: 'default', label: tr('Бумага'), style: 'background:#eee7db url(img/paper.webp) center/cover' },
  { id: 'satin', label: tr('Винный шёлк'), dark: true, style: 'background:#35060f url(img/satin.webp) center/cover' },
  { id: 'linen', label: tr('Лён'), style: 'background:#e7dfd1 url(img/linen.webp) center/cover' },
  { id: 'pink', label: tr('Пудровый'), style: 'background:linear-gradient(155deg,#f0dce0,#dfb9c2)' },
  { id: 'midnight', label: tr('Винная ночь'), dark: true, style: 'background:radial-gradient(circle at 25% 20%,#5a1020,#19070b 75%)' },
];
const LEGACY_BG = { silk: 'satin', lavender: 'pink', mint: 'linen' };
const resolveBg = (id, hasPhoto) => {
  if (id === 'photo' && hasPhoto) return 'photo';
  const mapped = LEGACY_BG[id] || id;
  return BG_PRESETS.some((p) => p.id === mapped) ? mapped : 'default';
};

function resizeImageDataUrl(file, { maxSide = 1200, square = false, quality = 0.82 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
        let dw, dh;
        if (square) {
          const side = Math.min(sw, sh);
          sx = Math.round((sw - side) / 2);
          sy = Math.round((sh - side) / 2);
          sw = sh = side;
          dw = dh = Math.min(maxSide, side);
        } else {
          const scale = Math.min(1, maxSide / Math.max(sw, sh));
          dw = Math.max(1, Math.round(sw * scale));
          dh = Math.max(1, Math.round(sh * scale));
        }
        const c = document.createElement('canvas');
        c.width = dw; c.height = dh;
        c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
        resolve(c.toDataURL('image/jpeg', quality));
      } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(tr('Не удалось прочитать картинку'))); };
    img.src = url;
  });
}

// ---------- avatar cropper ----------
const AVATAR = { size: 512, srcSide: 1000, maxZoom: 4 };
const AVATAR_KEYS = [LS.avatar, LS.avatarSrc, LS.avatarCrop];

/** Part of an image as a JPEG data URL; transparent pictures get a white background, as in the cropper. */
function drawJpeg(img, sx, sy, sw, sh, dw, dh, quality) {
  const c = h('canvas', { width: dw, height: dh });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, dw, dh);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
  return c.toDataURL('image/jpeg', quality);
}

/** Throws when the avatar does not fit (the previous one stays). `src` is the copy for a later re-crop; it is optional. */
function saveAvatar(data, src, crop) {
  const oldSrc = localStorage.getItem(LS.avatarSrc);
  try { localStorage.setItem(LS.avatar, data); } catch (e) {
    if (!src || !oldSrc) throw e;
    // the copy of the previous photo is about to go anyway: free its place and try once more
    localStorage.removeItem(LS.avatarSrc);
    try { localStorage.setItem(LS.avatar, data); } catch (e2) {
      try { localStorage.setItem(LS.avatarSrc, oldSrc); } catch { /* the avatar itself is intact */ }
      throw e2;
    }
  }
  localStorage.removeItem(LS.avatarCrop);
  if (src) localStorage.removeItem(LS.avatarSrc);
  try {
    if (src) localStorage.setItem(LS.avatarSrc, src);
    localStorage.setItem(LS.avatarCrop, JSON.stringify(crop));
  } catch { /* no room for the copy: «Изменить кадр» is not offered, or it opens centred */ }
}

function savedAvatarCrop() {
  try {
    const c = JSON.parse(localStorage.getItem(LS.avatarCrop));
    if ([c.x, c.y, c.zoom].every(Number.isFinite)) return c;
  } catch { /* nothing saved */ }
  return null;
}

/** Choose the visible part of the profile photo: a new file, or (without a file) the saved copy of the current one. */
function openAvatarCropper(file) {
  if (document.querySelector('.crop')) return;
  const url = file ? URL.createObjectURL(file) : localStorage.getItem(LS.avatarSrc);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const backId = document.activeElement && document.activeElement.id;
  // the crop square in photo pixels: its centre and the zoom (1 = the square just fits into the photo)
  let nw = 0, nh = 0, cx = 0, cy = 0, zoom = 1;
  let changed = !!file;
  let ready = false, closed = false;

  const img = h('img', { class: 'crop-img hidden', alt: '', draggable: 'false' });
  const spin = h('div', { class: 'spinner' });
  const ring = h('div', { class: 'crop-ring' });
  const stage = h('div', { class: 'crop-stage', tabindex: '0', role: 'group', 'aria-label': tr('Фото профиля'), 'aria-describedby': 'crop-hint' }, img, ring, spin);
  const slider = h('input', { type: 'range', class: 'crop-range', min: 1, max: AVATAR.maxZoom, step: 0.01, value: 1, disabled: true, 'aria-label': tr('Масштаб'), oninput: () => setZoom(Number(slider.value)) });
  const okBtn = h('button', { class: 'btn grad', disabled: true, onclick: done }, tr('Готово'));
  const sheet = h('div', { class: 'crop-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'crop-title', tabindex: '-1' },
    stage,
    h('div', { class: 'crop-side' },
      h('div', { class: 'crop-title', id: 'crop-title' }, tr('Фото профиля')),
      h('div', { class: 'small muted', id: 'crop-hint' }, tr('Двигай фото, меняй масштаб щипком или ползунком')),
      h('div', { class: 'crop-zoom' }, icon('img'), slider, icon('img', 'lg')),
      h('div', { class: 'crop-btns' }, h('button', { class: 'btn soft', onclick: () => close() }, tr('Отмена')), okBtn)));
  const overlay = h('div', { class: 'crop' }, sheet);

  const side = (z = zoom) => Math.min(nw, nh) / z; // crop square, photo pixels
  const pxPer = (z = zoom) => ring.getBoundingClientRect().width / side(z); // screen pixels per photo pixel

  function render() {
    if (!ready) return;
    // whole-pixel layout size, the rest goes into the scale: browsers round it, and at 4x that would show
    const base = pxPer(1), k = pxPer(), mid = stage.getBoundingClientRect().width / 2;
    const w = Math.max(1, Math.round(nw * base)), hh = Math.max(1, Math.round(nh * base));
    img.style.width = `${w}px`;
    img.style.height = `${hh}px`;
    img.style.transform = `translate(${mid - cx * k}px, ${mid - cy * k}px) scale(${(nw * k) / w}, ${(nh * k) / hh})`;
    slider.value = zoom;
    slider.setAttribute('aria-valuetext', `${Math.round(zoom * 100)}%`);
  }
  function setCrop(x, y, z) {
    const before = `${cx} ${cy} ${zoom}`;
    zoom = clamp(z, 1, AVATAR.maxZoom);
    const half = side() / 2;
    cx = clamp(x, half, nw - half);
    cy = clamp(y, half, nh - half);
    if (before !== `${cx} ${cy} ${zoom}`) changed = true;
    render();
  }
  /** Zoom around a point given in screen pixels from the centre of the circle. */
  function setZoom(z, at = { x: 0, y: 0 }) {
    if (!ready) return;
    const next = clamp(z, 1, AVATAR.maxZoom);
    const k0 = pxPer(), k1 = pxPer(next);
    setCrop(cx + at.x / k0 - at.x / k1, cy + at.y / k0 - at.y / k1, next);
  }
  const fromCentre = (e) => { const r = ring.getBoundingClientRect(); return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }; };

  // one finger or the mouse moves, two fingers move and zoom; every added or lifted finger starts a new gesture
  const fingers = new Map();
  let from = null;
  function pose() {
    const p = [...fingers.values()].slice(0, 2);
    const a = p[0], b = p[1] || a;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  const restart = () => { from = fingers.size ? { ...pose(), cx, cy, zoom } : null; stage.classList.toggle('drag', !!from); };
  stage.addEventListener('pointerdown', (e) => {
    if (!ready || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try { stage.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    fingers.set(e.pointerId, fromCentre(e));
    restart();
  });
  stage.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, fromCentre(e));
    const now = pose();
    const z = clamp(from.dist > 0 ? from.zoom * (now.dist / from.dist) : from.zoom, 1, AVATAR.maxZoom);
    const k0 = pxPer(from.zoom), k1 = pxPer(z);
    setCrop(from.cx + from.x / k0 - now.x / k1, from.cy + from.y / k0 - now.y / k1, z);
  });
  const lift = (e) => { if (fingers.delete(e.pointerId)) restart(); };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => stage.addEventListener(t, lift));
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dy = clamp(e.deltaY * (e.deltaMode ? 33 : 1), -120, 120);
    setZoom(zoom * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.002)), fromCentre(e)); // ctrlKey = pinch on a trackpad
    if (from) restart();
  }, { passive: false });
  stage.addEventListener('keydown', (e) => {
    const step = 12 / (ready ? pxPer() : 1);
    const move = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!ready || !(move || '+=-'.includes(e.key))) return;
    e.preventDefault();
    if (move) setCrop(cx + move[0], cy + move[1], zoom);
    else setZoom(e.key === '-' ? zoom / 1.15 : zoom * 1.15);
  });

  // no page scroll, and no flick: after a quick flick Chrome swallows the next tap, i.e. the first press on «Готово»
  overlay.addEventListener('touchmove', (e) => { if (e.target !== slider) e.preventDefault(); }, { passive: false });
  // a drag that started on the photo and ended outside the sheet must not close it
  let downOutside = false;
  overlay.addEventListener('pointerdown', (e) => { downOutside = e.target === overlay; });
  overlay.addEventListener('click', (e) => { if (e.target === overlay && downOutside) close(); });
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  const onHash = () => close();
  const resized = new ResizeObserver(() => { render(); if (from) restart(); });

  function close() {
    if (closed) return;
    closed = true;
    resized.disconnect();
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', onHash);
    document.documentElement.classList.remove('lb-open');
    $app().inert = false;
    overlay.remove();
    img.removeAttribute('src');
    if (file) URL.revokeObjectURL(url);
    refocus();
  }
  function refocus() { const el = backId && document.getElementById(backId); if (el) el.focus({ preventScroll: true }); }

  function done() {
    if (!ready || closed) return;
    if (!changed) return close();
    try {
      const s = side();
      const out = clamp(Math.round(s * 2), 1, AVATAR.size); // a tiny photo is enlarged twice at most
      const data = drawJpeg(img, cx - s / 2, cy - s / 2, s, s, out, out, 0.88);
      let copy = null;
      if (file) {
        const k = Math.min(1, AVATAR.srcSide / Math.max(nw, nh));
        const w = Math.max(1, Math.round(nw * k)), hh = Math.max(1, Math.round(nh * k));
        copy = drawJpeg(img, 0, 0, nw, nh, w, hh, 0.82);
      }
      try {
        saveAvatar(data, copy, { x: cx / nw, y: cy / nh, zoom });
        toast(tr('Фото профиля обновлено'));
      } catch {
        toast(tr('В памяти браузера нет места — фото не сохранилось.') + (localStorage.getItem(LS.bgPhoto) ? ` ${tr('Можно сбросить своё фото фона и попробовать ещё раз.')}` : ''), 6000);
      }
    } catch { toast(tr('Не удалось сохранить фото')); }
    close();
    renderSettings();
    refocus();
  }

  img.onload = () => {
    if (closed) return;
    nw = img.naturalWidth; nh = img.naturalHeight;
    if (!nw || !nh) return img.onerror();
    spin.remove();
    img.classList.remove('hidden');
    ready = true;
    slider.disabled = okBtn.disabled = false;
    const c = (!file && savedAvatarCrop()) || { x: 0.5, y: 0.5, zoom: 1 };
    setCrop(c.x * nw, c.y * nh, c.zoom);
    changed = !!file;
  };
  img.onerror = () => {
    if (closed) return;
    close();
    toast(tr('Не получилось открыть этот файл. Выбери фото в формате JPG или PNG.'), 5000);
    if (!file) { localStorage.removeItem(LS.avatarSrc); localStorage.removeItem(LS.avatarCrop); renderSettings(); } // the copy is damaged
  };

  window.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', onHash);
  document.documentElement.classList.add('lb-open');
  $app().inert = true;
  document.body.append(overlay);
  resized.observe(stage);
  sheet.focus({ preventScroll: true });
  img.src = url;
}

const langSeg = () => h('div', { class: 'seg two' }, Object.entries(LANGS).map(([k, l]) => h('button', { class: `opt ${lang === k ? 'on' : ''}`, onclick: () => { if (lang !== k) { setLang(k); location.reload(); } } }, l)));

// ---------- web push notifications ----------
const PUSH = { ready: false, busy: false, reg: null, vapidKey: null, sub: null, status: 'loading', initPromise: null };

function clearBadge() {
  try { if (typeof navigator.clearAppBadge === 'function') navigator.clearAppBadge().catch(() => {}); } catch { /* ignore */ }
}
const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => Boolean(navigator.standalone || matchMedia?.('(display-mode: standalone)')?.matches);

function b64UrlToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function bytesToB64Url(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function endpointId(endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(endpoint)));
  return [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function extractSubPayload(sub) {
  const j = typeof sub.toJSON === 'function' ? sub.toJSON() : {};
  const p256dh = j?.keys?.p256dh || (sub.getKey?.('p256dh') ? bytesToB64Url(sub.getKey('p256dh')) : '');
  const auth = j?.keys?.auth || (sub.getKey?.('auth') ? bytesToB64Url(sub.getKey('auth')) : '');
  return { endpoint: sub.endpoint, keys: { p256dh, auth }, lang, createdAt: new Date().toISOString() };
}
function subVapidKey(sub) {
  const raw = sub?.options?.applicationServerKey;
  return raw ? bytesToB64Url(raw) : (localStorage.getItem(LS.pushKey) || null);
}
function detectPushEnv() {
  if (S.demo) return 'demo';
  if (isIos() && !isStandalone()) return 'need-pwa';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'ok';
}

async function syncPushFile(sub) {
  const payload = extractSubPayload(sub);
  const id = await endpointId(payload.endpoint);
  const path = `push/sub-${id}.json`;
  const existing = await S.gh.readFile(path, 'push').catch(() => null);
  if (existing) {
    try {
      const saved = JSON.parse(existing.text);
      if (saved.endpoint === payload.endpoint && saved.keys?.p256dh === payload.keys.p256dh && saved.keys?.auth === payload.keys.auth && saved.lang === payload.lang) {
        try { localStorage.setItem(LS.pushKey, PUSH.vapidKey || ''); localStorage.setItem(LS.pushSubId, id); } catch { /* ignore */ }
        return;
      }
    } catch { /* rewrite malformed file */ }
  } else {
    await S.gh.ensureBranch('push');
  }
  await S.gh.writeFile(path, JSON.stringify(payload, null, 2) + '\n', existing?.sha || null, `sync push sub ${id}`, 'push');
  try { localStorage.setItem(LS.pushKey, PUSH.vapidKey || ''); localStorage.setItem(LS.pushSubId, id); } catch { /* ignore */ }
}

async function deletePushFile(id) {
  if (!id || !S.gh) return;
  const path = `push/sub-${id}.json`;
  const existing = await S.gh.readFile(path, 'push').catch(() => null);
  if (existing?.sha) await S.gh.deleteFile(path, existing.sha, `remove push sub ${id}`, 'push');
}

function updatePushCard() {
  const cur = document.getElementById('push-card');
  if (cur) cur.replaceWith(pushCard());
}

/** Preload SW registration and VAPID key so the tap handler can call requestPermission() synchronously (iOS gesture requirement). */
function initPush({ force = false } = {}) {
  if (PUSH.initPromise && !force) return PUSH.initPromise;
  PUSH.initPromise = (async () => {
    const env = detectPushEnv();
    if (env !== 'ok') {
      PUSH.status = env;
      PUSH.ready = true;
      updatePushCard();
      return;
    }
    if (force) { PUSH.status = 'loading'; updatePushCard(); }
    let reg;
    try {
      const registered = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      reg = await Promise.race([
        navigator.serviceWorker.ready.catch(() => registered),
        new Promise((r) => setTimeout(() => r(registered), 2000)),
      ]) || registered;
    } catch {
      PUSH.status = 'unsupported';
      PUSH.ready = true;
      updatePushCard();
      return;
    }
    PUSH.reg = reg;

    let keyFile = null;
    try { keyFile = await S.gh.readFile('push/key.json', 'push'); } catch { /* 404 or offline */ }
    let publicKey = null;
    if (keyFile) {
      try { publicKey = JSON.parse(keyFile.text)?.publicKey || null; } catch { /* malformed */ }
    }
    if (!publicKey) {
      PUSH.vapidKey = null;
      PUSH.status = 'no-key';
      PUSH.ready = true;
      updatePushCard();
      return;
    }
    PUSH.vapidKey = publicKey;

    if (Notification.permission === 'denied') {
      PUSH.sub = null;
      PUSH.status = 'denied';
      PUSH.ready = true;
      updatePushCard();
      return;
    }

    let sub = null;
    try { sub = await reg.pushManager.getSubscription(); } catch { sub = null; }
    if (Notification.permission === 'granted' && sub) {
      try {
        const curKey = subVapidKey(sub);
        if (curKey && curKey !== publicKey) {
          const oldId = await endpointId(sub.endpoint);
          await sub.unsubscribe().catch(() => {});
          await deletePushFile(oldId).catch(() => {});
          sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64UrlToBytes(publicKey) });
          await syncPushFile(sub);
        } else {
          await syncPushFile(sub);
        }
      } catch { /* silent sync will retry next open */ }
    }
    PUSH.sub = sub;
    PUSH.status = sub && Notification.permission === 'granted' ? 'on' : 'off';
    PUSH.ready = true;
    updatePushCard();
  })();
  return PUSH.initPromise;
}

function enablePush(btn) {
  if (S.demo) {
    toast(tr('В демо уведомления не включаются — они работают после входа с GitHub-токеном.'), 4500);
    return;
  }
  if (PUSH.busy || !PUSH.vapidKey || !PUSH.reg) return;
  // Must stay synchronous inside the click handler (no await before requestPermission) for iOS Safari.
  const permPromise = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
  PUSH.busy = true;
  btn.disabled = true;
  btn.replaceChildren(h('span', { class: 'spinner' }), tr('Включаю…'));
  (async () => {
    try {
      const perm = await permPromise;
      if (perm !== 'granted') {
        PUSH.status = perm === 'denied' ? 'denied' : 'off';
        return;
      }
      let sub = await PUSH.reg.pushManager.getSubscription();
      if (sub && subVapidKey(sub) && subVapidKey(sub) !== PUSH.vapidKey) {
        const oldId = await endpointId(sub.endpoint);
        await sub.unsubscribe().catch(() => {});
        await deletePushFile(oldId).catch(() => {});
        sub = null;
      }
      if (!sub) {
        sub = await PUSH.reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64UrlToBytes(PUSH.vapidKey),
        });
      }
      await syncPushFile(sub);
      PUSH.sub = sub;
      PUSH.status = 'on';
      toast(tr('Уведомления включены — скоро придёт пробное'), 3600);
    } catch (e) {
      toast(tr('Не удалось включить уведомления: {e}', { e: e.message || e }), 5000);
      PUSH.status = Notification.permission === 'denied' ? 'denied' : 'off';
    } finally {
      PUSH.busy = false;
      updatePushCard();
    }
  })();
}

async function disablePush(btn) {
  if (PUSH.busy) return;
  PUSH.busy = true;
  btn.disabled = true;
  btn.replaceChildren(h('span', { class: 'spinner dark' }), tr('Выключаю…'));
  try {
    const sub = PUSH.sub || (PUSH.reg && await PUSH.reg.pushManager.getSubscription());
    const id = sub ? await endpointId(sub.endpoint) : localStorage.getItem(LS.pushSubId);
    if (sub) await sub.unsubscribe();
    if (id) await deletePushFile(id).catch(() => {});
    PUSH.sub = null;
    PUSH.status = 'off';
    localStorage.removeItem(LS.pushKey);
    localStorage.removeItem(LS.pushSubId);
    toast(tr('Уведомления выключены'));
  } catch (e) {
    toast(tr('Не удалось выключить уведомления: {e}', { e: e.message || e }), 5000);
  } finally {
    PUSH.busy = false;
    updatePushCard();
  }
}

async function unsubscribeOnLogout() {
  if (S.demo) return;
  const work = (async () => {
    try {
      const reg = PUSH.reg || (navigator.serviceWorker && await navigator.serviceWorker.getRegistration('./'));
      const sub = PUSH.sub || (reg && reg.pushManager && await reg.pushManager.getSubscription());
      const id = sub ? await endpointId(sub.endpoint) : localStorage.getItem(LS.pushSubId);
      if (id && S.gh) await deletePushFile(id).catch(() => {});
      if (sub) await sub.unsubscribe().catch(() => {});
    } catch { /* logout must never be blocked */ }
    localStorage.removeItem(LS.pushKey);
    localStorage.removeItem(LS.pushSubId);
  })();
  await Promise.race([work, new Promise((r) => setTimeout(r, 3000))]);
}

function pushCard() {
  const st = PUSH.status;
  const head = (badge) => h('div', { class: 'row', style: 'justify-content:space-between;gap:10px' },
    h('div', { class: 'eyebrow' }, sun(), tr('УВЕДОМЛЕНИЯ')),
    badge || null);
  const note = (text) => h('p', { class: 'lead', style: 'margin-top:8px' }, text);

  if (st === 'on') {
    const btn = h('button', { class: 'btn soft block mt', onclick: () => disablePush(btn) }, tr('Выключить'));
    return h('div', { id: 'push-card', class: 'card pad-lg' },
      head(h('span', { class: 'chip s-done' }, h('span', { class: 'chip-ic', html: ICON.check, 'aria-hidden': 'true' }), tr('включены'))),
      note(tr('Придут на телефон, когда агент закончит или спросит тебя.')),
      btn);
  }
  if (st === 'off' || st === 'demo') {
    const btn = h('button', { class: 'btn grad block mt', onclick: () => enablePush(btn) }, tr('Включить'));
    return h('div', { id: 'push-card', class: 'card pad-lg' },
      head(),
      note(tr('Придут на телефон, когда агент закончит или спросит тебя.')),
      btn);
  }
  if (st === 'denied') {
    return h('div', { id: 'push-card', class: 'card pad-lg' },
      head(h('span', { class: 'chip s-error' }, h('span', { class: 'chip-dot', 'aria-hidden': 'true' }), tr('выключены'))),
      note(tr('Разрешение не выдано. На iPhone открой Настройки → Уведомления → Студия и включи «Допуск уведомлений».')));
  }
  if (st === 'need-pwa') {
    return h('div', { id: 'push-card', class: 'card pad-lg' },
      head(),
      note(tr('На iPhone уведомления работают только с экрана Домой: нажми «Поделиться» → «На экран Домой», потом открой приложение оттуда.')));
  }
  if (st === 'unsupported') {
    return h('div', { id: 'push-card', class: 'card pad-lg' },
      head(),
      note(tr('Этот браузер не поддерживает уведомления.')));
  }
  if (st === 'no-key') {
    return h('div', { id: 'push-card', class: 'card pad-lg' },
      head(),
      note(tr('Компьютер ещё не включил уведомления — запусти раннер на ПК и проверь снова.')),
      h('button', { class: 'btn soft sm mt', onclick: () => initPush({ force: true }) }, tr('Проверить ещё раз')));
  }
  return h('div', { id: 'push-card', class: 'card pad-lg' },
    head(),
    note(tr('Придут на телефон, когда агент закончит или спросит тебя.')),
    h('button', { class: 'btn soft block mt', disabled: true }, h('span', { class: 'spinner dark' }), tr('Проверяю уведомления…')));
}

function renderSettings() {
  if (!PUSH.ready || (PUSH.status === 'denied' && typeof Notification !== 'undefined' && Notification.permission !== 'denied')) {
    initPush({ force: PUSH.ready });
  }
  const theme = localStorage.getItem(LS.theme) || 'auto';
  const bgPhoto = localStorage.getItem(LS.bgPhoto);
  const bg = resolveBg(localStorage.getItem(LS.bg) || 'default', !!bgPhoto);
  const hasAvatar = !!localStorage.getItem(LS.avatar);

  const avatarInput = h('input', {
    type: 'file', accept: 'image/*', class: 'hidden',
    onchange: (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = ''; // so that the same file can be chosen again
      if (f) openAvatarCropper(f);
    },
  });

  const bgInput = h('input', {
    type: 'file', accept: 'image/*', class: 'hidden',
    onchange: async (e) => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try {
        const data = await resizeImageDataUrl(f, { maxSide: 1200, square: false, quality: 0.78 });
        localStorage.setItem(LS.bgPhoto, data);
        localStorage.setItem(LS.bg, 'photo');
        applyTheme();
        toast(tr('Фон обновлён'));
        renderSettings();
      } catch {
        toast(tr('Фото слишком тяжёлое для памяти браузера — попробуй другое'));
      }
    },
  });

  const photoSwatch = h('button', {
    class: `bg-swatch ${bg === 'photo' && bgPhoto ? 'on dark-lbl' : 'dark-lbl'}`,
    style: bgPhoto ? `background-image:url(${bgPhoto})` : 'background:linear-gradient(145deg,#d9c5a8,#b36a76,#5b1019)',
    onclick: () => (bgPhoto && bg !== 'photo' ? (localStorage.setItem(LS.bg, 'photo'), applyTheme(), renderSettings()) : bgInput.click()),
  }, h('span', null, bgPhoto ? tr('Своё фото') : tr('+ Своё фото')));

  mount(
    topbar(tr('Настройки'), { back: '#/' }),
    h('div', { class: 'stack' },
      h('div', { class: 'card pad-lg' },
        h('div', { class: 'row', style: 'gap:16px' }, avatarEl(),
          h('div', { class: 'grow', style: 'min-width:0' },
            h('div', { class: 'eyebrow' }, S.demo ? tr('ДЕМО') : tr('ПОДКЛЮЧЕНО')),
            h('div', { class: 'settings-repo ellipsis' }, S.demo ? 'demo/content-studio' : S.gh.repo))),
        h('div', { class: 'btn-row mt' },
          avatarInput,
          h('button', { class: 'btn soft sm', id: 'avatar-pick', onclick: () => avatarInput.click() }, hasAvatar ? tr('Сменить фото') : tr('Загрузить фото')),
          hasAvatar && localStorage.getItem(LS.avatarSrc) ? h('button', { class: 'btn soft sm', id: 'avatar-crop', onclick: () => openAvatarCropper() }, tr('Изменить кадр')) : null,
          hasAvatar ? h('button', { class: 'btn ghost sm', onclick: () => { AVATAR_KEYS.forEach((k) => localStorage.removeItem(k)); toast(tr('Стандартный значок')); renderSettings(); } }, tr('Убрать')) : null)),
      pushCard(),
      h('div', { class: 'field' }, h('label', null, 'Мова · Язык'), langSeg()),
      h('div', { class: 'field' }, h('label', null, tr('Тема')),
        h('div', { class: 'seg' }, [['auto', tr('Как в системе')], ['light', tr('Светлая')], ['dark', tr('Тёмная')]].map(([k, l]) => h('button', { class: `opt ${theme === k ? 'on' : ''}`, onclick: () => { localStorage.setItem(LS.theme, k); applyTheme(); renderSettings(); } }, l)))),
      h('div', { class: 'card pad-lg' },
        h('div', { class: 'eyebrow' }, sun(), tr('ФОН ПРИЛОЖЕНИЯ')),
        h('div', { class: 'bg-grid mt' },
          BG_PRESETS.map((p) => h('button', {
            class: `bg-swatch ${bg === p.id ? 'on' : ''} ${p.dark ? 'dark-lbl' : ''}`,
            style: p.style,
            onclick: () => { localStorage.setItem(LS.bg, p.id); applyTheme(); renderSettings(); },
          }, h('span', null, p.label))),
          photoSwatch),
        bgInput,
        h('div', { class: 'btn-row mt' },
          h('button', { class: 'btn soft sm', onclick: () => bgInput.click() }, bgPhoto ? tr('Загрузить другое фото фона') : tr('Выбрать фото из галереи')),
          bgPhoto ? h('button', { class: 'btn ghost sm', onclick: () => { localStorage.removeItem(LS.bgPhoto); localStorage.setItem(LS.bg, 'default'); applyTheme(); toast(tr('Возвращён стандартный фон')); renderSettings(); } }, tr('Сбросить')) : null)),
      h('div', { class: 'card pad-lg' },
        h('div', { class: 'eyebrow' }, sun(), tr('ПРАВИЛА СТУДИИ')),
        h('p', { class: 'lead', style: 'margin-top:8px' }, tr('Правила дизайна, шрифтов и брендов из папки '), h('b', null, 'rules/'), tr(' — можно читать и править прямо здесь.')),
        h('button', { class: 'btn grad block mt', onclick: () => go('#/rules') }, icon('doc'), tr('Открыть правила')),
        S.demo ? null : h('a', { class: 'btn soft block mt-s', href: `https://github.com/${S.gh.repo}/issues`, target: '_blank', rel: 'noopener' }, tr('Все задачи на GitHub'), icon('ext'))),
      S.demo
        ? h('a', { class: 'btn grad block', href: location.pathname }, tr('Выйти из демо'))
        : h('button', { class: 'btn soft block', onclick: async () => { if (confirm(tr('Выйти и забыть токен на этом устройстве?'))) { await unsubscribeOnLogout(); localStorage.removeItem(LS.token); location.reload(); } } }, tr('Выйти'))));
}

function renderRules() {
  mount(topbar(tr('Правила'), { back: '#/settings' }), h('div', { class: 'card empty' }, h('div', { class: 'spinner dark', style: 'margin:0 auto' })));
  S.gh.listDir('rules').then((files) => {
    if (currentRoute().name !== 'rules') return;
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name));
    mount(
      topbar(tr('Правила'), { back: '#/settings' }),
      h('div', { class: 'stack' },
        h('div', { class: 'card' }, h('p', { class: 'lead small', style: 'margin:0' }, tr('Нажми на файл, чтобы посмотреть или отредактировать. Изменения сохраняются прямо в твой приватный репозиторий.'))),
        sorted.length
          ? h('div', { class: 'list' }, sorted.map((f, i) => h('div', { class: 'card tap', onclick: () => go(`#/rules/${encodeURIComponent(f.name)}`) },
            h('div', { class: 'rule-row' },
              h('div', { class: 'rule-icon' }, icon('doc')),
              h('div', { class: 'grow', style: 'min-width:0' },
                h('div', { class: 'rule-idx' }, `[${String(i + 1).padStart(2, '0')}]`),
                h('div', { class: 'rule-name ellipsis' }, f.name),
                h('div', { class: 'small muted mt-s ellipsis' }, f.size ? `${Math.max(1, Math.round(f.size / 1024))} ${tr('КБ')} · rules/${f.name}` : `rules/${f.name}`)),
              h('span', { class: 'rule-chev', html: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5L10.5 8 6 12.5"/></svg>', 'aria-hidden': 'true' })))))
          : h('div', { class: 'card empty-editorial' }, sun(), h('div', null, tr('Папка rules/ пуста.')))));
  }).catch((e) => {
    if (currentRoute().name !== 'rules') return;
    mount(topbar(tr('Правила'), { back: '#/settings' }), h('div', { class: 'card pad-lg callout-wine card-error' }, h('div', { class: 'eyebrow' }, h('span', { class: 'eyebrow-dot', 'aria-hidden': 'true' }), tr('⚠️ ОШИБКА').replace(/^[\p{Extended_Pictographic}\u26A0\uFE0F\u200D]+\s*/gu, '')), h('p', { class: 'lead' }, tr('Не удалось загрузить rules/: {e}', { e: e.message }))));
  });
}

function renderRuleFile(name) {
  const path = `rules/${name}`;
  mount(topbar(name, { back: '#/rules' }), h('div', { class: 'card empty' }, h('div', { class: 'spinner dark', style: 'margin:0 auto' })));
  S.gh.readFile(path).then((f) => {
    if (currentRoute().name !== 'rule' || currentRoute().file !== name) return;
    let curSha = f.sha;
    let savedText = f.text;
    const ta = h('textarea', { class: 'textarea rule-editor', spellcheck: 'false' });
    ta.value = f.text;
    const saveBtn = h('button', {
      class: 'btn grad block',
      onclick: async () => {
        if (ta.value === savedText) return toast(tr('Изменений нет'));
        saveBtn.disabled = true;
        saveBtn.replaceChildren(h('span', { class: 'spinner' }), tr('Сохраняю…'));
        try {
          const res = await S.gh.writeFile(path, ta.value, curSha, `edit ${path} from app`);
          curSha = (res && res.content && res.content.sha) || curSha;
          savedText = ta.value;
          toast(tr('Правило сохранено ✨'));
        } catch (err) {
          toast(tr('Не удалось сохранить: {e}', { e: err.message }), 5000);
        } finally {
          saveBtn.disabled = false;
          saveBtn.replaceChildren(icon('check'), tr('Сохранить'));
        }
      },
    }, icon('check'), tr('Сохранить'));
    mount(
      topbar(name, { back: '#/rules' }),
      h('div', { class: 'stack' },
        h('div', { class: 'card pad-lg' },
          h('div', { class: 'eyebrow mb' }, sun(), path),
          ta)),
      h('div', { class: 'dock' }, saveBtn));
  }).catch((e) => {
    if (currentRoute().name !== 'rule') return;
    mount(topbar(name, { back: '#/rules' }), h('div', { class: 'card pad-lg callout-wine card-error' }, h('div', { class: 'eyebrow' }, h('span', { class: 'eyebrow-dot', 'aria-hidden': 'true' }), tr('⚠️ ОШИБКА').replace(/^[\p{Extended_Pictographic}\u26A0\uFE0F\u200D]+\s*/gu, '')), h('p', { class: 'lead' }, tr('Не удалось открыть {path}: {e}', { path, e: e.message }))));
  });
}

function renderFatal(e) {
  mount(
    topbar(tr('Студия')),
    h('div', { class: 'card pad-lg callout-wine card-error' },
      h('div', { class: 'eyebrow' }, h('span', { class: 'eyebrow-dot', 'aria-hidden': 'true' }), tr('⚠️ ОШИБКА').replace(/^[\p{Extended_Pictographic}\u26A0\uFE0F\u200D]+\s*/gu, '')),
      h('p', { class: 'lead pre' }, String(e.message || e)),
      h('button', { class: 'btn soft block mt', onclick: () => location.reload() }, tr('Обновить'))));
}

function applyTheme() {
  const root = document.documentElement;
  const t = localStorage.getItem(LS.theme);
  if (t === 'light' || t === 'dark') root.dataset.theme = t; else delete root.dataset.theme;
  const bgPhoto = localStorage.getItem(LS.bgPhoto);
  const bg = resolveBg(localStorage.getItem(LS.bg) || 'default', !!bgPhoto);
  if (bg === 'photo' && bgPhoto) {
    root.dataset.bg = 'photo';
    root.style.setProperty('--bg-photo', `url("${bgPhoto}")`);
    applyPhotoTone(bgPhoto);
    return;
  }
  if (bg && bg !== 'default') root.dataset.bg = bg; else delete root.dataset.bg;
  delete root.dataset.tone;
  delete root.dataset.calm;
  for (const v of ['--bg-photo', '--bg-scrim', '--bg-pill']) root.style.removeProperty(v);
}

/** Dark or light text over the user's photo, and how much veil it needs; measured once per photo and remembered. */
const BG_TONE_KEY = 'cs.bgTone';
async function applyPhotoTone(src) {
  const root = document.documentElement;
  let sig = src.length;
  for (let i = 0; i < src.length; i++) sig = (sig * 31 + src.charCodeAt(i)) | 0;
  let m = null;
  try { m = JSON.parse(localStorage.getItem(BG_TONE_KEY)); } catch { /* measure again */ }
  if (!m || m.sig !== sig) {
    try { m = { sig, ...(await measurePhoto(src)) }; } catch { return; } // style.css has safe defaults
    try { localStorage.setItem(BG_TONE_KEY, JSON.stringify(m)); } catch { /* storage is full, measure next time */ }
    if (root.dataset.bg !== 'photo' || localStorage.getItem(LS.bgPhoto) !== src) return;
  }
  // a light veil over the whole photo; whatever is still missing goes right behind the text
  const scrim = Math.min(m.veil, 0.25);
  const pill = 1 - (1 - m.veil) / (1 - scrim);
  const rgb = m.tone === 'light' ? '247, 241, 233' : '26, 15, 16';
  root.dataset.tone = m.tone;
  if (pill > 0.01) delete root.dataset.calm; else root.dataset.calm = '';
  root.style.setProperty('--bg-scrim', `rgba(${rgb}, ${scrim.toFixed(2)})`);
  root.style.setProperty('--bg-pill', `rgba(${rgb}, ${pill.toFixed(2)})`);
}
async function measurePhoto(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const lin = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  // the thinnest veil that leaves under 0.5% of the photo too bright (or too dark) for 4.5:1 text
  const veilFor = (veil, ok) => {
    for (let a = 0; a < 0.9; a += 0.02) {
      const mix = (i, ch) => lin(px[i + ch] * (1 - a) + veil[ch] * a);
      let bad = 0;
      for (let i = 0; i < px.length; i += 4) if (!ok(0.2126 * mix(i, 0) + 0.7152 * mix(i, 1) + 0.0722 * mix(i, 2))) bad++;
      if (bad <= px.length / 4 * 0.005) return a;
    }
    return 0.9;
  };
  const dark = veilFor([26, 15, 16], (l) => l < 0.15); // under #f2f2f7 text
  const light = veilFor([247, 241, 233], (l) => l > 0.37); // under #3a3a42 text
  return dark <= light ? { tone: 'dark', veil: dark } : { tone: 'light', veil: light };
}

// ---------- dates ----------
function defaultDate() { const d = new Date(); d.setDate(d.getDate() + 1); return fmtDate(d); }
const fmtDate = (d) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
function parseDate(s) {
  const m = String(s).match(/^(\d{1,2})\.(\d{1,2})$/); if (!m) return null;
  const now = new Date(); const d = new Date(now.getFullYear(), Number(m[2]) - 1, Number(m[1]));
  if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60)) d.setFullYear(d.getFullYear() + 1);
  return d;
}
function shiftDate(s, k) { const d = parseDate(s) || new Date(); d.setDate(d.getDate() + k); return fmtDate(d); }
function weekday(s) { const d = parseDate(s); return d ? d.toLocaleDateString(locale(), { weekday: 'short' }) : ''; }

boot();
