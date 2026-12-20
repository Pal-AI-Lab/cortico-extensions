// 把扫描状态(catalog.json、packages/、comments/、assets/)、index.json 与 editorial/ 生成 v2 的发布目录 dist/site/,
// 部署到 GitHub Pages,站点根下是 v2/。格式见 DESIGN.md「v2 数据分发」。
// 只用 Node 自带的模块;图片转码要本机或 runner 上有 ffmpeg,没有时原样发布并在摘要里提醒。
// 用法:node scripts/publish.mjs [--now <ISO 时间>]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { KIND_KEYWORDS, MEDIA_LIMITS, blockReason, kb, categoryIds, fileName, loadIndex, nowArg, readJson, root, summary } from './lib.mjs';
import { eachBlock, ownerOf, packageCheck, postIds, postWindow, readLayout, readPost, readShelves, readState, removedHistory, schedule, second, writeState } from './editorial.mjs';

export const SCHEMA_V2 = 2;

const now = nowArg();
const dist = join(root, 'dist');
const cacheDir = join(root, '.media-cache');
const notes = [];

const index = loadIndex();
const catalog = readJson('catalog.json');
if (!catalog?.packages) throw new Error('catalog.json missing: run scripts/scan.mjs first');

rmSync(dist, { recursive: true, force: true });
const site = join(dist, 'site', 'v2');
const media = new Map(); // a/<hash>.<ext> → 源文件路径
const tonesPath = join(cacheDir, 'colors.json');
let tones; // 图片哈希 → { one, four },见 tone()
let tonesChanged = false;

let ffmpeg = true;
try { execFileSync('ffmpeg', ['-hide_banner', '-version'], { stdio: 'ignore' }); } catch { ffmpeg = false; notes.push('ffmpeg not found: images published as-is'); }

// ---- 列表 ----
// list.json 只放卡片、筛选与排名要的字段,不分语言;显示名与简介按作者语言拆到 text.<zh|en>.json;
// 完整的多语言文字、链接、写了更新说明的版本与版本数在详情文件里,打开详情才取。
// 下载量、评分与评论快照几乎每次同步都变,单独放进统计文件 s/stats.<哈希>.json(由 pointer.json 的 `stats` 指过去),
// 不算进这一代:只有它们变时客户端只重下这一个小文件,首屏的大文件不动。
const window = catalog.downloadsWindow;
// 榜单的统计窗口由 scan.mjs 写进 catalog.json;没有时是 catalog 不是这一版 scan 生成的
if (!window) throw new Error('catalog.json has no downloadsWindow: run scripts/scan.mjs first');
const stats = { schema: SCHEMA_V2, window, packages: {} };
const kindKeywords = new Set(Object.values(KIND_KEYWORDS));
const listed = [];
const texts = { zh: {}, en: {} };
// 按发布者拉黑的包,换成按包名列出(见下面 rules.blocked):客户端拿不到不在列表里的包的维护者,只能按包名查
const blockedByPublisher = {};
for (const [name, p] of Object.entries(catalog.packages).sort(([a], [b]) => a.localeCompare(b))) {
  const blocked = blockReason(index, name, p.maintainers);
  if (blocked && !index.blocked?.packages?.[name]) blockedByPublisher[name] = blocked;
  if (blocked) continue;
  const file = fileName(name);
  const detailSource = readJson(`packages/${file}.json`);
  const current = detailSource?.version === p.version;
  const detail = writeHashed('d', file, clean({
    schema: SCHEMA_V2, name, version: p.version,
    displayName: p.displayName, description: p.description, locales: p.locales,
    links: p.links, versionCount: p.versionCount,
    describe: current ? detailSource.describe : undefined,
    changelog: current ? detailSource.changelog : undefined,
    changelogUrl: p.changelog?.url,
  }));
  const snapshot = readJson(`comments/${file}.json`);
  const comments = snapshot ? writeHashed('c', file, { ...snapshot, schema: SCHEMA_V2 }) : undefined;
  for (const lang of ['zh', 'en']) {
    const l = p.locales?.[lang];
    const t = clean({ displayName: l?.displayName ?? p.displayName, description: l?.description ?? p.description });
    if (Object.keys(t).length) texts[lang][name] = t;
  }
  const keywords = p.keywords?.filter((k) => !kindKeywords.has(k));
  const icon = p.icon && image(p.icon, 'icon');
  const screenshots = p.screenshots?.map((s) => image(s, 'screenshot')).filter(Boolean);
  listed.push(clean({
    name, kind: p.kind, version: p.version,
    authors: p.authors ?? (p.author ? [{ name: p.author }] : undefined), maintainers: p.maintainers, license: p.license,
    keywords: keywords?.length ? keywords : undefined,
    os: p.os, created: p.created, published: p.published, deprecated: p.deprecated,
    official: p.official || undefined, isNew: p.isNew || undefined,
    tags: p.tags.length ? p.tags : undefined,
    icon,
    screenshots: screenshots?.length ? screenshots : undefined,
    screenshotColors: screenshots?.some((s) => tone(s)) ? screenshots.map((s) => tone(s) ?? '') : undefined,
    summary: p.summary,
    detail: hashOf(detail),
  }));
  stats.packages[name] = clean({
    downloads: p.downloads,
    rating: p.discussion && { up: p.discussion.up, down: p.discussion.down, comments: p.discussion.comments, discussion: p.discussion.number },
    comments: comments && hashOf(comments),
  });
}
const listedNames = new Set(listed.map((p) => p.name));

