# Cortico 扩展市场升级:设计

状态:v1(main 上的 `catalog.json`、`index.json` 等)是已发布的控制台在读的数据。v2(GitHub Pages,见「v2 数据分发」)和发现页的编辑内容在本仓库 `feat/v2-layout`、Cortico 与 Coopanion 的 `feat/market-data-v2` 分支上,还没发布。

- GitHub 仓库名定为 `Pal-AI-Lab/cortico-extensions`(本地目录仍叫 cortico-extension-index)。
- 全部改动攒到 Cortico 0.2.0 一起发,world / provider / bot 三类契约版本各加一,硬切(见「0.2.0 发版」)。

## 目标与约束

- 控制台扩展市场加上:标签分类、认证 / 官方 / 新品徽标、拉黑、提示与警示标注、喜欢 / 不喜欢与评论。
- 扩展照旧发布在 npm、从 npm 安装。
- 不自建服务。市场数据放 GitHub,假定下游开发者连得上 GitHub。
- 市场新增的文字只做中文和英文;控制台其他界面语言下显示英文。
- **语言标准**:给 agent 看的只写英文;用户看到的写中英两份。
  - 只写英文:`TAGS.md`、标签的 `when`、`check:extension` 的输出(现有输出是中文,随 0.2.0 一起改)、模板的 `AGENTS.md` / `CLAUDE.md`。
  - 中英两份:控制台市场的界面文字、标签名与悬停说明(`label` / `hint`)、官方 `note`、拉黑原因、服务端给控制台的错误(428、409 等)、Action 在 issue 与讨论帖里的回帖、索引仓 README、0.2.0 迁移说明。
  - 作者写的内容照作者写的显示:简介、更新日志、评论。简介可用 `locales` 给第二种语言;自描述里给人看的 `summary` 与事件 `description` 可以写字符串或 `{ "zh": "...", "en": "..." }`,服务端按界面语言取。
  - 本文档是给维护者的内部设计,只写中文。
- GitHub 连不上时,市场退回纯 npm(搜索结果 + 下载量),安装不受影响。

## 组成

| 部分 | 位置 | 谁写 | 内容 |
|---|---|---|---|
| 扩展包 | npm | 作者 | 代码、package.json(含 `cortico` 块)、README |
| `index.json` | 本仓库 | 官方,走 PR | 标签词表、类别、官方账号与名字、认证、新品天数、拉黑、对单个包的覆盖 |
| `catalog.json` | 本仓库 | Action 定时生成 | 列表要用的字段:每个包的汇总信息、作者声明的标签、粘住名单、下载量、讨论帖统计、能力摘要、写了更新说明的版本号 |
| `packages/` | 本仓库 | Action 定时生成 | 每个包一个文件:完整自描述与按版本切好的更新日志,打开详情时才取 |
| `assets/` | 本仓库 | Action 定时生成 | 从 npm 包里解压出的图标和截图 |
| `comments/` | 本仓库 | Action 定时生成 | 每个包讨论帖的评论快照,没登录 GitHub 的控制台读它 |
| `TAGS.md` | 本仓库 | `scripts/render-tags.mjs` 按 `index.json` 生成 | 给作者和 coding agent 看的标签说明 |
| Discussions | 本仓库 | 用户 | 每个包一帖:回复是评论,首楼 reaction 是喜欢 / 不喜欢 |
| Issues | 本仓库 | 任何人 | 扩展申请:标签、认证、取代、拉黑申诉、举报、新增标签、加入合集、稿子续期、其他、同步 |
| GitHub App「Cortico 扩展市场」 | GitHub | 官方建 | 只有 Discussions 读写权限,只装在本仓库;控制台用它代用户投票、读写评论;安装 ID 与 Client ID 存为仓库变量 `APP_INSTALLATION_ID` / `APP_CLIENT_ID`,私钥存为 Actions secret `APP_PRIVATE_KEY`(Action 用安装令牌开帖) |
| Action | 本仓库 `.github/workflows/` | 官方 | `sync.yml` 定时与 `[sync]` issue 触发扫 npm、开帖、写快照并提交;`triage.yml` 处理扩展申请,见「Action」 |
| 控制台 | Cortico | | 服务端读索引并合进搜索结果;页面见「控制台」 |

控制台读 `raw.githubusercontent.com` 上的 `index.json` 与 `catalog.json`,不调 GitHub API(匿名每 IP 每小时 60 次)。raw 文件有 5 分钟 CDN 缓存。新版控制台改读 GitHub Pages 上的 v2 数据,见「v2 数据分发」。

- **格式版本**:`index.json`、`catalog.json` 与 `packages/` 里的文件都带 `"schema": 1`。控制台只认自己知道的版本,不认识的当作索引读不到,退回纯 npm。格式不兼容地改时换路径(`v2/catalog.json`),旧路径留着给已发出的控制台。
- **文件名**:包名直接当文件名,作用域包的 `/` 换成 `__`(`@scope/name` → `@scope__name.json`),`packages/`、`comments/`、`assets/` 同一规则。非作用域包名不能以 `@` 开头,所以只有 `@` 开头的文件名要换回 `/`,不会撞。
- **只用 npm 包名**:`index.json`、`catalog.json`、讨论帖标题都按 npm 包名。内建 World 在控制台里的内部名(`builtin:world:<id>`)对应 npm 包 `cortico-world-<id>`,由控制台换算,索引里不出现内部名。

## 文件格式(`schema: 1`)

Action 生成的文件不手改。地址都相对本仓库根目录,控制台拼上 raw 地址取。字段缺席表示没有,不写 `null`。

**`catalog.json`**:

```jsonc
{
  "schema": 1,
  "sticky": { "cortico-world-xxx": ["unsafe"] },       // 粘住名单
  "packages": {
    "cortico-world-xxx": {
      "kind": "world", "version": "0.2.0",
      "displayName": "…", "description": "…",
      "locales": { "en": { "displayName": "…", "description": "…" } },
      "author": "…", "maintainers": ["npm 账号"], "license": "MIT", "keywords": ["…"],
      "links": { "npm": "…", "repository": "…", "homepage": "…", "bugs": "…" },
      "os": ["win32"],
      "created": "首次发布时间", "published": "当前版本发布时间", "versionCount": 3,
      "deprecated": "当前版本在 npm 上的弃用说明",
      "official": true, "isNew": false,
      "declaredTags": ["作者当前版本 cortico.tags 里词表内的"],
      "tags": ["合并后的,按词表顺序"],
      "icon": "assets/cortico-world-xxx/icon.png",
      "screenshots": ["assets/cortico-world-xxx/screenshot-1.png"],
      "downloads": { "total": 0, "month": 0, "week": 0 },
      "summary": { "tools": 5, "events": 3, "toolTokens": 820, "envPromptTokens": 540 },  // 能力摘要,见「扩展自描述」
      "changelog": { "versions": ["0.2.0"], "url": "…" },
      "discussion": { "number": 12, "url": "…", "up": 3, "down": 0, "comments": 4 }
    }
  }
}
```

- `summary`:World 是 `{ tools, events, toolTokens, envPromptTokens }`:工具与事件个数,全部声明工具的定义按 OpenAI function 格式整段估算的 token 数,环境提示词模板原文估算的 token 数(变量未代入);估算与 Cortico 的 `estimateTokens` 相同,中日文每字 0.6、其他字符 0.3;每次扫描按 `packages/` 里存的自描述重算;供应商是 `{ protocols, auth, input, local }`;Bot 是 `{ worlds, memory }`(World 个数与 Memory 名)。
- `downloads.total` 现在是近一年(npm 批量接口最多一年),包都不到一年,等于累计。
- `discussion.comments` 是顶层评论加回复的条数,被隐藏的不算;`up` / `down` 已去掉两种都点的账号。
- `catalog.json` 包括被拉黑的包,由控制台按 `index.json` 过滤;被拉黑的包不开讨论帖、不带新品。

