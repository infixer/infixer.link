import { env } from 'cloudflare:workers';
import type { Handle } from '@sveltejs/kit/hooks';
import { dev } from '$app/env';
import { EDIT_PREFIX, isEditHost } from '#lib/host.ts';
import { verifyAccess } from '#lib/server/access.ts';

const notFound = () => new Response('Not Found', { status: 404 });

/** 開発サーバー（vite dev）でだけ edit.localhost を認証なしで通す（本番のホスト名が localhost になることはない） */
function isLocalEdit(hostname: string): boolean {
	return dev && hostname === 'edit.localhost';
}

export const handle: Handle = async ({ event, resolve }) => {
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

	const response = await resolve(event);

	response.headers.set('x-content-type-options', 'nosniff');
	response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
	if (editHost) {
		response.headers.set('cache-control', 'private, no-store');
		response.headers.set('x-robots-tag', 'noindex');
	} else if (response.headers.get('content-type')?.startsWith('text/html')) {
		// ホバー時に次のページを先読み（JS なしで遷移を速くする）
		response.headers.set('speculation-rules', '"/_speculation.json"');
	}
	return response;
};
