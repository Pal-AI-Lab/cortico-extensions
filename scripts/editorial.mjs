// 编辑内容(editorial/)的读取与校验,publish.mjs 与 PR 检查(check-editorial.mjs)共用。格式见 editorial/README.md。
//
//   editorial/posts/<id>/      一篇稿子,开发者走 PR 提交:post.json、<语言>.md、cover.webp、可选 video.webm、images/*.webp
//   editorial/shelves/<id>.json  一个货架(样式与内容),官方维护;任何页面都按 id 引用
//   editorial/layout.json      头图轮播与各页的货架 id,官方维护
//
// 只用 Node 自带的模块。读不出或不合格的条目返回 errors,调用方跳过这一条;warnings 只提醒,不挡发布。
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGS, blockReason, kb, tagStyle } from './lib.mjs';
import { eachBlock, parseArticle } from './markdown.mjs';

export { eachBlock };

export const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/**
 * 时间精确到秒(秒可以不写),要写时区:`2027-01-01T20:00+08:00`、`2027-01-01T20:00:30+08:00` 或 `2027-01-01T12:00Z`。
 * 内部一律换成 UTC 的 `YYYY-MM-DDTHH:MM:SSZ`。
 */
const TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})$/;
/** 没写结束时间的稿子挂几天。 */
export const DEFAULT_DAYS = 30;
/** 下架后稿子目录在仓库里再留几天(这段时间里编辑改 `ends` 还能续上),然后由每日清理删掉。 */
export const KEEP_DAYS = 7;
/** 带时区的时间换成 UTC 的 `YYYY-MM-DDTHH:MM:SSZ`;格式不对时 undefined。 */
export function utc(value) {
  const m = typeof value === 'string' ? TIME.exec(value) : null;
  if (!m) return undefined;
  // 日历上没有的日子(2 月 30 日)、24 点以后、60 秒、超过 ±14 小时的时区都不认
  const [y, mo, d, h, mi, s = 0] = m.slice(1, 7).map((v) => (v === undefined ? undefined : Number(v)));
  const local = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  if (local.getUTCMonth() !== mo - 1 || local.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return undefined;
  const zone = m[7];
  const offset = zone === 'Z' ? 0 : (zone[0] === '-' ? -1 : 1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4, 6)));
  if (Math.abs(offset) > 14 * 60) return undefined;
  return second(new Date(local.getTime() - offset * 6e4));
}
/** UTC 的 `YYYY-MM-DDTHH:MM:SSZ`(去掉毫秒)。所有时间都写成这一种,才能按字符串比先后。 */
export const second = (date) => `${date.toISOString().slice(0, 19)}Z`;
export const addDays = (iso, days) => second(new Date(Date.parse(iso) + days * 864e5));

/**
 * 一篇稿子实际的上线与下架时间:没写 `starts` 的从合并后第一次被同步看到算起(`firstSeen`,还没看到过时是 `now`),
 * 没写 `ends` 的挂 DEFAULT_DAYS 天。
 */
export function postWindow(post, firstSeen, now) {
  const starts = post.starts ?? firstSeen ?? second(now);
  return { starts, ends: post.ends ?? addDays(starts, DEFAULT_DAYS) };
}

/** editorial/posts/ 下的稿子 id(目录名),`_` 开头的(模板)不算,排好序。 */
export function postIds(postsDir) {
  return existsSync(postsDir) ? readdirSync(postsDir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => d.name).sort() : [];
}

/**
 * editorial/state.json,由 Action 提交,不手改:
 *   posts:   { <id>: { firstSeen, shown?, counted?, reminded? } }  发布记第一次看到稿子的时间、真在市场上出现过(shown)、
 *                                                 出现过而且占排期额度的那几项(counted:{ owner, slot, starts, ends },exempt 的不记);
 *                                                 提醒记提醒过的下架时间
 *   history: [{ id, owner, slot, starts, ends }]  删掉的、出现过的稿子只留这几项,排期规则(schedule)还要算它们;
 *                                                 下架满 SCHEDULE.windowDays 天的不再影响排期,清理时去掉
 */
export function readState(file) {
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  state.posts ??= {};
  state.history = Array.isArray(state.history) ? state.history : [];
  return state;
}
export const writeState = (file, state) => writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);

/**
 * 目录已经不在(PR 删掉或改了名)、但在市场上出现过而且占额度的稿子,要记进 history 的那几项:下架时间按实际消失的时间 `stamp` 截断。
 * 不这样记,删掉在上的稿子、换个 id 再投就能绕过冷却与额度。`exists(id)` 说这篇的目录还在不在。
 */
