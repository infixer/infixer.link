import type { Card, TwoHopGroup } from '../cards.ts';
import { renderHtml } from '../markup/index.ts';
import { summarize } from '../markup/summary.ts';
import { normalizeTitle, titleKey } from '../title.ts';
import { toCard } from './cards.ts';
import { mediaUrl } from './media.ts';
import { formatDate, parseDateTitle, shiftDateTitle } from './date.ts';
import { getPageView } from './db.ts';

export type PageData = {
	title: string;
	exists: boolean;
	/** 公開側だけ（編集側はエディタが本文をそのまま描く） */
	html: string;
	/** 本文の冒頭（meta description・OGP 用） */
	description: string;
	body: string;
	rev: string | null;
	/** 更新日（2026/12/11） */
	updated: string | null;
	/** 本文中のリンク先のうち実在するもののキー（編集側で未作成リンクの色分けに使う） */
	existing: string[];
	backlinks: Card[];
	twoHop: TwoHopGroup[];
	daily: {
		/** 実在する前後の日付ページ（公開側で使う） */
		prev: string | null;
		next: string | null;
		/** 暦上の前日・翌日（編集側で使う） */
		prevDay: string;
		nextDay: string;
		/** カレンダーでこの日を開く URL */
		calendar: string;
	} | null;
};

export async function loadPage(
	db: D1Database,
	rawTitle: string,
	{ html = true }: { html?: boolean } = {}
): Promise<PageData> {
	const requested = normalizeTitle(rawTitle);
	const daily = parseDateTitle(requested) !== null;
	const view = await getPageView(db, titleKey(requested), daily);
	const page = view.page;

	return {
		title: page?.title ?? requested,
		exists: page !== null,
		html:
			page && html
				? renderHtml(page.body, { exists: (k) => view.existing.has(k), media: mediaUrl })
				: '',
		description: page ? summarize(page.body, 120).text : '',
		body: page?.body ?? '',
		rev: page?.rev ?? null,
		updated: page ? formatDate(page.updated_at) : null,
		existing: [...view.existing],
		backlinks: view.backlinks.map(toCard),
		twoHop: view.twoHop.map((g) => ({ via: g.via, pages: g.pages.map(toCard) })),
		daily: daily
			? {
					prev: view.prevDaily,
					next: view.nextDaily,
					prevDay: shiftDateTitle(requested, -1)!,
					nextDay: shiftDateTitle(requested, 1)!,
					calendar: `/calendar/${requested}`
				}
			: null
	};
}
