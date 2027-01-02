// 稿子正文的 Markdown:按 CommonMark 与 GitHub 的写法解析成客户端认的块(见 editorial/README.md「正文怎么写」)。
// 只用 Node 自带的东西(公式转换用随仓库带的 Temml,见 scripts/math.mjs)。认不出的写法照原样当文字显示,内容由作者负责;只有客户端放不出来的写法才报错
// (代码块、写错的公式、正文里的视频、非 https 链接、不在 images/ 的图、一级标题、超过 MAX_COLUMNS 列的表格)。
//
// 块:
//   { kind: 'lede' | 'p', runs }             段落;正文第一段是导语
//   { kind: 'h', level: 2 | 3 | 4, runs }    小标题:## 是 2,### 是 3,#### 到 ###### 是 4;setext(=== / ---)是 2
//   { kind: 'quote', blocks }                引用,里面还是块(段落、列表、引用……)
//   { kind: 'list', items }                  无序列表
//   { kind: 'steps', start?, items }         有序列表;start 是第一项的序号(不是 1 时才给)
//   { kind: 'table', head?, align?, rows }   表格:head 是表头一行的格子,rows 是各行的格子,每格是 runs
//   { kind: 'image', src, caption? }         独占一行的配图
//   { kind: 'rule' }                         分割线
//   { kind: 'math', tex, math }              独占一段的公式($$ … $$ 或 ```math);math 是 scripts/math.mjs 拆好的 MathML 树
//   { kind: 'notes', items }                 脚注,放在正文最后;items 是 [{ runs }],按正文里第一次标注的先后编号
// 列表项:{ runs, checked?, blocks? }:runs 是第一段,blocks 是后面的段落与嵌套的列表;checked 是任务列表的勾。
// runs 是一截截文字:{ text, href?, strong?, em?, del?, code?, note?, math? };note 是脚注标注的序号(text 就是这个数);
// 行内公式($…$ 或 $`…`$)是 { text: TeX 源码, math }。硬换行(行尾两个空格或反斜杠)是文字里的 "\n"。

import { texToMath } from './math.mjs';

/** 表格最多几列(正文 880 宽,再多一格就太窄)。 */
export const MAX_COLUMNS = 6;
/** 引用与列表最多套几层。 */
const MAX_DEPTH = 6;
const HTTPS = /^https:\/\/[^\s"<>]+$/;
const IMAGE_PATH = /^images\/[a-z0-9][a-z0-9._-]*\.webp$/;

const ATX = /^ {0,3}(#{1,6})(?=[ \t]|$)[ \t]*(.*?)(?:[ \t]+#+)?[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const MATH_FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*math[ \t]*$/;
const MATH_OPEN = /^ {0,3}\$\$(.*)$/;
const RULE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const QUOTE = /^ {0,3}>[ ]?(.*)$/;
const BULLET = /^( {0,3})([-*+])( +|$)(.*)$/;
const ORDERED = /^( {0,3})(\d{1,9})([.)])( +|$)(.*)$/;
const IMAGE_LINE = /^ {0,3}!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)\s*$/;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;
const DELIMITER_ROW = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const PIPE_ROW = /^ {0,3}\|.*\|[ \t]*$/;
const NOTE_DEF = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)$/;
/** 最多几条脚注。 */
const MAX_NOTES = 99;
const REF_DEF = /^ {0,3}\[([^\]^][^\]]*)\]:[ \t]*<?(\S+?)>?(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/;
const blank = (s) => !s.trim();
const indentOf = (s) => /^ */.exec(s)[0].length;

/**
 * 正文:`lines` 是 front matter 之后的各行,`first` 是第一行的行号。错误与提醒写进 `errors` / `warnings`(带行号)。
 */
export function parseArticle(lines, first, errors, warnings) {
  // HTML 注释整段去掉(作者留给自己的话,不显示);行数不变,行号还对得上
  const text = lines.join('\n').replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ''));
  const all = text.split('\n').map((t, i) => ({ text: t.replace(/\t/g, '    '), n: first + i }));
  // 引用式链接的定义([名字]: https://…)与脚注的定义([^名字]: 说明,后面缩进的行接着写)先收起来,这些行不显示
  const refs = new Map();
  const notes = new Map();
  const body = [];
  let fenced = false;
  for (let i = 0; i < all.length; i++) {
    const line = all[i];
    if (FENCE.test(line.text)) fenced = !fenced;
    const note = !fenced && NOTE_DEF.exec(line.text);
    if (note) {
      const texts = [note[2]];
      while (i + 1 < all.length && !blank(all[i + 1].text) && indentOf(all[i + 1].text) >= 2) texts.push(all[++i].text.trim());
      const key = refKey(note[1]);
      if (!notes.has(key)) notes.set(key, { text: joinLines(texts), n: line.n });
      continue;
    }
    const m = !fenced && REF_DEF.exec(line.text);
    if (m) {
      const key = refKey(m[1]);
      if (!HTTPS.test(m[2])) errors.push(`line ${line.n}: links must start with https:// ("${m[2]}")`);
      else if (!refs.has(key)) refs.set(key, m[2]);
      continue;
    }
    body.push(line);
  }
  // 正文里标注到的脚注按先后编号;没被标注的定义不显示(和 GitHub 一样)
  const ctx = { errors, warnings, refs, notes, numbered: new Map(), linked: new Set() };
  const blocks = parseBlocks(body, ctx, 0);
  if (blocks[0]?.kind === 'p') blocks[0].kind = 'lede';
  if (ctx.numbered.size) {
    const inNote = { ...ctx, notes: new Map() };
    blocks.push({ kind: 'notes', items: [...ctx.numbered.keys()].map((key) => ({ runs: inline(notes.get(key).text, notes.get(key).n, inNote) })) });
  }
  return blocks;
}

