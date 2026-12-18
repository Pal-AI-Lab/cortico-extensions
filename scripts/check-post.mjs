// 投稿前在本机自查一篇稿子,规则与 PR 检查相同。用法:node scripts/check-post.mjs editorial/posts/<id>
// 视频的编码、尺寸、时长要本机装了 ffprobe(随 ffmpeg 安装)才查得到。
import { basename, resolve } from 'node:path';
import { loadIndex, readJson } from './lib.mjs';
import { packageCheck, readPost } from './editorial.mjs';

const dir = resolve(process.argv[2] ?? '');
if (!process.argv[2]) { console.error('usage: node scripts/check-post.mjs editorial/posts/<id>'); process.exit(2); }
const { errors, warnings, post } = readPost(dir, basename(dir), packageCheck(loadIndex(), readJson('catalog.json', { packages: {} })));
for (const e of errors) console.log(`✗ ${e}`);
for (const w of warnings) console.log(`! ${w}`);
if (post) console.log(`✓ ${post.id}: ${Object.keys(post.text).join(', ')}${post.video ? ', with video' : ''}`);
process.exit(errors.length ? 1 : 0);