// ---- 规则:index.json 里客户端要的部分 ----
const rules = {
  schema: SCHEMA_V2,
  official: { maintainers: index.official.maintainers, githubOwners: index.official.githubOwners },
  tags: Object.fromEntries(Object.entries(index.tags).map(([id, t]) => [id, clean({ style: t.style, label: t.label, hint: t.hint })])),
  categories: Object.fromEntries(Object.entries(index.categories ?? {}).map(([id, c]) => [id, { tags: c.tags, label: c.label, hint: c.hint }])),
  certified: index.certified ?? [],
  newDays: index.newDays,
  // packages 里还加上扫描到的、按发布者拉黑的包:拉黑的包不进 list.json,客户端安装前检查与已装包的提示只能按包名查
  blocked: { ...index.blocked, packages: { ...index.blocked?.packages, ...blockedByPublisher } },
  overrides: index.overrides ?? {},
  sticky: catalog.sticky ?? {},
};

// ---- 编辑内容 ----
// 一条一个目录或文件,见 editorial/README.md;不合格的那一条跳过并写进摘要,不挡整站。
// 没写 starts 的稿子从合并后第一次被同步看到时算起,记在 editorial/state.json(见 editorial.mjs 的 readState)。
const feed = { schema: SCHEMA_V2, posts: [], shelves: {} };
const stamp = second(now);
const statePath = join(root, 'editorial', 'state.json');
const state = readState(statePath);
const checkPackage = (name) => (listedNames.has(name) ? packageCheck(index, catalog)(name) : `"${name}" is not listed (unknown or blocked)`);
const skipped = [];
const valid = new Set(); // 合格的稿子,含还没上线的;布局按它查
// 外链逐条请编辑审是 PR 检查的事;合并后的每次发布不再重复列出
const take = ({ errors, warnings }) => { skipped.push(...errors); notes.push(...warnings.filter((w) => !/: external link /.test(w))); };
const dirOf = (sub) => join(root, 'editorial', sub);
// 一小时同步两次,GitHub 的定时任务还常晚点:接下来 LOOKAHEAD_MS 里开始的稿子也先发出去,客户端按 starts 到点才显示,
// 开始时间就能准到分钟。已经结束的下次同步时拿掉,在那之前客户端按 ends 不再显示。
const LOOKAHEAD_MS = 2 * 60 * 60_000;
const horizon = second(new Date(now.getTime() + LOOKAHEAD_MS));
const read = [];
for (const id of postIds(dirOf('posts'))) {
  const r = readPost(join(dirOf('posts'), id), id, checkPackage);
  take(r);
  if (!r.post) continue;
  valid.add(id);
  state.posts[id] ??= { firstSeen: stamp };
  read.push({ ...r.post, ...postWindow(r.post, state.posts[id].firstSeen, now) });
}
// 删掉的稿子不再记;出现过的那几项留进 history,排期还要算它们
const postExists = (id) => existsSync(join(dirOf('posts'), id));
state.history.push(...removedHistory(state, postExists, stamp));
for (const id of Object.keys(state.posts)) if (!postExists(id)) delete state.posts[id];
// 货架定义一次,页面按 id 引用;只发页面用到的货架(连同它们的 fallback)
const categories = categoryIds(index);
const shelves = readShelves(dirOf('shelves'), { checkPackage, tags: new Set(Object.keys(index.tags)), categories });
take(shelves);
const layout = readLayout(join(root, 'editorial', 'layout.json'), { posts: valid, shelves: shelves.shelves, categories });
take(layout);
const heroIds = new Set(layout.layout?.heroes ?? []), exempt = new Set(layout.layout?.exempt ?? []);
// 排期规则(和 PR 检查同一个算法,见 editorial.mjs 的 schedule):先开始的先占,犯规的不发
const rejected = schedule([
  ...state.history.map((h) => ({ ...h, past: true })),
  ...read.filter((p) => !exempt.has(p.id)).map((p) => ({ id: p.id, owner: ownerOf(p), slot: heroIds.has(p.id) ? 'hero' : 'article', starts: p.starts, ends: p.ends })),
]);
for (const [id, why] of rejected) notes.push(`editorial/posts/${id}: not published: ${why}`);
for (const p of read) {
  if (rejected.has(p.id) || p.starts > horizon || stamp >= p.ends) continue;
  // 发出去的记下来(快开始的客户端到点自己显示):清理时只有出现过的才占排期额度,被排期规则拦下、没上过的不算
  state.posts[p.id].shown = true;
  if (exempt.has(p.id)) delete state.posts[p.id].counted;
  else state.posts[p.id].counted = { owner: ownerOf(p), slot: heroIds.has(p.id) ? 'hero' : 'article', starts: p.starts, ends: p.ends };
  for (const t of Object.values(p.text)) for (const b of eachBlock(t.article)) if (b.kind === 'image') { b.src = addMedia(b.src); const c = tone(b.src); if (c) b.color = c; }
  const cover = addMedia(p.cover), avatar = p.author && addMedia(p.author.avatar);
  const eyebrow = layout.layout?.eyebrows[p.id];
  // 「正在发生」里新的在前。封面带 2×2 的四个底色(左上、右上、左下、右下),视频没出来前也用它
  feed.posts.push(clean({
    ...p, cover, coverColors: tone(cover, 2), ...(p.video ? { video: addMedia(p.video) } : {}),
    ...(p.author ? { author: { name: p.author.name, avatar } } : {}), ...(eyebrow ? { eyebrow } : {}),
  }));
}
feed.posts.sort((x, y) => y.starts.localeCompare(x.starts) || x.id.localeCompare(y.id));
writeState(statePath, state);
if (layout.layout) {
  for (const id of [...layout.used].sort()) feed.shelves[id] = shelves.shelves.get(id);
  // 头图只给发出去的稿子(含快开始的,客户端到点才显示);客户端每次随机排,超过 10 张时随机取 10 张。
  // 一张都没有在显示时客户端用内置的兜底头图。
  const shown = new Set(feed.posts.map((p) => p.id));
  feed.layout = { heroes: layout.layout.heroes.filter((id) => shown.has(id)), pages: layout.layout.pages };
  if (!feed.posts.some((p) => feed.layout.heroes.includes(p.id) && p.starts <= stamp)) notes.push('no hero is live: clients show their built-in fallback hero');
}