function pushMath(blocks, tex, n, ctx) {
  tex = tex.trim();
  if (!tex) return;
  const r = texToMath(tex, true);
  if (r.error) ctx.errors.push(`line ${n}: ${r.error}`);
  else blocks.push({ kind: 'math', tex, math: r.math });
}

const refKey = (label) => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** 这一行能不能打断段落(段落到这里结束)。 */
function interrupts(lines, i) {
  const s = lines[i].text;
  if (blank(s) || ATX.test(s) || FENCE.test(s) || MATH_OPEN.test(s) || RULE.test(s) || QUOTE.test(s) || IMAGE_LINE.test(s)) return true;
  const b = BULLET.exec(s);
  if (b && b[4].trim()) return true;
  const o = ORDERED.exec(s);
  if (o && o[5].trim() && o[2] === '1') return true;
  return tableStart(lines, i);
}
/** 表格从这一行开始:这一行有竖线,下一行是分隔行(带竖线、格数一样)。 */
function tableStart(lines, i) {
  const head = lines[i]?.text, sep = lines[i + 1]?.text;
  if (head === undefined || sep === undefined || !splitCells(head).piped || !sep.includes('|') || !DELIMITER_ROW.test(sep)) return false;
  return splitCells(head).cells.length === splitCells(sep).cells.length;
}

