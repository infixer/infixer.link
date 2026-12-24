import type { Card, PastDay, TwoHopGroup } from '../cards.ts';
import { cardUrls, parseSource, renderTokens } from '../markup/index.ts';
import { firstImage, summarize } from '../markup/summary.ts';
import { normalizeTitle, titleKey } from '../title.ts';
import { toCard } from './cards.ts';
import { mediaUrl } from './media.ts';
import { formatDate, parseDateTitle, pastYearTitles, shiftDateTitle } from './date.ts';
import { getPageView } from './db.ts';
import { getLinkCards } from './link-cards.ts';

export type PageData = {
	title: string;
	exists: boolean;
	/** 公開側だけ（編集側はエディタが本文をそのまま描く） */
	html: string;
	/** 本文の冒頭（meta description・OGP 用） */
	description: string;
	/** OGP 画像。カード一覧のサムネと同じもの（本文の最初の画像） */
	image: string | null;
	body: string;
	rev: string | null;
	/** 更新日（2026/12/11） */
	updated: string | null;
	/** 本文中のリンク先のうち行き先があるもののキー（ページがある、またはほかのページからも張られている。編集側でリンクの色分けに使う） */
	reachable: string[];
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
		/** 前の年の同じ日のページ（n年前の今日） */
		past: PastDay[];
	} | null;
};

/** 「n年前の今日」をどこまでさかのぼるか */
const PAST_YEARS = 30;

export async function loadPage(
	db: D1Database,
	rawTitle: string,
	{ html = true }: { html?: boolean } = {}
): Promise<PageData> {
	const requested = normalizeTitle(rawTitle);
	const daily = parseDateTitle(requested) !== null;
	const past = daily ? pastYearTitles(requested, PAST_YEARS) : [];
	const view = await getPageView(
		db,
		titleKey(requested),
		daily,
		past.map((p) => titleKey(p.title))
	);
	const yearsAgo = new Map(past.map((p) => [titleKey(p.title), p.yearsAgo]));
	const page = view.page;

	// 本文の HTML。URL だけの行があれば、保存してあるカードの中身を引いてから描く（そのときだけ D1 をもう 1 往復）
	let rendered = '';
	if (page && html) {
		const tokens = parseSource(page.body);
		const urls = cardUrls(tokens);
		const cards = urls.length > 0 ? await getLinkCards(db, urls) : new Map();
		rendered = renderTokens(tokens, {
			reachable: (k) => view.reachable.has(k),
			media: mediaUrl,
			cards: (url) => cards.get(url),
			imageDialogs: true
		});
	}

	const image = page ? firstImage(page.body) : null;

	return {
		title: page?.title ?? requested,
		exists: page !== null,
		html: rendered,
		description: page ? summarize(page.body, 120).text : '',
		image: image && mediaUrl(image),
		body: page?.body ?? '',
		rev: page?.rev ?? null,
		updated: page ? formatDate(page.updated_at) : null,
		reachable: [...view.reachable],
		backlinks: view.backlinks.map(toCard),
		twoHop: view.twoHop.map((g) => ({ via: g.via, pages: g.pages.map(toCard) })),
		daily: daily
			? {
					prev: view.prevDaily,
					next: view.nextDaily,
					prevDay: shiftDateTitle(requested, -1)!,
					nextDay: shiftDateTitle(requested, 1)!,
					calendar: `/calendar/${requested}`,
					past: view.pastDays.map((row) => {
						const n = yearsAgo.get(row.key) ?? 0;
						return { ...toCard(row), label: `${n}年前`, yearsAgo: n };
					})
				}
			: null
	};
}
