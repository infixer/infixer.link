/**
 * 編集用ホストかどうか。`edit.infixer.link`（本番・Cloudflare Access 配下）と
 * `edit.localhost`（ローカル開発）が該当する。
 * reroute（ブラウザでも動く）から使うので、環境変数に依存させない。
 */
export function isEditHost(hostname: string): boolean {
	return hostname.startsWith('edit.');
}

/** 編集ホスト上でのルートを置く内部プレフィックス（hooks.ts の reroute で付与） */
export const EDIT_PREFIX = '/__edit';
