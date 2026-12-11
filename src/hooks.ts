import type { Reroute } from '@sveltejs/kit/hooks';
import { EDIT_PREFIX, isEditHost } from '#lib/host.ts';

/**
 * 編集ホストでは同じ URL を編集用ルート（/__edit/...）に振り分ける。
 * 公開: infixer.link/2026/12/11  →  routes/(public)/[...title]
 * 編集: edit.infixer.link/2026/12/11 →  routes/__edit/[...title]
 */
export const reroute: Reroute = ({ url }) => {
	if (!isEditHost(url.hostname)) return;
	const path = url.pathname;
	// API と本文の画像は、どちらのホストでも同じものを返す
	if (path.startsWith('/api/') || path.startsWith('/files/') || path.startsWith(EDIT_PREFIX)) {
		return;
	}
	return path === '/' ? EDIT_PREFIX : EDIT_PREFIX + path;
};