**`packages/<包名>.json`**:`{ schema, name, version, describe?, changelog? }`。`describe` 是包里自描述文件的原样内容;`changelog` 是 `{ "0.2.0": "这一版的说明" }`。版本没变就不重新解包。

**`comments/<包名>.json`**:`{ schema, name, discussion, total, comments }`,`discussion` 是讨论帖的完整地址,`comments` 与 `GET /api/extensions/comments` 回应里的同形(新的在前,`replies` 旧的在前),一次写全部,控制台自己分页。没有评论的包没有文件,读不到就当没有评论。

**`assets/<包名>/`**:`icon.<png|webp|svg>`(最大 512KB)、`screenshot-<n>.<png|webp|jpg>`(每张最大 2MB,最多 8 张)。路径来自 `cortico.icon` 与 `cortico.screenshots`,只认包内相对路径。

## v2 数据分发(`schema: 2`)

v1 的控制台每次打开市场都从 raw 读整份 `catalog.json`(≈260 KB gzip)再加 `index.json`,其中大半是列表用不到的多语言文字、更新日志与链接;媒体是包里的原图。v2 把数据切成「首屏一次读齐」与「打开才读」两类,走 GitHub Pages;其中的 JSON 在索引仓 `market-data` 分支上另有一份,给连不上 Pages 的机器经 contents API 读。不用 npm 分发数据。

**生成与部署**:`sync.yml` 扫完后跑 `scripts/publish.mjs`,按 `catalog.json`、`packages/`、`comments/`、`assets/`、`index.json` 与 `editorial/` 生成 `dist/site/v2/`,整站作为 Pages 产物部署;部署之后把 `v2/` 里媒体以外的文件推到 `market-data` 分支,路径与站点相同,分支上只有一个没有历史的提交,代与统计都没变时不推。main 上只留源数据;`dist/` 与转码缓存 `.media-cache/` 不提交。过渡期 v1 的 `catalog.json` 等照旧提交到 main,给已发出的控制台。

```
v2/pointer.json                     { schema, generation, stats, generated }   唯一会变内容的地址
v2/g/<代>/list.json                 列表:卡片、筛选与排名要的字段,不分语言(不含下载量与评分)
v2/g/<代>/rules.json                index.json 里客户端要的部分 + 粘住名单
v2/g/<代>/feed.json                 发现页的编辑内容(多语言)
v2/g/<代>/text.zh.json, text.en.json   按作者语言取好的显示名与简介
v2/d/<文件名>.<哈希12>.json          详情:多语言文字、链接、版本数、自描述、更新日志、更新日志地址
v2/c/<文件名>.<哈希12>.json          评论快照
v2/s/stats.<哈希12>.json            统计:统计窗口,每个包的下载量、评分与评论快照的哈希
v2/a/<哈希16>.<扩展名>               媒体
```

- **代**:`<代>` 是首屏五个文件内容的 SHA-256 前 12 位;内容不变就是同一代,`pointer.json` 只换 `generated`。`d/`、`c/`、`s/` 的哈希是文件内容 SHA-256 的前 12 位,`a/` 是前 16 位,永不改写,客户端可以永久缓存,也拿它核对下到的内容。`list.json` 里每个包带 `detail` 哈希,换代时只有变了的包要重读。
- **统计不算进代**:下载量每天变、评分与评论随时变,放在一起的话几乎每次同步都换代,打开市场就要重下整套首屏(gzip 约 180 KB)。所以它们单独放进 `s/stats.<哈希>.json`(gzip 约 15 KB),由 `pointer.json` 的 `stats` 指过去;只有统计变时客户端只重下这一个文件。评论快照的哈希也在这里。
- **控制台读法**:Core 读 `pointer.json`(内存里 5 分钟内不重读,超时 8 秒;带时间参数,不吃 Pages 前面 10 分钟的 CDN 缓存),代与统计都没变就沿用;只有统计变了只读统计文件;代变了并行读 `list`、`rules`、`feed`、统计与当前界面语言那份显示名(另一种语言切过去时再补),写进扩展目录的 `market/generation.json`。Pages 每次部署替换整站,旧一代的文件随即没了:读首屏文件或详情、评论快照遇 404 时重读一次指针再找。JSON 在 Pages 上读不成时改经 contents API 读 `market-data` 分支;两处都读不成时用手上的一代并在 `index.stale` 说明原因。手上的一代来自内存、`market/generation.json` 或应用安装包里带的那份(打包时现取),后两者取 `generated` 晚的;有手上的一代时最多等新数据 3 秒。一代都没有时退回 npm 搜索(没有标签与徽标)。详情、评论快照与媒体存在 `market/files/` 下,媒体经 `GET /api/extensions/market-file?path=a/…` 给页面,带 `immutable` 缓存头。`market.json` 的 `indexBase` 可把整个源换成镜像(站点根,下面是 `v2/`)。
- **本机缓存**:下到的文件先核对内容哈希,对不上(镜像回了错误页、被截断)不存;写时先写临时文件再改名,进程中途被关也不会留下半个文件,缓存里读不出的 JSON 当作没有、重新下载。`market/files/` 里 30 天没用过的文件自动删(用到时刷新修改时间,读到新数据后清,一天最多一次),删掉的下次用到再下。
- **下架与拉黑**:被拉黑的包与发布者不进 `list.json`;`rules.json` 仍带拉黑名单,控制台给已装的包标原因、安装前提醒;按发布者拉黑的包由 Action 换成包名一并列进 `blocked.packages`(客户端拿不到不在列表里的包的维护者)。npm 的 staged publishing 占位版本(带 `stub` 字段的 `0.0.0-stage` 之类)在扫描时滤掉。
- **榜单口径**:统计文件的 `window` 是最近 14 天与再往前 14 天(UTC,含两端,截到昨天);每个包的 `downloads` 带 `total`(近一年)、`month`、`week`、`recent`、`previous`,排名由控制台按这两段算。`scan.mjs` 用 npm 的 `/downloads/range/` 一年日数据一次算齐,批量请求每 100 个一组,作用域包逐个请求并间隔 500 ms;某组失败时沿用上次的值。
- **风险**:`POST /api/extensions/check` 回应带 `risk { warnings[{id,label,hint}], note?, blocked? }`,在列表里的包用 Action 合好的标签,没扫到的按粘住名单与官方覆盖算;页面按它弹确认,手动按名字安装也一样。
- **体积**(463 个包,2026-12-18):首屏 `list` 226 KB / `rules` 80 KB / `feed` 24 KB / `text.zh` 180 KB,gzip 后合计约 165 KB,加统计 82 KB(gzip 15 KB);详情 9.1 MB、评论快照 0.9 MB,按需读;媒体 356 个文件 9.7 MB(原图 55 MB);整站 20.5 MB,远低于 Pages 的 1 GB 上限。

**包的图标与截图**:Action 从 npm 包里解出,发布时转成 WebP(图标 128 px 以内,截图 1600×1000 以内,q80),转好的按源文件哈希缓存在 `.media-cache/`。SVG 原样发布。

**底色**:首屏的五个 JSON 只有文字,图片和视频是 `a/` 下单独的文件,出现在页面上才下载;图片下载完之前先垫一个底色。发布时给每张 WebP 算颜色(缩成 16×16,带透明的先垫中灰),按图片哈希缓存在 `.media-cache/colors.json`,只算新图(冷启动全站约 25 秒,之后 3 秒):

