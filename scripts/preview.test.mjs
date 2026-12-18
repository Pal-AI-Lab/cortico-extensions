import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root, readJson, loadIndex } from './lib.mjs';
import { packageCheck } from './editorial.mjs';
import { build, html, preview } from './preview.mjs';

test('article previews ignore scheduling, layout applies it and keeps heroes separate', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'market-preview-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const post = join(dir, 'posts', 'story');
  cpSync(join(root, 'editorial/posts/_template'), post, { recursive: true });
  rmSync(join(post, 'video.webm'), { force: true });
  const catalog = readJson('catalog.json');
  const check = packageCheck(loadIndex(), catalog);
  const packages = Object.keys(catalog.packages)
    .filter((n) => !check(n))
    .slice(0, 3);
  const json = (path, data) => writeFileSync(join(dir, path), JSON.stringify(data));
  json('posts/story/post.json', {
    package: packages[0],
    kind: 'story',
    starts: '2027-01-01T00:00Z',
    ends: '2027-01-02T00:00Z',
  });
  mkdirSync(join(dir, 'collections'));
  const title = { zh: '阅读', en: 'Reading' };
  json('collections/books.json', { title, subtitle: title, packages });
  json('layout.json', {
    heroes: ['story'],
    pages: {
      discover: [
        { type: 'happening', kinds: ['story'] },
        { type: 'collection', id: 'books', style: 'tiles' },
      ],
    },
  });
  const before = new Date('2026-12-31T00:00Z');
  const single = build(dir, 'post-story', before);
  assert.equal(single.shelves.length, 0);
  assert.match(single.posts[0].images['images/example.webp'], /^data:image\/webp;base64,/);
  assert.deepEqual(preview(post, before), single);
  assert.deepEqual(preview(join(post, 'post.json'), before), single);
  const collection = preview(join(dir, 'collections', 'books.json'), before);
  assert.equal(collection.posts.length, 0);
  assert.equal(collection.shelves[0].style, 'tiles');
  assert.deepEqual(collection.shelves[0].packages, packages);
  assert.equal(build(dir, 'layout', before).posts.length, 0);
  const during = new Date('2027-01-01T00:00Z');
  const page = preview(join(dir, 'layout.json'), during);
  assert.deepEqual(preview(dir, during), page);
  assert.deepEqual(page.shelves[1].packages, packages);
  assert.deepEqual(
    page.posts.map((p) => p.id),
    page.heroes,
  );
  assert.equal(build(dir, 'layout', new Date('2027-01-02T00:00Z')).posts.length, 0);
});

test('post text cannot end the data script', () => {
  const page = html({ title: '</script><script>alert(1)</script>' }, '<script>/*DATA*/</script>');
  assert.equal(page.match(/<\/script>/g).length, 1);
  assert.ok(page.includes('\\u003c/script>'));
});
