# [发现页预览工具](../preview.mjs)

[English](#english)

在合并前，用浏览器查看稿件、合集或整版发现页。HTML 内含 Coopanion 的市场组件、样式和媒体，可以离线打开，无需运行 Core。

## 从 PR 下载

在 PR 的 **Checks** 中打开 **Check editorial PR**，进入对应的 Actions 运行摘要，从 **Artifacts** 下载 `market-preview`。解压后打开 HTML。每次推送都会重新检查，产物保留 7 天。目标分支需已包含预览工具。

| 改动 | 打开的文件 | 重点检查 |
|---|---|---|
| 稿件或媒体 | `post-<id>.html` | 正文配图、卡片截断、头图裁切和视频。试排不受上线时间限制，也不代表入选头图 |
| 合集 | `collection-<id>.html` | 排序和可见扩展。尚未排入布局的合集以两行小条展示 |
| 布局 | `layout.html` | 按生成时间查看轮播、栏目顺序、底色和榜单。可直接跳到指定栏目 |

同时修改布局和合集时，在整页中预览合集。仅修改说明、模板或删除稿件不会生成单独的预览。

可切换明暗、内容宽度和 11 种界面语言。正文优先使用同语言稿件，繁体中文缺译时使用简体中文，其他语言缺译时使用英文。标题上方标明正文实际使用的语言。

预览使用目标分支的市场目录和构建时的排期。没有分期统计时，热门榜使用周下载量，上升榜不可用。预览不能安装扩展。头图顺序和推荐内容可能随每次打开而变化。

## 本地生成

准备 Node.js 22、[Coopanion 源码](https://github.com/Pal-AI-Lab/Coopanion/tree/ad8faa4c3ccbb086e4dc13cea7288bee4850d01c) 和该项目指定的 pnpm。含视频的稿件还需要 FFmpeg 的 `ffprobe`。

1. 将 Coopanion 检出到索引仓旁的 `../Coopanion`，或用环境变量 `COOPANION_SOURCE` 指向该源码目录。在该目录运行 `pnpm install --frozen-lockfile --ignore-scripts`。
2. 回到索引仓根目录，选择下列命令。将 `<id>` 替换为稿件目录名或合集文件名（去掉 `.json`）。
3. 打开命令输出的 `dist/preview/` 下的 HTML。修改稿件后重新运行并刷新。

```sh
node scripts/preview.mjs post-<id>
node scripts/preview.mjs collection-<id>
node scripts/preview.mjs layout
```

## English

Use the [preview tool](../preview.mjs) to review a post, collection or complete Discover page before merging. Each HTML file bundles the Coopanion storefront, styles and media. Open it offline without running Core.

### Download from a PR

From **Checks**, open **Check editorial PR** and follow the link to the Actions run summary. Download `market-preview` under **Artifacts**, extract it and open the HTML. Each push triggers a new check. Artifacts expire after seven days. The base branch must already contain the tool.

| Change | File | What to check |
|---|---|---|
| Post or media | `post-<id>.html` | Article images, card truncation, hero crop and video. Trial placement ignores scheduling and does not select the post for the carousel |
| Collection | `collection-<id>.html` | Order and visible extensions. Unlisted collections use two rows |
| Layout | `layout.html` | Carousel, shelf order, colors and charts at generation time. Jump directly to a shelf |

When a layout and collections change together, review the collections on the full page. Docs, templates and deleted posts do not generate individual previews.

Switch between light and dark modes, content widths and 11 interface languages. The label above the title identifies the article language. Missing Traditional Chinese articles fall back to Simplified Chinese. Other missing translations fall back to English.

The preview uses the base branch catalog and the schedule at build time. Without window statistics, weekly downloads determine the hot chart and rising ranks are unavailable. Installation is disabled. Hero order and recommendations may vary each time you open the file.

### Build locally

Use Node.js 22 and the pnpm version specified by [Coopanion](https://github.com/Pal-AI-Lab/Coopanion/tree/ad8faa4c3ccbb086e4dc13cea7288bee4850d01c). Video checks require FFmpeg’s `ffprobe`.

1. Check out that revision at `../Coopanion` beside the index repository or set `COOPANION_SOURCE` to its location. Run `pnpm install --frozen-lockfile --ignore-scripts` there.
2. From the index repository root run [one of the commands above](#本地生成). Replace `<id>` with the post directory name or collection filename without `.json`.
3. Open the printed path under `dist/preview/`. After edits rerun the command and refresh the page.
