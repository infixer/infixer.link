import { env } from 'cloudflare:workers';
import { loadSearch } from '#lib/server/views.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) =>
	loadSearch(env.DB, url.searchParams.get('q') ?? '');
