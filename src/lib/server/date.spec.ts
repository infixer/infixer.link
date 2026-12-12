import { describe, expect, it } from 'vitest';
import {
	dateTitle,
	dayLabel,
	formatDate,
	monthWeeks,
	parseDateTitle,
	parseYearMonth,
	pastYearTitles,
	shiftDateTitle,
	weekdayIndex,
	yearMonthPath
} from './date.ts';

describe('日付ページのタイトル', () => {
	it('実在しない日付は日付として読まない', () => {
		expect(parseDateTitle('2026/02/30')).toBeNull();
		expect(parseDateTitle('2026/12/1')).toBeNull();
		expect(parseDateTitle('2026/12/11')?.toString()).toBe('2026-12-11');
	});
	it('前後の日に移動できる（月・年またぎ、うるう年）', () => {
		expect(shiftDateTitle('2026/03/01', -1)).toBe('2026/02/28');
		expect(shiftDateTitle('2028/03/01', -1)).toBe('2028/02/29');
		expect(shiftDateTitle('2026/12/31', 1)).toBe('2027/01/01');
	});
	it('n年前の今日（うるう日はその年に無ければ飛ばす）', () => {
		expect(pastYearTitles('2026/12/12', 3)).toEqual([
			{ title: '2025/12/12', yearsAgo: 1 },
			{ title: '2024/12/12', yearsAgo: 2 },
			{ title: '2023/12/12', yearsAgo: 3 }
		]);
		expect(pastYearTitles('2028/02/29', 4).map((p) => p.title)).toEqual(['2024/02/29']);
		expect(pastYearTitles('メモ', 3)).toEqual([]);
	});
	it('JST で日付が変わる', () => {
		// 2026-12-10T15:00Z = JST 12/11 00:00
		expect(formatDate(Date.parse('2026-12-10T15:00:00Z'))).toBe('2026/12/11');
		expect(formatDate(Date.parse('2026-12-10T14:59:59Z'))).toBe('2026/12/10');
	});
});

describe('カレンダー', () => {
	it('日曜始まりで月を週に並べる', () => {
		const weeks = monthWeeks(parseYearMonth('2026/12')!);
		// 2026/12/01 は火曜 → 前月の 11/29（日）から始まる
		expect(dateTitle(weeks[0][0])).toBe('2026/11/29');
		expect(weeks[0].map(weekdayIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
		expect(dateTitle(weeks.at(-1)!.at(-1)!)).toBe('2027/01/02');
		expect(weeks).toHaveLength(5);
	});
	it('ちょうど収まる月は 4 週', () => {
		// 2026/02/01 は日曜、28 日間
		expect(monthWeeks(parseYearMonth('2026/02')!)).toHaveLength(4);
	});
	it('年月の読み書き', () => {
		expect(parseYearMonth('2026/13')).toBeNull();
		expect(yearMonthPath(parseYearMonth('2026/03')!)).toBe('2026/03');
	});
	it('曜日つきの日付表示', () => {
		expect(dayLabel(parseDateTitle('2026/12/11')!)).toBe('12月11日（金）');
	});
});
