// 定期清理:下架了的稿子删掉整个目录(客户端带着同 id 一份的 KEPT_POSTS 除外),同时从 layout.json 的 heroes、eyebrows、exempt 里去掉。仓库里不留过期的稿子,
// 只在 editorial/state.json 的 history 里留排期规则要算的几项(谁的、头图还是文章、上下架时间),下架满 SCHEDULE.windowDays
// 天的那几项也去掉。编辑授权(exempt)的、没在市场上出现过的(被排期规则拦下)不占额度,不记。editorial-cleanup.yml 每天跑一次并直接提交;
// 删掉的内容还在 git 历史里,要找回从历史里取。
// 用法:node scripts/editorial-cleanup.mjs [--now <ISO 时间>] [--dry-run]
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nowArg, root, summary } from './lib.mjs';
import { KEPT_POSTS, SCHEDULE, addDays, ownerOf, postIds, postWindow, readPost, readState, second, writeState } from './editorial.mjs';

const now = nowArg();
const dryRun = process.argv.includes('--dry-run');
const dir = join(root, 'editorial');
const postsDir = join(dir, 'posts');
const statePath = join(dir, 'state.json');
const layoutPath = join(dir, 'layout.json');
const state = readState(statePath);
const layout = existsSync(layoutPath) ? JSON.parse(readFileSync(layoutPath, 'utf8')) : {};
const heroes = new Set(Array.isArray(layout.heroes) ? layout.heroes : []);
const exempt = new Set(Array.isArray(layout.exempt) ? layout.exempt : []);
const stamp = second(now);

const removed = [];
for (const id of postIds(postsDir)) {
  const { post } = readPost(join(postsDir, id), id, () => '');
  // 读不出的稿子不动,留给人看
  if (!post) continue;
  const { starts, ends } = postWindow(post, state.posts[id]?.firstSeen, now);
  if (ends > stamp) continue;
  // 客户端带着同 id 一份的稿子(KEPT_POSTS)到期也留着，只是不上
  if (KEPT_POSTS.includes(id)) continue;
  removed.push(`\`${id}\` (ended ${ends})`);
  if (!exempt.has(id) && state.posts[id]?.shown) state.history.push({ id, owner: ownerOf(post), slot: heroes.has(id) ? 'hero' : 'article', starts, ends });
  if (dryRun) continue;
  rmSync(join(postsDir, id), { recursive: true, force: true });
  delete state.posts[id];
}
// 下架满 windowDays 天的不再影响排期
const before = state.history.length;
state.history = state.history.filter((h) => addDays(h.ends, SCHEDULE.windowDays) > stamp);
const forgotten = before - state.history.length;
if (!dryRun && (removed.length || forgotten)) {
  writeState(statePath, state);
  if (removed.length && existsSync(layoutPath)) {
    const left = (id) => existsSync(join(postsDir, id));
    if (Array.isArray(layout.heroes)) layout.heroes = layout.heroes.filter(left);
    if (Array.isArray(layout.exempt)) layout.exempt = layout.exempt.filter(left);
    if (layout.eyebrows && typeof layout.eyebrows === 'object') layout.eyebrows = Object.fromEntries(Object.entries(layout.eyebrows).filter(([id]) => left(id)));
    writeFileSync(layoutPath, `${JSON.stringify(layout, null, 2)}\n`);
  }
}
summary([
  removed.length ? ['### Cleaned up posts', '', ...removed.map((r) => `- ${r}`), ''].join('\n') : 'No post has ended.',
  forgotten ? `Dropped ${forgotten} history entries that ended more than ${SCHEDULE.windowDays} days ago.` : '',
].filter(Boolean).join('\n'));
