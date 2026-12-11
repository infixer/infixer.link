<script lang="ts">
	import Home from '#lib/components/Home.svelte';
	import { SITE_NAME } from '#lib/config.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>✎ {SITE_NAME}</title>
</svelte:head>

<div class="container container--wide">
	<Home cards={data.cards} prevHref={data.prevHref} nextHref={data.nextHref} editable />
</div>
