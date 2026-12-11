/**
 * OGP 画像を手元（Node）で作る。共通画像 static/og.png の作成と、デザインの確認用。
 *   node scripts/og-image.ts                       → static/og.png（サイト共通）
 *   node scripts/og-image.ts "タイトル" out.png     → ページと同じ形式の画像
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { SITE_NAME } from '../src/lib/config.ts';
import { loadGoogleFont } from '../src/lib/og/font.ts';
import { glyphs, initOg, renderOgPng, toDataUrl } from '../src/lib/og/template.ts';

const require = createRequire(import.meta.url);
await initOg(
	await readFile(require.resolve('satori/layout.wasm')),
	await readFile(require.resolve('@resvg/resvg-wasm/index_bg.wasm'))
);

const [title = SITE_NAME, out = 'static/og.png'] = process.argv.slice(2);
// サイト共通の画像は中央がドメインなので、右下のドメインは出さない
const domain = title === SITE_NAME ? null : SITE_NAME;

const avatarBytes = await readFile(new URL('../static/avatar.jpg', import.meta.url));
const png = await renderOgPng(title, domain, {
	bold: await loadGoogleFont(glyphs(title), 700),
	regular: await loadGoogleFont(glyphs(SITE_NAME), 400),
	avatar: toDataUrl(avatarBytes.buffer as ArrayBuffer, 'image/jpeg')
});
await writeFile(out, png);
console.log(`${out}（${png.length} bytes）`);
