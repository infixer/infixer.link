import { TIME_ZONE } from './config.ts';

/** 表示用タイトルの正規化（前後空白除去・連続空白を1つに） */
export function normalizeTitle(input: string): string {
	return input.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/**
 * 一意性とリンク照合に使うキー。
 * Cosense と同じく大文字小文字を区別せず、空白と `_` を同一視する。
 */
export function titleKey(title: string): string {
	return normalizeTitle(title).replace(/_/g, ' ').replace(/ +/g, ' ').toLowerCase();
}

/** タイトル → URL パス。空白は `_`、`/` はパス区切りのまま残す（日付ページを /2026/12/11 にするため） */
export function titleToPath(title: string): string {
	return (
		'/' +
		normalizeTitle(title)
			.split('/')
			.map((seg) => encodeURIComponent(seg.replace(/ /g, '_')))
			.join('/')
	);
}

/** URL パス（デコード済みの rest パラメータ）→ タイトル */
export function pathToTitle(rest: string): string {
	return normalizeTitle(rest.replace(/_/g, ' '));
}

// ---- 日付ページ ----

const DAILY_RE = /^(\d{4})\/(\d{2})\/(\d{2})$/;

export type Ymd = { y: number; m: number; d: number };

export function parseDaily(title: string): Ymd | null {
	const m = DAILY_RE.exec(title);
	if (!m) return null;
	const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
	const date = new Date(Date.UTC(y, mo - 1, d));
	if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) {
		return null;
	}
	return { y, m: mo, d };
}

export function dailyTitle({ y, m, d }: Ymd): string {
	return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
}

export function isDaily(title: string): boolean {
	return parseDaily(title) !== null;
}

/** 指定時刻のタイムゾーン上の日付ページタイトル */
export function dailyTitleAt(at: Date, timeZone: string = TIME_ZONE): string {
	// en-CA は YYYY-MM-DD 形式
	const s = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(at);
	return s.replaceAll('-', '/');
}

export function todayTitle(now: Date = new Date()): string {
	return dailyTitleAt(now);
}

export function shiftDaily(title: string, days: number): string | null {
	const ymd = parseDaily(title);
	if (!ymd) return null;
	const date = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d + days));
	return dailyTitle({ y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() });
}
