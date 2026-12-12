/**
 * 編集ホストをホーム画面に置くとき（PWA）のアイコンを static/icons/ に作る。
 *   node scripts/pwa-icons.ts
 * 元はアバター（static/avatar.jpg）。maskable は端末ごとに丸や角丸に切られるので、余白を付ける。
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const root = join(import.meta.dirname, '..');
const avatar = join(root, 'static/avatar.jpg');
const out = join(root, 'static/icons');
/** アバターの背景（白）に合わせる */
const BACKGROUND = '#ffffff';

mkdirSync(out, { recursive: true });
for (const [name, size] of [
	['apple-touch-icon.png', 180],
	['icon-192.png', 192],
	['icon-512.png', 512]
] as const) {
	await sharp(avatar).resize(size, size).png().toFile(join(out, name));
}
// maskable：大事な部分が収まる円（直径 80%）より内側に置く
const inner = Math.round(512 * 0.72);
await sharp({ create: { width: 512, height: 512, channels: 3, background: BACKGROUND } })
	.composite([
		{ input: await sharp(avatar).resize(inner, inner).png().toBuffer(), gravity: 'center' }
	])
	.png()
	.toFile(join(out, 'icon-maskable-512.png'));
console.log('static/icons/ に作りました');