- list.json 的包:`screenshotColors`(整张平均色,与 `screenshots` 一一对应,空串是没有)。
- feed.json 的稿子:`coverColors` 是封面 2×2 四块的平均色(左上、右上、左下、右下),头图和它的背景光晕、视频没出来前都用它;配图块带 `color`。
- 颜色写成 `#rrggbb`。SVG 与视频不给颜色(视频用封面的)。
- 头像(扩展图标、作者头像)不垫颜色:没加载出来时那一块什么都不画(没有底和阴影),只占位、能点。SVG 头像(没有图标时的 Cortico 标志、SVG 图标)在市场页上等第一张位图或视频到了再淡入,最多等 1.5 秒。头像不能拖出去。
- 客户端:底色写在图片框的 `--sf-ph-color` / `--sf-ph` 上,高动态时微光叠在上面。第一张头图的封面立即、优先下载(`fetchpriority="high"`),其余图片进视野再取。

**编辑内容**(`editorial/`,写法与规格见 [editorial/README.md](editorial/README.md)):

| 位置 | 谁维护 | 内容 |
|---|---|---|
| `posts/<id>/` | 开发者走 PR,官方审核 | 一篇稿子:`post.json`(挂的包或不挂包时的作者、`story` / `event`、可选的上线与下架时间)、`<语言>.md`(front matter 写标题与介绍,正文是 Markdown,可带审过的 https 链接)、`cover.webp`、可选 `video.webm` 与 `images/*.webp`,不挂包的再放 `avatar.webp` |
| `shelves/<id>.json` | 官方;开发者用「加入合集」issue 申请进合集 | 一个货架:类型、样式与内容(合集的包、筛选条件、榜单),定义一次,各页按 id 引用 |
| `layout.json` | 官方 | `heroes`:放进头图轮播的稿子,不分先后(轮播固定在发现页最上面,客户端每次随机排、最多 10 张);`eyebrows`:稿子 → 眉题类型;`exempt`:不受排期规则限制的稿子;`pages`:各页从上到下的货架 id(`discover` 与 `category:<类别 id>`) |
| `state.json` | Action | 每篇稿子第一次被同步看到的时间(没写 `starts` 的从这时算)、在市场上出现过没有(`shown`)、续期提醒发过没有;`history` 是删掉的(清理删的,或 PR 删掉、改名的)、出现过的稿子留给排期规则算的几项 |

- **只收成品**:仓库不转码稿子的媒体,规格不合的不收,也不拿包的截图补图。封面正好 1920×1080、250 KB 以内;视频 AV1 / WebM、无音轨、1280×720 以内、8 秒、30 fps、2 MB 以内;配图 1760×1120 以内、每张 250 KB、最多 12 张;作者头像正好 128×128、16 KB 以内;整篇是各项之和。规格写在 `scripts/editorial.mjs` 的 `POST_LIMITS`,依据(客户端最大显示尺寸 × 屏幕倍率,实测 WebP 每像素位数的 95 分位)见 editorial/README.md。
- **校验**:`scripts/editorial.mjs` 同时给发布与 PR 检查用。发布时不合格的稿子或货架只跳过那一条,写进运行摘要,不挡整站;PR 检查(`editorial-check.yml`)在合并前跑同样的校验,开发者的 PR 只能改 `editorial/posts/<id>/`,错误标在文件上。检查脚本与市场数据取目标分支上的,PR 的内容只当数据读。开发者本地用 `node scripts/check-post.mjs editorial/posts/<id>` 自查。
- **货架**:每个货架一个文件,定义一次(样式与内容一起),发现页与各类别页都按 id 引用,同一个货架可以放进好几页。按内容来源分三种。供稿:`happening`(正在发生,只放开发者走 PR 投的稿子,不自动生成,没有在上的稿子时整排不显示;可按 `kinds` 只取介绍或活动)。编辑选:`collection`(包写在货架里,没有单独的合集文件)。自动:`packages`(按类别、标签、认证、官方现挑,按哪个榜单的口径排,取几个;「Coo 认证」就是 `certified: true` 的一排)与 `chart`(榜单)。每个货架都能换标题、设底色(`tint`)和文字颜色(`color`,标题与「查看全部」)、选样式(两行小条、大卡片、带名次的三行小条)。「正在发生」也是一个货架,位置由布局定;头图轮播只在发现页、固定在最上面。
- **类别页**:分类页点一个类别进它自己的页,只有货架(`category:<类别 id>`)。类别 id 是 `index.json` 的 `categories` 加上客户端自己的 `other`(见「标签」)。布局里没写的类别页,客户端给默认的三排(这个类别的热门、上升最快、新品)。放进类别页的货架不会自动只剩这个类别的包,要按类别挑就写 `query.category`。
- **时间**:内部一律 UTC 的 `YYYY-MM-DDTHH:MM:SSZ`(按字符串比先后,所以只用这一种写法);稿子里写带时区的时间,精确到秒、秒可以不写,两项都可以不写。没写 `starts` 的是合并后第一次同步看到的时间(`state.json`,发布时写、Sync 在发布后提交),没写 `ends` 的挂 30 天。发布、Core(读缓存的旧一代时也按时间滤)与客户端(页面开着时跨过时间点)都按时间比。同步半小时一次、GitHub 的定时任务还常晚点,所以发布时把接下来 2 小时里开始的稿子也先带上,由 Core 到点才放出来,开始时间能准到分钟;结束的稿子在下次同步时拿掉,在那之前 Core 按 `ends` 不再给。
- **排期规则**(`scripts/editorial.mjs` 的 `schedule`):每个扩展(不挂扩展的按作者名)的头图与文章分开算,同一时间各一篇;一篇下架后冷却 14 天;任意 60 天里加起来最多 30 天。PR 检查与发布用同一个算法,先开始的先占;删掉的稿子从 `state.json` 的 `history` 里算,没出现过的(被拦下的)不算。PR 检查前后各算一遍,只拦这次新冒出来的,包括新稿子把同一个名下已排好的稿子挤下去。编辑授权的稿子列在 `layout.json` 的 `exempt`,不受限制也不占额度,作者改它时提醒编辑看时间。
- **标题与介绍的长度**按显示宽度(中日韩文字与 emoji 算 2):标题 40、介绍 64,窗口最窄时头图上各两行放得下;客户端再放不下时显示省略号。
- **眉题**:编辑在 `layout.json` 的 `eyebrows` 里给稿子挂固定的类型(`EYEBROWS`),发布时写到稿子上(`eyebrow`);各语言的文字在客户端,头图、卡片与文章显示同一个,认不出的类型显示稿子的种类。作者不写。
- **下架、续期与清理**:过了 `ends` 的下一次同步下架;到期前 7 天 `editorial-reminders.mjs`(Sync 里发布之后跑)开 `[renew] <稿子 id>` issue @ 投稿人(最早改这个目录的提交所属 PR 的作者),记在 `state.json` 里不重复提醒,改了 `ends` 后会再提醒;续期由编辑开 PR 改 `ends`。包被拉黑、带警示标签或下架时自动跳过;紧急下架是 PR 删目录后手动跑一次同步。`editorial-cleanup.yml` 每天删掉下架满 7 天的稿子目录(这 7 天里还能续期),排期要算的几项记进 `state.json` 的 `history`(下架满 60 天后去掉)并提交,内容还在 git 历史里。
- **不挂扩展的稿子**:`post.json` 写 `author.name` 加 `avatar.webp`,feed 里带 `author: { name, avatar }` 而没有 `package`;客户端署名样式不变,但没有安装按钮和结尾的扩展卡。
- **正文**:`scripts/markdown.mjs` 按 CommonMark 与 GitHub 的写法解析(三级小标题、加粗斜体删除线行内代码、嵌套列表与起始序号、任务列表、带表头与对齐的表格、嵌套引用、分割线、脚注、公式、硬换行、转义、引用式与裸地址链接),文字都是 `runs`(`[{ text, href?, strong?, em?, del?, code?, note?, math? }]`,`note` 是脚注序号,`math` 是行内公式)。客户端放不出来的写法报错(代码块、写错的公式、正文里的视频、非 https 链接、不在 `images/` 的图、一级标题、超过 6 列的表格),其余认不出的照原样当文字。每种语言的正文转好后不超过 64 KB(`POST_LIMITS.articleBytes`),feed.json 里的全文每个客户端都要下。
- **公式**:发布时用随仓库带的 Temml(`scripts/vendor/temml.mjs`,原样拷自 npm 包，升级时整个换掉)把 TeX 转成 MathML,再拆成 JSON 的树(`{ t, a?, c? }`,`scripts/math.mjs`),只留白名单上的元素、属性、类名与样式(样式值不许有括号、引号与 url)。Core 按同一份白名单再读一遍，客户端照树建 MathML 元素，由浏览器自己画，不带公式库;Temml 样式表里 Chromium 用得上的部分搬进了客户端(`math.css`)。仓库只有这一个第三方文件，发布不用装依赖。
- **外部链接**:只收 https,PR 检查逐条列出,编辑合并前审批。
- **兜底头图**:随客户端内置(Coo 的封面与配图打进设置页,介绍扩展市场和怎么投稿),没有开发者头图在上时显示,断网也有。数据里不再有 `fallbackHeroes`。
- **审稿标准**:见 editorial/README.md「审稿标准」,底线与「不收录的扩展」一致,另外不收价格、站外引流、广告、拉踩与引战。
- **feed.json** 是 `{ schema, posts, shelves, layout }`:稿子带编辑挂的 `eyebrow?`,文字按语言分好(`text.<语言>.{title, summary, article}`),正文已经从 Markdown 转成块(`lede`、`p`、`h`、`quote`、`list`、`steps`、`table`、`image`、`rule`、`math`,最后可能有一个 `notes`;引用与列表项里还是块),媒体是 `a/` 下的路径。Core 按界面语言取好,排进头图的稿子进 `heroes`,其余进 `stories`(文章末尾「更多正在发生」两边都抽);`shelves` 是页面用到的货架(id → 货架,连同 fallback),`layout.pages` 只列 id,Core 把每页换成货架的列表,经 `GET /api/extensions/feed` 给页面。所有页面的布局都在这一个文件里,打开类别页不用另读。

