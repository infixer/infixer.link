<script lang="ts">
	import SiteFooter from '#lib/components/SiteFooter.svelte';
	import SiteHeader from '#lib/components/SiteHeader.svelte';
	import { FEED_PATH, SITE_NAME } from '#lib/config.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<svelte:head>
	<!-- サイトの URL を RSS リーダーに入れるだけで見つかるように -->
	<link rel="alternate" type="application/rss+xml" title={SITE_NAME} href={FEED_PATH} />
</svelte:head>

<a href="#main" class="skip-link">本文へスキップ</a>
<SiteHeader theme={data.theme} />

<main id="main" tabindex="-1">
	{@render children()}
</main>
<SiteFooter theme={data.theme} />
