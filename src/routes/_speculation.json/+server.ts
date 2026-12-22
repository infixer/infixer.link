import { FEED_PATH } from '#lib/config.ts';
import type { RequestHandler } from './$types';

/** Speculation-Rules ヘッダ（hooks.server.ts）から参照される。リンクにホバーしたら先読みする */
const rules = {
	prerender: [
		{
			where: {
				and: [
					{ href_matches: '/*' },
					{ not: { href_matches: '/_app/*' } },
					{ not: { href_matches: FEED_PATH } }
				]
			},
			eagerness: 'moderate'
		}
	]
};

export const GET: RequestHandler = () =>
	new Response(JSON.stringify(rules), {
		headers: {
			'content-type': 'application/speculationrules+json',
			'cache-control': 'public, max-age=86400'
		}
	});