**兼容规则**(v1 的客户端只读 main 上的 `catalog.json` 与 `index.json`,不受 v2 影响;下面说的是 v2 的新旧客户端):

1. 加字段、加块的种类、加货架类型、加页面都**不换** `schema`。Core 读 `feed.json` 时只取认得的:认不出的块跳过,认不出的货架换成它的 `fallback`(没有就跳过),一篇读不出的稿子或一个读不出的货架只丢那一条。`list.json`、`rules.json` 多出的字段同样忽略。
2. 加新的货架类型时,客户端随发版认识它,`scripts/editorial.mjs` 同时加上它的校验;给它写一个旧客户端认识的货架当 `fallback`(货架 id)。
3. 真要不兼容地改(删字段、改含义),发到新路径 `v3/`,`v2/` 照旧生成到旧客户端基本没人用为止。Core 只读自己那一版的路径,`schema` 不对时当作读不到,用缓存或退回 npm。
4. 每条规则都有 Core 的测试(`tests/extensions/market.test.ts` 的「以后加的东西旧版本读得下去」)。

## 每个扩展的信息

| 来源 | 信息 |
|---|---|
| 作者(package.json 与包内文件) | 包名、版本、简介、author、许可证、主页 / 仓库 / 问题链接、`engines`、依赖、`os`、`funding`、README、`CHANGELOG.md` |
| 作者(`cortico` 块) | `kind`、`api`、`displayName`、`icon`、面板产物;新增 `tags`、`locales`、`screenshots`、`describe` |
| 官方(`index.json`) | 是否认证、是否拉黑、增删标签及理由(`note`)、「已被 X 取代」 |
| Action(`catalog.json` 与 `packages/`) | 上面作者字段的汇总、npm 维护者、是否官方、作者声明的标签、粘住名单、图标与截图地址、下载量(累计 / 30 天 / 7 天)、讨论帖编号、喜欢 / 不喜欢 / 评论数、自描述、更新日志 |
| 控制台现场算 | 已装、待重启、有更新、契约兼容(当前版本与每个历史版本) |

作者侧新增字段全部可选,随 0.2.0 一起发:

```jsonc
"cortico": {
  "kind": "world", "api": 5,
  "displayName": "B站直播",
  "icon": "assets/icon.png",
  "tags": ["streaming"],
  "locales": { "en": { "displayName": "Bilibili Live", "description": "Read danmaku and gifts from a Bilibili live room." } },
  "screenshots": ["assets/shot-1.png"],
  "describe": "describe.json"
}
```

`locales` 只认 `zh` 与 `en`,写了的语言覆盖顶层的 `displayName` 与 `description`。只能在某些系统上跑用 npm 标准字段 `os`(如 `["win32"]`,排除用 `"!darwin"`),控制台按它标出平台、在不支持的系统上禁用安装。

## 更新日志

不加字段,读包根目录的 `CHANGELOG.md`,可选。

- **格式**:每个版本一个二级标题,标题里第一个版本号就是这一段的版本,如 `## 0.1.2` 或 `## [0.1.2] - 2026-10-15`(Keep a Changelog 与 changesets 默认的写法)。
- **抽取**:Action 解包时按版本切段写进 `packages/<包名>.json` 的 `changelog: { "0.1.2": "..." }`,`catalog.json` 里只放写了说明的版本号与完整文件地址 `changelog: { versions: ["0.1.2"], url }`(已安装卡片据此决定出不出「更新说明」,点开时再取正文);每段截到 2000 字;`url` 指向完整文件(有仓库地址用仓库里的,没有用 unpkg)。控制台不执行包里的代码。
- **显示**:不上卡片。详情「历史版本」下拉里写了说明的版本号可点开,说明用简介同一个 Markdown 子集渲染;外链一排末尾「更新日志」;已安装卡片有更新时多一个「更新说明」,打开后列出已装版本到最新版之间各版,新的在前。没写的版本那一行照旧,不写「作者未提供」。
- **指引**:作者说明与模板 README「发布前」各一句;`check:extension` 发现当前版本在 CHANGELOG.md 里没有对应标题时提示,不拦发布。

## 扩展自描述(Cortico 0.2.0)

0.2.0 起三类扩展都要导出自描述,三类契约版本随 0.2.0 各加一。

- **数据源**:声明写在 Definition 的静态字段里,运行时用的是同一份。发布前跑 `pnpm describe:extension`,用干装载把声明导出成包里的 `describe.json`,`cortico.describe` 写它的包内路径;`check:extension` 检查文件与代码当前的声明一致。Action 与控制台只读这个文件,不执行扩展代码。
- **World**:
  - `tools`:全部工具,每个有 `name`、`description`(给模型)、`parameters`、`tags`,可选 `summary`(给人看的一句话)。实例的 `tools()` 只能返回其中的子集,可以按配置改描述;Core 挂载时检查工具名都在声明里;`check:extension` 在默认配置下比对实例与声明的描述和参数,不一致只警告。
  - `events`:会推出的事件,每个有 `type`、`description`(必填,给人看的一句话)、默认投递方式与标签。推出没声明的事件照常投递,记进运行日志并在 World 页标出。
  - 声明只给人和市场看,不进提示词;环境说明仍走 envPrompt 模板。
