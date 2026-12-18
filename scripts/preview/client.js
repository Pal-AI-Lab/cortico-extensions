// 在 Coopanion 源码目录打包。只提供窗口上下文和 WebUI 只读快照，市场由 mountWorlds 创建。
import { icon, brandMark } from './console/base/ui/icons.ts';
import { createConsoleUi } from './console/base/ui/index.ts';
import { Lifecycle } from './console/base/lifecycle.ts';
import { Router } from './console/base/router.ts';
import { LANGUAGE, baseLanguage, pick } from './console/base/language.ts';
import { applyPalette } from './console/base/theme/palette.ts';
import { DEFAULT_SCHEME_ID, fallbackPalette } from './console/base/theme/schemes.ts';
import { mountWorlds } from './console/advanced/features/worlds/index.ts';

const data = JSON.parse(document.getElementById('snapshot').textContent);
const single = data.target.startsWith('post-');
// 稿件试排时将市场时钟定在稿件的上线时间，活动保留真实截止日期。
globalThis.previewNow = single ? Date.parse(data.posts[0].starts) : data.time;
const tools = document.getElementById('tools');
const root = document.getElementById('market');
const layout = data.target === 'layout';
const tr = (zh, en) => (baseLanguage(LANGUAGE) === 'zh' ? zh : en);
const local = (value) => value && pick(value);
const title = single
  ? local(data.posts[0].text).title
  : layout
    ? tr('发现页', 'Discover')
    : local(data.shelves[0].title);
