// 稿子下架前 REMIND_DAYS 天开一条 `[renew] <稿子 id>` issue,@ 投稿人:要续期就在 issue 里回复想延到什么时候,
// 编辑改 post.json 的 ends;不用续期直接关掉。sync.yml 在发布之后跑。
// 提醒过的记在 editorial/state.json(posts.<id>.reminded = 当时的下架时间),ends 改了之后到期前会再提醒一次。
// 投稿人是最早改动这个目录的提交所属 PR 的作者;找不到 PR 时用提交的作者。
// 用法:GITHUB_TOKEN=… node scripts/editorial-reminders.mjs [--now <ISO 时间>] [--dry-run](没有令牌时只打印)
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, nowArg, root, summary } from './lib.mjs';
import { second, postIds, postWindow, readPost, readState, writeState } from './editorial.mjs';

export const REMIND_DAYS = 7;
const token = process.env.GITHUB_TOKEN;
const dryRun = process.argv.includes('--dry-run') || !token;
const now = nowArg();
const api = `https://api.github.com/repos/${REPO.owner}/${REPO.name}`;
const statePath = join(root, 'editorial', 'state.json');
const postsDir = join(root, 'editorial', 'posts');
if (!existsSync(statePath)) process.exit(0);
const state = readState(statePath);

const lines = [];
for (const id of postIds(postsDir)) {
  // 包现在能不能用不影响提醒:包恢复后稿子还会回来
  const { post } = readPost(join(postsDir, id), id, () => '');
  const entry = state.posts[id];
  if (!post || !entry) continue;
  const { ends } = postWindow(post, entry.firstSeen, now);
  const left = Date.parse(ends) - now.getTime();
  if (left <= 0 || left > REMIND_DAYS * 864e5 || entry.reminded === ends) continue;
  // 一篇出错(网络断了)只跳过这一篇:前面已经开了的提醒照样记进 state,下次不会重开
  try { await remind(id, entry, ends); } catch (err) { lines.push(`- \`${id}\`: could not open the reminder (${err.message.split('\n')[0]})`); }
}
if (!dryRun) writeState(statePath, state);
if (lines.length) summary(['### Expiry reminders', '', ...lines, ''].join('\n'));
else console.log(`no post ends within ${REMIND_DAYS} days (${second(now)})`);

async function remind(id, entry, ends) {
  const login = dryRun ? undefined : await authorOf(id);
  const body = [
    `${login ? `@${login} ` : ''}稿子 \`${id}\` 将在 **${ends.replace('T', ' ').replace('Z', ' UTC')}** 下架。`,
    '',
    '- 要续期:在这里回复想延到什么时候(例如 `2027-03-01T00:00+08:00`)和理由,编辑会改 `post.json` 的 `ends`。',
    '- 不用续期:直接关掉这个 issue。下架 30 天后稿子目录会被定期清理。',
    '',
    '---',
    '',
    `${login ? `@${login} ` : ''}The post \`${id}\` comes down at **${ends.replace('T', ' ').replace('Z', ' UTC')}**.`,
    '',
    '- To extend it: reply here with the new end time (for example `2027-03-01T00:00Z`) and why; an editor updates `ends` in `post.json`.',
    '- No need to extend: just close this issue. Posts are cleaned up 30 days after they come down.',
  ].join('\n');
  if (!dryRun) {
    const res = await fetch(`${api}/issues`, { method: 'POST', headers: headers(), body: JSON.stringify({ title: `[renew] ${id}`, body, labels: ['renew'] }) });
    if (!res.ok) throw new Error(String(res.status));
    lines.push(`- \`${id}\`: reminded ${login ? `@${login}` : '(author unknown)'}, ends ${ends}`);
  } else lines.push(`- \`${id}\`: would remind, ends ${ends}`);
  entry.reminded = ends;
}

function headers() {
  return { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'cortico-extensions' };
}

/** 最早改动 editorial/posts/<id>/ 的提交所属 PR 的作者。 */
async function authorOf(id) {
  try {
    const res = await fetch(`${api}/commits?path=${encodeURIComponent(`editorial/posts/${id}`)}&per_page=100`, { headers: headers() });
    const commits = res.ok ? await res.json() : [];
    const first = commits.at(-1);
    if (!first) return undefined;
    const pulls = await fetch(`${api}/commits/${first.sha}/pulls`, { headers: headers() });
    const pr = pulls.ok ? (await pulls.json())[0] : undefined;
    return pr?.user?.login ?? first.author?.login;
  } catch { return undefined; }
}
