// node --test scripts/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mostAtOnce, parseMarkdownPost, postWindow, readLayout, readPost, readShelves, utc, webpSize } from './editorial.mjs';
import { categoryIds, categoryProblems } from './lib.mjs';

test('稿子:front matter 与正文的各种块;第一段是导语,中文软换行不加空格', () => {
  const { meta, blocks, errors, warnings } = parseMarkdownPost([
    '---', 'title: 和 Coo 一起读塔罗', 'summary: "78 张牌"', 'eyebrow: 抢先看', '---', '',
    '在聊天里说一句', '「今日塔罗」。', '',
    '## 怎么玩', '',
    'Shuffle the deck', 'and draw.', '',
    '> 牌面由你翻开。', '',
    '1. 洗牌：亲手洗', '2. 抽牌', '   接着翻开', '',
    '- 一', '- **二**', '',
    '| 项目 | 内容 |', '|---|---|', '| 时间 | 12 月 |', '',
    '![第一张牌](images/card.webp)', '',
    '见 [官网](https://example.com)。',
  ].join('\n'));
  assert.deepEqual(errors, []);
  assert.deepEqual(meta, { title: '和 Coo 一起读塔罗', summary: '78 张牌', eyebrow: '抢先看' });
  assert.deepEqual(blocks, [
    { kind: 'lede', text: '在聊天里说一句「今日塔罗」。' },
    { kind: 'h', text: '怎么玩' },
    { kind: 'p', text: 'Shuffle the deck and draw.' },
    { kind: 'quote', text: '牌面由你翻开。' },
    { kind: 'steps', items: ['洗牌：亲手洗', '抽牌接着翻开'] },
    { kind: 'list', items: ['一', '二'] },
    { kind: 'facts', items: [{ label: '时间', value: '12 月' }] },
    { kind: 'image', src: 'images/card.webp', caption: '第一张牌' },
    { kind: 'p', text: '见 官网。', runs: [{ text: '见 ' }, { text: '官网', href: 'https://example.com' }, { text: '。' }] },
  ]);
  // 外部链接留着,每条都提醒编辑审
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /external link https:\/\/example\.com/);
});

test('稿子:缺 front matter 字段、一级标题、代码块、图片不在 images/ 都是错误', () => {
  const { errors } = parseMarkdownPost(['---', 'title: x', '---', '# 标题', '```', 'code', '```', '![](https://x/y.png)', '| a | b | c |'].join('\n'));
  assert.equal(errors.length, 5);
  assert.match(errors.join('\n'), /"summary" is required/);
  assert.match(errors.join('\n'), /put the title in the front matter/);
  assert.match(errors.join('\n'), /code blocks/);
  assert.match(errors.join('\n'), /images\/ folder/);
  assert.match(errors.join('\n'), /exactly two columns/);
});

test('稿子目录:各语言的 .md 都认(含 es-419、pt-BR、zh-Hant),不认识的语言与文件报错', () => {
  const dir = mkdtempSync(join(tmpdir(), 'post-'));
  try {
    const md = '---\ntitle: 标题\nsummary: 介绍\n---\n\n导语。\n';
    for (const f of ['zh.md', 'en.md', 'es-419.md', 'pt-BR.md', 'zh-Hant.md', 'xx.md', 'notes.txt']) writeFileSync(join(dir, f), md);
    writeFileSync(join(dir, 'post.json'), JSON.stringify({ author: { name: 'Pal AI Lab' }, kind: 'story' }));
    const unexpected = readPost(dir, 'langs', () => undefined).errors.filter((e) => e.includes('unexpected file'));
    assert.deepEqual(unexpected.map((e) => e.match(/unexpected file "([^"]+)"/)[1]).sort(), ['notes.txt', 'xx.md']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('WebP 文件头:有损、无损、扩展三种都读得出宽高', () => {
  const riff = (chunk, body) => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.from(chunk), Buffer.alloc(4), body]);
  const lossy = Buffer.alloc(14); lossy.writeUInt16LE(1600, 6); lossy.writeUInt16LE(900, 8);
  assert.deepEqual(webpSize(riff('VP8 ', lossy)), { width: 1600, height: 900 });
  const lossless = Buffer.alloc(10); lossless.writeUInt32LE((1599) | (899 << 14), 1);
  assert.deepEqual(webpSize(riff('VP8L', lossless)), { width: 1600, height: 900 });
  const extended = Buffer.alloc(10); extended.writeUIntLE(1279, 4, 3); extended.writeUIntLE(719, 7, 3);
  assert.deepEqual(webpSize(riff('VP8X', extended)), { width: 1280, height: 720 });
  assert.equal(webpSize(Buffer.from('not an image at all, just some text')), undefined);
});

