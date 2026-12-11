/** カレンダーの表示用の型と定数（クライアントでも使うので Temporal には依存しない） */

/** 日曜始まり */
export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;

export type CalendarCell = {
	/** 日付ページのタイトル（2026/12/11） */
	title: string;
	day: number;
	/** 0 = 日曜 … 6 = 土曜 */
	weekday: number;
	inMonth: boolean;
	isToday: boolean;
	isSelected: boolean;
	/** その日のページの冒頭（ページがなければ null） */
	excerpt: string | null;
	/** カレンダー上でその日を選ぶ URL */
	href: string;
};

export type CalendarMonth = {
	label: string;
	weeks: CalendarCell[][];
	prevHref: string;
	nextHref: string;
	prevLabel: string;
	nextLabel: string;
};
