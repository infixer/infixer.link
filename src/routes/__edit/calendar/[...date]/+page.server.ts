import { env } from 'cloudflare:workers';
import { loadCalendar } from '#lib/server/views.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	return loadCalendar(env.DB, params.date, { html: false });
};
