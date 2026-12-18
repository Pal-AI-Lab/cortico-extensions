import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// 和 Coopanion scripts/stage.ts 使用同一份窗口源码、样式入口和锁定的构建依赖。
export function renderer(path) {
  const cwd = resolve(path);
  const require = createRequire(join(cwd,'package.json'));
  const {version} = require('./package.json');
  const css = execFileSync(process.execPath, [
    join(cwd,'node_modules/@tailwindcss/cli/dist/index.mjs'), '-i','-','--minify',
  ], {cwd, encoding:'utf8', maxBuffer:16*1024*1024, input:[
    ...['styles.css','features/home/home.css','features/chat/chat.css','companion.css']
      .map(file=>'@import "./console/'+file+'";'),
    '@source "./console";',
    '@source "./packages/cortico-world-desktop-pet/src/webui";',
  ].join('\n')});
  const bundle = require('esbuild').buildSync({
    stdin:{contents:readFileSync(new URL('preview-client.js',import.meta.url),'utf8'),resolveDir:cwd},
    banner:{js:'var previewNow = Date.now;'}, bundle:true, write:false, format:'iife', platform:'browser', target:'es2022', minify:true,
    jsx:'automatic', loader:{'.webp':'dataurl','.css':'empty'},
    define:{'Date.now':'previewNow',COOPANION_VERSION:JSON.stringify(version),COOPANION_CHANNEL:'"github"','process.env.NODE_ENV':'"production"'},
  }).outputFiles[0].text;
  return readFileSync(new URL('preview.html',import.meta.url),'utf8')
    .replace('/*CSS*/',()=>css).replace('/*BUNDLE*/',()=>bundle);
}
