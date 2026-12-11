import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { ogObjectKey } from '#lib/server/og.ts';
import { pathToTitle } from '#lib/title.ts';
import type { RequestHandler } from './$types';

/**
 * ページの OGP 画像（/og/ページ名.png）。
 * 画像は編集画面で保存したときにブラウザが作って R2 に置く。まだ無ければサイト共通の画像へ。
 */
export const GET: RequestHandler = async ({ params }) => {
	if (!params.path.endsWith('.png')) error(404, 'Not Found');
	const title = pathToTitle(params.path.slice(0, -'.png'.length));
	const object = await env.MEDIA.get(ogObjectKey(title));
	if (!object) {
		return new Response(null, {
			status: 302,
			headers: { location: '/og.png', 'cache-control': 'public, max-age=300' }
		});
	}
	return new Response(object.body, {
		headers: {
			'content-type': 'image/png',
			'cache-control': 'public, max-age=86400',
			etag: object.httpEtag
		}
	});
};
