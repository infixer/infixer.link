import { env } from 'cloudflare:workers';
import { loadHome } from '#lib/server/views.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => loadHome(env.DB, url);
