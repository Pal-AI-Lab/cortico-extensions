// node --test scripts/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { POST_LIMITS, parseMarkdownPost, postWindow, readLayout, readPost, readShelves, removedHistory, schedule, textWidth, utc, webpSize } from './editorial.mjs';
import { MATH_ATTRIBUTES, MATH_ELEMENTS, cleanStyle, texToMath } from './math.mjs';
import { categoryIds, categoryProblems } from './lib.mjs';

const t = (text, marks = {}) => ({ text, ...marks });
const md = (...body) => parseMarkdownPost(['---', 'title: T', 'summary: S', '---', '', ...body].join('\n'));

test('稿子:front matter 与正文的各种块;第一段是导语,中文软换行不加空格', () => {
  const { meta, blocks, errors, warnings } = parseMarkdownPost([
    '---', 'title: 和 Coo 一起读塔罗', 'summary: "78 张牌"', '---', '',
    '在聊天里说一句', '「今日塔罗」。', '',
    '## 怎么玩', '', '### 细节', '',
    'Shuffle the deck', 'and draw.', '',
    '> 牌面由你翻开。', '',
    '1. 洗牌：亲手洗', '2. 抽牌', '   接着翻开', '',
    '- 一', '- **二**', '',
    '| 项目 | 内容 |', '|---|---|', '| 时间 | 12 月 |', '',
    '![第一张牌](images/card.webp)', '', '---', '',
    '见 [官网](https://example.com)。',
  ].join('\n'));
  assert.deepEqual(errors, []);
  assert.deepEqual(meta, { title: '和 Coo 一起读塔罗', summary: '78 张牌' });
  assert.deepEqual(blocks, [
    { kind: 'lede', runs: [t('在聊天里说一句「今日塔罗」。')] },
    { kind: 'h', level: 2, runs: [t('怎么玩')] },
    { kind: 'h', level: 3, runs: [t('细节')] },
    { kind: 'p', runs: [t('Shuffle the deck and draw.')] },
    { kind: 'quote', blocks: [{ kind: 'p', runs: [t('牌面由你翻开。')] }] },
    { kind: 'steps', items: [{ runs: [t('洗牌：亲手洗')] }, { runs: [t('抽牌接着翻开')] }] },
    { kind: 'list', items: [{ runs: [t('一')] }, { runs: [t('二', { strong: true })] }] },
    { kind: 'table', head: [[t('项目')], [t('内容')]], rows: [[[t('时间')], [t('12 月')]]] },
    { kind: 'image', src: 'images/card.webp', caption: '第一张牌' },
    { kind: 'rule' },
    { kind: 'p', runs: [t('见 '), t('官网', { href: 'https://example.com' }), t('。')] },
  ]);
  // 外部链接留着,每条都提醒编辑审
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /external link https:\/\/example\.com/);
});

test('稿子:缺字段、作者写眉题、一级标题、代码块、正文里的视频、图片不在 images/、超过 6 列的表格都是错误', () => {
  const { errors } = parseMarkdownPost(['---', 'title: x', 'eyebrow: 抢先看', '---', '# 标题', '```', 'code', '```', '![](https://x/y.png)', '![](images/clip.webm)', '|1|2|3|4|5|6|7|'].join('\n'));
  assert.equal(errors.length, 7, errors.join('\n'));
  for (const re of [/"summary" is required/, /eyebrow is chosen by the market team/, /put the title in the front matter/, /code blocks/, /images\/ folder/, /no video or animation/, /at most 6 columns/]) assert.match(errors.join('\n'), re);
});

test('稿子:标题与介绍按显示宽度限长,中日韩文字与 emoji 算 2', () => {
  assert.equal(textWidth('Coo 学会'), 8);
  assert.equal(textWidth('🎉ab'), 4);
  const fm = (title, summary) => parseMarkdownPost(['---', `title: ${title}`, `summary: ${summary}`, '---', '', '正文。'].join('\n')).errors;
  assert.deepEqual(fm('字'.repeat(20), 'a'.repeat(64)), []);
  assert.match(fm('字'.repeat(21), 'S').join(), /"title" is 42 wide, over 40/);
  assert.match(fm('T', '字'.repeat(33)).join(), /"summary" is 66 wide, over 64/);
});