// ---- 写一代 ----
const list = { schema: SCHEMA_V2, packages: listed };
const parts = { list, rules, feed, 'text.zh': { schema: SCHEMA_V2, packages: texts.zh }, 'text.en': { schema: SCHEMA_V2, packages: texts.en } };
const generation = hash(JSON.stringify(parts)).slice(0, 12);
for (const [part, value] of Object.entries(parts)) write(join(site, 'g', generation, `${part}.json`), value);
for (const [path, source] of media) {
  const target = join(site, path);
  if (!existsSync(target)) { mkdirSync(dirname(target), { recursive: true }); copyFileSync(source, target); }
}

if (tonesChanged) { mkdirSync(cacheDir, { recursive: true }); writeFileSync(tonesPath, JSON.stringify(tones)); }
const statsPath = writeHashed('s', 'stats', stats);
write(join(site, 'pointer.json'), { schema: SCHEMA_V2, generation, stats: hashOf(statsPath), generated: now.toISOString() });

const size = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).reduce((n, d) => n + statSync(join(d.parentPath, d.name)).size, 0);
const gen = join(site, 'g', generation);
summary([
  `### Published generation \`${generation}\``,
  `- ${listed.length} packages listed (${Object.keys(catalog.packages).length - listed.length} blocked left out)`,
  `- first load: ${['list', 'rules', 'feed', 'text.zh'].map((p) => `${p}.json ${kb(statSync(join(gen, `${p}.json`)).size)} (gzip ${kb(gzipSync(readFileSync(join(gen, `${p}.json`))).length)})`).join(', ')}`,
  `- stats (re-read when only downloads, ratings or comments change): ${kb(statSync(join(site, statsPath)).size)} (gzip ${kb(gzipSync(readFileSync(join(site, statsPath))).length)})`,
  `- editorial: ${feed.posts.filter((p) => p.starts <= stamp).length} posts live, ${feed.posts.filter((p) => p.starts > stamp).length} starting within ${LOOKAHEAD_MS / 3_600_000} h, ${feed.layout?.heroes.length ?? 0} heroes, ${Object.keys(feed.shelves).length} shelves on ${Object.keys(feed.layout?.pages ?? {}).length} pages${feed.layout ? '' : ', no layout (clients use their default shelves)'}`,
  ...(skipped.length ? ['', '#### Skipped editorial entries', '', ...skipped.map((e) => `- ${e}`), ''] : []),
  `- details ${kb(size(join(site, 'd')))}, comment snapshots ${kb(existsSync(join(site, 'c')) ? size(join(site, 'c')) : 0)}, media ${kb(size(join(site, 'a')))} (${media.size} files); site ${kb(size(join(dist, 'site')))}`,
  ...notes.map((n) => `- ${n}`),
].join('\n'));

