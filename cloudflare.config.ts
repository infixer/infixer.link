import { bindings, defineConfig } from 'cf/config';

/**
 * ローカル開発用の D1 の ID（本物ではない。.cloudflare/state 内のファイルを決めるだけ）。
 * cf の D1 コマンドは名前ではなく ID を要求するので、固定値にしておく。
 */
export const LOCAL_D1_ID = '00000000-0000-4000-8000-000000000001';

/** 本番の D1（infixer-link）の ID */
export const PRODUCTION_D1_ID = 'ebf38199-5f4f-4235-91f1-4b7ef8aab5d5';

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
			DB: bindings.d1({
				name: 'infixer-link',
				id: mode === 'development' ? LOCAL_D1_ID : PRODUCTION_D1_ID
			}),
			// Cloudflare Access（Zero Trust ダッシュボードで確認）。空のままだと編集ホストは常に 403
			ACCESS_TEAM_DOMAIN: bindings.text(''), // 例: infixer.cloudflareaccess.com
			ACCESS_AUD: bindings.text('') // Access アプリケーションの Application Audience (AUD) Tag
		},
		domains: ['infixer.link', 'edit.infixer.link'],
		// 独自ドメインだけで公開する（*.workers.dev やプレビュー URL からは見せない）
		workersDev: false,
		previewUrls: false
	}
}));
