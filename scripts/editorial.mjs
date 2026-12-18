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
import { blockReason, tagStyle } from './lib.mjs';

/** 文章可用的语言;zh 与 en 必须有,其余可选,缺的由客户端按 zh-Hant → zh、其余 → en 补。 */
export const EDITORIAL_LANGS = ['zh', 'en', 'zh-Hant', 'ja', 'ko', 'fr', 'de', 'es-419', 'pt-BR', 'it', 'ru'];
export const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/**
 * 时间精确到秒(秒可以不写),要写时区:`2027-01-01T20:00+08:00`、`2027-01-01T20:00:30+08:00` 或 `2027-01-01T12:00Z`。
 * 内部一律换成 UTC 的 `YYYY-MM-DDTHH:MM:SSZ`。
 */
const TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})$/;
/** 没写结束时间的稿子挂几天。 */
export const DEFAULT_DAYS = 30;
/** 同一个扩展同时最多几篇稿子在上。 */
export const PER_PACKAGE = 2;
/** 链接只收 https。 */
const HTTPS = /^https:\/\/[^\s"<>]+$/;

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
 * editorial/state.json:`{ posts: { <id>: { firstSeen, reminded? } } }`。发布记第一次看到稿子的时间,提醒记提醒过的下架时间,
 * 清理删掉下架的;都由 Action 提交,不手改。
 */
export function readState(file) {
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  state.posts ??= {};
  return state;
}
export const writeState = (file, state) => writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);

/** 一组时间段里最多有几段同时在上。 */
export function mostAtOnce(windows) {
  let most = 0;
  for (const w of windows) most = Math.max(most, windows.filter((x) => x.starts <= w.starts && w.starts < x.ends).length);
  return most;
}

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
  text: { title: 60, summary: 160, eyebrow: 16, author: 40 },
  /** 整篇的上限就是各项上限加起来(5.2 MB),防的是以后加了别的文件 */
  get dirBytes() { return this.cover.bytes + this.video.bytes + this.image.count * this.image.bytes + this.avatar.bytes + 64 * 1024; },
};
export const POST_KINDS = ['story', 'event'];
/**
 * 货架类型(editorial/shelves/<id>.json)。内容从哪来:happening 是开发者的稿子(加上自动的「更新」卡);
 * collection 是编辑挑的包;packages 与 chart 由数据自动算出。
 */
