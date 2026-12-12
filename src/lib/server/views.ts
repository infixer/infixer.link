/** 公開側と編集側で共通の画面データ（ルートの +page.server.ts から呼ぶ） */
import { error } from '@sveltejs/kit';
import type { CalendarCell, CalendarMonth } from '../calendar.ts';
import { summarize } from '../markup/summary.ts';
import { titleKey } from '../title.ts';
import { toCard, toSearchResult } from './cards.ts';
import {
	dateTitle,
	dayLabel,
	monthLabel,
	monthWeeks,
	parseDateTitle,
	parseYearMonth,
	today,
	weekdayIndex,
	yearMonthPath,
	type PlainDate,
	type PlainYearMonth
} from './date.ts';
import { listCards, listDailyRange, searchPages, searchWords } from './db.ts';
import { loadPage } from './page-data.ts';

// ---- トップ（カード一覧） ----

const HOME_PAGE_SIZE = 48;

export async function loadHome(db: D1Database, url: URL) {
	const page = Math.min(
		Math.max(Number.parseInt(url.searchParams.get('page') ?? '', 10) || 1, 1),
		500
	);
	const { pinned, rows, hasMore } = await listCards(db, {
		limit: HOME_PAGE_SIZE,
		offset: (page - 1) * HOME_PAGE_SIZE
	});
	return {
		// ピン留めの印はトップの一覧でだけ付ける（関連ページなどのカードには付けない）
		cards: [...pinned.map((row) => ({ ...toCard(row), pinned: true })), ...rows.map(toCard)],
		prevHref: page > 1 ? (page === 2 ? '/' : `/?page=${page - 1}`) : null,
		nextHref: hasMore ? `/?page=${page + 1}` : null
	};
}

// ---- 検索 ----

export async function loadSearch(db: D1Database, query: string, limit = 100) {
	const q = query.trim().slice(0, 200);
	const rows = q ? await searchPages(db, q, limit) : [];
	return {
		q,
		words: searchWords(q),
		results: rows.map(toSearchResult),
		/** クエリと同じタイトルのページがあるか（なければ「作る」を出す） */
		exact: rows.some((r) => r.exact === 1)
	};
}

// ---- カレンダー ----

/**
 * /calendar            今月（今日を選択）
 * /calendar/2026/12    その月（今月なら今日を選択）
 * /calendar/2026/12/11 その日を選択
 */
function parseCalendarPath(rest: string, now: PlainDate) {
	const parts = rest.split('/').filter(Boolean);
	if (parts.length === 0) return { month: now.toPlainYearMonth(), selected: now };
	if (parts.length === 2) {
		const month = parseYearMonth(rest);
		if (!month) return null;
		return { month, selected: month.equals(now.toPlainYearMonth()) ? now : null };
	}
	if (parts.length === 3) {
		const selected = parseDateTitle(rest);
		return selected ? { month: selected.toPlainYearMonth(), selected } : null;
	}
	return null;
}

function buildMonth(
	month: PlainYearMonth,
	weeks: PlainDate[][],
	now: PlainDate,
	selected: PlainDate | null,
	excerpts: Map<string, string>
): CalendarMonth {
	const cells = weeks.map((week) =>
		week.map((date): CalendarCell => {
			const title = dateTitle(date);
			return {
				title,
				day: date.day,
				weekday: weekdayIndex(date),
				inMonth: date.month === month.month,
				isToday: date.equals(now),
				isSelected: selected?.equals(date) ?? false,
				excerpt: excerpts.get(titleKey(title)) ?? null,
				href: `/calendar/${title}`
			};
		})
	);
	const prev = month.subtract({ months: 1 });
	const next = month.add({ months: 1 });
	return {
		label: monthLabel(month),
		weeks: cells,
		prevHref: `/calendar/${yearMonthPath(prev)}`,
		nextHref: `/calendar/${yearMonthPath(next)}`,
		prevLabel: monthLabel(prev),
		nextLabel: monthLabel(next)
	};
}

export async function loadCalendar(db: D1Database, rest: string, { html }: { html: boolean }) {
	const now = today();
	const parsed = parseCalendarPath(rest, now);
	if (!parsed) error(404, 'Not Found');
	const { month, selected } = parsed;

	const weeks = monthWeeks(month);
	const [rows, day] = await Promise.all([
		listDailyRange(db, dateTitle(weeks[0][0]), dateTitle(weeks.at(-1)!.at(-1)!)),
		selected ? loadPage(db, dateTitle(selected), { html }) : null
	]);
	const excerpts = new Map(rows.map((r) => [titleKey(r.title), summarize(r.head, 60).text]));

	return {
		month: buildMonth(month, weeks, now, selected, excerpts),
		today: dateTitle(now),
		day: day && selected ? { ...day, label: dayLabel(selected) } : null
	};
}