// ---- 工具 ----

/** `v2/<dir>/<file>.<hash>.json`,内容没变哈希就不变,地址也不变;哈希是文件内容 sha256 的前 12 位,客户端拿来核对。返回相对 v2/ 的路径。 */
function writeHashed(dir, file, value) {
  const body = JSON.stringify(value);
  const path = `${dir}/${file}.${hash(body).slice(0, 12)}.json`;
  write(join(site, path), body);
  return path;
}

/** `d/<file>.<hash>.json` 里的哈希;客户端按包名与哈希拼回路径。 */
function hashOf(path) { return /\.([0-9a-f]{12})\.json$/.exec(path)[1]; }

function write(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
}

function hash(data) { return createHash('sha256').update(data).digest('hex'); }

/** 扫描状态里的一张图(assets/ 下的相对路径)转成发布格式并按内容哈希命名,返回 `a/<哈希>.<扩展名>`。 */
function image(path, variant) {
  const source = join(root, path);
  if (!existsSync(source)) return undefined;
  return addMedia(transcode(source, variant));
}

function addMedia(file) {
  const ext = /\.[^.]+$/.exec(file)[0];
  const key = `a/${hash(readFileSync(file)).slice(0, 16)}${ext}`;
  media.set(key, file);
  return key;
}

/** SVG 原样;其余转 WebP,图标缩到 128px 见方以内、截图缩到 1600×1000 以内。转好的按源文件哈希缓存,下次不重转。 */
function transcode(source, variant) {
  if (!ffmpeg || source.endsWith('.svg')) return source;
  const out = join(cacheDir, `${hash(readFileSync(source)).slice(0, 24)}-${variant}.webp`);
  if (existsSync(out)) return out;
  mkdirSync(cacheDir, { recursive: true });
  const [w, h] = variant === 'icon' ? [MEDIA_LIMITS.icon.size, MEDIA_LIMITS.icon.size] : [MEDIA_LIMITS.screenshot.width, MEDIA_LIMITS.screenshot.height];
  try {
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', source, '-frames:v', '1',
      '-vf', `scale='min(${w},iw)':'min(${h},ih)':force_original_aspect_ratio=decrease`, '-c:v', 'libwebp', '-quality', variant === 'icon' ? '85' : '80', out]);
  } catch {
    notes.push(`could not transcode ${source.slice(root.length)}, published as-is`);
    return source;
  }
  return out;
}

/**
 * 图片的底色:客户端在图片下载完之前先垫这个颜色。`grid` 为 1 时是整张的平均色,为 2 时是 2×2 四块各自的平均色
 * (左上、右上、左下、右下)。带透明的图先垫在中灰上再取色。SVG、视频与没有 ffmpeg 时不给。
 * 结果按发布文件的哈希缓存在 .media-cache/colors.json,只算新图。
 */
function tone(key, grid = 1) {
  if (!ffmpeg || !key?.endsWith('.webp')) return undefined;
  const id = key.slice(2, 18);
  tones ??= existsSync(tonesPath) ? JSON.parse(readFileSync(tonesPath, 'utf8')) : {};
  if (!tones[id]) {
    let raw;
    try {
      raw = execFileSync('ffmpeg', ['-v', 'error', '-i', media.get(key), '-frames:v', '1', '-vf', 'scale=16:16:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 16 });
    } catch { return undefined; }
    const block = (x0, y0, size) => {
      const sum = [0, 0, 0];
      for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) {
        const i = (y * 16 + x) * 4, a = raw[i + 3] / 255;
        for (let c = 0; c < 3; c++) sum[c] += raw[i + c] * a + 128 * (1 - a);
      }
      return `#${sum.map((v) => Math.round(v / (size * size)).toString(16).padStart(2, '0')).join('')}`;
    };
    tones[id] = { one: block(0, 0, 16), four: [block(0, 0, 8), block(8, 0, 8), block(0, 8, 8), block(8, 8, 8)] };
    tonesChanged = true;
  }
  return grid === 2 ? tones[id].four : tones[id].one;
}

function clean(o) { return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)); }