- **Provider**:接入的协议、登录方式(API Key / OAuth / 设备码 / 网页登录态)、是否在本机跑模型、支持的输入(文本 / 图片 / 音频 / 视频);现有的 `title`、`description`、档位表一起导出。
- **Bot**:默认启用的 World(`declares`)、Persona 提供的工具(同 World 工具的写法)、Memory 的名字与形式。
- **默认提示词**(World 与 Bot):包里带的提示词模板,每份有 `key`、标题、`role`(`envPrompt` 或 `prefix`)与模板原文,和控制台提示词页同一套 `key`。World 一般是环境提示词,Bot 是 Persona 模板。
- **存放**:完整自描述在 `packages/<包名>.json`;`catalog.json` 只放卡片要的能力摘要(World 工具与事件数;供应商的协议、登录方式、输入、是否本机;Bot 的 World 数与 Memory 名)。
- **市场展示**:卡片上一行能力摘要(World 是工具数、事件数与前缀 token 数,工具数悬停「包含 N 个工具，工具定义占用了约 X token」,前缀悬停「环境提示词占用了约 X token」;工具数取工具个数(10 / 20)与工具定义 token(2500 / 6000)两档里较严的一档,前缀按环境提示词 token(1000 / 2500),超过前一个数标黄、超过后一个数标红,颜色同提示与警示标签;供应商是协议、登录方式与输入;Bot 是 World 数与 Memory),没有自描述的包这一行留空占位;详情左栏的选项卡:「扩展信息」、「工具与事件」(供应商是「接入方式」,Bot 是「组成」)、「环境提示词」(Bot 是「提示词模板」,显示默认提示词原文,可复制;没有就不出)。工具先显示 `summary`,没有就取 `description` 的第一句,点开看完整的给模型描述;事件超过 8 种先列 8 种。

## 徽标与标签

市场里给包的标注分两层:

- **徽标**(badge):认证、官方、新品,各处都按这个顺序,显示在卡片作者那一行与标签条最前,标签条里可以按徽标筛选。不在标签词表里,作者不能声明。
  - **认证**:来自 `certified`,经申请审核给出,只给第三方包,悬停「经过 Cortico 官方认证的符合开发规范的优秀扩展」。带盾牌勾图标。
  - **官方**:按维护者与仓库算出来,带 Cortico 小标志。
  - **新品**:Action 按 npm 的首次发布时间算,在 `newDays`(现在 14 天)之内、没被拉黑的包都带,带闪光图标。不看契约兼容:兼容与否取决于用户本机的 Cortico 版本,由安装按钮和历史版本各自判断。
  - 认证、官方固定薄荷绿(默认 mint 方案的主题色,亮 `#00a870` / 暗 `#2fd59b`),新品固定紫色(亮 `#7a52cc` / 暗 `#b69cf7`;mint 方案的主题色就是薄荷绿,所以新品不用主题色)。点亮与实心时白字,实心底在暗色下加深(认证、官方 `#148a63`,新品 `#6b47c2`)。
- **标签**(tag):说的是这个包做什么、有什么需要注意的,见下面四级。

## 标签

词表与每个标签的用法见 [TAGS.md](TAGS.md)(英文)。每个标签有:`label` 与 `hint`(控制台显示,`hint` 是用户悬停看到的说明;`zh`、`en` 必填,另外 9 种界面语言 `zh-Hant` `ja` `ko` `fr` `de` `es-419` `pt-BR` `it` `ru` 可选,缺的 zh-Hant 读 zh、其余读 en);`when`(只写英文,给作者的 agent 判断该不该贴)。

**四级,级别只看词表里的 `style`:**

| 级别 | 标签 | 作者 | 官方 |
|---|---|---|---|
| 官方标注(蓝色) | Pal AI World、可缇Corti、Coopanion | 不能加,写了也不算 | 可加可去 |
| 普通(灰色) | 即时通讯、QQ、直播、游戏、联网、浏览器、视频、语音、电脑操作、现实环境、应用程序、记忆、陪伴、创作、诊断、本地模型、需额外安装、需要密钥 | 可加可去 | 可加可去 |
| 提示(黄色) | 实验性、内部状态、依赖其他扩展、高消耗、非官方接口 | 可加;自己加的可去,官方加的去不掉 | 可加可去 |
| 警示(红色) | 不安全、读取隐私、注入风险 | 可加;任一版本声明过就记入粘住名单,作者去不掉 | 可加可去 |

- 一个包的标签 = 作者当前版本 `cortico.tags` 中词表内、官方标注以外的标签 ∪ `keywords` 中属于词表的普通标签 ∪ 粘住名单里的警示标签 ∪ 官方 `addTags` − 官方 `removeTags`。官方的去优先。
- `keywords` 只映射普通标签:提示与警示标签必须写在 `cortico.tags` 里,随手写的关键字不会贴上黄色或红色标签,也不会进粘住名单。
- 粘住名单由 Action 写在 `catalog.json`,扫描时只增不减;只有官方 `removeTags` 能撤销。词表里的标签从警示降级后，扫描时不再沿用。
- 不设数量上限。应用程序只在其他标签都不适用时用;依赖其他扩展不打给 Bot 扩展。
- 需要密钥:用户要自己申请第三方账号或 API Key(搜索、生图接口等);模型端点的密钥不算。实验性:作者自己标明还在测试,不按版本号自动判断。
- 注入风险:别人写的文字(聊天消息、昵称与群名、评论、加群留言、网页、搜索结果、抓取的文章)进了 `origin: 'internal'` 的事件,或以别的方式绕过外部事件的标记进入对话。固定模板、扩展自己的数值与状态、bot 用自己的工具记下的内容不算。
- 高消耗靠作者自己声明;用户在「扩展申请」里反馈、或官方自己发现时,官方用 `addTags` 加。
- 记忆、陪伴的说明带一句:不推荐通过 World 管理记忆和任何内部状态,请写 Bot 扩展。诊断的说明带一句:如无必要不推荐通过 World 做,请发布单独的工具。
- 悬停说明可以带链接,写 Markdown 的 `[文字](https://…)`,只认 http(s);鼠标从标签移到说明框上时说明框不收起,方便点链接。
- 新增词表标签:至少 3 个已发布的扩展会用到时,提 PR 改 `index.json`,`label` 与 `hint` 至少给中英两种,`when` 写英文。
- **类别**:`index.json` 的 `categories`(id → `tags`、`label`、`hint`,按显示顺序)是市场的类别:分类页的卡片、类别页、「全部」页的类别条与详情里的「类别」都按它。一个类别是几个普通标签,带其中任一个的包就在这个类别里(可以同时在几个);一个都不带的在客户端自己的「其他」(`other`),「全部」是 `all`,这两个 id 不能用。随 `rules.json` 下发,加类别、改类别的标签与名字不用发控制台;`loadIndex` 校验格式,有错时各脚本都停下。控制台按 id 给类别配图标与色块的图,不认识的 id 用通用的。`TAGS.md` 列出各类别的标签。
- 官方标注表示这个包被 Cortico 官方下游产品使用,只由官方在 `addTags` 里给:Pal AI World(为 AI Bot 设计的虚拟世界,现在是 dungeon、生态箱 terrarium 与旅行明信片 postcard;第三方 World 可以用「其他」申请,扩展本身没有问题就给);可缇Corti(可缇直播用的 World,现在是 Minecraft、B站直播、语音识别、画画、陪看 B 站视频与几个游戏 World,都带直播);Coopanion(萌萌的 AI 桌宠 Coo 使用的扩展)。
- 蓝色、黄色与红色是扩展页自己的固定色,只分明暗两档,不跟控制台配色方案走:各配色方案的 `--warn` 不全是黄色。
- 卡片与详情:红色、蓝色、普通、黄色,组内按词表顺序。红色在最前,卡片上标签折叠成「+N」时也总能看到。标签条:蓝色、普通、黄色、红色,组内按出现次数。

