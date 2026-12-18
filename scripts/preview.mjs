import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, lstatSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { join, resolve, basename, dirname, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, readJson, loadIndex, blockReason } from './lib.mjs';
import { renderer } from './preview/bundle.mjs';
import {
  EDITORIAL_LANGS,
  utc,
  packageCheck,
  readPost,
  readCollection,
  readLayout,
  postIds,
  postWindow,
  readState,
} from './editorial.mjs';

function media(path) {
  if (!path || !existsSync(path)) return;
  const ext = extname(path).slice(1);
  const type = ext === 'webm' ? 'video/webm' : 'image/' + (ext === 'svg' ? 'svg+xml' : ext);
  return 'data:' + type + ';base64,' + readFileSync(path).toString('base64');
}

// 单篇只读指定目录。整版的稿件与合集以 layout.json 所在目录为准。
export function preview(input, now = new Date()) {
  if (!existsSync(input)) return build(join(root, 'editorial'), input, now);
  const path = resolve(input);
  if (lstatSync(path).isDirectory()) {
    if (existsSync(join(path, 'post.json'))) return build(path, 'post-' + basename(path), now, path);
    if (existsSync(join(path, 'layout.json'))) return build(path, 'layout', now);
    throw Error('Expected a post directory with post.json or a layout directory with layout.json');
  }
  const folder = dirname(path);
  if (basename(path) === 'post.json') return preview(folder, now);
  if (basename(path) === 'layout.json') return build(folder, 'layout', now);
  if (basename(folder) === 'collections' && extname(path) === '.json')
    return build(dirname(folder), 'collection-' + basename(path, '.json'), now);
  throw Error('Expected post.json, layout.json or collections/<id>.json');
}

function rejectLink(path) {
  if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw Error('Unsupported symbolic link: ' + path);
}

