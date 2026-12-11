import { env } from 'cloudflare:workers';
import { hasOg } from '#lib/server/og.ts';
import { loadCalendar } from '#lib/server/views.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const data = await loadCalendar(env.DB, params.date, { html: false });
	const og = data.day ? await hasOg(env.MEDIA, data.day.title) : true;
	return { ...data, og };
};
