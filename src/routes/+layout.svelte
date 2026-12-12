<script lang="ts">
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<svelte:head>
	<!-- CSS より先に、フォームやスクロールバーの色を合わせる（テーマを固定していればその色だけ） -->
	<meta name="color-scheme" content={data.theme ?? 'light dark'} />
	<!-- アバターを丸く切り抜いたもの（scripts/pwa-icons.ts で作る） -->
	<link rel="icon" href="/favicon.ico" sizes="48x48" />
	<link rel="icon" href="/icons/favicon-192.png" type="image/png" sizes="192x192" />
	<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
</svelte:head>

{@render children()}
