import { renderHtml } from '../markup/index.ts';
import { isDaily, normalizeTitle, shiftDaily, titleKey } from '../title.ts';
import { getPageView, type PageRef, type TwoHopGroup } from './db.ts';

export type PageData = {
	title: string;
	exists: boolean;
	html: string;
	body: string;
	rev: string | null;
	updatedAt: number | null;
	backlinks: PageRef[];
	twoHop: TwoHopGroup[];
	daily: {
		/** 実在する前後の日付ページ（公開側で使う） */
		prev: string | null;
		next: string | null;
		/** 暦上の前日・翌日（編集側で使う） */
		prevDay: string;
		nextDay: string;
	} | null;
};

export async function loadPage(db: D1Database, rawTitle: string): Promise<PageData> {
	const requested = normalizeTitle(rawTitle);
	const daily = isDaily(requested);
	const view = await getPageView(db, titleKey(requested), daily);
	const page = view.page;

	return {
		title: page?.title ?? requested,
		exists: page !== null,
		html: page ? renderHtml(page.body, { exists: (k) => view.existing.has(k) }) : '',
		body: page?.body ?? '',
		rev: page?.rev ?? null,
		updatedAt: page?.updated_at ?? null,
		backlinks: view.backlinks,
		twoHop: view.twoHop,
		daily: daily
			? {
					prev: view.prevDaily,
					next: view.nextDaily,
					prevDay: shiftDaily(requested, -1)!,
					nextDay: shiftDaily(requested, 1)!
				}
			: null
	};
}
