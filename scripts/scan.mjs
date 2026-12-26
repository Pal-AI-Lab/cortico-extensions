// 扫 npm 上的 Cortico 扩展,生成 catalog.json、packages/ 与 assets/。只读包文件,不执行包里的代码。
// 讨论帖统计由 discussions.mjs 写进 catalog.json,这里原样保留上一次的值。
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  KIND_KEYWORDS, SCHEMA, blockReason, certifyChecks, fetchJson, fileName, githubOwner, loadIndex, mergeTags,
  packument, readJson, repositoryUrl, root, summary, tagStyle, writeJson,
} from './lib.mjs';
import { openRequests, saveResults } from './sync-requests.mjs';

const MAX_TARBALL = 64 * 1024 * 1024;
const MAX_DESCRIBE = 1024 * 1024;
const MAX_ICON = 512 * 1024;
const MAX_SCREENSHOT = 2 * 1024 * 1024;
const MAX_SCREENSHOTS = 8;
const CHANGELOG_LIMIT = 2000;
/** 榜单的下载统计窗口天数:最近 14 天与再往前 14 天。 */
const TREND_DAYS = 14;
const ICON_EXT = ['.png', '.webp', '.svg'];
const SHOT_EXT = ['.png', '.webp', '.jpg', '.jpeg'];

const index = loadIndex();
const previous = readJson('catalog.json', { packages: {}, sticky: {} });
const today = new Date();

// 搜索结果 ∪ 上次的 catalog ∪ index.json 覆盖过的包 ∪ 同步请求里的包:搜索接口偶尔漏包、收录新包也慢,包文档才是准的。
const requests = await openRequests();
const requested = new Set(requests.flatMap((r) => r.names));
const names = new Set([...Object.keys(previous.packages ?? {}), ...Object.keys(index.overrides ?? {}), ...requested]);
for (const keyword of Object.values(KIND_KEYWORDS)) {
  for (let from = 0; ; from += 250) {
    const page = await fetchJson(`https://registry.npmjs.org/-/v1/search?text=keywords:${keyword}&size=250&from=${from}`);
    for (const { package: p } of page.objects) if (p.keywords?.includes(keyword)) names.add(p.name);
    if (page.objects.length < 250) break;
  }
}

const trend = trendWindow();
const downloads = await fetchDownloads([...names], trend);
const packages = {};
const sticky = {};
const notes = { impersonation: [], certify: [], skipped: [] };
const missing = new Set();