export const SHELF_TYPES = ['happening', 'collection', 'packages', 'chart'];
export const CHARTS = ['hot', 'rising', 'new', 'rated'];
/** 一排包的样式:两行小条、大卡片、带名次的三行小条。 */
export const SHELF_STYLES = ['lockups', 'tiles', 'ranked'];
/** 「正在发生」里的条目种类:开发者的介绍、活动、自动的版本更新。 */
export const HAPPENING_KINDS = ['story', 'event', 'update'];
const TINT = /^#[0-9a-fA-F]{6}$/;
/** 类别页的类别 id,与控制台「全部」页的类别一样(console 的 catalog.ts 按标签归类)。 */
export const CATEGORIES = ['chat', 'game', 'streaming', 'companion', 'media', 'creative', 'web', 'computer', 'diagnostics', 'other'];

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
      || (/^([a-zA-Z-]+)\.md$/.test(f) && EDITORIAL_LANGS.includes(f.slice(0, -3)))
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
  for (const lang of EDITORIAL_LANGS) {
    const file = join(dir, `${lang}.md`);
    if (!existsSync(file)) { if (lang === 'zh' || lang === 'en') err(`${lang}.md is required`); continue; }
    const parsed = parseMarkdownPost(readFileSync(file, 'utf8'));
    for (const e of parsed.errors) err(`${lang}.md: ${e}`);
    for (const w of parsed.warnings) warn(`${lang}.md: ${w}`);
    for (const b of parsed.blocks) {
      if (b.kind !== 'image') continue;
      if (!images.includes(b.src)) err(`${lang}.md: image "${b.src}" is not in images/`);
      used.add(b.src);
      b.src = join(dir, b.src);
    }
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
 * 一种语言的稿子:开头 `---` 之间是 `title`、`summary`、可选 `eyebrow`,后面是 Markdown 正文。
 * 正文认段落(第一段是导语)、`##` 小标题、`>` 引用、`1.` 步骤、`-` 列表、两列表格(要点)、独占一行的 `![说明](images/x.webp)`。
 * 行内的加粗、代码去掉记号只留文字;https 链接留下(段落、引用、列表项带 `runs` / `itemRuns`),小标题和表格里的只留文字。
 */
export function parseMarkdownPost(source) {
  const errors = [], warnings = [];
  const lines = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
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
      if (['title', 'summary', 'eyebrow'].includes(m[1])) meta[m[1]] = value;
      else warnings.push(`line ${i + 2}: unknown front matter key "${m[1]}" is ignored`);
    }
    at = end < 0 ? lines.length : end + 1;
  } else errors.push('starts with a front matter block between "---" lines (title, summary, eyebrow)');
  for (const key of ['title', 'summary']) if (!meta[key]) errors.push(`front matter "${key}" is required`);
  for (const [key, max] of Object.entries(POST_LIMITS.text)) if (meta[key] && [...meta[key]].length > max) errors.push(`front matter "${key}" is longer than ${max} characters`);

  const blocks = [];
  let open = null; // 正在收的块:{ kind, lines | items | rows, line }
  const inline = (text, line) => {
    const plain = text
      .replace(/!\[[^\]]*\]\([^)]*\)/g, (m) => { warnings.push(`line ${line}: images go on a line of their own; "${m}" is left as text`); return m; })
      .replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?\s*\)/g, (_, t, href) => {
        if (!HTTPS.test(href)) { errors.push(`line ${line}: links must start with https:// ("${href}")`); return t; }
        warnings.push(`line ${line}: external link ${href}; an editor checks it before merging`);
        return `\u0001${t}\u0002${href}\u0003`;
      })
      .replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/g, '$1').replace(/`([^`]+)`/g, '$1');
    if (/<\/?[a-zA-Z][^>]*>/.test(plain)) warnings.push(`line ${line}: HTML is shown as plain text`);
    return plain;
  };
  const flush = () => {
    if (!open) return;
    if (open.kind === 'p' || open.kind === 'quote') {
      blocks.push({ kind: open.kind === 'p' && !blocks.length ? 'lede' : open.kind, ...runsOf(joinLines(open.lines)) });
    } else if (open.kind === 'steps' || open.kind === 'list') {
      const items = open.items.map((item) => runsOf(joinLines(item)));
      blocks.push({ kind: open.kind, items: items.map((i) => i.text), ...(items.some((i) => i.runs) ? { itemRuns: items.map((i) => i.runs ?? [{ text: i.text }]) } : {}) });
    }
    else if (open.kind === 'facts') {
      const rows = open.rows.filter((r) => !r.separator);
      const body = open.rows.some((r) => r.separator) ? rows.slice(1) : rows;
      for (const r of body) if (r.cells.length !== 2) errors.push(`line ${r.line}: a table has exactly two columns (label | value)`);
      blocks.push({ kind: 'facts', items: body.filter((r) => r.cells.length === 2).map((r) => ({ label: r.cells[0], value: r.cells[1] })) });
    }
    open = null;
  };
  // 小标题和表格里不放链接,只留文字
  const noLinks = (text, line) => text.replace(LINK, (_, t) => { warnings.push(`line ${line}: links in headings and tables are shown as text`); return t; });
  const start = (kind, line) => { if (open?.kind !== kind) { flush(); open = { kind, lines: [], items: [], rows: [], line }; } };

  for (let i = at; i < lines.length; i++) {
    const n = i + 1, raw = lines[i], line = raw.trim();
    if (!line) { flush(); continue; }
    if (/^(```|~~~)/.test(line)) {
      flush();
      errors.push(`line ${n}: code blocks are not supported`);
      while (++i < lines.length && !/^(```|~~~)/.test(lines[i].trim()));
      continue;
    }
    let m;
    if ((m = /^#\s+/.exec(line))) { flush(); errors.push(`line ${n}: put the title in the front matter; use "##" for headings in the text`); continue; }
    if ((m = /^#{2,6}\s+(.+?)\s*#*$/.exec(line))) { flush(); blocks.push({ kind: 'h', text: noLinks(inline(m[1], n), n) }); continue; }
    if ((m = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)$/.exec(line))) {
      flush();
      const src = m[2].replace(/^\.\//, '');
      if (!/^images\/[a-z0-9][a-z0-9._-]*\.webp$/.test(src)) errors.push(`line ${n}: images come from this post's images/ folder as .webp ("${m[2]}")`);
      blocks.push({ kind: 'image', src, ...(m[1].trim() ? { caption: m[1].trim() } : {}) });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) { flush(); warnings.push(`line ${n}: horizontal rules are ignored`); continue; }
    if ((m = /^>\s?(.*)$/.exec(line))) { start('quote', n); open.lines.push(inline(m[1], n)); continue; }
    if ((m = /^\d{1,3}[.)]\s+(.+)$/.exec(line))) { start('steps', n); open.items.push([inline(m[1], n)]); continue; }
    if ((m = /^[-*+]\s+(.+)$/.exec(line))) { start('list', n); open.items.push([inline(m[1], n)]); continue; }
    if (/^\|.*\|$/.test(line)) {
      start('facts', n);
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      open.rows.push({ line: n, cells: cells.map((c) => noLinks(inline(c, n), n)), separator: cells.every((c) => /^:?-{3,}:?$/.test(c)) });
      continue;
    }
    // 缩进的续行接在列表项后面;其余是段落
    if ((open?.kind === 'steps' || open?.kind === 'list') && /^\s{2,}/.test(raw)) { open.items.at(-1).push(inline(line, n)); continue; }
    if (open?.kind === 'quote') { open.lines.push(inline(line, n)); continue; }
    start('p', n); open.lines.push(inline(line, n));
  }
  flush();
  if (!blocks.length) errors.push('the article has no text');
  return { meta, blocks, errors, warnings };
}

