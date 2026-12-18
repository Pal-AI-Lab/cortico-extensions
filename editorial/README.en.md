# Editorial content for the market

[中文](README.md)

## Preview

After the editorial check passes, download `market-preview` from the **Check editorial PR** run in GitHub Actions. Extract the archive and open the HTML in a browser. Each push generates fresh files, kept for seven days. The base branch must already include the preview tool.

The preview bundles the [Coopanion storefront](https://github.com/Pal-AI-Lab/Coopanion/tree/ad8faa4c3ccbb086e4dc13cea7288bee4850d01c/console/advanced/features/extensions/storefront). For local builds, check out that revision at `../Coopanion` or set `COOPANION_SOURCE` to its location. Run `pnpm install --frozen-lockfile --ignore-scripts` there with the project's pnpm version. Run these commands with Node.js 22 from the index repository root. Open the printed path. After edits, rerun the command and reload the page.

- `node scripts/preview.mjs post-<id>` shows just the article, story card and a trial hero, even outside the publication window. Only the hero plays video. The trial does not select the post for the carousel.
- `node scripts/preview.mjs collection-<id>` shows the collection as placed on Discover, or in two rows if unlisted.
- `node scripts/preview.mjs layout` shows Discover at generation time. Open a post to read it. The built-in hero appears when no hero is live.

PR previews follow the changed files. Layout changes include collections in the page preview. Switch languages, widths and themes offline. Discover uses the catalog and schedule at generation time. Heroes are shuffled. Weekly downloads stand in for missing window statistics. The preview has no Core connection and cannot install extensions.

The Discover page opens with a hero carousel, followed by rows of shelves. Shelf content comes from three sources:

| Source | Who | How a change goes live | Used in |
|---|---|---|---|
| **Submitted** | Developers send a PR (`posts/`); the market team reviews it | Published by the next sync after the merge | The hero carousel (the market team picks from posts) and "Happening now" |
| **Editor-picked** | The market team picks packages (`collections/`); developers can ask to join by opening an issue | Same | Collection shelves, drawn as compact rows, large cards or a ranked list |
| **Automatic** | Computed from market data; the market team only decides whether and where a shelf appears | Recomputed on every sync | Charts, rows picked by a query (such as "Coo Certified" or "Games on the rise"), and the update cards in "Happening now" |

| Directory / file | Kept by | Contents |
|---|---|---|
| `posts/<id>/` | Developers (PR) | One post: a card in "Happening now" and the article it opens; a chosen post also appears in the hero carousel. It can be about an extension, or stand alone as pictures and text |
| `collections/<id>.json` | Market team | A collection: a hand-picked row of packages |
| `layout.json` | Market team | Which posts the hero carousel shows and the order of shelves on each page |
| `state.json` | Action | When a sync first saw each post, and whether its renewal reminder went out; do not edit |

The sync runs every 30 minutes. After a merge into main, the next sync publishes it, and clients see it within about 15 more minutes. No app release is needed.

## How to submit a post (developers)

1. Fork this repository and copy `posts/_template/` to `posts/<id>/`. `<id>` names the post: lowercase letters, digits and hyphens, at most 48 characters, unique in the repository, for example `daily-tarot-launch`.
2. Write `post.json`, `zh.md` and `en.md` in the formats below, replace `cover.webp` with your own, and add `video.webm` and `images/` if you want them. The pictures and video in the template are examples only; do not submit them as they are.
3. Check it locally: `node scripts/check-post.mjs editorial/posts/<id>` (checking a video needs ffmpeg).
4. Open a PR and fill in the template. One post per PR, touching only your own directory. The PR check validates every item; when it fails, the problems are marked on the files. Fix them and push again.
5. Editors review the content, your rights to it and every external link against the [review standards](#review-standards), and decide whether the post goes into the hero carousel. The merge time is the go-live time of a post without `starts`.

**What you may change**: a developer's PR may only add or change files in `editorial/posts/<id>/`. Collections, the layout, scripts and other directories are kept by the market team, and the PR check rejects changes to them.

**Posts we do not accept**: see the [review standards](#review-standards); we also turn down posts whose package is not in the market, is blocked or carries a warning tag, files that do not meet the specs, and PRs that contain other changes.

**To join a collection**: open an issue and choose "Join a collection". Give the package name, the collection id and your reason.

## Going live and coming down

Times are stored in UTC. Write them to the minute with a time zone: `2027-01-01T20:00+08:00` or `2027-01-01T12:00Z`. Both are optional:

- Without `starts`, the post goes live when the first sync after the merge sees it (recorded in `state.json`).
- Without `ends`, it stays up for **30 days** from going live.

| Case | When it comes down | How |
|---|---|---|
| It expires | The first sync after `ends`; clients reading old data while offline also hide it at `ends` | Nothing to do |
| Renewal | 7 days before it ends, a bot opens a `[renew] <post id>` issue mentioning the author | Reply there with the new end time; an editor opens a PR that changes `ends`. You can also open a "Renew a post" issue yourself. Editors may change `starts` / `ends` at any time |
| The developer wants to end it early | The next sync after the merge | Open a PR that changes `ends`, or deletes the whole directory |
| The package is blocked, gets a warning tag, or leaves the market | Skipped automatically by the next sync | Nothing to do; the post comes back if the package is restored |
| Urgent removal by the market team | Run a sync by hand right after the merge; clients see it within about 15 minutes | A PR that deletes the directory (or removes it from `heroes`); after the merge, run "Sync catalog and discussions" by hand in Actions |
| Cleanup | On the 1st of each month, once a post has been down for 30 days | The "Clean up expired posts" Action deletes the directory, removes it from `heroes` and `state.json`, and commits. The content stays in git history |

**At most 2 posts per extension are up at once.** The PR check compares the time windows and fails when a post would make a third; if publishing ever finds more (say, a post without times merged late), the two that went live most recently win and the rest wait until one ends.

Posts in the hero carousel follow `starts` and `ends` too.

## A post's directory

```
posts/<id>/
  post.json        required: the package or the author, kind, optional start and end times
  zh.md            required: Chinese text
  en.md            required: English text
  ja.md …          optional: other languages (zh-Hant, ja, ko, fr, de, es-419, pt-BR, it, ru); a missing zh-Hant falls back to zh, the others to en
  cover.webp       required: the cover, used by the card, the top of the article and the hero
  video.webm       optional: a muted looping video, played only in the hero carousel
  images/*.webp    optional: pictures in the article
  avatar.webp      required for a post without a package: the author's avatar
```

Unknown files fail the check. The repository does not transcode or compress anything; it only accepts finished files that meet the specs, and it does not fill in pictures from the package's screenshots.

### `post.json`

About an extension:

```json
{
  "package": "cortico-world-daily-tarot",
  "kind": "event",
  "starts": "2027-01-01T20:00+08:00",
  "ends": "2027-01-31T23:59+08:00"
}
```

Standing alone, without a package (a roundup of ways to play, a creator's notes):

```json
{
  "author": { "name": "Some Studio" },
  "kind": "story"
}
```

| Field | Required | Meaning |
|---|---|---|
| `package` | One of the two | The package the post is about (npm name); it must already be in the market. The byline and avatar come from the package, and the article has install buttons at the top right and at the end |
| `author` | One of the two | For a post without a package: `name` (up to 40 characters), plus an `avatar.webp`. The byline looks the same but has no install button, and there is no extension card at the end |
| `kind` | Yes | `story` (an introduction or feature) or `event` (an event; the card and article show when it ends in the reader's local time) |
| `starts` | No | Go-live time, to the minute with a time zone; without it, the first sync after the merge. Newer posts come first in "Happening now" |
| `ends` | No | When it comes down, same format; without it, 30 days after going live |

### `<language>.md`

Three fields sit between the opening `---` lines, one `key: value` per line; the Markdown body follows.

```markdown
---
title: Read tarot with Coo
summary: 78 Rider–Waite cards and 16 spreads, read together with Coo.
eyebrow: First look
---

Say "daily tarot" in chat and the table is set.

## How to play

1. Shuffle: by your own hand
2. Draw: turn a card over and read it with Coo

![The first card](images/card.webp)
```

| Field | Required | Limit | Where it shows |
|---|---|---|---|
| `title` | Yes | 60 characters | The title of the card, the article and the hero |
| `summary` | Yes | 160 characters | The line under the title on the card and the hero |
| `eyebrow` | No | 16 characters | Small text above the hero title, such as "First look" or "Limited time" |

What the body supports:

| Write | Shows as |
|---|---|
| The first paragraph | The lede, set slightly larger |
| Paragraphs separated by blank lines | Paragraphs; line breaks inside one are joined |
| `## Heading` (`###` too) | A heading. Do not use `#`; the title goes in `title` |
| `![caption](images/x.webp)` on its own line | A picture with the caption under it; it must be in this post's `images/` |
| `1. A step` | Numbered steps; the words before a colon are bold |
| `- An item` | A list |
| `> A line` | A quote |
| A two-column table | Key facts (such as dates and how to join); the header row is not shown |

Inline `**bold**` and `` `code` `` keep their words and lose their marks.

**External links** `[text](https://…)` are clickable and open in the system browser; only `https://` is accepted. The PR check lists every link, and an editor approves each one before merging (see the [review standards](#review-standards)). Links in headings and tables keep only their text.

Code blocks, HTML and tables with more than two columns are not supported: the first two fail the check, and HTML shows as plain text.

## Picture and video specs

| File | Format | Size | Bytes |
|---|---|---|---|
| `cover.webp` | WebP | Exactly 1920×1080 | ≤ 250 KB |
| `video.webm` | WebM container, AV1, no audio track | 16:9, at most 1280×720; ≤ 8 s; ≤ 30 fps | ≤ 2 MB |
| `images/*.webp` | WebP | At most 1760 wide and 1120 high | ≤ 250 KB each, at most 12 |
| `avatar.webp` | WebP, square | Exactly 128×128 | ≤ 16 KB |

- The hero shows at about 1.8:1, so a little is cut from the sides; the top of the article is 2:1, so a little is cut from top and bottom. Keep what matters in the middle. The glow behind the hero is taken from the cover.
- The video plays only in the hero, and only the slide on screen downloads its video. Where AV1 cannot play, or the system asks for reduced motion, the cover shows instead, so the cover is best taken from a frame of the video.
- Reference commands (ffmpeg with libaom-av1 and libwebp; some builds need `-strict -2`):

```sh
# Cover: crop any picture to 1920×1080
ffmpeg -i in.png -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080" -c:v libwebp -quality 80 cover.webp
# Video: drop the sound, scale to 1280×720 at 30 fps, 8 seconds
ffmpeg -i in.mp4 -t 8 -an -vf "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=30" -c:v libaom-av1 -crf 36 -b:v 0 -cpu-used 6 -row-mt 1 video.webm
# Article picture
ffmpeg -i shot.png -vf "scale='min(1760,iw)':'min(1120,ih)':force_original_aspect_ratio=decrease" -c:v libwebp -quality 80 images/shot.webp
```

If a file is too large, lower `-quality` (pictures) or raise `-crf` (video).

### Where the specs come from

- **Pixels**: the largest size the client draws, times the screen's pixel ratio. Discover content is at most 1120 CSS pixels wide. Measured in 1920- and 2560-wide windows: the hero is at most 1120×620, the top of the article 880×440, article pictures 880 wide and at most 560 high. The article top and pictures are taken at 2× (1760 wide, 1120 high). The hero at 1.5× needs 1680 wide, so the cover is the standard 1920×1080, which covers both. The video plays only in the hero; 1280×720 is about 1.14× there, motion hides the softness, and it is less than half the bytes.
- **Bytes**: across 156 market screenshots converted to WebP at quality 80 plus 19 post pictures, the median was 0.37 bits per pixel and the 95th percentile 0.88. At 0.88, 1920×1080 is 228 KB and 1760×1120 is 217 KB, so both limits are 250 KB: 95% of pictures fit at quality 80. The seven existing covers (1600×900) are 27–89 KB. For video, gameplay footage in AV1 at 1280×720 measured 1.8 Mbps, 1.8 MB for 8 seconds, so the limit is 2 MB; a slow pan over a still picture measured only 0.16 Mbps.
- **Avatar**: shown like an extension icon at 128×128; of the 121 extension icons in the market up to 128 pixels, the 95th percentile is 7.5 KB and the largest 10 KB, so the limit is 16 KB.
- **Whole post**: no separate number; it is the sum of the limits above (about 5.2 MB) and only guards against files added later.

## Collections (market team)

`collections/<id>.json`; the file name is the collection id:

```json
{
  "title": { "zh": "和 Coo 一起玩", "en": "Play together" },
  "subtitle": { "zh": "牌桌、农场与冒险", "en": "Card tables, farms and adventures" },
  "packages": ["cortico-world-parlor", "cortico-world-homestead", "…"]
}
```

Both zh and en text are required. Packages with a warning tag, blocked ones and ones not in the market are dropped when publishing; a collection with fewer than 3 usable packages is not published. A collection shows only when `layout.json` places it; the same collection can appear in several places with different styles, for example as large-card "Editor's picks".

## Layout (market team)

`layout.json`: the hero carousel is fixed at the top of the page; everything else is a shelf, drawn top to bottom in this order. A shelf type may appear more than once.

```json
{
  "heroes": ["daily-tarot-launch", "parlor"],
  "pages": {
    "discover": [
      { "type": "happening" },
      { "type": "collection", "id": "editors-picks", "style": "tiles" },
      { "type": "packages", "title": { "zh": "Coo 认证", "en": "Coo Certified" }, "style": "tiles", "tint": "#3f7cff",
        "query": { "certified": true, "limit": 12 } },
      { "type": "happening", "kinds": ["event"], "title": { "zh": "限时活动", "en": "Limited-time events" } },
      { "type": "chart", "chart": "hot" },
      { "type": "packages", "title": { "zh": "最近在涨的游戏", "en": "Games on the rise" }, "style": "tiles",
        "query": { "tags": ["game"], "sort": "rising", "limit": 6 } }
    ]
  }
}
```

- `heroes`: the posts in the hero carousel, **in no particular order**: clients shuffle them on every visit to Discover and pick 10 at random when more are live. A post shows only if it is valid and within its time window; a post in the carousel no longer appears in "Happening now".
- The fallback hero is built into the client (an introduction to the market and how to submit). It shows when no developer hero is live, offline too; nothing to set here.
- `pages`: `discover` is the Discover page; `category:<category id>` (for example `category:game`) is reserved for per-category pages, which clients do not show yet.

| Shelf `type` | Source | Other fields | Contents |
|---|---|---|---|
| `happening` | Submitted + automatic | Optional `kinds`: some of `story` / `event` / `update` | Happening now: posts (except hero posts) and releases with notes from the last two weeks |
| `collection` | Editor-picked | `id`; optional `style` (default `lockups`) | One collection |
| `packages` | Automatic | `title` (required); optional `style` (default `lockups`) and `query` | Picked by a query: `query.tags` (has all these tags), `certified`, `official` (when true, only certified / official ones), `sort` (ordered like which chart, default `hot`), `limit` (3–30, default 9). "See all" opens the catalog with the same filters |
| `chart` | Automatic | `chart`: `hot` / `rising` / `new` / `rated`; optional `style` (default `ranked`) | The top of a chart; "See all" opens the charts page |

Any shelf may also have:

- `title` / `subtitle`: replace the default title and subtitle (both zh and en).
- `tint`: a background colour, `#rrggbb`. The shelf sits on a light wash of this colour, and its title takes a little of it; check it in both the light and the dark theme.
- `color`: the colour of the title and of "See all", `#rrggbb`. It is used as is in both themes, so pick one that reads well on light and dark. Without it the title takes a little of the background colour (or the body text colour when there is none) and "See all" uses the theme colour.
- `fallback`: see below.

`style`: `lockups` (two-line compact rows), `tiles` (large cards with a screenshot), `ranked` (three-line rows with a rank).

A shelf with nothing to show (no events, every package in a collection gone) is left out entirely.

**Adding a shelf type**: clients must know it, so it ships with a client release, together with its validation in `scripts/editorial.mjs`. A shelf of a new type may carry a `fallback` (any type in the table above), which clients that have not updated show instead, for example `{ "type": "spotlight", …, "fallback": { "type": "collection", "id": "play" } }`.

## Template

The text, cover, picture and video in `posts/_template/` were made by the market team as an example (directories starting with `_` are not published). Change them to your own.

## Review standards

The floor is the same as [Not accepted](../README.md#不收录的扩展--not-accepted): none of the nine categories listed there may appear in a post, nor may a post introduce, hint at or link to them. Beyond that:

**What a post is about**

1. It relates to an extension or to Cortico / Coopanion itself: introducing an extension, a release, ways to play and tutorials, an event inside an extension, notes on building or making things. A post without a package is about Cortico / Coopanion too.
2. It is true: screenshots and video show the real thing running, and what you say the extension does, it does once installed.
3. You have the rights to the material: you made it or have permission. Material from other people's extensions, and stills from games, films or shows, need permission.

**Not accepted**

4. Prices and selling: price tags, discounts, paid unlocks, tips and payment codes, promotional lines like "free for a limited time".
5. Pulling readers elsewhere: group numbers, DMs, social accounts, QR codes, or any call to leave the market for another platform. Linking to the extension's own repository, documentation or feedback page is fine.
6. Ads: promotion of products, services or brands unrelated to Cortico / Coopanion, including native ads and sponsored content.
7. Competition and put-downs: belittling, comparing against or naming other extensions, authors or AI products; urging people to uninstall someone else's.
8. Flame-bait: politics, regional, gender or fandom fights, and writing that stirs up sides or attacks people.
9. Clickbait and misleading claims: overstating features, or using "official", "certified", or the name of Pal AI Lab / Cortico / Coopanion without being so.

**External links**

10. `https://` only, and the page must be what the text says. Fine to link: the extension's repository, documentation, changelog and feedback page, and an event's rules. Not accepted: download sites and file lockers, URL shorteners, links with referral parameters, pages behind a login or paywall, and anything under points 4–8.

**Editor's checklist**

- [ ] The post relates to an extension or Cortico / Coopanion, and the package or author named is the submitter's own (confirm when the PR check flags it)
- [ ] Nothing from points 4–9, and none of the nine categories in "Not accepted"
- [ ] Every external link opened and checked against point 10
- [ ] Pictures and video are real and licensed, and the cover's subject is not hidden by the title on the lower left
- [ ] Sensible start and end times; at most 2 posts per extension at once (the PR check counts)

Posts that break these are not merged, and posts already up may come down at any time. Authors who break them repeatedly will not have further posts accepted.
