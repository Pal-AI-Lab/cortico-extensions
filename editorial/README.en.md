# Editorial content for the market

[中文](README.md)

The market's Discover page opens with a hero carousel, followed by rows of shelves; each category also has a page of its own, with shelves only. Shelf content comes from three sources:

| Source | Who | How a change goes live | Used in |
|---|---|---|---|
| **Submitted** | Developers send a PR (`posts/`); the market team reviews it | Published by the next sync after the merge | The hero carousel (the market team picks from posts) and "Happening now" |
| **Editor-picked** | The market team picks packages (collection shelves in `shelves/`); developers can ask to join by opening an issue | Same | Collection shelves, drawn as compact rows, large cards or a ranked list |
| **Automatic** | Computed from market data; the market team only decides whether and where a shelf appears | Recomputed on every sync | Charts, rows picked by a query (such as "Coo Certified" or "Games on the rise"). Posts always come from developers; the market never makes them up |

| Directory / file | Kept by | Contents |
|---|---|---|
| `posts/<id>/` | Developers (PR) | One post: a card in "Happening now" and the article it opens; a chosen post also appears in the hero carousel. It can be about an extension, or stand alone as pictures and text |
| `shelves/<id>.json` | Market team | One shelf: its look and its contents (hand-picked packages, a query, a chart or Happening now); pages refer to it by id |
| `layout.json` | Market team | Which posts the hero carousel shows, and which shelves each page shows from top to bottom |
| `state.json` | Action | When a sync first saw each post, and whether its renewal reminder went out; do not edit |

The sync runs every 30 minutes. After a merge into main, the next sync publishes it, and clients see it within about 15 more minutes. No app release is needed.

## How to submit a post (developers)

