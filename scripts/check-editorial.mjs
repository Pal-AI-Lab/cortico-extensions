// 编辑内容 PR 的检查(editorial-check.yml)。脚本与市场数据来自目标分支,PR 的内容只当数据读,不执行 PR 里的代码。
//
//   node <目标分支>/scripts/check-editorial.mjs --pr <PR 检出目录> --changed <改动文件列表>
//
// 环境变量:AUTHOR_ASSOCIATION(OWNER / MEMBER / COLLABORATOR 算官方)、PR_AUTHOR(PR 作者的 GitHub 账号)。
// 开发者只能改 editorial/posts/<id>/ 下的文件;官方还能改合集与布局。改到的稿子、合集与布局逐条校验,
// 错误写成 PR 文件上的标注并让检查失败;提醒只写进摘要。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { githubOwner, loadIndex, readJson, root, summary } from './lib.mjs';
import { PER_PACKAGE, mostAtOnce, packageCheck, postIds, postWindow, readCollection, readLayout, readPost, readState } from './editorial.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const pr = arg('--pr');
const changed = readFileSync(arg('--changed'), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const maintainer = ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(process.env.AUTHOR_ASSOCIATION ?? '');
const author = (process.env.PR_AUTHOR ?? '').toLowerCase();

const index = loadIndex();
const catalog = readJson('catalog.json', { packages: {} });
const checkPackage = packageCheck(index, catalog);
const errors = [], warnings = [];
const take = (r) => { errors.push(...r.errors); warnings.push(...r.warnings); };

// 改动的范围
const POST_FILE = /^editorial\/posts\/([a-z0-9][a-z0-9-]*)\//;
const OFFICIAL = /^editorial\/(collections\/[^/]+\.json|layout\.json|state\.json|README(\.en)?\.md|posts\/_[^/]+\/.*)$/;
for (const file of changed) {
  if (POST_FILE.test(file)) continue;
  if (maintainer && OFFICIAL.test(file)) continue;
  errors.push(`${file}: ${maintainer ? 'not an editorial file' : 'outside your post. Pull requests from developers may only add or change files in editorial/posts/<id>/; collections and the layout are maintained by the market team (ask for a collection with an issue)'}`);
}

// PR 里所有合格的稿子(查同一个扩展同时上几篇、布局引用)。上线时间按目标分支的 state.json 算
const state = readState(join(root, 'editorial', 'state.json'));
const pdir = join(pr, 'editorial', 'posts');
const allPosts = new Map();
for (const id of postIds(pdir)) {
  const { post } = readPost(join(pdir, id), id, checkPackage);
  if (post) allPosts.set(id, post);
}
const now = new Date();
const windowOf = (p) => ({ id: p.id, ...postWindow(p, state.posts[p.id]?.firstSeen, now) });

// 改到的稿子
const posts = new Set(changed.map((f) => POST_FILE.exec(f)?.[1]).filter(Boolean));
for (const id of posts) {
  const dir = join(pr, 'editorial', 'posts', id);
  if (!existsSync(dir)) { warnings.push(`editorial/posts/${id}: removed`); continue; }
  // 符号链接、多余的文件、尺寸都在 readPost 里查
  const read = readPost(dir, id, checkPackage);
  take(read);
  if (read.post?.package) {
    const mine = windowOf(read.post);
    const near = [...allPosts.values()].filter((p) => p.package === read.post.package && p.id !== id).map(windowOf)
      .filter((w) => w.starts < mine.ends && mine.starts < w.ends);
    if (mostAtOnce([mine, ...near]) > PER_PACKAGE) errors.push(`editorial/posts/${id}: "${read.post.package}" would have more than ${PER_PACKAGE} posts live at once (${near.map((w) => w.id).join(', ')} overlap ${mine.starts} – ${mine.ends}); change "starts" / "ends"`);
  }
  if (!read.post || maintainer) continue;
  // 稿子写的是谁的包:PR 作者不是包仓库的所有者时请官方人工确认
  const owner = read.post.package && githubOwner(catalog.packages[read.post.package]?.links?.repository ?? '')?.toLowerCase();
  if (read.post.package && owner !== author) warnings.push(`editorial/posts/${id}: the PR author @${author || '?'} is not the owner of the package's repository (${owner ?? 'unknown'}); a maintainer should confirm the author may write about "${read.post.package}"`);
  if (existsSync(join(root, 'editorial', 'posts', id))) warnings.push(`editorial/posts/${id}: changes an existing post; a maintainer should confirm it is the same author`);
}

// 合集与布局整套重查一遍(布局引用稿子与合集,改稿子也可能让布局失效,比如兜底头图)。
// 这次没改合集或布局时,它们原有的问题只作提醒,不挡开发者的 PR。
{
  const own = changed.some((f) => /^editorial\/(collections\/|layout\.json)/.test(f));
  const report = own ? take : ({ errors: e, warnings: w }) => warnings.push(...e.map((x) => `${x} (already in the base branch or caused by this change)`), ...w);
  const collections = new Set();
  const cdir = join(pr, 'editorial', 'collections');
  for (const f of existsSync(cdir) ? readdirSync(cdir).filter((n) => n.endsWith('.json')) : []) {
    const read = readCollection(join(cdir, f), f.slice(0, -5), checkPackage);
    report(read);
    if (read.collection) collections.add(read.collection.id);
  }
  if (own || existsSync(join(pr, 'editorial', 'layout.json'))) report(readLayout(join(pr, 'editorial', 'layout.json'), { posts: new Set(allPosts.keys()), collections, tags: new Set(Object.keys(index.tags)) }));
}


// 结果:错误标在文件上;摘要列出全部
const fileOf = (msg) => /^([^:]+?)(?::|$)/.exec(msg)?.[1];
for (const e of errors) console.log(`::error file=${fileOf(e)}::${e.replace(/\n/g, ' ')}`);
for (const w of warnings) console.log(`::warning file=${fileOf(w)}::${w.replace(/\n/g, ' ')}`);
summary([
  errors.length ? '### ❌ Editorial check failed' : '### ✅ Editorial check passed',
  '',
  `Author: @${author || '?'} (${maintainer ? 'maintainer' : 'developer'}); ${changed.length} files changed, ${posts.size} posts checked.`,
  ...(errors.length ? ['', '**Errors** (fix these and push again):', '', ...errors.map((e) => `- ${e}`)] : []),
  ...(warnings.length ? ['', '**Notes** (do not block):', '', ...warnings.map((w) => `- ${w}`)] : []),
].join('\n'));
process.exit(errors.length ? 1 : 0);
