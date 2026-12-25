// Demo mode (?demo): the same app on made-up data, no GitHub needed. Nothing here is real client data.
const enc = (o) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))));
const DEMO_BOT = '<!-- content-studio:bot -->';
const bot = (data, text = '') => `${DEMO_BOT}\n<!-- content-studio:data:${enc(data)} -->\n${text}`;
const minsAgo = (m) => new Date(Date.now() - m * 60000).toISOString();

const FIELD_LABELS = { date: 'Дата публикации', topic: 'Тема (коротко)', format: 'Формат', text: 'Текст', spanish: 'Испанский текст', refs: 'Референсы', photosMode: 'Фото', photos: 'Файлы фото', notes: 'Пожелания', ask: 'Что нужно', who: 'Для кого', search: 'Что искать', count: 'Сколько' };
const PHOTO_MODES = { prompts: 'Напиши промпты — я сгенерирую и пришлю', attached: 'Фото прикреплены ниже', generate: 'Сгенерируй сам (Gemini)', none: 'Без новых фото' };
const F = (id, key, type, extra = {}) => ({ id, key, type, label: FIELD_LABELS[key], ...extra });
const baseFields = [F('date', 'date', 'input', { required: true }), F('topic', 'topic', 'input', { placeholder: 'генеральная уборка' })];
const tail = [F('refs', 'refs', 'textarea', { placeholder: 'обложка как на 1, плашки как на 2' }), F('photos_mode', 'photosMode', 'dropdown', { options: Object.values(PHOTO_MODES), default: 0 }), F('photos', 'photos', 'textarea'), F('notes', 'notes', 'textarea', { placeholder: 'на 1 — моё фото' })];

export const GENERIC_CONFIG = {
  version: 1,
  fieldLabels: FIELD_LABELS,
  photoModes: PHOTO_MODES,
  uploadsBranch: 'uploads',
  previewsBranch: 'previews',
  statuses: {
    queued: { label: '⏳ в очереди' }, working: { label: '⚙️ в работе' }, photos: { label: '📸 жду фото' }, question: { label: '❓ вопрос' },
    review: { label: '👀 на проверке' }, done: { label: '✅ готово' }, error: { label: '⚠️ ошибка' },
  },
  types: [
    { key: 'stories', label: 'Сторис · бренд', shortName: 'Сторис\nбренд', formDescription: 'Серия сторис 9:16, два языка на слайде.', titlePrefix: 'Сторис · ', fields: [...baseFields, F('text', 'text', 'textarea', { required: true }), ...tail] },
    { key: 'post', label: 'Пост · бренд', shortName: 'Пост\nбренд', formDescription: 'Пост или карусель 4:5.', titlePrefix: 'Пост · ', fields: [...baseFields, F('format', 'format', 'dropdown', { options: ['Карусель (несколько слайдов)', 'Один слайд'] }), F('text', 'text', 'textarea', { required: true }), ...tail] },
    { key: 'clinic', label: 'Испанский центр', shortName: 'Испанский\nцентр', formDescription: 'Карусель или сторис: UA сверху, ES снизу.', titlePrefix: 'Испанский центр · ', fields: [...baseFields, F('format', 'format', 'dropdown', { options: ['Пост-карусель 4:5', 'Сторис 9:16'] }), F('text', 'text', 'textarea', { required: true }), F('spanish', 'spanish', 'dropdown', { options: ['Есть в тексте', 'Переведи сам'] }), ...tail] },
    { key: 'ideas', label: 'Идеи и тексты', shortName: 'Идеи\nи тексты', formDescription: 'Живые идеи постов её голосом. Выбираешь одну, и агент пишет готовый текст для дизайна.', titlePrefix: 'Идеи · ', fields: [F('who', 'who', 'dropdown', { options: ['Аня', 'Марта'], default: 0 }), F('ask', 'ask', 'textarea'), F('search', 'search', 'textarea', { placeholder: 'кераміка, глина, майстерня' }), F('photos', 'photos', 'textarea')] },
    { key: 'threads', label: 'Тредс', shortName: 'Тредс', formDescription: 'Готовые треды её голосом. Агент смотрит, что сейчас заходит в теме, и пишет пачку, которую можно скопировать.', titlePrefix: 'Тредс · ', fields: [F('who', 'who', 'dropdown', { options: ['Аня', 'Марта'], default: 0 }), F('ask', 'ask', 'textarea'), F('search', 'search', 'textarea', { placeholder: 'кераміка, глина, майстерня' }), F('count', 'count', 'dropdown', { options: ['5', '10'], default: 1 }), F('photos', 'photos', 'textarea')] },
  ],
};