for (const name of [...names].sort()) {
  const doc = await packument(name);
  // npm 首次走 staged publishing 时自动占的 `0.0.0-stage` 带 `stub`:不是作者发的版本,不进任何地方
  for (const [v, m] of Object.entries(doc?.versions ?? {})) if (m?.stub) delete doc.versions[v];
  const latest = doc?.versions?.[doc['dist-tags']?.latest];
  if (!latest || doc.time?.unpublished) { missing.add(name); continue; }
  const kind = latest.cortico?.kind ?? Object.entries(KIND_KEYWORDS).find(([, k]) => latest.keywords?.includes(k))?.[0];
  if (!kind) continue;

  // 粘住名单:任一版本在 cortico.tags 里声明过的警示标签,只增不减;已降级的不再沿用。
  const warn = new Set((previous.sticky?.[name] ?? []).filter((id) => tagStyle(index, id) === 'warning'));
  for (const v of Object.values(doc.versions)) for (const id of tagList(v.cortico?.tags)) if (tagStyle(index, id) === 'warning') warn.add(id);
  if (warn.size) sticky[name] = [...warn].sort();

  const maintainers = (doc.maintainers ?? []).map((m) => m.name).sort();
  const repository = repositoryUrl(latest.repository);
  const declared = tagList(latest.cortico?.tags).filter((id) => index.tags[id]);
  const merged = mergeTags(index, { declared, keywords: latest.keywords ?? [], sticky: sticky[name] }, index.overrides?.[name]);
  const official = maintainers.some((m) => index.official.maintainers.includes(m)) && index.official.githubOwners.includes(githubOwner(repository));
  const created = doc.time?.created;
  const blocked = !!blockReason(index, name, maintainers);
  const authors = people([latest.author, ...(Array.isArray(latest.contributors) ? latest.contributors : [])]);
  // v1 的客户端读单个 `author`
  const author = people([latest.author])[0]?.name;

  const detail = await packageFiles(name, latest, repository);
  const entry = {
    kind,
    version: latest.version,
    displayName: str(latest.cortico?.displayName),
    description: str(latest.description),
    locales: locales(latest.cortico?.locales),
    author: author || undefined,
    authors: authors.length ? authors : undefined,
    maintainers,
    license: str(latest.license),
    keywords: latest.keywords?.length ? latest.keywords : undefined,
    links: clean({
      npm: `https://www.npmjs.com/package/${name}`,
      repository,
      homepage: str(latest.homepage),
      bugs: str(typeof latest.bugs === 'string' ? latest.bugs : latest.bugs?.url),
    }),
    os: Array.isArray(latest.os) && latest.os.length ? latest.os : undefined,
    created,
    published: doc.time?.[latest.version],
    versionCount: Object.keys(doc.versions).length,
    deprecated: str(latest.deprecated),
    official,
    isNew: !blocked && !!created && today - new Date(created) < index.newDays * 864e5,
    declaredTags: declared.length ? declared : undefined,
    tags: merged.tags,
    icon: detail.icon,
    screenshots: detail.screenshots,
    downloads: downloads[name] ?? { total: 0, month: 0, week: 0 },
    summary: detail.summary,
    changelog: detail.changelog,
    discussion: previous.packages?.[name]?.discussion,
  };
  packages[name] = clean(entry);

  const text = `${author ?? ''} ${entry.displayName ?? ''}`.toLowerCase();
  if (!maintainers.some((m) => index.official.maintainers.includes(m)) && index.official.names.some((n) => text.includes(n.toLowerCase()))) {
    notes.impersonation.push(`\`${name}\` (author: ${author ?? '—'}, displayName: ${entry.displayName ?? '—'}, maintainers: ${maintainers.join(', ')})`);
  }
  if (index.certified?.includes(name)) {
    const failed = certifyChecks(index, doc, packages[name]).filter((c) => !c.ok).map((c) => c.id);
    if (failed.length) notes.certify.push(`\`${name}\`: ${failed.join(', ')}`);
  }
}

// 下架的包:删掉它的 packages/ 与 assets/ 文件;讨论帖与评论快照留着。
for (const dir of ['packages', 'assets']) {
  if (!existsSync(`${root}${dir}`)) continue;
  const keep = new Set(Object.keys(packages).map(fileName));
  for (const f of readdirSync(`${root}${dir}`)) if (!keep.has(f.replace(/\.json$/, ''))) rmSync(`${root}${dir}/${f}`, { recursive: true });
}

writeJson('catalog.json', { schema: SCHEMA, downloadsWindow: trend, sticky, packages });

if (requests.length) {
  const results = {};
  for (const name of requested) {
    const prefix = `\`${name}\`: `;
    results[name] = packages[name]
      ? { version: packages[name].version, skipped: notes.skipped.filter((l) => l.startsWith(prefix)).map((l) => l.slice(prefix.length)) }
      : { missing: missing.has(name) };
  }
  saveResults(requests, results);
}

summary([
  `### Catalog\n\n${Object.keys(packages).length} packages, ${Object.keys(sticky).length} with sticky warning tags.`,
  requests.length && `#### Sync requests\n\n${requests.map((r) => `- #${r.number}: ${r.names.join(', ') || '—'}`).join('\n')}`,
  notes.impersonation.length && `#### Possible impersonation (review by hand)\n\n${notes.impersonation.map((l) => `- ${l}`).join('\n')}`,
  notes.certify.length && `#### Certified packages failing automatic checks\n\n${notes.certify.map((l) => `- ${l}`).join('\n')}`,
  notes.skipped.length && `#### Package files skipped\n\n${notes.skipped.map((l) => `- ${l}`).join('\n')}`,
].filter(Boolean).join('\n\n'));

