<script lang="ts">
	import SiteFooter from '#lib/components/SiteFooter.svelte';
	import SiteHeader from '#lib/components/SiteHeader.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<a href="#main" class="skip-link">本文へスキップ</a>
<SiteHeader theme={data.theme} />

<main id="main" tabindex="-1">
	{@render children()}
</main>
<SiteFooter theme={data.theme} />
