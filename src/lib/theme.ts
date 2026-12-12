/**
 * 見た目のテーマ（infixer.net と同じ 3 状態）。
 * 'light' | 'dark' はその色に固定、null はシステムの設定に従う。
 *
 * 公開側は JS を送らないので、選んだテーマはクッキーに入れ、サーバーが <html data-theme> に書き出す。
 * 色は app.css のトークンが light-dark() で持っていて、color-scheme を切り替えるだけで変わる。
 */
export type ThemeChoice = 'light' | 'dark';

export const THEME_COOKIE = 'theme';

/** テーマを保存するフォームの送り先（hooks.server.ts が受ける） */
export const THEME_ACTION = '/theme';

/** クッキーやフォームの値を読む。それ以外（'system' や空）はシステムの設定に従う */
export function parseTheme(value: unknown): ThemeChoice | null {
	return value === 'light' || value === 'dark' ? value : null;
}