1. Fork this repository and copy `posts/_template/` to `posts/<id>/`. `<id>` names the post: lowercase letters, digits and hyphens, at most 48 characters, unique in the repository, for example `daily-tarot-launch`.
2. Write `post.json`, `zh.md` and `en.md` in the formats below, replace `cover.webp` with your own, and add `video.webm` and `images/` if you want them. The pictures and video in the template are examples only; do not submit them as they are.
3. Check it locally: `node scripts/check-post.mjs editorial/posts/<id>` (checking a video needs ffmpeg).
4. Open a PR and fill in the template. One post per PR, touching only your own directory. The PR check validates every item; when it fails, the problems are marked on the files. Fix them and push again.
5. Editors review the content, your rights to it and every external link against the [review standards](#review-standards), and decide whether the post goes into the hero carousel. The merge time is the go-live time of a post without `starts`.

**What you may change**: a developer's PR may only add or change files in `editorial/posts/<id>/`. Shelves, the layout, scripts and other directories are kept by the market team, and the PR check rejects changes to them.

**Posts we do not accept**: see the [review standards](#review-standards); we also turn down posts whose package is not in the market, is blocked or carries a warning tag, files that do not meet the specs, and PRs that contain other changes.

**To join a collection**: open an issue and choose "Join a collection". Give the package name, the collection's shelf id and your reason.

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
| Cleanup | Once a day, 7 days after a post comes down | The "Clean up expired posts" Action deletes the directory (within those 7 days an editor can still extend it by changing `ends`), removes it from `heroes`, `eyebrows` and `exempt` in `layout.json`, and commits. Expired posts do not stay in the repository; `history` in `state.json` keeps only what the scheduling rules need (whose post, hero or article, start and end; only for posts that appeared in the market and are not in `exempt`), and drops that too 60 days after the end. The content stays in git history |

### Scheduling rules

Each extension (or, for posts without a package, each author name) counts **heroes and articles separately**; a post is a hero when it is in `heroes` in `layout.json`, otherwise an article:

- **At most one hero and one article up at a time.**
- **A 14-day cooldown**: the next post of the same kind can start 14 days after the previous one ends.
- **At most 30 days in any 60**, so a post stays up at most 30 days; after a full 30-day post, the next waits 30 days after it ends.

The PR check applies these rules (posts already deleted are counted from `history` in `state.json`; a post that appeared in the market and is then deleted or renamed by a pull request is recorded there too, so deleting a post and resubmitting it under another id does not get around them) and names the post a new one clashes with; it also fails when a new post would push out a post already scheduled under the same name (first to start goes first). Publishing uses the same rules and does not publish a post that breaks them; a post that never appeared in the market does not count after it ends. Posts the editors authorize or put up themselves are listed in `exempt` in `layout.json`; they are free of these rules and do not use up anyone's allowance; when an author changes one, the PR check asks the editors to look at its dates.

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

Two fields sit between the opening `---` lines, one `key: value` per line; the Markdown body follows.

```markdown
---
title: Read tarot with Coo
summary: 78 Rider–Waite cards and 16 spreads, read together with Coo.
---

Say "daily tarot" in chat and the table is set.

## How to play

1. **Shuffle**: by your own hand
2. **Draw**: turn a card over and read it with Coo

![The first card](images/card.webp)
```

| Field | Required | Limit | Where it shows |
|---|---|---|---|
| `title` | Yes | 40 wide | The title of the card, the article and the hero |
| `summary` | Yes | 64 wide | The line under the title on the card, the hero and the article |

Limits count **display width**: Chinese, Japanese and Korean characters, full-width symbols and emoji count 2, everything else 1. A title 40 wide is about 40 Latin letters or 20 Chinese characters, a summary 64 wide about 64 letters or 32 characters: at the narrowest window, the hero's title and summary each fit in two lines, and so does the summary on a "Happening now" card. Letters vary in width; when text does not fit, the client ends it with an ellipsis.

The small line above the title on the hero and the article (the eyebrow) is set by the editors, not the author (see [Layout](#layout-market-team)).

The body is read as GitHub-flavored Markdown:

| Write | Shows as |
|---|---|
| The first paragraph | The lede, set slightly larger |
| Paragraphs separated by blank lines | Paragraphs; line breaks inside one are joined (with no space between Chinese characters). Two spaces or a `\` at the end of a line make a line break |
| `## Heading`, `### Section`, `#### Point` | Three heading levels (`#####` and `######` show as `####`); a line followed by `===` or `---` is a `##`. Do not use `#`; the title goes in `title` |
| `**bold**`, `*italic*`, `~~strikethrough~~`, `` `code` `` | As written; `__` and `_` work too |
| `- An item`, `* An item`, `+ An item` | A list; indent two spaces for sub-items, several levels deep; a blank line and an indented paragraph add a second paragraph to the item |
| `1. A step`, `1) A step` | Numbered steps, counting from the first number |
| `- [ ] To do`, `- [x] Done` | A list with checkboxes |
| `> A line` | A quote; a one-paragraph quote is a large centered pull quote. Lists and nested quotes work inside. `> — Someone` starts a new line |
| A table | With a delimiter row (`\|---\|---\|`) the first row is the header; `:--`, `--:` and `:-:` align; at most 6 columns, and a wide table scrolls sideways in its own box. Write `\|` for a pipe inside a cell |
| `---`, `***` or `___` on its own line | A divider |
| `text[^1]` plus `[^1]: the note` on its own line | A footnote: a superscript number in the text that jumps to the note at the end of the article. Notes are numbered in the order they are first marked (the name can be anything, not only a number). Lines indented two spaces after a note continue it, and notes can have links and bold; a note that nothing marks is not shown |
| `$E=mc^2$`; `$$ … $$` on lines of their own, or a ```` ```math ```` fence | A formula in LaTeX (the same syntax as GitHub). `$…$` sits in a line of text and wraps at plus and equals signs when too long; `$$` on lines of their own and ```` ```math ```` stand as their own centered paragraph and scroll sideways if too wide; `$$…$$` in the middle of a paragraph is set large but stays in the line. The opening `$` can't be followed by a space, nor the closing `$` preceded by one or followed by a digit, so "$5 and $10" stays as it is; write `\$` for a dollar sign in text, and use `` $`…`$ `` when the formula itself has a `$`. Formulas become MathML when published (with [Temml](https://temml.org/); its documentation lists the commands), and a formula with a mistake fails the check with its position; no pictures or links inside |
| `![caption](images/x.webp)` on its own line | A picture with the caption under it; it must be in this post's `images/` |
| A backslash, as in `\*` or `\#` | Shows the symbol after it as is |
| `<!-- a comment -->` | Not shown |

**External links** are clickable and open in the system browser; only `https://` is accepted. Write `[text](https://…)` (parentheses in the address are fine), `[text][name]` with a line `[name]: https://…`, `<https://…>`, or a bare `https://…`. The PR check lists every link, and an editor approves each one before merging (see the [review standards](#review-standards)).

**Not supported; the check fails**: code blocks (other than ```` ```math ````), formulas with mistakes, video or animation in the body (video plays in the hero only), pictures from elsewhere or not in WebP, a picture in the middle of a paragraph, links that are not `https://`, a level-one `#` heading, tables with more than 6 columns. The body has no moving content or embeds for now (a video site link is just a link).

**Anything else shows as plain text**: HTML tags, `:emoji-codes:` and the like. Authors are responsible for their text; compare with the template before writing.

## Picture and video specs

| File | Format | Size | Bytes |
|---|---|---|---|
| `cover.webp` | WebP | Exactly 1920×1080 | ≤ 250 KB |
| `video.webm` | WebM container, AV1, no audio track | 16:9, at most 1280×720; ≤ 8 s; ≤ 30 fps | ≤ 2 MB |
| `images/*.webp` | WebP | At most 1760 wide and 1120 high | ≤ 250 KB each, at most 12 |
| `avatar.webp` | WebP, square | Exactly 128×128 | ≤ 16 KB |

- The cover shows in three places, each cropped differently (measured in settings windows from 880 to 1920 wide): the hero at about 1.8:1 loses only a few pixels at the top and bottom; the top of the article at 2:1 to 2.5:1 loses some of the top and bottom; a "Happening now" card at 1.4:1 to 1.75:1 loses some of each side. **The part all three show at every window width is about 216–1704 across and 95–858 down** (in 1920×1080 coordinates). The hero's title sits on the lower left, the article's on the lower half. The glow behind the hero is taken from the cover.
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
- **Whole post**: no separate number; it is the sum of the limits above (about 5.5 MB) and only guards against files added later.
- **Text**: each language's `.md` file is at most 32 KB (about 5,000 English words), and its article is at most 64 KB once converted for the client. Every client downloads the full text of every live post; the first posts are 1.5–3 KB per language and a formula is about 1 KB, so only dozens of formulas or very long tables come near it.

## Shelves (market team)

Each shelf is one file, `shelves/<id>.json`; the file name is the shelf id (lowercase letters, digits and hyphens). A shelf is defined once, look and contents together, and any page that wants it lists its id in `layout.json`; the same shelf can sit on Discover and on several category pages at once.

```json
{
  "type": "collection",
  "title": { "zh": "和 Coo 一起玩", "en": "Play together" },
  "subtitle": { "zh": "牌桌、农场与冒险", "en": "Card tables, farms and adventures" },
  "style": "tiles",
  "packages": ["cortico-world-parlor", "cortico-world-homestead", "…"]
}
```

| `type` | Source | Other fields | Contents |
|---|---|---|---|
| `happening` | Submitted | Optional `kinds`: some of `story` / `event` | Happening now: posts from developers (except those in the hero carousel). Nothing is generated; with no live post the row is left out |
| `collection` | Editor-picked | `title` (required), `packages` (at least 3 usable) | A collection: a hand-picked row of packages, in the order written |
| `packages` | Automatic | `title` (required), `query` | Picked by a query: `query.category` (the packages of one category; ids below), `tags` (has all these tags), `certified`, `official` (when true, only certified / official ones), `sort` (ordered like which chart, default `hot`), `limit` (3–30, default 9). "See all" opens the catalog with the same filters |
| `chart` | Automatic | `chart`: `hot` / `rising` / `new` / `rated` | The top of a chart; "See all" opens the charts page |

Any shelf may also have:

- `title` / `subtitle`: replace the default title and subtitle (both zh and en).
- `style`: `lockups` (two-line compact rows), `tiles` (large cards with a screenshot), `ranked` (three-line rows with a rank). Charts default to `ranked`, everything else to `lockups`.
- `tint`: a background colour, `#rrggbb`. The shelf sits on a light wash of this colour, and its title takes a little of it; check it in both the light and the dark theme.
- `color`: the colour of the title and of "See all", `#rrggbb`. It is used as is in both themes, so pick one that reads well on light and dark. Without it the title takes a little of the background colour (or the body text colour when there is none) and "See all" uses the theme colour.
- `fallback`: the id of another shelf; see below.

Packages with a warning tag, blocked ones and ones not in the market are dropped from collections when publishing; a shelf left with fewer than 3 usable packages is not published. A shelf with nothing to show (no events, every package in a collection gone) is left out entirely. Files whose names start with `_` are drafts and are not published.

**Adding a shelf type**: clients must know it, so it ships with a client release, together with its validation in `scripts/editorial.mjs`. A shelf of a new type may name a `fallback`, which clients that have not updated use instead, for example `{ "type": "spotlight", …, "fallback": "play" }`. A fallback cannot have a fallback of its own.

## Layout (market team)

`layout.json`: which posts the hero carousel shows, and which shelves (by id) each page shows from top to bottom.

```json
{
  "heroes": ["daily-tarot-launch", "parlor"],
  "eyebrows": { "daily-tarot-launch": "new", "parlor": "interview" },
  "exempt": ["market-guide"],
  "pages": {
    "discover": ["happening", "editors-picks", "certified", "events", "hot", "games-rising"],
    "category:game": ["games-rising", "play", "certified"]
  }
}
```

- `heroes`: the posts in the hero carousel, **in no particular order**: clients shuffle them on every visit to Discover and pick 10 at random when more are live. A post shows only if it is valid and within its time window; a post in the carousel no longer appears in "Happening now". Only Discover has the carousel.
- `eyebrows`: post id → eyebrow type. The same eyebrow shows above the hero title, on the "Happening now" card and at the top of the article; a post without one shows its kind (story, event). The types are fixed, and their words in each language live in the client:

  | Type | 中文 | English |
  |---|---|---|
  | `new` | 新上架 | New |
  | `update` | 大更新 | Big update |
  | `guide` | 指南 | Guide |
  | `interview` | 专访 | Interview |
  | `behind` | 幕后 | Making of |
  | `picks` | 编辑精选 | Editors' pick |
  | `collab` | 联动 | Collab |

  For a new type, add its words to the client first (`eyebrows` in `storefront/strings*.ts`), then add it to `EYEBROWS` in `scripts/editorial.mjs`.
- `exempt`: posts the editors authorize or put up themselves; the [scheduling rules](#scheduling-rules) do not apply to them (such as a market guide up for a year).
- The fallback hero is built into the client (an introduction to the market and how to submit). It shows when no developer hero is live, offline too; nothing to set here.
- `pages`: `discover` is the Discover page; `category:<category id>` is the page a category opens on the categories page. Category ids are the ids under `categories` in `index.json` (each category's tags are in [TAGS.md](../TAGS.md#categories)), plus `other` (packages in no category). A category page not listed here gets three default rows from the client: popular, rising and new. A shelf can sit on several pages, but only once on each.
- A shelf placed on a category page is not narrowed to that category: for "popular in this category", write a `packages` shelf whose `query.category` is that category.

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
- [ ] Sensible start and end times that follow the [scheduling rules](#scheduling-rules) (the PR check counts); exceptions go in `exempt`

Posts that break these are not merged, and posts already up may come down at any time. Authors who break them repeatedly will not have further posts accepted.
