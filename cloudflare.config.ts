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
			// 画像。OGP 画像は og/<版>/<タイトルのキー>.png、本文の画像は files/…（Cosense から移したものなど）
			MEDIA: bindings.r2({ name: 'infixer-link-media' }),
			// 本文の画像（/files/…）を配る R2 の公開ドメイン。Worker を通さず Cloudflare のキャッシュから返る。
			// 手元では空にして、Worker の /files/ ルート（手元の R2）から配る
			MEDIA_ORIGIN: bindings.text(mode === 'development' ? '' : 'https://files.infixer.link'),
			// Cloudflare Access（アプリ「infixer.link edit」）。Worker 側でも JWT を検証する。
			// 空にすると編集ホストは常に 403（fail closed）
			ACCESS_TEAM_DOMAIN: bindings.text('hidden-wildflower-3b2f.cloudflareaccess.com'),
			ACCESS_AUD: bindings.text('6a1ecbc9224a013470f2005d16b934b0d613fec7ba048df82cafb4980d827fc2'),
			// Access アプリ「infixer.link sync」（edit.infixer.link/api/sync だけ。手元の同期コマンドの読み取り用の鍵を通す）。
			// /api/sync/ でだけ、こちらの JWT も受け付ける。
			ACCESS_SYNC_AUD: bindings.text(
				'bcf8d6bbbce7150c9fd579235dbd0c7c6dafed55ec9eb085f48475bd788ee412'
			)
		},
		domains: ['infixer.link', 'edit.infixer.link'],
		// 独自ドメインだけで公開する（*.workers.dev やプレビュー URL からは見せない）
		workersDev: false,
		previewUrls: false
	}
}));