function parseBlocks(lines, ctx, depth) {
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const { text: s, n } = lines[i];
    if (blank(s)) { i++; continue; }
    let m;
    // 独占一段的公式:```math 围起来，或 $$ 开头、$$ 结尾(可以在同一行)
    if (MATH_FENCE.test(s)) {
      const fence = FENCE.exec(s)[1];
      const tex = [];
      i++;
      while (i < lines.length && !(FENCE.exec(lines[i].text)?.[1].startsWith(fence[0].repeat(fence.length)))) tex.push(lines[i++].text);
      i++;
      pushMath(blocks, tex.join('\n'), n, ctx);
      continue;
    }
    if ((m = MATH_OPEN.exec(s))) {
      const tex = [];
      let k = i, rest = m[1], closed = false;
      for (;;) {
        const end = rest.trimEnd();
        if (end.endsWith('$$') && !(k === i && end.length < 2)) { tex.push(end.slice(0, -2)); closed = true; break; }
        tex.push(rest);
        if (++k >= lines.length || blank(lines[k].text)) break;
        rest = lines[k].text;
      }
      if (closed) { i = k + 1; pushMath(blocks, tex.join('\n'), n, ctx); continue; }
    }
    if (FENCE.test(s)) {
      const fence = FENCE.exec(s)[1];
      ctx.errors.push(`line ${n}: code blocks are not supported`);
      i++;
      while (i < lines.length && !(FENCE.exec(lines[i].text)?.[1].startsWith(fence[0].repeat(fence.length)))) i++;
      i++;
      continue;
    }
    if ((m = ATX.exec(s))) {
      i++;
      if (m[1].length === 1) { ctx.errors.push(`line ${n}: put the title in the front matter; use "##" for headings in the text`); continue; }
      blocks.push({ kind: 'h', level: Math.min(m[1].length, 4), runs: inline(m[2], n, ctx) });
      continue;
    }
    if (RULE.test(s)) { blocks.push({ kind: 'rule' }); i++; continue; }
    if ((m = IMAGE_LINE.exec(s))) {
      i++;
      const src = m[2].replace(/^\.\//, '');
      if (!IMAGE_PATH.test(src)) {
        ctx.errors.push(/\.(webm|mp4|mov|gif)$/i.test(src)
          ? `line ${n}: the article has no video or animation (video.webm plays in the hero only); use a .webp picture ("${m[2]}")`
          : `line ${n}: images come from this post's images/ folder as .webp ("${m[2]}")`);
      }
      const caption = plain(inline(m[1], n, ctx)).trim();
      blocks.push({ kind: 'image', src, ...(caption ? { caption } : {}) });
      continue;
    }
    if (QUOTE.test(s)) {
      const inner = [];
      while (i < lines.length) {
        const q = QUOTE.exec(lines[i].text);
        if (q) inner.push({ text: q[1], n: lines[i].n });
        // 懒续行:上一行是引用里的文字,这一行不是别的块的开头
        else if (inner.length && !blank(inner.at(-1).text) && !interrupts(lines, i) && !BULLET.test(lines[i].text) && !ORDERED.test(lines[i].text)) inner.push({ text: lines[i].text, n: lines[i].n });
        else break;
        i++;
      }
      blocks.push({ kind: 'quote', blocks: depth < MAX_DEPTH ? parseBlocks(inner, { ...ctx, quote: true }, depth + 1) : [paragraph(inner, ctx)] });
      continue;
    }
    if (BULLET.test(s) || ORDERED.test(s)) { i = list(lines, i, blocks, ctx, depth); continue; }
    if (tableStart(lines, i) || PIPE_ROW.test(s)) { i = table(lines, i, blocks, ctx); continue; }
    // 段落;下一行是 === 或 --- 时是小标题
    const para = [lines[i++]];
    while (i < lines.length) {
      if (SETEXT.test(lines[i].text)) {
        i++;
        blocks.push({ kind: 'h', level: 2, runs: inline(joinLines(para.map((l) => l.text)), para[0].n, ctx) });
        para.length = 0;
        break;
      }
      if (interrupts(lines, i)) break;
      para.push(lines[i++]);
    }
    if (para.length) blocks.push(paragraph(para, ctx));
  }
  return blocks;
}

function paragraph(lines, ctx) {
  // 引用里「—— 署名」这样的一行另起一行
  const texts = lines.map((l, k) => (ctx.quote && k > 0 && /^\s*(——|—|――|--\s)/.test(l.text) ? `\u0000${l.text}` : l.text));
  return { kind: 'p', runs: inline(joinLines(texts), lines[0].n, ctx) };
}

/**
 * 一段里的各行接起来:行尾两个空格或反斜杠是硬换行("\n");别的是软换行,两边都是中日韩文字时不加空格,否则加一个空格。
 */
function joinLines(texts) {
  let out = '';
  texts.forEach((raw, k) => {
    let t = raw.replace(/^\s+/, '');
    const forced = t.startsWith('\u0000');
    if (forced) t = t.slice(1).replace(/^\s+/, '');
    if (k > 0) {
      const prev = texts[k - 1];
      const hard = forced || / {2,}$/.test(prev) || (/\\$/.test(prev) && !/\\\\$/.test(prev));
      if (hard) out = `${out.replace(/\\$/, '').replace(/\s+$/, '')}\n`;
      else {
        out = out.replace(/\s+$/, '');
        const a = out.replace(/[*_~`]+$/, ''), b = t.replace(/^[*_~`]+/, '');
        if (!(CJK_END.test(a) && CJK_START.test(b))) out += ' ';
      }
    }
    out += t;
  });
  return out.replace(/\s+$/, '');
}
const CJK = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}\\u3000-\\u303f\\uff00-\\uffef';
const CJK_END = new RegExp(`[${CJK}]$`, 'u');
const CJK_START = new RegExp(`^[${CJK}]`, 'u');

