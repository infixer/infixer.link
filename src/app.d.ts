// See https://svelte.dev/docs/kit/types#app.d.ts
// Cloudflare のバインディング型（Cloudflare.Env）は `pnpm gen` で worker-configuration.d.ts に生成される
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

// oxlint-disable-next-line unicorn/require-module-specifiers -- declare global にはモジュール化が必要
export {};
