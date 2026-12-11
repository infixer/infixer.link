import { redirect } from '@sveltejs/kit';
import { titleToPath, todayTitle } from '#lib/title.ts';
import type { PageServerLoad } from './$types';

// 編集ホストのトップ = 今日の日付ページ
export const load: PageServerLoad = () => {
	redirect(307, titleToPath(todayTitle()));
};
