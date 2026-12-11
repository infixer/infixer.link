import { env } from 'cloudflare:workers';
import { loadCalendar } from '#lib/server/views.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) =>
	loadCalendar(env.DB, params.date, { html: false });
