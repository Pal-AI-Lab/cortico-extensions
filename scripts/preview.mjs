// PR 数据只从 editorial/ 读取。模板、市场目录和包图片取自运行脚本的分支。
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, lstatSync } from 'node:fs';
import { join, resolve, basename, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, readJson, loadIndex } from './lib.mjs';
import { packageCheck, readPost, readCollection, readLayout, postIds, postWindow, readState } from './editorial.mjs';

export function targets(files) {
  const ids = pattern => [...new Set(files.map(f => pattern.exec(f)?.[1]).filter(Boolean))];
  return [
    ...ids(/^editorial\/posts\/([a-z0-9-]+)\//).map(id => 'post-'+id),
    ...(files.includes('editorial/layout.json') ? ['layout'] :
      ids(/^editorial\/collections\/([a-z0-9-]+)\.json$/).map(id => 'collection-'+id)),
  ];
}

function media(path) {
  if (!path || !existsSync(path)) return;
  const ext = extname(path).slice(1);
  const type = ext === 'webm' ? 'video/webm' : 'image/'+(ext === 'svg' ? 'svg+xml' : ext);
  return 'data:'+type+';base64,'+readFileSync(path).toString('base64');
}

export function build(dir, target, now = new Date()) {
  if (!/^(layout|(?:post|collection)-[a-z0-9-]+)$/.test(target)) throw Error('Expected layout, post-ID or collection-ID');
  if (lstatSync(dir).isSymbolicLink() || readdirSync(dir, {recursive:true, withFileTypes:true}).some(d => d.isSymbolicLink()))
    throw Error('Links under editorial/ are not supported');
  const index = loadIndex(), catalog = readJson('catalog.json');
  const check = packageCheck(index, catalog);
  const data = { target, posts:[], shelves:[], warnings:[], packages:Object.create(null) };
  function take(r) {
    if (r.errors.length) throw Error(r.errors.join('\n'));
    data.warnings.push(...r.warnings);
    return r;
  }
  function pack(name) {
    if (data.packages[name]) return;
    const p = catalog.packages[name];
    const labels = v => ({ title:v.displayName, summary:v.description });
    data.packages[name] = { ...labels(p), locales:Object.fromEntries(Object.entries(p.locales ?? {}).map(([k,v])=>[k,labels(v)])),
      icon:media(p.icon && join(root,p.icon)), shot:target.startsWith('post-') ? undefined : media(p.screenshots?.[0] && join(root,p.screenshots[0])),
      version:p.version, author:p.author, certified:index.certified.includes(name) };
  }
  const layoutMode = target === 'layout';
  const postsDir = join(dir,'posts');
  const ids = layoutMode ? postIds(postsDir) : target.startsWith('post-') ? [target.slice(5)] : [];
  const state = layoutMode && ids.length ? readState(join(dir,'state.json')).posts : {};
  for (const id of ids) {
    const folder = join(postsDir,id);
    const {post:p} = take(readPost(folder,id,check));
    const window = postWindow(p,state[id]?.firstSeen,now);
    if (layoutMode && (now < new Date(window.starts) || now >= new Date(window.ends))) continue;
    if (p.package) pack(p.package);
    const images = {};
    for (const t of Object.values(p.text)) for (const b of t.article)
      if (b.kind === 'image') {
        const key = 'images/'+basename(b.src);
        images[key] ??= media(b.src);
        b.src = key;
      }
    data.posts.push({...p,...window,images,cover:media(p.cover),video:media(p.video),
      author:p.author && {name:p.author.name,avatar:media(p.author.avatar)}});
  }
  if (target.startsWith('post-')) return data;
  data.posts.sort((a,b)=>b.starts.localeCompare(a.starts)||a.id.localeCompare(b.id));
  const collections = join(dir,'collections');
  let specs;
  if (layoutMode) {
    const known = existsSync(collections) ? readdirSync(collections).filter(n=>n.endsWith('.json')).map(n=>basename(n,'.json')) : [];
    const {layout} = take(readLayout(join(dir,'layout.json'),{posts:new Set(ids),collections:new Set(known),tags:new Set(Object.keys(index.tags))}));
    data.heroes = layout.heroes;
    if (!catalog.downloadsWindow && layout.pages.discover?.some(s=>s.type==='chart'||s.type==='packages')) data.warnings.push('No download window. Weekly downloads approximate popularity. Rising ranks unavailable.');
    specs = layout.pages.discover ?? [];
  } else {
    const id = target.slice(11);
    const file = join(dir,'layout.json');
    specs = existsSync(file) ? JSON.parse(readFileSync(file,'utf8')).pages.discover.filter(s=>s.type==='collection' && s.id===id) : [];
    if (!specs.length) specs.push({type:'collection',id,style:'lockups'});
  }
  for (const s of specs) {
    if (s.type==='collection') {
      const c = take(readCollection(join(collections,s.id+'.json'),s.id,check)).collection;
      data.shelves.push({...c,...s});
      c.packages.forEach(pack);
    } else {
      const names = automatic(s,index,catalog,now);
      names.forEach(pack);
      data.shelves.push({...s,packages:names});
    }
  }
  return data;
}

function automatic(s,index,catalog,now) {
  const q = s.query ?? {}, sort = s.chart ?? q.sort ?? 'hot';
  const end = catalog.downloadsWindow ? Date.parse(catalog.downloadsWindow.to)+86400000 : +now;
  const span = catalog.downloadsWindow ? end-Date.parse(catalog.downloadsWindow.from) : 14*86400000;
  const scores = [];
  for (const [name,p] of Object.entries(catalog.packages)) {
    if (p.deprecated || (q.certified && !index.certified.includes(name)) || (q.official && !p.official)
      || q.tags?.some(t=>!p.tags.includes(t))) continue;
    const {recent=p.downloads.week,previous} = p.downloads;
    let score = recent;
    if (s.type==='happening') {
      score = Date.parse(p.published);
      if (!p.changelog?.versions?.includes(p.version) || now-score>=span || now-Date.parse(p.created)<span || (s.kinds && !s.kinds.includes('update'))) continue;
    } else if (sort==='new') {
      if (s.chart && end-Date.parse(p.created)>=span) continue;
      if (!s.chart) score = Date.parse(p.created);
    } else if (sort==='rising') {
      score = recent>=50 && end-Date.parse(p.created)>=2*span ? recent/Math.max(25,previous) : 0;
      if (s.chart && score<=1) continue;
    } else if (sort==='rated') {
      const {up=0,down=0} = p.discussion ?? {}, n=up+down, a=up/n, z=1.96;
      if (s.chart && n<3) continue;
      score = n ? (a+z*z/(2*n)-z*Math.sqrt((a*(1-a)+z*z/(4*n))/n))/(1+z*z/n) : 0;
    } else if (s.chart && !recent) continue;
    scores.push({name,score});
  }
  return scores.sort((a,b)=>b.score-a.score || a.name.localeCompare(b.name))
    .slice(0,s.type==='happening'?4:s.chart?12:q.limit??9).map(x=>x.name);
}

export function html(data) {
  return readFileSync(new URL('preview.html',import.meta.url),'utf8')
    .replace('/*DATA*/',()=>JSON.stringify(data).replaceAll('<','\\u003c'));
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [mode='layout', ...args] = process.argv.slice(2);
  const batch = mode==='--changed';
  const dir = resolve(batch ? args[1] : root,'editorial');
  const out = resolve('dist/preview');
  const jobs = batch ? targets(readFileSync(args[0],'utf8').split(/\r?\n/)) : [mode];
  for (const target of jobs) {
    if (batch && target!=='layout' && !existsSync(target.startsWith('post-') ?
      join(dir,'posts',target.slice(5)) : join(dir,'collections',target.slice(11)+'.json'))) continue;
    const page = html(build(dir,target));
    mkdirSync(out,{recursive:true});
    const path = join(out,target+'.html');
    writeFileSync(path,page);
    console.log(path);
  }
}