## 官方管理(`index.json`)

```jsonc
{
  "official": { "maintainers": ["phantivia"], "githubOwners": ["Pal-AI-Lab"], "names": ["Pal AI Lab", "Cortico", "Coopanion"] },
  "tags": { "...": "见 TAGS.md" },
  "certified": ["cortico-world-xxx"],
  "newDays": 14,
  "blocked": {
    "packages": { "cortico-world-xxx": { "zh": "原因", "en": "Reason" } },
    "publishers": { "some-npm-user": { "zh": "原因", "en": "Reason" } }
  },
  "overrides": {
    "cortico-world-python": {
      "addTags": ["unsafe"],
      "removeTags": [],
      "note": { "zh": "运行任意 Python 插件代码", "en": "Runs arbitrary Python plugin code" },
      "supersededBy": "另一个包名"
    }
  }
}
```

- **官方**:Cortico 主仓库与 Pal-AI-Lab 名下仓库发布的包。两条同时满足才算:npm 维护者里有 `official.maintainers` 列出的账号;package.json 的 `repository` 指向 `official.githubOwners` 下的仓库。`repository` 谁都能填,所以维护者那条用来防冒充;维护者账号发在个人仓库的包不算官方。现在是 5 个:主仓库发布的 qq、bilibili、websearch、minecraft,与 Coopanion 仓里的 coo。按维护者判断,不按发布者:用 GitHub Actions 发布的包,发布者都显示为 GitHub Actions。
- **认证**:`certified` 里的包名,经扩展申请审核后加入,只给第三方包;排序「按认证」把它们排在前面。上线时为空。Action 每次扫描都重查认证要求里能自动核对的几条,不再满足时在原申请 issue 下提醒官方,撤不撤由官方定。
- **新品天数**:`newDays`,首次发布在这个天数之内的包带「新品」。
- **冒名排查**:author 谁都能写,npm 账号只有本人能用。Action 把 author 或 displayName 里带 `official.names`、但维护者不在 `official.maintainers` 里的包列出来,官方人工看,确认冒名就拉黑。
- **拉黑**:被拉黑的包,或被拉黑的 npm 发布者发的所有包,不在市场里出现。手动按包名安装时提示拉黑原因,但不拦。已装的不隐藏,在已安装卡片上标红写出原因。控制台把最近一次读到的 `index.json` 缓存在扩展目录里,连不上 GitHub 时继续按缓存拦。
- **不收录的类别**:越狱破甲、NSFW、网络攻击与逆向工程(看给 bot 的能力,读写游戏内存、非官方协议这类接入方式不算)、追踪第三方隐私、恶意代码与冒名、联网游戏外挂、群发刷量、违反中国法律的内容,以及兜底的其他争议话题(官方审核后认为可能引起争议话题、不利于维护社区环境)(措辞以 README「不收录的扩展」与 TAGS.md 为准,两处同步改)。命中直接拉黑包,不先警告;同一作者因同一类第二次被拉黑,把 npm 账号加进 `blocked.publishers`,GitHub 账号也永久拉黑。拉黑原因写明类别,第二次才认得出;按兜底这条拉黑的,原因写具体话题,同时在 `DISCRETIONARY-BLOCKS.md` 记一行(包名、npm 账号、日期、原因、PR)。
- **`note`**:官方说明这个包为什么带某个标签,显示在安装确认里。
- **`supersededBy`**:这个包已被另一个包取代(如 `cortico-world-qq-final-beta` → `cortico-world-qq-final`)。详情里安装按钮下写「已被 X 取代」,X 点开新包的详情。

## 扩展申请

开发者和用户向官方提的事都走本仓库的 issue,一个入口,按类型分;归不进前几类的用「其他」兜底。谁都能提,官方审核后改 `index.json`,PR 关联 issue,结论回在 issue。

| 类型 | 标题前缀 | 用途 | 官方怎么处理 |
|---|---|---|---|
| 标签 | `[标签]` / `[tags]` | 去掉官方加的标签、撤销声明过的警示标签、请官方加标签(用户反馈高消耗等) | 改 `addTags` / `removeTags` |
| 认证 | `[认证]` / `[certify]` | 第三方包申请认证,要求与材料见下 | 审核通过加进 `certified` |
| 取代 | `[取代]` / `[supersede]` | 旧包已被新包取代 | 先请作者在 npm 上 `npm deprecate 旧包 "改用 新包"`(只有 npm 账号本人做得到,算身份证明),官方看到后写 `supersededBy` |
| 申诉 | `[申诉]` / `[appeal]` | 包或发布者被拉黑 | 复核,撤销或维持 `blocked` |
| 举报 | `[举报]` / `[report]` | 恶意代码、冒名、标签严重不符 | 核实后拉黑或加标签 |
| 新标签 | `[新标签]` / `[new-tag]` | 提议新增词表标签(至少 3 个已发布的扩展会用到) | 收了改词表;也可以直接提 PR |
| 其他 | `[其他]` / `[other]` | 以上都不是 | 官方看后回复,需要时改成上面的类型 |
| 同步 | `[同步]` / `[sync]` | 刚发布的包或版本要马上进市场;`package` 可写几个(最多 10 个) | 不用官方处理:`sync.yml` 马上跑,回帖列出每个包的结果并关闭 |

- **认证的要求**(全部满足):
  0. 没有错误的标签、缺失的信息等基本问题;
  1. 发布的版本表现稳定,发布时没有明显的 bug 或不可用的问题;
  2. World 扩展不直接依赖(调用)其他 World 扩展;订阅其他 World 的事件时,在申请里说明必要性,并写进简介;
  3. 至少有过一次后续更新。

  Action 能自动核对的回帖在申请下:发布过两个以上版本、标签(供应商不要求,词表里没有给供应商的标签)与简介不为空、World 包的 `dependencies` 里没有其他 `cortico-world-*`、没有警示标签、没被拉黑。其余靠官方人工看。
