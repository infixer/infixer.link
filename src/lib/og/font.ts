import { OG_FONT_FAMILY } from './constants.ts';

/**
 * Google Fonts から、指定した文字だけのサブセットを TTF で取る。
 * ブラウザから呼ぶと WOFF2（satori が読めない）が返るので、ブラウザからは /api/og/font 経由で使う。
 */
export async function loadGoogleFont(text: string, weight: 400 | 700): Promise<ArrayBuffer> {
	const family = OG_FONT_FAMILY.replaceAll(' ', '+');
	const cssUrl = `https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&text=${encodeURIComponent(text)}`;
	const css = await (await fetch(cssUrl)).text();
	const src = /src: url\((.+?)\) format\('(?:opentype|truetype)'\)/.exec(css)?.[1];
	if (!src) throw new Error('Google Fonts: TTF が見つからない');
	const res = await fetch(src);
	if (!res.ok) throw new Error(`Google Fonts: ${res.status}`);
	return res.arrayBuffer();
}
