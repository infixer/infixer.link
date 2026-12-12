/**
 * ファビコンと、編集ホストをホーム画面に置くとき（PWA）のアイコンを作る。
 *   node scripts/pwa-icons.ts
 * 元はアバター（static/avatar.jpg）。
 * - ファビコン（static/favicon.ico と static/icons/favicon-192.png）は丸く切り抜く（OGP 画像のアバターと同じ形）
 * - maskable は端末ごとに丸や角丸に切られるので、余白を付ける
 */
import { mkdirSync, writeFileSync } from 'node:fs';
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

// ファビコン：大きく丸く切り抜いてから縮める（縁がなめらかになる）
const round = await sharp(avatar)
	.resize(512, 512)
	.ensureAlpha()
	.composite([
		{
			input: Buffer.from('<svg width="512" height="512"><circle cx="256" cy="256" r="256"/></svg>'),
			blend: 'dest-in'
		}
	])
	.png()
	.toBuffer();
const roundPng = (size: number) => sharp(round).resize(size, size).png().toBuffer();
await sharp(await roundPng(192)).toFile(join(out, 'favicon-192.png'));
writeFileSync(
	join(root, 'static/favicon.ico'),
	ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await roundPng(size) }))))
);
console.log('static/favicon.ico と static/icons/ に作りました');

/** PNG をそのまま入れた ICO（Vista 以降のブラウザはすべて読める） */
function ico(images: { size: number; png: Buffer }[]): Buffer {
	const header = Buffer.alloc(6 + 16 * images.length);
	header.writeUInt16LE(0, 0);
	header.writeUInt16LE(1, 2); // 1 = アイコン
	header.writeUInt16LE(images.length, 4);
	let offset = header.length;
	for (const [i, { size, png }] of images.entries()) {
		const entry = 6 + 16 * i;
		header.writeUInt8(size % 256, entry); // 256 は 0 と書く
		header.writeUInt8(size % 256, entry + 1);
		header.writeUInt16LE(1, entry + 4); // カラープレーン
		header.writeUInt16LE(32, entry + 6); // 1 ピクセルのビット数
		header.writeUInt32LE(png.length, entry + 8);
		header.writeUInt32LE(offset, entry + 12);
		offset += png.length;
	}
	return Buffer.concat([header, ...images.map((image) => image.png)]);
}
