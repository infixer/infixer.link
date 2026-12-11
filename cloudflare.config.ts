import { bindings, defineConfig } from 'cf/config';

/**
 * ローカル開発用の D1 の ID（本物ではない。.cloudflare/state 内のファイルを決めるだけ）。
 * cf の D1 コマンドは名前ではなく ID を要求するので、固定値にしておく。
 */
export const LOCAL_D1_ID = '00000000-0000-4000-8000-000000000001';

/**
 * Cloudflare の設定（cf CLI / @sveltejs/adapter-cloudflare が読む）。
 * Worker の entrypoint と静的アセットはアダプターが自動で設定する。
 *
 * 公開: infixer.link / 編集: edit.infixer.link（Cloudflare Access で保護）
 */
export default defineConfig(({ mode }) => ({
	worker: {
		name: 'infixer-link',
		compatibilityDate: '2026-12-11',
		env: {
			// 本番は name だけ → 初回 deploy で自動作成される。作成後は本物の id に置き換える
			DB: bindings.d1({
				name: 'infixer-link',
				id: mode === 'development' ? LOCAL_D1_ID : undefined
			}),
			// Cloudflare Access（Zero Trust ダッシュボードで確認）。空のままだと編集ホストは常に 403
			ACCESS_TEAM_DOMAIN: bindings.text(''), // 例: infixer.cloudflareaccess.com
			ACCESS_AUD: bindings.text('') // Access アプリケーションの Application Audience (AUD) Tag
		}
		// 独自ドメインを割り当てるときに有効化し、workersDev / previewUrls を false にする
		// domains: ['infixer.link', 'edit.infixer.link'],
	}
}));