/** 解析时链接先写成 \u0001文字\u0002地址\u0003,收块时拆成 `runs`;`text` 总是去掉链接后的纯文字。 */
const LINK = /\u0001([^\u0002]*)\u0002([^\u0003]*)\u0003/g;
function runsOf(marked) {
  const text = marked.replace(LINK, '$1');
  if (text === marked) return { text };
  const runs = [];
  let last = 0;
  for (const m of marked.matchAll(LINK)) {
    if (m.index > last) runs.push({ text: marked.slice(last, m.index) });
    runs.push({ text: m[1], href: m[2] });
    last = m.index + m[0].length;
  }
  if (last < marked.length) runs.push({ text: marked.slice(last) });
  return { text, runs };
}

/** 软换行接起来:两边都是中日韩文字时不加空格。 */
function joinLines(parts) {
  return parts.reduce((out, part) => (!out ? part : CJK_END.test(out) && CJK_START.test(part) ? out + part : `${out} ${part}`), '');
}
const CJK = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}\\u3000-\\u303f\\uff00-\\uffef';
const CJK_END = new RegExp(`[${CJK}]$`, 'u');
const CJK_START = new RegExp(`^[${CJK}]`, 'u');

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
 * `checkPackage` 见 packageCheck,`tags` 是标签词表。不能用的包去掉并提醒;不合格时整个货架不收。
 */
export function readShelf(file, id, { checkPackage, tags }) {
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
    for (const lang of Object.keys(t)) if (!EDITORIAL_LANGS.includes(lang)) fail(`"${field}" has an unknown language "${lang}"`);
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
      const kinds = s.kinds ?? HAPPENING_KINDS;
      if (!Array.isArray(kinds) || !kinds.length || kinds.some((k) => !HAPPENING_KINDS.includes(k))) fail(`kinds is a list of ${HAPPENING_KINDS.join(', ')}`);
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
      if (q.category !== undefined && !CATEGORIES.includes(q.category)) fail(`query.category must be one of ${CATEGORIES.join(', ')}`);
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
export const isPage = (page) => page === 'discover' || (page.startsWith('category:') && CATEGORIES.includes(page.slice('category:'.length)));

/**
 * `editorial/layout.json`:`heroes` 是放进头图轮播的稿子(轮播固定在发现页最上面,客户端每次随机排、最多 10 张);
 * `pages` 是各页从上到下的货架 id,页面是 `discover` 或 `category:<类别 id>`;同一个货架可以出现在好几页。
 * 没写的类别页,客户端按类别给默认的几排(热门、上升最快、新品)。
 *
 * `posts` 是合格的稿子 id(含还没上线的),`shelves` 是 readShelves 读到的货架。
 * 返回的 `layout` 只含认得的字段;引用不存在的稿子或货架的去掉并记进 errors,其余照常。
 * `used` 是页面用到的货架与它们的 fallback,发布时只发这些。
 */
export function readLayout(file, { posts, shelves }) {
  const errors = [], warnings = [];
  const where = 'editorial/layout.json';
  let raw;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return { errors: [`${where}: ${existsSync(file) ? e.message : 'missing'}`], warnings }; }
  for (const key of Object.keys(raw)) if (!['heroes', 'pages'].includes(key)) warnings.push(`${where}: unknown field "${key}" is ignored`);
  const heroes = [];
  for (const id of Array.isArray(raw.heroes) ? raw.heroes : []) {
    if (!posts.has(id)) errors.push(`${where}: hero "${id}" is not a usable post`);
    else if (!heroes.includes(id)) heroes.push(id);
  }
  const pages = {}, used = new Set();
  for (const [page, ids] of Object.entries(raw.pages ?? {})) {
    if (!isPage(page)) { errors.push(`${where}: unknown page "${page}" (discover or category:<${CATEGORIES.join('|')}>)`); continue; }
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
  return { errors, warnings, layout: { heroes, pages }, used };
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

const kb = (n) => `${Math.round(n / 1024)} KB`;