/** 打开详情才要的文件:自描述、更新日志、图标与截图。版本没变就沿用上次解出来的。 */
async function packageFiles(name, latest, repository) {
  const file = fileName(name);
  const prev = readJson(`packages/${file}.json`);
  const prevEntry = previous.packages?.[name];
  // 能力摘要按已存的自描述重算:摘要加了字段时不用等包发新版。
  const kept = { icon: prevEntry?.icon, screenshots: prevEntry?.screenshots, summary: prev?.describe ? summarize(prev.describe) : prevEntry?.summary, changelog: prevEntry?.changelog };
  if (prev?.version === latest.version && prevEntry?.version === latest.version) return kept;
  const result = {};
  const out = { schema: SCHEMA, name, version: latest.version };
  const assetDir = `assets/${file}`;

  let files = new Map();
  if ((latest.dist?.unpackedSize ?? 0) > MAX_TARBALL) notes.skipped.push(`\`${name}\`: unpacked size ${latest.dist.unpackedSize} over limit`);
  else {
    // 下载失败时不写 packages/ 文件,下次扫描再试。
    try {
      const res = await fetch(latest.dist.tarball);
      if (!res.ok) throw new Error(`tarball ${res.status}`);
      files = untar(gunzipSync(Buffer.from(await res.arrayBuffer())));
    } catch (err) {
      notes.skipped.push(`\`${name}\`: ${err.message}`);
      return kept;
    }
  }
  rmSync(`${root}${assetDir}`, { recursive: true, force: true });
  const manifest = latest.cortico ?? {};

  const describePath = safePath(manifest.describe);
  const describeRaw = describePath && files.get(describePath);
  if (describeRaw && describeRaw.length <= MAX_DESCRIBE) {
    try {
      const describe = JSON.parse(describeRaw.toString('utf8'));
      if (describe && typeof describe === 'object' && !Array.isArray(describe)) { out.describe = describe; result.summary = summarize(describe); }
    } catch { notes.skipped.push(`\`${name}\`: ${describePath} is not valid JSON`); }
  } else if (describePath) notes.skipped.push(`\`${name}\`: ${describePath} missing or too large`);

  const changelogFile = [...files.keys()].find((f) => f.toLowerCase() === 'changelog.md');
  if (changelogFile) {
    const sections = splitChangelog(files.get(changelogFile).toString('utf8'));
    if (Object.keys(sections).length) {
      out.changelog = sections;
      result.changelog = { versions: Object.keys(sections), url: changelogUrl(name, latest, repository, changelogFile) };
    }
  }

  const iconPath = safePath(manifest.icon);
  const icon = iconPath && files.get(iconPath);
  const iconExt = iconPath && ext(iconPath);
  if (icon && ICON_EXT.includes(iconExt) && icon.length <= MAX_ICON) result.icon = writeAsset(assetDir, `icon${iconExt}`, icon);
  const shots = [];
  for (const p of (Array.isArray(manifest.screenshots) ? manifest.screenshots : []).map(safePath).filter(Boolean)) {
    const data = files.get(p);
    if (!data || !SHOT_EXT.includes(ext(p)) || data.length > MAX_SCREENSHOT) continue;
    shots.push(writeAsset(assetDir, `screenshot-${shots.length + 1}${ext(p)}`, data));
    if (shots.length >= MAX_SCREENSHOTS) break;
  }
  if (shots.length) result.screenshots = shots;

  writeJson(`packages/${file}.json`, out);
  return result;
}