export function build(dir, target, now = new Date(), postDir) {
  if (!/^(layout|(?:post|collection)-[a-z0-9-]+)$/.test(target))
    throw Error('Expected a local path, layout, post-ID or collection-ID');
  rejectLink(dir);
  const index = loadIndex(),
    catalog = readJson('catalog.json');
  const check = packageCheck(index, catalog);
  const single = target.startsWith('post-');
  const data = {
    target,
    time: +now,
    languages: EDITORIAL_LANGS,
    tags: {},
    posts: [],
    shelves: [],
    warnings: [],
    packages: Object.create(null),
  };
  function take(r) {
    if (r.errors.length) throw Error(r.errors.join('\n'));
    data.warnings.push(...r.warnings);
    return r;
  }
  function pack(name) {
    if (data.packages[name]) return;
    const p = catalog.packages[name];
    const notes = p.changelog?.versions?.includes(p.version);
    const labels = (v) => ({ title: v.displayName, summary: v.description });
    data.packages[name] = {
      ...labels(p),
      locales: Object.fromEntries(Object.entries(p.locales ?? {}).map(([k, v]) => [k, labels(v)])),
      icon: media(p.icon && join(root, p.icon)),
      screenshots: single
        ? []
        : p.screenshots
            ?.slice(0, layoutMode && notes ? 3 : 1)
            .map((f) => media(join(root, f)))
            .filter(Boolean),
      version: p.version,
      author: p.authors?.[0]?.name ?? p.author,
      kind: p.kind,
      os: p.os,
      supersededBy: index.overrides?.[name]?.supersededBy,
      date: p.published,
      created: p.created,
      downloads: { ...p.downloads, recent: p.downloads.recent ?? p.downloads.week },
      rating: p.discussion,
      notes,
      tags: p.tags,
      official: p.official,
      certified: index.certified.includes(name),
    };
  }
  const layoutMode = target === 'layout';
  const postsDir = join(dir, 'posts');
  if (!postDir && (single || layoutMode)) rejectLink(postsDir);
  if (layoutMode) rejectLink(join(dir, 'state.json'));
  const ids = layoutMode ? postIds(postsDir) : single ? [target.slice(5)] : [];
  const state = layoutMode && ids.length ? readState(join(dir, 'state.json')).posts : {};
  for (const id of ids) {
    const folder = postDir ?? join(postsDir, id);
    rejectLink(folder);
    if (readdirSync(folder, { recursive: true, withFileTypes: true }).some((d) => d.isSymbolicLink()))
      throw Error('Unsupported symbolic link in ' + folder);
    const { post: p } = take(readPost(folder, id, check));
    const window = postWindow(p, state[id]?.firstSeen, now);
    if (layoutMode && (now < new Date(window.starts) || now >= new Date(window.ends))) continue;
    if (p.package) pack(p.package);
    const images = {};
    for (const t of Object.values(p.text))
      for (const b of t.article)
        if (b.kind === 'image') {
          const key = 'images/' + basename(b.src);
          images[key] ??= media(b.src);
          b.src = key;
        }
    data.posts.push({
      ...p,
      ...window,
      images,
      cover: media(p.cover),
      video: media(p.video),
      author: p.author && { name: p.author.name, avatar: media(p.author.avatar) },
    });
  }
  if (single) return data;
  data.posts.sort((a, b) => b.starts.localeCompare(a.starts) || a.id.localeCompare(b.id));
  const collections = join(dir, 'collections');
  rejectLink(collections);
  rejectLink(join(dir, 'layout.json'));
  let specs;
  if (layoutMode) {
    const known = existsSync(collections)
      ? readdirSync(collections)
          .filter((n) => n.endsWith('.json'))
          .map((n) => basename(n, '.json'))
      : [];
    const { layout } = take(
      readLayout(join(dir, 'layout.json'), {
        posts: new Set(ids),
        collections: new Set(known),
        tags: new Set(Object.keys(index.tags)),
      }),
    );
    data.heroes = layout.heroes;
    specs = layout.pages.discover ?? [];
    data.window = catalog.downloadsWindow;
    if (!data.window) {
      const day = (offset) => new Date(+now - offset * 86400000).toISOString().slice(0, 10);
      data.window = { from: day(6), to: day(0) };
    }
    for (const [id, t] of Object.entries(index.tags)) data.tags[id] = { style: t.style, label: t.label, hint: t.hint };
    if (specs.some((s) => s.type !== 'collection')) {
      for (const [name, p] of Object.entries(catalog.packages))
        if (p.kind === 'world' && !blockReason(index, name, p.maintainers)) pack(name);
      if (!catalog.downloadsWindow && specs.some((s) => s.type === 'chart' || s.type === 'packages'))
        data.weeklyFallback = true;
    }
  } else {
    const id = target.slice(11);
    const file = join(dir, 'layout.json');
    specs = existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')).pages.discover?.filter((s) => s.type === 'collection' && s.id === id) ??
        [])
      : [];
    if (!specs.length) specs.push({ type: 'collection', id, style: 'lockups' });
  }
  for (const s of specs) {
    if (s.type === 'collection') {
      const file = join(collections, s.id + '.json');
      rejectLink(file);
      const c = take(readCollection(file, s.id, check)).collection;
      data.shelves.push({ ...c, ...s });
      for (const name of c.packages) {
        pack(name);
        const hit = data.packages[name];
        if (hit.supersededBy) data.warnings.push(c.id + ': ' + name + ' hidden, superseded by ' + hit.supersededBy);
        else if (hit.kind !== 'world') data.warnings.push(c.id + ': ' + name + ' is not a World');
      }
    } else {
      data.shelves.push(s);
    }
  }
  return data;
}

export function html(data, template) {
  return template.replace('/*DATA*/', () => JSON.stringify(data).replaceAll('<', '\\u003c'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { at: { type: 'string' } },
  });
  if (positionals.length > 1) throw Error('Pass one post, collection or layout at a time');
  const at = utc(values.at);
  if (values.at !== undefined && !at) throw Error('Use a timestamp with its time zone, e.g. 2027-01-01T20:00+08:00');
  const snapshot = preview(positionals[0] ?? 'layout', at ? new Date(at) : new Date());
  const source = process.env.COOPANION_SOURCE || resolve(root, '../Coopanion');
  if (!existsSync(join(source, 'console/advanced/features/extensions/storefront/index.ts')))
    throw Error('Set COOPANION_SOURCE to a Coopanion checkout with Market v2 and installed dependencies');
  const page = html(snapshot, await renderer(source));
  const out = join(root, 'dist', 'preview');
  mkdirSync(out, { recursive: true });
  const file = join(out, snapshot.target + '.html');
  writeFileSync(file, page);
  console.log(file);
}
