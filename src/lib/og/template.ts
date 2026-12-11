/**
 * OGP 画像のデザイン（infixer.net と同じ）。
 * 1200×630、暗い背景の中央にタイトル、左下にアバター、右下にドメイン。
 * satori で SVG にして resvg で PNG にする。ブラウザ（Web Worker）と Node（scripts/）の両方で使う。
 */
import satori, { init as initSatori } from 'satori/standalone';
import { Resvg, initWasm as initResvg, type InitInput } from '@resvg/resvg-wasm';

import { OG_FONT_FAMILY, OG_HEIGHT, OG_WIDTH } from './constants.ts';

export type OgAssets = {
	/** タイトル用（700）。タイトルに使う文字だけのサブセットでよい */
	bold: ArrayBuffer;
	/** ドメイン用（400） */
	regular: ArrayBuffer;
	/** data: URL */
	avatar: string | null;
};

let ready: Promise<void> | undefined;

/** wasm の読み込み（1 回だけ） */
export function initOg(layoutWasm: InitInput, resvgWasm: InitInput): Promise<void> {
	ready ??= Promise.all([
		initSatori(layoutWasm as Parameters<typeof initSatori>[0]),
		initResvg(resvgWasm)
	]).then(() => undefined);
	return ready;
}

type Node = { type: string; props: Record<string, unknown> };

const el = (
	type: string,
	style: Record<string, unknown>,
	children?: Node | Node[] | string,
	attrs: Record<string, unknown> = {}
): Node => ({ type, props: { ...attrs, style, children } });

const MAX_TITLE = 90;
/** 余白。satori の箱は content-box なので、幅・高さから余白を引いておく */
const PAD = 60;

function tree(title: string, domain: string | null, avatar: string | null): Node {
	const text = title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE)}…` : title;
	return el(
		'div',
		{
			display: 'flex',
			flexDirection: 'column',
			width: OG_WIDTH - PAD * 2,
			height: OG_HEIGHT - PAD * 2,
			padding: PAD,
			color: '#ffffff',
			backgroundColor: '#363333',
			fontFamily: OG_FONT_FAMILY
		},
		[
			el(
				'div',
				{
					display: 'flex',
					flexGrow: 1,
					width: '100%',
					alignItems: 'center',
					justifyContent: 'center'
				},
				el(
					'div',
					{
						display: 'flex',
						width: '100%',
						justifyContent: 'center',
						textAlign: 'center',
						fontSize: text.length > 60 ? 48 : 56,
						fontWeight: 700,
						lineHeight: 1.4
					},
					text
				)
			),
			el(
				'div',
				{
					display: 'flex',
					width: '100%',
					height: 80,
					flexShrink: 0,
					alignItems: 'center',
					justifyContent: 'space-between'
				},
				[
					avatar
						? el(
								'img',
								{ width: 80, height: 80, borderRadius: 9999, backgroundColor: '#ffffff' },
								undefined,
								{ src: avatar, width: 80, height: 80 }
							)
						: el('div', { display: 'flex' }),
					domain
						? el('div', { display: 'flex', fontSize: 32, fontWeight: 400 }, domain)
						: el('div', { display: 'flex' })
				]
			)
		]
	);
}

/** 画像に使う文字（フォントのサブセット用） */
export function glyphs(text: string): string {
	return [...new Set(text)].join('');
}

export async function renderOgPng(
	title: string,
	domain: string | null,
	assets: OgAssets
): Promise<Uint8Array> {
	const svg = await satori(tree(title, domain, assets.avatar) as never, {
		width: OG_WIDTH,
		height: OG_HEIGHT,
		fonts: [
			{ name: OG_FONT_FAMILY, data: assets.bold, weight: 700, style: 'normal' },
			{ name: OG_FONT_FAMILY, data: assets.regular, weight: 400, style: 'normal' }
		]
	});
	const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: OG_WIDTH } });
	try {
		return resvg.render().asPng();
	} finally {
		resvg.free();
	}
}

export function toDataUrl(bytes: ArrayBuffer, mime: string): string {
	const view = new Uint8Array(bytes);
	let binary = '';
	for (let i = 0; i < view.length; i += 0x8000) {
		binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
	}
	return `data:${mime};base64,${btoa(binary)}`;
}
