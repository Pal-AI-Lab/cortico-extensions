// 稿子里的 TeX 公式:发布时用 Temml(scripts/vendor/temml.mjs)转成 MathML,再拆成 JSON 的树交给客户端,
// 客户端用浏览器自带的 MathML 画，不带公式库。树里只留白名单上的元素、属性、类名与样式，客户端与 Core 再各查一遍。
//
// 树:{ t: 元素名, a?: { 属性: 值 }, c?: [子节点或文字] };根是 math。

import temml from './vendor/temml.mjs';

/** 一个公式最多多少字(TeX 源码)、拆出来最多多少个节点、套多少层。 */
export const MATH_LIMITS = { tex: 2000, nodes: 3000, depth: 40 };

export const MATH_ELEMENTS = new Set([
  'math', 'mrow', 'mi', 'mn', 'mo', 'ms', 'mtext', 'mspace', 'msup', 'msub', 'msubsup', 'mfrac', 'msqrt', 'mroot',
  'mover', 'munder', 'munderover', 'mmultiscripts', 'mprescripts', 'none', 'mtable', 'mtr', 'mtd', 'mstyle',
  'mpadded', 'mphantom', 'menclose', 'merror', 'semantics', 'mlabeledtr',
]);
export const MATH_ATTRIBUTES = new Set([
  'display', 'displaystyle', 'scriptlevel', 'mathvariant', 'mathcolor', 'mathbackground', 'form', 'fence', 'separator',
  'stretchy', 'symmetric', 'largeop', 'movablelimits', 'accent', 'accentunder', 'lspace', 'rspace', 'minsize', 'maxsize',
  'linethickness', 'width', 'height', 'depth', 'voffset', 'notation', 'columnalign', 'rowalign', 'columnspacing',
  'rowspacing', 'columnlines', 'rowlines', 'frame', 'framespacing', 'rowspan', 'columnspan', 'upstrike', 'class', 'style',
]);
/** Temml 的样式表(客户端照搬了用得上的部分)里的类名。 */
export const MATH_CLASS = /^(?:tml-[a-z0-9-]+|chr-[a-z-]+|wbk-[a-z-]+|ff-[a-z-]+|mathcal|mathscr|menclose|upstrike|downstrike|sout|longdiv-(?:top|arc)|phasor-(?:bottom|angle)|circle-pad|textcircle|actuarial|special-fraction)$/;
/** style 里只留这些属性，值里不许有括号、引号与 url,读不到外面的东西。 */
export const MATH_STYLES = new Set([
  'color', 'background-color', 'padding', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom', 'border',
  'border-top', 'border-bottom', 'border-left', 'border-right', 'border-width', 'border-style', 'border-color', 'width',
  'height', 'margin-left', 'margin-right', 'math-depth', 'display', 'text-align', 'vertical-align',
]);
const STYLE_VALUE = /^[-#a-zA-Z0-9.% ]{1,64}$/;
const ATTRIBUTE_VALUE = /^[-#a-zA-Z0-9.% ]{0,64}$/;

/**
 * 一个公式:`display` 是独占一段的公式。行内的在加号、等号这些地方拆成几段 mrow,一行放不下时能折行。成功时 { math },失败时 { error }(说给作者看的英文)。
 */
export function texToMath(tex, display) {
  if (tex.length > MATH_LIMITS.tex) return { error: `a formula is ${tex.length} characters long, over ${MATH_LIMITS.tex}` };
  let xml;
  try {
    xml = temml.renderToString(tex, { displayMode: display, wrap: display ? 'none' : 'tex', throwOnError: true, trust: false, annotate: false, maxExpand: 300 });
  } catch (e) {
    return { error: `the formula "${short(tex)}" can't be read: ${String(e.message ?? e).replace(/\s+/g, ' ').replace(/\u0332/g, '').trim().slice(0, 160)}` };
  }
  const root = parseXml(xml);
  if (!root) return { error: `the formula "${short(tex)}" can't be read` };
  const count = { n: 0 };
  const bad = new Set();
  const math = clean(root, 0, count, bad);
  if (count.n > MATH_LIMITS.nodes) return { error: `the formula "${short(tex)}" is too large` };
  if (bad.size || !math) return { error: `the formula "${short(tex)}" uses something the market can't show (${[...bad].join(', ') || 'too deeply nested'})` };
  return { math };
}

const short = (tex) => (tex.length > 40 ? `${tex.slice(0, 40)}…` : tex);

/** 白名单清理;认不出的元素记进 bad(整个公式不收),认不出的属性、类名与样式悄悄去掉。 */
function clean(node, depth, count, bad) {
  if (typeof node === 'string') return node;
  count.n++;
  if (depth > MATH_LIMITS.depth) return undefined;
  if (!MATH_ELEMENTS.has(node.t)) { bad.add(`<${node.t}>`); return undefined; }
  const a = {};
  for (const [k, v] of Object.entries(node.a)) {
    if (!MATH_ATTRIBUTES.has(k)) continue;
    if (k === 'class') { const cls = v.split(/\s+/).filter((c) => MATH_CLASS.test(c)); if (cls.length) a.class = cls.join(' '); continue; }
    if (k === 'style') { const style = cleanStyle(v); if (style) a.style = style; continue; }
    if (ATTRIBUTE_VALUE.test(v)) a[k] = v;
  }
  const c = [];
  for (const child of node.c) {
    const kept = clean(child, depth + 1, count, bad);
    if (kept === undefined) return undefined;
    if (kept !== '') c.push(kept);
  }
  return { t: node.t, ...(Object.keys(a).length ? { a } : {}), ...(c.length ? { c } : {}) };
}

export function cleanStyle(style) {
  return style.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const i = d.indexOf(':');
    const prop = d.slice(0, i).trim().toLowerCase(), value = d.slice(i + 1).trim();
    return i > 0 && MATH_STYLES.has(prop) && STYLE_VALUE.test(value) ? `${prop}:${value}` : '';
  }).filter(Boolean).join(';');
}

/** Temml 的输出是规整的 XML:标签、属性(双引号)、文字与实体，没有注释和 CDATA。 */
function parseXml(xml) {
  const stack = [{ t: '#root', a: {}, c: [] }];
  for (const m of xml.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { stack.at(-1).c.push(decode(m[5])); continue; }
    if (m[1]) {
      const open = stack.pop();
      if (open.t !== m[2] || !stack.length) return undefined;
      continue;
    }
    const a = {};
    for (const attr of m[3].matchAll(/([a-zA-Z-]+)="([^"]*)"/g)) a[attr[1]] = decode(attr[2]);
    const node = { t: m[2], a, c: [] };
    stack.at(-1).c.push(node);
    if (!m[4]) stack.push(node);
  }
  const root = stack.length === 1 ? stack[0].c : [];
  return root.length === 1 && root[0].t === 'math' ? root[0] : undefined;
}

function decode(s) {
  return s.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(amp|lt|gt|quot|apos));/g, (_, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[name]);
}
