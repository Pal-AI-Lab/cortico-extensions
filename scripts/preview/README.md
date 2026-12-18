# [发现页本地预览](../preview.mjs)

[English](#english)

开发者和编辑可以在投稿或发布前，直接预览工作区中尚未提交的改动。工具读取本地市场目录和编辑内容，用 Coopanion 的市场组件生成独立 HTML。无需启动 Core、推送分支或连接市场服务。

## 准备工作

1. 安装 Node.js 22，准备包含市场 v2 的 [Coopanion 源码](https://github.com/Pal-AI-Lab/Coopanion/tree/ad8faa4c3ccbb086e4dc13cea7288bee4850d01c)。将它放在索引仓旁的 `../Coopanion`，或设置环境变量 `COOPANION_SOURCE` 指向该源码目录。
2. 在 Coopanion 目录用项目指定的 pnpm 运行 `pnpm install --frozen-lockfile --ignore-scripts`。检查视频需要 FFmpeg 的 `ffprobe`。
3. 回到索引仓根目录，按下表选择命令。将 `<id>` 替换为稿件目录名或合集文件名（去掉 `.json`）。

| 预览 | 命令 | 检查内容 |
|---|---|---|
| 稿件 | `node scripts/preview.mjs post-<id>` | 正文配图、卡片截断、头图裁切和视频。试排不受上线时间限制 |
| 合集 | `node scripts/preview.mjs collection-<id>` | 排序和可见扩展。未排入布局的合集用两行小条展示 |
| 发现页 | `node scripts/preview.mjs layout` | 生成时的轮播、栏目顺序、底色和榜单。可直接跳到指定栏目 |

例如，预览 `editorial/posts/daily-tarot-launch/` 下的稿件，在本地运行以下命令。

```sh
node scripts/preview.mjs post-daily-tarot-launch
```

用浏览器打开终端输出的文件。修改后重新运行并刷新页面。结果只写入 `dist/preview/`，无需提交。

支持明暗主题、不同宽度和 11 种界面语言。标题上方标明正文语言。缺少对应译稿时，繁体中文回退到简体中文，其他语言回退到英文。

预览使用本地源码版本、目录统计和生成时的排期。缺少分期统计时，热门榜使用周下载量，上升榜不可用。头图顺序可能随每次打开而变化。预览不能安装扩展。

## English

Review uncommitted posts, collections and layouts before submission or publication. The [local preview tool](../preview.mjs) bundles the Coopanion storefront and local catalog into standalone HTML. It requires no running Core, remote branch or market connection.

### Setup

1. Install Node.js 22 and check out [Coopanion with Market v2](https://github.com/Pal-AI-Lab/Coopanion/tree/ad8faa4c3ccbb086e4dc13cea7288bee4850d01c) at `../Coopanion` beside the index repository, or set `COOPANION_SOURCE` to its path.
2. In Coopanion, run `pnpm install --frozen-lockfile --ignore-scripts` with the project's pnpm version. Video checks require FFmpeg’s `ffprobe`.
3. From the index repository root, choose a command below. Replace `<id>` with the post directory name or collection filename without `.json`.

| Preview | Command | What to check |
|---|---|---|
| Post | `node scripts/preview.mjs post-<id>` | Article images, card truncation, hero crop and video. Trial placement ignores scheduling |
| Collection | `node scripts/preview.mjs collection-<id>` | Order and visible extensions. Unlisted collections use two rows |
| Discover | `node scripts/preview.mjs layout` | Carousel, shelf order, colors and charts. Jump directly to a shelf |

For example, run `node scripts/preview.mjs post-daily-tarot-launch` for a draft in `editorial/posts/daily-tarot-launch/`. Open the printed path in a browser. Rerun and refresh after edits. Output stays in `dist/preview/` and should stay out of commits.

Switch themes, widths and 11 interface languages. The label above the title identifies the article language. Missing Traditional Chinese articles fall back to Simplified Chinese. Other missing translations fall back to English.

Results reflect your local Coopanion revision, catalog and schedule at generation time. Without window statistics, weekly downloads determine the hot chart and rising ranks are unavailable. Hero order may vary. Installation is disabled.
