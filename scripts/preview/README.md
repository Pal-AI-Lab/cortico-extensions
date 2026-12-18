# [发现页本地预览](../preview.mjs)

[English](#english)

开发者和编辑可以在投稿或发布前，直接预览工作区中尚未提交的改动。工具读取本地市场目录和编辑内容，用 Coopanion 的市场组件生成独立 HTML。无需启动 Core、推送分支或连接市场服务。

## 准备工作

1. 安装 Node.js 22，准备包含市场 v2 的 [Coopanion 源码](https://github.com/Pal-AI-Lab/Coopanion/tree/ad8faa4c3ccbb086e4dc13cea7288bee4850d01c)。将它放在索引仓旁的 `../Coopanion`，或设置环境变量 `COOPANION_SOURCE` 指向该源码目录。
2. 在 Coopanion 目录用项目指定的 pnpm 运行 `pnpm install --frozen-lockfile --ignore-scripts`。检查视频需要 FFmpeg 的 `ffprobe`。
3. 回到索引仓根目录运行下列命令。输入可以放在仓库外，路径有空格时用引号括起来。

## 开发者预览单篇稿件

按[投稿格式](../../editorial/README.md)准备一个以稿件 ID 命名的目录，包含 `post.json`、`zh.md`、`en.md`、`cover.webp` 和需要的配图、头像或视频。直接传目录或其中的 `post.json`。单篇试排不受上线时间限制。

```sh
node scripts/preview.mjs "../drafts/daily-tarot-launch"
```

## 编辑预览整版或单个合集

把本期使用的资源放在同一目录，以 `layout.json` 中的 ID 关联稿件和合集。只需准备本期用到的文件。扩展名称、图标、截图和统计取自本地索引仓。

```text
issue-one/
  layout.json
  collections/chat.json
  posts/daily-tarot-launch/
    post.json
    zh.md
    en.md
    cover.webp
    images/
```

```sh
node scripts/preview.mjs "../issue-one/layout.json"
node scripts/preview.mjs "../issue-one/collections/chat.json"
node scripts/preview.mjs "../issue-one" --at 2027-01-01T20:00+08:00
```

整版按当前时间筛选稿件，也可以用 `--at` 查看指定时刻的排期。单独预览未排入布局的合集时，使用两行小条。仓库内的内容也可用 `post-<id>`、`collection-<id>` 和 `layout` 简写。

用浏览器打开终端输出的文件。修改后重新运行并刷新页面。结果只写入 `dist/preview/`，无需提交。

支持明暗主题、不同宽度和 11 种界面语言。标题上方标明正文语言。缺少对应译稿时，繁体中文回退到简体中文，其他语言回退到英文。

预览使用本地源码版本、目录统计和生成时的排期。缺少分期统计时，热门榜使用周下载量，上升榜不可用。头图顺序可能随每次打开而变化。预览不能安装扩展。

## English

Review uncommitted posts, collections and layouts before submission or publication. The [local preview tool](../preview.mjs) bundles the Coopanion storefront and local catalog into standalone HTML. It requires no running Core, remote branch or market connection.

### Setup

1. Install Node.js 22 and check out [Coopanion with Market v2](https://github.com/Pal-AI-Lab/Coopanion/tree/ad8faa4c3ccbb086e4dc13cea7288bee4850d01c) at `../Coopanion` beside the index repository, or set `COOPANION_SOURCE` to its path.
2. In Coopanion, run `pnpm install --frozen-lockfile --ignore-scripts` with the project's pnpm version. Video checks require FFmpeg’s `ffprobe`.
3. Run the commands below from the index repository root. Inputs may live outside the checkout. Quote paths with spaces.

### Authors

Prepare a [submission folder](../../editorial/README.en.md) named after the post ID with `post.json`, `zh.md`, `en.md`, `cover.webp` and any required images, avatar or video. Pass the folder or its `post.json` to preview the article, card and hero regardless of schedule.

```sh
node scripts/preview.mjs "../drafts/daily-tarot-launch"
```

### Editors

Place `layout.json`, `collections/<id>.json` and `posts/<id>/` together under a folder such as `issue-one`. Use the IDs referenced in the layout. Package names, icons, screenshots and statistics come from the local index.

```sh
node scripts/preview.mjs "../issue-one/layout.json"
node scripts/preview.mjs "../issue-one/collections/chat.json"
node scripts/preview.mjs "../issue-one" --at 2027-01-01T20:00+08:00
```

The full preview uses the current time unless you specify `--at` with a time zone. Standalone collections use two rows if unlisted. For files in the index checkout, the shortcuts `post-<id>`, `collection-<id>` and `layout` are also available.

Open the printed HTML path in a browser. Rerun and refresh after edits. Output stays in `dist/preview/`.

Switch themes, widths and 11 interface languages. The label above the title identifies the article language. Missing Traditional Chinese articles fall back to Simplified Chinese. Other missing translations fall back to English.

Results reflect your local Coopanion revision, catalog and schedule at generation time. Without window statistics, weekly downloads determine the hot chart and rising ranks are unavailable. Hero order may vary. Installation is disabled.
