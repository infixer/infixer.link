/**
 * 日付の扱いはすべてここ（Temporal）。
 * - 本番の Workers は互換日付 2026-12-01 以降でネイティブの Temporal を持つ
 * - Node 24（開発サーバー・テスト）にはまだ無いので、無いときだけポリフィルを使う
 * src/lib/server/ に置いてクライアントから読めないようにしている（ポリフィルをブラウザに運ばない）。
 * 画面に出す日付の文字列はサーバーで作って渡す。
 */
import { Temporal as Polyfill } from 'temporal-polyfill';
import { TIME_ZONE } from '../config.ts';
import { WEEKDAYS } from '../calendar.ts';

const T: typeof Temporal =
	'Temporal' in globalThis ? globalThis.Temporal : (Polyfill as unknown as typeof Temporal);

export type PlainDate = Temporal.PlainDate;
export type PlainYearMonth = Temporal.PlainYearMonth;

const DATE_TITLE = /^(\d{4})\/(\d{2})\/(\d{2})$/;
const YEAR_MONTH = /^(\d{4})\/(\d{2})$/;

// ---- 日付ページのタイトル（YYYY/MM/DD） ----

/** 実在する日付のタイトルだけを日付として読む（2026/02/30 は null） */
export function parseDateTitle(title: string): PlainDate | null {
	const m = DATE_TITLE.exec(title);
	if (!m) return null;
	try {
		return T.PlainDate.from(
			{ year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) },
			{ overflow: 'reject' }
		);
	} catch {
		return null;
	}
}

export function isDateTitle(title: string): boolean {
	return parseDateTitle(title) !== null;
}

export function dateTitle(date: PlainDate): string {
	return date.toString().replaceAll('-', '/');
}

export function shiftDateTitle(title: string, days: number): string | null {
	const date = parseDateTitle(title);
	return date ? dateTitle(date.add({ days })) : null;
}

/**
 * 「n年前の今日」：同じ月日の、前の年からさかのぼった日付ページのタイトル（新しい順）。
 * その年に無い日（うるう年でない 2/29）は飛ばす
 */
export function pastYearTitles(
	title: string,
	years: number
): { title: string; yearsAgo: number }[] {
	const date = parseDateTitle(title);
	if (!date) return [];
	const out: { title: string; yearsAgo: number }[] = [];
	for (let n = 1; n <= years; n++) {
		try {
			const past = T.PlainDate.from(
				{ year: date.year - n, month: date.month, day: date.day },
				{ overflow: 'reject' }
			);
			out.push({ title: dateTitle(past), yearsAgo: n });
		} catch {
			// その年には無い日
		}
	}
	return out;
}

// ---- いま・時刻 ----

export function today(): PlainDate {
	return T.Now.plainDateISO(TIME_ZONE);
}

export function todayTitle(): string {
	return dateTitle(today());
}

/** いまの日時を分まで（2026-12-11 20:30）。タイトルなしで作るページの仮の名前に使う */
export function nowMinuteLabel(): string {
	return T.Now.plainDateTimeISO(TIME_ZONE).toString({ smallestUnit: 'minute' }).replace('T', ' ');
}

/** unix ms → その時点の（TIME_ZONE での）日付 */
export function dateAt(epochMs: number): PlainDate {
	return T.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(TIME_ZONE).toPlainDate();
}

/** unix ms → 2026/12/11 */
export function formatDate(epochMs: number): string {
	return dateTitle(dateAt(epochMs));
}

/** unix ms → Tue, 22 Dec 2026 05:00:00 GMT（RSS の pubDate の形。Temporal にはこの形の出力がない） */
export function rssDate(epochMs: number): string {
	return new Date(epochMs).toUTCString();
}

// ---- カレンダー ----

/** "2026/12" → 2026年12月 */
export function parseYearMonth(text: string): PlainYearMonth | null {
	const m = YEAR_MONTH.exec(text);
	if (!m) return null;
	try {
		return T.PlainYearMonth.from(
			{ year: Number(m[1]), month: Number(m[2]) },
			{ overflow: 'reject' }
		);
	} catch {
		return null;
	}
}

export function yearMonthPath(month: PlainYearMonth): string {
	return month.toString().replace('-', '/');
}

/** 0 = 日曜 … 6 = 土曜（Temporal の dayOfWeek は 月曜 = 1 … 日曜 = 7） */
export function weekdayIndex(date: PlainDate): number {
	return date.dayOfWeek % 7;
}

/** 日曜始まりで、その月を含む週を前後の月の日で埋めて返す（4〜6 週） */
export function monthWeeks(month: PlainYearMonth): PlainDate[][] {
	const first = month.toPlainDate({ day: 1 });
	const lead = weekdayIndex(first);
	const start = first.subtract({ days: lead });
	const weeks = Math.ceil((lead + month.daysInMonth) / 7);
	return Array.from({ length: weeks }, (_week, w) =>
		Array.from({ length: 7 }, (_day, d) => start.add({ days: w * 7 + d }))
	);
}

/** 12月11日（金） */
export function dayLabel(date: PlainDate): string {
	return `${date.month}月${date.day}日（${WEEKDAYS[weekdayIndex(date)]}）`;
}

/** 2026年12月 */
export function monthLabel(month: PlainYearMonth): string {
	return `${month.year}年${month.month}月`;
}
