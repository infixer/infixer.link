import { dailyTitleAt } from './title.ts';

/** unix ms → 2026/12/11（JST） */
export function formatDate(ms: number): string {
	return dailyTitleAt(new Date(ms));
}
