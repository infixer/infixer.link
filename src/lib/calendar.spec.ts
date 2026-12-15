import { describe, expect, it } from 'vitest';
import { isoDate } from './calendar.ts';

describe('isoDate', () => {
	it('表示用の日付を datetime の形にする', () => {
		expect(isoDate('2026/12/15')).toBe('2026-12-15');
	});

	it('日付の形でなければ undefined', () => {
		expect(isoDate('2026/12')).toBeUndefined();
		expect(isoDate('メモ')).toBeUndefined();
	});
});
