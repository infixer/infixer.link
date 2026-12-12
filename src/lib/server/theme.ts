import type { RequestEvent } from '@sveltejs/kit';
import { THEME_COOKIE, parseTheme, type ThemeChoice } from '../theme.ts';

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * 公開ホストと編集ホストで同じテーマになるよう、edit. を外したドメインにクッキーを置く。
 * ローカル開発（localhost / edit.localhost）は Domain を付けられないので、ホストごと
 */
export function themeCookieDomain(hostname: string): string | undefined {
	const base = hostname.replace(/^edit\./, '');
	return base.includes('.') ? base : undefined;
}

export function readTheme(event: Pick<RequestEvent, 'cookies'>): ThemeChoice | null {
	return parseTheme(event.cookies.get(THEME_COOKIE));
}

/** 送信元のページへ戻す。同じオリジンのパスだけを受け付ける（よそへのリダイレクトに使わせない） */
export function backPath(value: unknown, base: URL): string {
	if (typeof value !== 'string' || !value.startsWith('/')) return '/';
	const url = new URL(value, base);
	return url.origin === base.origin ? url.pathname + url.search : '/';
}

/** テーマのクッキー。null はシステムの設定に戻す（消す） */
export function themeCookie(choice: ThemeChoice | null, url: URL): string {
	const domain = themeCookieDomain(url.hostname);
	return [
		`${THEME_COOKIE}=${choice ?? ''}`,
		`Max-Age=${choice ? ONE_YEAR : 0}`,
		'Path=/',
		...(domain ? [`Domain=${domain}`] : []),
		'HttpOnly',
		'SameSite=Lax',
		...(url.protocol === 'https:' ? ['Secure'] : [])
	].join('; ');
}

/**
 * テーマ切り替えのフォーム（POST /theme）。クッキーを書いて、元のページに戻す。
 * JS のない公開側ではページが読み込み直され、新しいテーマで描かれる。
 * （redirect() を投げると、SvelteKit が Accept を見て JSON で返すことがあるので、自分で 303 を作る）
 */
export async function saveTheme(event: RequestEvent): Promise<Response> {
	const form = await event.request.formData().catch(() => null);
	const choice = parseTheme(form?.get('theme'));
	return new Response(null, {
		status: 303,
		headers: {
			location: backPath(form?.get('back'), event.url),
			'set-cookie': themeCookie(choice, event.url),
			'cache-control': 'no-store'
		}
	});
}
