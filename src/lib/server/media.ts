import { env } from 'cloudflare:workers';

/**
 * 本文の画像（/files/…）を、R2 の公開ドメイン（files.infixer.link）の URL にする。
 * 本文には /files/… のまま保存しておく（ドメインを変えても本文を書き換えずに済む）。
 * 手元（MEDIA_ORIGIN が空）では Worker の /files/ ルートのまま。
 */
export function mediaUrl(src: string): string {
	return env.MEDIA_ORIGIN && src.startsWith('/files/') ? env.MEDIA_ORIGIN + src : src;
}