/** catalog 卡片上那一行能力摘要。 */
function summarize(d) {
  if (d.provider) return clean({ protocols: d.provider.protocols, auth: d.provider.auth, input: d.provider.input, local: d.provider.local });
  if (d.bot) return clean({ worlds: d.bot.worlds?.length ?? 0, memory: d.bot.memory?.name });
  const tools = Array.isArray(d.tools) ? d.tools : [];
  const envPrompt = (Array.isArray(d.prompts) ? d.prompts : [])
    .filter((p) => p?.role === 'envPrompt' && typeof p.content === 'string').map((p) => p.content).join('\n');
  return {
    tools: tools.length,
    events: d.events?.length ?? 0,
    // 工具定义按 Cortico mapTools 发出的 OpenAI function 格式整段估算。
    toolTokens: tools.reduce((sum, t) => sum + estimateTokens(JSON.stringify({ type: 'function', function: { name: t?.name, description: t?.description, parameters: t?.parameters } })), 0),
    envPromptTokens: estimateTokens(envPrompt),
  };
}

/** 与 Cortico 的 estimateTokens 同一估算:中日文每字 0.6,其他字符 0.3。 */
function estimateTokens(text) {
  let cjk = 0;
  let other = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3000 && code <= 0x30ff) || (code >= 0xff00 && code <= 0xffef)) cjk++;
    else other++;
  }
  return Math.ceil(cjk * 0.6 + other * 0.3);
}

/** 每个 `## ` 标题一段,标题里第一个版本号是这一段的版本;每段截到 2000 字。 */
function splitChangelog(text) {
  const out = {};
  let current;
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const head = /^##\s+(.*)$/.exec(line);
    if (head) {
      const version = /\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/.exec(head[1])?.[0];
      current = version && !(version in out) ? version : undefined;
      if (current) out[current] = [];
      continue;
    }
    if (/^#\s/.test(line)) { current = undefined; continue; }
    if (current) out[current].push(line);
  }
  for (const [v, lines] of Object.entries(out)) {
    const body = lines.join('\n').trim();
    if (!body) delete out[v];
    else out[v] = body.length > CHANGELOG_LIMIT ? `${body.slice(0, CHANGELOG_LIMIT)}…` : body;
  }
  return out;
}

function changelogUrl(name, latest, repository, file) {
  const dir = typeof latest.repository === 'object' && latest.repository.directory ? `${latest.repository.directory.replace(/^\/|\/$/g, '')}/` : '';
  if (githubOwner(repository)) return `${repository}/blob/HEAD/${dir}${file}`;
  return `https://unpkg.com/${name}@${latest.version}/${file}`;
}

/** 今天往前 `offset` 天的 UTC 日期 `YYYY-MM-DD`。 */
function day(offset) {
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset)).toISOString().slice(0, 10);
}

/** 最近 `TREND_DAYS` 天(到 UTC 昨天,含两端)与再往前同样天数的日期区间。 */
function trendWindow() {
  return { from: day(TREND_DAYS), to: day(1), previousFrom: day(TREND_DAYS * 2), previousTo: day(TREND_DAYS + 1) };
}

/**
 * 下载量:累计(npm 批量接口最多一年)、近 30 天、近 7 天,以及榜单用的最近 14 天(`recent`)与再往前 14 天(`previous`)。
 * 每个包只问一次按天的 `range`(截至 UTC 昨天的 365 天),五个数都从逐日数据里加出来:作用域包不能批量查,
 * 逐个查时请求数是包数而不是包数 × 区间数,不容易被 Cloudflare 限流(429/1015)。查不全的包沿用 catalog 里上次的数,不挡版本同步。
 */
