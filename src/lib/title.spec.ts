import { describe, expect, it } from 'vitest';
import {
	dailyTitleAt,
	parseDaily,
	pathToTitle,
	shiftDaily,
	titleKey,
	titleToPath
} from './title.ts';

describe('titleKey', () => {
	it('大文字小文字・空白と _ を同一視する', () => {
		expect(titleKey(' Hello_World ')).toBe(titleKey('hello  world'));
	});
});

describe('titleToPath / pathToTitle', () => {
	it('空白は _ に、/ はそのまま', () => {
		expect(titleToPath('New Song')).toBe('/New_Song');
		expect(titleToPath('2026/12/11')).toBe('/2026/12/11');
		expect(titleToPath('a?b#c')).toBe('/a%3Fb%23c');
	});
	it('往復できる', () => {
		expect(pathToTitle('New_Song')).toBe('New Song');
	});
});

describe('日付ページ', () => {
	it('実在しない日付は日付ページ扱いしない', () => {
		expect(parseDaily('2026/02/30')).toBeNull();
		expect(parseDaily('2026/12/11')).toEqual({ y: 2026, m: 12, d: 11 });
	});
	it('JST で日付が変わる', () => {
		// 2026-12-10T15:00Z = JST 12/11 00:00
		expect(dailyTitleAt(new Date('2026-12-10T15:00:00Z'))).toBe('2026/12/11');
		expect(dailyTitleAt(new Date('2026-12-10T14:59:59Z'))).toBe('2026/12/10');
	});
	it('前後の日に移動できる', () => {
		expect(shiftDaily('2026/03/01', -1)).toBe('2026/02/28');
		expect(shiftDaily('2026/12/31', 1)).toBe('2027/01/01');
	});
});