/** 列表:同一种记号(同一个符号,或同一种 `.` / `)`)的相邻各项是一个列表;项之间可以空行。返回下一行的位置。 */
function list(lines, i, blocks, ctx, depth) {
  const kindOf = (s) => { const b = BULLET.exec(s); if (b) return `b${b[2]}`; const o = ORDERED.exec(s); return o ? `o${o[3]}` : ''; };
  const kind = kindOf(lines[i].text);
  const ordered = kind[0] === 'o';
  const items = [];
  let start;
  while (i < lines.length && kindOf(lines[i].text) === kind) {
    const { text: s, n } = lines[i];
    let marker, spaces, content;
    if (ordered) { const o = ORDERED.exec(s); marker = o[1].length + o[2].length + 1; spaces = o[4].length; content = o[5]; start ??= Number(o[2]); }
    else { const b = BULLET.exec(s); marker = b[1].length + 1; spaces = b[3].length; content = b[4]; }
    const width = !content.trim() || spaces > 4 ? marker + 1 : marker + spaces;
    const body = [{ text: !content.trim() ? '' : spaces > 4 ? ' '.repeat(spaces - 1) + content : content, n }];
    i++;
    while (i < lines.length) {
      const t = lines[i].text;
      if (blank(t)) { body.push({ text: '', n: lines[i].n }); i++; continue; }
      if (indentOf(t) >= width) { body.push({ text: t.slice(width), n: lines[i].n }); i++; continue; }
      // 懒续行:上一行是这一项的文字,这一行不是新块
      const prev = body.at(-1);
      if (!blank(prev.text) && !interrupts(lines, i) && !BULLET.test(t) && !ORDERED.test(t)) { body.push({ text: t, n: lines[i].n }); i++; continue; }
      break;
    }
    // 项后面的空行属于列表之间,不属于这一项
    let tail = body.length;
    while (tail > 1 && blank(body[tail - 1].text)) tail--;
    const own = body.slice(0, tail);
    if (tail < body.length) i -= body.length - tail;
    // 任务列表:[ ] / [x]
    let checked;
    const task = /^\[([ xX])\][ \t]+(?=\S)/.exec(own[0].text);
    if (task) { checked = task[1] !== ' '; own[0] = { ...own[0], text: own[0].text.slice(task[0].length) }; }
    const inner = depth < MAX_DEPTH ? parseBlocks(own, ctx, depth + 1) : [paragraph(own.filter((l) => !blank(l.text)), ctx)];
    const head = inner[0]?.kind === 'p' ? inner.shift().runs : [];
    items.push({ runs: head, ...(checked !== undefined ? { checked } : {}), ...(inner.length ? { blocks: inner } : {}) });
    // 项之间的空行跳过;下一行不是同一种项就结束
    let j = i;
    while (j < lines.length && blank(lines[j].text)) j++;
    if (j < lines.length && kindOf(lines[j].text) === kind) i = j; else break;
  }
  blocks.push(ordered ? { kind: 'steps', ...(start !== 1 ? { start } : {}), items } : { kind: 'list', items });
  return i;
}

/** 一行表格拆成格子:去掉首尾的竖线,`\|` 是格子里的竖线。`piped` 是这一行里有没有分隔格子的竖线。 */
function splitCells(line) {
  const cells = [];
  let cur = '', piped = false;
  const s = line.trim();
  for (let k = 0; k < s.length; k++) {
    if (s[k] === '\\' && s[k + 1] === '|') { cur += '|'; k++; continue; }
    if (s[k] === '|') { piped = true; cells.push(cur); cur = ''; continue; }
    cur += s[k];
  }
  cells.push(cur);
  if (s.startsWith('|')) cells.shift();
  if (s.endsWith('|') && !s.endsWith('\\|') && cells.length) cells.pop();
  return { cells: cells.map((c) => c.trim()), piped };
}

