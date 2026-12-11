import { env } from 'cloudflare:workers';
import { listRecent } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({
	recent: await listRecent(env.DB, 100)
});