export function removedHistory(state, exists, stamp) {
  return Object.entries(state.posts)
    .filter(([id, entry]) => !exists(id) && entry.counted && entry.counted.starts <= stamp)
    .map(([id, { counted }]) => ({ id, ...counted, ends: counted.ends < stamp ? counted.ends : stamp }));
}

/**
 * 排期规则,每个扩展(不挂扩展的按作者名)的头图与文章分开算:同一时间最多一篇头图、一篇文章;一篇下架后冷却 cooldownDays 天,
 * 同一种的下一篇才能上;任意 windowDays 天里在上的天数加起来不超过 maxDays 天(一篇最长也就是 maxDays 天)。
 * 编辑在 layout.json 的 `exempt` 里列的稿子不受这些限制,也不占别的稿子的额度。
 */
export const SCHEDULE = { cooldownDays: 14, windowDays: 60, maxDays: 30 };
/** 稿子算在谁名下:挂扩展的是扩展,不挂的是作者名。 */
export const ownerOf = (post) => (post.package ? `package:${post.package}` : `author:${post.author?.name ?? ''}`);
const DAY = 864e5;
const dayText = (ms) => `${Math.round((ms / DAY) * 10) / 10} days`;

/**
 * 按排期规则挑出不能上的稿子。`entries` 是 `{ id, owner, slot: 'hero' | 'article', starts, ends, past? }`,`past` 是 state.json
 * 里已经删掉的稿子(只算额度,总是留着)。同一个名下、同一种的稿子按开始时间排,先开始的先占;返回 id → 原因。
 */
