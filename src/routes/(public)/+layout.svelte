<script lang="ts">
	import { SITE_NAME } from '#lib/config.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<header class="site-header">
	<a href="/" class="site-name">{SITE_NAME}</a>
</header>

<main class="container">
	{@render children()}
</main>
