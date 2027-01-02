// 编辑内容 PR 的检查(editorial-check.yml)。脚本与市场数据来自目标分支,PR 的内容只当数据读,不执行 PR 里的代码。
//
//   node <目标分支>/scripts/check-editorial.mjs --pr <PR 检出目录> --changed <改动文件列表>
//
// 环境变量:AUTHOR_ASSOCIATION(OWNER / MEMBER / COLLABORATOR 算官方)、PR_AUTHOR(PR 作者的 GitHub 账号)。
// 开发者只能改 editorial/posts/<id>/ 下的文件;官方还能改货架与布局。改到的稿子、货架与布局逐条校验,排期规则整套算一遍,
// 错误写成 PR 文件上的标注并让检查失败;提醒只写进摘要。
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { categoryIds, githubOwner, loadIndex, readJson, root, summary } from './lib.mjs';
import { ownerOf, packageCheck, postIds, postWindow, readLayout, readPost, readShelves, readState, removedHistory, schedule, second } from './editorial.mjs';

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
const OFFICIAL = /^editorial\/(shelves\/[^/]+\.json|layout\.json|state\.json|README(\.en)?\.md|posts\/_[^/]+\/.*)$/;
for (const file of changed) {
  if (POST_FILE.test(file)) continue;
  // 官方的 PR 可以同时改脚本、文档这些不在 editorial/ 下的文件(比如改编辑规则连带改说明);只查 editorial/ 下的是不是认得的文件
  if (maintainer && (!file.startsWith('editorial/') || OFFICIAL.test(file))) continue;
  errors.push(`${file}: ${maintainer ? 'not an editorial file' : 'outside your post. Pull requests from developers may only add or change files in editorial/posts/<id>/; shelves and the layout are maintained by the market team (ask for a shelf with an issue)'}`);
}

// PR 里所有合格的稿子(查排期、布局引用)。上线时间按目标分支的 state.json 算
const state = readState(join(root, 'editorial', 'state.json'));
const pdir = join(pr, 'editorial', 'posts');
const allPosts = new Map();
for (const id of postIds(pdir)) {
  const { post } = readPost(join(pdir, id), id, checkPackage);
  if (post) allPosts.set(id, post);
}
const now = new Date();
/** 一份布局里的头图与编辑授权(exempt);读不出时都当没有,布局本身的问题下面另报。 */
const layoutSets = (file) => {
  let raw = {};
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch { /* 下面会报 */ }
  return { heroes: new Set(Array.isArray(raw.heroes) ? raw.heroes : []), exempt: new Set(Array.isArray(raw.exempt) ? raw.exempt : []) };
};
const prLayout = layoutSets(join(pr, 'editorial', 'layout.json'));

// 改到的稿子
const posts = new Set(changed.map((f) => POST_FILE.exec(f)?.[1]).filter(Boolean));
for (const id of posts) {
  const dir = join(pr, 'editorial', 'posts', id);
  if (!existsSync(dir)) { warnings.push(`editorial/posts/${id}: removed`); continue; }
  // 符号链接、多余的文件、尺寸都在 readPost 里查
  const read = readPost(dir, id, checkPackage);
  take(read);
  if (!read.post || maintainer) continue;
  // 稿子写的是谁的包:PR 作者不是包仓库的所有者时请官方人工确认
  const owner = read.post.package && githubOwner(catalog.packages[read.post.package]?.links?.repository ?? '')?.toLowerCase();
  if (read.post.package && owner !== author) warnings.push(`editorial/posts/${id}: the PR author @${author || '?'} is not the owner of the package's repository (${owner ?? 'unknown'}); a maintainer should confirm the author may write about "${read.post.package}"`);
  if (existsSync(join(root, 'editorial', 'posts', id))) warnings.push(`editorial/posts/${id}: changes an existing post; a maintainer should confirm it is the same author`);
  // 编辑授权的稿子不受排期规则限制,作者改了时间也不会被拦
  if (prLayout.exempt.has(id)) warnings.push(`editorial/posts/${id}: is exempt from the scheduling rules (layout.json "exempt"); a maintainer should confirm the dates`);
}

// 排期规则(editorial.mjs 的 schedule):头图与文章分开算,目标分支的 history 也算。PR 前后各算一遍,只拦这次新冒出来的:
// 犯规的是改到的稿子就标在它上面;原有的稿子因为这次的改动不能上了(先开始的先占,新稿子可能把它挤掉),标在同一个名下
// 改到的稿子上,没有就标在布局上;原来就犯规的只提醒。
{
  // 这次删掉(或改名)的、出现过的稿子和已经清理掉的一样按 history 算,删稿不能绕过冷却与额度
  const entries = (dir, all, { heroes, exempt }) => [
    ...[...state.history, ...removedHistory(state, (id) => existsSync(join(dir, 'editorial', 'posts', id)), second(now))].map((h) => ({ ...h, past: true })),
    ...[...all.values()].filter((p) => !exempt.has(p.id)).map((p) => ({ id: p.id, owner: ownerOf(p), slot: heroes.has(p.id) ? 'hero' : 'article', ...postWindow(p, state.posts[p.id]?.firstSeen, now) })),
  ];
  const basePosts = new Map();
  for (const id of postIds(join(root, 'editorial', 'posts'))) {
    const { post } = readPost(join(root, 'editorial', 'posts', id), id, checkPackage);
    if (post) basePosts.set(id, post);
  }
  const before = schedule(entries(root, basePosts, layoutSets(join(root, 'editorial', 'layout.json'))));
  const after = schedule(entries(pr, allPosts, prLayout));
  const layoutChanged = changed.includes('editorial/layout.json');
  for (const [id, why] of after) {
    const msg = `editorial/posts/${id}: ${why}; change "starts" / "ends"`;
    if (posts.has(id)) { errors.push(msg); continue; }
    if (before.has(id)) { warnings.push(`${msg} (already in the base branch)`); continue; }
    const owner = ownerOf(allPosts.get(id));
    const culprits = [...posts].filter((c) => allPosts.has(c) && ownerOf(allPosts.get(c)) === owner);
    for (const c of culprits) errors.push(`editorial/posts/${c}: keeps the existing post "${id}" off the market (${why}); change "starts" / "ends" so they don't clash`);
    if (!culprits.length) (layoutChanged ? errors : warnings).push(`${layoutChanged ? 'editorial/layout.json: ' : ''}${msg}`);
  }
}

// 货架与布局整套重查一遍(布局引用稿子与货架,改稿子也可能让布局失效)。
// 这次没改货架或布局时,它们原有的问题只作提醒,不挡开发者的 PR。
{
  const own = changed.some((f) => /^editorial\/(shelves\/|layout\.json)/.test(f));
  const report = own ? take : ({ errors: e, warnings: w }) => warnings.push(...e.map((x) => `${x} (already in the base branch or caused by this change)`), ...w);
  const categories = categoryIds(index);
  const shelves = readShelves(join(pr, 'editorial', 'shelves'), { checkPackage, tags: new Set(Object.keys(index.tags)), categories });
  report(shelves);
  if (own || existsSync(join(pr, 'editorial', 'layout.json'))) report(readLayout(join(pr, 'editorial', 'layout.json'), { posts: new Set(allPosts.keys()), shelves: shelves.shelves, categories }));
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