- **认证的材料**(可选,不必全有),来自实际场景运行的评估测试:开发者的表现评估;其他装过的用户的表现评估(谁都能在申请 issue 下按同一格式补充);单位时间内的输入 Token 与模型唤醒次数;以上测试的环境说明(实际环境、上游端点、其他必要说明)。Token 与唤醒次数可以从控制台的用量统计里读,以后再加一键导出摘要。
- 作者改自己的普通标签与自己声明的提示标签,发新版本即可,不用申请。npm 上弃用旧包、在详情里显示弃用说明,作者自己用 `npm deprecate` 就行。
- **纯文本格式**:coding agent 填不了网页表单,只会用 `gh issue create --title --body` 或 API 发 issue,所以格式以纯文本为准,网页表单只是它的界面。标题 `[类型] 包名`(新标签写标签 id,中英前缀都认,给 agent 看的文档只写英文前缀);正文一行一项 `键: 值`,键中英都认:

  ```text
  包名 / package: cortico-world-xxx
  加 / add: internet, requires-key
  去 / remove: unsafe
  新包 / by: cortico-world-yyy
  理由 / reason: 一两句
  证据 / evidence: 链接(源码行、npm 页、截图)
  ```

  用不到的键不写。Action 两种都解析(网页表单的输出是 `` ### 包名 / Package (`package`) `` 加一段,标题里任一段认得就行),按类型贴 label,并回帖贴出这个包现在的标签与来源、是否已在 npm 上弃用。格式不对时回帖说明缺了哪项、贴 `needs-info`,不关 issue。每个 issue 只有一条 Action 回帖(带隐藏标记),编辑 issue 后更新那一条。
- **各类型的必填项**:标签要包名、加或去至少一项、理由;取代要旧包名与新包,且旧包已在 npm 上弃用;申诉、举报要包名与理由;新标签要标题里的 id(小写字母、数字、连字符,不能已在词表里)与理由;认证只要包名,回帖附自动核对结果,官方的包不收;其他没有必填项。
- **网页表单**:`.github/ISSUE_TEMPLATE/` 每种类型一个,标题预填前缀,字段名中英双语并在括号里写键名;不开空白 issue,Cortico 本身的问题链到主仓库。
- 入口:索引仓 README 开头「我要…」;TAGS.md;`check:extension` 的「发布前」一段;控制台详情的标签行加「反馈标签」链接,打开预填包名的 issue(待做)。

## 喜欢 / 不喜欢与评论

- 本仓库开 Discussions,建一个 Announcement 格式的分类(Extensions,slug `extensions`):只有维护者能开帖,任何人能回复。Action 发现 npm 上有新包就用 App 的安装令牌开帖(实测 Announcement 分类开得了,发帖人显示为这个 App),标题是包名,首楼是中英两段说明;被拉黑的包不开帖。
- 喜欢 / 不喜欢是首楼的两种 reaction,评论是帖子回复。
- **投票和评论都走 GitHub App**:用户第一次投票或评论时,控制台走设备码登录(github.com/login/device),由本机 Cortico 服务端完成,不需要服务器和 client secret。App 设置里关掉「Expire user authorization tokens」:用户令牌默认 8 小时过期,续期要 client secret,而 client secret 不能随 Cortico 分发;关掉后令牌只在用户撤销或一年未用时失效,失效时接口回 428 重新登录。令牌只能动装了这个 App 的仓库,存在本机扩展目录的 `github-token.json`,Cortico 的 `.gitignore` 单列了这个文件名。服务端代用户调 GraphQL 加 / 撤 reaction、读写回复。
- **接口**(都在本机服务端,要账号的接口没登录时回 428,控制台先弹登录、登上后重发一次):
  - `GET /api/extensions/github`:本机登录的账号 `{ login?, avatar? }`。
  - `POST /api/extensions/github/login`:向 GitHub 要设备码,回 `{ userCode, verificationUri, expiresIn, interval }`,服务端在后台等授权;控制台按 `interval` 问 `GET /api/extensions/github` 直到登上或过期。
  - `POST /api/extensions/github/logout`:删掉本机令牌。
  - `POST /api/extensions/vote { name, vote: "up" | "down" | null }`:回应带最新的 up / down / comments 与本机账号的 `mine`。
  - `GET /api/extensions/comments?name=&cursor=`:一页评论(新的在前),`{ comments: [{ id, author, avatar?, body, createdAt, replies? }], total, next?, discussion? }`,`replies` 是这条评论下的回复(GitHub 只有一层)。读也走服务端:登录了用本机令牌实时读;没登录读 Action 定时写进本仓库的 `comments/<包名>.json` 快照(走 raw,不占 API 额度,晚一个扫描周期)。App 私钥不随 Cortico 分发。
  - `POST /api/extensions/comments { name, body, replyTo? }`:发一条评论,带 `replyTo`(顶层评论的 id)时是回复那条评论,回应是新发的这条。帖子只由 Action 开(分类是 Announcement 格式,用户令牌开不了帖);Action 还没扫到的新包回 409,控制台把原因写在输入框下。
- **一人一票**:同一账号对同一帖的同种 reaction,GitHub 只记一次;喜欢和不喜欢二选一由控制台保证(改票先撤旧的)。绕过控制台两种都点的账号,Action 统计时算作不投票。
- 卡片上的数字和「按评分排序」用 `catalog.json` 里 Action 取好的数;投票后用服务端回的实时数。
- **评论区在控制台里自己渲染**,不用 giscus:输入框(支持 Markdown)、账号位(登录了显示头像、账号与退出,没登录是「登录 GitHub」按钮)、发表;列表新的在前,一次 5 条,「加载更多」;底下「在 GitHub 上查看讨论」。评论正文用和简介同一个 Markdown 子集渲染。
- **评论区的附加功能**:输入框旁一个「插入文本块」按钮,在光标处插入 ```markdown 包起来的一段(选中了文字就包进去;语言标记是 GFM 的标准写法,GitHub 上按 Markdown 高亮),用来贴提示词等长文本;评论里的代码块右上角带复制按钮,拿去用靠自己粘贴,不做一键导入。每条评论可以「回复」,回复显示在原评论下面,只有一层;回复一条回复时挂到同一条顶层评论下并带上 `@对方`。
- **内建扩展的评论区**:内建 World 也以 `cortico-world-<id>` 发布在 npm 上,从「已安装」打开内建 World 时,评论区、标签与徽标都跟那个包;没有对应 npm 包的内建供应商没有评论区。
- **登录弹窗**:显示登录码与复制按钮、「打开 GitHub」,下面一行等待状态;登上自动关闭,过期提示重新登录。
- 审核用 GitHub 自带的隐藏、删除、锁帖与组织级屏蔽。快照不收被隐藏的评论。

## Action

脚本在 `scripts/`,只用 Node 自带的模块,不装依赖。

- **`sync.yml`**:每 30 分钟(每小时 17 分、47 分;GitHub 的定时任务常推迟几小时)、手动 `workflow_dispatch`,以及标题含 `sync` / `同步` 的 issue 打开或重新打开时;同一时间只跑一个。issue 内容不进 shell,标题由脚本按前缀再认。
  0. 同步请求(`sync-requests.mjs`):`scan.mjs` 开头列出开着的 `[sync]` issue,包名按 npm 规则校验后并进扫描名单,不等 npm 搜索收录;提交之后逐个回帖说明结果(已收录的版本、npm 上找不到、没有扩展关键字、被拉黑、详情文件的问题)并关闭。扫描途中新开的请求留给它自己触发的那次运行。
  1. `scan.mjs`:搜 npm 三个关键字,加上一次 `catalog.json` 里的包与 `index.json` 覆盖过的包(搜索接口偶尔漏包),逐个取包文档;版本变了才下载 tarball,在内存里解出自描述、`CHANGELOG.md`、图标与截图,不执行包里的代码。写 `catalog.json`、`packages/`、`assets/`;npm 上下架的包删掉它的 `packages/` 与 `assets/`。冒名排查的候选与不再满足自动核对的认证包写在这次运行的摘要页上。
  2. `app-token.mjs`:用 `APP_CLIENT_ID` 作 JWT 的 `iss`、私钥签名,换一个只对本仓库、只有 Discussions 读写的安装令牌(一小时有效)。私钥只在内存里,不打印。
  3. `discussions.mjs`:给没帖子的包开帖,统计票数与评论数写进 `catalog.json`,写 `comments/`。
  4. 有变化才提交,内容没变的文件不重写;检出分支最新提交,推送前 rebase,冲突时以这次生成的为准。
- **`triage.yml`**:issue 打开、编辑、重新打开时跑 `triage.mjs`(也可手动给 issue 号)。用 Action 自带的 `GITHUB_TOKEN`。`[sync]` 只贴 label,回帖与关闭归 `sync.yml`。

## 本仓库的 label

| label | 意思 |
|---|---|
| `tags` `certify` `supersede` `appeal` `report` `new-tag` `collection` `renew` `other` `sync` | 扩展申请的类型,Action 按标题前缀贴,改了前缀会换 |
| `needs-info` | 前缀认不出、缺必填项、标签不在词表里、取代的旧包没弃用等;补好后 Action 自己撤 |

## 控制台

v1 的列表以 npm 搜索结果为底,用 `catalog.json` 补全;v2 的列表就是 `list.json`,市场数据从没读到过时才退回 npm 搜索。下面写的是「全部」页与详情;发现页见「v2 数据分发」的编辑内容。

- **分页标签**:World 扩展、供应商扩展、Bot 模板,带与左栏对应页面同一个图标,下面一行说明;窄屏只留图标和名称。
- **已安装**:标题后一行小字「安装位置」;卡片比市场卡片紧凑;World 分页提示「在左侧的 World 总览页面加载或停用 World」;被拉黑的标红。
- **搜索区**:
  - 工具条:搜索、排序(认证 / 名字 / 最近发布 / 下载量 / 评分)、每页显示、清除筛选、刷新。
  - 高级搜索展开时是工具条下面一行:作者(author、发布者或维护者)、关键字、许可证、发布时间、近 30 天下载下限。
  - 开关行:高级搜索、npm 源(下拉,内含输入框、保存与说明);右边隐藏已安装、隐藏带警示标签的扩展。
  - 标签条:徽标开关(认证、官方、新品)在最前,然后是选中的标签,其余按蓝色、普通、黄色、红色分组,组内按出现次数;选中的实心填充。
  - 清除筛选清搜索词、标签、官方与高级搜索,不动两个隐藏开关。
- **卡片**:
  - 页头固定两行:标题一行(过长截断);第二行 author 与版本,后跟徽标(认证、官方、新品),末尾是平台标记(包写了 `os` 时:「仅 Windows」或「不支持 macOS」,本机不支持时红色)。没填 author 时显示 `npm@账号`。
  - 右上角近 30 天下载量。
  - 简介两行、标签。标签最多两行,放不下的收进「+N」;点「+N」展开全部(高度过渡),指针离开卡片后收回。
  - 底部一排:喜欢、不喜欢(主题色上下三角,点了直接投,再点撤回,投过的常亮)、评论数(点开详情并滚到评论区)、最近更新(最新版本发布日期,今年只写月-日,靠右)。
  - 许可证不上卡片。
- **悬停**:标签、徽标、author(显示 `npm: @账号`)、下载量(累计 / 30 天 / 7 天)、日期(完整日期)有悬停;标题、喜欢、不喜欢、评论数没有。浮层宽 200–360px,多行排版。
- **详情**:
  - 页头:64px 头像、名称、`包名@版本`、徽标;右边安装按钮,当前版本不兼容或本机系统不在 `os` 里时禁用,原因写在按钮下;官方标了取代的写「已被 X 取代」;再下面是「历史版本」下拉,每个版本按自己的 manifest 判断兼容,不兼容的显示「不兼容」并禁用,原因写在那一行下。
  - 信息表有「平台」一行:没写 `os` 是「不限」。
  - 下面一排外链:npm 包页面、源代码仓库、项目主页、问题反馈、更新日志,各带图标,悬停显示地址。
  - 「历史版本」里写了更新说明的版本号是可点开的链接色,点开在那一行下显示说明。
  - 两栏:左栏顶部是「扩展信息 / 工具与事件」选项卡,默认扩展信息(简介按 Markdown 渲染、标签、截图、信息表),没有自描述的包不出选项卡;右栏评论区与喜欢 / 不喜欢 / 评论数。窄屏叠成一栏;没有对应 npm 包的内建扩展没有评论区。
  - 简介的 Markdown 只渲染段落、标题、列表、代码块、粗体、斜体、行内代码与 http(s) 链接,原始 HTML 当文字显示。
- **安装确认**:带红色警示标签时列出标签、说明与官方说明,确认才装。

## 0.2.0 发版(硬切)

0.2.0 只加载新契约版本的扩展,旧版本号的包照现在的规则报「扩展需要升级」,不做兼容层。顺序:

1. 本仓库上 GitHub,Action 跑通,`catalog.json` 与 `packages/` 有数据;GitHub App 建好并实测设备码登录。
2. 写迁移说明(改名对照、自描述怎么写、`describe:extension` / `check:extension` 用法),放 Cortico `docs/`。
3. 官方的包与维护者自己名下的包(现在 phantivia 名下 15 个)按新契约重发。
4. 提前通知第三方作者(hth768 19 个、alont1 14 个,其余零散),给出迁移说明与发版日期。
5. 发 0.2.0。市场里没跟上的包显示「不兼容」,详情写原因。

## 给作者的指引

**发现路径**:很多作者是让 coding agent 写扩展,agent 只读得到它经过的地方。按能保证被读到的程度:

1. **`pnpm check:extension` 的输出**:发布前必跑,agent 一定看得到。除了标签检查,末尾加一段「发布前」:这个包声明了哪些标签、有没有 `CHANGELOG.md` 与当前版本的标题、有没有 `os`;向官方提申请的格式(上面「扩展申请」的纯文本格式,一行 `gh issue create` 示例)与索引仓链接。
2. **模板自带 `AGENTS.md`**:`templates/extension/<kind>/` 各放一份,再放一个只写「Read AGENTS.md」的 `CLAUDE.md`;复制出去的包里 agent 打开项目就会读。内容只有发布清单(契约版本、自描述、标签、CHANGELOG、`os`、跑 `check:extension`、怎么提申请)和链接,不复制文档。
3. **0.2.0 迁移说明**:硬切,所有还在更新的作者都得读;不用模板的作者(hth768、alont1 这类)也经过这里。单列一节「发布与申请」,内容同上。
4. **Cortico 根目录 `AGENTS.md`**:加一行,写扩展先读 `docs/extensions.md` 与 `templates/extension/README.md`。
5. **索引仓 README**:开头「我要…」对照表,链到 TAGS.md 与「扩展申请」格式,给从 GitHub 找过来的人。

- `TAGS.md`(英文):三级规则、词表、怎么选、每个标签的现有例子、申请格式。
- Cortico `templates/extension/*/package.json` 的 `cortico` 块预留 `"tags": []`;模板 README「发布前」一节链到 TAGS.md。
- Cortico `docs/extensions.md` 的 manifest 字段说明加 `tags`、`locales`、`screenshots`,链到 TAGS.md,不复制词表。
- 更新日志见「更新日志」一节:模板带一份只有当前版本标题的 `CHANGELOG.md`。
- `pnpm check:extension` 从 raw 读词表:标签为空时列出整张词表与 `when`;不认识的标签给出接近的几个;列出提示与警示标签,请作者对照声明;官方改过这个包的标签时附申请链接与格式;连不上时跳过并说明。末尾的「发布前」一段见上面发现路径第 1 条。

## 进度

- v1:本仓库、Action、GitHub App、控制台前后端都已随 Cortico 0.2.x 发布。
- v2:`publish.mjs`、Pages 部署、编辑内容的投稿 / 检查 / 提醒 / 清理,Core 的读取与缓存,控制台发现页与类别页都已做完,未发布。发布前:仓库设置里 Pages 的来源选 GitHub Actions、把 `Check editorial PR` 设为合并前必须通过;写好正式的 `editorial/layout.json` 与 `shelves/`;Cortico 与 Coopanion 随后发版。

## 待定 / 未实测

- 高消耗目前只打给 Minecraft,其他包没有实测数据。
- GitHub App 的设备码登录要在 App 设置里打开 Device Flow,关掉令牌过期后的行为,都未实测。
- 一条评论下超过 100 条回复时,快照只收前 100 条。
- 下载量「累计」超过一年后要改成按首次发布日期分段查(单包接口最多 18 个月)。
- 更新日志的地址:仓库是 monorepo 又没写 `repository.directory` 时,指向的是仓库根目录的 CHANGELOG.md。
