/**
 * スライドのテンプレート（infixer.net のスライドと同じ 5 つ）。
 * 見た目と動きは slides.css の [data-slide-theme='名前'] にある
 * （<html data-theme> はライト・ダークに使っているので、名前を分けている）
 */
export const SLIDE_THEMES = [
	{ name: 'simple', label: 'simple（動きなし）' },
	{ name: 'keynote', label: 'keynote（ふわっと）' },
	{ name: 'paper', label: 'paper（横に流れる）' },
	{ name: 'pop', label: 'pop（弾む）' },
	{ name: 'terminal', label: 'terminal（端末風）' }
] as const;

export type SlideTheme = (typeof SLIDE_THEMES)[number]['name'];

export const DEFAULT_SLIDE_THEME: SlideTheme = 'keynote';

/** URL やブラウザに残した値を読む。知らない名前なら null */
export function parseSlideTheme(value: string | null): SlideTheme | null {
	return SLIDE_THEMES.find((t) => t.name === value)?.name ?? null;
}

/** T キーで切り替えるときの次のテンプレート（最後まで行ったら最初へ） */
export function nextSlideTheme(theme: SlideTheme): SlideTheme {
	const i = SLIDE_THEMES.findIndex((t) => t.name === theme);
	return SLIDE_THEMES[(i + 1) % SLIDE_THEMES.length].name;
}
