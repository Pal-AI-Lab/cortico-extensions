// 定期清理:下架满 CLEANUP_DAYS 天的稿子删掉整个目录,同时从 layout.json 的 heroes 与 editorial/state.json 里去掉。
// editorial-cleanup.yml 每月跑一次并直接提交;删掉的内容还在 git 历史里,要找回从历史里取。
// 用法:node scripts/editorial-cleanup.mjs [--now <ISO 时间>] [--dry-run]
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nowArg, root, summary } from './lib.mjs';
import { addDays, second, postIds, postWindow, readPost, readState, writeState } from './editorial.mjs';

export const CLEANUP_DAYS = 30;
const now = nowArg();
const dryRun = process.argv.includes('--dry-run');
const dir = join(root, 'editorial');
const postsDir = join(dir, 'posts');
const statePath = join(dir, 'state.json');
const layoutPath = join(dir, 'layout.json');
const state = readState(statePath);
const stamp = second(now);

const removed = [];
for (const id of postIds(postsDir)) {
  const { post } = readPost(join(postsDir, id), id, () => '');
  // 读不出的稿子不动,留给人看
  if (!post) continue;
  const { ends } = postWindow(post, state.posts[id]?.firstSeen, now);
  if (addDays(ends, CLEANUP_DAYS) > stamp) continue;
  removed.push(`\`${id}\` (ended ${ends})`);
  if (dryRun) continue;
  rmSync(join(postsDir, id), { recursive: true, force: true });
  delete state.posts[id];
}
if (!dryRun && removed.length) {
  writeState(statePath, state);
  if (existsSync(layoutPath)) {
    const layout = JSON.parse(readFileSync(layoutPath, 'utf8'));
    if (Array.isArray(layout.heroes)) {
      layout.heroes = layout.heroes.filter((id) => existsSync(join(postsDir, id)));
      writeFileSync(layoutPath, `${JSON.stringify(layout, null, 2)}\n`);
    }
  }
}
summary(removed.length ? ['### Cleaned up posts', '', ...removed.map((r) => `- ${r}`), ''].join('\n') : `No post ended more than ${CLEANUP_DAYS} days ago.`);