document.title = title + ' · Coopanion';
function add(host, tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  host.append(el);
  return el;
}
function button(host, label, action, glyph) {
  const el = add(host, 'button');
  if (glyph) el.append(icon(document, glyph));
  if (label) el.append(String(label));
  el.onclick = action;
  return el;
}
function select(host, glyph, label, options, value, change) {
  const box = add(host, 'label');
  box.title = label;
  box.append(icon(document, glyph));
  const node = add(box, 'select');
  node.setAttribute('aria-label', label);
  for (const [key, text] of options) node.add(new Option(text, key, false, key === value));
  node.onchange = () => change(node.value);
  return node;
}
const heading = add(tools, 'div');
heading.id = 'heading';
heading.append(brandMark(document));
const caption = add(heading, 'div');
const context = add(caption, 'small');
const names = new Intl.DisplayNames([LANGUAGE], { type: 'language' });
const languageTag = (k) => (k === 'zh' ? 'zh-Hans' : k);
const bodyLabel = pick({
  zh: '正文',
  'zh-Hant': '內文',
  en: 'Article',
  ja: '本文',
  ko: '본문',
  fr: 'Article',
  de: 'Text',
  'es-419': 'Artículo',
  'pt-BR': 'Artigo',
  it: 'Articolo',
  ru: 'Текст',
});
function articleLanguage(language, post) {
  return post.text[language]?.article ? language : baseLanguage(language);
}
function showContext(post) {
  const label = layout ? tr('市场预览', 'Market preview') : tr('合集预览', 'Collection preview');
  const language = post && articleLanguage(LANGUAGE, post);
  context.textContent = language ? bodyLabel + ' · ' + names.of(languageTag(language)) : label;
  context.title = context.textContent;
}
showContext(single ? data.posts[0] : undefined);
add(caption, 'strong', title).title = title;
const views = add(tools, 'nav');
const actions = add(tools, 'div');
actions.id = 'actions';
const modes = new Map();
function active(key) {
  for (const [id, b] of modes) b.setAttribute('aria-pressed', String(key === id));
  sessionStorage.setItem(data.target, key);
}
const [articleTab, cardTab, heroTab, autoWidth] = pick({
  zh: ['正文', '动态卡片', '头图', '自适应'],
  'zh-Hant': ['內文', '動態卡片', '主圖', '自動'],
  en: ['Article', 'Card', 'Hero', 'Auto'],
  ja: ['本文', 'カード', 'メイン画像', '自動'],
  ko: ['본문', '카드', '대표 이미지', '자동'],
  fr: ['Article', 'Carte', 'Bannière', 'Auto'],
  de: ['Artikel', 'Karte', 'Titelbild', 'Auto'],
  'es-419': ['Artículo', 'Tarjeta', 'Portada', 'Auto'],
  'pt-BR': ['Artigo', 'Cartão', 'Capa', 'Auto'],
  it: ['Articolo', 'Scheda', 'Copertina', 'Auto'],
  ru: ['Статья', 'Карточка', 'Обложка', 'Авто'],
});
if (single) {
  document.body.dataset.single = '';
  for (const [key, text, glyph] of [
    ['article', articleTab, 'text'],
    ['card', cardTab, 'grid'],
    ['hero', heroTab, 'image'],
  ])
    modes.set(
      key,
      button(views, text, () => mount(key), glyph),
    );
} else if (layout) {
  const jumpLabel = tr('跳转栏目', 'Jump to shelf');
  const jump = select(views, 'list', jumpLabel, [['', jumpLabel]], '', (key) => {
    lastRows[key]?.scrollIntoView({ block: 'start' });
    jump.value = '';
  });
  let lastRows = [];
  const watch = new MutationObserver(() => {
    const rows = root.querySelectorAll('.sf-discover .sf-hero-stage,.sf-discover .sf-shelf');
    jump.disabled = !!router.route.query.story;
    if (rows.length === lastRows.length && lastRows.every((el, i) => el === rows[i])) return;
    lastRows = Array.from(rows);
    jump.length = 1;
    rows.forEach((node, i) =>
      jump.add(new Option(node.querySelector('.sf-shelf-title')?.textContent || heroTab, String(i))),
    );
  });
  watch.observe(root, { childList: true, subtree: true });
}
const options = data.languages.map((k) => {
  const name = new Intl.DisplayNames([k], { type: 'language' }).of(languageTag(k));
  const body = single && articleLanguage(k, data.posts[0]);
  return [k, body && body !== k ? name + ' → ' + names.of(languageTag(body)) : name];
});
select(actions, 'globe', tr('界面语言', 'Interface language'), options, LANGUAGE, (k) => {
  localStorage.setItem('cortico.console.language', k);
  location.reload();
});
function resize(value) {
  root.style.maxWidth = value;
  sessionStorage.setItem('preview-width', value);
}
const width = sessionStorage.getItem('preview-width') || '';
resize(width);
select(
  actions,
  'monitor',
  tr('内容最大宽度', 'Maximum width'),
  [
    ['', autoWidth],
    ['720px', '720 px'],
    ['960px', '960 px'],
    ['1280px', '1280 px'],
  ],
  width,
  resize,
);
const toggle = button(actions, '', () => theme(document.documentElement.dataset.colorMode !== 'dark'));
toggle.id = 'theme';
function theme(dark) {
  const appearance = dark ? 'dark' : 'light';
  applyPalette(document, fallbackPalette(appearance), { appearance, schemeId: DEFAULT_SCHEME_ID });
  sessionStorage.setItem('preview-theme', appearance);
  toggle.title = dark ? tr('切换到浅色', 'Light mode') : tr('切换到深色', 'Dark mode');
  toggle.setAttribute('aria-label', toggle.title);
}
theme(
  (sessionStorage.getItem('preview-theme') ||
    (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light')) === 'dark',
);
const info = add(document.body, 'aside');
info.id = 'notes';
info.popover = 'auto';
const warnings = [...data.warnings];
if (data.weeklyFallback)
  warnings.push(
    tr(
      '目录缺少分期统计，热门榜按周下载量预览，上升榜暂不可用。',
      'Weekly downloads stand in for missing statistics. Rising ranks are unavailable.',
    ),
  );
const details = button(actions, warnings.length, () => info.togglePopover(), warnings.length ? 'alert' : 'info');
details.title = tr('预览信息', 'Preview details');
details.setAttribute('aria-label', details.title);
add(info, 'strong', details.title);
add(info, 'p', tr('离线快照 · ', 'Offline snapshot · ') + new Date(data.time).toLocaleString(LANGUAGE));
if (single) {
  const post = data.posts[0];
  add(info, 'p', [post.starts, post.ends].map((t) => new Date(t).toLocaleString(LANGUAGE)).join(' – '));
  add(info, 'p', tr('头图仅供试排，实际位置由发现页布局决定。', 'Hero placement depends on the published layout.'));
} else {
  const collections = data.shelves.filter((s) => s.type === 'collection');
  const available = new Set(
    collections
      .flatMap((s) => s.packages)
      .filter((name) => {
        const hit = data.packages[name];
        return hit.kind === 'world' && !hit.supersededBy;
      }),
  );
  add(
    info,
    'p',
    tr(
      collections.length + ' 个合集 · ' + available.size + ' 个可见扩展',
      collections.length + ' collections · ' + available.size + ' visible extensions',
    ),
  );
}
for (const warning of warnings) add(info, 'p', warning);
const toast = add(document.body, 'div');
toast.id = 'notice';
toast.setAttribute('role', 'status');
let timer;
function readOnly() {
  toast.textContent = tr('离线预览中无法执行此操作', 'This action is unavailable offline');
  clearTimeout(timer);
  timer = setTimeout(() => (toast.textContent = ''), 2400);
}
const tags = Object.fromEntries(
  Object.entries(data.tags).map(([key, t]) => [
    key,
    {
      style: t.style,
      label: local(t.label) || key,
      hint: local(t.hint),
    },
  ]),
);
const hits = Object.entries(data.packages)
  .filter(([, p]) => single || p.kind === 'world')
  .map(([name, p]) => {
    const text = p.locales[baseLanguage(LANGUAGE)];
    return {
      ...p,
      locales: undefined,
      name,
      displayName: text?.title || p.title,
      description: text?.summary || p.summary || '',
      installed: false,
      links: {},
      keywords: [],
      dependents: 0,
    };
  });

let router, lifecycle;
function mount(mode) {
  if (lifecycle && modes.get(mode)?.getAttribute('aria-pressed') === 'true') return;
  lifecycle?.dispose();
  root.replaceChildren();
  if (single) active(mode);
  document.body.toggleAttribute('data-focus', !layout && mode !== 'hero');

  const heroes = [],
    stories = [];
  for (const p of data.posts) {
    const t = local(p.text);
    const article = t.article.map((b) => (b.kind === 'image' ? { ...b, src: p.images[b.src] } : b));
    const entry = { id: p.id, package: p.package, author: p.author, title: t.title, article };
    if (single ? mode === 'hero' : data.heroes?.includes(p.id)) {
      heroes.push({
        ...entry,
        eyebrow: t.eyebrow,
        subtitle: t.summary,
        poster: p.cover,
        video: p.video && p.video + '#preview.webm',
      });
    } else {
      stories.push({ ...entry, kind: p.kind, body: t.summary, cover: p.cover, ends: p.ends });
    }
  }
  const discover = single
    ? mode === 'hero'
      ? []
      : [{ type: 'happening', kinds: ['event', 'story'] }]
    : data.shelves.map((s) => ({ ...s, title: local(s.title), subtitle: local(s.subtitle) }));
  const routes = {
    '/api/extensions/feed': { heroes, stories, collections: [], pages: { discover } },
    '/api/extensions/search': { hits, index: { tags, window: data.window } },
    '/api/extensions': { dir: '', extensions: [] },
    '/api/extensions/updates': { updates: [], errors: [] },
    '/api/worlds': { worlds: [] },
    '/api/worlds/layout': { layout: null },
    '/api/capabilities': { capabilities: { worlds: true, extensions: true } },
  };
  window.fetch = async (url, opts = {}) => {
    const value = routes[String(url).split('?')[0]];
    if (!value || (opts.method && opts.method !== 'GET')) return new Response(null, { status: 403 });
    return Response.json(value);
  };
  const reading = layout && new URLSearchParams(location.hash.split('?')[1]).get('story');
  const id = mode === 'article' ? data.posts[0].id : reading;
  const story = id ? '&story=' + encodeURIComponent(id) : '';
  history.replaceState(null, '', '#/world?view=market' + story);
  lifecycle = new Lifecycle(console.error);
  const ui = createConsoleUi({
    memo: { get: () => null, set: () => {} },
    overlayHost: document.body,
    signal: lifecycle.signal,
    doc: document,
  });
  router = new Router({ win: window, confirmLeave: async () => true, onError: console.error });
  lifecycle.own(router.start());
  mountWorlds({
    root,
    ui,
    lifecycle,
    signal: lifecycle.signal,
    router,
    route: router.route,
    capabilities: { worlds: true, extensions: true },
    onError: console.error,
  });
  if (layout) {
    const update = (route) => showContext(data.posts.find((p) => p.id === route.query.story));
    update(router.route);
    lifecycle.own(router.onChange(update));
  }
  if (single)
    lifecycle.own(
      router.onChange((route) => active(route.query.story ? 'article' : mode === 'hero' ? 'hero' : 'card')),
    );
}
mount(single ? sessionStorage.getItem(data.target) || 'article' : 'layout');
// 保留真实按钮的占位和外观。预览只允许浏览文章、头图和货架。
root.addEventListener(
  'click',
  (event) => {
    if (
      event.target.closest(
        '.featureintro,.extension-get,.sf-more,.sf-lockup-main,.sf-tile-open,.sf-article-by,.sf-article-card-open',
      )
    ) {
      readOnly();
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);