async function fetchDownloads(all, window) {
  const out = {};
  const span = `${day(365)}:${day(1)}`;
  const sum = (days, from, to) => days.reduce((n, d) => (d.day >= from && d.day <= to ? n + d.downloads : n), 0);
  const count = (days = []) => ({
    total: sum(days, day(365), day(1)), month: sum(days, day(30), day(1)), week: sum(days, day(7), day(1)),
    recent: sum(days, window.from, window.to), previous: sum(days, window.previousFrom, window.previousTo),
  });
  const plain = all.filter((n) => !n.startsWith('@'));
  const groups = [
    ...Array.from({ length: Math.ceil(plain.length / 100) }, (_, i) => plain.slice(i * 100, (i + 1) * 100)),
    ...all.filter((n) => n.startsWith('@')).map((n) => [n]),
  ];
  const failed = [];
  for (const [i, group] of groups.entries()) {
    // 逐个问的作用域包隔半秒一个,连着问会被限流
    if (i && group.length === 1) await new Promise((r) => setTimeout(r, 500));
    try {
      const data = await fetchJson(`https://api.npmjs.org/downloads/range/${span}/${group.join(',')}`) ?? {};
      // 只问一个包时回的是那个包本身
      for (const n of group) out[n] = count((group.length === 1 ? data : data[n])?.downloads);
    } catch (err) {
      failed.push(err.message.split('\n')[0]);
      for (const n of group) out[n] = previous.packages?.[n]?.downloads;
    }
  }
  if (failed.length) console.warn(`::warning::${failed.length} 次下载量请求失败，涉及的包沿用上次的数:${failed[0]}`);
  return out;
}

/**
 * package.json 的 `author` 与 `contributors`:字符串写法 `名字 <邮箱> (网址)` 或 `{ name, url }`,只留名字与 http(s) 网址,按名字去重。
 * 不拆名字:`"A & B"`、`"Studio, Inc."` 都是作者自己写的一个名字。
 */
function people(list) {
  const out = [];
  for (const p of list) {
    const name = typeof p === 'string' ? p.replace(/\s*[<(].*$/, '').trim() : str(p?.name);
    const url = typeof p === 'string' ? /\(([^)]+)\)/.exec(p)?.[1] : str(p?.url);
    if (!name || out.some((o) => o.name === name)) continue;
    out.push(clean({ name, url: /^https?:\/\//.test(url ?? '') ? url : undefined }));
  }
  return out;
}

/** 解 tar(已解压的 gzip);只要普通文件,路径去掉第一段(npm 包是 `package/`)。 */
function untar(buf) {
  const files = new Map();
  let longName;
  for (let i = 0; i + 512 <= buf.length;) {
    const h = buf.subarray(i, i + 512);
    if (h.every((b) => b === 0)) break;
    const field = (o, l) => h.subarray(o, o + l).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1) || '0';
    const prefix = field(345, 155);
    let path = prefix ? `${prefix}/${field(0, 100)}` : field(0, 100);
    const body = buf.subarray(i + 512, i + 512 + size);
    i += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = body.toString('utf8').replace(/\0.*$/s, ''); continue; }
    if (type === 'x') { longName = /\d+ path=([^\n]*)\n/.exec(body.toString('utf8'))?.[1] ?? longName; continue; }
    if (longName) { path = longName; longName = undefined; }
    if (type === '0' || type === '7') files.set(path.replace(/^[^/]*\//, ''), body);
  }
  return files;
}

function writeAsset(dir, name, data) {
  mkdirSync(`${root}${dir}`, { recursive: true });
  writeFileSync(`${root}${dir}/${name}`, data);
  return `${dir}/${name}`;
}

function safePath(p) {
  if (typeof p !== 'string' || !p || p.includes('\\') || p.startsWith('/') || /^[A-Za-z]:/.test(p)) return undefined;
  const clean = p.replace(/^\.\//, '');
  return clean.split('/').some((s) => s === '..' || s === '') ? undefined : clean;
}

function locales(value) {
  if (!value || typeof value !== 'object') return undefined;
  const out = {};
  for (const lang of ['zh', 'en']) {
    const l = value[lang];
    if (l && typeof l === 'object') {
      const v = clean({ displayName: str(l.displayName), description: str(l.description) });
      if (Object.keys(v).length) out[lang] = v;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

function tagList(v) { return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; }
function str(v) { return typeof v === 'string' && v.trim() ? v.trim() : undefined; }
function ext(p) { return /\.[^./]+$/.exec(p.toLowerCase())?.[0] ?? ''; }
function clean(o) { return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)); }