/** 表格:有分隔行时第一行是表头;没有分隔行时,首尾都是竖线的相邻各行是一张没有表头的表。 */
function table(lines, i, blocks, ctx) {
  const n = lines[i].n;
  let head, align, rows = [];
  if (tableStart(lines, i)) {
    head = splitCells(lines[i].text).cells;
    align = splitCells(lines[i + 1].text).cells.map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null));
    i += 2;
    while (i < lines.length && !blank(lines[i].text) && splitCells(lines[i].text).piped && !interruptsTable(lines, i)) rows.push({ cells: splitCells(lines[i].text).cells, n: lines[i++].n });
  } else {
    while (i < lines.length && PIPE_ROW.test(lines[i].text)) rows.push({ cells: splitCells(lines[i].text).cells, n: lines[i++].n });
  }
  const columns = head?.length ?? Math.max(...rows.map((r) => r.cells.length));
  if (columns > MAX_COLUMNS) { ctx.errors.push(`line ${n}: a table has at most ${MAX_COLUMNS} columns`); return i; }
  // 格数不齐的行按表头补空格子或去掉多的
  const fit = (cells) => Array.from({ length: columns }, (_, k) => cells[k] ?? '');
  const cell = (c, line) => inline(c, line, ctx);
  blocks.push({
    kind: 'table',
    ...(head ? { head: head.map((c) => cell(c, n)) } : {}),
    ...(align?.some(Boolean) ? { align } : {}),
    rows: rows.map((r) => fit(r.cells).map((c) => cell(c, r.n))),
  });
  return i;
}
const interruptsTable = (lines, i) => ATX.test(lines[i].text) || FENCE.test(lines[i].text) || QUOTE.test(lines[i].text) || IMAGE_LINE.test(lines[i].text);

// ---------- 行内 ----------

