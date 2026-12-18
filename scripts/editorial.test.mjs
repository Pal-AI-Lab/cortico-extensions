// node --test scripts/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mostAtOnce, parseMarkdownPost, postWindow, readLayout, utc, webpSize } from './editorial.mjs';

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

test('布局:货架可以任意排、同一种出现多次,可换标题和底色;fallback 只能是认得的货架;错的去掉其余照常', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-'));
  try {
    const file = join(dir, 'layout.json');
    const certified = { type: 'packages', title: { zh: 'Coo 认证', en: 'Coo Certified' }, style: 'tiles', tint: '#3F7CFF', color: '#2457D6', query: { certified: true } };
    writeFileSync(file, JSON.stringify({
      heroes: ['a', 'gone'],
      pages: {
        discover: [
          { type: 'collection', id: 'play', style: 'tiles' },
          { type: 'happening', kinds: ['event'], title: { zh: '限时活动', en: 'Events' } },
          { type: 'happening' },
          certified,
          { type: 'packages', title: { zh: '游戏', en: 'Games' }, query: { tags: ['game'], sort: 'rising', limit: 6 } },
          { type: 'packages', title: { zh: '坏', en: 'Bad' }, query: { tags: ['nope'] } },
          { type: 'packages', query: {} },
          { type: 'chart', chart: 'hot', tint: 'red', fallback: { type: 'chart', chart: 'rated' } },
          { type: 'chart', chart: 'hot', fallback: { type: 'chart', chart: 'rated' } },
          { type: 'spotlight' },
        ],
        'category:game': [{ type: 'chart', chart: 'new' }],
        sidebar: [],
      },
    }));
    const posts = new Set(['a']);
    const { layout, errors } = readLayout(file, { posts, collections: new Set(['play']), tags: new Set(['game']) });
    assert.deepEqual(layout.heroes, ['a']);
    assert.deepEqual(layout.pages.discover, [
      { type: 'collection', id: 'play', style: 'tiles' },
      { type: 'happening', kinds: ['event'], title: { zh: '限时活动', en: 'Events' } },
      { type: 'happening' },
      { type: 'packages', style: 'tiles', query: { certified: true }, title: certified.title, tint: '#3f7cff', color: '#2457d6' },
      { type: 'packages', style: 'lockups', query: { tags: ['game'], sort: 'rising', limit: 6 }, title: { zh: '游戏', en: 'Games' } },
      { type: 'chart', chart: 'hot', style: 'ranked', fallback: { type: 'chart', chart: 'rated', style: 'ranked' } },
    ]);
    assert.deepEqual(layout.pages['category:game'], [{ type: 'chart', chart: 'new', style: 'ranked' }]);
    // gone、nope、packages 没标题、tint 不是颜色、spotlight、sidebar
    assert.equal(errors.length, 6, errors.join('\n'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('布局:兜底头图在客户端里,layout.json 写 fallbackHeroes 只提醒', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-'));
  try {
    const file = join(dir, 'layout.json');
    writeFileSync(file, JSON.stringify({ heroes: ['a'], fallbackHeroes: ['a'], pages: {} }));
    const { errors, warnings, layout } = readLayout(file, { posts: new Set(['a']), collections: new Set(), tags: new Set() });
    assert.deepEqual(errors, []);
    assert.match(warnings.join('\n'), /unknown field "fallbackHeroes"/);
    assert.deepEqual(layout, { heroes: ['a'], pages: {} });
  } finally { rmSync(dir, { recursive: true, force: true }); }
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
