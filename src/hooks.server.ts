import { env } from 'cloudflare:workers';
import type { Handle } from '@sveltejs/kit/hooks';
import { dev } from '$app/env';
import { EDIT_PREFIX, isEditHost } from '#lib/host.ts';
import { verifyAccess } from '#lib/server/access.ts';
import { httpsRedirect, setSecurityHeaders } from '#lib/server/security-headers.ts';
import { readTheme, saveTheme } from '#lib/server/theme.ts';
import { THEME_ACTION } from '#lib/theme.ts';

const notFound = () => new Response('Not Found', { status: 404 });

/** 開発サーバー（vite dev）でだけ edit.localhost を認証なしで通す（本番のホスト名が localhost になることはない） */
function isLocalEdit(hostname: string): boolean {
	return dev && hostname === 'edit.localhost';
}

export const handle: Handle = async (input) => {
	const response = httpsRedirect(input.event.url) ?? (await route(input));
	// https への転送・404・403・テーマの 303 も含め、Worker が返すすべての応答に付ける
	setSecurityHeaders(response.headers, input.event.url);
	return response;
};

const route: Handle = async ({ event, resolve }) => {
	const { hostname, pathname } = event.url;
	const editHost = isEditHost(hostname);

	if (!editHost) {
		// 公開ホストからは API も編集ルートも見えない
		if (pathname.startsWith('/api/') || pathname.startsWith(EDIT_PREFIX)) return notFound();
	} else {
		// /api/sync/ だけは、手元の同期コマンド用の Access アプリ（読み取りの鍵だけを通す）の JWT も受け付ける
		const aud = pathname.startsWith('/api/sync/')
			? [env.ACCESS_AUD, env.ACCESS_SYNC_AUD]
			: env.ACCESS_AUD;
		const allowed =
			isLocalEdit(hostname) ||
			(await verifyAccess(event.request, { teamDomain: env.ACCESS_TEAM_DOMAIN, aud }));
		if (!allowed) return new Response('Forbidden', { status: 403 });
	}

	// テーマ（ライト・ダーク・システムに従う）。どちらのホストでも同じクッキーを読む
	if (pathname === THEME_ACTION && event.request.method === 'POST') return saveTheme(event);
	const theme = readTheme(event);
	event.locals.theme = theme;

	const response = await resolve(event, {
		// app.html の <html data-theme="%theme%">。色は app.css が color-scheme で切り替える
		transformPageChunk: ({ html }) => html.replace('%theme%', theme ?? 'system')
	});

	if (editHost) {
		response.headers.set('cache-control', 'private, no-store');
		response.headers.set('x-robots-tag', 'noindex');
	} else if (response.headers.get('content-type')?.startsWith('text/html')) {
		// ホバー時に次のページを先読み（JS なしで遷移を速くする）
		response.headers.set('speculation-rules', '"/_speculation.json"');
	}
	return response;
};
