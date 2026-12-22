import { env } from 'cloudflare:workers';
import { loadFeed } from '#lib/server/feed.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) =>
	new Response(await loadFeed(env.DB, url.origin), {
		headers: {
			'content-type': 'application/rss+xml; charset=utf-8',
			'cache-control': 'public, max-age=900'
		}
	});
