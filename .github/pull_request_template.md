<!--
给市场投稿(文章 / 头图)请按 editorial/README.md 准备,一个 PR 只放一篇稿子。
Submitting a post (article / hero) for the market: follow editorial/README.en.md, one post per pull request.
别的改动(合集、货架顺序、脚本)由官方维护;想把包加进合集请开 issue,选「加入合集」。
Collections, shelf order and scripts are maintained by the market team; to join a collection, open an issue ("Join a collection").
-->

### 稿子 / Post

- 目录 / Directory: `editorial/posts/<id>/`
- 包,或不挂包时的作者 / Package, or the author for a post without one:
- 上线与下架时间(不写就是合并时起 30 天)/ Starts and ends (default: from the merge, for 30 days):
- 想不想上头图 / Hoping for the hero carousel: 是 / 否 · yes / no

### 自查 / Checklist

- [ ] 只改了自己的稿子目录 / Only files in my post's directory
- [ ] 我是这个包的作者或得到了作者同意(不挂包的稿子写自己的名字)/ I am the package's author or have their permission (or the post names me as its author)
- [ ] `zh.md` 与 `en.md` 都写了 / Both `zh.md` and `en.md` are written
- [ ] 图片、视频是我有权使用的成品,符合规格,没有用模板里的示例图 / Images and video are mine to use, finished, within the limits, and not the template's examples
- [ ] 读过[审稿标准](https://github.com/Pal-AI-Lab/cortico-extensions/blob/main/editorial/README.md#审稿标准):没有价格、站外引流、广告、拉踩和引战 / Read the [review standards](https://github.com/Pal-AI-Lab/cortico-extensions/blob/main/editorial/README.en.md#review-standards): no prices, off-site pulls, ads, put-downs or flame-bait
- [ ] 文中的外部链接都是 https,列在下面,合并前由编辑逐条审批 / External links are https and listed below; an editor approves each one before merging
- [ ] 本地跑过 `node scripts/check-post.mjs editorial/posts/<id>` / Ran the local check

### 外部链接 / External links

<!-- 一行一条;没有就写「无」/ One per line, or "none" -->