const PUNCT = /[!-/:-@[-`{-~]/;
const WORD = /[\p{L}\p{N}]/u;
const MARKS = ['href', 'strong', 'em', 'del', 'code', 'note', 'math'];
const plain = (runs) => runs.map((r) => r.text).join('');

/** 一段文字解析成 runs:转义、行内代码、链接(行内、引用式、尖括号、裸地址)、加粗、斜体、删除线。 */
function inline(src, n, ctx) {
  const out = [];
  const push = (text, marks) => {
    if (!text) return;
    const last = out.at(-1);
    if (last && MARKS.every((k) => last[k] === marks[k])) last.text += text;
    else out.push({ text, ...Object.fromEntries(MARKS.filter((k) => marks[k]).map((k) => [k, marks[k]])) });
  };
  const link = (href) => {
    if (!HTTPS.test(href)) { ctx.errors.push(`line ${n}: links must start with https:// ("${href}")`); return undefined; }
    if (!ctx.linked.has(href)) { ctx.linked.add(href); ctx.warnings.push(`line ${n}: external link ${href}; an editor checks it before merging`); }
    return href;
  };

  const walk = (s, marks) => {
    let buf = '';
    const flush = () => { push(buf, marks); buf = ''; };
    for (let i = 0; i < s.length;) {
      const c = s[i];
      // 转义:反斜杠后面的标点照字面
      if (c === '\\' && PUNCT.test(s[i + 1] ?? '')) { buf += s[i + 1]; i += 2; continue; }
      // 行内代码:同样多的反引号之间
      if (c === '`') {
        const run = /^`+/.exec(s.slice(i))[0];
        let end = -1;
        for (let k = i + run.length; (k = s.indexOf(run, k)) >= 0; k += run.length) {
          if (s[k - 1] !== '`' && s[k + run.length] !== '`') { end = k; break; }
          while (s[k] === '`') k++;
          k -= run.length;
        }
        if (end < 0) { buf += run; i += run.length; continue; }
        let code = s.slice(i + run.length, end).replace(/\n/g, ' ');
        if (/^ .*[^ ].* $/.test(code)) code = code.slice(1, -1);
        flush(); push(code, { ...marks, code: true });
        i = end + run.length;
        continue;
      }
      // 行内公式:$…$(开头的 $ 后面、收尾的 $ 前面不是空白，收尾的 $ 后面不是数字)或 $`…`$
      if (c === '$') {
        const tex = inlineMath(s, i);
        if (tex) {
          const r = texToMath(tex.tex, false);
          if (r.error) { ctx.errors.push(`line ${n}: ${r.error}`); buf += s.slice(i, tex.end); }
          else { flush(); push(tex.tex, { ...marks, math: tex.display ? { ...r.math, a: { ...r.math.a, displaystyle: 'true' } } : r.math }); }
          i = tex.end;
          continue;
        }
      }
      // 段落里夹的图
      if (c === '!' && s[i + 1] === '[') {
        const m = matchLink(s, i + 1, ctx.refs);
        if (m) {
          ctx.errors.push(`line ${n}: images go on a line of their own ("${s.slice(i, m.end)}")`);
          buf += m.text; i = m.end; continue;
        }
      }
      // 脚注标注 [^名字]:有定义的才算,换成序号
      if (c === '[' && s[i + 1] === '^') {
        const m = /^\[\^([^\]\s]+)\]/.exec(s.slice(i));
        const key = m && refKey(m[1]);
        if (m && ctx.notes.has(key) && (ctx.numbered.has(key) || ctx.numbered.size < MAX_NOTES)) {
          if (!ctx.numbered.has(key)) ctx.numbered.set(key, ctx.numbered.size + 1);
          flush(); push(String(ctx.numbered.get(key)), { note: ctx.numbered.get(key) }); i += m[0].length; continue;
        }
      }
      if (c === '[' && !marks.href) {
        const m = matchLink(s, i, ctx.refs);
        if (m) { flush(); walk(m.text, { ...marks, href: link(m.href) }); i = m.end; continue; }
      }
      // 尖括号里的地址
      if (c === '<' && !marks.href) {
        const m = /^<([a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\s<>]*)>/.exec(s.slice(i));
        if (m) { flush(); const href = link(m[1]); push(m[1], href ? { ...marks, href } : marks); i += m[0].length; continue; }
      }
      // 裸地址:https:// 起头,到空白或非 ASCII 字符为止,去掉结尾的标点与多出来的右括号
      if (c === 'h' && !marks.href && s.startsWith('https://', i) && !/[\w/.]/.test(s[i - 1] ?? '')) {
        let url = /^https:\/\/[!-;=?-~]+/.exec(s.slice(i))?.[0] ?? '';
        url = trimUrl(url);
        if (url.length > 'https://'.length) { flush(); push(url, { ...marks, href: link(url) }); i += url.length; continue; }
      }
      if (c === '~' || c === '*' || c === '_') {
        const run = new RegExp(`^\\${c}+`).exec(s.slice(i))[0];
        const m = emphasis(s, i, c, run.length);
        if (m) {
          flush();
          walk(s.slice(i + m.open, m.close), { ...marks, ...m.marks });
          i = m.close + m.open;
          continue;
        }
        buf += run; i += run.length; continue;
      }
      buf += c; i++;
    }
    flush();
  };
  walk(src, {});
  return out;
}

function inlineMath(s, i) {
  // 段落中间的 $$…$$:按 displaystyle 排(大号的求和、分数),但留在这一行里，太长时照样能折行
  if (s[i + 1] === '$') {
    const end = s.indexOf('$$', i + 2);
    return end > i + 2 && s.slice(i + 2, end).trim() ? { tex: s.slice(i + 2, end).trim(), end: end + 2, display: true } : undefined;
  }
  if (s[i + 1] === '`') {
    const end = s.indexOf('`$', i + 2);
    return end > i + 2 ? { tex: s.slice(i + 2, end), end: end + 2 } : undefined;
  }
  if (!s[i + 1] || /[\s$]/.test(s[i + 1])) return undefined;
  for (let k = i + 1; k < s.length; k++) {
    if (s[k] === '\\') { k++; continue; }
    if (s[k] !== '$') continue;
    if (/\s/.test(s[k - 1]) || /\d/.test(s[k + 1] ?? '')) return undefined;
    return { tex: s.slice(i + 1, k), end: k + 1 };
  }
  return undefined;
}

