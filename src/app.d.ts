// See https://svelte.dev/docs/kit/types#app.d.ts
// Cloudflare のバインディング型（Cloudflare.Env）は `pnpm gen` で worker-configuration.d.ts に生成される
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** 選ばれたテーマ。null はシステムの設定に従う（hooks.server.ts がクッキーから読む） */
			theme: import('#lib/theme.ts').ThemeChoice | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

// oxlint-disable-next-line unicorn/require-module-specifiers -- declare global にはモジュール化が必要
export {};