test('正文:加粗、斜体、删除线、行内代码、转义、硬换行', () => {
  const { blocks } = md('**粗**、__粗__、*斜*、_斜_、***粗斜***、~~删~~、`代码`、snake_case_word、2 * 3 * 4、\\*字面\\*', '', '行尾两个空格  ', '下一行\\', '再下一行');
  assert.deepEqual(blocks[0].runs, [
    t('粗', { strong: true }), t('、'), t('粗', { strong: true }), t('、'), t('斜', { em: true }), t('、'), t('斜', { em: true }), t('、'),
    t('粗斜', { strong: true, em: true }), t('、'), t('删', { del: true }), t('、'), t('代码', { code: true }), t('、snake_case_word、2 * 3 * 4、*字面*'),
  ]);
  assert.deepEqual(blocks[1].runs, [t('行尾两个空格\n下一行\n再下一行')]);
});

test('正文:链接(带括号的地址、带标题、尖括号、裸地址、引用式);链接文字可以加粗', () => {
  const { blocks, errors } = md(
    '[a](https://x.com/a_(b)) [b](https://x.com/b "标题") <https://x.com/c> 见 https://x.com/d。 [e][ref] [**f**](https://x.com/f)', '',
    '[ref]: https://x.com/e',
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(blocks, [{ kind: 'lede', runs: [
    t('a', { href: 'https://x.com/a_(b)' }), t(' '), t('b', { href: 'https://x.com/b' }), t(' '), t('https://x.com/c', { href: 'https://x.com/c' }),
    t(' 见 '), t('https://x.com/d', { href: 'https://x.com/d' }), t('。 '), t('e', { href: 'https://x.com/e' }), t(' '), t('f', { href: 'https://x.com/f', strong: true }),
  ] }]);
  assert.match(md('[x](http://x.com) [y](../a.md)').errors.join('\n'), /https:\/\/ \("http:\/\/x.com"\)[\s\S]*"\.\.\/a\.md"/);
});

test('正文:嵌套列表、起始序号、任务列表、项里的第二段;引用里的列表与嵌套引用', () => {
  const { blocks } = md(
    '导语。', '',
    '- 父项', '  - 子项', '- [x] 已办', '- [ ] 待办', '- 一项', '', '  第二段。', '',
    '3. 从三开始', '4. 第四', '',
    '> - 引用里的列表', '>', '> > 嵌套引用', '> —— 署名',
  );
  assert.deepEqual(blocks.slice(1), [
    { kind: 'list', items: [
      { runs: [t('父项')], blocks: [{ kind: 'list', items: [{ runs: [t('子项')] }] }] },
      { runs: [t('已办')], checked: true }, { runs: [t('待办')], checked: false },
      { runs: [t('一项')], blocks: [{ kind: 'p', runs: [t('第二段。')] }] },
    ] },
    { kind: 'steps', start: 3, items: [{ runs: [t('从三开始')] }, { runs: [t('第四')] }] },
    { kind: 'quote', blocks: [
      { kind: 'list', items: [{ runs: [t('引用里的列表')] }] },
      { kind: 'quote', blocks: [{ kind: 'p', runs: [t('嵌套引用\n—— 署名')] }] },
    ] },
  ]);
});

test('正文:表格的表头、对齐、首尾不写竖线、格子里的 \\|;没有分隔行时没有表头;HTML 注释不显示', () => {
  const { blocks } = md('导语。', '', '名字 | 值', ':--|--:', 'a \\| b | c', '', '| 一 | 二 |', '| 三 | 四 |', '', '<!-- 给自己看的 -->', '结尾。');
  assert.deepEqual(blocks.slice(1), [
    { kind: 'table', head: [[t('名字')], [t('值')]], align: ['left', 'right'], rows: [[[t('a | b')], [t('c')]]] },
    { kind: 'table', rows: [[[t('一')], [t('二')]], [[t('三')], [t('四')]]] },
    { kind: 'p', runs: [t('结尾。')] },
  ]);
});

test('正文:脚注按第一次标注的先后编号放在最后;同一条再标注用同一个号;没定义的照原样,没标注的定义不显示', () => {
  const { blocks } = md('导语[^b]。', '', '- 项[^a],再提[^b]', '', '没有[^zz]。', '', '[^a]: 甲,[链](https://example.com)。', '  接着写。', '[^b]: **乙**', '[^unused]: 丙');
  assert.deepEqual(blocks, [
    { kind: 'lede', runs: [t('导语'), { text: '1', note: 1 }, t('。')] },
    { kind: 'list', items: [{ runs: [t('项'), { text: '2', note: 2 }, t(',再提'), { text: '1', note: 1 }] }] },
    { kind: 'p', runs: [t('没有[^zz]。')] },
    { kind: 'notes', items: [{ runs: [{ text: '乙', strong: true }] }, { runs: [t('甲,'), { text: '链', href: 'https://example.com' }, t('。接着写。')] }] },
  ]);
});

test('正文:公式在发布时转成 MathML 的树;行内 $…$ 与 $`…`$,独占一段的 $$ … $$ 与 ```math;写错的报错，价钱里的 $ 照原样', () => {
  const { blocks, errors } = md('导语 $x^2$ 与 $`a_1`$,价钱 $5 和 $10。行里的 $$\\sum_i$$ 大号。', '', '$$', '\\frac{1}{2}', '$$', '', '```math', 'y', '```', '', '坏的 $\\frac{a$。');
  const strip = (node) => (typeof node === 'string' ? node : { t: node.t, ...(node.c ? { c: node.c.map(strip) } : {}) });
  assert.deepEqual(blocks[0].runs.map((r) => (r.math ? [r.text, r.math.t] : r.text)), ['导语 ', ['x^2', 'math'], ' 与 ', ['a_1', 'math'], ',价钱 $5 和 $10。行里的 ', ['\\sum_i', 'math'], ' 大号。']);
  assert.equal(blocks[0].runs[5].math.a.displaystyle, 'true');
  assert.deepEqual(strip(blocks[0].runs[1].math), { t: 'math', c: [{ t: 'msup', c: [{ t: 'mi', c: ['x'] }, { t: 'mn', c: ['2'] }] }] });
  assert.deepEqual(blocks.slice(1, 3).map((b) => [b.kind, b.tex, b.math.t, b.math.a?.display]), [['math', '\\frac{1}{2}', 'math', 'block'], ['math', 'y', 'math', 'block']]);
  assert.equal(blocks[3].runs[0].text, '坏的 $\\frac{a$。');
  assert.match(errors.join('\n'), /line \d+: the formula "\\frac\{a" can't be read: /);
});

test('公式:只留白名单上的元素、属性、类名与样式', () => {
  const { math } = texToMath('\\color{red}{x}\\cancel{q}', false);
  const all = [];
  const walk = (n) => { if (typeof n === 'string') return; all.push(n); n.c?.forEach(walk); };
  walk(math);
  assert.ok(all.every((n) => MATH_ELEMENTS.has(n.t) && Object.keys(n.a ?? {}).every((k) => MATH_ATTRIBUTES.has(k))));
  assert.ok(all.some((n) => n.a?.style?.includes('color:#ff0000')));
  assert.equal(cleanStyle('color:#f00; background:url(https://x/y.png); padding: 1em; width:calc(1px)'), 'color:#f00;padding:1em');
  assert.match(texToMath('\\href{https://x.com}{x}', false).error, /can't be read/);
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

test('稿子目录:超过 sourceBytes 的 .md 不解析,直接报错', () => {
  const dir = mkdtempSync(join(tmpdir(), 'post-'));
  try {
    const md = '---\ntitle: 标题\nsummary: 介绍\n---\n\n导语。\n';
    writeFileSync(join(dir, 'zh.md'), md);
    // 解析起来最慢的写法:不先拦的话这么长要解析好几秒
    writeFileSync(join(dir, 'en.md'), md + '_a '.repeat(POST_LIMITS.sourceBytes / 3 + 1));
    writeFileSync(join(dir, 'post.json'), JSON.stringify({ author: { name: 'Pal AI Lab' }, kind: 'story' }));
    const started = Date.now();
    const { errors } = readPost(dir, 'big', () => undefined);
    assert.ok(errors.some((e) => /en\.md is \d+ KB, over 32 KB/.test(e)));
    assert.ok(Date.now() - started < 1000);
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
    assert.deepEqual(layout, { heroes: ['a'], eyebrows: {}, exempt: [], pages: {} });
  });
});

test('布局:眉题从固定的类型里选,编辑授权的稿子列在 exempt;引用不到的稿子与不认识的类型报错', () => {
  withEditorial({}, { heroes: ['a'], eyebrows: { a: 'guide', gone: 'new', b: 'scoop' }, exempt: ['a', 'gone'], pages: {} }, (_, { errors, layout }) => {
    assert.deepEqual(layout.eyebrows, { a: 'guide' });
    assert.deepEqual(layout.exempt, ['a']);
    assert.equal(errors.length, 3, errors.join('\n'));
  });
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
});

test('排期:同一个名下头图与文章各一篇;下架后冷却 14 天;任意 60 天里最多 30 天;编辑授权的不算', () => {
  const day = (d) => new Date(Date.UTC(2027, 0, 1) + d * 864e5).toISOString().replace('.000', '');
  const e = (id, from, to, more = {}) => ({ id, owner: 'package:x', slot: 'article', starts: day(from), ends: day(to), ...more });
  // 同一时间:文章一篇、头图一篇可以同时在上;两篇文章重叠不行
  assert.deepEqual([...schedule([e('a', 0, 10), e('h', 0, 10, { slot: 'hero' }), e('b', 5, 12)]).keys()], ['b']);
  // 别人的不影响
  assert.equal(schedule([e('a', 0, 10), e('b', 5, 12, { owner: 'author:Y' })]).size, 0);
  // 冷却:下架 14 天后才能上下一篇
  assert.match(schedule([e('a', 0, 5), e('b', 18, 20)]).get('b'), /wait 14 days/);
  assert.equal(schedule([e('a', 0, 5), e('b', 19, 21)]).size, 0);
  // 一篇最长 30 天;60 天里加起来不超过 30 天
  assert.match(schedule([e('a', 0, 31)]).get('a'), /at most 30 days/);
  assert.equal(schedule([e('a', 0, 30)]).size, 0);
  assert.match(schedule([e('a', 0, 20), e('b', 34, 50)]).get('b'), /within 60 days/);
  assert.equal(schedule([e('a', 0, 20), e('b', 34, 44)]).size, 0);
  // 删掉的稿子(past)照样算额度,自己不会被挑出来
  assert.match(schedule([e('old', 0, 10, { past: true }), e('b', 15, 20)]).get('b'), /"old"/);
});

test('排期:在市场上出现过的稿子被删掉或改名时记进 history,下架时间截到消失的时候;没出现过、exempt 的不记', () => {
  const state = { posts: {
    gone: { firstSeen: '2027-01-01T00:00:00Z', shown: true, counted: { owner: 'package:a', slot: 'article', starts: '2027-01-01T00:00:00Z', ends: '2027-01-31T00:00:00Z' } },
    'gone-early': { firstSeen: '2027-01-01T00:00:00Z', shown: true, counted: { owner: 'package:b', slot: 'hero', starts: '2027-01-01T00:00:00Z', ends: '2027-01-05T00:00:00Z' } },
    'never-shown': { firstSeen: '2027-01-01T00:00:00Z' },
    'not-started': { firstSeen: '2027-01-01T00:00:00Z', shown: true, counted: { owner: 'package:c', slot: 'article', starts: '2027-01-20T00:00:00Z', ends: '2027-02-19T00:00:00Z' } },
    kept: { firstSeen: '2027-01-01T00:00:00Z', shown: true, counted: { owner: 'package:d', slot: 'article', starts: '2027-01-01T00:00:00Z', ends: '2027-01-31T00:00:00Z' } },
  }, history: [] };
  assert.deepEqual(removedHistory(state, (id) => id === 'kept', '2027-01-10T00:00:00Z'), [
    { id: 'gone', owner: 'package:a', slot: 'article', starts: '2027-01-01T00:00:00Z', ends: '2027-01-10T00:00:00Z' },
    { id: 'gone-early', owner: 'package:b', slot: 'hero', starts: '2027-01-01T00:00:00Z', ends: '2027-01-05T00:00:00Z' },
  ]);
  // 删掉后马上换个 id 再投:冷却期里,不能上
  const again = schedule([
    ...removedHistory(state, (id) => id === 'kept', '2027-01-10T00:00:00Z').map((h) => ({ ...h, past: true })),
    { id: 'renamed', owner: 'package:a', slot: 'article', starts: '2027-01-11T00:00:00Z', ends: '2027-01-20T00:00:00Z' },
  ]);
  assert.match(again.get('renamed'), /too soon/);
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
