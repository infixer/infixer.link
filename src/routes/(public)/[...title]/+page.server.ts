import { env } from 'cloudflare:workers';
import { error, redirect } from '@sveltejs/kit';
import { loadPage } from '#lib/server/page-data.ts';
import { pathToTitle, titleToPath } from '#lib/title.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const requested = pathToTitle(params.title);
	const page = await loadPage(env.DB, requested);

	// 本文もリンクもないページは存在しない扱い
	if (!page.exists && page.backlinks.length === 0) error(404, 'Not Found');

	// 表記ゆれ（大文字小文字・_ と空白）は正規の URL に寄せる
	if (page.exists && page.title !== requested) redirect(308, titleToPath(page.title));

	return page;
};