function slideSvg(i, story) {
  const w = story ? 360 : 400; const hgt = story ? 640 : 500;
  const navy = i % 2 === 0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hgt}"><rect width="${w}" height="${hgt}" fill="${navy ? '#203074' : '#ffffff'}"/>
  <rect x="0" y="${hgt * 0.34}" width="${w}" height="${hgt * 0.36}" fill="url(#g)"/><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb36a"/><stop offset=".5" stop-color="#f6839f"/><stop offset="1" stop-color="#5b6bff"/></linearGradient></defs>
  <rect x="28" y="${hgt * 0.12}" width="${w * 0.62}" height="18" rx="4" fill="${navy ? '#fff' : '#203074'}"/><rect x="28" y="${hgt * 0.12 + 30}" width="${w * 0.45}" height="18" rx="4" fill="${navy ? '#fff' : '#203074'}"/>
  <rect x="28" y="${hgt * 0.76}" width="${w * 0.7}" height="10" rx="3" fill="${navy ? '#c9cfee' : '#8f96bd'}"/><rect x="28" y="${hgt * 0.76 + 20}" width="${w * 0.5}" height="10" rx="3" fill="${navy ? '#c9cfee' : '#8f96bd'}"/>
  <circle cx="${w - 46}" cy="${hgt * 0.13}" r="20" fill="#d9c18a"/></svg>`;
  return svg;
}
function gridDataUrl(n, story) {
  const w = story ? 360 : 400; const hgt = story ? 640 : 500;
  const cols = Math.min(5, n); const rows = Math.ceil(n / cols);
  const tiles = Array.from({ length: n }, (_, i) => `<g transform="translate(${(i % cols) * w},${Math.floor(i / cols) * hgt})">${slideSvg(i, story).replace(/<\/?svg[^>]*>/g, '')}</g>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cols * w} ${rows * hgt}">${tiles}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
