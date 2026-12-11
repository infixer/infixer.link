import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { nowMinuteLabel } from '#lib/server/date.ts';
import { freeTitle } from '#lib/server/db.ts';
import { loadHome } from '#lib/server/views.ts';
import { UNTITLED_PREFIX, titleToPath } from '#lib/title.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => loadHome(env.DB, url);

export const actions: Actions = {
	/**
	 * タイトルなしで新しいページを開く（仮の名前は「無題 2026-12-11 20:30」）。
	 * ページは書きはじめたときに作られるので、何も書かずに離れれば何も残らない。
	 */
	new: async () => {
		redirect(303, titleToPath(await freeTitle(env.DB, UNTITLED_PREFIX + nowMinuteLabel())));
	}
};
