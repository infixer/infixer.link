<script lang="ts">
	import SiteFooter from '#lib/components/SiteFooter.svelte';
	import SiteHeader from '#lib/components/SiteHeader.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<svelte:head>
	<!--
		ホーム画面に置けるように（PWA）。編集ホストは静的ファイルも Cloudflare Access の内側なので、
		manifest はクッキー付きで取る（use-credentials がないとログイン画面に飛ばされて読めない）
	-->
	<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
	<meta name="apple-mobile-web-app-title" content="infixer" />
	<!-- テーマを固定しているときはその色だけ（app.css の --color-bg と同じ） -->
	{#if data.theme}
		<meta name="theme-color" content={data.theme === 'dark' ? '#141417' : '#ffffff'} />
	{:else}
		<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
		<meta name="theme-color" content="#141417" media="(prefers-color-scheme: dark)" />
	{/if}
</svelte:head>

<a href="#main" class="skip-link">本文へスキップ</a>
<SiteHeader editable today={data.today} theme={data.theme} />

<main id="main" tabindex="-1">
	{@render children()}
</main>
<SiteFooter editable theme={data.theme} />