const photoDataUrl = (a, b) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><defs><linearGradient id="p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="160" height="160" fill="url(#p)"/><circle cx="110" cy="52" r="18" fill="#fff" opacity=".7"/><path d="M0 130 L50 80 L90 115 L120 90 L160 125 V160 H0z" fill="#fff" opacity=".55"/></svg>`)}`;

const pageSvg = (n) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 594"><rect width="420" height="594" fill="#fdfbf6"/><rect x="30" y="34" width="360" height="86" rx="12" fill="#5b1019"/><rect x="50" y="62" width="190" height="16" rx="4" fill="#fdfbf6"/><rect x="50" y="88" width="120" height="8" rx="3" fill="#d9b0b8"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="30" y="${160 + i * 74}" width="${360 - ((i + n) % 3) * 60}" height="12" rx="4" fill="#6f5d55"/><rect x="30" y="${184 + i * 74}" width="${300 - ((i * n) % 4) * 40}" height="22" rx="6" fill="${i % 2 ? '#d9c5a8' : '#c98692'}"/>`).join('')}</svg>`)}`;
const T = (ru, uk) => ({ ru, uk });
const DEMO_ANALYTICS = {
  version: 1, account: '@example', updated: '2026-12-22',
  months: [
    { id: '2026-10', period: T('01.10–30.10', '01.10–30.10'), up: [T('Просмотры **+12%**, больше всего дал рилс с гончарным кругом.', 'Перегляди **+12%**, найбільше дав рілс із гончарним кругом.')], down: [T('Неделя без публикаций.', 'Тиждень без публікацій.')] },
    { id: '2026-11', period: T('01.11–30.11', '01.11–30.11'), up: [T('Подписчики **+64**.', 'Підписники **+64**.')], down: [T('Сохранений меньше, чем в октябре.', 'Збережень менше, ніж у жовтні.')], report: { name: 'demo-november.pdf', path: 'demo-november.pdf', pages: [1, 2].map(pageSvg) } },
    { id: '2026-12', period: T('01.12–21.12', '01.12–21.12'), up: [T('Просмотры **+41%** и вдвое больше кликов по ссылке.', 'Перегляди **+41%** і вдвічі більше кліків за посиланням.')], down: [T('Сторис выходили только 6 дней.', 'Сторіс виходили лише 6 днів.')], report: { name: 'demo-december.pdf', path: 'demo-december.pdf', pages: [1, 2, 3].map(pageSvg) } },
  ],
  groups: [
    { name: 'Instagram', rows: [{ label: T('Просмотры', 'Перегляди'), values: [8200, 9100, 12830] }, { label: T('Прирост подписчиков', 'Приріст підписників'), kind: 'delta', values: [-3, 64, 88] }, { label: T('Визиты в профиль', 'Візити профілю'), values: [310, 402, 1100], approx: [false, false, true] }] },
    { name: 'Telegram', rows: [{ label: T('Подписчики', 'Підписники'), values: [null, 120, 171] }] },
  ],
  notes: [T('Это выдуманные цифры для демо.', 'Це вигадані цифри для демо.')],
};

export class DemoGitHub {
  constructor() {
    this.repo = null; // no real repo in demo
    this.cfg = (typeof window !== 'undefined' && window.DEMO_CONFIG) || GENERIC_CONFIG;
    const [T1, T2, T3] = this.cfg.types;
    const S = this.cfg.statuses;
    const body = (t, date, topic, text, mode = 0) => {
      const v = { date, topic, format: t.fields.find((f) => f.key === 'format')?.options[0], text, spanish: 'Есть в тексте', photosMode: Object.values(this.cfg.photoModes)[mode], photos: '', notes: '' };
      return t.fields.map((f) => `### ${this.cfg.fieldLabels[f.key]}\n\n${v[f.key] || '_No response_'}`).join('\n\n');
    };
    const TI = this.cfg.types.find((t) => t.key === 'ideas');
    const L = (t, s) => [{ name: t.label }, ...(s ? [{ name: S[s].label }] : [])];
    this._issues = [
      { number: 14, title: `${T1.titlePrefix}24.12 · чистые окна`, state: 'open', labels: L(T1, 'working'), body: body(T1, '24.12', 'чистые окна', 'Сторіс 1\nЧисті вікна — це світло у вашому домі.\n\nCzyste okna to światło w Twoim domu.'), created_at: minsAgo(18), updated_at: minsAgo(1) },
      { number: 13, title: `${T2.titlePrefix}23.12 · чек-лист перед праздниками`, state: 'open', labels: L(T2, 'review'), body: body(T2, '23.12', 'чек-лист перед праздниками', 'Обкладинка: Чек-лист прибирання перед святами\n\nOkładka: Lista sprzątania przed świętami', 1), created_at: minsAgo(160), updated_at: minsAgo(9) },
      { number: 12, title: `${T3.titlePrefix}26.12 · уход зимой`, state: 'open', labels: L(T3, 'photos'), body: body(T3, '26.12', 'уход зимой', 'Слайд 1\nЯк доглядати за шкірою взимку\n\nCómo cuidar la piel en invierno'), created_at: minsAgo(300), updated_at: minsAgo(40) },
      { number: 11, title: `${T1.titlePrefix}22.12 · отзывы`, state: 'closed', state_reason: 'completed', labels: L(T1, 'done'), body: body(T1, '22.12', 'отзывы', 'Сторіс 1…'), created_at: minsAgo(2000), updated_at: minsAgo(1500) },
      { number: 10, title: `${T2.titlePrefix}21.12 · CHCĘ vs MOGĘ`, state: 'closed', state_reason: 'completed', labels: L(T2, 'done'), body: body(T2, '21.12', 'CHCĘ vs MOGĘ', 'Пост-карусель…'), created_at: minsAgo(3000), updated_at: minsAgo(2500) },
    ];
    const whoI = TI?.fields.find((f) => f.key === 'who')?.options.at(-1);
    if (TI) this._issues.splice(1, 0, { number: 15, title: `${TI.titlePrefix}${whoI} · подарки к праздникам`, state: 'open', labels: L(TI, 'review'), body: `### ${this.cfg.fieldLabels.who}\n\n${whoI}\n\n### ${this.cfg.fieldLabels.ask}\n\nподарки к праздникам, но без «успей купить»`, created_at: minsAgo(30), updated_at: minsAgo(5) });
    const TT = this.cfg.types.find((t) => t.key === 'threads');
    const who = TT?.fields.find((f) => f.key === 'who').options[0];
    if (TT) this._issues.splice(1, 0, { number: 16, title: `${TT.titlePrefix}${who} · первая ярмарка`, state: 'open', labels: L(TT, 'review'), body: `### ${this.cfg.fieldLabels.who}\n\n${who}\n\n### ${this.cfg.fieldLabels.ask}\n\nпервая ярмарка, продано почти всё\n\n### ${this.cfg.fieldLabels.search}\n\nкераміка, ярмарок, handmade\n\n### ${this.cfg.fieldLabels.count}\n\n5\n\n### ${this.cfg.fieldLabels.photos}\n\n_No response_`, created_at: minsAgo(22), updated_at: minsAgo(3) });
    const ex = (id, likes, replies) => ({ url: `https://example.com/threads/${id}`, nick: 'example', likes, replies, date: '2026-12-21' });
    const plan = (slides, prompts) => bot({ kind: 'plan', slides, comment: 'Польский текст для слайда 4 **перевёл сам** — проверь, пожалуйста.', references: [
      { slide: 1, title: 'Архив сторис (ранние)', page: 8, why: 'текст на сплошной плашке, фото снизу' },
      { slide: 2, title: 'Архив сторис (ранние)', page: 13, why: 'список из 4 пунктов' },
      { slide: 3, title: 'Серия 26.11', page: 2, why: 'цены на светлой плашке' },
    ], photo_prompts: prompts }, '📋 План готов');
    const prompts = [
      { slide: 1, aspect: '16:9', what: 'косметолог наносит крем, зимний свет из окна', prompt: 'Soft natural winter daylight, a cosmetologist in a white uniform gently applies moisturizing cream to a client\'s cheek, clean minimal clinic interior, warm neutral tones, shallow depth of field, editorial beauty photography, no text' },
      { slide: 3, aspect: '4:3', what: 'баночки крема на светлой полке', prompt: 'Minimal flat lay of skincare jars on a light travertine shelf, soft winter morning light, calm premium aesthetic, clean background, no logos, no text' },
    ];
    this._comments = {
      14: [
        { id: 1, body: bot({ kind: 'progress', stage: 'build', since: minsAgo(4), text: 'Взял в работу. **Нашёл 5 референсов**, план готов, собираю в Canva.' }), created_at: minsAgo(17), updated_at: minsAgo(1) },
        { id: 2, body: plan(5, []), created_at: minsAgo(8), updated_at: minsAgo(8) },
      ],
      13: [
        { id: 3, body: plan(6, []), created_at: minsAgo(120), updated_at: minsAgo(120) },
        { id: 4, body: bot({ kind: 'delivery', round: 1, design: { id: 'DEMO', title: `${T2.titlePrefix}23.12 · чек-лист`, edit_url: 'https://www.canva.com/' }, grid: { branch: 'previews', path: gridDataUrl(6, false) }, slides: Array.from({ length: 6 }, (_, i) => ({ branch: 'previews', path: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(slideSvg(i, false))}` })), comment: 'Каждый слайд — свой макет из архива. UA на светлом, PL на синем. **Обложку** взял из ранней серии.', minor: ['слайд 5: можно чуть больше воздуха под списком'] }, '👀 Готово'), created_at: minsAgo(9), updated_at: minsAgo(9) },
      ],
      12: [
        { id: 5, body: plan(4, prompts), created_at: minsAgo(40), updated_at: minsAgo(40) },
      ],
      11: [
        { id: 6, body: bot({ kind: 'delivery', round: 2, design: { id: 'DEMO', title: 'Сторис 22.12', edit_url: 'https://www.canva.com/' }, grid: { branch: 'previews', path: gridDataUrl(5, true) }, comment: 'Поменял фото на 3 по твоей просьбе.' }), created_at: minsAgo(1600), updated_at: minsAgo(1600) },
        { id: 7, body: 'ок', created_at: minsAgo(1550), updated_at: minsAgo(1550) },
        { id: 8, body: bot({ kind: 'done' }), created_at: minsAgo(1500), updated_at: minsAgo(1500) },
      ],
      10: [],
      16: [
        { id: 31, body: bot({ kind: 'threads', who: 'demo', name: who, nick: 'example', seen: { at: minsAgo(6), searches: 8, posts: 143, fresh: 38, days: 14, note: '' }, trends: [
          { title: 'Ответ одним словом', what: 'Вопрос, на который хватает секунды. Отвечают даже те, кто обычно молчит.', sources: [ex(1, 449, 122), ex(2, 310, 204)] },
          { title: 'Смешное из работы', what: 'Короткая сценка с клиентом, где каждый узнаёт себя.', sources: [ex(3, 1280, 96)] },
          { title: 'Итоги года без пафоса', what: 'Честные цифры и одна неудача рядом с ними.', sources: [ex(4, 205, 41)] },
        ], posts: [
          { n: 1, title: 'Чашка с характером', kind: 'юмор', lang: 'uk', parts: ['Клієнтка: а можна таку саму чашку, тільки рівну?\n\nЯ, яка три роки вчилася робити їх нерівними: 🙂'], topic: 'Кераміка', when: '24.12', visual: '', check: '', why: 'Знакомая сценка, хочется отметить коллегу.', source: ex(3, 1280, 96) },
          { n: 2, title: 'Одно слово', kind: 'вопрос', lang: 'uk', parts: ['Опиши свій грудень одним словом.\n\nЯ почну: [твоє слово]'], topic: 'Грудень', when: '25.12', visual: '', check: '', why: 'Ответить можно за секунду.', source: ex(1, 449, 122) },
          { n: 3, title: 'Handmade price', kind: 'спор', lang: 'en', parts: ['“Why is this mug so expensive?”\n\nBecause you’re also paying for the four that cracked before it.'], topic: 'Handmade', when: '26.12', visual: 'полка с треснувшими чашками, снято на телефон', check: '', why: 'Короткий ответ на вопрос, который слышит каждый мастер.', source: null },
          { n: 4, title: 'Первая ярмарка', kind: 'личное', lang: 'uk', parts: ['Моя перша ярмарка: взяла 40 чашок і була впевнена, що 38 повезу додому.\n\nПовезла дві.\n\nРозкажу, що спрацювало 👇', 'Не знижка і не гарна скатертина.\n\nЯ просто давала потримати чашку в руках. Хто взяв у руки, той уже не ставив її назад.'], topic: 'Handmade', when: '27.12', visual: '', check: '', why: 'Неожиданная цифра в начале, ответ во второй части.', source: null },
          { n: 5, title: 'План на январь', kind: 'игра', lang: 'uk', parts: ['План на січень: 12 нових форм, один вихідний на тиждень і нарешті прибрати на складі.\n\nУгадай, який пункт я вже провалила.'], topic: 'Плани', when: '28.12', visual: '', check: 'про 12 форм и склад, это правда так?', why: 'Самоирония и простой повод ответить.', source: ex(4, 205, 41) },
        ], comment: 'Начни с **1 и 2**: на них проще всего ответить.' }), created_at: minsAgo(3), updated_at: minsAgo(3) },
      ],
      15: [
        { id: 21, body: bot({ kind: 'ideas', who: 'demo', name: whoI, seen: { at: minsAgo(9), searches: 9, posts: 168, fresh: 41, days: 14, note: '' }, trends: [
          { title: 'Смешные неудачи', what: 'Кривую работу обсуждают охотнее, чем идеальную: у каждого есть своя такая.', sources: [ex(5, 2140, 188)] },
          { title: 'Подарки без паники', what: 'Перед праздниками спрашивают, что подарить тому, у кого всё есть.', sources: [ex(6, 640, 233), ex(7, 95, 71)] },
        ], ideas: [
          { n: 1, goal: 'доверие', title: 'полиця невдах', hook: 'ця полиця знає про мене зайве', about: 'Показываешь полку с кривыми чашками, и у каждой своя история: эта грелась у окна, эту задел локтем кот. Последняя кривая нарочно, и просят чаще всего её.', why: 'Неудачи разглядывают дольше, чем идеальные работы.', source: ex(5, 2140, 188) },
          { n: 2, goal: 'продажа', title: 'подарунок, який упізнають', hook: 'подаруй йому криву чашку', about: 'На кухне десять ровных чашек, и все берут одну, кривую. Пост про то, почему странный подарок помнят дольше, а в конце можно выбрать свой.', why: 'Подарок ищут сейчас, и тут есть ответ для тех, «у кого всё есть».', source: ex(6, 640, 233) },
          { n: 3, goal: 'польза', title: 'тест на подарунок', hook: '«ой, не треба було…»', about: 'Три фразы, по которым слышно, что подарок не понравился, и один вопрос, который стоит задать за неделю до праздника.', why: 'Каждый вспомнит, как сам так говорил.', source: null },
        ], comment: 'Начни с «полиця невдах»: фото кривых чашек у тебя уже есть, а история сама просится в ответы.' }), created_at: minsAgo(5), updated_at: minsAgo(5) },
      ],
    };
    this.next = 100;
    this.photo = [photoDataUrl('#ffc58a', '#f58aa5'), photoDataUrl('#8fa0ff', '#ffb38a')];
  }
  async config() { return this.cfg; }
  async issues() { return JSON.parse(JSON.stringify(this._issues)); }
  async issue(n) { return JSON.parse(JSON.stringify(this._issues.find((i) => i.number === n))); }
  async comments(n) { return JSON.parse(JSON.stringify(this._comments[n] || [])); }
  async repoInfo() { return {}; }
  async createIssue(title, body, labels) {
    const i = { number: this.next++, title, body, state: 'open', labels: [...labels.map((name) => ({ name })), { name: this.cfg.statuses.queued.label }], created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    this._issues.unshift(i); this._comments[i.number] = [];
    setTimeout(() => this.#advance(i.number), 2500);
    return JSON.parse(JSON.stringify(i));
  }
  #advance(n) {
    const i = this._issues.find((x) => x.number === n); if (!i) return;
    const t = i.labels[0];
    i.labels = [t, { name: this.cfg.statuses.working.label }]; i.updated_at = new Date().toISOString();
    const key = this.cfg.types.find((x) => x.label === t.name)?.key;
    const [stage, text] = { ideas: ['ideas', 'Сейчас: **смотрю, что сейчас заходит в Threads…**.'], threads: ['threads', 'Сейчас: **смотрю, что сейчас заходит в Threads…**.'] }[key] || ['scout', 'Взял в работу. Ищу референсы в Canva.'];
    this._comments[n].push({ id: this.next++, body: bot({ kind: 'progress', stage, since: new Date().toISOString(), text }), created_at: i.updated_at, updated_at: i.updated_at });
  }
  async comment(n, body) {
    const c = { id: this.next++, body, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    (this._comments[n] = this._comments[n] || []).push(c);
    const i = this._issues.find((x) => x.number === n);
    if (i) {
      const t = i.labels[0];
      const ok = /^\s*(ок|ok)\s*$/i.test(body);
      i.labels = [t, { name: ok ? this.cfg.statuses.done.label : this.cfg.statuses.working.label }];
      if (ok) { i.state = 'closed'; i.state_reason = 'completed'; }
      i.updated_at = new Date().toISOString();
    }
    return JSON.parse(JSON.stringify(c));
  }
  async reopen(n) { const i = this._issues.find((x) => x.number === n); i.state = 'open'; i.state_reason = 'reopened'; return JSON.parse(JSON.stringify(i)); }
  async ensureBranch() {}
  async upload(file, branch, path) { return URL.createObjectURL(file) + `#${path}`; }
  async fileUrl(path) { return path; }
  async listDir(dir) {
    this._rules ||= {
      'rules/brand-stories.md': '# Правила сторис 9:16\n\n- Текст переносится дословно, без сокращений.\n- Безопасные зоны: сверху 220px, снизу 250px.\n- Каждый слайд с новой композицией из архива.',
      'rules/brand-post.md': '# Правила постов и каруселей 4:5\n\n- Размер слайда: 1080×1350.\n- Минимум 30% свободного пространства на слайде.\n- Обложка крупным заголовком, логотип в углу.',
      'rules/process.md': '# Общий процесс\n\n- Старые дизайны не редактируем — только копия.\n- Перед сдачей все слайды проверяет независимый ревьюер.',
    };
    const pref = `${dir.replace(/\/+$/, '')}/`;
    return Object.keys(this._rules).filter((k) => k.startsWith(pref)).map((p) => ({ name: p.slice(pref.length), path: p, type: 'file', size: this._rules[p].length }));
  }
  async file() { return new Blob(['%PDF-1.4\n%%EOF'], { type: 'application/pdf' }); }
  async readFile(path) {
    if (path === 'analytics.json') return { text: JSON.stringify(DEMO_ANALYTICS), sha: 'demo', path, name: path };
    await this.listDir('rules');
    return { path, name: path.split('/').pop(), sha: 'demo', text: this._rules[path] || '' };
  }
  async writeFile(path, text) {
    await this.listDir('rules');
    this._rules[path] = text;
    return { content: { sha: 'demo' } };
  }
}
