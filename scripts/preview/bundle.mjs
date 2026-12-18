import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// 和 Coopanion scripts/stage.ts 使用同一份窗口源码、样式入口和锁定的构建依赖。
export async function renderer(path) {
  const cwd = resolve(path);
  const require = createRequire(join(cwd, 'package.json'));
  const { version } = require('./package.json');
  const css = execFileSync(
    process.execPath,
    [join(cwd, 'node_modules/@tailwindcss/cli/dist/index.mjs'), '-i', '-', '--minify'],
    {
      cwd,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      input: [
        ...['styles.css', 'companion.css'].map((file) => '@import "./console/' + file + '";'),
        '@source "./console";',
      ].join('\n'),
    },
  );
  const result = await require('esbuild').build({
    stdin: { contents: readFileSync(new URL('client.js', import.meta.url), 'utf8'), resolveDir: cwd },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    jsx: 'automatic',
    loader: { '.webp': 'dataurl', '.css': 'empty' },
    // 只有发现页的发布时间和榜单使用快照时间。窗口交互继续使用浏览器时钟。
    plugins: [
      {
        name: 'market-clock',
        setup(build) {
          build.onLoad({ filter: /[\\/]storefront[\\/]index\.ts$/ }, ({ path }) => ({
            contents:
              'const Date = class extends globalThis.Date { static now() { return globalThis.previewNow; } };\n' +
              readFileSync(path, 'utf8'),
            loader: 'ts',
          }));
        },
      },
    ],
    define: {
      COOPANION_VERSION: JSON.stringify(version),
      COOPANION_CHANNEL: '"github"',
      'process.env.NODE_ENV': '"production"',
    },
  });
  const bundle = result.outputFiles[0].text;
  return readFileSync(new URL('page.html', import.meta.url), 'utf8')
    .replace('/*CSS*/', () => css)
    .replace('/*BUNDLE*/', () => bundle);
}
