import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { hasOg } from '#lib/server/og.ts';
import { loadPage } from '#lib/server/page-data.ts';
import { pathToTitle, titleToPath } from '#lib/title.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const requested = pathToTitle(params.title);
	// 編集側はエディタが本文を描くので HTML は作らない
	const [page, og] = await Promise.all([
		loadPage(env.DB, requested, { html: false }),
		hasOg(env.MEDIA, requested)
	]);
	if (page.exists && page.title !== requested) redirect(308, titleToPath(page.title));
	return { ...page, og };
};
