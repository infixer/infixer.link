/**
 * ブラウザ（Web Worker）で OGP 画像を作って R2 に保存する。
 * Workers の無料プランは 1 リクエスト CPU 10ms なので、重い描画はサーバーでせず手元でやる。
 */
import layoutWasmUrl from 'satori/layout.wasm?url';
import resvgWasmUrl from '@resvg/resvg-wasm/index_bg.wasm?url';
import { SITE_NAME } from '../config.ts';
import { glyphs, initOg, renderOgPng, toDataUrl } from './template.ts';

async function font(text: string, weight: 400 | 700): Promise<ArrayBuffer> {
	const res = await fetch(`/api/og/font?weight=${weight}&text=${encodeURIComponent(glyphs(text))}`);
	if (!res.ok) throw new Error(`font: ${res.status}`);
	return res.arrayBuffer();
}

async function avatar(): Promise<string | null> {
	const res = await fetch('/avatar.jpg');
	return res.ok ? toDataUrl(await res.arrayBuffer(), 'image/jpeg') : null;
}

export async function generateOg(title: string): Promise<void> {
	await initOg(fetch(layoutWasmUrl), fetch(resvgWasmUrl));
	const [bold, regular, avatarUrl] = await Promise.all([
		font(title, 700),
		font(SITE_NAME, 400),
		avatar()
	]);
	const png = await renderOgPng(title, SITE_NAME, { bold, regular, avatar: avatarUrl });
	const res = await fetch(`/api/og?title=${encodeURIComponent(title)}`, {
		method: 'PUT',
		headers: { 'content-type': 'image/png' },
		body: new Uint8Array(png)
	});
	if (!res.ok) throw new Error(`upload: ${res.status}`);
}