/** 强调:`***x***` 粗斜体、`**x**` / `__x__` 加粗、`*x*` / `_x_` 斜体、`~~x~~` 删除线。找不到收尾时 undefined。 */
function emphasis(s, i, c, len) {
  const after = s[i + len] ?? '', before = s[i - 1] ?? '';
  if (!after || /\s/.test(after)) return undefined;
  if (c === '_' && WORD.test(before)) return undefined;
  if (c === '~' && len !== 2) return undefined;
  const want = Math.min(len, 3);
  if (want < len) return undefined;
  for (let k = i + len; k < s.length;) {
    if (s[k] === '\\') { k += 2; continue; }
    if (s[k] === '`') { const run = /^`+/.exec(s.slice(k))[0]; const end = s.indexOf(run, k + run.length); k = end < 0 ? k + run.length : end + run.length; continue; }
    if (s[k] !== c) { k++; continue; }
    const r = new RegExp(`^\\${c}+`).exec(s.slice(k))[0].length;
    const prev = s[k - 1], next = s[k + r] ?? '';
    if (r === want && k > i + len && !/\s/.test(prev) && !(c === '_' && WORD.test(next))) {
      const marks = c === '~' ? { del: true } : want === 3 ? { strong: true, em: true } : want === 2 ? { strong: true } : { em: true };
      return { open: len, close: k, marks };
    }
    k += r;
  }
  return undefined;
}

/**
 * `s[i]` 是 `[`:行内链接 `[文字](地址 "标题")`(地址里可以有成对的括号)、引用式 `[文字][名字]` / `[名字][]` / `[名字]`。
 * 返回 `{ text, href, end }`,不是链接时 undefined。
 */
function matchLink(s, i, refs) {
  let depth = 0, k = i;
  for (; k < s.length; k++) {
    if (s[k] === '\\') { k++; continue; }
    if (s[k] === '`') { const run = /^`+/.exec(s.slice(k))[0]; const end = s.indexOf(run, k + run.length); if (end > 0) k = end + run.length - 1; continue; }
    if (s[k] === '[') depth++;
    else if (s[k] === ']' && --depth === 0) break;
  }
  if (k >= s.length) return undefined;
  const text = s.slice(i + 1, k);
  if (s[k + 1] === '(') {
    let p = k + 2;
    while (s[p] === ' ') p++;
    let href = '';
    if (s[p] === '<') { const end = s.indexOf('>', p); if (end < 0) return undefined; href = s.slice(p + 1, end); p = end + 1; }
    else {
      let parens = 0;
      for (; p < s.length; p++) {
        const ch = s[p];
        if (ch === '\\' && PUNCT.test(s[p + 1] ?? '')) { href += s[++p]; continue; }
        if (/\s/.test(ch)) break;
        if (ch === '(') parens++;
        else if (ch === ')') { if (parens === 0) break; parens--; }
        href += ch;
      }
    }
    while (s[p] === ' ') p++;
    const title = /^("[^"]*"|'[^']*'|\([^)]*\))/.exec(s.slice(p));
    if (title) { p += title[0].length; while (s[p] === ' ') p++; }
    if (s[p] !== ')') return undefined;
    return { text, href, end: p + 1 };
  }
  if (text.startsWith('^')) return undefined;
  if (s[k + 1] === '[') {
    const close = s.indexOf(']', k + 2);
    if (close > 0) {
      const href = refs.get(refKey(s.slice(k + 2, close) || text));
      if (href) return { text, href, end: close + 1 };
    }
  }
  const href = refs.get(refKey(text));
  return href ? { text, href, end: k + 1 } : undefined;
}

/** 裸地址的结尾:去掉句末的标点与没有配对的右括号。 */
function trimUrl(url) {
  for (;;) {
    const last = url.at(-1);
    if (/[.,:;!?'"*_~]/.test(last)) { url = url.slice(0, -1); continue; }
    if (last === ')' && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) { url = url.slice(0, -1); continue; }
    return url;
  }
}

/** 所有块(含引用、列表项里的),深度优先。 */
export function* eachBlock(blocks) {
  for (const b of blocks ?? []) {
    yield b;
    if (b.kind === 'quote') yield* eachBlock(b.blocks);
    if (b.kind === 'notes') continue;
    if (b.kind === 'list' || b.kind === 'steps') for (const item of b.items) yield* eachBlock(item.blocks);
  }
}