/** 在临时目录里写好 shelves/ 与 layout.json,读出货架与布局。 */
function withEditorial(shelves, layout, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'editorial-'));
  try {
    mkdirSync(join(dir, 'shelves'));
    for (const [id, shelf] of Object.entries(shelves)) writeFileSync(join(dir, 'shelves', `${id}.json`), typeof shelf === 'string' ? shelf : JSON.stringify(shelf));
    writeFileSync(join(dir, 'layout.json'), JSON.stringify(layout));
    const usable = new Set(['p1', 'p2', 'p3', 'p4']);
    const categories = ['game', 'other'];
    const read = readShelves(join(dir, 'shelves'), { checkPackage: (name) => usable.has(name) ? '' : `"${name}" is not in the market`, tags: new Set(['game']), categories });
    fn(read, readLayout(join(dir, 'layout.json'), { posts: new Set(['a']), shelves: read.shelves, categories }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('货架:每个文件一个货架,合集的包写在货架里;不合格的整个不收,不能用的包去掉', () => {
  withEditorial({
    picks: { type: 'collection', title: { zh: '编辑精选', en: "Editor's picks" }, style: 'tiles', tint: '#E8875B', packages: ['p1', 'p2', 'gone', 'p3', 'p1'] },
    certified: { type: 'packages', title: { zh: 'Coo 认证', en: 'Coo Certified' }, style: 'tiles', tint: '#3F7CFF', color: '#2457D6', query: { certified: true } },
    'games-rising': { type: 'packages', title: { zh: '游戏', en: 'Games' }, query: { category: 'game', tags: ['game'], sort: 'rising', limit: 6 } },
    events: { type: 'happening', kinds: ['event'], title: { zh: '限时活动', en: 'Events' } },
    // 市场不自动生成「正在发生」的条目,没有 update 这一种
    updates: { type: 'happening', kinds: ['update'] },
    hot: { type: 'chart', chart: 'hot', fallback: 'rated' },
    rated: { type: 'chart', chart: 'rated' },
    few: { type: 'collection', title: { zh: '少', en: 'Few' }, packages: ['p1', 'gone'] },
    'bad-tag': { type: 'packages', title: { zh: '坏', en: 'Bad' }, query: { tags: ['nope'] } },
    'bad-category': { type: 'packages', title: { zh: '坏', en: 'Bad' }, query: { category: 'sports' } },
    untitled: { type: 'packages', query: {} },
    red: { type: 'chart', chart: 'hot', tint: 'red' },
    spotlight: { type: 'spotlight' },
    Upper: { type: 'chart', chart: 'new' },
  }, { pages: {} }, ({ errors, warnings, shelves }) => {
    assert.deepEqual([...shelves.keys()], ['certified', 'events', 'games-rising', 'hot', 'picks', 'rated']);
    assert.deepEqual(shelves.get('picks'), { type: 'collection', style: 'tiles', packages: ['p1', 'p2', 'p3'], title: { zh: '编辑精选', en: "Editor's picks" }, tint: '#e8875b' });
    assert.deepEqual(shelves.get('certified'), { type: 'packages', style: 'tiles', query: { certified: true }, title: { zh: 'Coo 认证', en: 'Coo Certified' }, tint: '#3f7cff', color: '#2457d6' });
    assert.deepEqual(shelves.get('games-rising').query, { category: 'game', tags: ['game'], sort: 'rising', limit: 6 });
    assert.deepEqual(shelves.get('hot'), { type: 'chart', chart: 'hot', style: 'ranked', fallback: 'rated' });
    // updates、few(不到 3 个包)、nope、sports、没标题、red、spotlight、大写的文件名
    assert.equal(errors.length, 8, errors.join('\n'));
    assert.match(errors.join('\n'), /updates\.json: kinds is a list of story, event/);
    assert.match(warnings.join('\n'), /picks\.json: "gone" is not in the market, left out/);
  });
});

test('布局:各页列货架 id,同一个货架可以放进好几页;引用不到的去掉,只发用到的货架与它们的 fallback', () => {
  withEditorial({
    certified: { type: 'packages', title: { zh: 'Coo 认证', en: 'Coo Certified' }, query: { certified: true } },
    hot: { type: 'chart', chart: 'hot', fallback: 'rated' },
    rated: { type: 'chart', chart: 'rated' },
    chained: { type: 'chart', chart: 'new', fallback: 'hot' },
    unused: { type: 'happening' },
  }, {
    heroes: ['a', 'gone'],
    pages: { discover: ['certified', 'hot', 'missing', { type: 'happening' }, 'hot'], 'category:game': ['certified', 'chained'], 'category:sports': ['hot'], sidebar: [] },
  }, (_, { layout, errors, used }) => {
    assert.deepEqual(layout.heroes, ['a']);
    assert.deepEqual(layout.pages, { discover: ['certified', 'hot'], 'category:game': ['certified', 'chained'] });
    assert.deepEqual([...used].sort(), ['certified', 'chained', 'hot', 'rated']);
    // gone、missing、写在页面里的货架、chained 的 fallback 又有 fallback、sports 不是类别、sidebar、同一页放两次的 hot
    assert.equal(errors.length, 7, errors.join('\n'));
  });
});

test('布局:兜底头图在客户端里,layout.json 写 fallbackHeroes 只提醒', () => {
  withEditorial({}, { heroes: ['a'], fallbackHeroes: ['a'], pages: {} }, (_, { errors, warnings, layout }) => {
    assert.deepEqual(errors, []);
    assert.match(warnings.join('\n'), /unknown field "fallbackHeroes"/);
    assert.deepEqual(layout, { heroes: ['a'], pages: {} });
  });
});

test('链接:只收 https;小标题和表格里的链接只留文字;列表项带链接时给 itemRuns', () => {
  const { blocks, errors, warnings } = parseMarkdownPost([
    '---', 'title: T', 'summary: S', '---', '',
    '导语 [不安全](http://example.com)。', '',
    '## 看 [这里](https://example.com/h)', '',
    '- 一项 [文档](https://example.com/d)', '- 二项', '',
    '| 项 | [值](https://example.com/t) |',
  ].join('\n'));
  assert.match(errors.join('\n'), /links must start with https:\/\/ \("http:\/\/example.com"\)/);
  assert.deepEqual(blocks[0], { kind: 'lede', text: '导语 不安全。' });
  assert.deepEqual(blocks[1], { kind: 'h', text: '看 这里' });
  assert.deepEqual(blocks[2], { kind: 'list', items: ['一项 文档', '二项'], itemRuns: [[{ text: '一项 ' }, { text: '文档', href: 'https://example.com/d' }], [{ text: '二项' }]] });
  assert.deepEqual(blocks[3], { kind: 'facts', items: [{ label: '项', value: '值' }] });
  assert.equal(warnings.filter((w) => /shown as text/.test(w)).length, 2);
});

test('时间:精确到分钟、要带时区,换成 UTC;不写 starts 从第一次看到算,不写 ends 挂 30 天', () => {
  assert.equal(utc('2027-01-01T20:00+08:00'), '2027-01-01T12:00:00Z');
  assert.equal(utc('2027-01-01T12:00Z'), '2027-01-01T12:00:00Z');
  assert.equal(utc('2027-01-01T20:00:30+08:00'), '2027-01-01T12:00:30Z');
  assert.equal(utc('2027-01-01T12:00:60Z'), undefined);
  assert.equal(utc('2027-01-01T12:00:5Z'), undefined);
  assert.equal(utc('2027-01-01'), undefined);
  assert.equal(utc('2027-01-01T20:00'), undefined);
  assert.equal(utc('2027-02-30T00:00Z'), undefined);
  const now = new Date('2027-01-05T03:04:59Z');
  assert.deepEqual(postWindow({}, undefined, now), { starts: '2027-01-05T03:04:59Z', ends: '2027-02-04T03:04:59Z' });
  assert.deepEqual(postWindow({}, '2027-01-01T00:00:00Z', now), { starts: '2027-01-01T00:00:00Z', ends: '2027-01-31T00:00:00Z' });
  assert.deepEqual(postWindow({ starts: '2027-01-02T00:00:00Z', ends: '2027-01-03T00:00:00Z' }, '2027-01-01T00:00:00Z', now), { starts: '2027-01-02T00:00:00Z', ends: '2027-01-03T00:00:00Z' });
  // 同时在上的最多几篇:首尾相接不算重叠
  const w = (starts, ends) => ({ starts, ends });
  assert.equal(mostAtOnce([w('2027-01-01T00:00:00Z', '2027-01-10T00:00:00Z'), w('2027-01-10T00:00:00Z', '2027-01-20T00:00:00Z')]), 1);
  assert.equal(mostAtOnce([w('2027-01-01T00:00:00Z', '2027-01-10T00:00:00Z'), w('2027-01-05T00:00:00Z', '2027-01-20T00:00:00Z'), w('2027-01-08T00:00:00Z', '2027-01-09T00:00:00Z')]), 3);
});

test('类别:index.json 的类别是几个普通标签，名字与说明至少中英两种;all、other 留给客户端', () => {
  const bi = { zh: '中', en: 'En' };
  const index = {
    tags: { game: {}, im: {}, risky: { style: 'warning' } },
    categories: {
      game: { tags: ['game'], label: bi, hint: bi },
      chat: { tags: ['im', 'ghost', 'risky'], label: { zh: '聊天' }, hint: { ...bi, xx: '?' } },
      other: { tags: ['game'], label: bi, hint: bi },
      Bad: { tags: [], label: bi, hint: bi },
    },
  };
  assert.deepEqual(categoryProblems(index), [
    'categories.chat: tag "ghost" is not in the vocabulary',
    'categories.chat: tag "risky" is not a plain tag',
    'categories.chat: "label" needs both zh and en',
    'categories.chat: "hint" has an unknown language "xx"',
    'categories.other: "other" is the client\'s own category',
    'categories.Bad: the id is lowercase letters, digits and hyphens',
    'categories.Bad: "tags" lists the plain tags that put a package in this category',
  ]);
  assert.deepEqual(categoryIds(index), ['game', 'chat', 'other', 'Bad', 'other']);
  assert.deepEqual(categoryProblems({ tags: {} }), []);
});