export function schedule(entries) {
  const rejected = new Map();
  const groups = new Map();
  for (const e of entries) {
    const key = `${e.owner}\u0000${e.slot}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...e, from: Date.parse(e.starts), to: Date.parse(e.ends) });
  }
  const { cooldownDays, windowDays, maxDays } = SCHEDULE;
  for (const list of groups.values()) {
    list.sort((x, y) => x.from - y.from || x.id.localeCompare(y.id));
    const kept = list.filter((e) => e.past);
    for (const e of list) {
      if (e.past) continue;
      const what = e.slot === 'hero' ? 'hero' : 'article';
      const who = e.owner.replace(/^(package|author):/, '');
      let why = '';
      if (e.to - e.from > maxDays * DAY) why = `is up for ${dayText(e.to - e.from)}; a post stays up at most ${maxDays} days`;
      const clash = !why && kept.find((k) => k.from < e.to && e.from < k.to);
      if (clash) why = `overlaps the ${what} "${clash.id}" (${clash.starts} – ${clash.ends}); "${who}" has one ${what} at a time`;
      const near = !why && kept.find((k) => (k.to <= e.from && e.from < k.to + cooldownDays * DAY) || (e.to <= k.from && k.from < e.to + cooldownDays * DAY));
      if (near) why = `starts too soon after the ${what} "${near.id}" (${near.starts} – ${near.ends}); wait ${cooldownDays} days after one ends before the next`;
      if (!why) {
        // 任意 windowDays 天里的总天数:最紧的窗口总从某一篇开始的时候开始,或在某一篇结束的时候结束
        const all = [...kept, e];
        const span = windowDays * DAY;
        const most = Math.max(...all.flatMap((x) => [x.from, x.to - span]).map((t) => all.reduce((sum, x) => sum + Math.max(0, Math.min(x.to, t + span) - Math.max(x.from, t)), 0)));
        if (most > maxDays * DAY + 1000) why = `would put ${dayText(most)} of ${what}s for "${who}" within ${windowDays} days; at most ${maxDays}`;
      }
      if (why) rejected.set(e.id, why); else kept.push(e);
    }
  }
  return rejected;
}

/**
 * 眉题的类型:头图左上角与文章里的那一小行,编辑挂头图时在 layout.json 的 `eyebrows` 里选,作者不写。
 * 各语言的文字在客户端里(strings 的 eyebrows);没挂眉题的显示稿子的种类(介绍、活动)。加新类型时客户端先加文字。
 */
export const EYEBROWS = ['new', 'update', 'guide', 'interview', 'behind', 'picks', 'collab'];

/**
 * 稿子里的文件规格。开发者交成品,仓库不转码;超了就不收。依据见 editorial/README.md「媒体规格的依据」:
 * 像素 = 客户端里最大的显示尺寸 × 屏幕倍率;字节 = 实测 WebP(质量 80)每像素位数的 95 分位 × 像素数,再留一点余量。
 */
export const POST_LIMITS = {
  // 头图最大显示 1120×620(CSS 像素),1.5 倍屏要 1680 宽;文章封面最大 880×440,2 倍屏要 1760 宽。取标准的 1920×1080。
  // 1920×1080 按每像素 0.88 位(实测 95 分位)是 228 KB。
  cover: { width: 1920, height: 1080, bytes: 250 * 1024 },
  // 视频只在头图里播,1280×720 在 1120 宽的头图里是 1.14 倍屏;动态画面不显糊。实测的游戏画面 AV1 是 1.8 Mbps,8 秒 1.8 MB。
  video: { maxWidth: 1280, maxHeight: 720, ratio: 16 / 9, seconds: 8, fps: 30, bytes: 2048 * 1024 },
  // 文章配图最大显示 880 宽、560 高,按 2 倍屏;1760×1120 按 0.88 位是 217 KB
  image: { maxWidth: 1760, maxHeight: 1120, bytes: 250 * 1024, count: 12 },
  // 不挂扩展的稿子的作者头像,和扩展图标一样 128×128;实测 121 个扩展图标 95 分位 7.5 KB、最大 10 KB
  avatar: { width: 128, height: 128, bytes: 16 * 1024 },
  // 标题与介绍是显示宽度(textWidth):头图上两行。窗口最窄(1100 宽、侧栏开着)时两行放得下中文 20 字 / 英文 42 个字母的标题、
  // 中文 44 字 / 英文 99 个字母的介绍;介绍在「正在发生」的卡片上也是两行,最窄时放得下中文 32 字。超出时客户端显示省略号。
  text: { title: 40, summary: 64, author: 40 },
  // 一种语言的正文解析成块后的 JSON 大小:feed.json 里所有稿子的全文每个客户端都要下,公式与长表格最占地方。
  // 实测首期稿子 1.5–3 KB,一篇放几十个公式约 30–50 KB
  articleBytes: 64 * 1024,
  // 一种语言的 .md 源文件,在解析之前先拦:解析器遇到成片的 `_a `、`**a ` 这类写法时耗时随长度平方增长(实测 30 KB 7 秒、
  // 60 KB 26 秒),不先拦的话一个 PR 就能把检查拖到超时。32 KB 约合中文 1 万字、英文 5000 词,首期稿子不到 3 KB;
  // 最坏的输入解析 7 秒上下,11 种语言加起来也在检查的时限里。
  sourceBytes: 32 * 1024,
  /** 整篇的上限就是各项上限加起来(5.5 MB),防的是以后加了别的文件 */
  get dirBytes() { return this.cover.bytes + this.video.bytes + this.image.count * this.image.bytes + this.avatar.bytes + LANGS.length * this.sourceBytes + 16 * 1024; },
};
/** 稿子的种类(介绍、活动),也是「正在发生」认的条目种类;市场不自动生成条目。 */
export const POST_KINDS = ['story', 'event'];
/**
 * 货架类型(editorial/shelves/<id>.json)。内容从哪来:happening 是开发者走 PR 投的稿子(不自动生成,没有在上的稿子时整排不显示);
 * collection 是编辑挑的包;packages 与 chart 由数据自动算出。
 */
export const SHELF_TYPES = ['happening', 'collection', 'packages', 'chart'];
export const CHARTS = ['hot', 'rising', 'new', 'rated'];
/** 一排包的样式:两行小条、大卡片、带名次的三行小条。 */
export const SHELF_STYLES = ['lockups', 'tiles', 'ranked'];
const TINT = /^#[0-9a-fA-F]{6}$/;

/** 包能不能被编辑内容引用:在市场里、没被拉黑、不带警示标签。返回原因,能用时是空串。 */
export function packageCheck(index, catalog) {
  return (name) => {
    const p = catalog.packages?.[name];
    if (!p) return `"${name}" is not in the market`;
    if (blockReason(index, name, p.maintainers)) return `"${name}" is blocked`;
    if (p.tags?.some((t) => tagStyle(index, t) === 'warning')) return `"${name}" has a warning tag`;
    return '';
  };
}

// ---------- 稿子 ----------

/**
 * 读一篇稿子。`dir` 是 editorial/posts/<id>/ 的绝对路径;`checkPackage` 见 packageCheck。
 * 返回 `post` 里的媒体是绝对路径,调用方换成发布后的地址。
 */
export function readPost(dir, id, checkPackage) {
  const errors = [], warnings = [];
  const where = `editorial/posts/${id}`;
  const err = (msg) => errors.push(`${where}: ${msg}`);
  const warn = (msg) => warnings.push(`${where}: ${msg}`);
  if (!ID.test(id) || id.length > 48) err('the directory name is the post id: lowercase letters, digits and single hyphens, at most 48 characters');

  // 只认这些文件
  let total = 0;
  const entries = readdirSync(dir, { recursive: true, withFileTypes: true });
  for (const d of entries) if (d.isSymbolicLink()) err(`symbolic links are not allowed ("${d.name}")`);
  const files = entries.filter((d) => d.isFile())
    .map((d) => join(d.parentPath, d.name).slice(dir.length + 1).replace(/\\/g, '/'));
  for (const f of files) {
    total += statSync(join(dir, f)).size;
    const ok = f === 'post.json' || f === 'cover.webp' || f === 'video.webm' || f === 'avatar.webp'
      || (f.endsWith('.md') && LANGS.includes(f.slice(0, -3)))
      || /^images\/[a-z0-9][a-z0-9._-]*\.webp$/.test(f);
    if (!ok) err(`unexpected file "${f}" (allowed: post.json, <language>.md, cover.webp, video.webm, avatar.webp, images/*.webp)`);
  }
  if (total > POST_LIMITS.dirBytes) err(`the post is ${kb(total)}, over ${kb(POST_LIMITS.dirBytes)}`);

  // post.json
  let meta;
  try { meta = JSON.parse(readFileSync(join(dir, 'post.json'), 'utf8')); } catch (e) { err(`post.json: ${existsSync(join(dir, 'post.json')) ? e.message : 'missing'}`); return { errors, warnings }; }
  for (const key of Object.keys(meta)) if (!['package', 'author', 'kind', 'starts', 'ends'].includes(key)) warn(`post.json: unknown field "${key}" is ignored`);
  // 挂扩展的稿子署名用扩展的;不挂扩展的写 author(名字 + 本目录的 avatar.webp)
  let author;
  const avatar = join(dir, 'avatar.webp');
  if (meta.package !== undefined) {
    const why = typeof meta.package === 'string' ? checkPackage(meta.package) : 'post.json: "package" is an npm package name';
    if (why) err(why);
    if (meta.author !== undefined) warn('post.json: "author" is ignored when the post is about a package (the byline comes from the package)');
    if (existsSync(avatar)) err('avatar.webp is only for posts without "package"');
  } else {
    const name = typeof meta.author?.name === 'string' ? meta.author.name.trim() : '';
    if (!name) err('post.json: a post without "package" needs "author": { "name": "…" } and avatar.webp');
    else if ([...name].length > POST_LIMITS.text.author) err(`post.json: author.name is longer than ${POST_LIMITS.text.author} characters`);
    if (!existsSync(avatar)) err('avatar.webp is required for a post without "package"');
    else checkImage(avatar, 'avatar.webp', POST_LIMITS.avatar, err);
    author = { name, avatar };
  }
  if (!POST_KINDS.includes(meta.kind)) err(`post.json: "kind" must be ${POST_KINDS.map((k) => `"${k}"`).join(' or ')}`);
  const starts = meta.starts === undefined ? undefined : utc(meta.starts);
  const ends = meta.ends === undefined ? undefined : utc(meta.ends);
  const timeHelp = 'a time with its zone, like "2027-01-01T20:00+08:00" or "2027-01-01T12:00Z"';
  if (meta.starts !== undefined && !starts) err(`post.json: "starts" must be ${timeHelp}`);
  if (meta.ends !== undefined && !ends) err(`post.json: "ends" must be ${timeHelp}`);
  if (starts && ends && ends <= starts) err('post.json: "ends" is not after "starts"');

  // 媒体
  const cover = join(dir, 'cover.webp');
  if (!existsSync(cover)) err('cover.webp is required');
  else checkImage(cover, 'cover.webp', POST_LIMITS.cover, err);
  const video = join(dir, 'video.webm');
  if (existsSync(video)) checkVideo(video, err, warn);
  const images = files.filter((f) => f.startsWith('images/'));
  if (images.length > POST_LIMITS.image.count) err(`at most ${POST_LIMITS.image.count} images`);
  for (const f of images) checkImage(join(dir, f), f, POST_LIMITS.image, err);

  // 各语言的文章
  const text = {};
  const used = new Set();
  for (const lang of LANGS) {
    const file = join(dir, `${lang}.md`);
    if (!existsSync(file)) { if (lang === 'zh' || lang === 'en') err(`${lang}.md is required`); continue; }
    const bytes = statSync(file).size;
    if (bytes > POST_LIMITS.sourceBytes) { err(`${lang}.md is ${kb(bytes)}, over ${kb(POST_LIMITS.sourceBytes)}; split it or trim it`); continue; }
    const parsed = parseMarkdownPost(readFileSync(file, 'utf8'));
    for (const e of parsed.errors) err(`${lang}.md: ${e}`);
    for (const w of parsed.warnings) warn(`${lang}.md: ${w}`);
    for (const b of eachBlock(parsed.blocks)) {
      if (b.kind !== 'image') continue;
      if (!images.includes(b.src)) err(`${lang}.md: image "${b.src}" is not in images/`);
      used.add(b.src);
      b.src = join(dir, b.src);
    }
    const size = Buffer.byteLength(JSON.stringify(parsed.blocks));
    if (size > POST_LIMITS.articleBytes) err(`${lang}.md: the article is ${Math.ceil(size / 1024)} KB once converted, over ${POST_LIMITS.articleBytes / 1024} KB (formulas and long tables take the most); split it or trim it`);
    text[lang] = { ...parsed.meta, article: parsed.blocks };
  }
  for (const f of images) if (!used.has(f)) warn(`${f} is not used by any language`);
  if (errors.length) return { errors, warnings };
  return {
    errors, warnings,
    post: {
      id, ...(meta.package !== undefined ? { package: meta.package } : { author }), kind: meta.kind,
      ...(starts ? { starts } : {}), ...(ends ? { ends } : {}), cover, ...(existsSync(video) ? { video } : {}), text,
    },
  };
}

/**
 * 一种语言的稿子:开头 `---` 之间是 `title` 与 `summary`,后面是 Markdown 正文(scripts/markdown.mjs 解析成块)。
 * 标题与介绍按显示宽度限长(textWidth):头图上最多两行,窗口最窄时两行放得下的量。眉题由编辑在 layout.json 里挂,作者不写。
 */
export function parseMarkdownPost(source) {
  const errors = [], warnings = [];
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const meta = {};
  let at = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.indexOf('---', 1);
    if (end < 0) errors.push('the front matter has no closing "---"');
    for (const [i, line] of lines.slice(1, end < 0 ? 1 : end).entries()) {
      if (!line.trim() || line.trimStart().startsWith('#')) continue;
      const m = /^([a-zA-Z]+)\s*:\s*(.*)$/.exec(line);
      if (!m) { errors.push(`line ${i + 2}: front matter lines are "key: value"`); continue; }
      const value = m[2].trim().replace(/^(["'])(.*)\1$/, '$2');
      if (['title', 'summary'].includes(m[1])) meta[m[1]] = value;
      else if (m[1] === 'eyebrow') errors.push(`line ${i + 2}: the eyebrow is chosen by the market team when a post goes on the front page; remove "eyebrow"`);
      else warnings.push(`line ${i + 2}: unknown front matter key "${m[1]}" is ignored`);
    }
    at = end < 0 ? lines.length : end + 1;
  } else errors.push('starts with a front matter block between "---" lines (title, summary)');
  for (const key of ['title', 'summary']) {
    if (!meta[key]) { errors.push(`front matter "${key}" is required`); continue; }
    const width = textWidth(meta[key]), max = POST_LIMITS.text[key];
    if (width > max) errors.push(`front matter "${key}" is ${width} wide, over ${max} (a Chinese, Japanese or Korean character or an emoji counts 2, others 1)`);
  }
  const blocks = parseArticle(lines.slice(at), at + 1, errors, warnings);
  if (!blocks.length) errors.push('the article has no text');
  return { meta, blocks, errors, warnings };
}

/** 显示宽度:中日韩文字、全角符号与 emoji 算 2,其余算 1。 */
export function textWidth(text) {
  let n = 0;
  for (const ch of text) n += WIDE.test(ch) ? 2 : 1;
  return n;
}
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u1100-\u115f\u2e80-\u303e\u3040-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\p{Extended_Pictographic}]/u;

// ---------- 货架与布局 ----------

/**
 * `editorial/shelves/<id>.json`:一个货架,文件名就是货架 id。货架定义一次,`layout.json` 里任何页面都按 id 引用它,
 * 同一个货架可以放进好几页。头图轮播固定在发现页最上面,不算货架。
 *
 *   { "type": "happening", "kinds"? }                                 正在发生:稿子(头图与兜底头图除外)与最近更新
 *   { "type": "collection", "title", "subtitle"?, "packages": [...] }   编辑挑的包(至少 3 个能用的)
 *   { "type": "packages", "title", "query": { "category"?, "tags"?, "certified"?, "official"?, "sort"?, "limit"? } }
 *                                                                     按条件挑包的一排,客户端现算(Coo 认证就是 certified: true)
 *   { "type": "chart", "chart": "hot|rising|new|rated" }               榜单的前几名
 *
 * 任一货架可带 `title` / `subtitle`(换掉默认的)、`style`(lockups、tiles、ranked)、`tint`(底色 #rrggbb)、
 * `color`(标题与「查看全部」的文字颜色 #rrggbb)与 `fallback`(另一个货架的 id):
 * 以后加了新类型,还不认识它的旧客户端显示 fallback。
 * `checkPackage` 见 packageCheck,`tags` 是标签词表,`categories` 是类别 id(lib.mjs 的 categoryIds)。不能用的包去掉并提醒;不合格时整个货架不收。
 */
export function readShelf(file, id, { checkPackage, tags, categories }) {
  const errors = [], warnings = [];
  const where = `editorial/shelves/${id}.json`;
  let s;
  try { s = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return { errors: [`${where}: ${e.message}`], warnings }; }
  const fail = (msg) => errors.push(`${where}: ${msg}`);
  if (!ID.test(id)) fail('the file name is the shelf id: lowercase letters, digits and hyphens');
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { errors: [`${where}: a shelf is an object with "type"`], warnings };
  const words = (field, required) => {
    const t = s[field];
    if (t === undefined && !required) return;
    if (!t || typeof t !== 'object' || !t.zh?.trim() || !t.en?.trim()) { fail(`"${field}" needs both zh and en`); return; }
    for (const lang of Object.keys(t)) if (!LANGS.includes(lang)) fail(`"${field}" has an unknown language "${lang}"`);
    return t;
  };
  // 所有货架都可以有的:标题、副标题(换掉默认的)、底色、文字颜色、旧客户端用的替身
  const common = {};
  const title = words('title', s.type === 'packages' || s.type === 'collection'), subtitle = words('subtitle', false);
  if (title) common.title = title;
  if (subtitle) common.subtitle = subtitle;
  for (const key of ['tint', 'color']) {
    if (s[key] !== undefined) { if (TINT.test(s[key])) common[key] = s[key].toLowerCase(); else fail(`${key} is a colour like "#3f7cff"`); }
  }
  if (s.fallback !== undefined) { if (typeof s.fallback === 'string' && ID.test(s.fallback) && s.fallback !== id) common.fallback = s.fallback; else fail('fallback is the id of another shelf'); }
  const style = (fallbackStyle) => {
    if (s.style === undefined) return fallbackStyle;
    if (SHELF_STYLES.includes(s.style)) return s.style;
    fail(`style must be one of ${SHELF_STYLES.join(', ')}`); return undefined;
  };
  const known = ['type', 'title', 'subtitle', 'style', 'tint', 'color', 'fallback'];
  let out, own = [];
  switch (s.type) {
    case 'happening': {
      own = ['kinds'];
      const kinds = s.kinds ?? POST_KINDS;
      if (!Array.isArray(kinds) || !kinds.length || kinds.some((k) => !POST_KINDS.includes(k))) fail(`kinds is a list of ${POST_KINDS.join(', ')}`);
      out = { type: 'happening', ...(s.kinds ? { kinds: [...new Set(kinds)] } : {}) };
      break;
    }
    case 'collection': {
      own = ['packages'];
      const packages = [];
      for (const name of Array.isArray(s.packages) ? s.packages : []) {
        const why = checkPackage(name);
        if (why) warnings.push(`${where}: ${why}, left out`);
        else if (!packages.includes(name)) packages.push(name);
      }
      if (packages.length < 3) fail(`needs at least 3 usable packages (has ${packages.length})`);
      out = { type: 'collection', style: style('lockups'), packages };
      break;
    }
    case 'chart':
      own = ['chart'];
      if (!CHARTS.includes(s.chart)) fail(`chart must be one of ${CHARTS.join(', ')}`);
      out = { type: 'chart', chart: s.chart, style: style('ranked') };
      break;
    case 'packages': {
      own = ['query'];
      const q = s.query ?? {};
      if (q.category !== undefined && !categories.includes(q.category)) fail(`query.category must be one of ${categories.join(', ')}`);
      for (const t of q.tags ?? []) if (!tags.has(t)) fail(`tag "${t}" is not in the vocabulary`);
      if (q.sort !== undefined && !CHARTS.includes(q.sort)) fail(`query.sort must be one of ${CHARTS.join(', ')}`);
      if (q.limit !== undefined && !(Number.isInteger(q.limit) && q.limit >= 3 && q.limit <= 30)) fail('query.limit is 3–30');
      for (const key of Object.keys(q)) if (!['category', 'tags', 'certified', 'official', 'sort', 'limit'].includes(key)) warnings.push(`${where}: unknown query field "${key}" is ignored`);
      out = {
        type: 'packages', style: style('lockups'),
        query: Object.fromEntries(Object.entries({ category: q.category, tags: q.tags?.length ? q.tags : undefined, certified: q.certified === true || undefined, official: q.official === true || undefined, sort: q.sort, limit: q.limit }).filter(([, v]) => v !== undefined)),
      };
      break;
    }
    default: fail(`unknown shelf type "${s.type}"`);
  }
  for (const key of Object.keys(s)) if (![...known, ...own].includes(key)) warnings.push(`${where}: unknown field "${key}" is ignored`);
  return errors.length ? { errors, warnings } : { errors, warnings, shelf: { ...out, ...common } };
}

/** `editorial/shelves/` 下的全部货架(`_` 开头的文件是草稿,不读)。返回 id → 货架,不合格的不在里面。 */
export function readShelves(dir, opts) {
  const errors = [], warnings = [], shelves = new Map();
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort() : [];
  for (const file of files) {
    const id = file.slice(0, -5), read = readShelf(join(dir, file), id, opts);
    errors.push(...read.errors); warnings.push(...read.warnings);
    if (read.shelf) shelves.set(id, read.shelf);
  }
  return { errors, warnings, shelves };
}

/** 页面名是不是认得的:发现页 `discover`,或某个类别自己的页 `category:<类别 id>`。 */
export const isPage = (page, categories) => page === 'discover' || (page.startsWith('category:') && categories.includes(page.slice('category:'.length)));

/**
 * `editorial/layout.json`:`heroes` 是放进头图轮播的稿子(轮播固定在发现页最上面,客户端每次随机排、最多 10 张);
 * `eyebrows` 是稿子 id → 眉题类型(EYEBROWS),头图、卡片与文章里都显示它;`exempt` 是编辑授权、不受排期规则(schedule)限制的稿子;
 * `pages` 是各页从上到下的货架 id,页面是 `discover` 或 `category:<类别 id>`;同一个货架可以出现在好几页。
 * 没写的类别页,客户端按类别给默认的几排(热门、上升最快、新品)。
 *
 * `posts` 是合格的稿子 id(含还没上线的),`shelves` 是 readShelves 读到的货架。
 * 返回的 `layout` 只含认得的字段;引用不存在的稿子或货架的去掉并记进 errors,其余照常。
 * `used` 是页面用到的货架与它们的 fallback,发布时只发这些。
 */
export function readLayout(file, { posts, shelves, categories }) {
  const errors = [], warnings = [];
  const where = 'editorial/layout.json';
  let raw;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return { errors: [`${where}: ${existsSync(file) ? e.message : 'missing'}`], warnings }; }
  for (const key of Object.keys(raw)) if (!['heroes', 'eyebrows', 'exempt', 'pages'].includes(key)) warnings.push(`${where}: unknown field "${key}" is ignored`);
  const heroes = [];
  for (const id of Array.isArray(raw.heroes) ? raw.heroes : []) {
    if (!posts.has(id)) errors.push(`${where}: hero "${id}" is not a usable post`);
    else if (!heroes.includes(id)) heroes.push(id);
  }
  const eyebrows = {};
  for (const [id, type] of Object.entries(raw.eyebrows ?? {})) {
    if (!posts.has(id)) errors.push(`${where}: eyebrows: "${id}" is not a usable post`);
    else if (!EYEBROWS.includes(type)) errors.push(`${where}: eyebrows.${id}: "${type}" is not an eyebrow type (${EYEBROWS.join(', ')})`);
    else eyebrows[id] = type;
  }
  const exempt = [];
  for (const id of Array.isArray(raw.exempt) ? raw.exempt : []) {
    if (!posts.has(id)) errors.push(`${where}: exempt: "${id}" is not a usable post`);
    else if (!exempt.includes(id)) exempt.push(id);
  }
  const pages = {}, used = new Set();
  for (const [page, ids] of Object.entries(raw.pages ?? {})) {
    if (!isPage(page, categories)) { errors.push(`${where}: unknown page "${page}" (discover or category:<${categories.join('|')}>)`); continue; }
    pages[page] = [];
    (Array.isArray(ids) ? ids : []).forEach((id, i) => {
      const at = `${where}: pages.${page}[${i}]`;
      if (typeof id !== 'string') { errors.push(`${at}: a page lists shelf ids (files in editorial/shelves/)`); return; }
      if (pages[page].includes(id)) { errors.push(`${at}: shelf "${id}" is already on this page`); return; }
      const shelf = shelves.get(id);
      if (!shelf) { errors.push(`${at}: shelf "${id}" is not usable`); return; }
      if (shelf.fallback) {
        const f = shelves.get(shelf.fallback);
        if (!f) errors.push(`editorial/shelves/${id}.json: fallback "${shelf.fallback}" is not a usable shelf`);
        else if (f.fallback) errors.push(`editorial/shelves/${id}.json: the fallback "${shelf.fallback}" cannot have its own fallback`);
        else used.add(shelf.fallback);
      }
      pages[page].push(id); used.add(id);
    });
  }
  return { errors, warnings, layout: { heroes, eyebrows, exempt, pages }, used };
}

// ---------- 媒体 ----------

/** WebP 的宽高,读文件头;不是 WebP 时 undefined。 */
export function webpSize(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return undefined;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 }; }
  if (chunk === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  return undefined;
}

function checkImage(file, name, limits, err) {
  const buf = readFileSync(file);
  const size = webpSize(buf);
  if (!size) { err(`${name} is not a WebP image`); return; }
  if (buf.length > limits.bytes) err(`${name} is ${kb(buf.length)}, over ${kb(limits.bytes)}`);
  if (limits.width) {
    if (size.width !== limits.width || size.height !== limits.height) err(`${name} is ${size.width}×${size.height}; it must be exactly ${limits.width}×${limits.height}`);
  } else if (size.width > limits.maxWidth || size.height > limits.maxHeight) err(`${name} is ${size.width}×${size.height}, over ${limits.maxWidth}×${limits.maxHeight}`);
}

function checkVideo(file, err, warn) {
  const v = POST_LIMITS.video;
  const bytes = statSync(file).size;
  if (bytes > v.bytes) err(`video.webm is ${kb(bytes)}, over ${kb(v.bytes)}`);
  const info = probeVideo(file);
  if (info === null) { warn('ffprobe is not installed here, so video.webm was only checked for size'); return; }
  if (!info) { err('video.webm could not be read as a video'); return; }
  if (info.format !== 'webm') err(`video.webm must be a WebM file (got ${info.format})`);
  if (info.codec !== 'av1') err(`video.webm must be AV1 (got ${info.codec})`);
  if (info.audio) err('video.webm must have no audio track');
  if (info.width > v.maxWidth || info.height > v.maxHeight) err(`video.webm is ${info.width}×${info.height}, over ${v.maxWidth}×${v.maxHeight}`);
  if (info.width && Math.abs(info.width / info.height / v.ratio - 1) > 0.01) err(`video.webm is ${info.width}×${info.height}; it must be 16:9`);
  if (info.duration > v.seconds + 0.5) err(`video.webm is ${info.duration.toFixed(1)} s, over ${v.seconds} s`);
  if (info.fps > v.fps + 0.5) err(`video.webm is ${info.fps.toFixed(0)} fps, over ${v.fps}`);
}

/** ffprobe 读封装、编码、尺寸、帧率、时长与音轨。没装 ffprobe 时 null,读不出时 undefined。 */
export function probeVideo(file) {
  let out;
  try {
    out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,avg_frame_rate:format=format_name,duration', '-of', 'json', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) { return e.code === 'ENOENT' ? null : undefined; }
  try {
    const raw = JSON.parse(out);
    const video = raw.streams?.find((s) => s.codec_type === 'video');
    if (!video) return undefined;
    const [a, b] = String(video.avg_frame_rate ?? '0/1').split('/').map(Number);
    return {
      format: String(raw.format?.format_name ?? '').split(',').includes('webm') ? 'webm' : raw.format?.format_name,
      codec: video.codec_name, width: video.width, height: video.height, fps: b ? a / b : 0,
      duration: Number(raw.format?.duration) || 0, audio: raw.streams.some((s) => s.codec_type === 'audio'),
    };
  } catch { return undefined; }
}
